import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { ANIMAL_KINDS, BUILDINGS, DAY_SECONDS, SEASONS, SEASON_DAYS, TERRAIN } from "../src/shared/content.js";
import { createClimate } from "../src/sim/society/Climate.js";
import { createSociety } from "../src/sim/society/Society.js";
import { createWildlife } from "../src/sim/society/Wildlife.js";

const SIZE = 72;
const STEP = 0.1;

function stubWorld(seed = 1) {
  const terrain = new Uint8Array(SIZE * SIZE).fill(TERRAIN.GRASS);
  const solid = new Set();
  const buildings = new Map();
  const nodes = new Map();
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const index = y * SIZE + x;
      if (Math.hypot(x - 52, y - 20) < 9) terrain[index] = TERRAIN.DEEP;
      if (Math.abs(x - 20 - 4 * Math.sin(y / 6)) < 1.2 && !(y > 30 && y < 34)) terrain[index] = TERRAIN.SHALLOW;
      if (x > 48 && y > 45) terrain[index] = TERRAIN.FOREST;
    }
  }
  for (let i = 0; i < 120; i++) {
    const node = { id: `n${i}`, kind: "tree", x: 49 + ((i * 7) % 22), y: 46 + ((i * 13) % 25), amount: 4, max: 5 };
    nodes.set(node.id, node);
    solid.add(node.y * SIZE + node.x);
  }
  const world = {
    seed, size: SIZE, terrain, buildings, nodes, center: { x: 36, y: 36 },
    isWalkable: (x, y) => x >= 0 && y >= 0 && x < SIZE && y < SIZE && terrain[y * SIZE + x] > TERRAIN.SHALLOW && !solid.has(y * SIZE + x),
    place(kind, x, y) {
      const { w, h, walkable } = BUILDINGS[kind];
      const building = { id: `b${buildings.size + 1}`, kind, x, y, w, h, status: "done" };
      buildings.set(building.id, building);
      if (!walkable) for (let ty = y; ty < y + h; ty++) for (let tx = x; tx < x + w; tx++) solid.add(ty * SIZE + tx);
      return building;
    },
  };
  world.place("campfire", 36, 36);
  world.place("house", 32, 33);
  world.place("house", 40, 33);
  world.place("farm", 33, 40);
  return world;
}

function stubSim({ world = stubWorld(), people = 6, hour = 7 } = {}) {
  const sim = {
    world, language: "es", time: (hour / 24) * DAY_SECONDS, events: [], food: 20, wood: 20,
    get day() {
      return Math.floor(this.time / DAY_SECONDS) + 1;
    },
    get hour() {
      return ((this.time % DAY_SECONDS) / DAY_SECONDS) * 24;
    },
    emit(type, fields) {
      this.events.push({ type, t: this.time, ...fields });
    },
    citizens: Array.from({ length: people }, (_, i) => ({
      id: `v${i + 1}`, name: `Persona ${i + 1}`, alive: true, x: 34.5 + i, y: 38.5, health: 1, mood: 0.6,
      needs: { food: 0.8, energy: 0.8, social: 0.8, purpose: 0.8 }, relations: {}, skills: {}, tradeId: null, homeId: null, task: null,
    })),
  };
  sim.stock = { food: () => sim.food, get: () => sim.wood };
  sim.climate = createClimate(sim);
  sim.society = createSociety(sim);
  sim.wildlife = createWildlife(sim);
  return sim;
}

function run(sim, seconds, each) {
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i++) {
    sim.time += STEP;
    sim.climate.update(STEP);
    sim.society.update(STEP);
    sim.wildlife.update(STEP);
    each?.(i);
  }
}

const typesOf = (sim) => sim.events.map((event) => event.type);

test("a majority makes a law, and the law changes the queries the sim uses", () => {
  const sim = stubSim();
  const [a, b, c, d] = sim.citizens;
  const { ok, proposal } = sim.society.propose(a, "Nadie caza", "ban_hunting");
  assert.ok(ok);
  assert.equal(sim.society.huntingBanned(), false);
  sim.society.vote(b, proposal.id, "for");
  sim.society.vote(c, proposal.id, "for");
  assert.equal(sim.society.laws.length, 0);
  sim.society.vote(d, proposal.id, "for");
  assert.equal(sim.society.proposals.length, 0);
  assert.ok(sim.society.hasLaw("ban_hunting") && sim.society.huntingBanned());
  assert.match(sim.society.forbids(a, { action: "gather", item: "meat" }), /prohíbe cazar/);
  assert.equal(sim.society.forbids(a, { action: "gather", item: "wood" }), null);
  assert.deepEqual(typesOf(sim).filter((type) => type === "law"), ["law"]);
});

test("a tie or a majority against rejects as soon as it is certain", () => {
  const sim = stubSim({ people: 4 });
  const [a, b, c] = sim.citizens;
  const { proposal } = sim.society.propose(a, "Pintar todas las casas de azul");
  sim.society.vote(b, proposal.id, "against");
  assert.equal(sim.society.proposals.length, 1);
  sim.society.vote(c, proposal.id, "against");
  assert.equal(sim.society.proposals.length, 0);
  assert.equal(sim.society.vote(sim.citizens[3], proposal.id, "for").ok, false);
  assert.equal(sim.society.laws.length, 0);
  assert.equal(sim.society.history.at(-1).type, "rejected");
});

test("after one day a proposal resolves with the votes it has, and lapses without quorum", () => {
  const sim = stubSim({ people: 9 });
  const voted = sim.society.propose(sim.citizens[0], "Saludar siempre al amanecer").proposal;
  const ignored = sim.society.propose(sim.citizens[1], "Contar las estrellas cada noche").proposal;
  sim.society.vote(sim.citizens[2], voted.id, "for");
  sim.society.vote(sim.citizens[3], voted.id, "for");
  run(sim, DAY_SECONDS + 1);
  assert.deepEqual(sim.society.laws.map((law) => law.text), [voted.text]);
  const lapse = sim.society.history.find((entry) => entry.text === ignored.text);
  assert.equal(lapse.why, "ignored");
});

test("deaths and departures never block a vote", () => {
  const sim = stubSim({ people: 6 });
  const { proposal } = sim.society.propose(sim.citizens[0], null, "shared_labor");
  sim.society.vote(sim.citizens[1], proposal.id, "for");
  for (const citizen of sim.citizens.slice(3)) citizen.alive = false;
  sim.society.update(STEP);
  assert.ok(sim.society.hasLaw("shared_labor"));
  assert.ok(sim.society.laborMultiplier(3) > sim.society.laborMultiplier(1));
});

test("duplicate and near duplicate proposals are refused with a reason", () => {
  const sim = stubSim({ people: 7 });
  const { society, citizens } = sim;
  assert.ok(society.propose(citizens[0], "Todos debemos compartir la leña del bosque").ok);
  const near = society.propose(citizens[1], "¡Debemos compartir toda la LEÑA del bosque!");
  assert.equal(near.ok, false);
  assert.match(near.reason, /votando algo igual/);
  assert.ok(society.propose(citizens[2], "Racionar", "ration_food").ok);
  assert.equal(society.propose(citizens[3], "Comer menos cada uno", "ration_food").ok, false);
  assert.equal(society.propose(citizens[0], "Bailar en la playa").ok, false);
  assert.ok(society.propose(citizens[4], "Nadie debe compartir la leña del bosque").ok);
  society.enact("Racionar", "ration_food");
  assert.match(society.propose(citizens[5], "Racionemos", "ration_food").reason, /ya es ley/);
});

test("the village can repeal its own laws, and gods always can", () => {
  const sim = stubSim({ people: 3 });
  const { society, citizens } = sim;
  society.enact("", "protect_forest");
  assert.match(society.propose(citizens[0], "", "repeal:protect_forest").reason, /dios/);
  society.enact("", "ration_food", "rival");
  assert.ok(society.rationMultiplier() < 1);
  const { ok, proposal } = society.propose(citizens[0], "", "repeal:ration_food");
  assert.ok(ok);
  society.vote(citizens[1], proposal.id, "for");
  assert.equal(society.rationMultiplier(), 1);
  assert.ok(typesOf(sim).includes("repealed"));
  const law = society.enact("Silencio de noche", null, "rival").law;
  assert.ok(society.repeal(law.id).ok);
  assert.equal(society.repeal(law.id).ok, false);
  assert.equal(society.propose(citizens[2], "", "repeal:curfew").ok, false);
});

test("a decree replaces an equal law instead of stacking it", () => {
  const sim = stubSim();
  sim.society.enact("Fiesta", "festival");
  sim.society.enact("Gran fiesta", "festival");
  assert.deepEqual(sim.society.laws.map((law) => law.text), ["Gran fiesta"]);
});

test("opinions follow affinity and self interest", () => {
  const sim = stubSim();
  const { society, citizens } = sim;
  const [proposer, hunter, friend, enemy] = citizens;
  society.foundTrade(hunter, "Cazadores del alba", "hunting");
  friend.relations.v1 = { affinity: 0.9, met: true };
  enemy.relations.v1 = { affinity: -0.9, met: true };
  const ban = society.propose(proposer, "", "ban_hunting").proposal;
  assert.equal(society.opinionOf(hunter, ban).stance, "against");
  assert.equal(society.opinionOf(hunter, ban).reason, "my_trade_suffers");
  assert.ok(society.opinionOf(friend, ban).score > society.opinionOf(enemy, ban).score);
  assert.equal(society.opinionOf(proposer, ban).stance, "for");
  sim.food = 1;
  const hungry = society.opinionOf(citizens[4], { by: null, effect: "ration_food" }).score;
  sim.food = 200;
  assert.ok(hungry > society.opinionOf(citizens[4], { by: null, effect: "ration_food" }).score);
});

test("without models the village still legislates about its real problems", () => {
  const sim = stubSim({ people: 7 });
  sim.food = 2;
  const idea = sim.citizens.map((citizen) => [citizen, sim.society.suggestProposal(citizen)]).find(([, suggestion]) => suggestion);
  assert.equal(idea[1].effect, "ration_food");
  assert.ok(sim.society.propose(idea[0], idea[1].text, idea[1].effect).ok);
  for (const citizen of sim.citizens) {
    const ballot = sim.society.suggestVote(citizen);
    if (ballot) sim.society.vote(citizen, ballot.proposal, ballot.stance);
  }
  assert.ok(sim.society.hasLaw("ration_food"));
});

test("curfew, festival and forest protection are active exactly when they should be", () => {
  const sim = stubSim({ hour: 12 });
  const { society, citizens } = sim;
  society.enact("", "curfew");
  society.enact("", "festival");
  society.enact("", "protect_forest");
  assert.equal(society.curfewActive(), false);
  assert.equal(society.festivalActive(), false);
  sim.climate.setHour(18);
  assert.equal(society.festivalActive(), true);
  assert.equal(society.socialMultiplier(), 2);
  sim.climate.setHour(23.5);
  assert.equal(society.curfewActive(), true);
  assert.equal(society.festivalActive(), false);
  assert.equal(society.forbids(citizens[0], { action: "flee" }), null);
  assert.equal(society.forbids(citizens[0], { action: "go", place: "player" }), null);
  assert.match(society.forbids(citizens[0], { action: "gather", item: "wood" }), /toque de queda/);
  assert.equal(society.forbids(citizens[0], { action: "sleep" }), null);
  citizens[0].needs.food = 0.1;
  assert.equal(society.forbids(citizens[0], { action: "gather", item: "berries" }), null);
  sim.time += DAY_SECONDS;
  sim.climate.setHour(18);
  assert.equal(society.festivalActive(), false);
  assert.equal(society.mayCutTree({ kind: "tree", amount: 5, max: 5 }), true);
  assert.equal(society.mayCutTree({ kind: "tree", amount: 2, max: 5 }), false);
});

test("welcoming strangers brings people only when there is room and food", () => {
  const sim = stubSim({ people: 2, hour: 9 });
  run(sim, DAY_SECONDS);
  assert.equal(sim.society.newcomerDue(), false);
  sim.society.enact("", "welcome_strangers");
  run(sim, DAY_SECONDS);
  assert.equal(sim.society.newcomerDue(), true);
  assert.equal(sim.society.newcomerDue(), false);
  run(sim, DAY_SECONDS * 2);
  sim.food = 0;
  assert.equal(sim.society.newcomerDue(), false);
});

test("trades have a work kind, a bonus, and vanish when nobody practises them", () => {
  const sim = stubSim();
  const { society, citizens } = sim;
  const { trade } = society.foundTrade(citizens[0], "Pescadores del lago", "fishing");
  assert.equal(society.foundTrade(citizens[1], "pescadores del Lago", "fishing").ok, false);
  assert.equal(society.foundTrade(citizens[1], "Magos", "magic").ok, false);
  assert.ok(society.takeTrade(citizens[1], trade.id).ok);
  assert.ok(society.workMultiplier(citizens[0], "fishing") > society.workMultiplier(citizens[2], "fishing"));
  society.practice(citizens[0], "fishing", 100);
  society.practice(citizens[2], "fishing", 100);
  assert.ok(citizens[0].skills.fishing > citizens[2].skills.fishing);
  assert.ok(citizens[0].skills.fishing < 1);
  society.takeTrade(citizens[0], society.foundTrade(citizens[2], "Canteros", "mining").trade.id);
  citizens[1].alive = false;
  run(sim, DAY_SECONDS + 2);
  assert.deepEqual(society.trades.map((entry) => entry.name), ["Canteros"]);
});

test("society survives a save and never reuses ids", () => {
  const sim = stubSim();
  sim.society.propose(sim.citizens[0], "Cantar cada mañana");
  sim.society.enact("", "curfew");
  const saved = JSON.parse(JSON.stringify(sim.society.serialize()));
  const copy = stubSim();
  const { proposals } = copy.society;
  copy.society.hydrate(saved);
  assert.equal(proposals.length, 1);
  assert.ok(copy.society.hasLaw("curfew"));
  const fresh = copy.society.propose(copy.citizens[1], "Plantar flores en la plaza").proposal;
  assert.notEqual(fresh.id, proposals[0].id);
  assert.deepEqual(sim.society.snapshot().proposals[0].tally, { for: 1, against: 0, pending: 5, eligible: 6, needed: 4 });
});

test("light has a soft dawn and dusk, full days and dark nights in every season", () => {
  const sim = stubSim();
  for (const season of SEASONS) {
    sim.climate.setSeason(season);
    sim.climate.setWeather("clear", 48);
    let last = null;
    let biggest = 0;
    for (let hour = 0; hour < 24; hour += 0.1) {
      sim.time = (hour / 24) * DAY_SECONDS;
      const light = sim.climate.light();
      assert.ok(light >= 0 && light <= 1);
      if (last !== null) biggest = Math.max(biggest, Math.abs(light - last));
      last = light;
    }
    assert.ok(biggest < 0.12);
    sim.time = 0.5 * DAY_SECONDS;
    assert.ok(sim.climate.light() > 0.95);
    sim.time = DAY_SECONDS;
    assert.ok(sim.climate.light() < 0.1);
  }
});

test("a weather sent by a god lasts exactly the hours asked", () => {
  const sim = stubSim();
  const hour = DAY_SECONDS / 24;
  assert.ok(sim.climate.setWeather("storm", 10).ok);
  run(sim, 9.9 * hour, () => assert.equal(sim.climate.weather, "storm"));
  assert.equal(sim.climate.snapshot().commanded, true);
  run(sim, 0.3 * hour);
  assert.notEqual(sim.climate.weather, "storm");
  assert.equal(sim.climate.setWeather("lava", 3).ok, false);
});

test("seasons turn in order, seasons set by a god last in full, snow belongs to winter", () => {
  const sim = stubSim();
  const seen = { spring: new Set(), summer: new Set(), autumn: new Set(), winter: new Set() };
  const warmth = { spring: [], summer: [], autumn: [], winter: [] };
  for (let i = 0; i < DAY_SECONDS * SEASON_DAYS * 8; i++) {
    sim.time++;
    sim.climate.update(1);
    seen[sim.climate.season].add(sim.climate.weather);
    warmth[sim.climate.season].push(sim.climate.temperature);
  }
  assert.deepEqual(sim.events.filter((event) => event.type === "season").slice(0, 4).map((event) => event.season), ["summer", "autumn", "winter", "spring"]);
  const mean = (list) => list.reduce((sum, value) => sum + value, 0) / list.length;
  assert.ok(mean(warmth.summer) > mean(warmth.spring) && mean(warmth.spring) > mean(warmth.winter));
  assert.ok(seen.winter.has("snow") && !seen.summer.has("snow"));
  assert.ok(seen.summer.has("rain") || seen.summer.has("storm"));
  sim.climate.setSeason("winter");
  const start = sim.day;
  while (sim.climate.season === "winter") {
    sim.time++;
    sim.climate.update(1);
  }
  assert.equal(sim.day - start, SEASON_DAYS);
});

test("setting the hour moves forward and never rewinds history", () => {
  const sim = stubSim({ hour: 15 });
  const before = sim.time;
  sim.climate.setHour(6);
  assert.ok(sim.time > before);
  assert.ok(Math.abs(sim.hour - 6) < 1e-6);
  assert.equal(sim.day, 2);
  sim.climate.setHour(24);
  assert.equal(sim.hour, 0);
  assert.equal(sim.climate.setHour("ayer").ok, false);
});

test("rain helps crops, winter and drought hold them back but never stop them", () => {
  const sim = stubSim();
  sim.climate.setWeather("rain", 2);
  const wet = sim.climate.growth();
  sim.climate.setWeather("clear", 2);
  assert.ok(wet > sim.climate.growth());
  sim.climate.setSeason("winter");
  sim.climate.setWeather("snow", 2);
  assert.ok(sim.climate.growth() > 0 && sim.climate.growth() < wet / 3);
});

test("animals never stand in water or buildings, move smoothly and stay cheap", () => {
  const sim = stubSim();
  const { world } = sim;
  const last = new Map();
  const started = performance.now();
  run(sim, DAY_SECONDS * 3, () => {
    for (const animal of sim.wildlife.animals) {
      const tx = Math.floor(animal.x);
      const ty = Math.floor(animal.y);
      assert.ok(world.isWalkable(tx, ty), `${animal.kind} at ${tx},${ty}`);
      for (const { x, y, w, h } of world.buildings.values()) assert.ok(!(tx >= x && tx < x + w && ty >= y && ty < y + h));
      const before = last.get(animal.id);
      if (before) {
        assert.ok(Math.hypot(animal.x - before.x, animal.y - before.y) <= ANIMAL_KINDS[animal.kind].speed * STEP * 2.5);
        assert.ok(Math.abs(Math.atan2(Math.sin(animal.facing - before.facing), Math.cos(animal.facing - before.facing))) < 0.75);
      }
      last.set(animal.id, { x: animal.x, y: animal.y, facing: animal.facing });
    }
  });
  assert.ok(performance.now() - started < 15000);
});

test("herds stay together, sleep at night and actually travel to graze", () => {
  const sim = stubSim();
  sim.wildlife.setExtinct("wolf");
  const sheep = () => sim.wildlife.animals.filter((animal) => animal.kind === "sheep");
  const places = new Set();
  let asleep = 0;
  let samples = 0;
  run(sim, DAY_SECONDS * 2, (i) => {
    if (i % 50) return;
    for (const animal of sheep()) {
      places.add(`${Math.floor(animal.x / 5)},${Math.floor(animal.y / 5)}`);
      if (sim.hour > 23 || sim.hour < 4) {
        samples++;
        if (animal.state === "sleep") asleep++;
      }
    }
  });
  assert.ok(places.size >= 6, `visited ${places.size}`);
  assert.ok(asleep / samples > 0.9);
});

test("prey runs away from a hunter but can still be caught", () => {
  const sim = stubSim({ people: 1 });
  sim.wildlife.setExtinct("wolf");
  const hunter = sim.citizens[0];
  hunter.task = { action: "gather", params: { item: "meat" }, step: "walk" };
  let fled = false;
  let caught = null;
  run(sim, 150, () => {
    if (caught) return;
    const prey = sim.wildlife.nearest("sheep", hunter.x, hunter.y);
    const distance = Math.hypot(prey.x - hunter.x, prey.y - hunter.y);
    if (prey.state === "flee") fled = true;
    if (distance < 1.2) caught = sim.wildlife.hurt(prey.id, 1, hunter.id);
    else {
      hunter.x += ((prey.x - hunter.x) / distance) * 2 * STEP;
      hunter.y += ((prey.y - hunter.y) / distance) * 2 * STEP;
    }
  });
  assert.ok(fled);
  assert.ok(caught?.killed && caught.meat >= 1);
  assert.equal(sim.events.find((event) => event.type === "killed").by, "v1");
});

function nightHunt({ people, fire }) {
  const world = stubWorld();
  const sim = stubSim({ world, people, hour: 22 });
  const spot = { x: 10.5, y: 50.5 };
  sim.citizens.forEach((citizen, i) => Object.assign(citizen, { x: spot.x + (i % 3) * 0.8, y: spot.y + Math.floor(i / 3) * 0.8 }));
  if (fire) world.place("campfire", 12, 50);
  for (const kind of ["sheep", "deer", "chicken", "wolf"]) sim.wildlife.setExtinct(kind);
  sim.wildlife.spawn("wolf", 2, spot.x + 9, spot.y);
  run(sim, 120);
  return sim;
}

test("wolves wound someone alone at night, but not a group and not beside a fire", () => {
  const alone = nightHunt({ people: 1 });
  assert.ok(alone.citizens[0].health < 0.75, `health ${alone.citizens[0].health}`);
  assert.ok(alone.citizens[0].health > 0.05);
  const attack = alone.events.find((event) => event.type === "attack");
  assert.equal(attack.kind, "wolf");
  assert.equal(attack.target, "v1");
  assert.ok(alone.wildlife.recentAttacks(1) >= 1);
  const group = nightHunt({ people: 5 });
  assert.ok(group.citizens.every((citizen) => citizen.health === 1));
  const beside = nightHunt({ people: 1, fire: true });
  assert.equal(beside.citizens[0].health, 1);
});

test("a pack sent by a god dares to attack a small group in broad daylight", () => {
  const sim = stubSim({ people: 4, hour: 10 });
  sim.citizens.forEach((citizen, i) => Object.assign(citizen, { x: 10.5 + i, y: 50.5 }));
  sim.wildlife.setExtinct("wolf");
  assert.equal(sim.wildlife.spawn("wolf", 6, 18, 50).spawned.length, 6);
  run(sim, 40);
  assert.ok(sim.citizens.some((citizen) => citizen.health < 0.8));
});

test("people asleep at home are safe and a wounded wolf gives up", () => {
  const sim = stubSim({ people: 1, hour: 22 });
  Object.assign(sim.citizens[0], { x: 10.5, y: 50.5, homeId: "b2", sleeping: true });
  sim.wildlife.setExtinct("wolf");
  const { spawned } = sim.wildlife.spawn("wolf", 1, 16, 50);
  run(sim, 90);
  assert.equal(sim.citizens[0].health, 1);
  sim.wildlife.hurt(spawned[0].id, 2, "v1");
  run(sim, 1);
  assert.equal(spawned[0].state, "flee");
  assert.equal(sim.wildlife.hurt(spawned[0].id, 2, "v1").killed, true);
});

test("by day wolves sleep far from the village and slip away from whoever comes close", () => {
  const sim = stubSim({ people: 1, hour: 8 });
  run(sim, 60);
  const wolves = () => sim.wildlife.animals.filter((animal) => animal.kind === "wolf");
  assert.ok(wolves().every((wolf) => wolf.state === "sleep" && Math.hypot(wolf.x - 36, wolf.y - 36) > 14));
  const [wolf] = wolves();
  const intruder = sim.citizens[0];
  Object.assign(intruder, { x: wolf.x + 4, y: wolf.y });
  run(sim, 8);
  assert.ok(Math.hypot(wolf.x - intruder.x, wolf.y - intruder.y) > 7);
  assert.equal(intruder.health, 1);
});

test("game leaves a breeding nucleus of every species", () => {
  const sim = stubSim();
  for (let taken = sim.wildlife.game(); taken.length; taken = sim.wildlife.game()) sim.wildlife.hurt(taken[0].id, 1, "v1");
  const totals = sim.wildlife.populations();
  assert.ok(totals.sheep === 4 && totals.deer === 3 && totals.chicken === 4);
});

test("fish is a number, recovers from nothing, and only a god can end it", () => {
  const sim = stubSim();
  const { wildlife } = sim;
  assert.equal(typeof wildlife.fish, "number");
  assert.equal(typeof wildlife.takeFish, "function");
  assert.equal(wildlife.takeFish(1000), 30);
  assert.equal(wildlife.fish, 0);
  assert.equal(wildlife.takeFish(1), 0);
  run(sim, DAY_SECONDS);
  assert.ok(wildlife.fish >= 4);
  run(sim, DAY_SECONDS * 12);
  assert.ok(wildlife.fish > 40 && wildlife.fish <= 60);
  wildlife.setExtinct("fish", true);
  run(sim, DAY_SECONDS);
  assert.equal(wildlife.fish, 0);
  wildlife.setExtinct("fish", false);
  assert.ok(wildlife.fish > 0);
  wildlife.fish -= 2;
  assert.equal(wildlife.fish, 4);
});

test("a species that is wiped out returns, unless the player forbade it", () => {
  const sim = stubSim();
  const { wildlife } = sim;
  for (const animal of [...wildlife.animals]) wildlife.remove(animal.id);
  wildlife.setExtinct("deer", true);
  assert.equal(wildlife.animals.length, 0);
  run(sim, DAY_SECONDS * 2);
  const totals = wildlife.populations();
  assert.ok(totals.sheep >= 2 && totals.wolf >= 2 && totals.chicken >= 2);
  assert.equal(totals.deer, 0);
  assert.equal(wildlife.spawn("deer", 3, 30, 30).spawned.length, 3);
  run(sim, 5);
  assert.equal(wildlife.populations().deer, 3);
});

test("populations stay alive and below their caps for twenty days", () => {
  const sim = stubSim();
  for (let day = 0; day < 20; day++) {
    run(sim, DAY_SECONDS);
    const totals = sim.wildlife.populations();
    for (const kind of Object.keys(ANIMAL_KINDS)) assert.ok(totals[kind] <= ANIMAL_KINDS[kind].cap);
    assert.ok(totals.sheep > 0 && totals.deer > 0 && totals.chicken > 0 && totals.wolf > 0);
  }
  assert.ok(sim.events.some((event) => event.type === "killed" && event.by === "wolf"));
});

test("animals spawned on water land on solid ground, and floods push them out", () => {
  const sim = stubSim();
  const { wildlife, world } = sim;
  const { spawned } = wildlife.spawn("sheep", 5, 52, 20);
  assert.equal(spawned.length, 5);
  for (const animal of spawned) assert.ok(world.isWalkable(Math.floor(animal.x), Math.floor(animal.y)));
  const [sheep] = spawned;
  const cx = Math.floor(sheep.x);
  const cy = Math.floor(sheep.y);
  for (let y = cy - 2; y <= cy + 2; y++) for (let x = cx - 2; x <= cx + 2; x++) world.terrain[y * SIZE + x] = TERRAIN.DEEP;
  run(sim, 5);
  assert.ok(wildlife.get(sheep.id));
  assert.ok(world.isWalkable(Math.floor(sheep.x), Math.floor(sheep.y)));
});

test("wildlife is deterministic and resumes from a save", () => {
  const first = stubSim();
  const second = stubSim();
  run(first, 400);
  run(second, 400);
  assert.deepEqual(first.wildlife.snapshot(), second.wildlife.snapshot());
  const saved = JSON.parse(JSON.stringify(first.wildlife.serialize()));
  const resumed = stubSim();
  resumed.time = first.time;
  resumed.wildlife.hydrate(saved);
  assert.deepEqual(resumed.wildlife.snapshot(), first.wildlife.snapshot());
  run(resumed, 60);
  assert.ok(resumed.wildlife.animals.every((animal) => Number.isFinite(animal.x) && Number.isFinite(animal.facing)));
});

const hasRealWorld = existsSync(new URL("../src/sim/world/worldgen.js", import.meta.url));

test("on generated worlds animals respect every tile", { skip: !hasRealWorld }, async () => {
  const { generateWorld } = await import("../src/sim/world/World.js");
  for (const seed of [1, 7, 42]) {
    const world = generateWorld({ seed });
    const sim = stubSim({ world });
    for (const [i, citizen] of sim.citizens.entries()) Object.assign(citizen, world.nearestWalkable(world.center.x + i, world.center.y));
    assert.ok(sim.wildlife.animals.length >= 15);
    run(sim, DAY_SECONDS, () => {
      for (const animal of sim.wildlife.animals) assert.ok(world.isWalkable(Math.floor(animal.x), Math.floor(animal.y)));
    });
  }
});
