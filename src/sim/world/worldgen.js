import { TERRAIN, WORLD_SIZE } from "../../shared/content.js";
import { createRng, hashSeed } from "../../shared/rng.js";
import { clamp, createNoise, distanceField, hash2, lerp, smoothstep } from "./noise.js";
import { DEEP_BELOW, World } from "./World.js";

const PLAIN_LEVEL = 0.85;
const PEAK = 4;
const ORIENTATIONS = [
  (x, y) => [x, y],
  (x, y) => [1 - x, y],
  (x, y) => [x, 1 - y],
  (x, y) => [1 - x, 1 - y],
  (x, y) => [y, x],
  (x, y) => [1 - y, x],
  (x, y) => [y, 1 - x],
  (x, y) => [1 - y, 1 - x],
];

export function generateWorld({ seed, size = WORLD_SIZE } = {}) {
  const world = new World({ seed: seed ?? "village", size });
  const rng = createRng(hashSeed(`${world.seed}:terrain`));
  const ctx = { world, rng, size, noise: createNoise(hashSeed(`${world.seed}:noise`)) };
  planLayout(ctx);
  shapeTerrain(ctx);
  paintTerrain(ctx);
  world.refreshAll();
  spanRivers(ctx);
  placeLandmarks(ctx);
  layRoads(ctx);
  scatterNodes(ctx);
  openPockets(world);
  for (let round = 0; round < 4; round++) {
    guaranteeResources(ctx);
    openPockets(world);
  }
  world.settleLandmarks();
  for (const node of world.nodes.values()) world.initialNodes[node.kind]++;
  world.drainDirty();
  return world;
}

function planLayout(ctx) {
  const { rng, size } = ctx;
  const orient = rng.pick(ORIENTATIONS);
  const side = rng.chance(0.5) ? 1 : -1;
  const cx = 36 + rng.range(-2, 2);
  const cy = 34 + rng.range(-1.5, 1.5);
  const waterKind = rng.pick(["bay", "bay", "coast", "lake", "lake"]);
  const riverGap = rng.range(12.5, 15.5);
  const mouthX = clamp(cx + side * rng.range(4, 17), 14, 58);
  const lake = { x: clamp(cx + side * rng.range(3, 12), 20, 52), y: rng.range(57, 60), rx: rng.range(10, 14), ry: rng.range(7, 9) };
  const mouth = waterKind === "lake" ? [lake.x, lake.y] : [mouthX, 70];
  const sourceX = clamp(cx + side * rng.range(-8, 22), 8, 64);
  const meander = rng.range(2, 4.5) * (rng.chance(0.5) ? 1 : -1);
  const courseControl = [
    [sourceX, -6],
    [sourceX + meander, 6],
    [lerp(sourceX, cx + side * riverGap, 0.55) - meander, 17],
    [cx + side * riverGap, 28],
    [cx + side * (riverGap + rng.range(0, 3)), 38],
    [lerp(cx + side * riverGap, mouth[0], 0.55) + meander * 0.4, 50],
    mouth,
  ];
  const outlet = waterKind === "lake" ? [mouth, [lake.x + side * rng.range(4, 10), 66], [lake.x + side * rng.range(6, 14), 80]] : null;
  const peaks = [];
  for (let k = 0; k < 3; k++) peaks.push({ x: rng.range(6, 66), y: rng.range(3, 13), r: rng.range(5, 8.5), h: rng.range(0.9, 1.9) });
  peaks.push({ x: cx - side * rng.range(25, 31), y: rng.range(18, 44), r: rng.range(5, 8), h: rng.range(0.8, 1.6) });
  if (rng.chance(0.6)) peaks.push({ x: cx + side * rng.range(25, 31), y: rng.range(20, 42), r: rng.range(5, 7), h: rng.range(0.7, 1.3) });
  const course = sampleCurve(courseControl);
  const drain = outlet ? sampleCurve(outlet, course.length) : [];
  const canonical = (tx, ty) => {
    const [u, v] = orient((tx + 0.5) / size, (ty + 0.5) / size);
    return [u * 72, v * 72];
  };
  Object.assign(ctx, { side, cx, cy, waterKind, mouthX, lake, course, drain, peaks, canonical, bayDepth: rng.range(9, 12), bayBulge: rng.range(5, 9), bayWidth: rng.range(9, 14) });
  let nearest = Infinity;
  for (let ty = 0; ty < size; ty++) {
    for (let tx = 0; tx < size; tx++) {
      const [x, y] = canonical(tx, ty);
      const d = Math.hypot(x - cx, y - cy);
      if (d >= nearest) continue;
      nearest = d;
      ctx.world.center = { x: tx + 0.5, y: ty + 0.5 };
    }
  }
}

function sampleCurve(points, offset = 0) {
  const samples = [];
  const at = (k) => points[clamp(k, 0, points.length - 1)];
  for (let k = 0; k < points.length - 1; k++) {
    const [p0, p1, p2, p3] = [at(k - 1), at(k), at(k + 1), at(k + 2)];
    for (let s = 0; s < 14; s++) {
      const t = s / 14;
      const blend = (a) => 0.5 * (2 * p1[a] + (p2[a] - p0[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t * t + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t ** 3);
      samples.push([blend(0), blend(1)]);
    }
  }
  samples.push(points[points.length - 1]);
  const total = samples.length + offset;
  return samples.map(([x, y], k) => [x, y, (k + offset) / total]);
}

function nearestOnCourse(course, x, y) {
  let best = Infinity;
  let along = 0;
  for (let k = 0; k < course.length - 1; k++) {
    const [ax, ay, at] = course[k];
    const [bx, by, bt] = course[k + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    const d = Math.hypot(x - ax - dx * t, y - ay - dy * t);
    if (d >= best) continue;
    best = d;
    along = lerp(at, bt, t);
  }
  return [best, along];
}

function openWater(ctx, x, y) {
  const { waterKind, lake, bayDepth, bayBulge, bayWidth, mouthX, noise } = ctx;
  const wobble = noise.fbm(x / 13 + 40, y / 13, 2) * 3.4;
  if (waterKind === "lake") {
    const dx = (x - lake.x) / lake.rx;
    const dy = (y - lake.y) / lake.ry;
    return (1 - Math.hypot(dx, dy)) * Math.min(lake.rx, lake.ry) + wobble * 0.8;
  }
  const bulge = waterKind === "bay" ? bayBulge * Math.exp(-(((x - mouthX) / bayWidth) ** 2)) : bayBulge * 0.3;
  return y - (72 - bayDepth - bulge) + wobble;
}

function shapeTerrain(ctx) {
  const { world, size, noise, cx, cy, side, course, drain, peaks, canonical } = ctx;
  const n = size * size;
  const raw = new Float32Array(n);
  const depth = new Float32Array(n);
  ctx.big = new Float32Array(n);
  ctx.river = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const [x, y] = canonical(i % size, Math.floor(i / size));
    const warpX = x + noise.fbm(x / 16, y / 16 + 90, 2) * 5;
    const warpY = y + noise.fbm(x / 16 + 70, y / 16, 2) * 5;
    const north = smoothstep(23, 6, warpY);
    const flank = smoothstep(18, 31, (cx - warpX) * side) * smoothstep(56, 42, y);
    const farFlank = smoothstep(22, 32, (warpX - cx) * side) * smoothstep(52, 38, y) * 0.7;
    const hills = clamp(Math.max(north, flank * 0.8, farFlank) + noise.fbm(x / 20 + 11, y / 20 + 5, 2) * 0.25 * Math.max(north, flank), 0, 1);
    const ridge = 1 - Math.abs(noise.fbm(x / 15 + 7, y / 15 + 31, 3));
    let h = PLAIN_LEVEL + 0.12 + noise.fbm(x / 18, y / 18, 3) * 0.55;
    h += hills * (0.55 + 1.35 * ridge ** 2);
    for (const p of peaks) h += p.h * Math.exp(-(((warpX - p.x) / p.r) ** 2 + ((warpY - p.y) / p.r) ** 2)) * smoothstep(0.1, 0.5, hills);
    const plain = 1 - smoothstep(10, 19, Math.hypot(warpX - cx, (warpY - cy) * 1.05));
    const meadow = PLAIN_LEVEL + noise.fbm(x / 14 + 3, y / 14 + 60, 2) * 0.22;
    h = lerp(h, meadow, plain);
    const jitterX = x + noise.noise(x / 6 + 20, y / 6) * 1.1;
    const jitterY = y + noise.noise(x / 6, y / 6 + 20) * 1.1;
    let [away, along] = nearestOnCourse(course, jitterX, jitterY);
    if (drain.length) {
      const [d2, a2] = nearestOnCourse(drain, jitterX, jitterY);
      if (d2 < away) [away, along] = [d2, a2];
    }
    const width = lerp(0.85, 2.1, smoothstep(0, 0.85, along)) + noise.noise(x / 9 + 55, y / 9) * 0.25;
    const riverDepth = width - away;
    const lakeDepth = openWater(ctx, x, y);
    raw[i] = h;
    ctx.big[i] = lakeDepth;
    ctx.river[i] = away - width;
    depth[i] = Math.max(riverDepth, lakeDepth * 0.75);
  }
  const wet = (i) => depth[i] > 0;
  const shoreDist = distanceField(size, wet);
  const landDist = distanceField(size, (i) => !wet(i));
  for (let i = 0; i < n; i++) {
    if (wet(i)) {
      raw[i] = -Math.min(1.9, 0.06 + 0.25 * landDist[i] ** 1.15);
      continue;
    }
    const beachy = ctx.big[i] > -8 ? 0.17 : 0.3;
    const cap = 0.1 + shoreDist[i] * beachy + Math.max(0, shoreDist[i] - 2) ** 2 * 0.045;
    raw[i] = Math.min(raw[i], cap);
  }
  limitSlope(raw, size, 0.55);
  const blurred = soften(raw, size, wet);
  for (let i = 0; i < n; i++) {
    const h = wet(i) ? raw[i] : clamp(blurred[i], 0.22, PEAK);
    world.height[i] = Math.round(h * 1000) / 1000;
  }
}

function limitSlope(raw, size, steepest) {
  const relax = (i, x, y, dx, dy) => {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= size || ny >= size) return;
    raw[i] = Math.min(raw[i], Math.max(0, raw[ny * size + nx]) + steepest * Math.hypot(dx, dy));
  };
  const sweep = (order, back) => {
    for (const y of order) {
      for (const x of order) {
        const i = y * size + x;
        for (const [dx, dy] of [[-1, 0], [0, -1], [-1, -1], [1, -1]]) relax(i, x, y, dx * back, dy * back);
      }
    }
  };
  const forward = Array.from({ length: size }, (_, k) => k);
  sweep(forward, 1);
  sweep(forward.reverse(), -1);
}

function soften(source, size, wet) {
  let from = source;
  for (let pass = 0; pass < 2; pass++) {
    const to = new Float32Array(from.length);
    for (let i = 0; i < from.length; i++) {
      const x = i % size;
      const y = Math.floor(i / size);
      let sum = from[i] * 2;
      let weight = 2;
      for (const [dx, dy, w] of [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 0.5], [-1, 1, 0.5], [1, -1, 0.5], [-1, -1, 0.5]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const j = ny * size + nx;
        if (wet(j) !== wet(i)) continue;
        sum += from[j] * w;
        weight += w;
      }
      to[i] = sum / weight;
    }
    from = to;
  }
  return from;
}

function paintTerrain(ctx) {
  const { world, size, noise, canonical, cx, cy, big, river } = ctx;
  const { terrain, height } = world;
  ctx.wild = new Float32Array(size * size);
  for (let i = 0; i < terrain.length; i++) terrain[i] = height[i] < 0 ? (height[i] < DEEP_BELOW ? TERRAIN.DEEP : TERRAIN.SHALLOW) : TERRAIN.GRASS;
  sinkIslets(world);
  const waterDist = world.waterDistance();
  for (let i = 0; i < terrain.length; i++) {
    if (terrain[i] <= TERRAIN.SHALLOW) continue;
    const tx = i % size;
    const ty = Math.floor(i / size);
    const [x, y] = canonical(tx, ty);
    const h = height[i];
    const slope = localSlope(world, tx, ty);
    const grain = hash2(world.noiseSeed, tx, ty);
    const patch = noise.fbm(x / 11 + 200, y / 11, 2);
    const fromCentre = Math.hypot(x - cx, y - cy);
    const wild = noise.fbm(x / 13 + 120, y / 13 + 44, 3) + smoothstep(12, 24, fromCentre) * 0.5 - smoothstep(15, 7, fromCentre) * 0.7 - 0.2;
    const clearing = noise.fbm(x / 6 + 310, y / 6, 2);
    ctx.wild[i] = wild;
    const beach = 1.7 + noise.noise(x / 7 + 9, y / 7) * 1.3;
    if (big[i] > -7 && waterDist[i] < beach + 1 && h < 0.75) terrain[i] = TERRAIN.SAND;
    else if (waterDist[i] < 1.2 && patch > 0.25) terrain[i] = TERRAIN.SAND;
    else if (h > 2.35 + patch * 0.5 || (slope > 0.62 && h > 1.3) || (h > 1.5 && patch < -0.42)) terrain[i] = TERRAIN.ROCK;
    else if (wild > 0.12 && clearing < 0.26) terrain[i] = TERRAIN.FOREST;
    else if (h < 1.25 && slope < 0.3 && fromCentre > 6 && (river[i] < 6 + patch * 5 || patch > 0.3) && grain < 0.97) terrain[i] = TERRAIN.FERTILE;
  }
  despeckle(world);
}

function localSlope(world, tx, ty) {
  const { size, height } = world;
  let most = 0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (world.inBounds(tx + dx, ty + dy)) most = Math.max(most, Math.abs(Math.max(0, height[(ty + dy) * size + tx + dx]) - Math.max(0, height[ty * size + tx])));
  return most;
}

function despeckle(world) {
  const { size, terrain } = world;
  const source = terrain.slice();
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const i = y * size + x;
      if (source[i] <= TERRAIN.SAND) continue;
      const tally = new Map();
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) tally.set(source[i + dy * size + dx], (tally.get(source[i + dy * size + dx]) ?? 0) + 1);
      if ((tally.get(source[i]) ?? 0) >= 2) continue;
      const [winner] = [...tally].filter(([t]) => t > TERRAIN.SAND).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0] ?? [];
      if (winner !== undefined) terrain[i] = winner;
    }
  }
}

function sinkIslets(world) {
  const { terrain, height } = world;
  const { labels, sizes } = world.label((i) => terrain[i] > TERRAIN.SHALLOW);
  for (let i = 0; i < terrain.length; i++) {
    if (!labels[i] || sizes[labels[i]] >= 26) continue;
    terrain[i] = TERRAIN.SHALLOW;
    height[i] = -0.3;
  }
  const ponds = world.label((i) => terrain[i] <= TERRAIN.SHALLOW);
  for (let i = 0; i < terrain.length; i++) {
    if (!ponds.labels[i] || ponds.sizes[ponds.labels[i]] >= 8) continue;
    terrain[i] = TERRAIN.GRASS;
    height[i] = 0.3;
  }
  world.cache = {};
}

function spanRivers(ctx) {
  const { world, size } = ctx;
  const home = world.componentNear(world.center);
  const { labels } = world.components();
  const candidates = world
    .bridgeCandidates({ maxLength: 8 })
    .filter((c) => c.spans > 0.6 && c.tiles.every((t) => ctx.big[t.y * size + t.x] < 0) && (labels[c.a] === home) !== (labels[c.b] === home))
    .map((c) => ({ ...c, d: Math.hypot(c.x - world.center.x, c.y - world.center.y) }))
    .sort((a, b) => a.tiles.length * 1.6 + a.d * 0.35 - (b.tiles.length * 1.6 + b.d * 0.35) || a.a - b.a);
  const chosen = [];
  for (const c of candidates) {
    if (chosen.length >= 3) break;
    if (chosen.some((o) => Math.hypot(o.x - c.x, o.y - c.y) < 15)) continue;
    chosen.push(c);
  }
  for (const c of chosen) world.addBridge(c.tiles, c.axis);
  world.healConnectivity({ minTiles: 1, maxLength: 30 });
  absorbStrandedLand(world);
}

function absorbStrandedLand(world) {
  const { labels, main } = world.components();
  for (let i = 0; i < world.terrain.length; i++) {
    if (!labels[i] || labels[i] === main) continue;
    world.terrain[i] = TERRAIN.SHALLOW;
    world.height[i] = -0.3;
  }
  world.refreshAll();
}

function placeLandmarks(ctx) {
  const { world, size, big } = ctx;
  const { center, terrain, height } = world;
  const best = (score) => {
    let winner = -1;
    let top = -Infinity;
    for (let i = 0; i < terrain.length; i++) {
      if (!world.walk[i] || terrain[i] <= TERRAIN.SHALLOW) continue;
      const x = i % size;
      const y = Math.floor(i / size);
      if (x < 2 || y < 2 || x > size - 3 || y > size - 3) continue;
      const s = score(i, Math.hypot(x + 0.5 - center.x, y + 0.5 - center.y));
      if (s > top) {
        top = s;
        winner = i;
      }
    }
    return world.tileCentre(winner);
  };
  const count = (i, type, r) => {
    const x = i % size;
    const y = Math.floor(i / size);
    let total = 0;
    for (let ty = y - r; ty <= y + r; ty++) for (let tx = x - r; tx <= x + r; tx++) if (world.terrainAt(tx, ty) === type) total++;
    return total;
  };
  const waterDist = world.waterDistance();
  const sandy = (i) => (terrain[i] === TERRAIN.SAND ? 1 : 0);
  const beach = best((i, d) => sandy(i) * 20 + count(i, TERRAIN.SAND, 2) - Math.abs(waterDist[i] - 1.5) * 2 - d * 0.15 + (big[i] > -5 ? 8 : 0));
  const lake = best((i, d) => (waterDist[i] <= 1 ? 30 : 0) + (big[i] > -3 ? 20 : big[i]) - d * 0.3 + Math.min(8, Math.hypot((i % size) + 0.5 - beach.x, Math.floor(i / size) + 0.5 - beach.y)) * 1.2);
  world.landmarks = [
    { id: "center", ...center },
    { id: "lake", ...lake },
    { id: "forest", ...best((i, d) => count(i, TERRAIN.FOREST, 3) * 0.6 + (terrain[i] === TERRAIN.FOREST ? 4 : 0) - d * 0.7) },
    { id: "hill", ...best((i, d) => height[i] * 9 - Math.max(0, d - 14) * 0.45) },
    { id: "beach", ...beach },
  ];
}

function layRoads(ctx) {
  const { world, size, noise } = ctx;
  const { center, bridges } = world;
  const cx = Math.floor(center.x);
  const cy = Math.floor(center.y);
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) if (Math.round(Math.hypot(dx, dy)) === 2) world.pave((cy + dy) * size + cx + dx);
  const waterDist = world.waterDistance();
  const detour = (i) => {
    const x = i % size;
    const y = Math.floor(i / size);
    const plaza = Math.hypot(x - cx, y - cy) < 1.6 ? 8 : 0;
    return plaza + (noise.noise(x / 5 + 400, y / 5) + 1) * 0.55 + Math.max(0, 2.5 - waterDist[i]) * 0.5;
  };
  const rim = (toward) => {
    const a = Math.atan2(toward.y - center.y, toward.x - center.x);
    return { x: center.x + Math.cos(a) * 2, y: center.y + Math.sin(a) * 2 };
  };
  const exits = mapExits(world);
  const main = [...bridges].sort((a, b) => Math.hypot(a.from.x - center.x, a.from.y - center.y) - Math.hypot(b.from.x - center.x, b.from.y - center.y))[0];
  const homeBank = world.banks().labels[world.tileAt(center.x, center.y)];
  const farExits = exits.filter((e) => world.banks().labels[e.i] !== homeBank);
  const homeExits = exits.filter((e) => world.banks().labels[e.i] === homeBank);
  const straight = (e, from) => Math.hypot(e.x - from.x, e.y - from.y);
  if (main) {
    const nearEnd = world.banks().labels[world.tileAt(main.from.x, main.from.y)] === homeBank ? main.from : main.to;
    world.connectRoad(rim(nearEnd), nearEnd, { detour });
    const farEnd = nearEnd === main.from ? main.to : main.from;
    const out = farExits.sort((a, b) => straight(a, farEnd) + a.climb * 6 - straight(b, farEnd) - b.climb * 6)[0];
    if (out) world.connectRoad(farEnd, out, { detour });
  }
  const opposite = main ? { x: 2 * center.x - main.x, y: 2 * center.y - main.y } : center;
  const home = homeExits.sort((a, b) => straight(a, opposite) + a.climb * 9 - straight(b, opposite) - b.climb * 9)[0];
  if (home) world.connectRoad(rim(home), home, { detour });
  const third = homeExits.filter((e) => home && straight(e, home) > 25 && (!main || straight(e, main) > 25)).sort((a, b) => straight(a, center) + a.climb * 6 - straight(b, center) - b.climb * 6)[0];
  if (third) world.connectRoad(rim(third), third, { detour });
  for (const id of ["beach", "forest", "hill"]) {
    const mark = world.landmark(id);
    world.connectRoad(rim(mark), mark, { kind: 1, detour });
  }
  for (const b of bridges.filter((other) => other !== main)) {
    world.connectRoad(center, b.from, { kind: 1, detour });
    world.connectRoad(b.to, main ? main.to : center, { kind: 1, detour });
  }
}

function mapExits(world) {
  const { size, height, walk } = world;
  const exits = [];
  const consider = (tx, ty) => {
    const i = ty * size + tx;
    if (walk[i]) exits.push({ i, x: tx + 0.5, y: ty + 0.5, climb: height[i] });
  };
  for (let k = 6; k < size - 6; k += 2) {
    consider(k, 0);
    consider(k, size - 1);
    consider(0, k);
    consider(size - 1, k);
  }
  return exits;
}

function scatterNodes(ctx) {
  const { world, size, noise, canonical, wild } = ctx;
  const { terrain, height, road, center } = world;
  const seed = world.noiseSeed;
  const plantable = (i) => terrain[i] > TERRAIN.SHALLOW && road[i] !== 2 && !world.nodeGrid[i];
  const roll = (salt, tx, ty) => hash2(seed + salt, tx, ty);
  for (let i = 0; i < terrain.length; i++) {
    if (!plantable(i)) continue;
    const tx = i % size;
    const ty = Math.floor(i / size);
    const [x, y] = canonical(tx, ty);
    const fromCentre = Math.hypot(tx + 0.5 - center.x, ty + 0.5 - center.y);
    const t = terrain[i];
    const edge = forestEdge(world, tx, ty);
    const thicket = noise.noise(x / 5 + 500, y / 5);
    const roadside = world.roadDistance()[i] < 1.5 || road[i] === 1;
    let kind = null;
    if (t === TERRAIN.ROCK) {
      if (roll(1, tx, ty) < 0.1 + Math.max(0, thicket) * 0.35) kind = "rock";
      else if (height[i] < 2.8 && roll(2, tx, ty) < 0.07) kind = "tree";
    } else if (edge && fromCentre > 7 && thicket > 0.12 && roll(3, tx, ty) < 0.4) kind = "berry";
    else if (t === TERRAIN.FOREST && roll(4, tx, ty) < 0.3 + clamp(wild[i], 0, 0.7) * 0.3) kind = "tree";
    else if (t === TERRAIN.GRASS && fromCentre > 6 && roll(5, tx, ty) < (fromCentre > 13 ? 0.055 : 0.022)) kind = "tree";
    else if (t === TERRAIN.FERTILE && fromCentre > 8 && roll(6, tx, ty) < 0.018) kind = "tree";
    else if (t === TERRAIN.GRASS && height[i] > 1.3 && roll(7, tx, ty) < 0.03) kind = "rock";
    if (kind && !(roadside && roll(8, tx, ty) < 0.75)) plant(ctx, kind, tx, ty);
  }
}

function plant(ctx, kind, tx, ty, force = true) {
  const { world, rng } = ctx;
  const pine = world.heightAt(tx + 0.5, ty + 0.5) > 1.5 ? 0.85 : 0.2;
  const variant = kind === "tree" ? (rng.chance(pine) ? 1 : rng.pick([0, 0, 2, 3])) : rng.int(0, 3);
  return world.addNode(kind, tx, ty, { variant, growth: kind === "tree" && rng.chance(0.12) ? 0.6 : 1, force });
}

function forestEdge(world, tx, ty) {
  const inside = world.terrainAt(tx, ty) === TERRAIN.FOREST;
  if (!inside && world.terrainAt(tx, ty) !== TERRAIN.GRASS && world.terrainAt(tx, ty) !== TERRAIN.FERTILE) return false;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const t = world.terrainAt(tx + dx, ty + dy);
    if (inside ? t === TERRAIN.GRASS || t === TERRAIN.FERTILE : t === TERRAIN.FOREST) return true;
  }
  return false;
}

function openPockets(world) {
  const { size } = world;
  for (;;) {
    const { labels, main } = world.components();
    let opened = false;
    for (const node of [...world.nodes.values()]) {
      let touchesPocket = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (!world.inBounds(node.x + dx, node.y + dy)) continue;
        const label = labels[(node.y + dy) * size + node.x + dx];
        if (label && label !== main) touchesPocket = true;
      }
      const sealed = !touchesPocket && !standable(world, node, labels, main);
      if (touchesPocket || sealed) {
        world.removeNode(node.id);
        opened = true;
      }
    }
    if (!opened) return;
  }
}

function standable(world, node, labels, main) {
  return world.besideTiles(node).some((i) => labels[i] === main);
}

function guaranteeResources(ctx) {
  const { world, size } = ctx;
  const { center, terrain } = world;
  const goals = [
    { kind: "tree", min: 26, radius: 22, ring: [11, 18], prefers: TERRAIN.FOREST },
    { kind: "berry", min: 12, radius: 20, ring: [9, 16], prefers: TERRAIN.FOREST },
    { kind: "rock", min: 12, radius: 24, ring: [13, 21], prefers: TERRAIN.ROCK },
  ];
  for (const goal of goals) {
    const nearby = () => [...world.nodes.values()].filter((n) => n.kind === goal.kind && Math.hypot(n.x + 0.5 - center.x, n.y + 0.5 - center.y) <= goal.radius).length;
    for (let cluster = 0; cluster < 8 && nearby() < goal.min; cluster++) {
      let spot = -1;
      let top = -Infinity;
      for (let i = 0; i < terrain.length; i++) {
        const x = i % size;
        const y = Math.floor(i / size);
        const d = Math.hypot(x + 0.5 - center.x, y + 0.5 - center.y);
        if (!world.walk[i] || terrain[i] <= TERRAIN.SAND || d < goal.ring[0] || d > goal.ring[1] || world.roadDistance()[i] < 3 || crowded(world, x, y)) continue;
        const score = (terrain[i] === goal.prefers ? 3 : terrain[i] === TERRAIN.FERTILE ? -2 : 0) + world.height[i] * 0.5 + hash2(world.noiseSeed + cluster * 31 + goal.min, x, y) * 2 - (world.waterDistance()[i] < 3 ? 2 : 0);
        if (score > top) {
          top = score;
          spot = i;
        }
      }
      if (spot < 0) break;
      growCluster(ctx, goal, spot, 6);
    }
  }
}

function crowded(world, x, y) {
  let nodes = 0;
  for (let ty = y - 2; ty <= y + 2; ty++) for (let tx = x - 2; tx <= x + 2; tx++) if (world.nodeAt(tx, ty)) nodes++;
  return nodes > 5;
}

function growCluster(ctx, { kind, prefers }, spot, count) {
  const { world, rng, size } = ctx;
  const sx = spot % size;
  const sy = Math.floor(spot / size);
  let placed = 0;
  for (let attempt = 0; attempt < 60 && placed < count; attempt++) {
    const tx = sx + rng.int(-2, 2);
    const ty = sy + rng.int(-2, 2);
    if (!world.inBounds(tx, ty) || world.terrainAt(tx, ty) <= TERRAIN.SAND) continue;
    if ((tx + ty + sx + sy) % 2 || !plant(ctx, kind, tx, ty, false)) continue;
    if (prefers === TERRAIN.ROCK) world.terrain[ty * size + tx] = TERRAIN.ROCK;
    placed++;
  }
}
