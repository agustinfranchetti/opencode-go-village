import { TONES } from "../shared/content.js";
import { compatibility } from "./identity.js";
import { isAdult, relationOf, remember, stir } from "./Citizen.js";
import { clamp, distance, faceToward } from "./movement.js";
import { chatLine, TOPICS } from "./phrases.js";
import { firstName, nameOf, t } from "./text.js";
import { nudgeBelief } from "./belief.js";
import { makePeace, suited } from "./fate/bonds.js";

const TALK_RANGE = 2.2;
const HEAR_RANGE = 8;
const SOCIAL_PER_TURN = 0.05;
const TONE_AFFINITY = { warm: 0.036, playful: 0.028, neutral: 0.014, cold: -0.045, hostile: -0.12 };
const TONE_MOOD = { warm: 0.02, playful: 0.022, neutral: 0.006, cold: -0.018, hostile: -0.05 };
const FRIEND_AT = 0.42;
const RIVAL_AT = -0.32;
const LOVE_AT = 0.76;
const COURTED_AT = 0.5;
const MIND_PATIENCE = 4;
const MIND_BUSY_PATIENCE = 22;

export const speechSeconds = (text) => clamp(1.4 + text.length * 0.04, 1.8, 6);
export const realTime = (sim, seconds) => seconds * Math.max(1, sim.speed || 1);
const chatTime = (sim, seconds) => seconds * Math.sqrt(Math.max(1, sim.speed || 1));
const LONGEST_WAIT = 90;
export const cleanSpeech = (text) => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, 400);
const toneOf = (tone) => (TONES.includes(tone) ? tone : "neutral");

export function canConverse(sim, c, { ignoreGod = false } = {}) {
  return c.alive && !c.sleeping && !c.inside && !c.conversation && c.task?.action !== "flee" && c.reaction?.kind !== "flee" && (ignoreGod || c.task?.source !== "god");
}

export function utter(sim, c, to, text, tone, extra = {}) {
  c.saying = { text, until: sim.time + realTime(sim, speechSeconds(text)) };
  c.pendingLine = false;
  const other = to && to !== "player" ? sim.citizen(to) : null;
  sim.emit("say", { from: c.id, fromName: c.name, to: to ?? null, toName: to === "player" ? sim.avatar.name || null : other?.name ?? null, text, tone, ...extra });
}

export function openConversation(sim, a, b, { topic = null, turns = null, work = null } = {}) {
  if (a === b || !canConverse(sim, a, { ignoreGod: true }) || !canConverse(sim, b)) return null;
  const talk = {
    id: `c${sim.nextId("conversation")}`, a: a.id, b: b.id, topic: fitTopic(sim, a, b, topic) ?? chooseTopic(sim, a, b), turn: a.id, turns: [], used: [],
    max: turns ?? (sim.speed > 3 ? 2 : sim.rng.int(3, 5) + (a.temper.social + b.temper.social > 1.3 ? 1 : 0)), nextAt: sim.time + 0.4, turnSince: sim.time, startedAt: sim.time, spoken: false, work,
  };
  dressTopic(sim, talk);
  sim.conversations.set(talk.id, talk);
  a.conversation = { id: talk.id, with: b.id, turn: a.id, topic: talk.topic, startedAt: sim.time, engaged: true };
  b.conversation = { id: talk.id, with: a.id, turn: a.id, topic: talk.topic, startedAt: sim.time, engaged: true };
  a.moving = false;
  b.moving = false;
  return talk;
}

export function closeConversation(sim, talk) {
  if (!talk || !sim.conversations.delete(talk.id)) return;
  const a = sim.citizen(talk.a);
  const b = sim.citizen(talk.b);
  for (const c of [a, b]) {
    if (c?.conversation?.id !== talk.id) continue;
    c.conversation = null;
    c.lastTalkAt = sim.time;
    c.pauseUntil = Math.max(c.pauseUntil, sim.time + 0.4);
  }
  if (!a || !b || talk.turns.length < 2) return;
  digest(sim, a, b, talk);
  digest(sim, b, a, talk);
  settleBond(sim, a, b);
  if (talk.topic === "peace") mendTies(sim, a, b);
  sim.fate.argued(a, b, talk.turns.some((turn) => turn.tone === "hostile") ? "hostile" : "calm");
}

function digest(sim, c, other, talk) {
  const relation = relationOf(sim, c, other);
  relation.talks = (relation.talks ?? 0) + 1;
  relation.lastTalk = sim.time;
  const heard = talk.turns.filter((turn) => turn.from === other.id);
  const line = heard[heard.length - 1] ?? talk.turns[talk.turns.length - 1];
  relation.note = line.text.slice(0, 120);
  const weight = talk.spoken ? 0.38 : ["friction", "grief", "love", "god"].includes(talk.topic) ? 0.35 : 0.18;
  remember(sim, c, t(sim.language, "memory.talk", { to: firstName(other.name), text: (heard[0] ?? line).text.slice(0, 140) }), weight);
  if (talk.topic === "god" || other.belief.divine) gossipBelief(sim, c, other);
}

function gossipBelief(sim, listener, teller) {
  if (!teller.belief.seen) return;
  const trust = clamp(0.12 + (listener.relations[teller.id]?.affinity ?? 0) * 0.2, 0.03, 0.3);
  const learnsDivinity = teller.belief.divine && !listener.belief.divine && sim.rng.chance(0.35 + trust);
  nudgeBelief(sim, listener, {
    faith: (teller.belief.faith - listener.belief.faith) * trust,
    fear: (teller.belief.fear - listener.belief.fear) * trust,
    divine: learnsDivinity,
  });
  if (learnsDivinity) remember(sim, listener, t(sim.language, "memory.gossip", { to: firstName(teller.name), name: t(sim.language, "god") }), 0.5);
}

export function leaveConversation(sim, c) {
  if (!c.conversation) return;
  if (c.conversation.with === "player") {
    c.conversation = null;
    c.playerTalk = null;
    return;
  }
  closeConversation(sim, sim.conversations.get(c.conversation.id));
  c.conversation = null;
}

export function takeTurn(sim, talk, speaker, text, tone, { fromMind = false } = {}) {
  const listener = sim.citizen(talk.a === speaker.id ? talk.b : talk.a);
  const line = { from: speaker.id, text, tone, t: sim.time };
  talk.turns.push(line);
  talk.spoken ||= fromMind;
  talk.turn = listener.id;
  talk.turnSince = sim.time;
  talk.nextAt = sim.time + chatTime(sim, speechSeconds(text) + 0.25);
  speaker.conversation.turn = listener.id;
  listener.conversation.turn = listener.id;
  utter(sim, speaker, listener.id, text, tone, { conversation: talk.id, topic: talk.topic });
  exchange(sim, speaker, listener, tone);
}

export function exchange(sim, speaker, listener, tone) {
  const gain = SOCIAL_PER_TURN * sim.society.socialMultiplier();
  const chemistry = compatibility(speaker, listener);
  const shift = TONE_AFFINITY[tone] * (tone === "cold" || tone === "hostile" ? 1.15 - chemistry * 0.4 : 0.45 + chemistry * 1.3);
  for (const [c, other, share] of [[listener, speaker, 1], [speaker, listener, 0.5]]) {
    c.needs.social = clamp(c.needs.social + gain);
    const relation = relationOf(sim, c, other);
    relation.affinity = clamp(relation.affinity + shift * share, -1, 1);
    stir(c, TONE_MOOD[tone] * share);
  }
}

const courting = (a, b) => (a.arc?.kind === "court" && a.arc.with === b.id) || (b.arc?.kind === "court" && b.arc.with === a.id);

function mendTies(sim, a, b) {
  const willing = 0.35 + (a.temper.warm + b.temper.warm) * 0.25 + ((b.relations[a.id]?.affinity ?? 0) > -0.3 ? 0.15 : 0);
  if (!sim.fate.rng.chance(willing)) return;
  makePeace(sim, a, b);
  for (const [c, other] of [[a, b], [b, a]]) if (c.arc?.kind === "reconcile" && c.arc.with === other.id) c.arc.settled = true;
}

export function settleBond(sim, a, b) {
  const ab = relationOf(sim, a, b);
  const ba = relationOf(sim, b, a);
  const low = Math.min(ab.affinity, ba.affinity);
  const mean = (ab.affinity + ba.affinity) / 2;
  const current = ab.bond ?? null;
  let bond = current;
  if (current === "love" && low < 0.15) bond = null;
  else if (current === "friend" && low < 0.12) bond = null;
  else if (current === "rival" && mean > -0.08) bond = null;
  if (bond !== "love" && low > (courting(a, b) ? COURTED_AT : LOVE_AT) && !a.partnerId && !b.partnerId && suited(a, b) && compatibility(a, b) > (courting(a, b) ? 0.1 : 0.3) && sim.rng.chance(courting(a, b) ? 0.5 : 0.12)) bond = "love";
  else if (!bond && low > FRIEND_AT) bond = "friend";
  else if (!bond && mean < RIVAL_AT) bond = "rival";
  if (bond === current) return;
  ab.bond = bond;
  ba.bond = bond;
  if (current === "love") {
    a.partnerId = null;
    b.partnerId = null;
    sim.emit("parted", { a: a.id, b: b.id, aName: a.name, bName: b.name });
  }
  sim.touch(a);
  sim.touch(b);
  if (!bond) return;
  if (bond === "love") {
    a.partnerId = b.id;
    b.partnerId = a.id;
    sim.shareHome(a, b);
  }
  sim.emit("bond", { a: a.id, b: b.id, aName: a.name, bName: b.name, kind: bond });
  for (const [c, other] of [[a, b], [b, a]]) {
    remember(sim, c, t(sim.language, `memory.bond.${bond}`, { to: other.name }), bond === "love" ? 0.95 : 0.7);
    stir(c, bond === "rival" ? -0.05 : bond === "love" ? 0.25 : 0.1);
  }
}

export function updateConversations(sim, dt) {
  for (const talk of [...sim.conversations.values()]) {
    const a = sim.citizen(talk.a);
    const b = sim.citizen(talk.b);
    const together = a?.alive && b?.alive && a.conversation?.id === talk.id && b.conversation?.id === talk.id && distance(a, b) < TALK_RANGE * 2.5;
    if (!together) {
      closeConversation(sim, talk);
      continue;
    }
    faceToward(a, b, dt);
    faceToward(b, a, dt);
    if (sim.time < talk.nextAt) continue;
    if (talk.turns.length >= talk.max) {
      closeConversation(sim, talk);
      continue;
    }
    const speaker = talk.turn === a.id ? a : b;
    const listener = speaker === a ? b : a;
    if (sim.mindFor(speaker)) {
      const waited = sim.time - talk.turnSince;
      const patience = Math.min(LONGEST_WAIT, realTime(sim, speaker.busy ? MIND_BUSY_PATIENCE : MIND_PATIENCE));
      if (waited < patience) continue;
      if (talk.spoken) {
        closeConversation(sim, talk);
        continue;
      }
    }
    const { text, tone } = localLine(sim, talk, speaker, listener);
    takeTurn(sim, talk, speaker, text, tone);
  }
}

function localLine(sim, talk, speaker, listener) {
  const turn = talk.turns.length;
  const part = turn === 0 ? "open" : turn >= talk.max - 1 ? "close" : "reply";
  const third = talk.third ? sim.citizen(talk.third) : null;
  const vars = {
    a: firstName(listener.name),
    b: firstName(listener.name),
    c: firstName(third?.name ?? ""),
    building: talk.building ?? "",
    work: nameOf(sim.language, "work", talk.work ?? speaker.calling),
  };
  const text = chatLine(sim.rng, sim.language, talk.topic, part, vars, talk.used);
  return { text, tone: toneFor(sim, talk, speaker, listener) };
}

function toneFor(sim, talk, speaker, listener) {
  const affinity = speaker.relations[listener.id]?.affinity ?? 0;
  if (talk.topic === "friction") return affinity < -0.25 && sim.rng.chance(0.45) ? "hostile" : sim.rng.chance(0.72) ? "cold" : "neutral";
  if (talk.topic === "peace") return sim.rng.chance(0.8) ? "warm" : "neutral";
  if (talk.topic === "court") return sim.rng.chance(0.6) ? "warm" : "playful";
  if (talk.topic === "love") return sim.rng.chance(0.75) ? "warm" : "playful";
  if (talk.topic === "grief") return "warm";
  const warmth = speaker.temper.warm * 0.5 + affinity * 0.5 + speaker.mood * 0.3 + sim.rng.next() * 0.4;
  return warmth > 0.85 ? "warm" : warmth > 0.62 ? "playful" : "neutral";
}

const TENDER = new Set(["love", "court"]);
const fitTopic = (sim, a, b, topic) => (TOPICS.includes(topic) && (!TENDER.has(topic) || suited(a, b)) ? topic : null);

function chooseTopic(sim, a, b) {
  const affinity = a.relations[b.id]?.affinity ?? 0;
  const chemistry = compatibility(a, b);
  const friction = clamp(0.14 - chemistry * 0.35 - affinity * 0.45 + (a.mood < 0.4 ? 0.12 : 0) - a.temper.warm * 0.08, 0.01, 0.75);
  if (sim.rng.chance(friction)) return "friction";
  if (a.partnerId === b.id && sim.rng.chance(0.55)) return "love";
  const { season, weather } = sim.climate;
  const foodDays = sim.economy.foodDays;
  const site = [...sim.world.buildings.values()].some((building) => building.status === "site");
  const lately = (text) => a.memories.slice(-15).some((m) => text.test(m.text));
  const options = [
    ["greet", 1.2],
    ["work", 1],
    ["dream", 0.5 + a.temper.curious * 0.6],
    ["hunger", foodDays < 1.2 ? 2.5 : 0],
    ["plenty", foodDays > 3 ? 0.9 : 0],
    ["winter", season === "winter" ? 1.6 : 0],
    ["rain", weather === "rain" || weather === "storm" ? 1.6 : 0],
    ["building", site ? 1.2 : 0],
    ["wolf", lately(/lobo|oso|wolf|bear/i) ? 2 : 0],
    ["fever", sim.citizens.some((c) => c.illness && (c.illness.kind ?? "fever") === "fever") ? 1.6 : 0],
    ["blaze", lately(/arder|incendio|burn|fire at/i) ? 2 : 0],
    ["gossip", sim.citizens.length > 3 ? 0.7 : 0],
    ["god", a.belief.seen > 0 ? 1.5 + (a.belief.divine ? 1.5 : 0) : 0],
    ["grief", sim.graves.length ? 0.5 : 0],
    ["night", sim.hour > 19.5 || sim.hour < 5 ? 2.2 : 0],
  ];
  let roll = sim.rng.next() * options.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [topic, weight] of options) {
    roll -= weight;
    if (roll < 0) return topic;
  }
  return "greet";
}

function dressTopic(sim, talk) {
  const others = sim.citizens.filter((c) => c.alive && c.id !== talk.a && c.id !== talk.b);
  if (talk.topic === "gossip" && others.length) talk.third = sim.rng.pick(others).id;
  if (talk.topic === "grief") {
    const lost = [...sim.graves].reverse().map((grave) => grave.citizen).find((id) => sim.citizen(id) && !sim.citizen(id).alive);
    if (lost) talk.third = lost;
    else talk.topic = "dream";
  }
  if (talk.topic === "gossip" && !talk.third) talk.topic = "greet";
  if (talk.topic === "building") talk.building = [...sim.world.buildings.values()].find((building) => building.status === "site")?.name ?? "";
  return talk;
}

export function hearAloud(sim, c, text, tone) {
  utter(sim, c, null, text, tone);
  for (const other of sim.citizens) {
    if (other === c || !other.alive || other.sleeping || distance(c, other) > HEAR_RANGE) continue;
    other.needs.social = clamp(other.needs.social + 0.02);
    c.needs.social = clamp(c.needs.social + 0.02);
    stir(other, TONE_MOOD[tone] * 0.5);
  }
}

export { TALK_RANGE, toneOf };
