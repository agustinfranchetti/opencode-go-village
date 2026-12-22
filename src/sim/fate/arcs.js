import { BUILDINGS, DAY_SECONDS } from "../../shared/content.js";
import { about, tell } from "../chronicle.js";
import { isAdult, stir } from "../Citizen.js";
import { doneOf } from "../Construction.js";
import { feel, recall } from "../feelings.js";
import { compatibility } from "../identity.js";
import { arcEnding, arcText } from "../lore.js";
import { clamp, distance } from "../movement.js";
import { canConverse } from "../social.js";
import { suited } from "./bonds.js";
import { claimHouse } from "./family.js";

const DREAMERS = 0.45;
const REST_DAYS = 2.2;
const DREAMS_PER_DAY = 0.7;
const TOLD_ELSEWHERE = new Set(["reconcile", "feud"]);
const LASTS = { house: 6, court: 5, master: 7, avenge: 4, reconcile: 4, feud: 3.5, child: 6, legacy: 8, memorial: 6 };
const LEGACIES = { pious: ["shrine", "church"], social: ["tavern", "market"], warm: ["garden", "kitchen"], curious: ["school", "statue"], brave: ["watchtower"], diligent: ["workshop", "townhall"] };
const GATHERS = { woodcutting: "wood", mining: "stone", foraging: "berries", fishing: "fish", hunting: "meat" };
const MASTERIES = [...Object.keys(GATHERS), "farming", "cooking", "building", "healing"];

const affinity = (a, b) => a.relations[b.id]?.affinity ?? 0;
const others = (sim, c) => sim.living().filter((o) => o !== c && isAdult(o));
const taken = (sim, c, kind, id) => sim.living().some((o) => o !== c && o.arc?.kind === kind && o.arc.with === id);

const DREAMS = {
  house(sim, c) {
    const home = sim.world.buildings.get(c.homeId);
    if (home?.ownerId === c.id && home.dream) return null;
    const crowded = home && sim.living().some((o) => o !== c && o.homeId === home.id && o.id !== c.partnerId && !o.parents?.includes(c.id));
    const houses = [...sim.world.buildings.values()].filter((b) => b.kind === "house").length;
    if (home && !crowded || houses >= sim.living().length * 0.6 || sim.living().some((o) => o.arc?.kind === "house") || sim.day < 3) return null;
    return { weight: home ? 0.6 : 1.6 };
  },
  court(sim, c) {
    if (c.partnerId || c.feelings.some((f) => ["widowed", "heartbreak"].includes(f.key))) return null;
    const love = others(sim, c).filter((o) => !o.partnerId && suited(c, o) && compatibility(c, o) > 0.15 && affinity(c, o) > 0.12 && !taken(sim, c, "court", o.id)).sort((a, b) => affinity(c, b) + compatibility(c, b) - affinity(c, a) - compatibility(c, a))[0];
    return love ? { weight: 1.3, with: love.id, withName: love.name } : null;
  },
  master(sim, c) {
    const work = MASTERIES.reduce((best, id) => (sim.society.skillOf(c, id) > sim.society.skillOf(c, best) ? id : best), MASTERIES[0]);
    if (c.mastered?.includes(work) || taken(sim, c, "master", null) && sim.living().some((o) => o !== c && o.arc?.work === work)) return null;
    const best = others(sim, c).sort((a, b) => sim.society.skillOf(b, work) - sim.society.skillOf(a, work))[0];
    const ahead = best && sim.society.skillOf(best, work) > sim.society.skillOf(c, work);
    return { weight: 0.45 + c.temper.diligent * 0.5, work, with: ahead ? best.id : null, withName: ahead ? best.name : null, from: sim.society.skillOf(c, work) };
  },
  avenge(sim, c) {
    const debt = c.vengeance;
    if (!debt || sim.time - debt.t > DAY_SECONDS * 3 || c.temper.brave < 0.4 || c.age > 60) return null;
    return { weight: 3, with: debt.id, withName: debt.name, beast: debt.beast };
  },
  reconcile(sim, c) {
    if (c.temper.warm < 0.4) return null;
    const rival = others(sim, c).filter((o) => affinity(c, o) < -0.2 && affinity(o, c) < 0.1).sort((a, b) => affinity(c, a) - affinity(c, b))[0];
    return rival ? { weight: 0.5 + c.temper.warm, with: rival.id, withName: rival.name } : null;
  },
  feud(sim, c) {
    if (c.temper.warm > 0.6) return null;
    const rival = others(sim, c).filter((o) => affinity(c, o) < -0.28).sort((a, b) => affinity(c, a) - affinity(c, b))[0];
    return rival ? { weight: 1.1, with: rival.id, withName: rival.name } : null;
  },
  child(sim, c) {
    const love = sim.citizen(c.partnerId);
    if (!love?.alive || !isAdult(love) || Math.max(c.age, love.age) > 50 || love.arc?.kind === "child" || sim.citizens.filter((o) => o.alive && o.parents?.includes(c.id)).length > 1) return null;
    return { weight: 1.4, with: love.id, withName: love.name };
  },
  legacy(sim, c) {
    const trait = Object.keys(LEGACIES).sort((a, b) => c.temper[b] - c.temper[a])[0];
    const building = LEGACIES[trait].find((kind) => ![...sim.world.buildings.values()].some((b) => b.kind === kind) && !sim.living().some((o) => o.arc?.building === kind));
    return building && !sim.living().some((o) => o.arc?.kind === "legacy") && sim.day > 1 ? { weight: 0.5 + (c.age > 50 ? 0.4 : 0), building } : null;
  },
  memorial(sim, c) {
    const lost = c.bereftOf;
    if (!lost || c.mourned === lost.id || sim.time - lost.t > DAY_SECONDS * 4 || [...sim.world.buildings.values()].filter((b) => b.kind === "statue").length >= 3 || taken(sim, c, "memorial", lost.id)) return null;
    return { weight: 1.2, with: lost.id, withName: lost.name };
  },
};

export function beginArc(sim, c, kind, details) {
  const { weight, ...rest } = details;
  c.arc = { kind, name: c.name.split(" ")[0], since: sim.time, until: sim.time + LASTS[kind] * DAY_SECONDS, progress: 0, ...rest };
  c.baseGoal ??= c.goal;
  c.goal = arcText(sim.language, c.arc, "goal");
  c.arc.goal = c.goal;
  sim.emit("goal", { from: c.id, fromName: c.name, text: c.goal, arc: kind });
  sim.touch(c);
}

export function endArc(sim, c, won, { quiet = false } = {}) {
  const { arc } = c;
  if (!arc) return;
  const part = won ? "done" : "lost";
  const goal = arcText(sim.language, arc, "goal");
  if (!quiet && !(won && TOLD_ELSEWHERE.has(arc.kind))) tell(sim, won ? "arcDone" : "arcLost", { ending: arcEnding(arc, part) }, { ...about(c), arc: arc.kind, ...(arc.with ? { to: arc.with, toName: arc.withName } : {}) });
  recall(sim, c, won ? "arcDone" : "arcLost", { goal: lower(goal) }, won ? 0.9 : 0.6);
  feel(sim, c, won ? "triumph" : "failure", { about: arc.kind, vars: { what: lower(goal) } });
  stir(c, won ? 0.15 : -0.05);
  if (arc.kind === "master" && won) c.mastered = [...(c.mastered ?? []), arc.work];
  if (arc.kind === "memorial") c.mourned = arc.with;
  if (arc.kind === "avenge") c.vengeance = null;
  if (c.goal === arc.goal) c.goal = c.baseGoal ?? c.goal;
  c.baseGoal = null;
  c.arc = null;
  c.nextArcAt = sim.time + REST_DAYS * DAY_SECONDS * (0.6 + sim.fate.rng.next());
  sim.touch(c);
}

const lower = (text) => text.charAt(0).toLowerCase() + text.slice(1);
const mine = (sim, c, kind, since) => [...sim.world.buildings.values()].find((b) => b.kind === kind && b.builtBy === c.id && (b.createdAt ?? 0) >= since - 1);
const buildProgress = (site) => (!site ? 0.1 : site.status === "done" ? 1 : 0.25 + 0.7 * (site.laborDone / site.labor));

const JUDGES = {
  house(sim, c, arc) {
    const site = mine(sim, c, "house", arc.since);
    arc.progress = buildProgress(site);
    if (site?.status !== "done") return null;
    site.dream = true;
    claimHouse(sim, c, site);
    return true;
  },
  court(sim, c, arc) {
    const love = sim.citizen(arc.with);
    if (c.partnerId === arc.with) return true;
    if (!love?.alive || love.partnerId || c.partnerId || affinity(love, c) < -0.3) return false;
    arc.progress = clamp((affinity(c, love) + affinity(love, c)) / 1.3);
    return null;
  },
  master(sim, c, arc) {
    const skill = sim.society.skillOf(c, arc.work);
    const best = Math.max(0, ...others(sim, c).map((o) => sim.society.skillOf(o, arc.work)));
    const wanted = Math.min(0.96, Math.max(best + 0.01, arc.from + 0.16));
    arc.progress = clamp((skill - arc.from) / Math.max(0.05, wanted - arc.from));
    return skill >= wanted ? true : null;
  },
  avenge(sim, c, arc) {
    return arc.settled ? true : null;
  },
  reconcile(sim, c, arc) {
    const rival = sim.citizen(arc.with);
    if (!rival?.alive) return false;
    const low = Math.min(affinity(c, rival), affinity(rival, c));
    arc.progress = clamp(0.5 + low);
    return arc.settled || low > 0.05 ? true : null;
  },
  feud(sim, c, arc) {
    const rival = sim.citizen(arc.with);
    if (!rival?.alive || affinity(c, rival) > -0.05) return false;
    return arc.settled ? true : null;
  },
  child(sim, c, arc) {
    if (!sim.citizen(arc.with)?.alive || c.partnerId !== arc.with) return false;
    const due = sim.fate.state.cradles.some((entry) => entry.a === c.id || entry.b === c.id);
    arc.progress = due ? 0.7 : 0.2;
    return sim.citizens.some((o) => o.alive && o.parents?.includes(c.id) && o.age <= 6) ? true : null;
  },
  legacy(sim, c, arc) {
    const site = mine(sim, c, arc.building, arc.since);
    arc.progress = buildProgress(site);
    if (site?.status === "done") return true;
    return !site && doneOf(sim, arc.building).length ? false : null;
  },
  memorial(sim, c, arc) {
    if (sim.citizen(arc.with)?.alive) return false;
    const site = mine(sim, c, "statue", arc.since);
    arc.progress = buildProgress(site);
    return site?.status === "done" ? true : null;
  },
};

export function pursueArcs(sim, dt) {
  const { rng } = sim.fate;
  for (const c of sim.living()) {
    if (c.arc) {
      const verdict = JUDGES[c.arc.kind](sim, c, c.arc);
      if (verdict !== null) endArc(sim, c, verdict);
      else if (sim.time > c.arc.until) {
        const late = ["house", "legacy", "memorial"].includes(c.arc.kind) && c.arc.progress > 0.2 && !c.arc.extended;
        if (late) Object.assign(c.arc, { until: sim.time + DAY_SECONDS * 2, extended: true });
        else endArc(sim, c, false, { quiet: ["master", "child", "house", "legacy"].includes(c.arc.kind) });
      }
      continue;
    }
    if (!isAdult(c) || c.sleeping || sim.time - sim.foundedAt < DAY_SECONDS * 0.15 || sim.time < (c.nextArcAt ?? 0) || !sim.fate.happens(c.vengeance ? 6 : DREAMS_PER_DAY, dt)) continue;
    if (sim.living().filter((o) => o.arc).length >= sim.living().length * DREAMERS && !c.vengeance) continue;
    const dreams = Object.entries(DREAMS).map(([kind, imagine]) => [kind, imagine(sim, c)]).filter(([, dream]) => dream);
    if (!dreams.length) continue;
    let roll = rng.next() * dreams.reduce((sum, [, dream]) => sum + dream.weight, 0);
    const [kind, dream] = dreams.find(([, one]) => (roll -= one.weight) < 0) ?? dreams[0];
    beginArc(sim, c, kind, dream);
  }
}

export function arcOptions(sim, c) {
  const { arc } = c;
  if (!arc || c.illness) return [];
  const day = sim.hour > 7 && sim.hour < 18.5;
  const other = arc.with ? sim.citizen(arc.with) : null;
  const available = other && canConverse(sim, other) && distance(c, other) < 30 && !c.avoid.has(`to:${other.id}`) && sim.time - (c.relations[other.id]?.lastTalk ?? -1e9) > 80;
  const raise = (kind, name) => {
    if (!day) return [];
    const site = mine(sim, c, kind, arc.since);
    if (site?.status === "site") return [{ action: { action: "help_build", site: site.id }, score: 1.25 }];
    if (site) return [];
    const ready = Object.entries(BUILDINGS[kind].cost).every(([item, n]) => sim.stock.get(item) >= n * 0.6);
    if (ready) return sim.economy.foodDays > 0.8 ? [{ action: { action: "build", kind, ...(name ? { name } : {}) }, score: 1.15 }] : [];
    const lacking = Object.entries(BUILDINGS[kind].cost).sort((a, b) => sim.stock.get(a[0]) / a[1] - sim.stock.get(b[0]) / b[1])[0][0];
    return [{ action: { action: "gather", item: lacking }, score: 0.85 }];
  };
  switch (arc.kind) {
    case "house": return raise("house");
    case "legacy": return raise(arc.building);
    case "memorial": return raise("statue", sim.language === "en" ? `In memory of ${arc.withName.split(" ")[0]}` : `En memoria de ${arc.withName.split(" ")[0]}`);
    case "court": {
      if (!available) return [];
      const gift = c.lastGiftDay !== sim.day && sim.stock.get("meal") > 3;
      return [{ action: { action: "talk", to: other.id, topic: "court" }, score: 0.95 }, ...(gift ? [{ action: { action: "give", to: other.id, item: "meal", amount: 1 }, score: 0.98 }] : [])];
    }
    case "reconcile": return available ? [{ action: { action: "talk", to: other.id, topic: "peace" }, score: 1 }] : [];
    case "feud": return available && day ? [{ action: { action: "confront", to: other.id }, score: 0.95 }] : [];
    case "avenge": return day && c.health > 0.65 && !["storm", "snow"].includes(sim.climate.weather) && sim.hour > 8 && sim.hour < 16 ? [{ action: { action: "hunt_beast", beast: arc.beast, name: arc.withName }, score: 1.2 }] : [];
    case "master": {
      if (!day) return [];
      if (GATHERS[arc.work]) return [{ action: { action: "gather", item: GATHERS[arc.work] }, score: 0.6 }];
      if (arc.work === "building") return [{ action: { action: "chore", place: "workshop" }, score: 0.6 }];
      return [];
    }
    default: return [];
  }
}
