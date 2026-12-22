import { DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Quaternion, Euler, Vector3 } from "three";
import { TERRAIN } from "/shared/content.js";
import { createRng } from "/shared/rng.js";
import { env } from "./env.js";
import { crownGeometry, createFoliageMaterials, pineCrown } from "./foliage.js";
import { Kit, MAT } from "./kit.js";
import { createMatte, createMatteDepth, matteUniforms } from "./matte.js";
import { damp, hash2, valueNoise } from "./noise.js";

const BARK = { oak: "#6b4c34", maple: "#5f463a", birch: "#d9d2c4", cherry: "#5a3b36", poplar: "#7d6b52", pine: "#6e4a35" };

function trunk(species, { height, girth, branches, lean = 0.08, seed = 1 }) {
  const kit = new Kit(seed);
  const rng = createRng(seed * 31);
  const color = BARK[species];
  let at = [0, -0.15, 0];
  const steps = 4;
  const spine = [at];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const next = [Math.sin(t * 2.2 + seed) * lean * height * 0.4, height * t, Math.cos(t * 1.7 + seed) * lean * height * 0.4];
    kit.tubeBetween(at, next, girth * (1 - (i - 1) / steps) ** 0.8 + 0.015, girth * (1 - i / steps) ** 0.8 + 0.015, 6, color);
    at = next;
    spine.push(at);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + seed;
    kit.tubeBetween([Math.cos(a) * girth * 1.9, -0.1, Math.sin(a) * girth * 1.9], [Math.cos(a) * girth * 0.3, height * 0.13, Math.sin(a) * girth * 0.3], girth * 0.5, girth * 0.35, 4, color);
  }
  for (let i = 0; i < branches; i++) {
    const t = 0.42 + (0.5 * i) / branches;
    const base = spine[Math.min(steps, Math.floor(t * steps))];
    const a = i * 2.4 + seed;
    const reach = height * rng.range(0.2, 0.34) * (1.25 - t * 0.6);
    const from = [base[0], height * t, base[2]];
    const elbow = [from[0] + Math.cos(a) * reach * 0.6, from[1] + reach * 0.42, from[2] + Math.sin(a) * reach * 0.6];
    const tip = [from[0] + Math.cos(a + 0.3) * reach, from[1] + reach * 0.98, from[2] + Math.sin(a + 0.3) * reach];
    kit.tubeBetween(from, elbow, girth * 0.42, girth * 0.26, 4, color);
    kit.tubeBetween(elbow, tip, girth * 0.26, 0.012, 4, color);
    kit.tubeBetween(elbow, [elbow[0] + Math.cos(a - 0.9) * reach * 0.45, elbow[1] + reach * 0.4, elbow[2] + Math.sin(a - 0.9) * reach * 0.45], girth * 0.18, 0.01, 3, color);
  }
  if (species === "birch") {
    kit.varied = 0;
    for (let i = 0; i < 9; i++) {
      const a = rng.next() * 6.28;
      const y = rng.range(0.15, height * 0.75);
      kit.box(Math.cos(a) * girth * 0.72, y, Math.sin(a) * girth * 0.72, 0.09, 0.03, 0.05, "#3b322c", MAT.plain, { ry: -a + Math.PI / 2 });
    }
  }
  return kit.geometry();
}

const ARCHETYPES = {
  oakA: { species: "oak", tile: "broad", trunk: { height: 2.1, girth: 0.17, branches: 5, seed: 1 }, crown: () => crownGeometry([[0, 2.35, 0, 0.92], [0.72, 1.95, 0.2, 0.66], [-0.62, 2.0, 0.42, 0.64], [-0.15, 2.05, -0.72, 0.66], [0.1, 3.0, 0.05, 0.62]], { density: 21, seed: 5, size: 0.6 }) },
  oakB: { species: "oak", tile: "broad", trunk: { height: 1.8, girth: 0.16, branches: 4, seed: 4, lean: 0.14 }, crown: () => crownGeometry([[0.05, 2.0, 0, 0.84], [0.6, 2.3, -0.3, 0.6], [-0.66, 1.8, 0.1, 0.6], [0.05, 2.65, 0.2, 0.55]], { density: 22, seed: 9, size: 0.6 }) },
  maple: { species: "maple", tile: "broad", trunk: { height: 2.0, girth: 0.14, branches: 5, seed: 2 }, crown: () => crownGeometry([[0, 1.95, 0, 0.9], [0.05, 2.75, 0, 0.7], [-0.4, 1.75, 0.45, 0.55], [0.5, 1.7, -0.3, 0.56]], { density: 22, seed: 14, size: 0.56 }) },
  birch: { species: "birch", tile: "round", trunk: { height: 2.7, girth: 0.085, branches: 6, seed: 3, lean: 0.05 }, crown: () => crownGeometry([[0, 2.95, 0, 0.5], [0.12, 2.4, 0.1, 0.58], [-0.18, 1.95, -0.1, 0.5], [0.22, 1.7, -0.22, 0.38], [0, 3.4, 0, 0.32]], { density: 32, seed: 21, size: 0.46 }) },
  cherry: { species: "cherry", tile: "blossom", trunk: { height: 1.55, girth: 0.14, branches: 6, seed: 6, lean: 0.2 }, crown: () => crownGeometry([[0, 1.95, 0, 0.75], [0.75, 1.7, 0.15, 0.6], [-0.7, 1.75, -0.15, 0.6], [0.05, 1.7, 0.72, 0.52], [0, 1.8, -0.7, 0.52]], { density: 24, seed: 31, size: 0.55, flatten: 0.8 }) },
  poplar: { species: "poplar", tile: "round", trunk: { height: 3.3, girth: 0.11, branches: 4, seed: 7, lean: 0.03 }, crown: () => crownGeometry([[0, 1.35, 0, 0.42], [0.03, 1.95, 0, 0.5], [-0.02, 2.6, 0.02, 0.48], [0.02, 3.2, 0, 0.4], [0, 3.75, 0, 0.27]], { density: 38, seed: 41, size: 0.44 }) },
  pineA: { species: "pine", tile: "needle", trunk: { height: 3.2, girth: 0.13, branches: 0, seed: 8, lean: 0.02 }, crown: () => pineCrown({ height: 3.75, radius: 0.95, layers: 9, seed: 3 }) },
  pineB: { species: "pine", tile: "needle", trunk: { height: 2.5, girth: 0.11, branches: 0, seed: 9, lean: 0.02 }, crown: () => pineCrown({ height: 2.95, radius: 0.85, layers: 7, seed: 8, base: 0.55 }) },
};

function berryBush(seed) {
  const kit = new Kit(seed);
  const rng = createRng(seed + 70);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.3;
    kit.tubeBetween([0, 0, 0], [Math.cos(a) * 0.3, 0.42, Math.sin(a) * 0.3], 0.022, 0.012, 4, "#5c4330");
  }
  const colors = seed % 2 ? ["#d3224a", "#ef4a5c"] : ["#4a3fae", "#7267d8"];
  const berries = 30;
  for (let i = 0; i < berries; i++) {
    const y = 1 - ((i + 0.5) / berries) * 1.15;
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const a = i * 2.39996;
    kit.extra = 0.02 + (i / berries) * 0.96;
    kit.blob(Math.cos(a) * ring * 0.5, 0.36 + y * 0.34, Math.sin(a) * ring * 0.5, 0.052, 0.052, 0.052, rng.pick(colors), MAT.berry, { detail: 0 });
  }
  kit.extra = 0;
  return kit.geometry();
}

function boulder(seed) {
  const kit = new Kit(seed);
  const tones = ["#8d8780", "#9a9288", "#7f7c7b"];
  kit.blob(0, 0.2, 0, 0.42, 0.42, 0.36, tones[seed % 3], MAT.stone, { detail: 2, rough: 0.13, flat: true, seed });
  kit.extra = 0.3;
  kit.blob(0.3, 0.1, 0.22, 0.24, 0.23, 0.21, tones[(seed + 1) % 3], MAT.stone, { detail: 1, rough: 0.12, flat: true, seed: seed + 3 });
  kit.extra = 0.6;
  kit.blob(-0.3, 0.08, 0.2, 0.19, 0.17, 0.18, tones[(seed + 2) % 3], MAT.stone, { detail: 1, rough: 0.12, flat: true, seed: seed + 5 });
  kit.extra = 0.8;
  kit.blob(0.02, 0.5, -0.04, 0.24, 0.2, 0.2, tones[seed % 3], MAT.stone, { detail: 1, rough: 0.13, flat: true, seed: seed + 9 });
  kit.extra = 0;
  return kit.geometry();
}

function stump() {
  const kit = new Kit(5);
  kit.tube(0, -0.1, 0, 0.21, 0.16, 0.34, 9, "#6b4c34", MAT.bark, { cap: false });
  kit.tube(0, 0.225, 0, 0.155, 0.15, 0.015, 9, "#d8b27c", MAT.wood);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.6 + 0.4;
    kit.tubeBetween([Math.cos(a) * 0.32, -0.08, Math.sin(a) * 0.32], [Math.cos(a) * 0.1, 0.12, Math.sin(a) * 0.1], 0.06, 0.05, 4, "#6b4c34");
  }
  kit.tubeBetween([0.34, 0.05, 0.24], [0.5, 0.05, -0.12], 0.045, 0.04, 5, "#7a5a3f");
  return kit.geometry();
}

const matrix = new Matrix4();
const position = new Vector3();
const rotation = new Quaternion();
const euler = new Euler();
const scaleVector = new Vector3();
const HIDDEN = new Matrix4().makeScale(0, 0, 0);

class Batch {
  constructor(parent, layers, capacity) {
    this.parent = parent;
    this.layers = layers;
    this.free = [];
    this.used = 0;
    this.owners = [];
    this.allocate(capacity);
  }

  allocate(capacity) {
    const old = this.meshes;
    const matrices = new InstancedBufferAttribute(new Float32Array(capacity * 16), 16).setUsage(DynamicDrawUsage);
    const life = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
    if (old) {
      matrices.array.set(this.matrices.array);
      life.array.set(this.life.array);
      for (const mesh of old) this.parent.remove(mesh);
    }
    this.capacity = capacity;
    this.matrices = matrices;
    this.life = life;
    this.meshes = this.layers.map(({ geometry, material, depth }) => {
      const own = geometry.clone();
      own.setAttribute("aLife", life);
      const mesh = new InstancedMesh(own, material, 1);
      mesh.instanceMatrix = matrices;
      mesh.count = this.used;
      mesh.customDepthMaterial = depth;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.parent.add(mesh);
      return mesh;
    });
  }

  claim() {
    const slot = this.free.pop() ?? this.used++;
    if (slot >= this.capacity) this.allocate(Math.ceil(this.capacity * 1.6) + 16);
    for (const mesh of this.meshes) mesh.count = this.used;
    return slot;
  }

  release(slot) {
    this.write(slot, HIDDEN, 0, -99, 0, 0);
    this.free.push(slot);
  }

  write(slot, m, tint, shaken, fullness, growth) {
    m.toArray(this.matrices.array, slot * 16);
    this.life.array.set([tint, shaken, fullness, growth], slot * 4);
    this.matrices.needsUpdate = true;
    this.life.needsUpdate = true;
  }

  dispose() {
    for (const mesh of this.meshes) {
      this.parent.remove(mesh);
      mesh.geometry.dispose();
    }
  }
}

export function createNodes(field) {
  const group = new Group();
  const uniforms = matteUniforms();
  const solid = createMatte({ instanced: true, uniforms });
  const solidDepth = createMatteDepth({ instanced: true, uniforms });
  const foliage = {};
  const batches = {};
  const records = new Map();
  const active = new Set();
  let season = "summer";

  const foliageFor = (species, tile) => (foliage[species] ??= createFoliageMaterials(species, tile, species === "bush" ? 0.4 : species === "pine" ? 0.7 : 1));

  for (const [name, a] of Object.entries(ARCHETYPES)) {
    const leaves = foliageFor(a.species, a.tile);
    batches[name] = new Batch(group, [
      { geometry: trunk(a.species, a.trunk), material: solid, depth: solidDepth },
      { geometry: a.crown(), material: leaves.material, depth: leaves.depth },
    ], 96);
  }
  const bushLeaves = foliageFor("bush", "round");
  for (const v of [0, 1]) {
    batches[`berry${v}`] = new Batch(group, [
      { geometry: berryBush(v), material: solid, depth: solidDepth },
      { geometry: crownGeometry([[0, 0.38, 0, 0.42], [0.2, 0.3, 0.12, 0.3], [-0.2, 0.32, -0.1, 0.3]], { density: 95, seed: 50 + v, size: 0.27 }), material: bushLeaves.material, depth: bushLeaves.depth },
    ], 64);
  }
  for (const v of [0, 1, 2]) batches[`rock${v}`] = new Batch(group, [{ geometry: boulder(v + 1), material: solid, depth: solidDepth }], 48);
  batches.stump = new Batch(group, [{ geometry: stump(), material: solid, depth: solidDepth }], 32);

  const speciesFor = (x, y, variant) => {
    const terrain = field.terrain[field.index(x, y)];
    const high = field.tileHeight[field.index(x, y)] > 1.9;
    const grove = valueNoise(x * 0.12 + 33, y * 0.12 + 71);
    const roll = hash2(x * 3 + variant * 101, y * 7 + 5);
    if (terrain === TERRAIN.ROCK || high) return roll < 0.55 ? "pineA" : "pineB";
    if (grove > 0.6) return roll < 0.45 ? "pineA" : roll < 0.75 ? "pineB" : "birch";
    if (terrain === TERRAIN.FOREST) return roll < 0.3 ? "oakA" : roll < 0.52 ? "oakB" : roll < 0.7 ? "maple" : roll < 0.87 ? "birch" : "pineB";
    return roll < 0.26 ? "oakA" : roll < 0.45 ? "cherry" : roll < 0.62 ? "poplar" : roll < 0.8 ? "birch" : "maple";
  };

  const archetype = (node) => {
    if (node.kind === "berry") return `berry${(node.variant ?? 0) % 2}`;
    if (node.kind === "rock") return `rock${Math.floor(hash2(node.x, node.y) * 3)}`;
    return speciesFor(node.x, node.y, node.variant ?? 0);
  };

  const targetScale = (node, r) => {
    const growth = node.growth ?? 1;
    if (node.kind === "rock") return (0.55 + 0.75 * Math.min(1, node.amount / node.max)) * (0.85 + r.tint * 0.45);
    if (node.kind === "berry") return (0.55 + 0.45 * growth) * (0.92 + r.tint * 0.3);
    if (node.amount < 1) return 0;
    return (0.32 + 0.68 * growth) * (0.82 + r.tint * 0.38);
  };

  const place = (r) => {
    const batch = batches[r.batch];
    position.set(r.x, field.gridHeight(r.x, r.y) - (r.kind === "rock" ? 0.08 : 0.04), r.y);
    euler.set(r.fallX * r.tilt, r.turn, r.fallZ * r.tilt);
    rotation.setFromEuler(euler);
    const s = Math.max(0, r.scale);
    scaleVector.set(s, s * (0.93 + r.tint * 0.16), s);
    matrix.compose(position, rotation, scaleVector);
    batch.write(r.slot, matrix, r.tint, r.shaken, r.fullness, r.sink);
    if (r.stumpSlot !== null) {
      const show = r.wantStump ? 1 : 0;
      scaleVector.setScalar(show * (0.85 + r.tint * 0.3));
      matrix.compose(position, rotation.setFromEuler(euler.set(0, r.turn, 0)), scaleVector);
      batches.stump.write(r.stumpSlot, matrix, r.tint, -99, 1, 1);
    }
  };

  const placeStump = (r) => {
    if (r.wantStump && r.stumpSlot === null) r.stumpSlot = batches.stump.claim();
    if (!r.wantStump && r.stumpSlot !== null) {
      batches.stump.release(r.stumpSlot);
      r.stumpSlot = null;
    }
  };

  const upsert = (node, instant) => {
    let r = records.get(node.id);
    const fullness = node.max ? Math.min(1, node.amount / node.max) : 1;
    if (!r) {
      const jx = (hash2(node.x * 13, node.y * 7) - 0.5) * 0.34;
      const jy = (hash2(node.x * 5, node.y * 17) - 0.5) * 0.34;
      r = { id: node.id, kind: node.kind, x: node.x + 0.5 + jx, y: node.y + 0.5 + jy, tint: hash2(node.x * 31, node.y * 57), turn: hash2(node.x, node.y * 3) * 6.283, tilt: 0, fallX: 0, fallZ: 0, shaken: -99, fullness, sink: 1, scale: 0, stumpSlot: null, wantStump: false, dying: false };
      r.batch = archetype(node);
      r.slot = batches[r.batch].claim();
      records.set(node.id, r);
    } else if (node.amount < r.node.amount) r.shaken = env.uTime.value;
    const felled = r.node && r.kind === "tree" && r.node.amount >= 1 && node.amount < 1;
    r.node = node;
    r.fullness = fullness;
    r.goal = targetScale(node, r);
    r.dying = false;
    r.wantStump = r.kind === "tree" && node.amount < 1;
    placeStump(r);
    if (felled) topple(r);
    else if (instant) r.scale = r.goal;
    if (!r.falling && !felled) r.tilt = 0;
    active.add(r);
    if (instant) place(r);
  };

  const topple = (r) => {
    const a = hash2(r.node.x * 9, r.node.y * 11 + Math.floor(env.uTime.value)) * 6.283;
    r.fallX = Math.cos(a) * 1.5;
    r.fallZ = Math.sin(a) * 1.5;
    r.falling = true;
    r.speed = 0.15;
  };

  const remove = (id) => {
    const r = records.get(id);
    if (!r) return;
    records.delete(id);
    r.dying = true;
    r.goal = 0;
    if (r.kind === "tree" && r.scale > 0.4) topple(r);
    r.wantStump = false;
    placeStump(r);
    active.add(r);
  };

  return {
    group,
    records,
    init(nodes) {
      for (const node of nodes) upsert(node, true);
      active.clear();
    },
    upsert: (node) => upsert(node, false),
    remove,
    decorate() {
      const rng = createRng(field.size * 7 + 1);
      const edge = field.size;
      for (let i = 0; i < 420; i++) {
        const side = rng.int(0, 3);
        const along = rng.range(-9, edge + 9);
        const out = rng.range(0.8, 12);
        const x = side === 0 ? along : side === 1 ? along : side === 2 ? -out : edge + out;
        const y = side === 0 ? -out : side === 1 ? edge + out : along;
        const h = field.gridHeight(x, y);
        const normal = field.normalAt(x, y);
        if (h < 0.45 || normal.y < 0.8 || valueNoise(x * 0.2 + 7, y * 0.2 + 3) < 0.42) continue;
        const rock = rng.chance(0.12);
        const node = { id: `edge${i}`, kind: rock ? "rock" : "tree", x: 0, y: 0, amount: 5, max: 5, growth: rng.range(0.6, 1), variant: i };
        const r = { id: node.id, node, kind: node.kind, x, y, tint: rng.next(), turn: rng.next() * 6.28, tilt: 0, fallX: 0, fallZ: 0, shaken: -99, fullness: 1, sink: 1, stumpSlot: null, wantStump: false };
        r.batch = rock ? `rock${i % 3}` : speciesFor(Math.floor(x), Math.floor(y), i);
        r.slot = batches[r.batch].claim();
        r.scale = r.goal = targetScale(node, r);
        place(r);
      }
    },
    shake(id) {
      const r = records.get(id);
      if (!r) return;
      r.shaken = env.uTime.value;
      active.add(r);
    },
    reposition({ x0, y0, x1, y1 }) {
      for (const r of records.values()) if (r.x >= x0 && r.x <= x1 && r.y >= y0 && r.y <= y1) place(r);
    },
    setSeason(name, blend) {
      season = name;
      for (const f of Object.values(foliage)) f.setSeason(season, blend);
    },
    update(dt) {
      for (const r of active) {
        if (r.falling) {
          r.speed += dt * 3.2;
          r.tilt = Math.min(1, r.tilt + r.speed * dt * 1.4);
          if (r.tilt >= 1) {
            r.sink -= dt * 0.9;
            r.scale *= 1 - dt * 0.8;
            if (r.sink <= 0) {
              r.falling = false;
              r.scale = 0;
              r.tilt = 0;
              r.sink = 1;
            }
          }
          place(r);
          if (r.falling) continue;
        }
        r.scale = damp(r.scale, r.goal, 4, dt);
        const settled = Math.abs(r.scale - r.goal) < 0.004;
        if (settled) r.scale = r.goal;
        place(r);
        if (!settled) continue;
        active.delete(r);
        if (r.dying) batches[r.batch].release(r.slot);
      }
    },
    raycast(origin, direction, limit) {
      let best = null;
      for (const r of records.values()) {
        if (r.scale < 0.05 && !r.wantStump) continue;
        const tall = r.kind === "tree" ? (r.wantStump ? 0.4 : 3 * r.scale) : 0.7;
        const wide = r.kind === "tree" ? (r.wantStump ? 0.3 : 0.62 * r.scale) : 0.48;
        const base = field.gridHeight(r.x, r.y);
        const ox = origin.x - r.x;
        const oz = origin.z - r.y;
        const a = direction.x ** 2 + direction.z ** 2;
        const b = ox * direction.x + oz * direction.z;
        const c = ox * ox + oz * oz - wide * wide;
        const disc = b * b - a * c;
        if (disc < 0 || a < 1e-6) continue;
        const near = (-b - Math.sqrt(disc)) / a;
        const far = (-b + Math.sqrt(disc)) / a;
        const enter = Math.max(near, 0);
        const y0 = origin.y + direction.y * enter;
        const y1 = origin.y + direction.y * far;
        if (Math.max(y0, y1) < base || Math.min(y0, y1) > base + tall) continue;
        const t = y0 > base + tall ? (base + tall - origin.y) / direction.y : enter;
        if (t > 0 && t < limit && (!best || t < best.distance)) best = { node: r.node, distance: t };
      }
      return best;
    },
    dispose() {
      for (const batch of Object.values(batches)) batch.dispose();
      for (const f of Object.values(foliage)) {
        f.material.dispose();
        f.depth.dispose();
      }
      solid.dispose();
      solidDepth.dispose();
    },
  };
}
