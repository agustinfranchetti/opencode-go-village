import { ACTIONS, BUILDINGS, CARRY_LIMIT, CRITICAL_NEED, DAY_SECONDS, FOOD_ITEMS, ITEMS, NODE_KINDS, WORK_KINDS } from "../shared/content.js";
import { carriedTotal, pocket, relationOf, remember, stageOf, stir } from "./Citizen.js";
import { addLabor, buildingName, deliver, doneOf, laborCeiling, laborOf, missingFor, openSite, siteLimit, sitesOf } from "./Construction.js";
import { DEEDS } from "./deeds.js";
import { farmJobs, keyOf, recipeFor } from "./economy.js";
import { centreOf, clamp, clearCourse, distance, distanceTo, faceToward, followCourse, setCourse, spotAround, spotBeside, spotFor, spotInside } from "./movement.js";
import { canConverse, exchange, hearAloud, openConversation, realTime, settleBond, takeTurn } from "./social.js";
import { composePrayer, rememberPlea } from "./fate/prayers.js";
import { nurse } from "./fate/fever.js";
import { feel } from "./feelings.js";
import { taskText } from "./lore.js";
import { firstName, nameOf, t } from "./text.js";

const SECONDS = { wood: 9, stone: 10, berries: 5, cast: 8, hammer: 2.5, stir: 11, sow: 6, tend: 4.5, reap: 2, bite: 3.4 };
const STRANGE_FAILURES = new Set(["fail.full", "fail.rested", "fail.farmidle"]);
const AVOID_SECONDS = 50;
const LEASH = 14;
const GROWN_WORK = new Set(["build", "help_build", "defend", "propose", "vote", "found_trade", "take_trade", "hunt_beast", "confront", "brawl", "wed", "douse"]);
const GROWN_ITEMS = new Set(["wood", "stone", "meat", "fish"]);
export const FISH_RESERVE = 8;

class Blocked extends Error {
  constructor(key, vars) {
    super(key);
    this.key = key;
    this.vars = vars;
  }
}
export const need = (condition, key, vars) => {
  if (!condition) throw new Blocked(key, vars);
  return condition;
};

const itemName = (sim, item) => nameOf(sim.language, "items", item);
const amount = (value, fallback) => (Number.isFinite(Number(value)) && Number(value) > 0 ? Math.floor(Number(value)) : fallback);

export function* walk(sim, c, target, { run = false, place = null, near = 0.3 } = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const goal = typeof target === "function" ? target() : target;
    need(goal, "fail.path", { place: place ?? t(sim.language, "place.node") });
    c.spot = { x: goal.x, y: goal.y };
    if (distance(c, goal) <= near) return;
    need(setCourse(sim, c, goal), "fail.path", { place: place ?? t(sim.language, "place.node") });
    const result = yield { step: "walk", pose: "walk", run, tick: (dt) => { const state = followCourse(sim, c, dt, run); return state === "moving" ? undefined : state; } };
    if (result === "arrived") return;
  }
  throw new Blocked("fail.lost");
}

export function* approach(sim, c, find, range, { run = false, seconds = 30 } = {}) {
  const deadline = sim.time + seconds;
  while (sim.time < deadline) {
    const target = find();
    if (!target) return false;
    if (distanceTo(c, target) <= range) return true;
    c.spot = null;
    if (!setCourse(sim, c, { x: target.x, y: target.y }, { range: Math.max(0, range * 0.8) })) return false;
    const aimed = { x: target.x, y: target.y };
    const checkAt = sim.time + 0.8;
    const result = yield {
      step: "walk", pose: "walk", run,
      tick(dt) {
        const now = find();
        if (!now) return "lost";
        if (distanceTo(c, now) <= range) return "arrived";
        const state = followCourse(sim, c, dt, run);
        if (state === "stuck") return "stuck";
        if (state === "arrived" || (sim.time > checkAt && distance(now, aimed) > 1)) return "moved";
        return undefined;
      },
    };
    clearCourse(c);
    if (result === "arrived") return true;
    if (result === "lost") return false;
  }
  return false;
}

export function act(sim, c, seconds, pose, { step = "work", face = null, each = null, until = null } = {}) {
  let elapsed = 0;
  return {
    step, pose, progress: 0,
    tick(dt) {
      elapsed += dt;
      this.progress = clamp(elapsed / seconds);
      if (face) faceToward(c, face, dt);
      const stop = each?.(dt) ?? until?.();
      if (stop) return stop;
      return elapsed >= seconds ? "done" : undefined;
    },
  };
}

const toolSpeed = (sim, c, work) => sim.society.workMultiplier(c, work) * (sim.workshopOpen ? 1.06 + sim.economy.tools * 0.1 : 1) * (c.needs.energy < 0.2 ? 0.8 : 1);
export function labour(sim, c, work, seconds, pose, options) {
  return act(sim, c, seconds / toolSpeed(sim, c, work), pose, { ...options, each: (dt) => { sim.society.practice(c, work, dt); return options?.each?.(dt); } });
}

const claimed = (sim, c, key) => sim.claims.has(key) && sim.claims.get(key) !== c.id;
function claim(sim, c, key) {
  sim.claims.set(key, c.id);
  c.claims.add(key);
}
function unclaim(sim, c, key) {
  if (sim.claims.get(key) === c.id) sim.claims.delete(key);
  c.claims.delete(key);
}

export function storeOf(sim, c) {
  const stores = doneOf(sim, "storehouse").filter((b) => sim.world.reachable(c, b));
  if (stores.length) return stores.sort((a, b) => distanceTo(c, a) - distanceTo(c, b))[0];
  return doneOf(sim, "campfire")[0] ?? { ...sim.world.center };
}

function* goToStore(sim, c, options) {
  const store = storeOf(sim, c);
  yield* walk(sim, c, () => (store.w ? spotBeside(sim, c, store) : spotAround(sim, c, store, { min: 0, max: 3 })), { ...options, place: t(sim.language, "place.store") });
  return store;
}

export function* storeAll(sim, c, keep = () => false) {
  if (!Object.keys(c.inventory).some((item) => !keep(item))) return;
  const store = yield* goToStore(sim, c);
  yield act(sim, c, 0.8, "drop", { face: store });
  for (const [item, n] of Object.entries(c.inventory)) {
    if (keep(item)) continue;
    pocket(c, item, -n);
    sim.stock.add(item, n);
    sim.emit("gathered", { from: c.id, fromName: c.name, item, amount: n });
  }
  c.needs.purpose = clamp(c.needs.purpose + 0.04);
}

function edibleIn(amounts) {
  return FOOD_ITEMS.find((item) => (amounts[item] ?? 0) >= 1) ?? null;
}

function hearthNear(sim, c, range = 11) {
  const places = doneOf(sim).filter((b) => ["campfire", "tavern"].includes(b.kind) && distanceTo(c, b) < range);
  return places.length ? sim.rng.pick(places) : null;
}

function nodeSource(sim, c, kind, filter = null) {
  return sim.world.nearestNode(kind, c.x, c.y, {
    minAmount: 1,
    filter: (node) => !claimed(sim, c, node.id) && !c.avoid.has(node.id) && (!filter || filter(node)),
  });
}

function nearestShore(sim, c) {
  const free = (spot) => !sim.citizens.some((o) => o !== c && o.alive && distance(o.spot ?? o, spot) < 1.2);
  return sim.world.nearestWater(c.x, c.y, { filter: free }) ?? sim.world.nearestWater(c.x, c.y);
}

function hasFoodSource(sim, c) {
  return Boolean(edibleIn(c.inventory) || edibleIn(sim.stock.items()) || nodeSource(sim, c, "berry") || (sim.wildlife.fish >= 1 && nearestShore(sim, c)));
}

function* eatOne(sim, c, item) {
  yield act(sim, c, SECONDS.bite * (item === "berries" ? 0.45 : 1), "eat", { step: "eat" });
  if ((c.inventory[item] ?? 0) < 1) return;
  pocket(c, item, -1);
  c.needs.food = clamp(c.needs.food + ITEMS[item].food);
  if (item === "meal") stir(c, 0.03);
  sim.emit("ate", { from: c.id, fromName: c.name, item });
}

function* forage(sim, c, limit) {
  const node = need(nodeSource(sim, c, "berry"), "fail.nonode", { item: itemName(sim, "berries") });
  claim(sim, c, node.id);
  yield* walk(sim, c, () => spotBeside(sim, c, node));
  yield* harvestNode(sim, c, node, "berries", limit);
  unclaim(sim, c, node.id);
}

function* harvestNode(sim, c, node, item, limit, mayTake = () => true) {
  const work = { wood: "woodcutting", stone: "mining", berries: "foraging" }[item];
  const pose = { wood: "chop", stone: "mine", berries: "pick" }[item];
  let taken = 0;
  while (taken < limit && carriedTotal(c) < CARRY_LIMIT && sim.world.nodes.get(node.id) === node && node.amount >= 1 && mayTake(node)) {
    yield labour(sim, c, work, SECONDS[item] * (item === "berries" && sim.climate.season === "winter" ? 3.4 : 1), pose, { face: node });
    const got = sim.world.takeFromNode(node.id, 1);
    if (!got) break;
    pocket(c, item, got);
    taken += got;
  }
  return taken;
}

function* fishFor(sim, c, wanted, casts) {
  const shore = need(nearestShore(sim, c), "fail.path", { place: t(sim.language, "place.water") });
  yield* walk(sim, c, shore, { place: t(sim.language, "place.water") });
  let caught = 0;
  for (let n = 0; n < casts && caught < wanted && carriedTotal(c) < CARRY_LIMIT; n++) {
    if (sim.wildlife.fish < 1) break;
    yield labour(sim, c, "fishing", SECONDS.cast, "fish", { face: shore.water ?? shore });
    const luck = clamp(0.5 + sim.society.skillOf(c, "fishing") * 0.35 + sim.wildlife.fish / 200 - (sim.climate.season === "winter" ? 0.36 : 0), 0.2, 0.95);
    if (sim.rng.chance(luck) && sim.wildlife.fish >= 1) {
      takeFish(sim, 1);
      pocket(c, "fish", 1);
      caught++;
    }
  }
  return caught;
}

function takeFish(sim, n) {
  if (sim.wildlife.takeFish) sim.wildlife.takeFish(n);
  else sim.wildlife.fish = Math.max(0, sim.wildlife.fish - n);
}

function preyFor(sim, c) {
  let best = null;
  let bestGap = Infinity;
  for (const animal of sim.wildlife.game()) {
    if (claimed(sim, c, animal.id) || c.avoid.has(animal.id)) continue;
    const gap = distance(c, animal);
    if (gap < bestGap && sim.world.reachable(c, animal)) {
      best = animal;
      bestGap = gap;
    }
  }
  return best;
}

const animalOf = (sim, id) => sim.wildlife.animals.find((animal) => animal.id === id) ?? null;

export function nearestPredator(sim, x, y, range) {
  return sim.wildlife.nearest("predator", x, y, range) ?? null;
}

export function threatNear(sim, c, range) {
  const own = nearestPredator(sim, c.x, c.y, 8);
  if (own) return own;
  const threat = nearestPredator(sim, c.x, c.y, range);
  const menacing = threat && (distance(threat, sim.world.center) < 18 || sim.living().some((o) => !o.inside && distance(o, threat) < 6));
  return menacing ? threat : null;
}

const person = (sim, c, id) => {
  const other = need(sim.citizen(id), "fail.nobody");
  need(other !== c, "fail.self");
  need(other.alive, "fail.nobody");
  return other;
};

function* reachPerson(sim, c, other, range = 1.7, seconds = 45) {
  const reached = yield* approach(sim, c, () => (other.alive ? other : null), range, { seconds });
  need(reached, "fail.path", { place: firstName(other.name) });
}

function* waitWhile(sim, c, condition, seconds, pose = "talk", step = "talk") {
  yield act(sim, c, seconds, pose, { step, until: () => (condition() ? null : "over") });
}

function findPlace(sim, c, id) {
  if (id === "home") return sim.world.buildings.get(c.homeId) ?? null;
  return sim.world.buildings.get(id) ?? sim.world.landmarks.find((mark) => mark.id === id) ?? null;
}

const placeName = (sim, place) => place.name ?? nameOf(sim.language, place.kind ? "buildings" : "landmarks", place.kind ?? place.id);

function restPlace(sim, c, id) {
  if (id) return findPlace(sim, c, id);
  const places = doneOf(sim).filter((b) => ["campfire", "tavern", "garden", "market", "statue"].includes(b.kind) && sim.world.reachable(c, b));
  if (!places.length) return { ...sim.world.center, id: "center" };
  const evening = sim.hour > 18 || sim.hour < 6;
  const appeal = (b) => ({ campfire: evening ? 3 : 1, tavern: evening ? 2.8 : 1.4, garden: evening ? 0.6 : 1.8, market: evening ? 0.3 : 1.6, statue: 1 })[b.kind];
  return places.map((b) => [b, appeal(b) * (0.6 + sim.rng.next()) - distanceTo(c, b) * 0.03]).sort((a, b) => b[1] - a[1])[0][0];
}

const DEFINITIONS = {
  eat(sim, c, params) {
    const goal = sim.society.rationMultiplier() < 1 ? 0.75 : 0.92;
    need(c.needs.food < 0.95, "fail.full");
    need(hasFoodSource(sim, c), "fail.nofood");
    return {
      label: t(sim.language, "label.eat"),
      *run() {
        const appetite = () => c.needs.food < goal - 0.08;
        let meals = 0;
        for (let round = 0; round < 5 && (meals === 0 || appetite()); round++) {
          if (!edibleIn(c.inventory)) {
            if (edibleIn(sim.stock.items())) {
              const store = yield* goToStore(sim, c, { run: c.needs.food < 0.1 });
              const item = edibleIn(sim.stock.items());
              if (!item) continue;
              yield act(sim, c, 0.8, "lift", { face: store });
              pocket(c, item, sim.stock.take(item, clamp(Math.ceil((goal - c.needs.food) / ITEMS[item].food), 1, 4)));
              const hearth = c.needs.food > 0.15 && !meals ? hearthNear(sim, c) : null;
              if (hearth) {
                yield* walk(sim, c, () => spotAround(sim, c, hearth, { min: 1, max: 3 }));
                faceToward(c, hearth);
              }
            } else if (nodeSource(sim, c, "berry")) yield* forage(sim, c, 4);
            else yield* fishFor(sim, c, 1, 8);
          }
          const item = edibleIn(c.inventory);
          if (!item) continue;
          const helpings = Math.min(c.inventory[item], Math.max(1, Math.ceil((goal - c.needs.food) / ITEMS[item].food)));
          for (let n = 0; n < helpings; n++) yield* eatOne(sim, c, item);
          meals++;
        }
        if (meals && c.company > 1 && sim.fate.state.said[`feast:${c.id}`] !== sim.day) {
          sim.fate.state.said[`feast:${c.id}`] = sim.day;
          feel(sim, c, "feast");
        }
        need(meals > 0, "fail.nofood");
      },
    };
  },

  sleep(sim, c) {
    const night = sim.isNight;
    need(night || c.needs.energy < 0.75, "fail.rested");
    const home = usableHome(sim, c);
    return {
      label: t(sim.language, night ? "label.sleep" : "label.nap", { home: Boolean(home) }),
      *run() {
        const inside = home && sim.world.reachable(c, home);
        if (inside) yield* walk(sim, c, home.door, { place: t(sim.language, "place.home"), near: 0.9 });
        else {
          const fire = doneOf(sim, "campfire")[0];
          if (fire) yield* walk(sim, c, () => spotAround(sim, c, fire, { min: 1.6, max: 4.2 }));
        }
        c.sleeping = true;
        if (inside) enter(c, home);
        try {
          yield act(sim, c, 1e6, "sleep", { step: "sleep", until: () => (wakesUp(sim, c, inside ? home : null) ? "rested" : null) });
        } finally {
          wake(sim, c);
        }
        if (inside) stir(c, 0.03);
      },
    };
  },

  gather(sim, c, params) {
    const { item } = params;
    if (item === "wheat") return DEFINITIONS.farm(sim, c, params);
    need(["wood", "stone", "berries", "fish", "meat"].includes(item), "fail.item", { item });
    const label = t(sim.language, `label.gather.${item}`);
    if (item === "meat") {
      need(!sim.society.huntingBanned(), "fail.banned");
      need(preyFor(sim, c), "fail.noprey");
      return { label, run: () => hunt(sim, c) };
    }
    if (item === "fish") {
      need(sim.wildlife.fish >= FISH_RESERVE, "fail.nofish");
      need(nearestShore(sim, c), "fail.path", { place: t(sim.language, "place.water") });
      return {
        label,
        *run() {
          if (carriedTotal(c) > CARRY_LIMIT - 3) yield* storeAll(sim, c);
          const caught = yield* fishFor(sim, c, 5, 9);
          need(caught > 0, "fail.nobite");
          yield* storeAll(sim, c);
        },
      };
    }
    const kind = Object.keys(NODE_KINDS).find((id) => NODE_KINDS[id].item === item);
    const allowed = item === "wood" ? (node) => sim.society.mayCutTree(node) : null;
    const chosen = params.node ? sim.world.nodes.get(params.node) : null;
    need(chosen ?? nodeSource(sim, c, kind, allowed), "fail.nonode", { item: itemName(sim, item) });
    return {
      label,
      *run() {
        if (carriedTotal(c) > CARRY_LIMIT - 3) yield* storeAll(sim, c);
        const wanted = amount(params.amount, CARRY_LIMIT);
        let got = 0;
        for (let visit = 0; visit < 5 && got < wanted && carriedTotal(c) < CARRY_LIMIT; visit++) {
          const node = visit === 0 && chosen?.amount >= 1 ? chosen : nodeSource(sim, c, kind, allowed);
          if (!node || (got > 0 && distanceTo(c, node) > 12)) break;
          claim(sim, c, node.id);
          try {
            yield* walk(sim, c, () => spotBeside(sim, c, node));
          } catch (error) {
            if (!(error instanceof Blocked)) throw error;
            c.avoid.set(node.id, sim.time + AVOID_SECONDS * 2);
            unclaim(sim, c, node.id);
            continue;
          }
          got += yield* harvestNode(sim, c, node, item, wanted - got, allowed ?? undefined);
          unclaim(sim, c, node.id);
        }
        need(got > 0, "fail.nonode", { item: itemName(sim, item) });
        yield* storeAll(sim, c);
      },
    };
  },

  store(sim, c) {
    need(carriedTotal(c) > 0, "fail.nothave", { item: "" });
    return { label: t(sim.language, "label.store"), shows: "gather", run: () => storeAll(sim, c) };
  },

  farm(sim, c, params) {
    const farms = doneOf(sim, "farm").filter((farm) => !params.farm || farm.id === params.farm);
    need(farms.length, "fail.nofarm");
    const rank = { harvest: 0, sow: 1, tend: 2 };
    const options = farms
      .map((farm) => ({ farm, job: farmJobs(sim, farm) }))
      .filter(({ farm, job }) => job && sim.world.reachable(c, farm))
      .sort((a, b) => rank[a.job] - rank[b.job] || distanceTo(c, a.farm) - distanceTo(c, b.farm));
    if (!options.length && sim.climate.season === "winter") need(false, "fail.winter");
    const { farm, job } = need(options.find((o) => sim.economy.workersOn("farm", c) === 0 || !claimed(sim, c, `${o.farm.id}:${o.job}`) || o.job === "harvest"), "fail.farmidle");
    params.farm = farm.id;
    return {
      label: t(sim.language, `label.farm.${job}`),
      *run() {
        if (job !== "harvest") claim(sim, c, `${farm.id}:${job}`);
        const alive = () => need(sim.world.buildings.get(farm.id) === farm, "fail.nofarm");
        const start = sim.rng.int(0, 8);
        if (job === "harvest") {
          if (carriedTotal(c) > CARRY_LIMIT - 4) yield* storeAll(sim, c);
          let reaped = 0;
          for (let n = 0; n < 4 && farm.crop.stage >= 1 && carriedTotal(c) < CARRY_LIMIT; n++) {
            yield* walk(sim, c, spotInside(sim, c, farm, start + n));
            for (let cut = 0; cut < 2 && farm.crop.stage >= 1 && carriedTotal(c) < CARRY_LIMIT; cut++) {
              yield labour(sim, c, "farming", SECONDS.reap * 2, "harvest", {});
              alive();
              const share = Math.min(2, farm.crop.left ?? 0, CARRY_LIMIT - carriedTotal(c));
              pocket(c, "wheat", share);
              reaped += share;
              farm.crop.left = (farm.crop.left ?? 0) - share;
              if (farm.crop.left <= 0) Object.assign(farm.crop, { stage: 0, tended: 0, care: 0, left: 0 });
              sim.world.dirty.buildings.add(farm.id);
            }
          }
          need(reaped > 0, "fail.farmidle");
          yield* storeAll(sim, c);
          return;
        }
        for (let n = 0; n < 3; n++) {
          yield* walk(sim, c, spotInside(sim, c, farm, start + n));
          yield labour(sim, c, "farming", SECONDS[job], job, {});
          alive();
        }
        if (job === "sow" && farm.crop.stage <= 0) Object.assign(farm.crop, { stage: 0.03, tended: 0.7, care: 0 });
        if (job === "tend") farm.crop.tended = 1;
        sim.world.dirty.buildings.add(farm.id);
      },
    };
  },

  cook(sim, c) {
    const total = (item) => sim.stock.get(item) + (c.inventory[item] ?? 0);
    need(recipeFor(total), "fail.ingredients");
    const hearth = need(doneOf(sim, "kitchen")[0] ?? doneOf(sim, "campfire")[0], "fail.nofire");
    return {
      label: t(sim.language, "label.cook"),
      *run() {
        const store = yield* goToStore(sim, c);
        yield act(sim, c, 1, "lift", { face: store });
        for (const [item, n] of Object.entries(c.inventory)) {
          pocket(c, item, -n);
          sim.stock.add(item, n);
        }
        const pans = [];
        while (pans.length < 3) {
          const recipe = recipeFor(sim.stock.get);
          if (!recipe || carriedTotal(c) + Object.values(recipe.needs).reduce((a, b) => a + b, 0) > CARRY_LIMIT) break;
          for (const [item, n] of Object.entries(recipe.needs)) pocket(c, item, sim.stock.take(item, n));
          pans.push(recipe);
        }
        need(pans.length, "fail.ingredients");
        yield* walk(sim, c, () => (hearth.w > 1 ? spotBeside(sim, c, hearth) : spotAround(sim, c, hearth, { min: 0.9, max: 1.7 })));
        let cooked = 0;
        for (const recipe of pans) {
          yield labour(sim, c, "cooking", SECONDS.stir * (hearth.kind === "kitchen" ? 0.75 : 1), "cook", { face: hearth });
          for (const [item, n] of Object.entries(recipe.needs)) pocket(c, item, -n);
          cooked += recipe.meals;
        }
        pocket(c, "meal", cooked);
        yield* storeAll(sim, c);
      },
    };
  },

  build(sim, c, params) {
    const def = need(BUILDINGS[params.kind], "fail.kind", { kind: params.kind });
    const name = params.name ? String(params.name).slice(0, 40) : null;
    need(sitesOf(sim).length < siteLimit(sim), "fail.toomany");
    const spot = need(sim.world.findSite(params.kind), "fail.nosite", { name: nameOf(sim.language, "buildings", params.kind) });
    return {
      label: t(sim.language, "label.build", { name: name ?? nameOf(sim.language, "buildings", params.kind) }),
      *run() {
        yield* approach(sim, c, () => ({ x: spot.x + def.w / 2, y: spot.y + def.h / 2 }), 3, { seconds: 60 });
        yield act(sim, c, 3, "survey", { face: { x: spot.x + def.w / 2, y: spot.y + def.h / 2 } });
        const site = need(openSite(sim, { kind: params.kind, name, by: c }), "fail.nosite", { name: nameOf(sim.language, "buildings", params.kind) });
        sim.economy.lastPlanAt = sim.time;
        c.task.params.site = site.id;
        yield* raiseSite(sim, c, site);
      },
    };
  },

  help_build(sim, c, params) {
    const site = need(sim.world.buildings.get(params.site), "fail.sitegone");
    need(site.status === "site", "fail.sitedone");
    need(sim.world.reachable(c, site), "fail.path", { place: site.name });
    return { label: site.damaged ? taskText(sim.language, "mend", { building: site.name }) : t(sim.language, "label.help_build", { name: site.name }), run: () => raiseSite(sim, c, site) };
  },

  talk(sim, c, params) {
    const other = person(sim, c, params.to);
    need(!other.sleeping && !other.inside, "fail.asleep", { to: firstName(other.name) });
    need(other.task?.source !== "god", "fail.engaged", { to: firstName(other.name) });
    return {
      label: t(sim.language, "label.talk", { to: firstName(other.name) }),
      *run() {
        yield* reachPerson(sim, c, other);
        if (!canConverse(sim, other)) yield* waitWhile(sim, c, () => other.alive && !canConverse(sim, other), 7, "wait", "idle");
        const talk = need(openConversation(sim, c, other, { topic: params.topic, turns: params.turns }), "fail.engaged", { to: firstName(other.name) });
        if (params.text) takeTurn(sim, talk, c, params.text, params.tone, { fromMind: params.fromMind ?? true });
        yield* waitWhile(sim, c, () => c.conversation?.id === talk.id, 120);
      },
    };
  },

  give(sim, c, params) {
    const other = person(sim, c, params.to);
    const { item } = params;
    need(ITEMS[item], "fail.nothave", { item });
    const wanted = Math.min(CARRY_LIMIT, amount(params.amount, 1));
    need((c.inventory[item] ?? 0) + sim.stock.get(item) >= 1, "fail.nothave", { item: itemName(sim, item) });
    return {
      label: t(sim.language, "label.give", { item: itemName(sim, item), to: firstName(other.name) }),
      *run() {
        if ((c.inventory[item] ?? 0) < wanted && sim.stock.get(item) >= 1) {
          if (carriedTotal(c) + wanted > CARRY_LIMIT) yield* storeAll(sim, c, (id) => id === item);
          const store = yield* goToStore(sim, c);
          yield act(sim, c, 0.8, "lift", { face: store });
          pocket(c, item, sim.stock.take(item, wanted - (c.inventory[item] ?? 0)));
        }
        yield* reachPerson(sim, c, other);
        const n = Math.min(wanted, c.inventory[item] ?? 0);
        need(n >= 1, "fail.nothave", { item: itemName(sim, item) });
        yield act(sim, c, 1.4, "give", { step: "talk", face: other });
        need(other.alive, "fail.nobody");
        pocket(c, item, -n);
        pocket(other, item, n);
        sim.emit("gift", { from: c.id, fromName: c.name, to: other.id, toName: other.name, item, amount: n });
        exchange(sim, c, other, "warm");
        relationOf(sim, other, c).affinity = clamp(relationOf(sim, other, c).affinity + 0.1, -1, 1);
        remember(sim, other, t(sim.language, "memory.gift", { from: firstName(c.name), item: itemName(sim, item) }), 0.5);
        remember(sim, c, t(sim.language, "memory.gave", { to: firstName(other.name), item: itemName(sim, item) }), 0.3);
        settleBond(sim, c, other);
      },
    };
  },

  go(sim, c, params) {
    if (params.place === "player") {
      return { label: t(sim.language, "label.follow", { to: sim.avatar.nameFor(c) }), run: () => followPlayer(sim, c, params.seconds) };
    }
    const place = need(findPlace(sim, c, params.place), "fail.place", { place: params.place });
    need(sim.world.reachable(c, place), "fail.path", { place: placeName(sim, place) });
    return {
      label: t(sim.language, "label.go", { place: placeName(sim, place) }),
      *run() {
        yield* walk(sim, c, () => (place.w ? spotFor(sim, c, place) : spotAround(sim, c, place, { min: 0, max: 3 })), { place: placeName(sim, place) });
        yield act(sim, c, 4, "look", { step: "idle", face: place.w ? place : null });
      },
    };
  },

  relax(sim, c, params) {
    const place = need(restPlace(sim, c, params.place), "fail.place", { place: params.place });
    params.place = place.id;
    return {
      label: t(sim.language, "label.relax", { place: placeName(sim, place) }),
      *run() {
        yield* walk(sim, c, () => (place.kind === "campfire" || !place.w ? spotAround(sim, c, place, { min: 1.2, max: 3.4 }) : spotFor(sim, c, place)));
        const cheer = place.kind === "tavern" ? 0.0022 : 0.0012;
        yield act(sim, c, sim.rng.range(14, 26), place.kind === "campfire" ? "sit" : "rest", {
          step: "idle", face: place.w ? place : null,
          each: (dt) => {
            c.needs.energy = clamp(c.needs.energy + dt * 0.0008);
            if (c.company) c.needs.social = clamp(c.needs.social + dt * cheer);
          },
        });
        stir(c, 0.02);
      },
    };
  },

  celebrate(sim, c) {
    const fire = doneOf(sim, "campfire")[0] ?? { ...sim.world.center };
    return {
      label: t(sim.language, "label.celebrate"),
      *run() {
        yield* walk(sim, c, () => spotAround(sim, c, fire, { min: 1.3, max: 4 }));
        yield act(sim, c, sim.rng.range(14, 22), "dance", {
          face: fire,
          each: (dt) => {
            c.needs.social = clamp(c.needs.social + dt * 0.004 * sim.society.socialMultiplier());
          },
        });
        stir(c, 0.1);
      },
    };
  },

  dance(sim, c, params) {
    return {
      label: t(sim.language, "label.celebrate"),
      shows: "celebrate",
      *run() {
        yield act(sim, c, amount(params.seconds, 8), "dance", { face: sim.avatar.active ? sim.avatar : null });
        c.needs.social = clamp(c.needs.social + 0.12);
        stir(c, 0.12);
      },
    };
  },

  defend(sim, c) {
    const threat = threatNear(sim, c, 26);
    const kind = threat ? nameOf(sim.language, "animals", threat.kind) : null;
    return { label: t(sim.language, "label.defend", { kind }), run: () => (threat ? fight(sim, c, threat) : patrol(sim, c)) };
  },

  heal(sim, c, params) {
    const other = person(sim, c, params.to);
    need(other.health < 0.95 || other.illness, "fail.healthy", { to: firstName(other.name) });
    return {
      label: other.illness ? taskText(sim.language, "tend", { name: firstName(other.name) }) : t(sim.language, "label.heal", { to: firstName(other.name) }),
      *run() {
        const room = sim.world.buildings.get(other.inside);
        if (room) yield* walk(sim, c, room.door);
        else yield* reachPerson(sim, c, other, 1.4);
        if (room && other.inside === room.id) enter(c, room);
        try {
          yield labour(sim, c, "healing", other.illness ? 12 : 8, "heal", { face: other });
        } finally {
          if (room) wake(sim, c);
        }
        need(other.alive, "fail.nobody");
        const relief = 0.25 + sim.society.skillOf(c, "healing") * 0.3;
        if (!other.illness) other.health = clamp(other.health + relief);
        nurse(sim, c, other);
        exchange(sim, c, other, "warm");
        remember(sim, other, t(sim.language, "memory.healed", { from: firstName(c.name) }), 0.6);
      },
    };
  },

  teach(sim, c, params) {
    const other = person(sim, c, params.to);
    need(!other.sleeping && !other.inside, "fail.asleep", { to: firstName(other.name) });
    const work = WORK_KINDS.includes(params.work) ? params.work : bestSkill(c);
    params.work = work;
    return {
      label: t(sim.language, "label.teach", { to: firstName(other.name) }),
      *run() {
        yield* reachPerson(sim, c, other);
        if (!canConverse(sim, other)) yield* waitWhile(sim, c, () => other.alive && !canConverse(sim, other), 6, "wait", "idle");
        const talk = need(openConversation(sim, c, other, { topic: "teach", turns: 4, work }), "fail.engaged", { to: firstName(other.name) });
        yield* waitWhile(sim, c, () => c.conversation?.id === talk.id, 90, "teach");
        const gain = Math.max(0, (c.skills[work] ?? 0) - (other.skills[work] ?? 0)) * (doneOf(sim, "school").length ? 0.3 : 0.18) + 0.01;
        other.skills[work] = clamp((other.skills[work] ?? 0) + gain);
        sim.society.practice(c, "teaching", 25);
        c.needs.purpose = clamp(c.needs.purpose + 0.12);
        other.needs.purpose = clamp(other.needs.purpose + 0.08);
        remember(sim, other, t(sim.language, "memory.taught", { from: firstName(c.name), work: nameOf(sim.language, "work", work) }), 0.45);
      },
    };
  },

  propose(sim, c, params) {
    need(params.text || params.effect, "fail.notext");
    return {
      label: t(sim.language, "label.propose"),
      *run() {
        const forum = doneOf(sim, "townhall")[0] ?? doneOf(sim, "campfire")[0];
        if (forum && sim.world.reachable(c, forum)) yield* walk(sim, c, () => spotAround(sim, c, forum, { min: 0.8, max: 4.5 }));
        yield act(sim, c, 2.5, "speak", { step: "talk" });
        const result = sim.society.propose(c, params.text ?? "", params.effect ?? null);
        if (!result.ok) throw new Refused(result.reason);
        hearAloud(sim, c, result.proposal.text, "neutral");
        c.needs.purpose = clamp(c.needs.purpose + 0.12);
      },
    };
  },

  vote(sim, c, params) {
    const stance = params.stance === "against" ? "against" : "for";
    need(sim.society.proposals.some((p) => p.id === params.proposal), "fail.vote");
    return {
      label: t(sim.language, "label.vote", { stance }),
      *run() {
        yield act(sim, c, 1.6, "vote", { step: "idle" });
        if (!sim.society.proposals.some((p) => p.id === params.proposal)) return;
        const result = sim.society.vote(c, params.proposal, stance);
        if (!result.ok) throw new Refused(result.reason);
        c.needs.purpose = clamp(c.needs.purpose + 0.04);
      },
    };
  },

  pray(sim, c, params) {
    return {
      label: t(sim.language, "label.pray"),
      *run() {
        const altars = doneOf(sim).filter((b) => BUILDINGS[b.kind].role === "faith" && sim.world.reachable(c, b)).sort((a, b) => distanceTo(c, a) - distanceTo(c, b));
        const altar = altars[0];
        if (altar) yield* walk(sim, c, () => (altar.w > 1 ? spotBeside(sim, c, altar) : spotAround(sim, c, altar, { min: 0.9, max: 2.4 })));
        const wish = composePrayer(sim, c);
        const text = String(params.text || wish.text).slice(0, 240);
        c.thought = text;
        yield act(sim, c, altar ? 9 : 7, "pray", { face: altar ?? null });
        sim.society.practice(c, "faith", 8);
        c.needs.purpose = clamp(c.needs.purpose + (altar ? 0.14 : 0.08));
        c.lastPrayerAt = sim.time;
        stir(c, 0.04);
        rememberPlea(sim, c, { ...wish, text });
        sim.emit("prayer", { from: c.id, fromName: c.name, text, wish: wish.key, about: wish.about });
      },
    };
  },

  found_trade(sim, c, params) {
    need(WORK_KINDS.includes(params.work), "fail.trade");
    const name = String(params.name || nameOf(sim.language, "trades", params.work)).slice(0, 40);
    return {
      label: t(sim.language, "label.found_trade", { name }),
      *run() {
        yield act(sim, c, 3, "speak", { step: "talk" });
        const result = sim.society.foundTrade(c, name, params.work);
        if (!result.ok) throw new Refused(result.reason);
        settleTrade(sim, c, result.trade);
      },
    };
  },

  take_trade(sim, c, params) {
    const trade = need(sim.society.trades.find((entry) => entry.id === params.trade), "fail.trade");
    return {
      label: t(sim.language, "label.take_trade", { name: trade.name }),
      *run() {
        yield act(sim, c, 2, "speak", { step: "talk" });
        const result = sim.society.takeTrade(c, params.trade);
        if (!result.ok) throw new Refused(result.reason);
        settleTrade(sim, c, trade);
      },
    };
  },

  wander(sim, c) {
    return {
      label: t(sim.language, "label.wander"),
      *run() {
        for (let stop = 0; stop < 2; stop++) {
          const spot = strollSpot(sim, c);
          if (spot) yield* walk(sim, c, spot);
          yield act(sim, c, sim.rng.range(2, 4.5), "look", { step: "idle" });
        }
      },
    };
  },

  flee(sim, c, params) {
    const threat = animalOf(sim, params.from);
    return {
      label: t(sim.language, "label.flee", { from: threat ? nameOf(sim.language, "animals", threat.kind) : "?" }),
      *run() {
        const deadline = sim.time + 40;
        const home = sim.world.buildings.get(c.homeId);
        while (sim.time < deadline) {
          const danger = animalOf(sim, params.from);
          if (!danger || distance(c, danger) > 11) break;
          if (home && distance(c, home.door) < 14 && distance(danger, home.door) > distance(c, home.door) && sim.world.reachable(c, home)) {
            yield* walk(sim, c, home.door, { run: true, near: 0.9 });
            enter(c, home);
            try {
              yield act(sim, c, 25, "hide", { step: "idle", until: () => { const near = animalOf(sim, params.from); return !near || distance(near, home.door) > 9 ? "safe" : null; } });
            } finally {
              wake(sim, c);
            }
            break;
          }
          const refuge = refugeFrom(sim, c, danger);
          if (!refuge || !setCourse(sim, c, refuge)) {
            yield act(sim, c, 0.6, "cower", { step: "idle", face: danger });
            continue;
          }
          const until = sim.time + 2.5;
          yield { step: "walk", pose: "run", run: true, tick: (dt) => { const state = followCourse(sim, c, dt, true); return state !== "moving" || sim.time > until ? state : undefined; } };
        }
      },
    };
  },
};

class Refused extends Error {}

export function enter(c, building) {
  c.inside = building.id;
  c.x = building.x + building.w / 2;
  c.y = building.y + building.h / 2;
  c.spot = null;
}

export function wake(sim, c) {
  c.sleeping = false;
  if (!c.inside) return;
  const building = sim.world.buildings.get(c.inside);
  c.inside = null;
  if (!building || Math.abs(c.x - building.x - building.w / 2) > 0.6 || Math.abs(c.y - building.y - building.h / 2) > 0.6) return;
  const spot = spotBeside(sim, c, building) ?? building.door;
  const door = sim.citizens.some((o) => o !== c && o.alive && !o.inside && distance(o, building.door) < 0.7) ? spot : building.door;
  c.x = door.x;
  c.y = door.y;
}

export const wakeHour = (sim, c) => 6.1 + c.chronotype * 0.8 + (sim.climate.season === "winter" ? 0.6 : 0);
export const bedHour = (sim, c) => (sim.society.hasLaw("curfew") ? 21.6 : 22) + c.chronotype - (sim.climate.season === "winter" ? 0.7 : 0);

const usableHome = (sim, c) => {
  const home = sim.world.buildings.get(c.homeId);
  return home?.status === "done" && !(home.fire > 0) ? home : null;
};

function wakesUp(sim, c, home) {
  if (home && usableHome(sim, c) !== home) return true;
  if (c.needs.food < 0.1 && c.needs.energy > 0.3 && sim.stock.food() > 0.1) return true;
  const { hour } = sim;
  const bedtime = hour >= bedHour(sim, c) - 0.3 || hour < wakeHour(sim, c);
  if (bedtime) return false;
  return c.needs.energy > (hour < 11 ? 0.8 : 0.62);
}

function* hunt(sim, c) {
  const prey = need(preyFor(sim, c), "fail.noprey");
  claim(sim, c, prey.id);
  if (carriedTotal(c) > 3) yield* storeAll(sim, c);
  const deadline = sim.time + 50;
  let meat = 0;
  while (animalOf(sim, prey.id) && sim.time < deadline) {
    const close = yield* approach(sim, c, () => animalOf(sim, prey.id), 2.4, { run: true, seconds: 25 });
    if (!close) break;
    yield labour(sim, c, "hunting", 1.6, "throw", { face: prey });
    if (!animalOf(sim, prey.id)) break;
    if (sim.rng.chance(0.45 + sim.society.skillOf(c, "hunting") * 0.45)) ({ meat } = sim.wildlife.hurt(prey.id, 1, c.id));
  }
  if (animalOf(sim, prey.id)) {
    c.avoid.set(prey.id, sim.time + 90);
    throw new Blocked("fail.escaped");
  }
  yield* walk(sim, c, sim.world.nearestWalkable(prey.x, prey.y, 4) ?? { x: c.x, y: c.y }, { near: 1.2 });
  yield labour(sim, c, "hunting", 4, "pick", {});
  pocket(c, "meat", meat);
  remember(sim, c, t(sim.language, "memory.caught", { kind: nameOf(sim.language, "animals", prey.kind) }), 0.25);
  yield* storeAll(sim, c);
}

function* fight(sim, c, threat) {
  const deadline = sim.time + 45;
  const start = { x: c.x, y: c.y };
  while (sim.time < deadline && c.health > 0.4) {
    const danger = animalOf(sim, threat.id);
    if (!danger || strayed(sim, start, danger)) break;
    const close = yield* approach(sim, c, () => animalOf(sim, threat.id), 1.7, { run: true, seconds: 14 });
    if (!close) break;
    yield labour(sim, c, "guarding", 1.1, "fight", { face: danger });
    if (animalOf(sim, threat.id)) sim.wildlife.hurt(threat.id, 0.45 + c.temper.brave * 0.4 + sim.society.skillOf(c, "guarding") * 0.6, c.id);
  }
  if (!animalOf(sim, threat.id)) {
    c.needs.purpose = clamp(c.needs.purpose + 0.25);
    stir(c, 0.12);
  }
}

function* patrol(sim, c) {
  const centre = sim.world.center;
  const start = sim.rng.range(0, Math.PI * 2);
  for (let leg = 0; leg < 4; leg++) {
    const angle = start + leg * 1.1;
    const post = sim.world.nearestWalkable(centre.x + Math.cos(angle) * 13, centre.y + Math.sin(angle) * 13, 6);
    if (!post || !sim.world.reachable(c, post)) continue;
    yield* walk(sim, c, post);
    const threat = threatNear(sim, c, 14);
    if (threat) {
      yield* fight(sim, c, threat);
      return;
    }
    yield labour(sim, c, "guarding", 4, "guard", {});
  }
}

function* followPlayer(sim, c, seconds = Infinity) {
  const { avatar } = sim;
  const until = sim.time + realTime(sim, seconds);
  c.followingPlayer = true;
  try {
    const heel = () => (avatar.active && c.followingPlayer ? sim.world.nearestWalkable(avatar.x, avatar.y, 5) : null);
    while (avatar.active && c.followingPlayer && (c.ledByPlayer || sim.time < until)) {
      const range = avatar.form === "giant" ? 3.2 : 1.8;
      const spot = heel();
      if (spot && distance(c, spot) > range + 0.5) yield* approach(sim, c, heel, range, { run: distance(c, avatar) > 5, seconds: 20 });
      yield act(sim, c, 0.4, "look", { step: "idle", face: avatar });
    }
  } finally {
    c.followingPlayer = false;
  }
}

function* raiseSite(sim, c, site) {
  const deadline = sim.time + 150;
  const open = () => sim.world.buildings.get(site.id) === site && site.status === "site";
  const carriesUseful = () => Object.keys(missingFor(sim, site, c)).some((item) => (c.inventory[item] ?? 0) >= 1);
  const besideSite = function* () {
    yield* walk(sim, c, () => (BUILDINGS[site.kind].walkable ? spotInside(sim, c, site, sim.rng.int(0, 9)) : spotBeside(sim, c, site)), { place: site.name });
  };
  let worked = false;
  while (open() && sim.time < deadline) {
    if (carriesUseful()) {
      yield* besideSite();
      yield act(sim, c, 1, "drop", { face: site });
      if (open()) deliver(sim, c, site);
      worked = true;
      continue;
    }
    if (site.laborDone < laborCeiling(site) - 1e-6) {
      yield* besideSite();
      yield act(sim, c, SECONDS.hammer * 2, "hammer", {
        face: site,
        each: (dt) => {
          if (!open()) return "gone";
          sim.society.practice(c, "building", dt);
          return addLabor(sim, site, laborOf(sim, c, site, dt), c) ? null : "waiting";
        },
      });
      worked = true;
      continue;
    }
    const missing = Object.entries(missingFor(sim, site));
    if (!missing.length) {
      if (!Object.entries(site.need).some(([item, n]) => (site.delivered[item] ?? 0) < n)) {
        addLabor(sim, site, site.labor, c);
        break;
      }
      yield act(sim, c, 3, "wait", { step: "idle", face: site });
      if (worked) break;
      worked = true;
      continue;
    }
    const inStore = missing.find(([item]) => sim.stock.get(item) >= 1);
    if (carriedTotal(c) > CARRY_LIMIT - 2) yield* storeAll(sim, c);
    if (inStore) {
      const store = yield* goToStore(sim, c);
      yield act(sim, c, 1, "lift", { face: store });
      for (const [item, n] of Object.entries(missingFor(sim, site))) {
        const load = Math.min(n, CARRY_LIMIT - carriedTotal(c));
        if (load >= 1) pocket(c, item, sim.stock.take(item, load));
      }
      if (!carriesUseful()) continue;
    } else {
      const [item, n] = missing.find(([id]) => ["wood", "stone"].includes(id)) ?? missing[0];
      const kind = item === "stone" ? "rock" : "tree";
      const allowed = item === "wood" ? (node) => sim.society.mayCutTree(node) : null;
      const node = need(nodeSource(sim, c, kind, allowed), "fail.materials", { item: itemName(sim, item) });
      claim(sim, c, node.id);
      yield* walk(sim, c, () => spotBeside(sim, c, node));
      const got = yield* harvestNode(sim, c, node, item, n, allowed ?? undefined);
      unclaim(sim, c, node.id);
      need(got > 0, "fail.materials", { item: itemName(sim, item) });
    }
  }
}

function strayed(sim, start, danger) {
  if (distance(start, danger) < LEASH && distance(danger, sim.world.center) < 24) return false;
  return !sim.living().some((o) => !o.inside && distance(o, danger) < 5);
}

export const bestSkill = (c) => WORK_KINDS.reduce((best, work) => ((c.skills[work] ?? 0) > (c.skills[best] ?? 0) ? work : best), WORK_KINDS[0]);

function settleTrade(sim, c, trade) {
  const calling = t(sim.language, "goal", { work: trade.work });
  c.needs.purpose = clamp(c.needs.purpose + 0.25);
  if (c.arc) c.baseGoal = calling;
  else {
    c.goal = calling;
    sim.emit("goal", { from: c.id, fromName: c.name, text: c.goal });
  }
  remember(sim, c, t(sim.language, "memory.trade", { name: trade.name }), 0.65);
}

function strollSpot(sim, c) {
  for (let n = 0; n < 8; n++) {
    const angle = sim.rng.range(0, Math.PI * 2);
    const radius = sim.rng.range(3, 9);
    const centre = sim.world.center;
    const homeward = distance(c, centre) > 16 ? 0.4 : 0;
    const x = c.x + Math.cos(angle) * radius + (centre.x - c.x) * homeward;
    const y = c.y + Math.sin(angle) * radius + (centre.y - c.y) * homeward;
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    const spot = { x: tx + 0.5, y: ty + 0.5 };
    if (sim.world.isWalkable(tx, ty) && !sim.world.buildingAt(x, y) && sim.world.reachable(c, spot)) return spot;
  }
  return null;
}

export function refugeFrom(sim, c, danger, reach = 9) {
  const away = Math.atan2(c.y - danger.y, c.x - danger.x);
  for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6]) {
    const x = c.x + Math.cos(away + turn) * reach;
    const y = c.y + Math.sin(away + turn) * reach;
    const spot = sim.world.nearestWalkable(clamp(x, 1, sim.world.size - 1), clamp(y, 1, sim.world.size - 1), 3);
    if (spot && sim.world.reachable(c, spot) && distance(spot, danger) > distance(c, danger)) return spot;
  }
  return null;
}

function readAction(action) {
  if (typeof action === "string") return { action, params: {} };
  const { action: id, params, source, label, distance: ignored, id: optionId, ...rest } = action ?? {};
  return { action: id, params: { ...rest, ...params }, source };
}

export function feasible(sim, c, { action, params = {} }) {
  const define = [DEFINITIONS, DEEDS].find((book) => Object.hasOwn(book, action ?? ""))?.[action];
  if (!define) return { ok: false, reason: t(sim.language, "fail.unknown", { action }) };
  const law = sim.society.forbids?.(c, { action, ...params });
  if (law) return { ok: false, reason: law };
  try {
    define(sim, c, params);
    return { ok: true };
  } catch (error) {
    if (!(error instanceof Blocked)) throw error;
    return { ok: false, reason: t(sim.language, error.key, error.vars) };
  }
}

export function startTask(sim, c, raw, sourceOption = null) {
  const request = readAction(raw);
  const source = (typeof sourceOption === "string" ? sourceOption : sourceOption?.source) ?? request.source ?? "mind";
  const { action, params } = request;
  const refuse = (reason, label = action) => {
    if (source !== "instinct") noteFailure(sim, c, { action, params, label, reason });
    return { ok: false, reason };
  };
  if (!c?.alive) return { ok: false, reason: t(sim.language, "fail.dead") };
  const define = [DEFINITIONS, DEEDS].find((book) => Object.hasOwn(book, action ?? ""))?.[action] ?? null;
  if (!define || (!ACTIONS[action] && source === "mind")) return refuse(t(sim.language, "fail.unknown", { action }));
  if (c.cradle || (stageOf(c) === "child" && source !== "god" && (GROWN_WORK.has(action) || GROWN_ITEMS.has(params.item)))) return refuse(t(sim.language, "fail.child"), labelGuess(sim, action, params));
  if (c.task?.source === "god" && source !== "god") return { ok: false, reason: t(sim.language, "fail.godtask") };
  if (c.ledByPlayer && source === "mind" && params.place !== "player" && sim.avatar.active) return { ok: false, reason: t(sim.language, "fail.led", { name: sim.avatar.nameFor(c) }) };
  if (source !== "god") {
    const law = sim.society.forbids?.(c, { action, ...params });
    if (law) return refuse(law);
  }
  if (source === "mind" && c.task?.kind === "talk" && c.task.source === "mind" && c.task.params.text && !c.conversation && action !== "talk") {
    c.queued = { action, params };
    return { ok: true, queued: true };
  }
  let plan;
  try {
    plan = define(sim, c, params);
  } catch (error) {
    if (!(error instanceof Blocked)) throw error;
    const reason = t(sim.language, error.key, error.vars);
    c.avoid.set(keyOf(action, params), sim.time + AVOID_SECONDS);
    return STRANGE_FAILURES.has(error.key) ? { ok: false, reason } : refuse(reason, labelGuess(sim, action, params));
  }
  cancelTask(sim, c);
  if (c.conversation?.with === "player" && source !== "instinct") c.conversation.until = Math.min(c.conversation.until, c.saying?.until ?? sim.time + 1);
  c.task = { action: plan.shows ?? action, kind: action, params, label: plan.label, step: "idle", pose: "stand", progress: 0, source, startedAt: sim.time };
  c.run = { steps: plan.run(), current: null, last: undefined };
  c.recentWork = [...c.recentWork.slice(-4), keyOf(action, params)];
  sim.emit("task", { from: c.id, fromName: c.name, action: c.task.action, label: plan.label, source });
  sim.touch(c);
  return { ok: true, task: c.task };
}

function labelGuess(sim, action, params) {
  try {
    if (action === "gather") return t(sim.language, `label.gather.${params.item}`);
    if (action === "build") return t(sim.language, "label.build", { name: params.name ?? nameOf(sim.language, "buildings", params.kind) });
    return t(sim.language, `label.${action}`, { to: firstName(sim.citizen(params.to)?.name ?? "?"), item: params.item, place: params.place, name: params.name ?? "?" });
  } catch {
    return String(action);
  }
}

function noteFailure(sim, c, failure) {
  c.lastFailure = { ...failure, params: { ...failure.params }, t: sim.time };
  remember(sim, c, t(sim.language, "memory.fail", failure), 0.3);
}

export function advanceTask(sim, c, dt) {
  const { run, task } = c;
  try {
    if (!run.current) {
      const { value, done } = run.steps.next(run.last);
      if (c.run !== run) {
        run.steps.return();
        return;
      }
      if (done) {
        finishTask(sim, c, { ok: true });
        return;
      }
      run.current = value;
      Object.assign(task, { step: value.step, pose: value.pose, progress: 0 });
    }
    c.running = Boolean(run.current.run);
    const result = run.current.tick(dt);
    task.progress = run.current.progress ?? pathProgress(c);
    if (result === undefined || c.run !== run) return;
    run.last = result;
    run.current = null;
  } catch (error) {
    if (!(error instanceof Blocked) && !(error instanceof Refused)) throw error;
    const reason = error instanceof Refused ? error.message : t(sim.language, error.key, error.vars);
    finishTask(sim, c, { ok: false, reason });
  }
}

const pathProgress = (c) => (c.path?.length ? c.pathAt / c.path.length : 0);

function finishTask(sim, c, { ok, reason = null }) {
  const { task } = c;
  release(sim, c);
  c.pauseUntil = sim.time + sim.rng.range(0.3, 1.1);
  if (!ok) {
    c.avoid.set(keyOf(task.kind, task.params), sim.time + AVOID_SECONDS);
    if (task.params.to) c.avoid.set(`to:${task.params.to}`, sim.time + AVOID_SECONDS);
    noteFailure(sim, c, { action: task.action, params: task.params, label: task.label, reason });
  }
  sim.emit("taskDone", { from: c.id, fromName: c.name, action: task.action, label: task.label, ok, reason, source: task.source });
  const { queued } = c;
  c.queued = null;
  if (queued) startTask(sim, c, queued, "mind");
  sim.touch(c);
}

function release(sim, c) {
  for (const key of c.claims) if (sim.claims.get(key) === c.id) sim.claims.delete(key);
  c.claims.clear();
  c.task = null;
  c.run = null;
  c.spot = null;
  c.running = false;
  clearCourse(c);
}

export function cancelTask(sim, c) {
  if (c.run) {
    try {
      c.run.steps.return();
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
    }
  }
  release(sim, c);
}

export { hasFoodSource, nodeSource, nearestShore, preyFor, centreOf, CRITICAL_NEED, DAY_SECONDS, buildingName };
