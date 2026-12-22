import test from "node:test";
import assert from "node:assert/strict";
import { ACTION_IDS, BUILDINGS, DAY_SECONDS, NEEDS } from "../src/shared/content.js";
import { createSim } from "../src/sim/Sim.js";

const rosterOf = (n) => Array.from({ length: n }, (_, i) => ({ id: `v${i + 1}`, modelId: `mock:${i % 4}`, modelName: `Mock ${i % 4}`, color: "#c96" }));
const village = (seed, n = 8, extra = {}) => createSim({ seed, roster: rosterOf(n), language: "es", ...extra });
const run = (sim, seconds, each = null, dt = 0.5) => {
  for (let t = 0; t < seconds; t += dt) {
    sim.step(dt);
    if (each?.()) return true;
  }
  return false;
};
const listen = (sim) => {
  const events = [];
  sim.on((event) => events.push(event));
  return events;
};
const average = (list, read) => list.reduce((sum, entry) => sum + read(entry), 0) / list.length;
const gapOf = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const calm = (c) => Object.assign(c.needs, { food: 0.9, energy: 0.95, social: 0.9, purpose: 0.9 });
const withoutBeasts = (sim) => {
  for (const animal of [...sim.wildlife.animals]) if (["wolf", "bear"].includes(animal.kind)) sim.wildlife.remove(animal.id);
};

test("a new village stands on legal ground with a home for everyone", () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const sim = village(seed, 12);
    const kinds = [...sim.world.buildings.values()].map((b) => b.kind);
    for (const kind of ["campfire", "storehouse", "farm"]) assert.ok(kinds.includes(kind), `${kind} in seed ${seed}`);
    assert.equal(kinds.filter((kind) => kind === "house").length, 6);
    for (const b of sim.world.buildings.values()) {
      assert.ok(sim.world.isWalkable(Math.floor(b.door.x), Math.floor(b.door.y)), `${b.kind} door is walkable`);
      for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) assert.ok(!sim.world.isWater(x, y), `${b.kind} is dry`);
    }
    for (const c of sim.citizens) {
      assert.ok(sim.world.buildings.has(c.homeId));
      assert.ok(sim.world.isWalkable(Math.floor(c.x), Math.floor(c.y)));
    }
    assert.equal(Math.round(sim.hour), 7);
    assert.equal(sim.day, 1);
  }
});

test("a hungry villager beside the storehouse eats within seconds", () => {
  const sim = village(3);
  withoutBeasts(sim);
  const events = listen(sim);
  const c = sim.citizens[0];
  const store = [...sim.world.buildings.values()].find((b) => b.kind === "storehouse");
  Object.assign(c, { x: store.door.x, y: store.door.y });
  c.needs.food = 0.1;
  assert.ok(run(sim, 25, () => events.some((e) => e.type === "ate" && e.from === c.id)));
  run(sim, 40);
  assert.ok(c.needs.food > 0.6, `food is ${c.needs.food}`);
});

test("with an empty storehouse a starving villager feeds from the land", () => {
  const sim = village(4);
  withoutBeasts(sim);
  for (const [item, n] of Object.entries(sim.stock.items())) sim.stock.take(item, n);
  const events = listen(sim);
  const c = sim.citizens[1];
  c.needs.food = 0.02;
  assert.ok(run(sim, 120, () => events.some((e) => e.type === "ate" && e.from === c.id)));
  assert.ok(c.alive && c.health > 0.5);
});

test("critical hunger interrupts a task ordered by the mind but not one ordered by a god", () => {
  const sim = village(5);
  withoutBeasts(sim);
  const [a, b] = sim.citizens;
  for (const [c, source] of [[a, "mind"], [b, "god"]]) {
    calm(c);
    assert.ok(sim.startTask(c, { action: "gather", item: "wood" }, source).ok);
    c.needs.food = 0.15;
  }
  run(sim, 1.5);
  assert.equal(a.task.action, "eat");
  assert.equal(b.task.action, "gather");
  assert.equal(b.task.source, "god");
  assert.equal(sim.startTask(b, { action: "wander" }, "mind").ok, false);
});

test("talking lifts the social need of both people and they remember it", () => {
  const sim = village(6);
  withoutBeasts(sim);
  const events = listen(sim);
  const [a, b] = sim.citizens;
  for (const c of sim.citizens) calm(c);
  a.needs.social = 0.2;
  b.needs.social = 0.2;
  const spot = sim.world.nearestWalkable(a.x + 1.5, a.y);
  Object.assign(b, spot);
  assert.ok(sim.startTask(a, { action: "talk", to: b.id }).ok);
  assert.ok(run(sim, 30, () => a.conversation && b.conversation));
  run(sim, 60, () => !a.conversation);
  const said = events.filter((e) => e.type === "say" && [a.id, b.id].includes(e.from));
  assert.ok(said.some((e) => e.from === a.id && e.to === b.id && e.text), "a spoke");
  assert.ok(said.some((e) => e.from === b.id && e.to === a.id && e.text), "b answered");
  assert.ok(a.needs.social > 0.3 && b.needs.social > 0.3, `${a.needs.social} ${b.needs.social}`);
  assert.ok(a.relations[b.id].talks >= 1 && a.relations[b.id].talks === b.relations[a.id].talks);
  assert.ok(a.memories.some((m) => m.text.includes(b.name.split(" ")[0])));
});

test("standing among friends never lowers mood", () => {
  const sim = village(7);
  withoutBeasts(sim);
  for (const c of sim.citizens) {
    calm(c);
    c.needs.social = 0.3;
  }
  run(sim, 120, () => {
    for (const c of sim.citizens) Object.assign(c.needs, { food: 0.9, energy: 0.9, purpose: 0.8 });
  });
  assert.ok(average(sim.citizens, (c) => c.needs.social) > 0.4);
  assert.ok(average(sim.citizens, (c) => c.mood) > 0.6);
});

test("fishing takes fish from the water and brings them to the storehouse", () => {
  const sim = village(8);
  withoutBeasts(sim);
  const events = listen(sim);
  const c = sim.citizens[0];
  calm(c);
  const before = sim.wildlife.fish;
  assert.ok(sim.startTask(c, { action: "gather", item: "fish" }, "god").ok);
  let nearWater = false;
  assert.ok(run(sim, 240, () => {
    if (c.task?.pose === "fish") nearWater ||= [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([dx, dy]) => sim.world.isWater(Math.floor(c.x) + dx, Math.floor(c.y) + dy));
    return events.some((e) => e.type === "gathered" && e.item === "fish" && e.from === c.id);
  }));
  assert.ok(nearWater, "fished from the shore");
  assert.ok(sim.wildlife.fish < before + 1);
});

test("a building needs its materials delivered and labor before it stands", () => {
  const sim = village(9);
  withoutBeasts(sim);
  const events = listen(sim);
  const c = sim.citizens[0];
  for (const o of sim.citizens) calm(o);
  const wood = sim.stock.get("wood");
  assert.ok(sim.startTask(c, { action: "build", kind: "workshop", name: "La fragua" }, "god").ok);
  assert.ok(run(sim, 120, () => events.some((e) => e.type === "site" && e.name === "La fragua")));
  const site = [...sim.world.buildings.values()].find((b) => b.name === "La fragua");
  assert.equal(site.status, "site");
  let laboredWithoutMaterials = false;
  assert.ok(run(sim, 900, () => {
    if (site.status === "site" && !Object.values(site.delivered).some((n) => n > 0) && site.laborDone > 0) laboredWithoutMaterials = true;
    return site.status === "done";
  }), `finished: ${JSON.stringify(site)}`);
  assert.equal(laboredWithoutMaterials, false);
  assert.deepEqual(site.delivered, BUILDINGS.workshop.cost);
  assert.ok(events.some((e) => e.type === "built" && e.building === site.id));
  assert.ok(sim.stock.get("wood") < wood + 60);
});

test("a failed action explains itself, is remembered and is not retried at once", () => {
  const sim = village(10);
  const c = sim.citizens[0];
  const result = sim.startTask(c, { action: "build", kind: "castle" });
  assert.equal(result.ok, false);
  assert.match(result.reason, /castle/);
  assert.equal(c.lastFailure.reason, result.reason);
  assert.ok(c.memories.some((m) => m.text.includes("castle")));
  assert.equal(sim.startTask(c, { action: "fly" }).ok, false);
  assert.equal(sim.startTask(c, { action: "talk", to: "nobody" }).ok, false);
  assert.ok(sim.contextFor(c).lastFailure.reason);
});

test("villagers sleep indoors at night and work by day", () => {
  const sim = village(11, 12);
  withoutBeasts(sim);
  run(sim, (25.5 - sim.hour) * (DAY_SECONDS / 24));
  const asleep = sim.living().filter((c) => c.sleeping).length;
  assert.ok(asleep >= 11, `${asleep} asleep at 1:30`);
  assert.ok(sim.living().filter((c) => c.inside).length >= 11);
  run(sim, 9 * (DAY_SECONDS / 24));
  assert.equal(sim.living().filter((c) => c.sleeping).length, 0);
});

test("options are concrete, legal and startable", () => {
  const sim = village(12);
  withoutBeasts(sim);
  run(sim, 30);
  const c = sim.citizens[2];
  sim.economy.lastPlanAt = sim.time - DAY_SECONDS;
  const options = sim.optionsFor(c);
  assert.ok(options.length > 20);
  for (const option of options) {
    assert.ok(ACTION_IDS.includes(option.action), option.action);
    assert.ok(option.label && Number.isFinite(option.distance) && option.id);
  }
  for (const action of ["gather", "build", "go", "talk", "wander", "pray"]) assert.ok(options.some((o) => o.action === action), action);
  for (const option of options.filter((o) => ["gather", "go", "relax", "wander", "cook", "farm"].includes(o.action))) {
    const result = sim.startTask(c, option);
    assert.ok(result.ok, `${option.label}: ${result.reason}`);
  }
  const context = sim.contextFor(c);
  for (const key of ["self", "needs", "place", "time", "weather", "nearby", "village", "laws", "proposals", "trades", "memories", "belief"]) assert.ok(context[key] !== undefined, key);
  assert.ok(context.village.shortages.every((s) => s.text));
  JSON.stringify(context);
});

test("a mind can speak through the sim: near at once, far by walking over", () => {
  const sim = village(13, 3, { mind: {} });
  withoutBeasts(sim);
  const events = listen(sim);
  const [a, b, c] = sim.citizens;
  for (const o of sim.citizens) calm(o);
  Object.assign(b, sim.world.nearestWalkable(a.x + 1.2, a.y));
  sim.cancelTask(a);
  sim.cancelTask(b);
  assert.ok(sim.say(a, b.id, "¿Construimos un puente?", "playful").ok);
  assert.equal(events.filter((e) => e.type === "say").at(-1).text, "¿Construimos un puente?");
  assert.equal(b.conversation.turn, b.id);
  assert.ok(sim.say(b, a.id, "Mañana mismo.", "warm").ok);
  assert.equal(events.filter((e) => e.type === "say").at(-1).to, a.id);
  const far = sim.world.landmarks.find((mark) => mark.id === "beach");
  Object.assign(c, sim.world.nearestWalkable(far.x, far.y));
  sim.cancelTask(c);
  assert.ok(sim.say(c, a.id, "Vengo desde la playa a verte.", "warm").ok);
  assert.ok(run(sim, 120, () => events.some((e) => e.type === "say" && e.from === c.id && e.text.includes("playa"))));
  assert.ok(gapOf(c, a) < 4);
});

test("a silent mind never freezes a conversation", () => {
  const sim = village(14, 8, { mind: {} });
  withoutBeasts(sim);
  const [a, b] = sim.citizens;
  for (const o of sim.citizens) calm(o);
  Object.assign(b, sim.world.nearestWalkable(a.x + 1.2, a.y));
  sim.cancelTask(a);
  sim.cancelTask(b);
  sim.say(a, b.id, "¿Me oyes?");
  b.busy = true;
  assert.ok(run(sim, 60, () => !a.conversation && !b.conversation));
});

test("memories are condensed instead of growing forever and treasured ones survive", () => {
  const sim = village(15);
  const c = sim.citizens[0];
  sim.remember(c, "El día que vi arder el cielo.", 0.95);
  for (let n = 0; n < 400; n++) {
    sim.remember(c, `Recuerdo menor número ${n}`, 0.2);
    sim.time += 20;
  }
  assert.ok(c.memories.length <= 60);
  assert.ok(c.memories.some((m) => m.text.includes("arder el cielo")));
  assert.ok(c.memories.some((m) => m.summary));
});

test("tick state and snapshot follow the protocol", () => {
  const sim = village(16);
  run(sim, 40);
  const tick = sim.tickState();
  for (const key of ["time", "day", "hour", "light", "weather", "citizens", "animals", "avatar"]) assert.ok(key in tick, key);
  for (const c of tick.citizens) {
    for (const key of ["id", "x", "y", "facing", "action", "step", "moving", "busy", "mood", "health", "needs", "alive", "carry", "talkingTo", "sleeping", "react"]) assert.ok(key in c, key);
    assert.ok([...ACTION_IDS, "idle", "flee", "dead"].includes(c.action), c.action);
    assert.ok(["walk", "work", "eat", "sleep", "talk", "idle"].includes(c.step), c.step);
  }
  const snapshot = JSON.parse(JSON.stringify(sim.snapshot()));
  for (const key of ["world", "citizens", "animals", "fish", "stock", "society", "climate", "time", "day", "hour", "paused", "speed", "language", "avatar"]) assert.ok(key in snapshot, key);
  assert.equal(snapshot.citizens[0].memories, undefined);
  sim.drainPatch();
  sim.stock.add("wood", 5);
  const patch = sim.drainPatch();
  assert.equal(patch.stock.wood, sim.stock.get("wood"));
  assert.deepEqual(Object.keys(sim.drainPatch()), []);
});

test("save and load keep the village and it goes on living", () => {
  const sim = village(17, 10);
  run(sim, DAY_SECONDS * 1.3);
  sim.avatar.enter({ x: sim.world.center.x, y: sim.world.center.y, form: "giant", name: "Agus" });
  const saved = JSON.parse(JSON.stringify(sim.serialize()));
  const woken = createSim({ saved });
  assert.equal(woken.time, sim.time);
  assert.equal(woken.day, sim.day);
  assert.equal(woken.climate.season, sim.climate.season);
  assert.deepEqual(woken.stock.items(), sim.stock.items());
  assert.equal(woken.world.buildings.size, sim.world.buildings.size);
  assert.equal(woken.wildlife.animals.length, sim.wildlife.animals.length);
  assert.equal(woken.avatar.form, "giant");
  sim.citizens.forEach((c, n) => {
    const twin = woken.citizens[n];
    for (const key of ["id", "name", "trait", "homeId", "tradeId", "goal"]) assert.equal(twin[key], c[key], key);
    assert.deepEqual(twin.needs, c.needs);
    assert.deepEqual(twin.memories.filter((m) => m.day < sim.day), c.memories.filter((m) => m.day < sim.day));
    assert.deepEqual(twin.relations, c.relations);
  });
  run(woken, DAY_SECONDS);
  assert.equal(woken.living().length, 10);
});

test("the same seed tells the same story", () => {
  const stories = [0, 1].map(() => {
    const sim = village(18, 10);
    const events = listen(sim);
    run(sim, 400);
    return JSON.stringify([events, sim.tickState()]);
  });
  assert.equal(stories[0], stories[1]);
});

test("death leaves a grave and revival undoes it", () => {
  const sim = village(19);
  const events = listen(sim);
  const c = sim.citizens[0];
  assert.ok(sim.hurt(c, 2, "wolf"));
  assert.equal(c.alive, false);
  assert.equal(sim.graves.length, 1);
  assert.ok(events.some((e) => e.type === "died" && e.from === c.id && e.cause === "wolf"));
  assert.equal(sim.tickState().citizens[0].action, "dead");
  run(sim, 20);
  assert.equal(c.alive, false);
  assert.ok(sim.revive(c));
  assert.equal(sim.graves.length, 0);
  run(sim, 20);
  assert.ok(c.alive && c.health > 0.5);
});

test("someone dropped in the lake climbs out", () => {
  const sim = village(20);
  withoutBeasts(sim);
  const lake = sim.world.landmarks.find((mark) => mark.id === "lake");
  const shore = sim.world.nearestWater(lake.x, lake.y);
  const c = sim.citizens[0];
  sim.cancelTask(c);
  Object.assign(c, { x: shore.water.x, y: shore.water.y });
  assert.ok(run(sim, 30, () => sim.world.isWalkable(Math.floor(c.x), Math.floor(c.y))));
});

test("nobody piles up, walks in place, stands on water or idles through the day", () => {
  const sim = village(21, 16);
  const trail = new Map();
  let crowded = 0;
  let frozen = 0;
  let wet = 0;
  let idle = 0;
  let samples = 0;
  run(sim, DAY_SECONDS * 2, () => {
    const outside = sim.living().filter((c) => !c.inside);
    for (const c of outside) {
      samples++;
      if (outside.some((o) => o !== c && gapOf(o, c) < 0.3)) crowded++;
      if (sim.world.isWater(c.x, c.y)) wet++;
      if (!c.task && !c.conversation && !c.reaction) idle++;
      const last = trail.get(c.id);
      if (last && c.moving && last.moving && Math.hypot(last.x - c.x, last.y - c.y) < 0.05) frozen++;
      trail.set(c.id, { x: c.x, y: c.y, moving: c.moving });
    }
  }, 0.5);
  assert.ok(crowded / samples < 0.01, `crowded ${crowded}/${samples}`);
  assert.ok(frozen / samples < 0.005, `frozen ${frozen}/${samples}`);
  assert.equal(wet, 0);
  assert.ok(idle / samples < 0.06, `idle ${idle}/${samples}`);
});

test("life at eight times the speed is not spent talking", () => {
  const sim = village(22, 10);
  sim.speed = 8;
  let talking = 0;
  let samples = 0;
  run(sim, DAY_SECONDS * 2, () => {
    if (sim.hour < 7 || sim.hour > 19) return;
    for (const c of sim.living()) {
      samples++;
      if (c.conversation) talking++;
    }
  }, 0.8);
  assert.ok(talking / samples < 0.35, `${talking}/${samples}`);
  assert.ok(average(sim.living(), (c) => c.mood) > 0.6);
});

test("building is only suggested when the village has room for more, but an order still counts", () => {
  const sim = village(23, 8);
  const c = sim.citizens[0];
  const offers = () => sim.optionsFor(c).filter((o) => o.action === "build").map((o) => o.params.kind);
  assert.ok(offers().length > 3);
  assert.ok(!offers().includes("storehouse"));
  sim.economy.lastPlanAt = sim.time;
  assert.equal(offers().length, 0);
  assert.ok(sim.startTask(c, { action: "build", kind: "tavern" }, "mind").ok);
});
