import { DAY_SECONDS, START_STOCK } from "../shared/content.js";
import { createRng, hashSeed } from "../shared/rng.js";
import { World, generateWorld } from "./world/World.js";
import { createClimate } from "./society/Climate.js";
import { createSociety } from "./society/Society.js";
import { createWildlife } from "./society/Wildlife.js";
import { createAvatar } from "./Avatar.js";
import { witness } from "./belief.js";
import { museOn } from "./musing.js";
import { adoptTrait, createCitizen, hydrateCitizen, publicCitizen, remember, serializeCitizen, stir, tickCitizen, updateNeeds } from "./Citizen.js";
import { adoptStrayBuildings, assignHomes, completeBuilding, doneOf, foundVillage, shareHome } from "./Construction.js";
import { createEconomy } from "./economy.js";
import { createFate } from "./fate/Fate.js";
import { roomFor } from "./fate/family.js";
import { feelingsNow } from "./feelings.js";
import { arcText } from "./lore.js";
import { chooseInstinct, emergency } from "./instinct.js";
import { clamp, distance, faceToward, regainFooting, separate } from "./movement.js";
import { contextFor, optionsFor } from "./perception.js";
import { answerPlayer, attend, playerSay, updatePlayerTalk } from "./playertalk.js";
import { canConverse, cleanSpeech, hearAloud, leaveConversation, openConversation, takeTurn, toneOf, updateConversations, TALK_RANGE } from "./social.js";
import { createStock } from "./Stock.js";
import { advanceTask, cancelTask, startTask, wake } from "./tasks.js";
import { t } from "./text.js";

const MAX_STEP = 0.1;
const SLOW_STEP = 0.5;
const START_HOUR = 7;
const SAVE_VERSION = 2;
const COMPANY_RANGE = 4;
const BEAUTY_RANGE = 7;
const SPARED_HEALTH = 0.08;
const IMPACT_DRAINS = 6;
const THINKING_AGE = 6;
const FALLBACK_ROSTER = Array.from({ length: 8 }, (_, n) => ({ id: `v${n + 1}`, modelId: null, modelName: null }));

export function createSim({ seed = 1, roster, mind = null, language, saved = null } = {}) {
  const listeners = new Set();
  const people = saved ? saved.roster : roster?.length ? roster : FALLBACK_ROSTER;
  const dirty = { citizens: new Set(), removed: new Set(), stock: -1, fish: -1, society: -1, climate: "", sim: "", graves: false };
  let owed = 0;
  let slowClock = 0;
  let heldDrains = 0;

  const sim = {
    seed: saved?.seed ?? seed,
    language: (language ?? saved?.language) === "en" ? "en" : "es",
    paused: false,
    speed: 1,
    mind,
    rival: null,
    roster: people,
    time: saved?.time ?? (START_HOUR / 24) * DAY_SECONDS,
    foundedAt: saved?.foundedAt ?? (START_HOUR / 24) * DAY_SECONDS,
    celebrateUntil: 0,
    citizens: [],
    graves: [],
    chronicle: saved?.chronicle ?? [],
    conversations: new Map(),
    claims: new Map(),
    settled: new Set(saved?.settled ?? []),
    serial: { citizen: 0, conversation: 0, grave: 0, ...saved?.serial },

    get day() {
      return Math.floor(sim.time / DAY_SECONDS) + 1;
    },
    get hour() {
      return ((sim.time % DAY_SECONDS) / DAY_SECONDS) * 24;
    },
    get isNight() {
      return sim.hour >= 20.5 || sim.hour < 5.8;
    },
    get fish() {
      return sim.wildlife.fish;
    },
    get workshopOpen() {
      return hasWorkshop;
    },

    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    emit(type, fields = {}) {
      const event = { type, t: sim.time, day: sim.day, hour: Math.round(sim.hour * 100) / 100, ...fields };
      if (type === "power" && fields.ok && fields.power === "meteor") heldDrains = IMPACT_DRAINS;
      for (const fn of [...listeners]) fn(event);
      sim.fate?.notice(event);
      return event;
    },
    nextId: (kind) => ++sim.serial[kind],
    citizen: (id) => (id == null ? null : sim.citizens.find((c) => c.id === id) ?? null),
    living: () => sim.citizens.filter((c) => c.alive),
    touch: (c) => dirty.citizens.add(c.id),
    remember: (c, text, weight) => remember(sim, c, text, weight),
    startTask: (c, action, source) => startTask(sim, c, action, source),
    cancelTask(c) {
      if (c.conversation && c.conversation.with !== "player") leaveConversation(sim, c);
      if (c.reaction) c.reaction = null;
      cancelTask(sim, c);
      c.queued = null;
    },
    optionsFor: (c) => optionsFor(sim, c),
    contextFor: (c) => contextFor(sim, c),
    shareHome: (a, b) => shareHome(sim, a, b),
    completeBuilding: (building, by) => completeBuilding(sim, building, by),
    witness: (x, y, options) => witness(sim, x, y, options),
    playerSay: (id, text) => playerSay(sim, id, text),
    attend: (id, options) => attend(sim, id, options),
    mindFor: (c) => (sim.mind && !c.cradle && c.age >= THINKING_AGE && sim.mind.canThink?.(c) !== false ? sim.mind : null),
    rouse,
    hurt,
    kill,
    revive,
    addCitizen,
    welcomeNewcomer,
    removeCitizen,
    say,
    step,
    snapshot,
    tickState,
    drainPatch,
    serialize,
    citizenDetail,
  };
  let hasWorkshop = false;

  sim.rng = createRng(hashSeed(`${sim.seed}:sim`));
  sim.world = saved ? World.hydrate(saved.world) : generateWorld({ seed: sim.seed });
  sim.stock = createStock(saved?.stock ?? startingStock(people.length));
  sim.climate = createClimate(sim);
  sim.society = createSociety(sim);
  sim.wildlife = createWildlife(sim);
  sim.economy = createEconomy(sim);
  sim.avatar = createAvatar(sim);
  sim.fate = createFate(sim);
  if (saved) wakeVillage();
  else {
    foundVillage(sim, people);
    sim.serial.citizen = people.length;
  }
  hasWorkshop = doneOf(sim, "workshop").length > 0;
  sim.economy.refresh();

  function wakeVillage() {
    sim.climate.hydrate(saved.climate);
    sim.society.hydrate(saved.society);
    sim.wildlife.hydrate(saved.wildlife);
    sim.economy.hydrate(saved.economy);
    sim.graves = JSON.parse(JSON.stringify(saved.graves ?? []));
    sim.speed = saved.speed ?? 1;
    sim.citizens = saved.citizens.map((entry) => hydrateCitizen(sim, entry));
    sim.avatar.hydrate(saved.avatar);
    sim.fate.hydrate(saved.fate);
    sim.rng.restore(saved.rng);
    saved.citizens.forEach((entry, n) => {
      const c = sim.citizens[n];
      if (c.inside) wake(sim, c);
      c.sleeping = Boolean(c.cradle);
      if (c.alive && entry.resume) startTask(sim, c, { action: entry.resume.action, params: { ...entry.resume.params } }, entry.resume.source);
    });
  }

  function step(dt) {
    if (sim.paused || !(dt > 0)) return;
    owed += Math.min(dt, DAY_SECONDS);
    const pieces = Math.max(1, Math.ceil(owed / MAX_STEP - 1e-9));
    const slice = owed / pieces;
    owed = 0;
    for (let n = 0; n < pieces; n++) advance(slice);
  }

  function advance(dt) {
    const { day } = sim;
    sim.time += dt;
    if (sim.day !== day) sim.emit("day", { day: sim.day });
    sim.climate.update(dt);
    sim.world.update(dt, { season: sim.climate.season });
    sim.wildlife.update(dt);
    sim.economy.update(dt);
    slowClock += dt;
    if (slowClock >= SLOW_STEP) {
      sim.society.update(slowClock);
      hasWorkshop = doneOf(sim, "workshop").length > 0;
      adoptStrayBuildings(sim);
      if (sim.living().length < roomFor(sim) && sim.society.newcomerDue?.()) welcomeNewcomer();
      if (sim.living().length) sim.fate.update(slowClock);
      slowClock = 0;
    }
    sim.avatar.update(dt);
    updateConversations(sim, dt);
    for (const c of [...sim.citizens]) if (c.alive) live(c, dt);
    separate(sim, dt);
  }

  function live(c, dt) {
    c.moving = false;
    if (c.cradle) return;
    if (c.saying && sim.time >= c.saying.until) c.saying = null;
    c.slowClock += dt;
    if (c.slowClock >= SLOW_STEP) {
      updateNeeds(sim, c, c.slowClock);
      c.slowClock = 0;
      if (c.health <= 0) {
        kill(c, causeOf(c));
        return;
      }
      ponder(c);
    }
    if (!c.inside && regainFooting(sim, c, dt)) {
      if (c.path) c.path = null;
      return;
    }
    if (c.reaction && !c.conversation && c.task?.kind !== "douse") {
      sim.avatar.react(c, dt);
      if (c.reaction && !c.reaction.passive) return;
    }
    if (c.conversation) {
      if (c.conversation.with === "player") updatePlayerTalk(sim, c, dt);
      else if (!sim.conversations.has(c.conversation.id)) c.conversation = null;
      return;
    }
    if (c.task) {
      if (c.lookAt && c.task.step === "idle" && sim.avatar.active) faceToward(c, sim.avatar, dt);
      advanceTask(sim, c, dt);
      return;
    }
    if (c.lookAt && sim.avatar.active) faceToward(c, sim.avatar, dt);
    if (sim.time < c.pauseUntil) return;
    const action = chooseInstinct(sim, c);
    if (startTask(sim, c, action, "instinct").ok) return;
    if (startTask(sim, c, { action: "wander" }, "instinct").ok) return;
    c.pauseUntil = sim.time + 1;
  }

  function ponder(c) {
    for (const [key, until] of c.avoid) if (until <= sim.time) c.avoid.delete(key);
    adoptTrait(c);
    let company = 0;
    if (!c.inside) for (const o of sim.citizens) if (o !== c && o.alive && !o.inside && Math.abs(o.x - c.x) <= COMPANY_RANGE && Math.abs(o.y - c.y) <= COMPANY_RANGE && distance(o, c) <= COMPANY_RANGE) company++;
    if (sim.avatar.active && c.belief.fear < 0.5 && distance(c, sim.avatar) <= COMPANY_RANGE) company++;
    c.company = company;
    c.beauty = 0;
    for (const b of sim.world.buildings.values()) if (b.status === "done" && (b.kind === "garden" || b.kind === "statue") && Math.hypot(b.x + 1 - c.x, b.y + 1 - c.y) < BEAUTY_RANGE) c.beauty = 0.03;
    sim.avatar.perceive(c);
    if (c.needs.food < 0.05 && c.starvedDay !== sim.day) {
      c.starvedDay = sim.day;
      sim.remember(c, t(sim.language, "memory.hungry"), 0.6);
    }
    if (c.task?.source !== "god") {
      const urgent = emergency(sim, c);
      const heeds = urgent && (c.conversation?.with !== "player" || ["flee", "defend", "douse"].includes(urgent.action));
      if (heeds) {
        leaveConversation(sim, c);
        if (c.reaction && c.reaction.kind !== "flee") c.reaction = null;
        startTask(sim, c, urgent, "instinct");
      }
    }
    muse(c);
  }

  function muse(c) {
    if (sim.time < c.nextThoughtAt) return;
    c.nextThoughtAt = sim.time + sim.rng.range(90, 240);
    if (sim.mindFor(c) || c.sleeping || c.cradle) return;
    const thought = museOn(sim, c);
    if (!thought) return;
    c.thought = thought;
    sim.emit("thought", { from: c.id, fromName: c.name, text: c.thought });
  }

  const causeOf = (c) => (c.lastHurt && sim.time - c.lastHurt.t < 30 ? c.lastHurt.cause : c.failing && sim.time - c.failing.t < 5 ? c.failing.cause : c.needs.food <= 0 ? "hunger" : c.needs.energy <= 0 ? "exhaustion" : "wounds");

  function rouse(c) {
    if (!c.sleeping && !c.inside) return;
    if (c.cradle) return;
    if (c.task) cancelTask(sim, c);
    wake(sim, c);
    c.pauseUntil = sim.time + 1.5;
  }

  function hurt(c, damage, cause = "wounds", by = null) {
    if (!c?.alive) return false;
    const natural = !["player", "rival"].includes(by);
    const spared = natural && damage <= 1 && c.health - damage < SPARED_HEALTH && sim.fate.spares(c, cause);
    c.health = spared ? Math.min(c.health, SPARED_HEALTH) : clamp(c.health - damage);
    c.lastHurt = { t: sim.time, cause, by };
    stir(c, -Math.min(0.2, damage * 0.6));
    sim.touch(c);
    if (c.health > 0.001) return false;
    kill(c, cause, by);
    return true;
  }

  function kill(c, cause = "unknown", by = null) {
    if (!c?.alive) return false;
    leaveConversation(sim, c);
    cancelTask(sim, c);
    wake(sim, c);
    Object.assign(c, { alive: false, health: 0, reaction: null, saying: null, homeId: null, diedAt: sim.time, causeOfDeath: cause, lookAt: null, ledByPlayer: false, followingPlayer: false, moving: false, illness: null, plea: null, arc: null });
    const spot = sim.world.nearestWalkable(c.x, c.y, 6) ?? { x: c.x, y: c.y };
    sim.graves.push({ id: `g${sim.nextId("grave")}`, citizen: c.id, name: c.name, x: spot.x, y: spot.y, day: sim.day, cause });
    dirty.graves = true;
    const partner = sim.citizen(c.partnerId);
    if (partner) Object.assign(partner, { partnerId: null, married: false });
    sim.fate.onDeath(c, cause, by);
    sim.touch(c);
    sim.emit("died", { from: c.id, fromName: c.name, cause, by, age: c.age });
    return true;
  }

  function revive(c) {
    if (!c || c.alive) return false;
    sim.graves = sim.graves.filter((grave) => grave.citizen !== c.id);
    dirty.graves = true;
    for (const need of Object.keys(c.needs)) c.needs[need] = Math.max(c.needs[need], 0.6);
    const spot = sim.world.nearestWalkable(c.x, c.y, sim.world.size) ?? sim.world.center;
    Object.assign(c, { alive: true, health: 0.8, x: spot.x, y: spot.y, moodEvent: 0.15, pauseUntil: sim.time + 2, diedAt: null, partnerId: null, married: false, lastHurt: null, failing: null, cradle: null, returned: true });
    sim.fate.onRevival(c);
    c.belief.faith = clamp(c.belief.faith + 0.3);
    remember(sim, c, t(sim.language, "memory.revived"), 1);
    assignHomes(sim);
    sim.touch(c);
    sim.emit("revived", { from: c.id, fromName: c.name });
    return true;
  }

  function addCitizen(fields = {}) {
    let id;
    do id = `v${sim.nextId("citizen")}`;
    while (sim.citizen(id));
    const x = Number.isFinite(fields.x) ? fields.x : sim.world.center.x;
    const y = Number.isFinite(fields.y) ? fields.y : sim.world.center.y;
    const spot = sim.world.nearestWalkable(x, y, sim.world.size) ?? { x, y };
    const c = createCitizen(sim, { ...fields, id, x: spot.x, y: spot.y });
    c.parents = fields.parents ?? null;
    sim.citizens.push(c);
    sim.touch(c);
    if (fields.quiet) return c;
    remember(sim, c, t(sim.language, "memory.born"), 0.8);
    assignHomes(sim);
    sim.emit("arrived", { from: c.id, fromName: c.name, newcomer: true });
    return c;
  }

  function removeCitizen(id) {
    const c = sim.citizen(id);
    if (!c) return false;
    leaveConversation(sim, c);
    cancelTask(sim, c);
    for (const other of sim.citizens) {
      if (other.partnerId === id) other.partnerId = null;
      delete other.relations[id];
    }
    sim.citizens.splice(sim.citizens.indexOf(c), 1);
    sim.graves = sim.graves.filter((grave) => grave.citizen !== id);
    dirty.graves = true;
    dirty.citizens.delete(id);
    dirty.removed.add(id);
    return true;
  }

  function welcomeNewcomer() {
    const loads = people.map((entry) => ({ entry, n: sim.citizens.filter((c) => c.alive && c.modelId === entry.modelId).length }));
    const { entry } = loads.sort((a, b) => a.n - b.n)[0];
    const gate = sim.world.landmarks.find((mark) => mark.id === "beach") ?? sim.world.center;
    const c = addCitizen({ modelId: entry.modelId, modelName: entry.modelName, color: entry.color, x: gate.x, y: gate.y });
    startTask(sim, c, { action: "go", place: "center" }, "instinct");
  }

  function say(c, to, rawText, rawTone = "neutral") {
    const text = cleanSpeech(rawText);
    const tone = toneOf(rawTone);
    if (!c?.alive) return { ok: false, reason: t(sim.language, "fail.dead") };
    if (!text) return { ok: false, reason: t(sim.language, "fail.notext") };
    if (to === "player") {
      answerPlayer(sim, c, text, tone);
      return { ok: true };
    }
    if (to == null) {
      hearAloud(sim, c, text, tone);
      return { ok: true };
    }
    const other = sim.citizen(to);
    if (!other?.alive) return { ok: false, reason: t(sim.language, "fail.nobody") };
    const current = c.conversation && sim.conversations.get(c.conversation.id);
    if (current && c.conversation.with === to) {
      current.max = Math.max(current.max, Math.min(8, current.turns.length + 2));
      takeTurn(sim, current, c, text, tone, { fromMind: true });
      return { ok: true };
    }
    if (c.conversation?.with === "player") return startTask(sim, c, { action: "talk", to, text, tone }, "mind");
    if (distance(c, other) <= TALK_RANGE * 1.6 && canConverse(sim, other)) {
      leaveConversation(sim, c);
      const talk = openConversation(sim, c, other);
      if (talk) {
        takeTurn(sim, talk, c, text, tone, { fromMind: true });
        return { ok: true };
      }
    }
    leaveConversation(sim, c);
    return startTask(sim, c, { action: "talk", to, text, tone }, "mind");
  }

  function snapshot() {
    return {
      world: sim.world.snapshot(),
      citizens: sim.citizens.map((c) => ({ ...publicCitizen(c), tick: tickCitizen(c) })),
      animals: animalsNow(),
      fish: Math.floor(sim.wildlife.fish),
      stock: sim.stock.items(),
      society: sim.society.snapshot(),
      climate: sim.climate.snapshot(),
      graves: sim.graves.map((grave) => ({ ...grave })),
      avatar: sim.avatar.snapshot(),
      time: sim.time, day: sim.day, hour: sim.hour, light: sim.climate.light(), paused: sim.paused, speed: sim.speed, language: sim.language, seed: sim.seed,
    };
  }

  const animalsNow = () => sim.wildlife.animals.map(({ id, kind, x, y, facing, hp, state, size }) => ({ id, kind, x: round(x), y: round(y), facing: round(facing ?? 0), hp, state, size: round(size ?? 1) }));

  function tickState() {
    return {
      time: sim.time, day: sim.day, hour: sim.hour, light: sim.climate.light(), weather: sim.climate.weather,
      citizens: sim.citizens.map(tickCitizen),
      animals: animalsNow(),
      avatar: sim.avatar.snapshot(),
    };
  }

  function drainPatch() {
    if (heldDrains > 0) heldDrains--;
    const patch = heldDrains > 0 ? {} : sim.world.drainDirty();
    if (dirty.citizens.size) {
      patch.citizens = [...dirty.citizens].map(sim.citizen).filter(Boolean).map(publicCitizen);
      dirty.citizens.clear();
    }
    if (dirty.removed.size) {
      patch.removedCitizens = [...dirty.removed];
      dirty.removed.clear();
    }
    const changed = (key, stamp, read) => {
      if (dirty[key] === stamp) return;
      dirty[key] = stamp;
      patch[key] = read();
    };
    changed("stock", sim.stock.version, () => sim.stock.items());
    changed("fish", Math.floor(sim.wildlife.fish), () => Math.floor(sim.wildlife.fish));
    changed("society", sim.society.revision, () => sim.society.snapshot());
    changed("climate", `${sim.climate.revision}:${Math.round(sim.climate.temperature)}`, () => sim.climate.snapshot());
    changed("sim", `${sim.paused}:${sim.speed}:${sim.language}`, () => ({ paused: sim.paused, speed: sim.speed, language: sim.language }));
    if (dirty.graves) {
      patch.graves = sim.graves.map((grave) => ({ ...grave }));
      dirty.graves = false;
    }
    return patch;
  }

  function citizenDetail(id) {
    const c = sim.citizen(id);
    if (!c) return null;
    return {
      ...publicCitizen(c), memories: c.memories.map((m) => ({ ...m })), home: sim.world.buildings.get(c.homeId)?.name ?? null,
      trade: sim.society.trades.find((trade) => trade.id === c.tradeId)?.name ?? null, causeOfDeath: c.causeOfDeath ?? null,
      feelings: feelingsNow(sim, c), arc: c.arc && { ...c.arc, next: arcText(sim.language, c.arc, "next") }, plea: c.plea?.text ?? null,
      family: familyOf(c),
      relations: Object.fromEntries(Object.entries(publicCitizen(c).relations).map(([key, r]) => [key, { ...r, name: sim.citizen(key)?.name ?? key }])),
    };
  }

  const familyOf = (c) => ({
    parents: (c.parents ?? []).map((id) => sim.citizen(id)).filter(Boolean).map(({ id, name, alive }) => ({ id, name, alive })),
    children: sim.citizens.filter((o) => o.parents?.includes(c.id)).map(({ id, name, age, alive }) => ({ id, name, age, alive })),
  });

  function serialize() {
    return JSON.parse(JSON.stringify({
      version: SAVE_VERSION, seed: sim.seed, language: sim.language, speed: sim.speed, time: sim.time, foundedAt: sim.foundedAt, rng: sim.rng.state(), serial: sim.serial, roster: people, settled: [...sim.settled],
      world: sim.world.serialize(), stock: sim.stock.serialize(), citizens: sim.citizens.map(serializeCitizen), graves: sim.graves,
      society: sim.society.serialize(), climate: sim.climate.serialize(), wildlife: sim.wildlife.serialize(), economy: sim.economy.serialize(), avatar: sim.avatar.serialize(), fate: sim.fate.serialize(), chronicle: sim.chronicle,
    }));
  }

  return sim;
}

const round = (value) => Math.round(value * 1000) / 1000;

function startingStock(people) {
  const scale = Math.max(1, people / 12);
  return Object.fromEntries(Object.entries(START_STOCK).map(([item, n]) => [item, Math.round(n * scale)]));
}
