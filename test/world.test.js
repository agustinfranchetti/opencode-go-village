import assert from "node:assert/strict";
import { test } from "node:test";
import { BUILDINGS, BUILDING_KINDS, DAY_SECONDS, NODE_KINDS, TERRAIN, WORLD_SIZE } from "../src/shared/content.js";
import { createRng } from "../src/shared/rng.js";
import { World, generateWorld } from "../src/sim/world/World.js";
import { generateWorld as generateDirectly } from "../src/sim/world/worldgen.js";

const SEEDS = Array.from({ length: 48 }, (_, k) => (k % 2 ? `valle-${k}` : k * 7919));
const VILLAGE = [
  "campfire", "storehouse", "farm", "house", "house", "house", "house", "house", "well", "kitchen",
  "farm", "workshop", "market", "house", "house", "tavern", "shrine", "garden", "school", "watchtower",
  "house", "statue", "church", "townhall", "house", "farm", "house", "house", "workshop", "garden",
  "house", "farm", "house", "watchtower", "house", "shrine", "house", "house", "farm", "house",
];
const worlds = SEEDS.map((seed) => generateWorld({ seed }));
const cloneOf = (world) => World.hydrate(JSON.parse(JSON.stringify(world.serialize())));
const fromCentre = (world, p) => Math.hypot(p.x - world.center.x, p.y - world.center.y);
const villages = new Map();

function villageOf(k) {
  if (villages.has(k)) return villages.get(k);
  const world = cloneOf(worlds[k]);
  for (const kind of VILLAGE) {
    const site = world.findSite(kind);
    assert.ok(site, `${world.seed}: no site for ${kind}`);
    assert.deepEqual(world.canPlace(kind, site.x, site.y), { ok: true, reason: null });
    const wetBefore = [...footprint(site, BUILDINGS[kind])].some(([x, y]) => world.isWater(x, y) || world.road[world.idx(x, y)] === 2);
    assert.equal(wetBefore, false, `${world.seed}: ${kind} covers water or road`);
    const building = world.addBuilding({ kind, ...site });
    assert.ok(building);
    if (kind !== "campfire") assert.ok(world.connectRoad(building, world.center), `${world.seed}: no road can reach ${kind}`);
  }
  villages.set(k, world);
  return world;
}

function* footprint({ x, y }, { w, h }) {
  for (let ty = y; ty < y + h; ty++) for (let tx = x; tx < x + w; tx++) yield [tx, ty];
}

function assertConsistent(world) {
  const claimed = new Map();
  for (const b of world.buildings.values()) {
    for (const [x, y] of footprint(b, b)) {
      const i = world.idx(x, y);
      assert.ok(!claimed.has(i), `${world.seed}: ${b.id} overlaps ${claimed.get(i)}`);
      claimed.set(i, b.id);
      assert.ok(world.terrain[i] > TERRAIN.SHALLOW, `${world.seed}: ${b.kind} stands in water`);
      assert.equal(world.isWalkable(x, y), Boolean(BUILDINGS[b.kind].walkable));
      assert.equal(world.nodeAt(x, y), null);
    }
  }
  for (const n of world.nodes.values()) {
    assert.ok(world.terrainAt(n.x, n.y) > TERRAIN.SHALLOW, `${world.seed}: ${n.kind} in water`);
    assert.equal(world.nodeAt(n.x, n.y), n);
    assert.equal(world.isWalkable(n.x, n.y), !NODE_KINDS[n.kind].blocks);
  }
  for (let i = 0; i < world.terrain.length; i++) {
    const wet = world.terrain[i] <= TERRAIN.SHALLOW;
    assert.equal(world.height[i] < 0, wet, `${world.seed}: height and terrain disagree at ${i}`);
    if (!wet) assert.ok(world.height[i] >= 0.199 && world.height[i] <= 4.001);
  }
}

test("generation is deterministic, varied and starts clean", () => {
  for (const world of worlds.slice(0, 8)) {
    assert.deepEqual(generateDirectly({ seed: world.seed }).serialize(), world.serialize());
    for (const set of Object.values(world.dirty)) assert.equal(set.size, 0);
  }
  assert.equal(new Set(worlds.map((w) => w.terrain.join(""))).size, worlds.length);
});

test("every map has water, hills, fertile land and a wide buildable centre", () => {
  for (const world of worlds) {
    assertConsistent(world);
    const count = (t) => world.terrain.filter((v) => v === t).length;
    for (const t of Object.values(TERRAIN)) assert.ok(count(t) >= 40, `${world.seed}: only ${count(t)} tiles of terrain ${t}`);
    assert.ok(Math.max(...world.height) > 2.8, `${world.seed}: no real hills`);
    let plain = 0;
    let gentle = 0;
    for (let ty = 0; ty < world.size; ty++) {
      for (let tx = 0; tx < world.size; tx++) {
        if (fromCentre(world, { x: tx + 0.5, y: ty + 0.5 }) > 10) continue;
        plain++;
        const slope = Math.max(...[[1, 0], [0, 1]].map(([dx, dy]) => Math.abs(world.height[world.idx(tx + dx, ty + dy)] - world.height[world.idx(tx, ty)])));
        if (!world.isWater(tx, ty) && !world.nodeAt(tx, ty) && slope < 0.3) gentle++;
      }
    }
    assert.ok(gentle / plain > 0.85, `${world.seed}: centre only ${(gentle / plain).toFixed(2)} buildable`);
  }
});

test("terrain is smooth enough to be a mesh", () => {
  for (const world of worlds) {
    let jagged = 0;
    for (let ty = 0; ty < world.size - 1; ty++) {
      for (let tx = 0; tx < world.size - 1; tx++) {
        const i = world.idx(tx, ty);
        for (const j of [i + 1, i + world.size]) {
          const step = Math.abs(world.height[i] - world.height[j]);
          assert.ok(step < 1.8, `${world.seed}: cliff of ${step} at ${tx},${ty}`);
          if (step > 0.9) jagged++;
        }
      }
    }
    assert.ok(jagged < 60, `${world.seed}: ${jagged} jagged edges`);
  }
});

test("food, wood, stone and fishable water are a sensible walk from the centre", () => {
  for (const world of worlds) {
    const within = (kind, r) => [...world.nodes.values()].filter((n) => n.kind === kind && fromCentre(world, { x: n.x + 0.5, y: n.y + 0.5 }) <= r).length;
    assert.ok(within("tree", 22) >= 20, `${world.seed}: trees ${within("tree", 22)}`);
    assert.ok(within("berry", 20) >= 8, `${world.seed}: berries ${within("berry", 20)}`);
    assert.ok(within("rock", 24) >= 8, `${world.seed}: rocks ${within("rock", 24)}`);
    for (const kind of Object.keys(NODE_KINDS)) {
      const node = world.nearestNode(kind, world.center.x, world.center.y);
      assert.ok(world.findPath(world.center, node).length < 40, `${world.seed}: ${kind} too far`);
    }
    const water = world.nearestWater(world.center.x, world.center.y);
    assert.ok(water && world.isWalkable(water.x, water.y) && world.isWater(water.water.x, water.water.y));
    assert.ok(world.findPath(world.center, water).length < 32, `${world.seed}: water too far`);
  }
});

test("all land, nodes and landmarks are reachable and rivers are crossed by bridges", () => {
  for (const world of worlds) {
    assert.equal(world.components().sizes.length, 2, `${world.seed}: stranded land`);
    for (const node of world.nodes.values()) assert.ok(world.reachable(world.center, node), `${world.seed}: ${node.id} unreachable`);
    assert.deepEqual(world.landmarks.map((l) => l.id), ["center", "lake", "forest", "hill", "beach"]);
    for (const mark of world.landmarks) {
      assert.ok(world.isWalkable(mark.x, mark.y));
      assert.ok(world.findPath(world.center, mark), `${world.seed}: cannot reach ${mark.id}`);
    }
    assert.ok(world.bridges.length >= 1);
    for (const bridge of world.bridges) {
      for (const t of bridge.tiles) {
        assert.equal(world.terrainAt(t.x, t.y), TERRAIN.SHALLOW);
        assert.ok(world.isWalkable(t.x, t.y) && !world.isWater(t.x, t.y));
      }
      assert.ok(world.findPath(bridge.from, bridge.to).length <= bridge.tiles.length + 2);
      assert.ok(world.surfaceAt(bridge.tiles[0].x + 0.5, bridge.tiles[0].y + 0.5) > 0.2);
    }
  }
});

test("paths stay on walkable ground, never cut corners and end where asked", () => {
  const rng = createRng(11);
  for (const world of worlds) {
    const open = [];
    for (let i = 0; i < world.walk.length; i++) if (world.walk[i]) open.push(i);
    for (let trial = 0; trial < 12; trial++) {
      const from = world.tileCentre(rng.pick(open));
      from.x += rng.range(-0.49, 0.49);
      from.y += rng.range(-0.49, 0.49);
      const to = world.tileCentre(rng.pick(open));
      const path = world.findPath(from, to);
      assert.ok(path);
      let at = from;
      for (const p of path) {
        const steps = 24;
        assert.ok(Math.hypot(p.x - at.x, p.y - at.y) < 2.2, `${world.seed}: gap in path`);
        for (let s = 1; s <= steps; s++) {
          const x = at.x + ((p.x - at.x) * s) / steps;
          const y = at.y + ((p.y - at.y) * s) / steps;
          assert.ok(world.isWalkable(x, y), `${world.seed}: path crosses blocked tile ${x},${y}`);
        }
        at = p;
      }
      assert.ok(Math.hypot(at.x - to.x, at.y - to.y) < 0.06);
      const range = rng.range(1, 5);
      const near = world.findPath(from, to, { range });
      const last = near.at(-1) ?? from;
      assert.ok(Math.hypot(last.x - to.x, last.y - to.y) <= range + 1e-3);
    }
  }
});

test("paths handle blocked ends, water and nonsense", () => {
  const world = cloneOf(worlds[0]);
  const node = world.nearestNode("tree", world.center.x, world.center.y);
  const beside = world.findPath(world.center, node).at(-1);
  assert.ok(Math.hypot(beside.x - node.x - 0.5, beside.y - node.y - 0.5) <= 1.5);
  assert.ok(world.findPath({ x: node.x + 0.5, y: node.y + 0.5 }, world.center));
  const deep = world.terrain.findIndex((t, i) => t === TERRAIN.DEEP && world.waterDistance() && !world.besideTiles(world.tileCentre(i)).length);
  assert.equal(world.findPath(world.center, world.tileCentre(deep)), null);
  assert.equal(world.reachable(world.center, world.tileCentre(deep)), false);
  assert.equal(world.findPath(world.center, { x: -5, y: 400 }), null);
  assert.equal(world.findPath(world.center, { x: NaN, y: 1 }), null);
  assert.deepEqual(world.findPath(world.center, world.center), []);
  assert.equal(world.nearestWalkable(-50, -50), null);
  assert.ok(world.isWater(-1, 3));
});

test("roads attract walkers", () => {
  const world = cloneOf(worlds[2]);
  const bridge = world.bridges[0];
  const path = world.findPath(world.center, bridge.tiles[0]);
  const onRoad = path.filter((p) => world.road[world.tileAt(p.x, p.y)] === 2).length;
  assert.ok(onRoad / path.length > 0.5, `${onRoad}/${path.length} on road`);
});

test("path finding is fast enough for thirty villagers", () => {
  const rng = createRng(5);
  const pairs = [];
  for (let k = 0; k < worlds.length; k++) {
    for (let t = 0; t < 25; t++) {
      const spot = () => worlds[k].nearestWalkable(rng.range(2, 70), rng.range(2, 70), 30);
      pairs.push([worlds[k], spot(), spot()]);
    }
  }
  const run = () => {
    const start = performance.now();
    for (const [world, a, b] of pairs) world.findPath(a, b);
    return (performance.now() - start) / pairs.length;
  };
  run();
  const average = run();
  assert.ok(average < 4, `average ${average.toFixed(2)} ms`);
});

test("forty buildings fit legally on every map with open doors and no overlaps", () => {
  for (let k = 0; k < worlds.length; k++) {
    const world = villageOf(k);
    assert.equal(world.buildings.size, VILLAGE.length);
    assertConsistent(world);
    for (const b of world.buildings.values()) {
      assert.equal(world.buildingAt(b.door.x, b.door.y), null, `${world.seed}: something covers the door of ${b.kind}`);
      assert.ok(world.isWalkable(b.door.x, b.door.y), `${world.seed}: door of ${b.kind} blocked`);
      const dx = Math.max(b.x - b.door.x, b.door.x - (b.x + b.w), 0);
      const dy = Math.max(b.y - b.door.y, b.door.y - (b.y + b.h), 0);
      assert.ok(dx + dy > 0 && dx + dy <= 0.5, `${world.seed}: door of ${b.kind} is not beside it`);
      assert.ok(world.findPath(world.center, b.door), `${world.seed}: door of ${b.kind} unreachable`);
      if (BUILDINGS[b.kind].walkable) continue;
      for (const other of world.buildings.values()) {
        if (other === b) continue;
        const apart = other.x > b.x + b.w || b.x > other.x + other.w || other.y > b.y + b.h || b.y > other.y + other.h;
        assert.ok(apart, `${world.seed}: ${other.kind} touches ${b.kind}`);
      }
    }
    assert.equal(world.components().sizes.length, 2, `${world.seed}: construction stranded land`);
    for (const node of world.nodes.values()) assert.ok(world.reachable(world.center, node));
  }
});

test("villages look planned", () => {
  let fertileFarms = 0;
  let farms = 0;
  for (let k = 0; k < worlds.length; k++) {
    const world = villageOf(k);
    const all = [...world.buildings.values()];
    const middle = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });
    const campfire = all.find((b) => b.kind === "campfire");
    assert.ok(fromCentre(world, middle(campfire)) < 1.5);
    const houses = all.filter((b) => b.kind === "house");
    let clustered = 0;
    for (const house of houses) {
      assert.ok(fromCentre(world, middle(house)) < 24, `${world.seed}: house exiled ${fromCentre(world, middle(house))}`);
      if (houses.some((o) => o !== house && Math.hypot(o.x - house.x, o.y - house.y) < 6)) clustered++;
    }
    assert.ok(clustered / houses.length > 0.75, `${world.seed}: only ${clustered} of ${houses.length} houses have neighbours`);
    const roadside = houses.filter((h) => [...footprint({ x: h.x - 2, y: h.y - 2 }, { w: 6, h: 6 })].some(([x, y]) => world.inBounds(x, y) && world.road[world.idx(x, y)] === 2));
    assert.equal(roadside.length, houses.length);
    for (const farm of all.filter((b) => b.kind === "farm")) {
      farms++;
      const soil = [...footprint(farm, farm)].filter(([x, y]) => world.terrainAt(x, y) === TERRAIN.FERTILE).length;
      if (soil >= 5) fertileFarms++;
      assert.ok(fromCentre(world, middle(farm)) < 30);
    }
    const average = (kind) => all.filter((b) => b.kind === kind).reduce((sum, b, _, list) => sum + fromCentre(world, middle(b)) / list.length, 0);
    assert.ok(average("workshop") > average("kitchen"), `${world.seed}: workshop is downtown`);
    assert.ok(average("watchtower") > average("townhall"));
  }
  assert.ok(fertileFarms / farms > 0.85, `${fertileFarms}/${farms} farms on fertile soil`);
});

test("findSite honours near", () => {
  for (const world of worlds.slice(0, 12)) {
    const near = world.landmark("forest");
    const site = world.findSite("house", { near });
    assert.ok(Math.hypot(site.x + 1 - near.x, site.y + 1 - near.y) < 9);
  }
});

test("canPlace explains every refusal", () => {
  const world = cloneOf(villageOf(3));
  const reasonAt = (kind, i) => world.canPlace(kind, i % world.size, Math.floor(i / world.size)).reason;
  const inland = (i) => i % world.size > 4 && i % world.size < 66 && i > world.size * 4 && i < world.size * 66;
  assert.equal(world.canPlace("house", 0, 20).reason, "edge");
  assert.equal(world.canPlace("house", WORLD_SIZE - 1, 20).reason, "edge");
  assert.equal(reasonAt("house", world.terrain.findIndex((t, i) => t === TERRAIN.DEEP && inland(i))), "water");
  assert.equal(world.canPlace("well", world.bridges[0].tiles[0].x, world.bridges[0].tiles[0].y).reason, "water");
  const house = [...world.buildings.values()].find((b) => b.kind === "house");
  assert.equal(world.canPlace("house", house.x, house.y).reason, "occupied");
  assert.equal(world.canPlace("well", Math.floor(house.door.x), Math.floor(house.door.y)).ok, false);
  const seen = new Set();
  for (let i = 0; i < world.terrain.length; i++) for (const kind of ["well", "house"]) seen.add(reasonAt(kind, i));
  for (const reason of ["water", "occupied", "steep", "edge", "road", null]) assert.ok(seen.has(reason), `never saw ${reason}`);
  assert.equal(world.addBuilding({ kind: "house", x: house.x, y: house.y }), null);
});

test("nothing may seal a passage or a doorstep", () => {
  const world = new World({ seed: "corridor", size: 24 });
  world.center = { x: 4.5, y: 12.5 };
  for (let y = 0; y < 24; y++) if (y !== 12) world.setTerrain(12, y, TERRAIN.DEEP);
  assert.equal(world.canPlace("well", 11, 12).reason, "blocks_path");
  assert.equal(world.addNode("tree", 12, 12), null);
  const house = world.addBuilding({ kind: "house", x: 5, y: 5 });
  assert.equal(world.addNode("tree", house.door.x, house.door.y), null);
  assert.ok(world.reachable({ x: 3, y: 3 }, { x: 20, y: 20 }));
  world.setTerrain(12, 12, TERRAIN.SHALLOW);
  assert.equal(world.reachable({ x: 3, y: 3 }, { x: 20, y: 20 }), false);
  assert.equal(world.findPath({ x: 3, y: 3 }, { x: 20, y: 20 }), null);
  assert.equal(world.healConnectivity().length, 1);
  assert.ok(world.findPath({ x: 3, y: 3 }, { x: 20, y: 20 }));
});

test("serialize and hydrate round trip, and the copy behaves identically", () => {
  for (let k = 0; k < worlds.length; k++) {
    const world = cloneOf(villageOf(k));
    const copy = cloneOf(world);
    assert.deepEqual(copy.serialize(), world.serialize());
    assert.deepEqual(copy.walk, world.walk);
    if (k > 5) continue;
    for (const w of [world, copy]) {
      const tree = w.nearestNode("tree", w.center.x, w.center.y);
      w.takeFromNode(tree.id, 5);
      for (let t = 0; t < 400; t++) w.update(1.7, { season: "spring" });
      const site = w.findSite("house");
      w.addBuilding({ kind: "house", ...site });
      w.addNode("berry", w.center.x + 7, w.center.y + 3);
    }
    assert.deepEqual(copy.serialize(), world.serialize());
  }
});

test("snapshot matches the contract", () => {
  const snapshot = JSON.parse(JSON.stringify(villageOf(1).snapshot()));
  for (const key of ["seed", "size", "terrain", "height", "road", "center", "landmarks", "nodes", "buildings", "bridges"]) assert.ok(key in snapshot, key);
  assert.equal(snapshot.terrain.length, WORLD_SIZE ** 2);
  for (const b of snapshot.buildings) for (const key of ["id", "kind", "x", "y", "w", "h", "status", "need", "delivered", "labor", "laborDone", "door", "createdAt"]) assert.ok(key in b, key);
});

test("harvested nodes regrow, spent rocks vanish and changes are reported", () => {
  const world = cloneOf(worlds[4]);
  const tree = [...world.nodes.values()].find((n) => n.kind === "tree" && n.growth === 1);
  const berry = [...world.nodes.values()].find((n) => n.kind === "berry");
  const rock = [...world.nodes.values()].find((n) => n.kind === "rock");
  assert.equal(world.takeFromNode(tree.id, 99), tree.max);
  berry.amount = 0;
  rock.amount = 0;
  const rockTile = { x: rock.x, y: rock.y };
  world.update(1);
  assert.ok(world.dirty.nodes.has(berry.id) && world.dirty.nodes.has(tree.id));
  assert.ok(world.dirty.removedNodes.has(rock.id));
  assert.ok(world.isWalkable(rockTile.x, rockTile.y));
  assert.ok(tree.growth < 0.2);
  for (let t = 0; t < DAY_SECONDS * 4; t += 5) world.update(5);
  assert.equal(tree.amount, tree.max);
  assert.equal(berry.amount, berry.max);
});

test("the land recovers after everything is stripped", () => {
  const world = cloneOf(worlds[5]);
  for (const id of [...world.nodes.keys()]) world.removeNode(id);
  for (let t = 0; t < DAY_SECONDS * 6; t += 10) world.update(10);
  for (const kind of Object.keys(NODE_KINDS)) assert.ok([...world.nodes.values()].filter((n) => n.kind === kind).length > 10, kind);
});

test("walking wears trails that fade when abandoned", () => {
  const world = cloneOf(worlds[6]);
  const i = world.road.findIndex((r, k) => r === 0 && world.terrain[k] === TERRAIN.GRASS && world.walk[k]);
  const { x, y } = world.tileCentre(i);
  for (let t = 0; t < 10; t++) world.addWear(x, y);
  assert.equal(world.road[i], 0);
  for (let t = 0; t < 20; t++) {
    world.addWear(x, y);
    world.update(1);
  }
  assert.equal(world.road[i], 1);
  assert.ok(world.dirty.tiles.has(i));
  for (let t = 0; t < DAY_SECONDS * 6; t += 20) world.update(20);
  assert.equal(world.road[i], 0);
});

test("divine flooding, raising and planting keep the world consistent", () => {
  const rng = createRng(77);
  for (let k = 0; k < 16; k++) {
    const world = cloneOf(villageOf(k));
    for (let act = 0; act < 60; act++) {
      const cx = rng.int(0, 71);
      const cy = rng.int(0, 71);
      const r = rng.int(1, 4);
      const mode = rng.int(0, 5);
      for (let y = cy - r; y <= cy + r; y++) {
        for (let x = cx - r; x <= cx + r; x++) {
          if (mode === 0) world.setTerrain(x, y, TERRAIN.DEEP);
          else if (mode === 1) world.setTerrain(x, y, rng.int(1, 6));
          else if (mode === 2) world.setHeight(x, y, rng.range(-2, 5));
          else if (mode === 3) world.addNode(rng.pick(Object.keys(NODE_KINDS)), x, y);
          else if (mode === 4 && world.nodeAt(x, y)) world.removeNode(world.nodeAt(x, y).id);
          else if (mode === 5) world.addBuilding({ kind: rng.pick(BUILDING_KINDS), x, y });
        }
      }
    }
    assertConsistent(world);
    for (const mark of world.landmarks) assert.ok(world.isWalkable(mark.x, mark.y));
    const mask = world.walk.slice();
    world.refreshAll();
    assert.deepEqual(world.walk, mask);
    assert.deepEqual(cloneOf(world).serialize(), world.serialize());
    const patch = world.drainDirty();
    for (const id of patch.removedBuildings ?? []) assert.ok(!world.buildings.has(id));
    assert.ok(patch.tiles.length > 0);
    assert.deepEqual(world.drainDirty(), {});
  }
});

test("raising the ground under a house leaves it standing on a level floor", () => {
  const world = cloneOf(villageOf(1));
  const house = [...world.buildings.values()].find((b) => b.kind === "house");
  const before = world.height[world.idx(house.x, house.y)];
  for (const [x, y] of footprint(house, house)) world.setHeight(x, y, world.height[world.idx(x, y)] + 0.8 + (x - house.x) * 0.2);
  world.update(0.1);
  const levels = new Set([...footprint(house, house)].map(([x, y]) => world.height[world.idx(x, y)]));
  assert.equal(levels.size, 1);
  assert.ok(Math.abs([...levels][0] - before - 0.9) < 0.01);
  assert.ok(world.buildings.has(house.id));
});

test("flooding a house removes it and reports the loss", () => {
  const world = cloneOf(villageOf(0));
  const house = [...world.buildings.values()].find((b) => b.kind === "house");
  const lost = world.setTerrain(house.x, house.y, TERRAIN.DEEP);
  assert.deepEqual(lost.removedBuildings, [house.id]);
  assert.ok(world.dirty.removedBuildings.has(house.id));
  assert.ok(world.isWalkable(house.x + 1, house.y + 1));
});
