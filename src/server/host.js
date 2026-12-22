import { randomUUID } from "node:crypto";
import { AVATAR_ACTS, AVATAR_FORMS, POWERS } from "../shared/content.js";
import {
  AVATAR_LEAVE_MS, HttpError, INPUT_TIMEOUT_MS, MAX_REAL_DT, REST_AFTER_MS, SAVE_MS, STATUS_MS, STEP_MS, THINKING_AT_ONCE, TICK_MS,
  clamp, isObject, parseSpeed, requireText,
} from "./protocol.js";
import { noteFor } from "../divine/notes.js";
import { readConsent, warningFor } from "../divine/warning.js";
import { MAX_CAP } from "../mind/Budget.js";
import { calm, mend } from "./repair.js";

const LANGUAGES = ["es", "en"];
const TEMPERS = ["kind", "trickster", "cruel"];
const STOPPED = { dx: 0, dy: 0, run: false };
const WILL_ACTIONS = 40;
const ANSWER_MS = 120_000;
const STRAIN = { ease: 0.2, calm: [3, 15], rebuild: 60, rebuilds: 3 };

function createThrottledLog(log, every = 5000) {
  const last = new Map();
  return (scope, error) => {
    const now = Date.now();
    if (now - (last.get(scope) || 0) < every) return;
    last.set(scope, now);
    log.error(`[${scope}] ${error?.stack || error}`);
  };
}

const plain = (value) => (value === undefined ? null : JSON.parse(JSON.stringify(value)));
const isEmpty = (patch) => !patch || Object.keys(patch).length === 0;

export function createHost({ found, applyPower, interpretWill, gateway = null, budget = null, godModel = null, store, demo = false, restAfter = REST_AFTER_MS, leaveAfter = AVATAR_LEAVE_MS, log = console }) {
  const report = createThrottledLog(log);
  let village = null;
  let broadcast = () => {};
  let audience = () => 1;
  let timers = [];
  let lastStep = 0;
  let controller = null;
  let inputAt = 0;
  let abandonedAt = 0;
  let resetting = false;
  let strain = 0;
  let rebuilds = 0;
  let lastTime = 0;
  let lastGood = null;
  let lastSave = { at: null, day: null, ok: null };
  let seenAt = performance.now();
  let resting = false;
  let thinking = 0;
  const lastSent = { rival: "", minds: "" };

  const guarded = (scope, work, fallback) => {
    try {
      return work();
    } catch (error) {
      report(scope, error);
      return fallback;
    }
  };

  const rivalState = () => guarded("rival", () => plain(village.rival?.snapshot?.() ?? null), null);
  const mindsState = () =>
    guarded("minds", () => ({ ...(gateway?.status?.() ?? {}), ...(village.mind?.status?.() ?? {}), demo }), { demo });

  function saveNow() {
    if (!village || strain >= STRAIN.calm[0]) return false;
    heal();
    const saved = guarded("save", () => {
      const data = { sim: village.sim.serialize(), rival: village.rival?.serialize?.() ?? null, mind: village.mind?.serialize?.() ?? null, vigil: village.vigil?.serialize() ?? null, budget: budget?.serialize?.() ?? null };
      lastGood = { village: village.id, data };
      return store.save(village.id, village.sim.day, data);
    }, false);
    lastSave = saved ? { at: Date.now(), day: village.sim.day, ok: true } : { ...lastSave, ok: false };
    return saved;
  }

  function heal() {
    const { sim } = village;
    const mended = guarded("repair", () => mend(sim, lastTime), 0);
    if (mended) report("repair", new Error(`mended ${mended} broken values in the village`));
    lastTime = sim.time;
  }

  function struggle(error) {
    report("sim", error);
    strain++;
    if (STRAIN.calm.includes(Math.floor(strain))) {
      heal();
      guarded("repair", () => calm(village.sim));
    }
    if (strain < STRAIN.rebuild || resetting) return;
    strain = 0;
    if (!lastGood || rebuilds >= STRAIN.rebuilds) {
      village.sim.paused = true;
      log.error("[sim] the village cannot go on and was paused. Your last save is intact; restart, or found another village.");
      return;
    }
    rebuilds++;
    log.warn(`[sim] the village was stuck. Going back to the last save (${rebuilds} of ${STRAIN.rebuilds}).`);
    move({ saved: lastGood }).catch((failure) => report("rebuild", failure));
  }

  async function move(options) {
    resetting = true;
    try {
      const previous = village;
      await settle(options);
      guarded("mind", () => previous.mind?.stop?.());
      previous.off?.();
      previous.vigil?.stop();
      controller = null;
      inputAt = 0;
      abandonedAt = 0;
      broadcast("init", snapshot());
      return village;
    } finally {
      resetting = false;
    }
  }

  async function settle(options) {
    const next = await found(options);
    next.off = next.sim.on((event) => {
      if (village !== next) return;
      guarded("events", () => store.logEvent(next.id, event));
      broadcast("event", event);
    });
    next.vigil?.onDue((entry, actions) => village === next && guarded("vigil", () => fulfil(entry, actions)));
    village = next;
    lastTime = next.sim.time;
    strain = 0;
    if (resting) next.sim.mind = null;
    lastSent.rival = "";
    lastSent.minds = "";
    return next;
  }

  function dissolve() {
    if (!village) return;
    guarded("mind", () => village.mind?.stop?.());
    village.off?.();
  }

  function stopAvatar() {
    inputAt = 0;
    guarded("avatar", () => village.sim.avatar?.input(STOPPED));
  }

  function watchAvatar(now) {
    const avatar = village.sim.avatar;
    if (!avatar?.active) {
      abandonedAt = 0;
      return;
    }
    if (inputAt && now - inputAt > INPUT_TIMEOUT_MS) stopAvatar();
    if (!controller && !abandonedAt) abandonedAt = now;
    if (abandonedAt && now - abandonedAt > leaveAfter) {
      abandonedAt = 0;
      guarded("avatar", () => avatar.leave());
    }
  }

  function step() {
    const now = performance.now();
    const real = clamp((now - lastStep) / 1000, 0, MAX_REAL_DT);
    lastStep = now;
    watchAvatar(now);
    watchAudience(now);
    const { sim, mind, rival } = village;
    if (sim.paused) {
      guarded("mind", () => mind?.updatePaused?.(real));
      return;
    }
    const dt = real * sim.speed;
    try {
      sim.step(dt);
      strain = Math.max(0, strain - STRAIN.ease);
    } catch (error) {
      struggle(error);
      return;
    }
    guarded("mind", () => (resting ? mind?.updatePaused?.(dt) : mind?.update?.(dt)));
    guarded("rival", () => rival?.update?.(dt, { alone: resting }));
    guarded("vigil", () => village.vigil?.update(dt));
  }

  function carryOut(actions) {
    const results = [];
    for (const action of (actions || []).slice(0, WILL_ACTIONS)) {
      try {
        results.push(strike(action));
      } catch (error) {
        report("will", error);
        results.push({ power: action?.power, ok: false, error: "failed", params: {}, affected: [] });
      }
    }
    return results;
  }

  const answerWill = ({ ok = false, note = "", source = "local", results = [], ask = null, capped = false }) => ({ ok, note: note || "", source, results, pending: village.vigil?.list() ?? [], ...(ask && { ask }), ...(capped && { capped }) });

  function fulfilWill(text, reading) {
    const { kind = null, source = "local", forget, memory = null, capped } = reading;
    const results = [...carryOut(reading.actions), ...(reading.refused ?? [])];
    const note = source === "model" && results.some((r) => !r.ok) ? null : reading.note ?? null;
    if (forget) village.vigil?.clear(Array.isArray(forget) ? forget : null);
    const noted = village.vigil ? (reading.later ?? []).map((order) => village.vigil.add(order).id) : [];
    const { lastWill } = village;
    if (results.length || noted.length) village.lastWill = { text, kind, note, results: results.length ? results : (lastWill?.results ?? []), noted, memory, since: [] };
    else village.lastWill = { results: [], noted: [], memory, ...lastWill, ...(forget && { noted: [] }), since: [...(lastWill?.since ?? []), { text, kind, note }].slice(-3) };
    sendPatch();
    return answerWill({ ok: results.some((r) => r.ok) || noted.length > 0 || Boolean(forget), note, source, results, capped });
  }

  function fulfil(entry, actions) {
    const { sim } = village;
    if (!carryOut(actions).some((r) => r.ok)) return;
    sim.emit("vigil", { text: sim.language === "en" ? `As you wished: ${entry.condition}, "${entry.order}".` : `Como pediste: ${entry.condition}, «${entry.order}».` });
  }

  function watchAudience(now) {
    if (audience() > 0) seenAt = now;
    const rest = now - seenAt > restAfter;
    if (rest === resting) return;
    resting = rest;
    village.sim.mind = rest ? null : village.mind;
    if (gateway && !demo) log.log?.(village.sim.language === "en" ? (rest ? "[mind] nobody is watching: the village goes on without spending models" : "[mind] someone is back: the minds wake up") : rest ? "[mente] nadie está mirando: el pueblo sigue sin gastar modelos" : "[mente] volvió alguien: las mentes se despiertan");
  }

  function sendPatch(extra) {
    const patch = guarded("patch", () => village.sim.drainPatch(), null);
    if (isEmpty(patch) && !extra) return;
    broadcast("patch", { ...patch, ...extra });
  }

  function tick() {
    sendPatch();
    const state = guarded("tick", () => village.sim.tickState(), null);
    if (state) broadcast("tick", state);
  }

  function sendStatus() {
    heal();
    const changed = {};
    for (const [key, read] of [["rival", rivalState], ["minds", mindsState]]) {
      const value = read();
      const encoded = JSON.stringify(value);
      if (encoded === lastSent[key]) continue;
      lastSent[key] = encoded;
      changed[key] = value;
    }
    if (Object.keys(changed).length) broadcast("patch", changed);
  }

  const simState = () => ({ paused: Boolean(village.sim.paused), speed: village.sim.speed, language: village.sim.language });

  function requireCitizen(id) {
    const citizen = typeof id === "string" ? village.sim.citizen(id) : null;
    if (!citizen) throw new HttpError(404, "no_such_citizen", "Nobody here goes by that id");
    return citizen;
  }

  function strike(action) {
    const result = applyPower(village.sim, action, { by: "player" });
    return { power: action.power, ...plain(result) };
  }

  async function decree(text) {
    if (thinking >= THINKING_AT_ONCE) throw new HttpError(429, "crowded", "Several voices are still being answered");
    const asked = village;
    const reading = await asOne(() => interpretWill(text, { sim: asked.sim, gateway, godModel, language: asked.sim.language, previous: asked.lastWill, decree: true }));
    if (village !== asked) throw new HttpError(409, "village_changed", "That village is gone; the order was not carried out");
    const answer = fulfilWill(text, reading);
    return { ...answer.results[0], ...answer };
  }

  function awaited() {
    if (village.held && performance.now() - village.held.at > ANSWER_MS) village.held = null;
    return village.held ?? null;
  }

  function hold(text, question, reading) {
    village.held = { id: randomUUID(), at: performance.now(), text, question, reading };
    const { source, capped } = reading;
    return answerWill({ source, capped, ask: { id: village.held.id, text: question } });
  }

  const snapshot = () => ({ ...village.sim.snapshot(), ...simState(), rival: rivalState(), minds: mindsState(), village: village.id });

  async function asOne(work) {
    thinking++;
    try {
      return await work();
    } finally {
      thinking--;
    }
  }

  return {
    get village() {
      return village;
    },
    connect(send, count) {
      broadcast = send;
      if (count) audience = count;
    },
    async open(saved) {
      await settle({ saved });
      return village;
    },
    start() {
      lastStep = performance.now();
      timers = [setInterval(step, STEP_MS), setInterval(tick, TICK_MS), setInterval(sendStatus, STATUS_MS), setInterval(saveNow, SAVE_MS)];
    },
    stop() {
      timers.forEach(clearInterval);
      timers = [];
      dissolve();
      saveNow();
    },
    saveNow,
    step,
    tick,

    snapshot,
    citizen(id) {
      return plain(village.sim.citizenDetail?.(id) ?? requireCitizen(id));
    },
    status() {
      const { sim } = village;
      return {
        ok: true,
        demo,
        persistent: store.persistent,
        saved: lastSave,
        resting,
        village: village.id,
        seed: sim.world?.seed,
        day: sim.day,
        ...simState(),
        population: sim.citizens.filter((c) => c.alive).length,
        minds: mindsState(),
        rival: rivalState(),
      };
    },
    history(query) {
      const types = (query.get("types") || "").split(",").filter((t) => /^[a-zA-Z]{1,24}$/.test(t)).slice(0, 40);
      const before = Math.floor(Number(query.get("before"))) || undefined;
      return { events: store.history({ village: village.id, types, before, limit: query.get("limit") }) };
    },

    power(body) {
      if (!Object.hasOwn(POWERS, body.power)) throw new HttpError(400, "unknown_power", `Unknown power: ${String(body.power).slice(0, 40)}`);
      const { by: _ignored, ...action } = body;
      if (body.power === "law" && !body.effect && String(body.text ?? "").trim()) return decree(requireText(body.text).slice(0, 160));
      const result = strike(action);
      sendPatch();
      return result;
    },
    async will(body) {
      const held = awaited();
      if (typeof body.confirm === "boolean") {
        if (!held || held.id !== body.id) return answerWill({ source: "player", note: noteFor("expired", village.sim.language) });
        village.held = null;
        return body.confirm ? { ...fulfilWill(held.text, held.reading), source: "player" } : answerWill({ ok: true, source: "player", note: noteFor("restrained", village.sim.language) });
      }
      const text = requireText(body.text);
      if (thinking >= THINKING_AT_ONCE) throw new HttpError(429, "crowded", "Several voices are still being answered");
      const selection = isObject(body.selection) ? body.selection : typeof body.selection === "string" ? { citizen: body.selection } : {};
      const asked = village;
      const reading = await asOne(() => interpretWill(text, { sim: asked.sim, gateway, godModel, language: asked.sim.language, selection, previous: asked.lastWill, pending: asked.vigil?.list() ?? [], held }));
      if (village !== asked) throw new HttpError(409, "village_changed", "That village is gone; the order was not carried out");
      const byModel = reading.source === "model";
      const consent = held && village.held === held ? (byModel ? reading.kind : readConsent(text)) : null;
      village.held = null;
      if (consent === "confirm") return { ...fulfilWill(held.text, held.reading), source: byModel ? "model" : "player" };
      if (consent === "decline") return answerWill({ ...reading, ok: true, source: byModel ? "model" : "player", note: (byModel && reading.note) || noteFor("restrained", asked.sim.language) });
      if (held && !byModel && !reading.actions.length && !reading.later?.length && !reading.forget) return hold(held.text, held.question, { ...held.reading, capped: reading.capped });
      const question = !byModel || reading.ask || reading.doubt ? warningFor(asked.sim, reading) ?? reading.ask : null;
      return question ? hold(text, question, reading) : fulfilWill(text, reading);
    },
    say(body) {
      const citizen = requireCitizen(body.to);
      const text = requireText(body.text);
      if (!citizen.alive) throw new HttpError(409, "dead", "The dead do not answer");
      const result = village.sim.playerSay(citizen.id, text);
      return isObject(result) ? plain(result) : { ok: result !== false };
    },
    attend: (body) => village.sim.attend(requireCitizen(body.to).id, { keep: body.keep === true }),

    async rivalChat(body) {
      if (!village.rival) throw new HttpError(503, "no_rival", "There is no other god here");
      if (typeof body.confirm === "boolean") {
        const settled = village.rival.settle(body.confirm, body.id);
        if (!settled) return { ok: false, reply: "", results: [], expired: true };
        sendStatus();
        return { ok: true, reply: settled.reply, results: plain(settled.results), source: "player" };
      }
      const text = requireText(body.text);
      if (thinking >= THINKING_AT_ONCE) throw new HttpError(429, "crowded", "The other god is already answering several voices");
      const answer = await asOne(() => village.rival.converse(text));
      sendStatus();
      return { ok: true, reply: answer?.reply ?? "", results: plain(answer?.results ?? []), source: answer?.source, ...(answer?.ask && { ask: answer.ask }), ...(answer?.capped && { capped: true }) };
    },
    rivalSettings(body) {
      const { rival } = village;
      if (!rival) throw new HttpError(503, "no_rival", "There is no other god here");
      if (body.temper !== undefined && !TEMPERS.includes(body.temper)) throw new HttpError(400, "bad_temper", `temper must be one of ${TEMPERS.join(", ")}`);
      if (typeof body.enabled === "boolean") rival.setEnabled(body.enabled);
      if (body.temper !== undefined) rival.setTemper(body.temper);
      sendStatus();
      return { ok: true, rival: rivalState() };
    },
    setBudget({ cap }) {
      if (!budget?.choose) throw new HttpError(503, "no_budget", "This village does not spend on models");
      const amount = typeof cap === "number" && cap >= 0 && cap <= MAX_CAP;
      if (!amount && cap !== "off" && cap !== "env") throw new HttpError(400, "bad_budget", `cap must be a number from 0 to ${MAX_CAP}, "off" for no limit, or "env"`);
      budget.choose(amount ? cap : cap === "off" ? Infinity : null);
      const saved = saveNow();
      sendStatus();
      return { ok: true, saved: saved && store.persistent, budget: budget.status() };
    },
    setSim(body) {
      const { sim, mind, rival } = village;
      const speed = body.speed === undefined ? null : parseSpeed(body.speed);
      if (body.language !== undefined && !LANGUAGES.includes(body.language)) throw new HttpError(400, "bad_language", "language must be es or en");
      if (speed !== null) sim.speed = speed;
      if (typeof body.paused === "boolean") sim.paused = body.paused;
      if (body.language !== undefined) {
        sim.language = body.language;
        mind?.setLanguage?.(body.language);
        rival?.setLanguage?.(body.language);
      }
      sendPatch({ sim: simState() });
      return { ok: true, ...simState() };
    },
    async reset(body) {
      if (resetting) throw new HttpError(409, "busy", "A new village is already being founded");
      if (body.seed !== undefined && !["string", "number"].includes(typeof body.seed)) throw new HttpError(400, "bad_seed", "seed must be text or a number");
      saveNow();
      const seed = body.seed === undefined || body.seed === "" ? randomUUID().slice(0, 8) : String(body.seed).slice(0, 80);
      await move({ seed, language: village.sim.language });
      rebuilds = 0;
      saveNow();
      return { ok: true, village: village.id, seed: village.sim.world?.seed };
    },

    avatar(body) {
      const { avatar } = village.sim;
      if (!avatar) throw new HttpError(503, "no_avatar", "The avatar is not available");
      if (body.enter) {
        const enter = isObject(body.enter) ? body.enter : {};
        const form = Object.hasOwn(AVATAR_FORMS, enter.form) ? enter.form : "human";
        const request = { form };
        if (Number.isFinite(enter.x) && Number.isFinite(enter.y)) Object.assign(request, { x: enter.x, y: enter.y });
        if (typeof enter.name === "string" && enter.name.trim()) request.name = enter.name.trim().slice(0, 40);
        const result = avatar.enter(request);
        controller = null;
        abandonedAt = 0;
        return { ok: result?.ok !== false, ...(isObject(result) ? plain(result) : {}), avatar: plain(avatar.snapshot()) };
      }
      if (body.leave) {
        stopAvatar();
        avatar.leave();
        controller = null;
        return { ok: true, avatar: plain(avatar.snapshot()) };
      }
      if (isObject(body.act)) {
        if (!AVATAR_ACTS.includes(body.act.kind)) throw new HttpError(400, "unknown_act", "Unknown act");
        if (!avatar.active) throw new HttpError(409, "not_inside", "You are not walking among them");
        if (!controller) abandonedAt = 0;
        const act = { ...body.act };
        if (act.text !== undefined) act.text = requireText(act.text);
        const result = plain(avatar.act(act));
        sendPatch();
        return result;
      }
      throw new HttpError(400, "bad_request", "Expected enter, leave or act");
    },
    avatarInput(socket, input) {
      const { avatar } = village.sim;
      if (!avatar?.active) return;
      const moving = input.dx !== 0 || input.dy !== 0;
      if (!moving && controller && controller !== socket) return;
      controller = socket;
      abandonedAt = 0;
      inputAt = moving ? performance.now() : 0;
      avatar.input(input);
    },
    releaseAvatar(socket) {
      if (controller !== socket) return;
      controller = null;
      stopAvatar();
      if (village.sim.avatar?.active) abandonedAt = performance.now();
    },
  };
}
