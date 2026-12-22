import { DAY_SECONDS } from "../shared/content.js";
import { createRng } from "../shared/rng.js";
import { onlyAsks, readOrder, settleOrder } from "../divine/orders.js";
import { feasible } from "../sim/tasks.js";
import { styleFor } from "../sim/identity.js";
import { answerPlayer as deliverAnswer } from "../sim/playertalk.js";
import { cannotLine, joinCall } from "../sim/replies.js";
import { NAMES, t as phrase } from "../sim/text.js";
import { modelById } from "./catalog.js";
import { improvise, knowsThread } from "./folk.js";
import { parseReply, soundsLike } from "./parse.js";
import { genderOf, indexOfCitizen, personaFor } from "./personas.js";
import { buildScene, orderLabel, renderSystem, renderUser } from "./prompts.js";

const TICK_MS = 120;
const HEARING = 9;
const MIN_PLAN_MS = 16_000;
const MAX_PLAN_MS = 8 * 60_000;
const TALK_TRIES_MS = [11_000, 8_000];
const LOG_LIMIT = 24;
const CROWD_LINES = 220;
const MAX_PLANS_IN_FLIGHT = 4;
const ANSWER_TOKENS = { talk: 340, whisper: 260, reply: 200, plan: 300 };
const TYPICAL_PLAN = { chars: 5200, maxTokens: ANSWER_TOKENS.plan };
const TEMPER_MAP = {
  social: (temper) => 0.25 + temper.humor * 0.35 + temper.warmth * 0.35,
  brave: (temper) => temper.nerve,
  pious: (temper) => temper.faith,
  warm: (temper) => temper.warmth,
};

const OFFER = /[^.!?¡¿;,]*\b(te (doy|traigo|regalo|pago|consigo|ayudo|cuido)|a cambio|i('ll| will| can) (give|bring|help|pay)( you)?|in (return|exchange))\b[^.!?¡¿;,]*[.!?;,]?/giu;
const withoutOffer = (text) => text.replace(OFFER, " ").replace(/\s+/g, " ").trim();

const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function createMind({ gateway, budget, language = "es", now = Date.now } = {}) {
  if (budget) gateway.useBudget?.(budget);

  let sim = null;
  let spoken = language;
  let rng = createRng("mind");
  let stopped = false;
  let lastTick = -Infinity;
  let handledEvents = [];
  let crowdLines = [];
  let subscriptions = [];
  const heads = new Map();
  const talkLimits = new WeakMap();
  const stats = { plans: 0, replies: 0, talks: 0, whispers: 0, improvised: 0, folklore: 0, borrowed: 0, discarded: 0 };

  function headOf(id) {
    if (!heads.has(id)) {
      heads.set(id, {
        token: 0, working: null, nextPlanAt: now() + 1500 + indexOfCitizen(id) * 900, lastPlanAt: 0, urgency: 0,
        heard: null, whisperAt: null, ready: null, turnKey: null, log: [], lines: [], moment: null, introduced: false,
      });
    }
    return heads.get(id);
  }

  const alive = (citizen) => Boolean(citizen?.alive);

  function chooseModel(citizen, purpose, exclude = null) {
    const size = { chars: 5200, maxTokens: ANSWER_TOKENS[purpose] };
    const own = gateway.pickModel(citizen.modelId, purpose, size, { exclude });
    if (!own) return null;
    const picked = purpose === "reply" ? gateway.everydayModel?.(own, purpose, size, indexOfCitizen(citizen.id)) ?? own : own;
    return gateway.canThink(picked, purpose, size).ok ? picked : null;
  }

  function begin(citizen, purpose) {
    const head = headOf(citizen.id);
    head.token++;
    head.working = purpose;
    citizen.busy = true;
    return head.token;
  }

  function finish(citizen, token) {
    const head = headOf(citizen.id);
    if (head.token !== token) return;
    head.working = null;
    citizen.busy = false;
  }

  const isCurrent = (citizen, token) => !stopped && headOf(citizen.id).token === token && alive(citizen);

  async function consult(citizen, purpose, scene, { modelId, timeoutMs, retries, replyTo = null, acceptProse = false }) {
    if (modelId !== citizen.modelId) stats.borrowed++;
    const answer = await gateway.chat({
      modelId, purpose, timeoutMs, retries, scene,
      system: renderSystem(scene),
      user: renderUser(scene),
      maxTokens: ANSWER_TOKENS[purpose],
      session: citizen.id,
    });
    const people = [{ id: citizen.id, name: citizen.name }, ...scene.people.filter((person) => person.alive)];
    const reply = parseReply(answer.text, { options: scene.options, people, selfId: citizen.id, replyTo, acceptProse, language: spoken });
    if (!reply) throw new Error("unreadable answer");
    const lentMind = modelId === citizen.modelId ? null : modelById(modelId)?.name ?? modelId;
    if ((citizen.lentMind ?? null) !== lentMind) {
      citizen.lentMind = lentMind;
      sim.touch?.(citizen);
    }
    const { lines } = headOf(citizen.id);
    if (reply.thought && soundsLike(reply.thought, lines)) reply.thought = "";
    if (reply.say && (purpose === "plan" || purpose === "reply") && soundsLike(reply.say.text, lines)) reply.say = null;
    return reply;
  }

  function improviseReply(scene, citizen, replyTo) {
    if (replyTo === "player") stats.improvised++;
    else stats.folklore++;
    const people = [{ id: citizen.id, name: citizen.name }, ...scene.people];
    return parseReply(JSON.stringify(improvise(scene, rng)), { options: scene.options, people, selfId: citizen.id, replyTo });
  }

  function noteLine(head, who, text) {
    head.log.push({ who, text, day: sim.day });
    if (head.log.length > LOG_LIMIT) head.log = head.log.slice(-LOG_LIMIT);
  }

  function rememberOwnLine(head, text) {
    head.lines.push(text);
    if (head.lines.length > 14) head.lines.shift();
    crowdLines.push(text);
    if (crowdLines.length > CROWD_LINES) crowdLines = crowdLines.slice(-CROWD_LINES);
  }

  function sceneFor(citizen, kind, extra = {}) {
    const head = headOf(citizen.id);
    return buildScene(sim, citizen, { kind, language: spoken, moment: head.moment, recentLines: head.lines, crowdLines, ...extra });
  }

  function applyFeelings(citizen, feel, opinion) {
    for (const [id, delta] of Object.entries(feel)) {
      if (id === "player") {
        const { belief } = citizen;
        if (!belief) continue;
        belief.faith = clamp((belief.faith ?? 0) + delta * 0.5);
        belief.fear = clamp((belief.fear ?? 0) - delta * 0.4);
      } else if (citizen.relations?.[id]) {
        citizen.relations[id].affinity = clamp(citizen.relations[id].affinity + delta * 0.6, -1, 1);
      }
    }
    if (opinion && citizen.belief) citizen.belief.opinion = opinion;
  }

  function applyInnerLife(citizen, reply) {
    const head = headOf(citizen.id);
    if (reply.thought && reply.thought !== citizen.thought) {
      citizen.thought = reply.thought;
      rememberOwnLine(head, reply.thought);
      sim.emit("thought", { from: citizen.id, fromName: citizen.name, text: reply.thought });
    }
    if (reply.goal && reply.goal !== citizen.goal) {
      citizen.goal = reply.goal;
      sim.emit("goal", { from: citizen.id, fromName: citizen.name, text: reply.goal });
    }
    if (reply.bio && !head.introduced && citizen.persona?.archetype) citizen.bio = reply.bio;
    applyFeelings(citizen, reply.feel, reply.opinion);
    if (reply.remember) sim.remember(citizen, reply.remember, 0.65);
    sim.touch?.(citizen);
  }

  function act(citizen, action) {
    if (!action || !alive(citizen)) return { ok: false };
    if (citizen.task?.source === "god") return { ok: false };
    const current = citizen.task?.action;
    const params = citizen.task?.params;
    const same = current === action.action && Object.entries(action).every(([key, value]) => key === "action" || params?.[key] === value);
    if (same && citizen.task.source === "mind") return { ok: true };
    return sim.startTask(citizen, action, "mind");
  }

  function carryErrand(citizen, action, text) {
    headOf(citizen.id).errand = action?.action === "talk" && action.to ? { to: action.to, text, t: sim.time } : null;
  }

  function hear(event) {
    const citizen = sim.citizen(event.to);
    if (!alive(citizen)) return;
    const head = headOf(citizen.id);
    noteLine(head, "them", event.text);
    head.heard = { text: head.heard ? `${head.heard.text} ${event.text}` : event.text, voice: event.voice ?? !sim.avatar?.active };
  }

  async function answerPlayer(citizen) {
    const head = headOf(citizen.id);
    const { text, voice } = head.heard;
    head.heard = null;
    head.ready = null;
    const token = begin(citizen, "talk");
    const { avatar } = sim;
    const dialogue = {
      with: { id: "player", name: avatar?.nameFor?.(citizen) ?? avatar?.name ?? "" },
      channel: voice ? "voice" : "presence",
      form: avatar?.form ?? "human",
      turns: head.log.slice(-12),
      heard: text,
    };
    const scene = sceneFor(citizen, "talk", { dialogue });
    scene.me.sleeping ||= Boolean(citizen.playerTalk?.wasAsleep);
    if (!isLive()) addRequestedOption(scene, citizen, text);

    let trouble = gateway.status?.().mode === "live" ? "models" : null;
    const first = chooseModel(citizen, "talk");
    if (trouble && !first && gateway.canThink(citizen.modelId, "talk", { chars: 5200, maxTokens: ANSWER_TOKENS.talk }).reason === "hourly_cap") trouble = "budget";
    let reply = await consultTwice(citizen, "talk", scene, token, first, { replyTo: "player", acceptProse: true }, (answer) => answer.say);
    if (!isCurrent(citizen, token)) return void stats.discarded++;
    finish(citizen, token);
    if (citizen.playerTalk?.answered) return void stats.discarded++;
    if (reply) trouble = isLive() ? null : "offline";
    const deed = reply ? settle(citizen, reply) : null;
    if (!reply && isLive()) addRequestedOption(scene, citizen, text);
    reply ??= improviseReply(scene, citizen, "player");
    head.moment = null;
    head.nextPlanAt = Math.max(head.nextPlanAt, now() + 12_000);
    stats.talks++;
    applyInnerLife(citizen, reply);
    const line = [reply.say?.text || "…", deed?.excuse].filter(Boolean).join(" ");
    noteLine(head, "me", line);
    rememberOwnLine(head, line);
    const action = reply.follow === false ? { release: true } : reply.follow === true ? { action: "go", place: "player" } : deed ? deed.action : reply.action;
    if (isLive()) for (const other of joinCall(sim, text, action)) act(other, action.place === "player" ? { ...action, seconds: 40 } : action);
    const waiting = Boolean(citizen.playerTalk);
    deliverAnswer(sim, citizen, line, reply.say?.tone ?? "neutral", action ?? null, trouble ? { scripted: trouble } : {});
    carryErrand(citizen, action, text);
    if (waiting || !action) return;
    if (action.release) citizen.followingPlayer = false;
    else act(citizen, action);
  }

  const isLive = () => gateway.status?.().mode !== "mock";

  async function consultTwice(citizen, purpose, scene, token, first, options, accept = () => true) {
    for (const [attempt, timeoutMs] of TALK_TRIES_MS.entries()) {
      const modelId = attempt === 0 ? first : chooseModel(citizen, purpose, first) ?? first;
      if (!modelId) return null;
      try {
        const reply = await consult(citizen, purpose, scene, { modelId, timeoutMs, retries: 0, ...options });
        if (accept(reply)) return reply;
      } catch {}
      if (!isCurrent(citizen, token)) return null;
    }
    return null;
  }

  function settle(citizen, { action, unlisted }) {
    if (!action && !unlisted) return { action };
    const wanted = action ?? settleOrder(sim, unlisted);
    const { action: id, ...params } = wanted;
    const able = feasible(sim, citizen, { action: id, params });
    return able.ok ? { action: wanted } : { action: null, excuse: cannotLine(sim, citizen, able.reason) };
  }

  function addRequestedOption(scene, citizen, text) {
    if (onlyAsks(text)) return;
    let order = null;
    try {
      order = readOrder(sim, withoutOffer(text), { subject: citizen });
    } catch {
      return;
    }
    if (!order) return;
    const { action, ...params } = order;
    const known = scene.options.findIndex((option) => option.action === action && Object.entries(params).every(([key, value]) => option.params?.[key] === value));
    const option = known >= 0 ? scene.options.splice(known, 1)[0] : { action, params, label: orderLabel(sim, spoken, action, params), distance: 0 };
    const able = known >= 0 ? { ok: true } : feasible(sim, citizen, { action, params });
    if (!able.ok) {
      scene.hindrance = { label: option.label, reason: able.reason };
      return;
    }
    scene.options.unshift(option);
    scene.requested = option;
  }

  async function answerWhisper(citizen, whisper) {
    const head = headOf(citizen.id);
    head.whisperAt = whisper.t;
    const modelId = chooseModel(citizen, "whisper");
    const token = begin(citizen, "whisper");
    const scene = sceneFor(citizen, "whisper", {
      dialogue: { with: { id: "player", name: whisper.byName ?? "" }, channel: "voice", form: "light", turns: head.log.slice(-8), heard: whisper.text },
    });
    if (!isLive()) addRequestedOption(scene, citizen, whisper.text);
    let reply = await consultTwice(citizen, "whisper", scene, token, modelId, {});
    if (!isCurrent(citizen, token)) return void stats.discarded++;
    const deed = reply ? settle(citizen, reply) : null;
    if (!reply && isLive()) addRequestedOption(scene, citizen, whisper.text);
    reply ??= improviseReply(scene, citizen, null);
    if (deed?.excuse) reply.thought = `${reply.thought ?? ""} ${deed.excuse}`.trim();
    finish(citizen, token);
    noteLine(head, "them", whisper.text);
    head.nextPlanAt = Math.max(head.nextPlanAt, now() + 12_000);
    stats.whispers++;
    applyInnerLife(citizen, reply);
    const action = deed ? deed.action : reply.action;
    carryErrand(citizen, action, whisper.text);
    act(citizen, action);
  }

  function limitOf(talk) {
    if (!talkLimits.has(talk)) {
      const affinity = Math.abs(sim.citizen(talk.a)?.relations?.[talk.b]?.affinity ?? 0);
      talkLimits.set(talk, 3 + (rng.chance(0.55) ? 1 : 0) + (rng.chance(affinity) ? 1 : 0));
    }
    return talkLimits.get(talk);
  }

  const turnKeyOf = (talk) => `${talk.id}:${talk.turns.length}`;

  function followConversation(talk) {
    const citizen = sim.citizen(talk.turn);
    if (!alive(citizen)) return;
    const head = headOf(citizen.id);
    const key = turnKeyOf(talk);
    if (head.ready?.key === key) {
      if (sim.time < talk.nextAt) return;
      const { reply } = head.ready;
      head.ready = null;
      citizen.busy = false;
      applyInnerLife(citizen, reply);
      rememberOwnLine(head, reply.say.text);
      stats.replies++;
      sim.say(citizen, talk.a === citizen.id ? talk.b : talk.a, reply.say.text, reply.say.tone);
      return;
    }
    if (talk.turns.length >= limitOf(talk) || head.turnKey === key || head.working === "talk" || head.working === "reply" || head.heard) return;
    const modelId = chooseModel(citizen, "reply");
    head.turnKey = key;
    const other = sim.citizen(talk.a === citizen.id ? talk.b : talk.a);
    const answerable = modelId && (talk.turns.length > 0 || !other || chooseModel(other, "reply"));
    if (answerable) replyTo(citizen, talk, key, modelId);
    else replyFromFolklore(citizen, talk, key);
  }

  function sceneOfTalk(citizen, talk) {
    const other = sim.citizen(talk.a === citizen.id ? talk.b : talk.a);
    const { errand } = headOf(citizen.id);
    const turns = talk.turns.map((turn) => ({ who: turn.from === citizen.id ? "me" : "them", text: turn.text }));
    return sceneFor(citizen, "reply", {
      dialogue: {
        with: { id: other.id, name: other.name },
        channel: "presence",
        turns,
        heard: turns.at(-1)?.who === "them" ? turns.at(-1).text : "",
        closing: talk.turns.length >= limitOf(talk) - 1,
        topic: talk.topic ?? null,
        opener: talk.a === citizen.id,
        errand: errand?.to === other.id && !turns.some((turn) => turn.who === "me") && sim.time - errand.t < DAY_SECONDS / 2 ? errand.text : "",
        work: talk.topic === "teach" ? NAMES[spoken].work[talk.work] ?? "" : "",
        third: talk.third ? sim.citizen(talk.third)?.name ?? "" : "",
      },
    });
  }

  function replyFromFolklore(citizen, talk, key) {
    const scene = sceneOfTalk(citizen, talk);
    const { heard, with: other } = scene.dialogue;
    if (heard && !knowsThread(heard, spoken)) return;
    const reply = improviseReply(scene, citizen, other.id);
    if (reply?.say) headOf(citizen.id).ready = { key, reply: { ...reply, thought: "" } };
  }

  async function replyTo(citizen, talk, key, modelId) {
    const head = headOf(citizen.id);
    const token = begin(citizen, "reply");
    const scene = sceneOfTalk(citizen, talk);
    const { with: other } = scene.dialogue;
    let reply = null;
    try {
      reply = await consult(citizen, "reply", scene, { modelId, timeoutMs: 18_000, retries: 0, replyTo: other.id });
    } catch {
      reply = null;
    }
    if (!isCurrent(citizen, token)) return void stats.discarded++;
    head.working = null;
    const stillMine = sim.conversations?.get(talk.id) === talk && talk.turn === citizen.id && turnKeyOf(talk) === key;
    if (reply?.say && stillMine) head.ready = { key, reply };
    else citizen.busy = false;
  }

  function planDelay(citizen, head) {
    const model = modelById(citizen.modelId);
    const crowd = sim.citizens.filter(alive);
    const pace = gateway.budget?.planUsdPerSecond?.() ?? Infinity;
    const costOf = (id) => Math.max(1e-6, gateway.estimate(id, TYPICAL_PLAN).expected);
    if (!model || model.price.in + model.price.out === 0 || pace === Infinity) return (26_000 + rng.next() * 22_000) * (1 - head.urgency * 0.5);
    const own = costOf(citizen.modelId);
    const weights = crowd.reduce((sum, other) => sum + costOf(other.modelId) ** 0.3, 0);
    const seconds = (own ** 0.7 * weights) / pace;
    return clamp(seconds * 1000 * (0.8 + rng.next() * 0.4) * (1 - head.urgency * 0.45), MIN_PLAN_MS, MAX_PLAN_MS);
  }

  function readyToPlan(citizen, moment) {
    const head = headOf(citizen.id);
    return alive(citizen) && !citizen.sleeping && !head.working && !citizen.conversation && !citizen.reaction && !citizen.playerTalk && citizen.task?.source !== "god" && moment >= head.nextPlanAt;
  }

  async function plan(citizen, modelId) {
    const head = headOf(citizen.id);
    const token = begin(citizen, "plan");
    const firstThought = !head.introduced && head.lastPlanAt === 0 && sim.day <= 1 && Boolean(citizen.persona?.archetype);
    const scene = sceneFor(citizen, "plan", { firstThought });
    let reply = null;
    try {
      reply = await consult(citizen, "plan", scene, { modelId });
    } catch {
      reply = null;
    }
    if (!isCurrent(citizen, token)) return void stats.discarded++;
    finish(citizen, token);
    head.lastPlanAt = now();
    head.nextPlanAt = now() + planDelay(citizen, head);
    head.urgency = 0;
    if (!reply) return;
    head.moment = null;
    stats.plans++;
    applyInnerLife(citizen, reply);
    head.introduced = true;
    carryOut(citizen, reply);
  }

  function carryOut(citizen, reply) {
    const { say, action } = reply;
    const listener = say?.to && say.to !== "player" ? sim.citizen(say.to) : null;
    const reachable = alive(listener) && !listener.sleeping;
    if (say) rememberOwnLine(headOf(citizen.id), say.text);
    if (say && reachable && (!action || action.action === "talk") && gap(citizen, listener) < 26) {
      if (act(citizen, { action: "talk", to: listener.id, text: say.text, tone: say.tone }).ok) return;
    }
    if (say && action?.action !== "talk") {
      const audience = sim.citizens.some((other) => other !== citizen && alive(other) && gap(other, citizen) < HEARING);
      const toPlayer = say.to === "player" && sim.avatar?.active && gap(sim.avatar, citizen) < HEARING;
      if (toPlayer) sim.say(citizen, "player", say.text, say.tone);
      else if (audience) sim.say(citizen, null, say.text, say.tone);
    }
    act(citizen, action);
  }

  function stirNearby({ x, y }, text, { radius = 16, urgency = 0.7 } = {}) {
    const moment = now();
    for (const citizen of sim.citizens) {
      if (!alive(citizen) || (Number.isFinite(x) && gap(citizen, { x, y }) > radius)) continue;
      const head = headOf(citizen.id);
      if (text) head.moment = text;
      head.urgency = Math.max(head.urgency, urgency);
      head.nextPlanAt = Math.min(head.nextPlanAt, moment + 1000 + rng.next() * 9000);
    }
  }

  const EVENTS = {
    playerSay: hear,
    taskDone({ from, source, ok }) {
      if (source === "instinct" && ok) return;
      const citizen = sim.citizen(from);
      if (!alive(citizen)) return;
      const head = headOf(from);
      const soonest = head.lastPlanAt + planDelay(citizen, head) * 0.55;
      head.nextPlanAt = Math.min(head.nextPlanAt, Math.max(now() + 600, soonest));
    },
    died: ({ from, fromName }) => stirNearby(sim.citizen(from) ?? {}, momentText("died", { name: fromName })),
    attack: ({ target }) => stirNearby(sim.citizen(target) ?? {}, momentText("attack"), { urgency: 1 }),
    built: ({ name, building }) => stirNearby(sim.world.buildings.get(building) ?? {}, momentText("built", { name }), { urgency: 0.4 }),
    law: ({ text }) => stirNearby({}, momentText("law", { name: text }), { urgency: 0.2 }),
    proposal: ({ text, byName }) => stirNearby({}, momentText("proposal", { name: text, by: byName }), { urgency: 0.3 }),
    revived: ({ fromName }) => stirNearby({}, momentText("revived", { name: fromName }), { urgency: 0.6 }),
    bond({ a, b, kind }) {
      for (const [id, otherId] of [[a, b], [b, a]]) {
        const other = sim.citizen(otherId);
        if (other) headOf(id).moment = momentText(`bond_${kind}`, { name: other.name });
      }
    },
    arrived({ from, newcomer }) {
      if (!newcomer) return;
      const citizen = sim.citizen(from);
      if (!citizen) return;
      citizen.persona ??= { archetype: null, gender: genderOf(citizen.name) };
      settleModels();
    },
    power({ power, params, affected, ok }) {
      if (ok === false || power !== "persona" || !(params?.trait || params?.bio)) return;
      for (const id of affected ?? []) {
        const citizen = sim.citizen(id);
        if (citizen) citizen.persona = { archetype: null, gender: citizen.persona?.gender ?? genderOf(citizen.name) };
      }
    },
  };

  const MOMENTS = {
    es: {
      died: "Murió {name}.", attack: "Una fiera atacó a alguien del pueblo.", built: "Terminaron de construir {name}.", law: "Hay una ley nueva: {name}.", proposal: "{by} propuso una ley: {name}.",
      revived: "{name} volvió de la muerte.", bond_friend: "{name} y vos ahora son amigos de verdad.", bond_rival: "{name} y vos ya no se soportan.", bond_love: "{name} y vos se enamoraron.",
    },
    en: {
      died: "{name} died.", attack: "A beast attacked someone from the village.", built: "{name} is finished.", law: "There is a new law: {name}.", proposal: "{by} proposed a law: {name}.",
      revived: "{name} came back from the dead.", bond_friend: "You and {name} are true friends now.", bond_rival: "You and {name} can't stand each other anymore.", bond_love: "You and {name} fell in love.",
    },
  };

  function momentText(key, vars = {}) {
    return (MOMENTS[spoken] ?? MOMENTS.es)[key]?.replace(/\{(\w+)\}/g, (_, name) => vars[name] ?? "…") ?? null;
  }

  function onEvent(event) {
    if (event.type === "playerSay") hear(event);
    else if (EVENTS[event.type]) handledEvents.push(event);
  }

  function onGateway({ modelId, state, reason }) {
    if (!sim || stopped) return;
    sim.emit("mind", { modelId, modelName: modelById(modelId)?.name ?? modelId, state, reason });
    if (state === "missing") settleModels();
  }

  function settleModels() {
    const pool = gateway.assignable?.() ?? [];
    if (!pool.length) return;
    const load = new Map(pool.map((model) => [model.id, 0]));
    for (const citizen of sim.citizens) if (load.has(citizen.modelId)) load.set(citizen.modelId, load.get(citizen.modelId) + 1);
    for (const citizen of sim.citizens) {
      if (load.has(citizen.modelId)) continue;
      const model = pool.reduce((best, entry) => (load.get(entry.id) < load.get(best.id) ? entry : best));
      load.set(model.id, load.get(model.id) + 1);
      citizen.modelId = model.id;
      citizen.modelName = model.name;
      if (model.provider !== "mock") citizen.color = model.color;
      sim.touch?.(citizen);
    }
  }

  function settleWhispers() {
    const waiting = [];
    for (const citizen of sim.citizens) {
      const { whisper } = citizen;
      const head = headOf(citizen.id);
      if (!whisper || whisper.t === head.whisperAt) continue;
      if (head.whisperAt === null && sim.time - whisper.t > 60) head.whisperAt = whisper.t;
      else if (!alive(citizen)) head.whisperAt = whisper.t;
      else if (head.working !== "talk" && !head.heard) waiting.push(citizen);
    }
    const personal = waiting.filter((citizen) => !citizen.whisper.omen);
    const crowd = waiting.filter((citizen) => citizen.whisper.omen);
    for (const citizen of personal.slice(0, 3)) answerWhisper(citizen, citizen.whisper);
    if (crowd.length) {
      const chosen = [...crowd].sort(() => rng.next() - 0.5).slice(0, 3);
      for (const citizen of crowd) {
        if (chosen.includes(citizen)) answerWhisper(citizen, citizen.whisper);
        else headOf(citizen.id).whisperAt = citizen.whisper.t;
      }
    }
  }

  function settlePlans(moment) {
    const planning = [...heads.values()].filter((head) => head.working === "plan").length;
    if (planning >= MAX_PLANS_IN_FLIGHT) return;
    const [next] = sim.citizens
      .filter((citizen) => readyToPlan(citizen, moment))
      .sort((a, b) => headOf(b.id).urgency - headOf(a.id).urgency || headOf(a.id).nextPlanAt - headOf(b.id).nextPlanAt);
    if (!next) return;
    const modelId = chooseModel(next, "plan");
    if (modelId) plan(next, modelId);
    else headOf(next.id).nextPlanAt = moment + 4000 + rng.next() * 6000;
  }

  function tick({ playerOnly = false } = {}) {
    if (!sim || stopped) return;
    const moment = now();
    if (moment - lastTick < TICK_MS) return;
    lastTick = moment;
    for (const citizen of sim.citizens) if (headOf(citizen.id).heard && alive(citizen)) answerPlayer(citizen);
    settleWhispers();
    if (playerOnly) return;
    const events = handledEvents;
    handledEvents = [];
    for (const event of events) EVENTS[event.type](event);
    for (const talk of sim.conversations?.values() ?? []) followConversation(talk);
    settlePlans(moment);
  }

  return {
    get live() {
      return isLive();
    },
    attach(target) {
      sim = target;
      spoken = sim.language ?? spoken;
      rng = createRng(`${sim.world?.seed ?? "mind"}:mind:${sim.day}`);
      subscriptions = [sim.on(onEvent), gateway.on?.(onGateway)].filter(Boolean);
      settleModels();
    },
    update: () => tick(),
    updatePaused: () => tick({ playerOnly: true }),
    stop() {
      stopped = true;
      for (const unsubscribe of subscriptions) unsubscribe();
      subscriptions = [];
      if (sim) for (const citizen of sim.citizens) citizen.busy = false;
    },
    setLanguage(next) {
      spoken = next === "en" ? "en" : "es";
    },
    canThink(citizen) {
      if (stopped || !sim || !alive(citizen)) return false;
      if (citizen.busy || citizen.playerTalk || headOf(citizen.id).ready) return true;
      const talk = citizen.conversation && sim.conversations?.get(citizen.conversation.id);
      if (talk?.spoken) return true;
      return Boolean(chooseModel(citizen, "reply"));
    },
    inventPersonas(citizens) {
      citizens.forEach((citizen) => embody(citizen));
      return Promise.resolve(citizens);
    },
    status: () => ({ thoughts: { ...stats, thinking: [...heads.values()].filter((head) => head.working).length } }),
    serialize: () => ({
      budget: gateway.budget?.serialize?.() ?? null,
      heads: Object.fromEntries([...heads].filter(([, head]) => head.log.length || head.introduced).map(([id, head]) => [id, { log: head.log, lines: head.lines, introduced: head.introduced, whisperAt: head.whisperAt }])),
    }),
    hydrate(saved) {
      gateway.budget?.hydrate?.(saved?.budget);
      for (const [id, { log = [], lines = [], introduced = false, whisperAt = null }] of Object.entries(saved?.heads ?? {})) Object.assign(headOf(id), { log, lines, introduced, whisperAt });
    },
  };

  function embody(citizen) {
    if (citizen.persona) return;
    const persona = personaFor({ seed: sim.world?.seed ?? "village", index: indexOfCitizen(citizen.id), language: spoken });
    citizen.persona = { archetype: persona.archetype, gender: persona.gender };
    rename(citizen, persona.name);
    Object.assign(citizen, { look: { ...citizen.look, ...styleFor(citizen.id, persona.name, persona.gender) }, age: persona.age, trait: persona.trait, bio: persona.bio, goal: persona.ambition.charAt(0).toUpperCase() + persona.ambition.slice(1) });
    if (citizen.temper) for (const [key, read] of Object.entries(TEMPER_MAP)) citizen.temper[key] = clamp(read(persona.temper), 0.05, 0.95);
    citizen.knownTrait = citizen.trait;
    if (citizen.skills && citizen.calling) {
      const best = Math.max(...Object.values(citizen.skills));
      citizen.skills[citizen.calling] = Math.min(citizen.skills[citizen.calling], 0.25);
      citizen.skills[persona.work] = Math.max(best, 0.5);
      citizen.calling = persona.work;
    }
    sim.touch?.(citizen);
  }

  function rename(citizen, name) {
    citizen.name = name;
    for (const building of sim.world?.buildings?.values() ?? []) {
      if (building.ownerId !== citizen.id || building.kind !== "house" || building.autoNamed === false) continue;
      building.name = phrase(spoken, "building.house", { owner: name.split(" ")[0] });
      sim.world.dirty?.buildings.add(building.id);
    }
  }
}
