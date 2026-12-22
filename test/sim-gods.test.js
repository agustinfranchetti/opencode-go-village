import test from "node:test";
import assert from "node:assert/strict";
import { DAY_SECONDS } from "../src/shared/content.js";
import { applyPower } from "../src/divine/powers.js";
import { createSim } from "../src/sim/Sim.js";

const PEOPLE = 16;
const DAYS = 17;
const SEEDS = [1, "sur"];

const GODS = {
  caring(sim, act, hour) {
    const wishes = new Set(sim.living().map((c) => c.plea?.key));
    if (wishes.has("rain")) act({ power: "weather", weather: "rain", hours: 3 });
    if (wishes.has("calm")) act({ power: "weather", weather: "clear", hours: 6 });
    if (hour % 2) return;
    for (const c of sim.living()) if (c.health < 0.6 || c.illness) act({ power: "heal", citizen: c.id });
    if (sim.economy.foodDays < 1.5) act({ power: "stock", item: "meal", amount: 20 });
    if (sim.fate.firesNow().length) act({ power: "weather", weather: "rain", hours: 2 });
    const beast = sim.wildlife.nearest("predator", sim.world.center.x, sim.world.center.y, 14);
    if (beast) act({ power: "destroy", target: beast.id });
  },
  cruel(sim, act, hour) {
    const people = sim.living();
    if (hour % 24 === 10) {
      const { x, y } = people[sim.day % people.length];
      act({ power: "lightning", x, y });
    }
    if (hour % 24 === 15) act({ power: "stock", item: "meal", amount: -40 });
    if (hour % 24 === 20) act({ power: "spawn_animal", species: "wolf", count: 3, x: sim.world.center.x + 9, y: sim.world.center.y });
  },
};

function reign(god) {
  const total = { alive: 0, mood: 0, answered: 0 };
  for (const seed of SEEDS) {
    const sim = createSim({ seed, roster: Array.from({ length: PEOPLE }, (_, i) => ({ id: `v${i + 1}`, modelId: "mock", modelName: "Mock" })) });
    sim.on((e) => {
      if (e.type === "tale" && e.kind === "answered") total.answered++;
    });
    let lastHour = -1;
    for (let t = 0; t < DAY_SECONDS * DAYS; t += 2.5) {
      sim.step(2.5);
      const hour = Math.floor((sim.time / DAY_SECONDS) * 24);
      if (hour !== lastHour && sim.living().length) GODS[god](sim, (deed) => applyPower(sim, deed, { by: "player" }), hour);
      lastHour = hour;
      total.mood += sim.living().reduce((sum, c) => sum + c.mood, 0) / Math.max(1, sim.living().length) / ((DAY_SECONDS * DAYS) / 2.5) / SEEDS.length;
    }
    total.alive += sim.citizens.filter((c) => c.alive && Number(c.id.slice(1)) <= PEOPLE).length;
    assert.ok(sim.living().length > 0, `someone is left under a ${god} god`);
  }
  return total;
}

test("a caring god and a cruel one leave very different villages", () => {
  const [caring, cruel] = ["caring", "cruel"].map(reign);
  const seen = JSON.stringify({ caring, cruel });
  const everyone = PEOPLE * SEEDS.length;
  assert.ok(caring.alive >= everyone * 0.95, seen);
  assert.ok(cruel.alive <= caring.alive - everyone * 0.125, seen);
  assert.ok(cruel.mood < caring.mood - 0.04, seen);
  assert.ok(caring.answered > 0, seen);
});
