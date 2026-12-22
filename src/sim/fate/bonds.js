import { DAY_SECONDS } from "../../shared/content.js";
import { about, tell } from "../chronicle.js";
import { isAdult, relationOf, stir } from "../Citizen.js";
import { feel, feels, forgetFeeling, recall } from "../feelings.js";
import { compatibility } from "../identity.js";
import { clamp, distance } from "../movement.js";
import { canConverse, settleBond } from "../social.js";
import { startTask } from "../tasks.js";
import { firstName } from "../text.js";

const ENVY_PER_DAY = 0.35;
const COLD_FEET = 45;
export const pairOf = (a, b) => ({ a: a.id, b: b.id, aName: a.name, bName: b.name });
const names = (a, b) => ({ a: firstName(a.name), b: firstName(b.name) });

export function warm(sim, c, other, amount) {
  const relation = relationOf(sim, c, other);
  relation.affinity = clamp(relation.affinity + amount, -1, 1);
}

export function sour(sim, c, other, amount, why) {
  const relation = relationOf(sim, c, other);
  relation.affinity = clamp(relation.affinity - amount, -1, 1);
  if (why) {
    relation.grudge = why;
    if (relation.affinity < -0.15) feel(sim, c, "grudge", { about: other.id, vars: { name: firstName(other.name), why } });
  }
}

export function argued(sim, a, b, tone) {
  if (tone !== "hostile" || !isAdult(a) || !isAdult(b)) return;
  const mean = ((a.relations[b.id]?.affinity ?? 0) + (b.relations[a.id]?.affinity ?? 0)) / 2;
  const heat = clamp(0.25 - mean * 0.6 - (a.temper.warm + b.temper.warm) * 0.12, 0.04, 0.6);
  if (mean < -0.12 && sim.time - sim.fate.state.brawlAt > DAY_SECONDS * 0.4 && sim.fate.rng.chance(heat)) startBrawl(sim, a, b);
}

export function startBrawl(sim, a, b, why = null) {
  if (!a?.alive || !b?.alive || distance(a, b) > 4 || !canConverse(sim, b)) return false;
  const reason = why ?? a.relations[b.id]?.grudge ?? b.relations[a.id]?.grudge ?? "insult";
  sim.fate.state.brawlAt = sim.time;
  startTask(sim, b, { action: "brawl", to: a.id, why: reason, answering: true }, "instinct");
  startTask(sim, a, { action: "brawl", to: b.id, why: reason }, "instinct");
  return true;
}

export function settleBrawl(sim, a, b, why) {
  const { rng } = sim.fate;
  for (const [c, other] of [[a, b], [b, a]]) {
    const power = 0.05 + other.temper.brave * 0.05 + sim.society.skillOf(other, "guarding") * 0.06;
    sim.hurt(c, rng.range(0.6, 1.4) * power, "quarrel", other.id);
    sour(sim, c, other, 0.18, why);
    recall(sim, c, "quarrel", { name: firstName(other.name), why }, 0.8);
  }
  for (const c of sim.living()) {
    if (c === a || c === b || c.sleeping || c.inside || distance(c, a) > 9) continue;
    recall(sim, c, "sawQuarrel", names(a, b), 0.45);
    stir(c, -0.04);
  }
  settleBond(sim, a, b);
  tell(sim, "quarrel", { ...names(a, b), why }, pairOf(a, b));
}

export function makePeace(sim, a, b) {
  for (const [c, other] of [[a, b], [b, a]]) {
    const relation = relationOf(sim, c, other);
    relation.affinity = Math.max(relation.affinity, 0.12);
    relation.grudge = null;
    if (relation.bond === "rival") relation.bond = null;
    forgetFeeling(c, "grudge", other.id);
    feel(sim, c, "peace", { about: other.id, vars: { name: firstName(other.name) } });
  }
  tell(sim, "reconciled", names(a, b), pairOf(a, b));
}

export function loveBlooms(sim, a, b) {
  for (const [c, other] of [[a, b], [b, a]]) {
    c.lovedSince = sim.time;
    forgetFeeling(c, "heartbreak");
    feel(sim, c, "inlove", { about: other.id, vars: { name: firstName(other.name) } });
  }
  for (const c of sim.living()) {
    if (c === a || c === b || !isAdult(c) || c.partnerId) continue;
    const loved = [a, b].find((who) => (c.arc?.kind === "court" && c.arc.with === who.id) || ((c.relations[who.id]?.affinity ?? 0) > 0.62 && compatibility(c, who) > 0.3 && suited(c, who)));
    if (!loved || !(c.arc?.kind === "court" || sim.fate.rng.chance(0.3))) continue;
    const winner = loved === a ? b : a;
    feel(sim, c, "heartbreak", { about: loved.id, vars: { name: firstName(loved.name) } });
    sour(sim, c, winner, 0.45, "jealousy");
    recall(sim, c, "jealousy", { b: firstName(winner.name), c: firstName(loved.name) }, 0.9);
    tell(sim, "jealousy", { a: firstName(c.name), b: firstName(winner.name), c: firstName(loved.name) }, { ...about(c), a: c.id, b: winner.id });
    return;
  }
}

export const suited = (a, b) => isAdult(a) && isAdult(b) && Math.abs(a.age - b.age) < 20 && !a.parents?.includes(b.id) && !b.parents?.includes(a.id) && !(a.parents && b.parents && a.parents.some((id) => b.parents.includes(id)));

export function partWays(sim, a, b) {
  for (const [c, other] of [[a, b], [b, a]]) {
    c.married = false;
    c.lovedSince = null;
    forgetFeeling(c, "inlove");
    feel(sim, c, "heartbreak", { about: other.id, vars: { name: firstName(other.name) } });
    recall(sim, c, "parted", { name: firstName(other.name) }, 0.9);
  }
  tell(sim, "parted", names(a, b), pairOf(a, b));
}

function stirEnvy(sim, dt) {
  if (sim.time - sim.foundedAt < DAY_SECONDS || !sim.fate.happens(ENVY_PER_DAY, dt)) return;
  const { rng } = sim.fate;
  const people = sim.living().filter((c) => isAdult(c) && !c.sleeping);
  const bitter = people.filter((c) => c.temper.warm < 0.62 && !feels(c, "grudge"));
  if (!bitter.length) return;
  const c = rng.pick(bitter);
  const luckier = people.filter((o) => o !== c && o.id !== c.partnerId && (c.relations[o.id]?.bond ?? "none") !== "friend" && fortune(sim, o) > fortune(sim, c) + 0.5);
  if (!luckier.length) return;
  const other = rng.pick(luckier);
  sour(sim, c, other, 0.3, "envy");
  recall(sim, c, "envy", { name: firstName(other.name) }, 0.6);
  tell(sim, "envy", names(c, other), pairOf(c, other));
}

const fortune = (sim, c) => c.mood + (c.homeId ? 0.4 : 0) + (c.partnerId ? 0.4 : 0) + Math.max(...Object.values(c.skills)) * 0.6 + (sim.world.buildings.get(c.homeId)?.ownerId === c.id ? 0.2 : 0);

function weddings(sim) {
  if (sim.hour < 17 || sim.hour > 19.5 || sim.time - sim.fate.state.wedAt < COLD_FEET || ["storm", "rain", "snow"].includes(sim.climate.weather)) return;
  for (const c of sim.living()) {
    const other = sim.citizen(c.partnerId);
    if (!other?.alive || c.married || c.id > other.id || !isAdult(c) || !isAdult(other) || sim.time - (c.lovedSince ?? sim.time) < DAY_SECONDS * 1.2) continue;
    if ([c, other].some((who) => who.task?.kind === "wed" || who.illness || who.health < 0.5 || !canConverse(sim, who) || distance(who, sim.world.center) > 24)) continue;
    if ([c, other].some((who) => who.feelings.some((f) => ["grief", "widowed", "bereaved"].includes(f.key)))) continue;
    sim.fate.state.wedAt = sim.time;
    for (const [who, love] of [[c, other], [other, c]]) startTask(sim, who, { action: "wed", to: love.id }, "instinct");
    return;
  }
}

export function marry(sim, a, b) {
  if (a.married || b.married || a.partnerId !== b.id) return;
  a.married = true;
  b.married = true;
  tell(sim, "wedding", names(a, b), pairOf(a, b));
  for (const [c, other] of [[a, b], [b, a]]) {
    recall(sim, c, "married", { name: firstName(other.name) }, 1);
    feel(sim, c, "inlove", { about: other.id, vars: { name: firstName(other.name) } });
    stir(c, 0.2);
  }
  for (const c of sim.living()) if (distance(c, a) < 12) stir(c, 0.08);
  sim.celebrateUntil = Math.max(sim.celebrateUntil, sim.time + 40);
}

export function tendBonds(sim, dt) {
  stirEnvy(sim, dt);
  weddings(sim);
}
