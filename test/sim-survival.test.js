import test from "node:test";
import assert from "node:assert/strict";
import { DAY_SECONDS, NEEDS } from "../src/shared/content.js";
import { createSim } from "../src/sim/Sim.js";

const average = (list, read) => list.reduce((sum, entry) => sum + read(entry), 0) / list.length;

for (const [seed, people] of [["norte", 8], ["sur", 16], [101, 8], [202, 16], [303, 30]]) {
  test(`village ${seed} with ${people} people thrives for 20 days without a model`, () => {
    const sim = createSim({ seed, roster: Array.from({ length: people }, (_, i) => ({ id: `v${i + 1}`, modelId: `mock:${i % 4}`, modelName: "Mock" })) });
    const events = [];
    sim.on((event) => events.push(event));
    const moods = [];
    for (let day = 0; day < 20; day++) {
      for (let t = 0; t < DAY_SECONDS; t += 5) sim.step(5);
      moods.push(average(sim.living(), (c) => c.mood));
      if (day > 2) assert.ok(sim.living().filter((c) => !c.homeId).length <= 1, `homeless on day ${sim.day}`);
    }
    const count = (type, match = () => true) => events.filter((e) => e.type === type && match(e)).length;
    assert.equal(count("died", (e) => ["hunger", "exhaustion"].includes(e.cause)), 0, "nobody starves");
    assert.ok(sim.living().length >= people * 0.85, `${sim.living().length} of ${people} alive`);
    assert.ok(Math.min(...moods) > 0.55, `moods ${moods.map((m) => m.toFixed(2))}`);
    assert.ok(count("gathered", (e) => e.item === "wheat") > 10, "wheat is harvested");
    assert.ok(count("ate", (e) => e.item === "meal") > people * 5, "meals are cooked and eaten");
    const built = count("built");
    assert.ok(built >= 8 && built <= 45, `${built} buildings`);
    assert.ok(count("say") > people * 20, "people talk");
    assert.ok(count("bond", (e) => e.kind === "friend") > 1, "friendships form");
    for (const c of sim.living()) {
      assert.ok(c.memories.length <= 60);
      for (const need of NEEDS) assert.ok(c.needs[need] >= 0 && c.needs[need] <= 1);
    }
  });
}
