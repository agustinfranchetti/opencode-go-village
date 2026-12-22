import { BUILDINGS, BUILDING_KINDS, DAY_SECONDS } from "../shared/content.js";
import { hashSeed } from "../shared/rng.js";
import { doneOf, missingFor, sitesOf } from "./Construction.js";
import { clamp } from "./movement.js";

const FOOD_PER_DAY = 0.92;
const FOOD_TARGET_DAYS = { spring: 3, summer: 4, autumn: 7, winter: 5 };
const CROP_DAYS = 1.5;
const TENDED_DAYS = 0.4;
export const FARM_YIELD = 9;
const REVIEW_EVERY = 1.5;
const ROUTINE = 0.3;
const SPOILS_PER_DAY = { berries: 0.14, fish: 0.2, meat: 0.14, meal: 0.1, wheat: 0.015 };
const HEARTH_WOOD_PER_DAY = 1.1;

const RECIPES = [
  { needs: { wheat: 2, fish: 1 }, meals: 2 },
  { needs: { wheat: 2, meat: 1 }, meals: 2 },
  { needs: { wheat: 2, berries: 2 }, meals: 2 },
  { needs: { wheat: 4 }, meals: 2 },
  { needs: { fish: 2 }, meals: 1 },
  { needs: { meat: 2 }, meals: 1 },
  { needs: { berries: 3 }, meals: 1 },
];

export const recipeFor = (amountOf) => RECIPES.find((recipe) => Object.entries(recipe.needs).every(([item, n]) => amountOf(item) >= n)) ?? null;

export function keyOf(action, params = {}) {
  if (action === "gather") return `gather:${params.item}`;
  if (action === "help_build") return `help_build:${params.site}`;
  if (action === "chore") return `chore:${params.place}`;
  if (action === "douse") return `douse:${params.building}`;
  return action;
}

const CIVIC_ORDER = {
  kitchen: 10, well: 8.6, tavern: 7.4, workshop: 7, garden: 6.2, market: 5.8, shrine: 5.6, watchtower: 5.4, school: 4.6, statue: 4, townhall: 3.6, church: 3, storehouse: 2.4,
};
const CIVIC_LIMITS = { well: 2, garden: 4, statue: 2, watchtower: 2, storehouse: 2, shrine: 2 };
const TASTE = { shrine: "pious", church: "pious", tavern: "social", market: "social", garden: "warm", school: "curious", statue: "curious", watchtower: "brave", workshop: "diligent", townhall: "diligent" };

export function createEconomy(sim) {
  let reviewIn = 0;
  let cropClock = 0;
  const economy = {
    foodDays: 2, jobs: [], wish: null, lastPlanAt: sim.time - DAY_SECONDS, heated: true, tools: 0, wellNear: new Map(),
    refresh: () => review(sim, economy),
    update(dt) {
      cropClock += dt;
      if (cropClock >= 1) {
        growCrops(sim, cropClock);
        burnHearth(sim, economy, cropClock);
        spoil(sim, cropClock);
        economy.tools = clamp(economy.tools - cropClock / DAY_SECONDS);
        cropClock = 0;
      }
      reviewIn -= dt;
      if (reviewIn <= 0) {
        reviewIn = REVIEW_EVERY;
        review(sim, economy);
      }
    },
    workersOn: (key, except = null) => sim.citizens.reduce((n, c) => n + (c !== except && c.alive && c.task && keyOf(c.task.kind, c.task.params) === key ? 1 : 0), 0),
    serialize: () => ({ tools: economy.tools, heated: economy.heated, lastPlanAt: economy.lastPlanAt, wish: economy.wish }),
    hydrate(saved) {
      if (saved) Object.assign(economy, { lastPlanAt: saved.lastPlanAt, wish: saved.wish, tools: saved.tools ?? 0, heated: saved.heated ?? true });
    },
  };
  return economy;
}

function growCrops(sim, dt) {
  const farms = doneOf(sim, "farm");
  if (!farms.length) return;
  const wells = doneOf(sim, "well");
  const growth = sim.climate.growth();
  for (const farm of farms) {
    const crop = (farm.crop ??= { stage: 0, tended: 0 });
    if (farm.fire > 0) continue;
    crop.tended = clamp(crop.tended - dt / (DAY_SECONDS * TENDED_DAYS));
    if (crop.stage <= 0 || crop.stage >= 1) continue;
    const watered = wells.some((well) => Math.hypot(well.x - farm.x, well.y - farm.y) < 22) ? 1.25 : 1;
    const before = crop.stage;
    crop.stage = Math.min(1, crop.stage + (dt / (DAY_SECONDS * CROP_DAYS)) * growth * watered * (0.65 + 0.55 * crop.tended));
    crop.care = (crop.care ?? 0) + (crop.tended * dt) / (DAY_SECONDS * CROP_DAYS);
    if (crop.stage >= 1) crop.left = Math.round(FARM_YIELD * (0.8 + 0.4 * clamp(crop.care ?? 0)));
    if (Math.floor(before * 25) !== Math.floor(crop.stage * 25) || crop.stage >= 1) sim.world.dirty.buildings.add(farm.id);
  }
}

function burnHearth(sim, economy, dt) {
  if (sim.climate.temperature > 4) {
    economy.heated = true;
    return;
  }
  const mouths = sim.living().length;
  const wanted = ((HEARTH_WOOD_PER_DAY * mouths) / DAY_SECONDS) * dt + (economy.hearthDebt ?? 0);
  const whole = Math.floor(wanted);
  economy.hearthDebt = wanted - whole;
  if (whole > 0) economy.heated = sim.stock.take("wood", whole) >= whole;
}

function spoil(sim, dt) {
  const cold = sim.climate.temperature < 4 ? 0.35 : 1;
  for (const [item, share] of Object.entries(SPOILS_PER_DAY)) {
    const expected = (sim.stock.get(item) * share * cold * dt) / DAY_SECONDS;
    if (sim.rng.chance(expected % 1)) sim.stock.take(item, Math.ceil(expected));
  }
}

export function farmJobs(sim, farm) {
  const { stage, tended } = farm.crop ?? { stage: 0, tended: 0 };
  if (stage >= 1) return "harvest";
  if (stage <= 0) return sim.climate.season === "winter" && sim.climate.growth() < 0.3 ? null : "sow";
  return tended < 0.45 && stage < 0.95 && sim.climate.season !== "winter" ? "tend" : null;
}

function review(sim, economy) {
  const people = sim.living();
  const pop = Math.max(1, people.length);
  const { stock, climate, society, wildlife } = sim;
  const food = stock.food();
  economy.foodDays = food / (pop * FOOD_PER_DAY);
  const plenty = economy.foodDays / FOOD_TARGET_DAYS[climate.season];
  const hunger = clamp(1.15 - plenty);
  const routine = plenty < 1.5 ? ROUTINE : 0;
  const dire = economy.foodDays < 0.8;
  const jobs = [];
  const add = (action, work, urgency, slots, extra = {}) => urgency > 0.02 && slots > 0 && jobs.push({ action, work, urgency, slots, ...extra });
  const crew = (share) => 1 + Math.floor(pop * share);

  for (const farm of doneOf(sim, "farm")) {
    const job = farmJobs(sim, farm);
    if (!job) continue;
    const urgency = job === "harvest" ? 0.95 : job === "sow" ? 0.85 : 0.6;
    add({ action: "farm", farm: farm.id, job }, "farming", urgency, job === "harvest" ? 2 : 1, { at: farm, key: `farm:${farm.id}` });
  }
  const foodUrgency = dire ? 1.05 : Math.max(routine, hunger * 0.85);
  add({ action: "gather", item: "berries" }, "foraging", foodUrgency, crew(0.16 + hunger * 0.2));
  if (wildlife.fish >= 8) add({ action: "gather", item: "fish" }, "fishing", foodUrgency * 0.97, Math.min(crew(0.08 + hunger * 0.2), Math.floor(wildlife.fish / 7)));
  const game = wildlife.game().length;
  if (game > 1 && !society.huntingBanned()) add({ action: "gather", item: "meat" }, "hunting", foodUrgency * 0.9, crew(hunger * 0.12));

  const meals = stock.get("meal");
  const mealTarget = pop * (climate.season === "autumn" ? 2.6 : 1.8);
  if (recipeFor(stock.get)) add({ action: "cook" }, "cooking", 0.45 + 0.5 * clamp(1 - meals / mealTarget), meals >= mealTarget ? 0 : 1 + Math.floor(pop / 14));

  const sites = sitesOf(sim);
  const siteNeeds = { wood: 0, stone: 0 };
  for (const site of sites) {
    const missing = missingFor(sim, site);
    for (const item of Object.keys(missing)) siteNeeds[item] = (siteNeeds[item] ?? 0) + missing[item];
    add({ action: "help_build", site: site.id }, "building", site.damaged ? (BUILDINGS[site.kind].beds ? 1 : 0.88) : 0.78, Math.min(5, 2 + Math.floor(pop / 7)), { at: site });
  }

  economy.wish = wish(sim, pop, sites);
  const cost = economy.wish ? BUILDINGS[economy.wish].cost : {};
  const woodTarget = 10 + pop * (climate.season === "autumn" || climate.season === "winter" ? 2.2 : 0.7) + siteNeeds.wood + (cost.wood ?? 0);
  const stoneTarget = 6 + siteNeeds.stone + (cost.stone ?? 0);
  const woodGap = gapFor(stock.get("wood"), woodTarget);
  const stoneGap = gapFor(stock.get("stone"), stoneTarget);
  add({ action: "gather", item: "wood" }, "woodcutting", woodGap * 0.75, crew(0.06 + woodGap * 0.2));
  add({ action: "gather", item: "stone" }, "mining", stoneGap * 0.7, crew(0.03 + stoneGap * 0.12));

  if (economy.wish && !dire && readyToPlan(sim, economy, pop, sites, cost)) {
    add({ action: "build", kind: economy.wish }, "building", 0.82, 1 - economy.workersOn("build"));
  }
  economy.jobs = jobs;
}

const gapFor = (held, target) => Math.max(held < target * 3.5 ? ROUTINE / 0.75 : 0, clamp(1.1 - held / target));

export const bedsOf = (sim) => [...sim.world.buildings.values()].reduce((n, b) => n + (BUILDINGS[b.kind].beds ?? 0), 0);

function readyToPlan(sim, economy, pop, sites, cost) {
  if (sim.hour < 6.5 || sim.hour > 18.5 || sites.length >= 1 + Math.floor(pop / 12)) return false;
  const homeless = economy.wish === "house" && bedsOf(sim) < pop;
  const civic = doneOf(sim).filter((b) => !["house", "farm"].includes(b.kind)).length;
  const gap = homeless ? 0.12 : civic < 5 ? 0.45 : civic < 12 ? 0.7 : 1.3;
  if (sim.time - economy.lastPlanAt < gap * DAY_SECONDS) return false;
  return Object.entries(cost).every(([item, n]) => sim.stock.get(item) >= n * 0.5);
}

function wish(sim, pop, sites) {
  const counts = Object.fromEntries(BUILDING_KINDS.map((kind) => [kind, 0]));
  for (const b of sim.world.buildings.values()) counts[b.kind]++;
  if (bedsOf(sim) < pop) return "house";
  if (!counts.campfire) return "campfire";
  if (!counts.storehouse) return "storehouse";
  if (sites.length && sites.some((s) => s.kind !== "house") && pop < 12) return null;
  const farmsWanted = Math.max(1, Math.ceil(pop / 6));
  if (counts.kitchen && counts.farm < Math.min(2, farmsWanted)) return "farm";
  const flavour = (kind) => (hashSeed(`${sim.seed}:${kind}`) % 1000) / 1000;
  const options = Object.entries(CIVIC_ORDER)
    .filter(([kind]) => counts[kind] < (kind === "storehouse" ? 2 : 1))
    .map(([kind, order]) => [kind, order + (kind === "kitchen" ? 5 : flavour(kind) * 3)]);
  if (counts.farm < farmsWanted) options.push(["farm", 9.5]);
  if (bedsOf(sim) < pop + 2) options.push(["house", 5]);
  if (!options.length) for (const [kind, limit] of Object.entries(CIVIC_LIMITS)) if (counts[kind] < limit) options.push([kind, 1 + flavour(kind)]);
  options.sort((a, b) => b[1] - a[1]);
  return options[0]?.[0] ?? null;
}

const COMMON_LIMITS = { campfire: 2, house: 0.6, farm: 0.25, garden: 0.34, statue: 0.2, well: 0.17, storehouse: 0.125 };

export function wantsMore(sim, kind) {
  const pop = sim.living().length;
  if (sim.time - sim.economy.lastPlanAt < (DAY_SECONDS * 4) / Math.max(8, pop)) return false;
  const standing = [...sim.world.buildings.values()].filter((b) => b.kind === kind).length;
  const share = COMMON_LIMITS[kind] ?? 0.05;
  return standing < (share > 1 ? share : Math.max(1, Math.ceil(pop * share)));
}

export const tasteFor = (c, kind) => (TASTE[kind] ? c.temper[TASTE[kind]] : 0.5);
