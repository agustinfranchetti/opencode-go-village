import { DAY_SECONDS } from "../../shared/content.js";
import { about, tell } from "../chronicle.js";
import { razeBuilding, wreckBuilding } from "../Construction.js";
import { feel, recall } from "../feelings.js";
import { spokenLine, wordOf } from "../lore.js";
import { clamp, distanceTo } from "../movement.js";
import { utter } from "../social.js";
import { firstName } from "../text.js";

const FIREPROOF = new Set(["campfire", "farm", "garden", "well", "statue", "shrine"]);
const GROWTH = 0.015;
const CHARRING = 0.0105;
const BUCKET = 0.15;
const LEAP = 3.2;
const ALARM_RANGE = 17;
const DAMPING = { rain: 0.022, storm: 0.02, snow: 0.008, fog: 0.002 };
const SPARKS_PER_DAY = 0.075;

export const canBurn = (b) => b.status === "done" && !FIREPROOF.has(b.kind);
export const firesOf = (sim) => [...sim.world.buildings.values()].filter((b) => b.fire > 0);
export const gapBetween = (a, b) => Math.hypot(Math.max(a.x - b.x - b.w, b.x - a.x - a.w, 0), Math.max(a.y - b.y - b.h, b.y - a.y - a.h, 0));
const mark = (sim, b) => sim.world.dirty.buildings.add(b.id);

export function ignite(sim, b, why, { leapt = false } = {}) {
  if (!canBurn(b) || b.fire > 0) return false;
  Object.assign(b, { fire: 0.14, char: 0, brigade: {} });
  mark(sim, b);
  tell(sim, leapt ? "fireSpread" : "fire", { building: b.name, source: wordOf(sim.language, why) }, { building: b.id, x: b.x + b.w / 2, y: b.y + b.h / 2 });
  for (const c of sim.living()) {
    if (c.inside === b.id) {
      const asleep = c.sleeping;
      sim.rouse(c);
      if (asleep && sim.fate.rng.chance(0.3)) sim.hurt(c, sim.fate.rng.range(0.12, 0.34), "fire");
    } else if (distanceTo(c, b) < ALARM_RANGE) sim.rouse(c);
    if (c.alive && distanceTo(c, b) < ALARM_RANGE) recall(sim, c, "fire", { building: b.name }, 0.75);
  }
  const crier = sim.living().filter((c) => !c.cradle && !c.conversation && distanceTo(c, b) < ALARM_RANGE).sort((x, y) => distanceTo(x, b) - distanceTo(y, b))[0];
  if (crier) utter(sim, crier, null, spokenLine(sim.fate.rng, sim.language, "alarm", { building: b.name }), "hostile");
  return true;
}

export function throwWater(sim, c, b) {
  if (!(b.fire > 0)) return false;
  b.fire = Math.max(0, b.fire - BUCKET);
  b.brigade = { ...b.brigade, [c.id]: (b.brigade?.[c.id] ?? 0) + 1 };
  mark(sim, b);
  if (b.fire <= 0) quench(sim, b);
  return true;
}

function quench(sim, b) {
  const heroes = Object.entries(b.brigade ?? {}).sort((x, y) => y[1] - x[1]).map(([id]) => sim.citizen(id)).filter((c) => c?.alive);
  const scars = b.char ?? 0;
  Object.assign(b, { fire: 0, brigade: undefined, char: undefined });
  tell(sim, "fireOut", { building: b.name, names: heroes.slice(0, 3).map((c) => firstName(c.name)) }, { building: b.id, ...(heroes[0] ? about(heroes[0]) : {}) });
  for (const c of heroes) {
    feel(sim, c, "hero", { about: b.id, vars: { what: wordOf(sim.language, "putout") } });
    recall(sim, c, "fought", { building: b.name }, 0.75);
    c.needs.purpose = clamp(c.needs.purpose + 0.2);
  }
  const residents = sim.living().filter((c) => c.homeId === b.id);
  for (const c of residents) for (const hero of heroes.slice(0, 2)) if (hero !== c) sim.fate.warm(c, hero, 0.15);
  if (residents.length && heroes[0] && !residents.includes(heroes[0])) for (const c of residents) feel(sim, c, "saved", { about: heroes[0].id, vars: { name: firstName(heroes[0].name) } });
  if (scars > 0.22) wreckBuilding(sim, b, clamp(scars, 0.25, 0.9));
  mark(sim, b);
}

function collapse(sim, b) {
  tell(sim, "fireLost", { building: b.name }, { building: b.id, x: b.x + b.w / 2, y: b.y + b.h / 2 });
  for (const c of sim.living()) if (c.homeId === b.id) {
    recall(sim, c, "lostHome", { building: b.name }, 0.9);
    feel(sim, c, "homeless");
  }
  if (b.kind === "storehouse") for (const [item, n] of Object.entries(sim.stock.items())) sim.stock.take(item, Math.floor(n * 0.6));
  razeBuilding(sim, b);
}

export function burn(sim, dt) {
  const { weather, moisture } = sim.climate;
  const damp = DAMPING[weather] ?? 0;
  const dry = moisture < 0.3 ? 1.5 : 1;
  for (const b of firesOf(sim)) {
    const before = Math.floor(b.fire * 10) * 100 + Math.floor((b.char ?? 0) * 10);
    b.fire = clamp(b.fire + (GROWTH * dry - damp) * dt);
    b.char = clamp((b.char ?? 0) + b.fire * CHARRING * dt);
    if (b.fire <= 0) {
      quench(sim, b);
      continue;
    }
    if (b.char >= 1) {
      collapse(sim, b);
      continue;
    }
    if (Math.floor(b.fire * 10) * 100 + Math.floor(b.char * 10) !== before) mark(sim, b);
    for (const other of [...sim.world.buildings.values()]) {
      if (other === b || !canBurn(other) || other.fire > 0) continue;
      const gap = gapBetween(b, other);
      if (gap > LEAP) continue;
      const risk = b.fire * b.fire * 0.0035 * dry * (weather === "clear" || weather === "cloudy" ? 1 : 0.2) * (1.2 - gap / LEAP);
      if (sim.fate.rng.next() < risk * dt) ignite(sim, other, "dry", { leapt: true });
    }
  }
  if (firesOf(sim).length || sim.time - sim.foundedAt < DAY_SECONDS * 1.5 || !sim.fate.happens(SPARKS_PER_DAY * (moisture < 0.3 ? 2.2 : 1) * (sim.climate.season === "winter" ? 1.4 : 1), dt)) return;
  const homes = [...sim.world.buildings.values()].filter((b) => canBurn(b) && !(b.tendedAt && sim.time - b.tendedAt < DAY_SECONDS * 0.7 && b.kind === "kitchen"));
  const lit = homes.flatMap((b) => (b.kind === "kitchen" || b.kind === "tavern" ? [b, b, b] : b.kind === "house" || b.kind === "workshop" ? [b, b] : [b]));
  if (lit.length) ignite(sim, sim.fate.rng.pick(lit), moisture < 0.25 ? "dry" : sim.climate.temperature < 5 ? "chimney" : "hearth");
}

export function strikeByBolt(sim) {
  const targets = [...sim.world.buildings.values()].filter((b) => canBurn(b) && !(b.fire > 0));
  const tall = targets.filter((b) => ["watchtower", "church", "townhall"].includes(b.kind));
  if (targets.length && sim.fate.rng.chance(0.6)) {
    const b = tall.length && sim.fate.rng.chance(0.5) ? sim.fate.rng.pick(tall) : sim.fate.rng.pick(targets);
    tell(sim, "bolt", { building: b.name }, { building: b.id, x: b.x + b.w / 2, y: b.y + b.h / 2 });
    ignite(sim, b, "bolt");
    return;
  }
  const { center } = sim.world;
  const trees = [...sim.world.nodes.values()].filter((n) => n.kind === "tree" && Math.hypot(n.x - center.x, n.y - center.y) < 20);
  if (!trees.length) return;
  const tree = sim.fate.rng.pick(trees);
  sim.world.removeNode(tree.id);
  tell(sim, "bolt", {}, { x: tree.x + 0.5, y: tree.y + 0.5 });
}

export function sparkNear(sim, x, y, reach = 3.5) {
  const near = [...sim.world.buildings.values()].filter((b) => canBurn(b) && !(b.fire > 0) && distanceTo({ x, y }, b) < reach).sort((a, b) => distanceTo({ x, y }, a) - distanceTo({ x, y }, b))[0];
  if (near) ignite(sim, near, "bolt");
}

