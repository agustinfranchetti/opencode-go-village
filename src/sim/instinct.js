import { ANIMAL_KINDS, CRITICAL_NEED, DAY_SECONDS, WORK_KINDS } from "../shared/content.js";
import { carriedTotal, isAdult, stageOf } from "./Citizen.js";
import { doneOf } from "./Construction.js";
import { choreOptions, mayTell } from "./deeds.js";
import { keyOf, tasteFor } from "./economy.js";
import { arcOptions } from "./fate/arcs.js";
import { funeralFor } from "./fate/grief.js";
import { urgentWish } from "./fate/prayers.js";
import { clamp, distance, distanceTo } from "./movement.js";
import { canConverse } from "./social.js";
import { bedHour, bestSkill, hasFoodSource, nearestPredator, wakeHour } from "./tasks.js";
import { nameOf } from "./text.js";

const DANGER_RANGE = 5.5;
const EAT_BELOW = 0.5;
const PAIR_REST = 110;
const BRIGADE = 6;
const FIRE_REACH = 24;
const MEALTIMES = [[12, 13.3, 0.66], [19, 20.2, 0.72]];
const GATHERING = new Set(["eat", "funeral", "douse", "sleep", "wed", "story", "brawl", "panic"]);

const PRAYER_REST_DAYS = 1.1;
const avoided = (c, key) => c.avoid.has(key);
const isBedtime = (sim, c) => sim.hour >= bedHour(sim, c) || sim.hour < wakeHour(sim, c) - 0.3;

export function danger(sim, c) {
  if (c.inside) return null;
  const threat = nearestPredator(sim, c.x, c.y, DANGER_RANGE);
  if (!threat) return null;
  const strong = ANIMAL_KINDS[threat.kind].hp >= 5;
  const allies = sim.citizens.filter((o) => o !== c && o.alive && !o.sleeping && distance(o, threat) < 7 && o.temper.brave > 0.4).length;
  const guard = sim.society.workOf(c) === "guarding" ? 0.35 : 0;
  const nerve = c.temper.brave + guard + allies * 0.12 + sim.society.skillOf(c, "guarding") * 0.3 - (strong ? 0.35 : 0) - (1 - c.health) * 0.8;
  return nerve > 0.62 && c.health > 0.5 ? { action: "defend" } : { action: "flee", from: threat.id };
}

function blaze(sim, c) {
  if (stageOf(c) === "child" || c.illness || c.health < 0.35 || c.sleeping) return null;
  const fires = sim.fate.firesNow().filter((b) => distanceTo(c, b) < FIRE_REACH && !avoided(c, `douse:${b.id}`));
  if (!fires.length) return null;
  const crew = (b) => sim.citizens.filter((o) => o !== c && o.alive && o.task?.kind === "douse" && o.task.params.building === b.id).length;
  const open = fires.map((b) => [b, crew(b)]).filter(([, n]) => n < BRIGADE).sort((x, y) => x[1] - y[1] || distanceTo(c, x[0]) - distanceTo(c, y[0]))[0];
  return open ? { action: "douse", building: open[0].id } : null;
}

export function emergency(sim, c) {
  const doing = c.task?.kind;
  const threatened = danger(sim, c);
  if (threatened) return doing === threatened.action || (doing === "flee" && threatened.action === "defend") ? null : threatened;
  if (doing === "flee") return null;
  const fire = doing === "douse" ? null : blaze(sim, c);
  if (fire) return fire;
  if (doing === "douse") return null;
  if (c.needs.food < CRITICAL_NEED && doing !== "eat" && !c.sleeping) {
    if (!avoided(c, "eat") && hasFoodSource(sim, c)) return { action: "eat" };
  }
  if (c.needs.energy < 0.12 && doing !== "sleep" && doing !== "eat" && !avoided(c, "sleep")) return { action: "sleep" };
  if (c.illness?.severity > 0.33 && !["bed_rest", "eat", "sleep"].includes(doing) && !avoided(c, "bed_rest")) return { action: "bed_rest" };
  if (c.task?.source !== "instinct" || c.sleeping || GATHERING.has(doing)) return null;
  const farewell = funeralFor(sim, c);
  return farewell && !avoided(c, "funeral") ? { action: "funeral", of: farewell.citizen } : null;
}

export function chooseInstinct(sim, c) {
  const critical = emergency(sim, c);
  if (critical) return critical;
  if (c.needs.food < CRITICAL_NEED && !avoided(c, "eat")) return { action: "eat" };
  if (c.needs.energy < CRITICAL_NEED && !avoided(c, "sleep")) return { action: "sleep" };
  const farewell = funeralFor(sim, c);
  if (farewell && !avoided(c, "funeral")) return { action: "funeral", of: farewell.citizen };
  if (c.ledByPlayer && sim.avatar.active) return { action: "go", place: "player" };
  if (isBedtime(sim, c) && c.needs.energy < 0.95 && !avoided(c, "sleep") && !sim.society.festivalActive()) {
    if (c.needs.food < 0.32 && !avoided(c, "eat") && hasFoodSource(sim, c)) return { action: "eat" };
    return { action: "sleep" };
  }
  const threshold = sim.society.rationMultiplier() < 1 ? 0.4 : EAT_BELOW;
  if (c.needs.food < threshold && !avoided(c, "eat") && hasFoodSource(sim, c)) return { action: "eat" };
  if (MEALTIMES.some(([from, to, below]) => sim.hour >= from && sim.hour < to && c.needs.food < below) && sim.economy.foodDays > 1 && !avoided(c, "eat")) return { action: "eat" };
  if (carriedTotal(c) >= 3 && !avoided(c, "store")) return { action: "store" };
  const options = stageOf(c) === "child" ? childOptions(sim, c) : [...arcOptions(sim, c), ...workOptions(sim, c), ...choreOptions(sim, c), ...leisureOptions(sim, c), ...civicOptions(sim, c)];
  let best = { action: "wander" };
  let bestScore = 0.1 + c.temper.curious * 0.08;
  for (const { action, score } of options) {
    if (avoided(c, keyOf(action.action, action))) continue;
    const total = score + sim.rng.next() * 0.1;
    if (total > bestScore) {
      best = action;
      bestScore = total;
    }
  }
  return best;
}

function workOptions(sim, c) {
  const { economy, society, hour } = sim;
  const evening = hour > 18.8 || hour < 5.5;
  const pace = (evening ? 0.42 : 1) * (0.8 + c.temper.diligent * 0.3) * (society.festivalActive() ? 0.4 : 1);
  const calling = society.workOf(c) ?? c.calling;
  const options = [];
  for (const job of economy.jobs) {
    const key = keyOf(job.action.action, job.action);
    const busy = job.action.action === "farm"
      ? sim.citizens.filter((o) => o !== c && o.task?.kind === "farm" && o.task.params.farm === job.action.farm).length
      : economy.workersOn(key, c);
    if (busy >= job.slots) continue;
    const talent = (calling === job.work ? 0.32 : 0) + society.skillOf(c, job.work) * 0.22;
    const travel = job.at ? Math.min(0.2, distanceTo(c, job.at) * 0.006) : 0;
    const routine = c.recentWork.filter((k) => k === key).length * (calling === job.work ? 0.02 : 0.05);
    const taste = job.action.action === "build" ? (tasteFor(c, job.action.kind) - 0.5) * 0.3 : 0;
    const yearning = (0.7 - c.needs.purpose) * 0.25;
    options.push({ action: { ...job.action }, score: (job.urgency + talent + taste + yearning) * pace - travel - routine - busy * 0.05 });
  }
  const threat = nearestPredator(sim, sim.world.center.x, sim.world.center.y, 18);
  if (c.temper.brave > 0.6 && c.health > 0.7 && threat) options.push({ action: { action: "defend" }, score: 0.7 + c.temper.brave * 0.3 });
  if (calling === "guarding" && evening && threat && c.health > 0.6) options.push({ action: { action: "defend" }, score: 0.85 + c.temper.brave * 0.2 });
  if (calling === "guarding" && !evening) options.push({ action: { action: "defend" }, score: 0.5 * pace - c.recentWork.filter((k) => k === "defend").length * 0.12 });
  const hurt = sim.citizens.filter((o) => o !== c && o.alive && !o.cradle && needsCare(o) && !avoided(c, `to:${o.id}`) && !sim.citizens.some((n) => n !== c && n.alive && n.task?.kind === "heal" && n.task.params.to === o.id)).sort((a, b) => careOrder(c, a) - careOrder(c, b))[0];
  if (hurt) options.push({ action: { action: "heal", to: hurt.id }, score: 0.6 + (calling === "healing" ? 0.45 : 0) + c.temper.warm * 0.25 + Math.max(0, c.relations[hurt.id]?.affinity ?? 0) * 0.45 + (c.partnerId === hurt.id || hurt.parents?.includes(c.id) ? 0.4 : 0) });
  return options;
}

function leisureOptions(sim, c) {
  const { hour, society } = sim;
  const evening = hour > 18.2 || hour < 5;
  const options = [];
  const partner = companyFor(sim, c);
  const lonely = 1 - c.needs.social;
  const sinceTalk = clamp((sim.time - c.lastTalkAt) / 160);
  if (partner) options.push({ action: { action: "talk", to: partner.id }, score: (lonely * 0.85 + c.temper.social * 0.22 + (evening ? 0.35 : 0.12)) * sinceTalk });
  const tired = 1 - c.needs.energy;
  options.push({ action: { action: "relax" }, score: tired * 0.3 + (evening ? 0.62 : hour > 13 && hour < 14.2 ? 0.12 : -0.08) - c.recentWork.filter((k) => k === "relax").length * 0.08 });
  if (!evening) {
    const sight = sim.rng.pick(sim.world.landmarks);
    options.push({ action: { action: "go", place: sight.id }, score: c.temper.curious * 0.2 - c.recentWork.filter((k) => k === "go").length * 0.2 - distance(c, sight) * 0.002 });
  }
  if (society.festivalActive() || sim.time < sim.celebrateUntil) options.push({ action: { action: "celebrate" }, score: 0.75 + c.temper.social * 0.2 - c.recentWork.filter((k) => k === "celebrate").length * 0.14 });
  else if (evening && c.mood > 0.6) options.push({ action: { action: "celebrate" }, score: 0.28 + c.temper.social * 0.3 - c.recentWork.filter((k) => k === "celebrate").length * 0.3 });
  if (evening && hour > 19.2 && mayTell(sim, c)) options.push({ action: { action: "story" }, score: 0.75 + c.temper.social * 0.35 + (c.age > 55 ? 0.2 : 0) });
  if (c.bereftOf && c.lastVisitDay !== sim.day && !evening && !sim.citizen(c.bereftOf.id)?.alive && sim.graves.some((grave) => grave.citizen === c.bereftOf.id)) options.push({ action: { action: "visit", of: c.bereftOf.id }, score: 0.5 + Math.max(0, 0.4 - (sim.time - c.bereftOf.t) / (DAY_SECONDS * 6)) });
  const sincePrayer = (sim.time - (c.lastPrayerAt ?? -1e9)) / DAY_SECONDS;
  if (sincePrayer > PRAYER_REST_DAYS) {
    const wish = urgentWish(sim, c);
    options.push({ action: { action: "pray" }, score: wish.weight * (0.42 + c.temper.pious * 0.35 + c.belief.faith * 0.2 + c.belief.fear * 0.1) + (doneOf(sim).some((b) => b.kind === "shrine" || b.kind === "church") ? 0.06 : 0) });
  }
  return options;
}

const needsCare = (o) => (o.illness ? o.illness.severity > 0.25 && o.illness.care <= 0.25 : o.health < 0.6);
const careOrder = (c, o) => o.health - Math.max(0, c.relations[o.id]?.affinity ?? 0) * 0.4 - (c.partnerId === o.id ? 0.4 : 0);

function childOptions(sim, c) {
  const { hour, economy } = sim;
  const repeats = (key) => c.recentWork.filter((k) => k === key).length;
  const options = [{ action: { action: "play" }, score: 0.75 - repeats("play") * 0.16 }];
  const guardian = c.parents?.map((id) => sim.citizen(id)).find((o) => o?.alive && canConverse(sim, o));
  if (guardian && !avoided(c, `to:${guardian.id}`) && sim.time - (c.relations[guardian.id]?.lastTalk ?? -1e9) > PAIR_REST) options.push({ action: { action: "talk", to: guardian.id }, score: 0.45 + (1 - c.needs.social) * 0.5 });
  const friend = companyFor(sim, c);
  if (friend) options.push({ action: { action: "talk", to: friend.id }, score: (1 - c.needs.social) * 0.8 });
  if (hour < 19) {
    options.push({ action: { action: "feed_chickens" }, score: 0.5 - repeats("feed_chickens") * 0.2 });
    if (c.age > 7 && economy.foodDays < 6) options.push({ action: { action: "gather", item: "berries", amount: 4 }, score: 0.62 - repeats("gather:berries") * 0.14 });
    const sight = sim.rng.pick(sim.world.landmarks);
    if (distance(sight, sim.world.center) < 16) options.push({ action: { action: "go", place: sight.id }, score: 0.35 - repeats("go") * 0.15 });
  } else options.push({ action: { action: "relax" }, score: 0.6 - repeats("relax") * 0.05 });
  return options;
}

function companyFor(sim, c) {
  let best = null;
  let bestScore = -Infinity;
  for (const other of sim.citizens) {
    if (other === c || !canConverse(sim, other) || avoided(c, `to:${other.id}`)) continue;
    if (other.needs.food < CRITICAL_NEED || other.task?.kind === "eat") continue;
    const relation = c.relations[other.id];
    if (sim.time - (relation?.lastTalk ?? -1e9) < PAIR_REST) continue;
    const gap = distance(c, other);
    if (gap > 26) continue;
    const score = (relation?.affinity ?? 0) * 1.2 + ((relation?.affinity ?? 0) < -0.08 ? 0.75 - c.temper.warm * 0.5 : 0) + (c.partnerId === other.id ? 0.7 : 0) + (relation ? 0 : 0.25) - gap * 0.05 + (1 - other.needs.social) * 0.4 + sim.rng.next() * 0.6;
    if (score > bestScore) {
      best = other;
      bestScore = score;
    }
  }
  return best;
}

function civicOptions(sim, c) {
  const { society, day } = sim;
  const options = [];
  if (!isAdult(c)) return options;
  const ballot = society.suggestVote?.(c);
  if (ballot) options.push({ action: { action: "vote", proposal: ballot.proposal, stance: ballot.stance }, score: 1.05 });
  if (sim.hour < 7 || sim.hour > 20) return options;
  if (isAdult(c) && !c.tradeId && sim.time - sim.foundedAt > DAY_SECONDS * (0.6 + c.temper.curious * 0.8) && !avoided(c, "found_trade")) {
    const work = c.skills[c.calling] >= 0.4 ? c.calling : bestSkill(c);
    const guild = society.trades.find((trade) => trade.work === work);
    if (guild) options.push({ action: { action: "take_trade", trade: guild.id }, score: 0.9 });
    else if (WORK_KINDS.includes(work)) options.push({ action: { action: "found_trade", name: nameOf(sim.language, "trades", work), work }, score: 0.9 });
  }
  if (day > 1 && c.lastCivicDay !== day && sim.hour > 9) {
    c.lastCivicDay = day;
    const idea = sim.rng.chance(0.35) && !sim.economy.workersOn("propose") ? society.suggestProposal?.(c) : null;
    if (idea) options.push({ action: { action: "propose", ...idea }, score: 1 });
  }
  if (c.skills[bestSkill(c)] > 0.6 && c.recentWork.every((k) => k !== "teach")) {
    const pupil = sim.citizens.find((o) => o !== c && canConverse(sim, o) && distance(o, c) < 10 && (o.skills[bestSkill(c)] ?? 0) < 0.35 && !avoided(c, `to:${o.id}`));
    if (pupil) options.push({ action: { action: "teach", to: pupil.id }, score: 0.22 + (society.workOf(c) === "teaching" ? 0.35 : 0) + c.temper.warm * 0.15 });
  }
  const dear = sim.citizens.find((o) => o.id === c.partnerId || (c.relations[o.id]?.bond === "friend" && o.needs.food < 0.45));
  if (dear?.alive && sim.stock.get("meal") > 6 && !avoided(c, "give") && c.lastGiftDay !== day && distance(c, dear) < 14 && !dear.inside && sim.rng.chance(0.3)) {
    c.lastGiftDay = day;
    options.push({ action: { action: "give", to: dear.id, item: "meal", amount: 1 }, score: 0.55 + c.temper.warm * 0.4 });
  }
  return options;
}
