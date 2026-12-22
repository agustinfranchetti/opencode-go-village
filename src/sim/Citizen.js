import { DAY_SECONDS, NEEDS, WORK_KINDS } from "../shared/content.js";
import { genderOf, inventIdentity, styleFor, temperFromTrait } from "./identity.js";
import { heartOf } from "./feelings.js";
import { clamp } from "./movement.js";
import { t } from "./text.js";

const PER_DAY = {
  foodAwake: -1.15, foodAsleep: -0.45,
  energyAwake: -0.72, energyWorking: -0.24, energyAsleep: 1.9,
  socialAlone: -1.1, socialCompany: 0.5, socialSated: -0.5, socialAsleep: -0.25,
  purposeIdle: -0.6, purposeWorking: 1,
  starving: -0.6, exhausted: -0.3, healing: 0.5,
};
const COMPANY_COMFORT = 0.72;
const MOOD_SECONDS = 40;
const SPARED_HEALTH = 0.08;
const COLD_PER_DAY = 0.2;
const CHILD_APPETITE = 0.6;
const EVENT_SECONDS = 160;
const MEMORY_LIMIT = 60;
const MEMORY_BATCH = 24;

const round = (value, digits = 3) => Math.round(value * 10 ** digits) / 10 ** digits;

export function createCitizen(sim, { id, x, y, name, age, trait, bio, goal, modelId = null, modelName = null, color, look } = {}) {
  const invented = inventIdentity(sim.rng, sim.language, sim.citizens.map((c) => c.name));
  const skills = Object.fromEntries(WORK_KINDS.map((work) => [work, round(sim.rng.range(0.05, 0.3))]));
  skills[invented.calling] = round(sim.rng.range(0.45, 0.65));
  const citizen = {
    id,
    name: name || invented.name,
    age: Number.isFinite(age) ? age : invented.age,
    trait: trait || invented.trait,
    bio: bio || invented.bio,
    goal: goal || invented.goal,
    modelId,
    modelName,
    color: color || invented.color,
    look: { ...invented.look, ...styleFor(id, name || invented.name, genderOf(name || invented.name)), ...look },
    temper: invented.temper,
    calling: invented.calling,
    chronotype: invented.chronotype,
    x, y,
    facing: sim.rng.range(-Math.PI, Math.PI),
    needs: { food: sim.rng.range(0.65, 0.95), energy: sim.rng.range(0.8, 1), social: sim.rng.range(0.5, 0.8), purpose: sim.rng.range(0.5, 0.75) },
    health: 1,
    mood: 0.65,
    moodEvent: 0,
    alive: true,
    inventory: {},
    homeId: null,
    partnerId: null,
    tradeId: null,
    skills,
    relations: {},
    belief: null,
    memories: [],
    thought: "",
    lastFailure: null,
    ...freshBody(sim),
  };
  citizen.temper = trait ? temperFromTrait(citizen.temper, trait) : citizen.temper;
  citizen.knownTrait = citizen.trait;
  citizen.belief = { faith: round(citizen.temper.pious * 0.35), fear: round((1 - citizen.temper.brave) * 0.12), seen: 0, divine: false, opinion: t(sim.language, "opinion.none") };
  return citizen;
}

export function freshBody(sim) {
  return {
    task: null, run: null, conversation: null, reaction: null, saying: null, playerTalk: null, busy: false,
    path: null, pathAt: 0, stuckFor: 0, moving: false, spot: null, inside: null, sleeping: false,
    pauseUntil: 0, slowClock: sim.rng.next() * 0.5, claims: new Set(), avoid: new Map(), recentWork: [], followingPlayer: false,
    lastTalkAt: -1e9, lastReactionAt: -1e9, nextThoughtAt: sim.time + sim.rng.range(20, 120), company: 0,
    feelings: [], illness: null, arc: null, cradle: null, parents: null, married: false, plea: null, vengeance: null, bereftOf: null, immuneUntil: 0,
  };
}

export const isAdult = (c) => c.age >= 18;
export const stageOf = (c) => (c.age < 13 ? "child" : c.age < 18 ? "youth" : c.age < 60 ? "adult" : "elder");
export const sizeOf = (c) => (c.age >= 18 ? 1 : round(0.38 + 0.62 * (c.age / 18), 2));

export function sap(sim, c, amount, cause) {
  if (!(amount > 0) || !c.alive) return;
  c.failing = { cause, t: sim.time };
  const floor = sim.fate?.spares(c, cause) ? Math.min(c.health, SPARED_HEALTH) : 0;
  c.health = Math.max(floor, c.health - amount);
}

export function adoptTrait(c) {
  if (c.trait === c.knownTrait) return;
  c.temper = temperFromTrait(c.temper, c.trait ?? "");
  c.knownTrait = c.trait;
}

export function updateNeeds(sim, c, dt) {
  const days = dt / DAY_SECONDS;
  const { needs } = c;
  const working = !c.sleeping && c.task?.step === "work" && !c.conversation;
  const cold = sim.climate.temperature < 2;
  const shift = (need, perDay) => (needs[need] = clamp(needs[need] + perDay * days));

  const appetite = (c.age < 14 ? CHILD_APPETITE : 1) * (c.illness ? 0.8 : 1);
  shift("food", (c.sleeping ? PER_DAY.foodAsleep : PER_DAY.foodAwake) * sim.society.hungerMultiplier() * (cold ? 1.35 : 1) * appetite);
  if (c.sleeping) {
    shift("social", PER_DAY.socialAsleep);
    shift("energy", PER_DAY.energyAsleep * (c.inside ? 1 : 0.75) * (cold && !c.inside ? 0.8 : 1));
  } else {
    shift("energy", (PER_DAY.energyAwake + (working ? PER_DAY.energyWorking : 0)) * (cold ? 1.12 : 1));
    if (c.company > 0) {
      if (needs.social < COMPANY_COMFORT) shift("social", PER_DAY.socialCompany * Math.min(1.5, 0.7 + c.company * 0.15) * sim.society.socialMultiplier());
      else shift("social", PER_DAY.socialSated);
    } else shift("social", PER_DAY.socialAlone);
    shift("purpose", working ? PER_DAY.purposeWorking : PER_DAY.purposeIdle);
  }

  const freezing = cold && !sim.economy?.heated;
  if (needs.food <= 0) sap(sim, c, -PER_DAY.starving * days, "hunger");
  if (needs.energy <= 0) sap(sim, c, -PER_DAY.exhausted * days, "exhaustion");
  if (freezing) sap(sim, c, COLD_PER_DAY * (c.inside ? 0.8 : 1.3) * days, "cold");
  if (needs.food > 0.15 && needs.energy > 0 && c.health < 1 && !c.illness && !freezing) c.health = clamp(c.health + PER_DAY.healing * (c.sleeping ? 2 : 1) * days);

  c.moodEvent *= Math.exp(-dt / EVENT_SECONDS);
  c.mood += (moodTarget(sim, c) - c.mood) * (1 - Math.exp(-dt / MOOD_SECONDS));
}

export function moodTarget(sim, c) {
  const { food, energy, social, purpose } = c.needs;
  const comfort = food * 0.3 + energy * 0.24 + social * 0.26 + purpose * 0.2;
  const desperate = Math.min(food, energy) < 0.12 ? 0.12 : 0;
  const bonds = Object.values(c.relations).reduce((sum, r) => sum + (r.bond === "love" ? 0.08 : r.bond === "friend" ? 0.035 : r.bond === "rival" ? -0.02 : 0), 0);
  const weather = c.inside ? 0 : { storm: -0.05, rain: -0.02, snow: -0.03 }[sim.climate.weather] ?? 0.02;
  return clamp(
    -0.13 + comfort * 0.74 + clamp(bonds, -0.08, 0.1) + (c.homeId ? 0.03 : -0.03) + (c.beauty ?? 0) + weather + sim.society.moodOffset() - (1 - c.health) * 0.18 - desperate + c.moodEvent + heartOf(sim, c),
  );
}

export function stir(c, amount) {
  c.moodEvent = clamp(c.moodEvent + amount, -0.5, 0.35);
}

export function remember(sim, c, text, weight = 0.3) {
  if (!text) return null;
  const clean = String(text).replace(/\s+/g, " ").trim().slice(0, 280);
  const heft = clamp(Number.isFinite(weight) ? weight : 0.3);
  const twin = c.memories.slice(-12).find((m) => m.text === clean);
  if (twin) {
    twin.t = sim.time;
    twin.day = sim.day;
    twin.weight = clamp(Math.max(twin.weight, heft) + 0.03);
    return twin;
  }
  const memory = { t: sim.time, day: sim.day, text: clean, weight: heft };
  c.memories.push(memory);
  if (c.memories.length > MEMORY_LIMIT) condense(sim, c);
  return memory;
}

function condense(sim, c) {
  const old = c.memories.slice(0, MEMORY_BATCH);
  const recent = c.memories.slice(MEMORY_BATCH);
  const treasured = old.filter((m) => m.weight >= 0.75).slice(-14);
  const plain = old.filter((m) => !treasured.includes(m));
  if (!plain.length) {
    c.memories = [...treasured.slice(1), ...recent];
    return;
  }
  const highlights = [...plain].sort((a, b) => b.weight - a.weight).slice(0, 4).sort((a, b) => a.t - b.t);
  const text = highlights.map((m) => m.text.replace(/^(Días|Days) [\d-]+: /, "").slice(0, 90)).join(" ");
  const last = plain[plain.length - 1];
  const summary = { t: last.t, day: last.day, text: t(sim.language, "memory.summary", { from: plain[0].fromDay ?? plain[0].day, to: last.day, text }).slice(0, 420), weight: 0.45, fromDay: plain[0].fromDay ?? plain[0].day, summary: true };
  c.memories = [...treasured, summary, ...recent].sort((a, b) => a.t - b.t);
}

export function relationOf(sim, c, other) {
  return (c.relations[other.id] ??= { affinity: 0, met: sim.time, note: "", bond: null, talks: 0, lastTalk: -1e9 });
}

export const carriedTotal = (c) => Object.values(c.inventory).reduce((sum, n) => sum + n, 0);

export function pocket(c, item, n) {
  c.inventory[item] = (c.inventory[item] ?? 0) + n;
  if (c.inventory[item] <= 1e-9) delete c.inventory[item];
}

export function carriedItem(c) {
  let best = null;
  for (const [item, n] of Object.entries(c.inventory)) if (n > 0 && (!best || n > c.inventory[best])) best = item;
  return best;
}

export function publicTask(task) {
  return task && { action: task.action, params: { ...task.params }, label: task.label, step: task.step, pose: task.pose, progress: round(task.progress ?? 0, 2), source: task.source };
}

const publicConversation = (talk) => talk && { id: talk.id, with: talk.with, turn: talk.turn, topic: talk.topic ?? null, startedAt: talk.startedAt };

export function publicCitizen(c) {
  return {
    id: c.id, name: c.name, age: c.age, trait: c.trait, bio: c.bio, goal: c.goal, modelId: c.modelId, modelName: c.modelName, lentMind: c.lentMind ?? null, color: c.color,
    look: { ...c.look }, x: round(c.x), y: round(c.y), facing: round(c.facing),
    needs: roundNeeds(c.needs), health: round(c.health), mood: round(c.mood), alive: c.alive,
    inventory: { ...c.inventory }, homeId: c.homeId, partnerId: c.partnerId, tradeId: c.tradeId, skills: { ...c.skills },
    relations: Object.fromEntries(Object.entries(c.relations).map(([id, r]) => [id, { affinity: round(r.affinity), met: r.met, note: r.note, bond: r.bond ?? null, talks: r.talks ?? 0 }])),
    belief: { ...c.belief, faith: round(c.belief.faith), fear: round(c.belief.fear) },
    task: publicTask(c.task), conversation: publicConversation(c.conversation), thought: c.thought, busy: c.busy,
    lastFailure: c.lastFailure, diedAt: c.diedAt ?? null, inside: c.inside,
    stage: stageOf(c), size: sizeOf(c), baby: Boolean(c.cradle), parents: c.parents ?? null, married: Boolean(c.married),
    illness: c.illness && { kind: c.illness.kind ?? "fever", severity: round(c.illness.severity, 2), cared: c.illness.care > 0, since: c.illness.since },
    arc: c.arc && { kind: c.arc.kind, goal: c.arc.goal, with: c.arc.with ?? null, progress: round(c.arc.progress, 2), since: c.arc.since },
  };
}

const roundNeeds = (needs) => Object.fromEntries(NEEDS.map((need) => [need, round(needs[need])]));

export function tickCitizen(c) {
  const talking = Boolean(c.conversation?.engaged);
  const reacting = c.reaction && !c.reaction.passive;
  const step = !c.alive ? "idle" : c.sleeping ? "sleep" : talking ? "talk" : c.moving ? "walk" : reacting ? "idle" : c.task?.step ?? "idle";
  return {
    id: c.id, x: round(c.x), y: round(c.y), facing: round(c.facing),
    action: !c.alive ? "dead" : c.reaction?.kind === "flee" ? "flee" : c.task?.action ?? "idle",
    step: step === "walk" && !c.moving ? "idle" : step,
    pose: poseOf(c, talking, reacting),
    moving: c.moving, running: c.moving && Boolean(c.running), busy: c.busy, mood: round(c.mood, 2), health: round(c.health, 2), needs: roundNeeds(c.needs), alive: c.alive,
    carry: carriedItem(c), talkingTo: talking ? c.conversation.with : null, speaking: Boolean(c.saying),
    sleeping: c.sleeping, inside: c.inside, react: c.reaction?.kind ?? null, lookAt: c.lookAt ?? null,
    progress: round(c.task?.progress ?? 0, 2), following: c.followingPlayer, ill: Boolean(c.illness), size: sizeOf(c),
  };
}

function poseOf(c, talking, reacting) {
  if (!c.alive) return "dead";
  if (c.sleeping) return "sleep";
  if (talking) return c.saying ? "talk" : "listen";
  if (reacting) return { stare: "stare", greet: "wave", kneel: "kneel" }[c.reaction.kind] ?? "run";
  if (c.moving) return c.running ? "run" : "walk";
  return c.task?.pose ?? "stand";
}

const TRANSIENT = new Set([
  "run", "conversation", "reaction", "saying", "playerTalk", "busy", "path", "pathAt", "stuckFor", "moving", "spot", "claims", "avoid", "recentWork",
  "slowClock", "task", "lookAt", "running", "queued", "lentMind",
]);

export function serializeCitizen(c) {
  const saved = Object.fromEntries(Object.entries(c).filter(([key]) => !TRANSIENT.has(key)));
  saved.resume = c.task && !["flee", "talk"].includes(c.task.action) ? { action: c.task.action, params: c.task.params, source: c.task.source } : null;
  return JSON.parse(JSON.stringify(saved));
}

export function hydrateCitizen(sim, saved) {
  const { resume, ...fields } = JSON.parse(JSON.stringify(saved));
  return { ...freshBody(sim), ...fields };
}
