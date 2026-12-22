import assert from "node:assert/strict";
import { register } from "node:module";
import { test } from "node:test";
import { BUILDING_KINDS, BUILDINGS, TERRAIN } from "../src/shared/content.js";
import { daylight, makeSnapshot, makeTickState } from "./fixtures/snapshot.js";

const shared = new URL("../src/shared/", import.meta.url).href;
const hook = `export async function resolve(specifier, context, next) {
  return specifier.startsWith("/shared/") ? next(${JSON.stringify(shared)} + specifier.slice(8), context) : next(specifier, context);
}`;
register(`data:text/javascript,${encodeURIComponent(hook)}`);

const { Field } = await import("../public/js/render/field.js");
const { buildModel, facingOf } = await import("../public/js/render/models.js");
const { createBuildings, progressOf } = await import("../public/js/render/buildings.js");

const snapshot = makeSnapshot();
const { world } = snapshot;

const makeField = () => {
  const field = new Field(world);
  field.build(world.buildings);
  return field;
};

test("the fixture never puts buildings, nodes or people on water", () => {
  const wet = (x, y) => world.terrain[Math.floor(y) * world.size + Math.floor(x)] <= TERRAIN.SHALLOW;
  for (const b of world.buildings) for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) assert.equal(wet(x, y), false, b.id);
  for (const n of world.nodes) assert.equal(wet(n.x, n.y), false, n.id);
  for (const c of snapshot.citizens) assert.equal(wet(c.x, c.y), false, c.id);
  assert.deepEqual(new Set(world.buildings.map((b) => b.kind)), new Set(BUILDING_KINDS));
  assert.equal(makeTickState(snapshot, 1).citizens.length, snapshot.citizens.length);
  assert.ok(daylight(12) === 1 && daylight(0) === 0);
});

test("walkable tiles render above the water line and water tiles below it", () => {
  const field = makeField();
  for (let y = 0; y < world.size; y++) {
    for (let x = 0; x < world.size; x++) {
      const h = field.gridHeight(x + 0.5, y + 0.5);
      const terrain = world.terrain[y * world.size + x];
      if (terrain > TERRAIN.SHALLOW) assert.ok(h >= 0.09, `land ${x},${y} at ${h}`);
      else assert.ok(h < (terrain === TERRAIN.DEEP ? -0.2 : -0.1), `water ${x},${y} at ${h}`);
    }
  }
});

test("footprints are flat so buildings never float or sink", () => {
  const field = makeField();
  for (const b of world.buildings) {
    const base = field.plotHeight(b);
    for (const fx of [0.05, 0.5, 0.95]) for (const fy of [0.05, 0.5, 0.95]) assert.ok(Math.abs(field.gridHeight(b.x + b.w * fx, b.y + b.h * fy) - base) < 0.02, b.id);
  }
});

test("bridge decks carry walkers over the river", () => {
  const field = makeField();
  const buildings = createBuildings(field, { onEmitters() {} });
  buildings.setBridges(world.bridges);
  for (const bridge of world.bridges) for (const t of bridge.tiles) assert.ok(field.heightAt(t.x + 0.5, t.y + 0.5) > 0.3);
  buildings.dispose();
});

test("patching one tile only disturbs its neighbourhood", () => {
  const field = makeField();
  const before = field.heights.slice();
  const tile = 50 * world.size + 40;
  field.patchTiles([[tile, TERRAIN.SHALLOW, -0.4, 0]]);
  for (let i = 0; i < 80; i++) field.update(0.05);
  assert.equal(field.moving.size, 0);
  assert.ok(field.gridHeight(40.5, 50.5) < 0);
  let changed = 0;
  for (let i = 0; i < before.length; i++) if (before[i] !== field.heights[i]) changed++;
  assert.ok(changed > 0 && changed < 400, `${changed} vertices changed`);
});

test("a single flooded tile holds visible water even on high ground", () => {
  const field = makeField();
  field.patchTiles([[50 * world.size + 20, TERRAIN.SHALLOW, -0.4, 0]]);
  for (let i = 0; i < 80; i++) field.update(0.05);
  assert.ok(field.gridHeight(20.5, 50.5) < -0.1);
});

test("rays hit the ground where the camera looks", () => {
  const field = makeField();
  const length = Math.hypot(20, 10);
  const hit = field.raycast({ x: 36, y: 21, z: 47 }, { x: 0, y: -20 / length, z: -10 / length });
  assert.ok(Math.abs(hit.x - 36) < 0.01 && hit.y > 36 && hit.y < 39);
  assert.ok(Math.abs(hit.height - field.gridHeight(hit.x, hit.y)) < 0.05);
  assert.equal(field.raycast({ x: 36, y: 20, z: 36 }, { x: 0, y: 1, z: 0 }), null);
});

test("every building kind has a finite model that reports its door side", () => {
  for (const kind of BUILDING_KINDS) {
    const { w, h } = BUILDINGS[kind];
    for (const [door, side] of [[{ x: 10.5, y: 10 + h + 0.5 }, "south"], [{ x: 9.5, y: 10.5 }, "west"], [{ x: 10 + w + 0.5, y: 10.5 }, "east"], [{ x: 10.5, y: 9.5 }, "north"]]) {
      const b = { id: "b1", kind, x: 10, y: 10, w, h, door };
      assert.equal(facingOf(b), side);
      const { geometry, height } = buildModel(b);
      assert.ok(geometry.attributes.position.array.every(Number.isFinite), kind);
      assert.ok(height > 0.5);
      const { min, max } = geometry.boundingBox;
      assert.ok(max.x - min.x < w + 1.3 && max.z - min.z < h + 1.3, `${kind} spills out of its footprint`);
    }
  }
});

test("construction progress follows labor and finishes only when done", () => {
  assert.equal(progressOf({ status: "site", labor: 10, laborDone: 0 }), 0);
  assert.ok(progressOf({ status: "site", labor: 10, laborDone: 10 }) < 1);
  assert.equal(progressOf({ status: "done" }), 1);
});

test("ghosts refuse water, roads and occupied ground", () => {
  const field = makeField();
  const buildings = createBuildings(field, { onEmitters() {} });
  buildings.init(world.buildings);
  assert.equal(buildings.canPlace("house", 54, 12), false);
  assert.equal(buildings.canPlace("house", world.buildings[2].x, world.buildings[2].y), false);
  assert.equal(buildings.canPlace("house", 12, 45), true);
  buildings.dispose();
});
