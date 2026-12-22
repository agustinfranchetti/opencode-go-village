import test from "node:test";
import assert from "node:assert/strict";
import { DAY_SECONDS, NEEDS } from "../src/shared/content.js";
import { createSim } from "../src/sim/Sim.js";

const average = (list, read) => list.reduce((sum, entry) => sum + read(entry), 0) / Math.max(1, list.length);
const VILLAGES = [["norte", 8], ["sur", 16], [101, 8], [202, 16], [303, 30]];
const survived = [];
const tales = new Set();
let losses = 0;

for (const [seed, people] of VILLAGES) {
  test(`village ${seed} with ${people} people lives through 20 days without a model or a god`, () => {
    const sim = createSim({ seed, roster: Array.from({ length: people }, (_, i) => ({ id: `v${i + 1}`, modelId: `mock:${i % 4}`, modelName: "Mock" })) });
    const events = [];
    sim.on((event) => events.push(event));
    const moods = [];
    const crowd = [];
    let homeless = 0;
    for (let day = 0; day < 20; day++) {
      for (let t = 0; t < DAY_SECONDS; t += 5) sim.step(5);
      moods.push(average(sim.living(), (c) => c.mood));
      crowd.push(sim.living().length);
      if (day > 2) homeless += sim.living().filter((c) => !c.homeId).length / sim.living().length;
    }
    const count = (type, match = () => true) => events.filter((e) => e.type === type && match(e)).length;
    const founders = sim.citizens.filter((c) => c.alive && Number(c.id.slice(1)) <= people).length;
    const deaths = events.filter((e) => e.type === "died");
    survived.push({ founders, people });
    losses += deaths.length;
    for (const e of events) if (e.type === "tale") tales.add(e.kind);

    assert.equal(deaths.filter((e) => ["hunger", "exhaustion"].includes(e.cause)).length, 0, "nobody starves in a normal winter");
    assert.ok(founders >= people * 0.6, `${founders} of ${people} founders alive`);
    assert.ok(Math.min(...crowd) >= people * 0.6, `down to ${Math.min(...crowd)} people`);
    assert.ok(Math.max(...crowd) <= people * 1.42 + 3, `up to ${Math.max(...crowd)} people`);
    assert.ok(homeless / 17 < 0.12, `homeless ${(homeless / 17).toFixed(2)}`);
    assert.ok(Math.min(...moods) > 0.3, `moods ${moods.map((m) => m.toFixed(2))}`);
    assert.ok(average(moods, (m) => m) > 0.55, `moods ${moods.map((m) => m.toFixed(2))}`);
    assert.ok(Math.max(...moods) - Math.min(...moods) > 0.1, "there are good and bad days");
    assert.ok(count("gathered", (e) => e.item === "wheat") > 10, "wheat is harvested");
    assert.ok(count("ate", (e) => e.item === "meal") > people * 5, "meals are cooked and eaten");
    const built = count("built");
    assert.ok(built >= 8 && built <= 45, `${built} buildings`);
    assert.ok(count("say") > people * 20, "people talk");
    assert.ok(count("bond", (e) => e.kind === "friend") > 1, "friendships form");
    assert.ok(count("tale", (e) => e.kind === "arcDone") >= people * 0.4, "dreams come true");
    assert.equal(count("tale", (e) => e.kind === "funeral") > 0, deaths.length > sim.fate.state.funerals.length, "the dead are buried");
    for (const c of sim.living()) {
      assert.ok(c.memories.length <= 60);
      for (const need of NEEDS) assert.ok(c.needs[need] >= 0 && c.needs[need] <= 1);
    }
  });
}

test("left alone, villages carry losses and scars but most people make it", () => {
  assert.equal(survived.length, VILLAGES.length);
  const share = survived.reduce((sum, v) => sum + v.founders, 0) / survived.reduce((sum, v) => sum + v.people, 0);
  assert.ok(share >= 0.7 && share <= 0.97, `${(share * 100).toFixed(0)}% of the founders alive`);
  assert.ok(losses >= 3, `${losses} deaths`);
  for (const kind of ["fever", "recovered", "fire", "stormDamage", "wedding", "birth", "grown", "funeral", "quarrel", "reconciled", "accident", "storyNight"]) assert.ok(tales.has(kind), `${kind} happened somewhere`);
});
