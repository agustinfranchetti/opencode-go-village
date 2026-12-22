import assert from "node:assert/strict";
import { register } from "node:module";
import { test } from "node:test";
import { PerspectiveCamera, Vector3 } from "three";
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

const { createCameraRig } = await import("../public/js/render/camera.js");
const { inCrown } = await import("../public/js/render/nodes.js");
const { Pace, tierFor } = await import("../public/js/render/gauge.js");
const { chunkIndex } = await import("../public/js/render/terrain.js");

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

test("the graphics tier follows the machine", () => {
  assert.equal(tierFor("ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))"), "low");
  assert.equal(tierFor("Intel(R) HD Graphics 4000"), "low");
  assert.equal(tierFor("Intel(R) Iris(R) Xe Graphics"), "medium");
  assert.equal(tierFor("Intel(R) UHD Graphics 620"), "medium");
  assert.equal(tierFor("Apple M2"), "high");
  assert.equal(tierFor("NVIDIA GeForce RTX 3060"), "high");
  assert.equal(tierFor(""), "medium");
});

const play = (pace, seconds, frame, gpu = null) => {
  const steps = [];
  for (let t = 0; t < seconds; t += frame) {
    const step = pace.observe(frame, gpu);
    if (step) steps.push(step);
  }
  return steps;
};

test("quality yields pixels first, then a tier, and never flaps", () => {
  const steady = new Pace("medium");
  assert.deepEqual(play(steady, 20, 1 / 60, 12), []);
  const slow = new Pace("high");
  const steps = play(slow, 40, 1 / 32, 30);
  assert.equal(steps[0].tier, "high");
  assert.ok(steps[0].scale < 1);
  assert.ok(steps.some((step) => step.tier === "medium"));
  const eager = new Pace("medium");
  assert.equal(play(eager, 14, 1 / 60, 4).at(-1).tier, "high");
  assert.equal(play(eager, 6, 1 / 40, 24)[0].tier, "medium");
  assert.ok(play(eager, 120, 1 / 60, 4).every((step) => step.tier !== "high"));
});

test("terrain chunks of different detail share their borders without gaps", () => {
  const count = 97;
  const area = (index) => {
    let sum = 0;
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [index[i], index[i + 1], index[i + 2]].map((v) => [v % count, Math.floor(v / count)]);
      const twice = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
      assert.ok(twice < 0, "a triangle faces down");
      sum -= twice / 2;
    }
    return sum;
  };
  for (const sides of [[1, 1, 1, 1], [4, 1, 2, 4], [2, 4, 4, 2]]) assert.equal(area(chunkIndex(count, 0, 0, 1, sides)), 48 * 48);
  const fine = new Set(chunkIndex(count, 0, 0, 1, [1, 1, 1, 4]));
  const border = [...fine].filter((v) => v % count === 48).map((v) => Math.floor(v / count));
  assert.ok(border.every((y) => y % 4 === 0));
});

test("fire, damage and the camera's veil change how a building is drawn", () => {
  let emitters = null;
  const buildings = createBuildings(makeField(), { onEmitters: (value) => (emitters = value) });
  buildings.init(world.buildings);
  const step = (seconds) => {
    for (let t = 0; t < seconds; t += 0.05) buildings.update(0.05, { hour: 12, night: 0 });
  };
  step(1);
  const house = world.buildings.find((b) => b.kind === "house" && b.status === "done");
  const calm = emitters.fires.length;
  buildings.upsert({ ...house, fire: 0.8, char: 0.5 });
  step(3);
  assert.ok(emitters.fires.length > calm);
  assert.ok(buildings.records.get(house.id).uniforms.uHarm.value.x > 0.3);
  buildings.upsert({ ...house, status: "site", damaged: true, labor: 10, laborDone: 4, delivered: house.need ?? {} });
  step(1);
  assert.equal(emitters.fires.length, calm);
  buildings.upsert(house);
  step(12);
  assert.ok(buildings.records.get(house.id).uniforms.uHarm.value.x < 0.01);
  const y = buildings.records.get(house.id).root.position.y + 0.8;
  const middle = house.y + house.h / 2;
  const eye = new Vector3(house.x - 2, y, middle);
  buildings.veil(eye, new Vector3(house.x + house.w + 2, y, middle));
  step(1);
  assert.ok(buildings.records.get(house.id).uniforms.uHarm.value.y > 0.9);
  buildings.veil(eye, null);
  step(2);
  assert.ok(buildings.records.get(house.id).uniforms.uHarm.value.y < 0.01);
  buildings.dispose();
});

test("roofs, eaves and tree crowns count as things that hide a person", () => {
  const field = makeField();
  const buildings = createBuildings(field, { onEmitters() {} });
  buildings.init(world.buildings);
  for (let t = 0; t < 1; t += 0.05) buildings.update(0.05, { hour: 12, night: 0 });
  const house = world.buildings.find((b) => b.kind === "house" && b.status === "done");
  const { root, model } = buildings.records.get(house.id);
  const inTheWay = buildings.screens(house.x + 1, house.y + 1, 8);
  const { array } = model.geometry.attributes.position;
  let hits = 0;
  for (let i = 0; i < array.length; i += 3) if (inTheWay(root.position.x + array[i], root.position.y + array[i + 1], root.position.z + array[i + 2])) hits++;
  assert.ok(hits / (array.length / 3) > 0.95, `${hits} of ${array.length / 3}`);
  assert.equal(inTheWay(root.position.x, root.position.y + model.height + 2, root.position.z), false);
  buildings.dispose();
  assert.equal(inCrown("oakA", 0, 2.3, 0), true);
  assert.equal(inCrown("oakA", 0, 5, 0), false);
  assert.equal(inCrown("pineA", 0.6, 1, 0), true);
  assert.equal(inCrown("pineA", 0.9, 3, 0), false);
});

test("the camera looks for an angle from which the person can be seen", (context) => {
  const quiet = { style: {}, addEventListener() {}, removeEventListener() {} };
  const before = { window: globalThis.window, document: globalThis.document };
  Object.assign(globalThis, { window: quiet, document: quiet });
  context.after(() => Object.assign(globalThis, before));
  const flat = { heightAt: () => 0, size: 72, raycast: () => null };
  const rigWith = (inTheWay) => createCameraRig({ camera: new PerspectiveCamera(), element: quiet, getField: () => flat, obstructs: () => false, screens: () => inTheWay, poseOf: () => ({ x: 20, y: 20, size: 1, facing: 0 }), avatarPose: () => null, emit() {} });
  const ask = { x: 20, z: 20, distance: 5.5, yaw: 0, tilt: 0 };
  assert.deepEqual(rigWith(() => false).vantage(ask), { yaw: 0, tilt: 0, hidden: 0, score: 0 });
  const walled = rigWith((x, y, z) => z > 21 && z < 22 && y < 6).vantage(ask);
  assert.equal(walled.hidden, 0);
  assert.ok(Math.abs(walled.yaw) > 0.8);
  const hedged = rigWith((x, y, z) => Math.abs(Math.hypot(x - 20, z - 20) - 1.2) < 0.15 && y < 1.4).vantage(ask);
  assert.equal(hedged.hidden, 0);
  assert.ok(hedged.tilt > 0);
});
