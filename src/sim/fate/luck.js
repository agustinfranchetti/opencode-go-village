import { DAY_SECONDS, FOOD_ITEMS } from "../../shared/content.js";
import { about, tell } from "../chronicle.js";
import { stageOf } from "../Citizen.js";
import { doneOf, wreckBuilding } from "../Construction.js";
import { feel, recall } from "../feelings.js";
import { clamp } from "../movement.js";
import { firstName } from "../text.js";
import { bleed, fallIll } from "./fever.js";
import { canBurn, firesOf, strikeByBolt } from "./fire.js";

const RISKS = { woodcutting: 1.2, mining: 1.5, building: 1.2, hunting: 1.3, fishing: 0.5, farming: 0.35, cooking: 0.45 };
const WORK_OF = { wood: "woodcutting", stone: "mining", meat: "hunting", fish: "fishing" };
const ACCIDENTS_PER_DAY = 0.19;
const GRAVE_ACCIDENT = 0.3;
const GRACE = DAY_SECONDS;

const workOf = (task) => (task.kind === "gather" ? WORK_OF[task.params.item] : { help_build: "building", build: "building", farm: "farming", cook: "cooking" }[task.kind]);
const middle = (b) => ({ building: b.id, x: b.x + b.w / 2, y: b.y + b.h / 2 });
const recently = (sim, b, days = 0.8) => b.tendedAt && sim.time - b.tendedAt < DAY_SECONDS * days;
const once = (sim, key, days) => {
  const { said } = sim.fate.state;
  if (sim.time - (said[key] ?? -1e9) < days * DAY_SECONDS) return false;
  said[key] = sim.time;
  return true;
};

export function stormBreaks(sim) {
  const { rng, state } = sim.fate;
  if (sim.time - sim.foundedAt < GRACE * 0.5) return;
  tell(sim, "stormComing");
  const soon = () => sim.time + rng.range(16, 60);
  if (rng.chance(0.62)) state.omens.push({ kind: "roof", t: soon() });
  if (rng.chance(0.4)) state.omens.push({ kind: "bolt", t: soon() });
  if (rng.chance(0.4)) state.omens.push({ kind: "hail", t: soon() });
}

function fulfil(sim, kind) {
  const { rng } = sim.fate;
  if (sim.climate.weather !== "storm") return;
  if (kind === "bolt") return strikeByBolt(sim);
  if (kind === "hail") {
    const farms = doneOf(sim, "farm").filter((farm) => farm.crop?.stage > 0.15);
    if (!farms.length) return;
    const farm = rng.pick(farms);
    Object.assign(farm.crop, { stage: farm.crop.stage * 0.35, left: 0 });
    sim.world.dirty.buildings.add(farm.id);
    tell(sim, "hail", { building: farm.name }, middle(farm));
    return;
  }
  const roofs = [...sim.world.buildings.values()].filter((b) => canBurn(b) && !(b.fire > 0));
  if (roofs.length) breakRoof(sim, rng.pick(roofs), "stormDamage", rng.range(0.25, 0.6));
}

function breakRoof(sim, b, kind, severity) {
  const people = sim.living().filter((c) => c.inside === b.id && !c.cradle);
  tell(sim, kind, { building: b.name }, middle(b));
  wreckBuilding(sim, b, severity);
  for (const c of people) {
    if (sim.fate.rng.chance(0.35)) sim.hurt(c, sim.fate.rng.range(0.08, 0.28), "accident");
    if (c.alive) recall(sim, c, "storm", { building: b.name }, 0.7);
  }
}

function mishaps(sim, dt) {
  const { rng } = sim.fate;
  for (const c of sim.living()) {
    if (c.task?.step !== "work") continue;
    const work = workOf(c.task);
    if (!RISKS[work]) continue;
    const care = 1.25 - sim.society.skillOf(c, work) * 0.8;
    const tired = c.needs.energy < 0.3 ? 1.8 : 1;
    const rough = ["storm", "snow"].includes(sim.climate.weather) ? 1.5 : 1;
    if (!sim.fate.happens(ACCIDENTS_PER_DAY * RISKS[work] * care * tired * rough, dt)) continue;
    const grave = !c.illness && rng.chance(GRAVE_ACCIDENT);
    tell(sim, "accident", { name: firstName(c.name), work, grave }, { ...about(c), work, grave });
    recall(sim, c, "accident", { work }, 0.85);
    sim.cancelTask(c);
    if (sim.hurt(c, grave ? Math.max(0, c.health - 0.32) : rng.range(0.28, 0.62), "accident")) continue;
    feel(sim, c, "wounded");
    if (grave) bleed(sim, c);
  }
}

function pests(sim, dt) {
  const { rng } = sim.fate;
  const { foodDays } = sim.economy;
  const store = doneOf(sim, "storehouse")[0];
  if (store && foodDays > 3.5 && sim.fate.happens(0.16 * (recently(sim, store) ? 0.3 : 1), dt)) {
    const share = rng.range(0.2, 0.38);
    for (const item of FOOD_ITEMS) sim.stock.take(item, Math.floor(sim.stock.get(item) * share));
    tell(sim, "rats", { days: Math.max(1, Math.round(foodDays * share)) }, middle(store));
  }
  const farms = doneOf(sim, "farm").filter((farm) => farm.crop?.stage > 0.3 && farm.crop.stage < 1);
  if (farms.length && sim.climate.season !== "winter" && sim.fate.happens(0.07, dt)) {
    const farm = rng.pick(farms);
    farm.crop.stage *= 0.5;
    sim.world.dirty.buildings.add(farm.id);
    tell(sim, "blight", { building: farm.name }, middle(farm));
  }
  if (sim.climate.snowCover > 0.75 && sim.fate.happens(0.16, dt)) {
    const houses = [...sim.world.buildings.values()].filter((b) => canBurn(b) && !(b.fire > 0));
    if (houses.length) breakRoof(sim, rng.pick(houses), "snowRoof", rng.range(0.25, 0.5));
  }
}

function thefts(sim, dt) {
  const { rng } = sim.fate;
  if (sim.economy.foodDays > 1.6 || sim.stock.food() < 1 || !sim.fate.happens(0.5, dt)) return;
  const tempted = sim.living().filter((c) => stageOf(c) !== "child" && !c.cradle && c.needs.food < 0.6 && c.temper.warm < 0.6 && !c.sleeping);
  if (!tempted.length) return;
  const thief = rng.pick(tempted);
  const item = FOOD_ITEMS.find((id) => sim.stock.get(id) >= 2);
  if (!item) return;
  sim.stock.take(item, 2);
  thief.needs.food = clamp(thief.needs.food + 0.3);
  recall(sim, thief, "thief", {}, 0.8);
  feel(sim, thief, "guilt");
  const others = sim.living().filter((c) => c !== thief && stageOf(c) !== "child" && !c.cradle);
  const disliked = [...others].sort((a, b) => standing(sim, a) - standing(sim, b))[0];
  const accused = disliked && rng.chance(0.35) ? disliked : thief;
  if (accused !== thief) recall(sim, accused, "accused", {}, 0.85);
  feel(sim, accused, "suspected");
  for (const c of others) {
    if (c === accused || rng.chance(0.4)) continue;
    recall(sim, c, "theft", { name: firstName(accused.name) }, 0.6);
    sim.fate.sour(c, accused, 0.14, "theft");
  }
  tell(sim, "theft", { name: firstName(accused.name) }, about(accused));
}

const standing = (sim, c) => sim.living().reduce((sum, o) => sum + (o.relations[c.id]?.affinity ?? 0), 0);

function boons(sim, dt) {
  const { rng } = sim.fate;
  const lack = sim.economy.foodDays < 2 ? 2.4 : 1;
  if (sim.climate.season !== "winter" && sim.wildlife.fish < 40 && !sim.wildlife.isExtinct("fish") && sim.fate.happens(0.05 * lack, dt)) {
    sim.wildlife.fish += 18;
    tell(sim, "shoal");
  }
  if (sim.wildlife.game().length < 6 && !sim.wildlife.isExtinct("deer") && sim.fate.happens(0.07 * lack, dt)) {
    const { center } = sim.world;
    const angle = rng.range(0, Math.PI * 2);
    sim.wildlife.spawn("deer", 3, clamp(center.x + Math.cos(angle) * 20, 2, sim.world.size - 2), clamp(center.y + Math.sin(angle) * 20, 2, sim.world.size - 2));
    tell(sim, "herd");
  }
  const foragers = sim.living().filter((c) => c.task?.kind === "gather" && c.task.params.item === "berries");
  if (foragers.length && sim.fate.happens(0.05 * lack, dt)) {
    const finder = rng.pick(foragers);
    sim.stock.add("berries", 12);
    tell(sim, "bounty", { name: firstName(finder.name) }, about(finder));
    for (const c of sim.living()) if (c !== finder) sim.fate.warm(c, finder, 0.04);
  }
}

function warnings(sim) {
  const { economy, climate, wildlife, world } = sim;
  const people = sim.living();
  if (!people.length) return;
  if (economy.foodDays < 0.25 && people.some((c) => c.needs.food < 0.3) && once(sim, "hungry", 2.5)) tell(sim, "hungry");
  if (!economy.heated && climate.temperature < 2 && once(sim, "noWood", 2)) tell(sim, "noWood");
  if (sim.isNight) {
    const wolf = wildlife.nearestThreat(world.center.x, world.center.y, 17);
    if (wolf?.kind === "wolf" && once(sim, "wolves", 2.5)) {
      tell(sim, "wolvesNear", {}, { x: wolf.x, y: wolf.y });
      for (const c of people) if (c.temper.brave < 0.4) feel(sim, c, "fright", { about: "wolf", vars: { what: sim.language === "en" ? "the wolves are close" : "los lobos andan cerca" } });
    }
  }
  const bear = wildlife.animals.find((animal) => animal.kind === "bear");
  if (bear && !sim.isNight && sim.hour > 7 && once(sim, "bear", 3)) tell(sim, "bearNear", {}, { x: bear.x, y: bear.y });
}

function hardship(sim) {
  const { economy, climate } = sim;
  const freezing = climate.temperature < 2;
  for (const c of sim.living()) {
    if (c.cradle) continue;
    if (c.needs.food < 0.08 && c.hungerDay !== sim.day) {
      c.hungerDay = sim.day;
      feel(sim, c, "hunger");
    }
    if (freezing && c.sleeping && (!economy.heated || !c.inside) && c.coldDay !== sim.day) {
      c.coldDay = sim.day;
      feel(sim, c, "cold");
      recall(sim, c, "cold", {}, 0.6);
      if (sim.fate.rng.chance(0.05)) fallIll(sim, c);
    }
  }
}

export function seasonTurns(sim, season) {
  const { state } = sim.fate;
  if (season === "winter") {
    state.wintered = true;
    if (sim.economy.foodDays < 4.5) tell(sim, "lean", { days: Math.max(0, Math.round(sim.economy.foodDays)) });
  }
  if (season === "spring" && state.wintered) {
    state.wintered = false;
    tell(sim, "thaw", { count: sim.living().length });
  }
}

export function tryLuck(sim, dt) {
  const { state } = sim.fate;
  for (const omen of state.omens.filter((entry) => sim.time >= entry.t)) {
    state.omens.splice(state.omens.indexOf(omen), 1);
    if (!firesOf(sim).length || omen.kind !== "bolt") fulfil(sim, omen.kind);
  }
  if (sim.time - sim.foundedAt < GRACE) return;
  mishaps(sim, dt);
  pests(sim, dt);
  thefts(sim, dt);
  boons(sim, dt);
  warnings(sim);
  hardship(sim);
}
