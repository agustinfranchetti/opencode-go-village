import test from "node:test";
import assert from "node:assert/strict";
import { DAY_SECONDS, TERRAIN } from "../src/shared/content.js";
import { applyPower } from "../src/divine/powers.js";
import { createSim } from "../src/sim/Sim.js";
import { heartOf } from "../src/sim/feelings.js";
import { tell } from "../src/sim/chronicle.js";
import { arcEnding, pleaLine, TALE_KINDS, taleTexts } from "../src/sim/lore.js";
import { ignite } from "../src/sim/fate/fire.js";
import { bleed, fade, fallIll } from "../src/sim/fate/fever.js";
import { beginArc } from "../src/sim/fate/arcs.js";
import { makePeace, marry, startBrawl, suited } from "../src/sim/fate/bonds.js";
import { roomFor } from "../src/sim/fate/family.js";
import { rememberPlea, urgentWish } from "../src/sim/fate/prayers.js";
import { startTask } from "../src/sim/tasks.js";
import { museOn } from "../src/sim/musing.js";
import { recollect } from "../src/mind/folkMemory.js";

const rosterOf = (n) => Array.from({ length: n }, (_, i) => ({ id: `v${i + 1}`, modelId: `mock:${i % 4}`, modelName: "Mock", age: 30 }));
const village = (seed, n = 12, extra = {}) => createSim({ seed, roster: rosterOf(n), language: "es", ...extra });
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
  return { events, tales: (kind) => events.filter((e) => e.type === "tale" && (!kind || e.kind === kind)) };
};
const houseOf = (sim) => [...sim.world.buildings.values()].find((b) => b.kind === "house");
const toMorning = (sim) => run(sim, DAY_SECONDS, () => sim.hour > 8.5 && sim.hour < 9, 1);
const withoutBeasts = (sim) => {
  for (const animal of [...sim.wildlife.animals]) if (["wolf", "bear"].includes(animal.kind)) sim.wildlife.remove(animal.id);
};
const wed = (sim, a, b) => {
  for (const [c, other] of [[a, b], [b, a]]) {
    c.partnerId = other.id;
    c.relations[other.id] = { affinity: 0.9, met: 0, note: "", bond: "love", talks: 9, lastTalk: 0 };
  }
  sim.shareHome(a, b);
};

test("every tale is told in both languages and names who it is about", () => {
  const vars = { name: "Mira", a: "Mira", b: "Bruno", c: "Inés", by: "Teo", building: "El almacén", source: "Una chispa.", names: ["Mira", "Inés"], work: "mining", why: "envy", count: 4, days: 1, age: 64, kind: "bridge", prayer: "Que llueva.", story: "Ardió la torre.", ending: { es: "Mira terminó.", en: "Mira finished." } };
  for (const kind of TALE_KINDS) {
    const { es, en } = taleTexts(kind, vars);
    for (const text of [es, en]) assert.ok(text.length > 8 && !/undefined|NaN|\[object|\{/.test(text), `${kind}: ${text}`);
    assert.notEqual(es, en, kind);
  }
  assert.match(taleTexts("fireOut", vars).es, /Mira e Inés/);
  const sim = village(1, 4);
  const { tales } = listen(sim);
  tell(sim, "thaw", { count: 3 });
  assert.equal(tales("thaw")[0].text, tales("thaw")[0].texts.es);
  assert.equal(sim.chronicle.length, 1);
});

test("a fire is fought with buckets, leaves scars and the scars are repaired", () => {
  const sim = village(5);
  const { tales, events } = listen(sim);
  run(sim, 60);
  const house = houseOf(sim);
  assert.ok(ignite(sim, house, "hearth"));
  assert.equal(tales("fire").length, 1);
  let brigade = 0;
  assert.ok(run(sim, 200, () => {
    brigade = Math.max(brigade, sim.living().filter((c) => c.task?.kind === "douse").length);
    return !(house.fire > 0);
  }), "the fire ends");
  assert.ok(brigade >= 2, `${brigade} people fought it`);
  assert.ok(sim.world.buildings.has(house.id), "the house still stands");
  assert.ok(tales("fireOut")[0].from, "someone gets the credit");
  assert.ok(sim.living().some((c) => c.feelings.some((f) => f.key === "hero")));
  if (house.status === "site") {
    assert.ok(house.damaged);
    assert.ok(run(sim, DAY_SECONDS, () => house.status === "done", 1), "it is repaired");
    assert.ok(events.some((e) => e.type === "built" && e.building === house.id && e.repaired));
    assert.equal(house.damaged, undefined);
  }
});

test("a fire nobody fights takes the house and leaves its people without a roof", () => {
  const sim = village(6, 4);
  const { tales } = listen(sim);
  const house = houseOf(sim);
  const residents = sim.living().filter((c) => c.homeId === house.id);
  assert.ok(residents.length);
  const nobodyComes = () => {
    for (const c of sim.living()) c.avoid.set(`douse:${house.id}`, sim.time + 50);
  };
  sim.climate.setWeather("clear", 48);
  nobodyComes();
  ignite(sim, house, "hearth");
  run(sim, 260, () => {
    nobodyComes();
    return !sim.world.buildings.has(house.id);
  });
  assert.ok(!sim.world.buildings.has(house.id));
  assert.equal(tales("fireLost").length, 1);
  for (const c of residents) assert.ok(c.feelings.some((f) => f.key === "homeless"));
});

test("fever weakens, care helps, a god cures it at once and nobody gets it twice in a row", () => {
  const sim = village(7);
  const { tales } = listen(sim);
  const [alone, tended, healed] = sim.citizens;
  for (const c of [alone, tended, healed]) assert.ok(fallIll(sim, c));
  assert.equal(tales("fever").length, 1);
  assert.equal(tales("feverSpread").length, 2);
  assert.ok(applyPower(sim, { power: "heal", citizen: healed.id }, { by: "player" }).ok);
  assert.equal(healed.illness, null);
  assert.ok(!fallIll(sim, healed), "immune for a while");
  for (const c of [alone, tended]) c.illness.until = sim.time + DAY_SECONDS * 30;
  run(sim, DAY_SECONDS * 0.5, () => {
    if (tended.illness) tended.illness.care = 1;
    if (alone.illness) alone.illness.care = 0;
  });
  assert.ok(tended.health > alone.health + 0.05, `${tended.health} vs ${alone.health}`);
  assert.ok(sim.snapshot().citizens.some((c) => c.illness?.severity > 0));
  assert.ok(sim.contextFor(alone).self.illness);
});

test("the ill keep to their bed and somebody comes to look after them", () => {
  const sim = village(8);
  toMorning(sim);
  const c = sim.citizens[0];
  fallIll(sim, c);
  let nursed = false;
  let rested = false;
  run(sim, DAY_SECONDS * 0.6, () => {
    rested ||= c.task?.kind === "bed_rest";
    nursed ||= sim.living().some((o) => o.task?.kind === "heal" && o.task.params.to === c.id);
    return nursed && rested;
  });
  assert.ok(rested);
  assert.ok(nursed);
});

test("a deep wound kills unless someone tends it, and old age only yields to a god", () => {
  const sim = village(23);
  const { tales, events } = listen(sim);
  const [left, saved, old, spared] = sim.citizens;
  for (const c of [left, saved]) {
    c.health = 0.5;
    bleed(sim, c);
    c.illness.force = 1.5;
  }
  for (const c of [old, spared]) {
    Object.assign(c, { age: 70, years: 70 });
    fade(sim, c);
  }
  assert.equal(tales("fading").length, 2);
  assert.ok(old.illness && spared.illness, "they do not get up at once");
  sim.fate.spares = () => false;
  assert.ok(applyPower(sim, { power: "heal", citizen: spared.id }, { by: "player" }).ok);
  run(sim, DAY_SECONDS * 1.6, () => {
    if (left.illness) Object.assign(left.illness, { care: 0, until: sim.time + DAY_SECONDS });
    for (const c of [saved, old]) if (c.illness) c.illness.care = 1;
  });
  assert.equal(events.find((e) => e.type === "died" && e.from === left.id)?.cause, "accident");
  assert.equal(events.find((e) => e.type === "died" && e.from === old.id)?.cause, "age");
  assert.ok(saved.alive);
  assert.ok(spared.alive && spared.graceUntil > sim.time);
});

test("children are never taken by bad luck", () => {
  const sim = village(24);
  const [c] = sim.citizens;
  Object.assign(c, { age: 7, years: 7, health: 0.2 });
  assert.equal(sim.hurt(c, 0.5, "wolf", "wolf"), false);
  assert.ok(c.alive && c.health > 0);
});

test("without firewood the winter eats away at health, and the village says so", () => {
  const cold = village(9);
  const { tales } = listen(cold);
  cold.climate.setSeason("winter");
  const before = cold.citizens.map((c) => c.health);
  run(cold, DAY_SECONDS * 0.6, () => {
    cold.stock.take("wood", 999);
  });
  assert.ok(cold.climate.temperature < 2, `${cold.climate.temperature} degrees`);
  assert.ok(cold.citizens.some((c, i) => c.health < before[i] - 0.02));
  assert.ok(cold.contextFor(cold.citizens[0]).village.shortages.some((entry) => entry.id === "cold"));
  run(cold, DAY_SECONDS * 0.6, () => {
    cold.stock.take("wood", 999);
  });
  assert.ok(tales("noWood").length);
});

test("a wolf can kill someone alone, but the village is not bled dry by bad luck", () => {
  const sim = village(10);
  const [first, second, third] = sim.citizens;
  first.health = 0.2;
  assert.ok(sim.hurt(first, 0.3, "wolf", "wolf"), "the first death is real");
  second.health = 0.2;
  third.health = 0.2;
  const more = [second, third].map((c) => sim.hurt(c, 0.3, "wolf", "wolf"));
  assert.ok(more.includes(false), "nature relents after losses");
  assert.ok(sim.hurt(third, 0.9, "god", "player"), "a god does not");
});

test("death hurts those who loved the dead, brings them to the grave and fades with time", () => {
  const sim = village(11);
  toMorning(sim);
  withoutBeasts(sim);
  const { tales } = listen(sim);
  const [lost, love, friend, stranger] = sim.citizens;
  wed(sim, lost, love);
  friend.relations[lost.id] = { affinity: 0.7, met: 0, note: "", bond: "friend", talks: 5, lastTalk: 0 };
  delete stranger.relations[lost.id];
  sim.kill(lost, "illness");
  assert.ok(love.feelings.some((f) => f.key === "widowed"));
  assert.ok(friend.feelings.some((f) => f.key === "grief"));
  assert.ok(heartOf(sim, love) < heartOf(sim, friend) && heartOf(sim, friend) < heartOf(sim, stranger));
  assert.equal(love.partnerId, null);
  assert.ok(run(sim, 220, () => tales("funeral").length > 0), "there is a funeral");
  assert.ok(tales("funeral")[0].mourners.includes(love.id));
  const fresh = heartOf(sim, love);
  sim.time += DAY_SECONDS * 7;
  assert.ok(heartOf(sim, love) > fresh);
  sim.revive(lost);
  assert.ok(!love.feelings.some((f) => f.key === "widowed"));
});

test("only adults court, marry and have children", () => {
  const sim = village(12);
  const [a, b] = sim.citizens;
  Object.assign(b, { age: 17, years: 17 });
  assert.ok(!suited(a, b));
  assert.ok(!suited(b, a));
  Object.assign(b, { age: 30, years: 30 });
  assert.ok(suited(a, b));
  assert.ok(!suited({ ...a, parents: [b.id] }, b));
});

test("a couple has a child who is carried, walks, plays and grows up", () => {
  const sim = village(13);
  const { tales } = listen(sim);
  withoutBeasts(sim);
  const [a, b] = sim.citizens;
  a.look.gender = "f";
  b.look.gender = "m";
  wed(sim, a, b);
  marry(sim, a, b);
  assert.equal(tales("wedding").length, 1);
  sim.fate.state.cradles.push({ a: a.id, b: b.id, natural: true, due: sim.time + 1 });
  run(sim, 3);
  const [birth] = tales("birth");
  const child = sim.citizen(birth.from);
  assert.deepEqual(birth.parents, [a.id, b.id]);
  assert.ok(child.cradle && child.age === 1 && child.inside);
  assert.equal(sim.mindFor(child), null);
  assert.equal(sim.startTask(child, { action: "gather", item: "wood" }, "mind").ok, false);
  assert.ok(run(sim, DAY_SECONDS * 2, () => !child.cradle, 1), "it learns to walk");
  assert.equal(tales("steps").length, 1);
  assert.equal(sim.startTask(child, { action: "gather", item: "wood" }, "mind").ok, false, "no heavy work");
  assert.ok(!sim.optionsFor(child).some((o) => ["build", "defend", "vote"].includes(o.action)));
  let played = false;
  assert.ok(run(sim, DAY_SECONDS * 6, () => {
    played ||= child.task?.kind === "play";
    assert.ok(child.age >= 18 || !child.partnerId);
    return child.age >= 18;
  }, 1), "it grows up");
  assert.ok(played);
  assert.equal(tales("grown").length, 1);
  assert.deepEqual(sim.citizenDetail(child.id).family.parents.map((p) => p.id), [a.id, b.id]);
});

test("grudges end in blows, and peace can be made", () => {
  const sim = village(14);
  withoutBeasts(sim);
  const { tales } = listen(sim);
  const [a, b] = sim.citizens;
  toMorning(sim);
  Object.assign(b, { x: a.x + 1, y: a.y, inside: null, sleeping: false });
  for (const c of [a, b]) sim.cancelTask(c);
  assert.ok(startBrawl(sim, a, b, "envy"));
  assert.ok(run(sim, 30, () => tales("quarrel").length > 0));
  assert.ok(a.alive && b.alive);
  assert.ok(a.relations[b.id].affinity < 0 && b.relations[a.id].affinity < 0);
  makePeace(sim, a, b);
  assert.ok(a.relations[b.id].affinity > 0);
});

test("a dream is pursued, told to the mind and ends in the chronicle", () => {
  const sim = village(15);
  const { tales, events } = listen(sim);
  const c = sim.citizens[0];
  toMorning(sim);
  sim.stock.add("wood", 60);
  sim.stock.add("stone", 60);
  beginArc(sim, c, "house", { weight: 1 });
  assert.equal(events.filter((e) => e.type === "goal").at(-1).text, c.goal);
  const { arc } = sim.contextFor(c).self;
  assert.ok(arc.goal && arc.next && arc.progress >= 0);
  assert.ok(run(sim, DAY_SECONDS * 3, () => c.arc?.kind !== "house", 1));
  assert.ok(tales("arcDone").some((e) => e.from === c.id && e.arc === "house"));
  assert.equal(sim.world.buildings.get(c.homeId).ownerId, c.id);
  for (const kind of ["house", "court", "master", "avenge", "reconcile", "feud", "child", "legacy", "memorial"]) {
    for (const part of ["done", "lost"]) for (const text of Object.values(arcEnding({ kind, name: "Mira", withName: "Teo Rey", work: "mining", beast: "wolf", building: "tavern" }, part))) assert.ok(!/undefined/.test(text), text);
  }
});

test("prayers are about real needs, and a god can answer them", () => {
  const sim = village(16);
  const { tales } = listen(sim);
  const [c, dear] = sim.citizens;
  c.relations[dear.id] = { affinity: 0.8, met: 0, note: "", bond: "friend", talks: 3, lastTalk: 0 };
  fallIll(sim, dear);
  dear.illness.severity = 0.8;
  dear.health = 0.4;
  const wish = urgentWish(sim, c);
  assert.equal(wish.key, "heal");
  assert.equal(wish.about, dear.id);
  rememberPlea(sim, c, { ...wish, text: "Que se cure." });
  const faith = c.belief.faith;
  applyPower(sim, { power: "heal", citizen: dear.id }, { by: "player" });
  run(sim, 6);
  assert.equal(tales("answered").length, 1);
  assert.ok(c.belief.faith > faith);
  assert.equal(c.plea, null);
});

test("when the land is cut in two the village finds a way across", () => {
  const sim = village(17);
  const { tales } = listen(sim);
  const { world } = sim;
  const x = Math.floor(world.center.x) + 12;
  for (let y = 0; y < world.size; y++) for (const dx of [0, 1, 2]) {
    if (world.buildingGrid[world.idx(x + dx, y)]) world.removeBuilding(world.buildingGrid[world.idx(x + dx, y)]);
    world.setTerrain(x + dx, y, TERRAIN.DEEP);
  }
  const lost = sim.citizens[0];
  const far = [];
  for (let y = 20; y < world.size - 5; y++) if (world.isWalkable(x + 6, y)) far.push({ x: x + 6.5, y: y + 0.5 });
  const spot = far.find((s) => !world.reachable(s, world.center));
  assert.ok(spot, "there is land on the other side");
  Object.assign(lost, { x: spot.x, y: spot.y, inside: null });
  sim.cancelTask(lost);
  assert.ok(run(sim, 60, () => world.reachable(lost, world.center)), "it is reconnected");
  assert.equal(tales("causeway").length, 1);
});

test("the crater waits for the meteor to land", () => {
  const sim = village(18);
  sim.drainPatch();
  const at = sim.world.landmarks.find((m) => m.id === "forest") ?? sim.world.landmarks[0];
  assert.ok(applyPower(sim, { power: "meteor", x: at.x, y: at.y }, { by: "player" }).ok);
  const patches = Array.from({ length: 8 }, () => sim.drainPatch());
  const land = patches.findIndex((patch) => patch.tiles?.length || patch.addedNodes || patch.removedNodes || patch.nodes);
  assert.ok(land >= 5 && land <= 7, `the ground changed on drain ${land}`);
});

test("a save from before all this still loads and lives on", () => {
  const sim = village(19, 8);
  run(sim, DAY_SECONDS * 0.3, null, 1);
  const saved = JSON.parse(JSON.stringify(sim.serialize()));
  delete saved.fate;
  delete saved.chronicle;
  for (const c of saved.citizens) for (const key of ["feelings", "illness", "arc", "cradle", "parents", "married", "plea", "vengeance", "bereftOf", "immuneUntil", "years"]) delete c[key];
  const back = createSim({ saved });
  run(back, DAY_SECONDS * 1.2, null, 1);
  assert.ok(back.living().length >= 7);
  for (const c of back.citizens) assert.ok(Array.isArray(c.feelings));
});

test("fire, fever, families and dreams survive a save and stay deterministic", () => {
  const sim = village(20);
  run(sim, DAY_SECONDS * 0.6, null, 1);
  const [a, b, c] = sim.citizens;
  wed(sim, a, b);
  sim.fate.state.cradles.push({ a: a.id, b: b.id, natural: true, due: sim.time + 200 });
  fallIll(sim, c);
  ignite(sim, houseOf(sim), "hearth");
  const saved = sim.serialize();
  const [left, right] = [createSim({ saved }), createSim({ saved: JSON.parse(JSON.stringify(saved)) })];
  assert.ok(left.citizen(c.id).illness);
  assert.ok(left.fate.firesNow().length);
  for (const one of [left, right]) run(one, DAY_SECONDS, null, 1);
  assert.deepEqual(left.tickState(), right.tickState());
  assert.deepEqual(left.serialize(), right.serialize());
  assert.ok(left.living().length <= roomFor(left));
});

test("by day people are doing something, and they eat and gather together", () => {
  const sim = village(21, 16);
  let samples = 0;
  let idle = 0;
  let gathered = 0;
  run(sim, DAY_SECONDS * 2, () => {
    if (sim.hour > 19.5 && sim.hour < 21) {
      const hearth = [...sim.world.buildings.values()].find((b) => b.kind === "campfire");
      gathered = Math.max(gathered, sim.living().filter((c) => !c.inside && Math.hypot(c.x - hearth.x, c.y - hearth.y) < 7).length);
    }
    if (sim.hour < 7.5 || sim.hour > 18.5) return;
    for (const c of sim.living()) {
      samples++;
      if (!c.inside && !c.conversation && [undefined, "wander", "go", "relax"].includes(c.task?.kind)) idle++;
    }
  }, 1);
  assert.ok(idle / samples < 0.18, `${idle}/${samples} idle`);
  assert.ok(gathered >= 7, `${gathered} by the fire`);
});

test("two people busy with a chore show an action the clients know", () => {
  const sim = village(22, 6);
  toMorning(sim);
  const c = sim.citizens[0];
  const fire = [...sim.world.buildings.values()].find((b) => b.kind === "campfire");
  assert.ok(startTask(sim, c, { action: "chore", place: fire.id }, "instinct").ok);
  assert.equal(c.task.action, "help_build");
  assert.equal(sim.startTask(c, { action: "chore", place: fire.id }, "mind").ok, false, "minds use the public actions");
});

test("a couple says its vows once, however long the wedding takes", () => {
  const sim = village(31, 10);
  withoutBeasts(sim);
  const heard = listen(sim);
  const [a, b] = sim.living().filter((c) => suited(c, sim.living().find((o) => o !== c)));
  wed(sim, a, b);
  for (const c of [a, b]) c.lovedSince = -DAY_SECONDS * 5;
  run(sim, DAY_SECONDS * 3, () => {
    for (const c of [a, b]) Object.assign(c.needs, { food: 0.9, energy: 0.8, social: 0.8 });
    return heard.tales("wedding").length > 0;
  });
  const attempts = heard.events.filter((e) => e.type === "task" && e.from === a.id && /Casarse/.test(e.label));
  assert.equal(heard.tales("wedding").length, 1);
  assert.ok(attempts.length <= 3, `${attempts.length} attempts`);
});

test("a rock from the sky is known by everyone, and those nearby run", () => {
  const sim = village(32);
  toMorning(sim);
  const heard = listen(sim);
  const house = houseOf(sim);
  const { name } = house;
  assert.ok(applyPower(sim, { power: "meteor", x: house.x + 1, y: house.y + 1 }).ok);
  sim.step(0.5);
  const [tale] = heard.tales("meteor");
  assert.match(tale.texts.es, /roca de fuego/);
  assert.ok(tale.texts.es.toLowerCase().includes(name.toLowerCase().replace(/^la |^el /, "")));
  assert.ok(sim.living().every((c) => c.cradle || c.memories.some((m) => /roca de fuego/.test(m.text))));
  assert.ok(sim.living().some((c) => c.task?.kind === "panic"));
  assert.ok(sim.contextFor(sim.living()[0]).village.recent.some((entry) => entry.kind === "meteor"));
});

test("idle thoughts come from each life and are not repeated", () => {
  const sim = village(33, 14);
  const thoughts = [];
  sim.on((e) => e.type === "thought" && thoughts.push(e.text));
  run(sim, DAY_SECONDS * 2, null, 1);
  assert.ok(thoughts.length > 30, `${thoughts.length} thoughts`);
  assert.ok(new Set(thoughts).size / thoughts.length > 0.7, `${new Set(thoughts).size} of ${thoughts.length}`);
  assert.ok(thoughts.every((text) => !/[{}]|undefined/.test(text)));
});

test("someone spoken to waits while you type, and goes back to work if you leave", () => {
  const sim = village(34, 8);
  toMorning(sim);
  const c = sim.living().find((o) => !o.inside && !o.conversation && !["flee", "panic"].includes(o.task?.kind));
  sim.avatar.enter({ x: c.x + 1, y: c.y });
  assert.ok(sim.attend(c.id).ok);
  assert.equal(c.conversation.with, "player");
  run(sim, 6);
  assert.ok(sim.attend(c.id).ok);
  run(sim, 6);
  assert.equal(c.conversation?.with, "player");
  run(sim, 15);
  assert.equal(c.conversation?.with === "player", false);
});

test("trust grows ever more slowly, and an insult or a blow takes some away", () => {
  const sim = village(35, 6);
  const [c] = sim.living();
  Object.assign(c.belief, { faith: 0, fear: 0, divine: true, seen: 4 });
  const nudge = () => applyPower(sim, { power: "give", citizen: c.id, item: "meal", amount: 1 });
  nudge();
  const early = c.belief.faith;
  c.belief.faith = 0.9;
  nudge();
  assert.ok(early > (c.belief.faith - 0.9) * 2);
  const before = c.belief.faith;
  applyPower(sim, { power: "lightning", x: c.x + 2, y: c.y });
  assert.ok(c.belief.faith < before);
});

test("names of places read like Spanish inside a sentence", () => {
  assert.equal(taleTexts("fire", { building: "La casa de Alba", dry: false }).es.includes("La casa"), false);
  assert.match(taleTexts("fire", { building: "Taller de Amparo" }).es, /el taller de Amparo/);
  assert.doesNotMatch(taleTexts("fireLost", { building: "Taller de Amparo" }).es, /(?<!\p{L})(de|a) el(?!\p{L})/u);
});

test("a fire set by a god is not blamed on lightning", () => {
  const sim = village(41, 6);
  const heard = listen(sim);
  const house = houseOf(sim);
  assert.ok(applyPower(sim, { power: "destroy", target: house.id, fire: true }).ok);
  const [tale] = heard.tales("fire");
  assert.doesNotMatch(tale.texts.es, /rayo/);
  assert.match(tale.texts.es, /mano de un dios/);
  assert.match(tale.texts.en, /hand of a god/);
});

test("nobody hums about the weather right after a disaster", () => {
  const sim = village(33, 14);
  toMorning(sim);
  const calm = /nada mal este lugar|todo parece posible|tarareando|Si mañana es igual|a nado/;
  sim.fate.state.wrathUntil = sim.time + DAY_SECONDS;
  const thoughts = Array.from({ length: 60 }, (_, i) => museOn(sim, sim.living()[i % sim.living().length])).filter(Boolean);
  assert.ok(thoughts.length > 5);
  assert.ok(thoughts.every((text) => !calm.test(text)));
});

test("two people do not pray with the same words one after the other", () => {
  const sim = village(33, 6);
  const used = [];
  const said = Array.from({ length: 3 }, () => pleaLine(sim.rng, "es", "thanks", {}, used));
  assert.equal(new Set(said).size, said.length);
});

test("asked about a meteor or a neighbour, people answer from memory", () => {
  const scene = {
    language: "es", memories: [{ day: 1, text: "Vi arder la taberna, el fuego llegaba al cielo." }], me: { id: "a", sights: [] },
    people: [{ id: "b", name: "Alma Paz", affinity: 0, alive: true }],
    village: { day: 3, recent: [{ kind: "meteor", day: 2, text: "Una roca de fuego cayó del cielo." }, { kind: "arcDone", day: 2, text: "Alma terminó su mural." }] },
  };
  assert.match(recollect(scene, "¿Te acordás del meteorito?").vars.memory, /roca de fuego/);
  assert.match(recollect(scene, "¿Te acordás del incendio?").vars.memory, /arder la taberna/);
  assert.match(recollect(scene, "Do you remember Alma?").vars.memory, /mural/);
  assert.equal(recollect(scene, "¿Te acordás de lo que te dije?"), null);
});
