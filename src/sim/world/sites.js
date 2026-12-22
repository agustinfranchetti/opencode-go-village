import { BUILDINGS, TERRAIN } from "../../shared/content.js";
import { clamp, hash2 } from "./noise.js";

const EDGE_MARGIN = 2;
const PLAZA_RADIUS = 2.6;
const PLAZA_KINDS = new Set(["campfire", "well", "statue"]);
const CENTER_RING = { campfire: 0, statue: 3.6, well: 4, market: 5.5, storehouse: 6, kitchen: 6.5, townhall: 7, tavern: 7.5, school: 10 };
const SOFT_GROUND = new Set([TERRAIN.GRASS, TERRAIN.FERTILE]);

export const isSolid = (kind) => !BUILDINGS[kind]?.walkable;

function* ringTiles(tx, ty, w, h) {
  for (let x = tx - 1; x <= tx + w; x++) yield [x, ty - 1];
  for (let y = ty; y <= ty + h; y++) yield [tx + w, y];
  for (let x = tx + w - 1; x >= tx - 1; x--) yield [x, ty + h];
  for (let y = ty + h - 1; y >= ty; y--) yield [tx - 1, y];
}

function* sideTiles(tx, ty, w, h) {
  for (let x = tx; x < tx + w; x++) {
    yield [x, ty + h];
    yield [x, ty - 1];
  }
  for (let y = ty; y < ty + h; y++) {
    yield [tx + w, y];
    yield [tx - 1, y];
  }
}

export function pickDoor(world, { x, y, w, h }) {
  const { size, road } = world;
  let best = null;
  let bestScore = -Infinity;
  const { labels, main } = world.clearings();
  for (const [dx, dy] of sideTiles(x, y, w, h)) {
    if (!world.inBounds(dx, dy)) continue;
    const i = dy * size + dx;
    if (!world.isClear(i)) continue;
    const offCentre = Math.abs(dx - (x + (w - 1) / 2)) * (dy < y || dy >= y + h ? 1 : 0) + Math.abs(dy - (y + (h - 1) / 2)) * (dx < x || dx >= x + w ? 1 : 0);
    const score =
      (labels[i] === main ? 100 : 0) +
      (road[i] === 2 ? 5 : 0) -
      Math.min(world.roadDistance()[i], 8) * 1.2 -
      Math.hypot(dx + 0.5 - world.center.x, dy + 0.5 - world.center.y) * 0.45 -
      offCentre * 0.8;
    if (score > bestScore) {
      bestScore = score;
      best = { x: dx + 0.5, y: dy + 0.5 };
    }
  }
  return best;
}

function checkGround(world, kind, tx, ty) {
  const def = BUILDINGS[kind];
  const { size, terrain, road, height, buildingGrid, nodeGrid, nodes, buildings } = world;
  const { w, h } = def;
  if (tx < EDGE_MARGIN || ty < EDGE_MARGIN || tx + w > size - EDGE_MARGIN || ty + h > size - EDGE_MARGIN) return "edge";
  let low = Infinity;
  let high = -Infinity;
  let reason = null;
  for (let y = ty; y < ty + h; y++) {
    for (let x = tx; x < tx + w; x++) {
      const i = y * size + x;
      if (terrain[i] <= TERRAIN.SHALLOW) return "water";
      if (buildingGrid[i] || nodes.get(nodeGrid[i])?.amount >= 1 || world.isDoor(x, y)) reason ??= "occupied";
      if (road[i] === 2) reason ??= "road";
      low = Math.min(low, height[i]);
      high = Math.max(high, height[i]);
    }
  }
  if (reason) return reason;
  const solid = isSolid(kind);
  let ringLow = low;
  let ringHigh = high;
  for (const [x, y] of ringTiles(tx, ty, w, h)) {
    const i = y * size + x;
    const neighbour = buildings.get(buildingGrid[i]);
    if (neighbour && (solid || isSolid(neighbour.kind))) return "occupied";
    if (terrain[i] <= TERRAIN.SHALLOW) continue;
    ringLow = Math.min(ringLow, height[i]);
    ringHigh = Math.max(ringHigh, height[i]);
  }
  const span = Math.max(w, h);
  if (high - low > 0.25 + span * 0.3 || ringHigh - ringLow > 0.9 + span * 0.3) return "steep";
  return null;
}

function checkAccess(world, kind, tx, ty) {
  const { w, h } = BUILDINGS[kind];
  if (![...sideTiles(tx, ty, w, h)].some(([x, y]) => world.isClear(y * world.size + x))) return false;
  const footprint = [];
  for (let y = ty; y < ty + h; y++) for (let x = tx; x < tx + w; x++) footprint.push(y * world.size + x);
  return !splits(world, footprint, ringOf(world, tx, ty, w, h));
}

export function splits(world, footprint, ring) {
  let gaps = 0;
  for (let k = 0; k < ring.length; k++) if (world.isClear(ring[k]) && !world.isClear(ring[(k + 1) % ring.length])) gaps++;
  if (gaps <= 1) return false;
  const { labels } = world.clearings();
  const groups = new Map();
  for (const i of ring) {
    if (!labels[i]) continue;
    if (!groups.has(labels[i])) groups.set(labels[i], []);
    groups.get(labels[i]).push(i);
  }
  const blocked = new Set(footprint);
  for (const members of groups.values()) if (members.length > 1 && !world.stayConnected(members, blocked)) return true;
  return false;
}

export function ringOf(world, tx, ty, w = 1, h = 1) {
  const ring = [];
  for (const [x, y] of ringTiles(tx, ty, w, h)) if (world.inBounds(x, y)) ring.push(y * world.size + x);
  return ring;
}

export function canPlace(world, kind, tx, ty) {
  if (!BUILDINGS[kind]) return { ok: false, reason: "unknown" };
  const x = Math.floor(tx);
  const y = Math.floor(ty);
  const reason = checkGround(world, kind, x, y) ?? (checkAccess(world, kind, x, y) ? null : "blocks_path");
  return { ok: !reason, reason };
}

function surveyNeighbours(world, cx, cy) {
  const near = { houses: 0, houseCrowd: 0, farms: 0, industry: 0, kin: [], closest: Infinity };
  for (const b of world.buildings.values()) {
    const d = Math.hypot(b.x + b.w / 2 - cx, b.y + b.h / 2 - cy);
    near.closest = Math.min(near.closest, d);
    if (b.kind === "house") {
      if (d < 5.2) near.houses++;
      if (d < 7) near.houseCrowd++;
    }
    if (b.kind === "farm" && d < 5) near.farms++;
    if (BUILDINGS[b.kind]?.zone === "industry" && d < 6) near.industry++;
    near.kin.push([b, d]);
  }
  return near;
}

const roadside = (distance) => (distance <= 1 ? 3 : distance <= 2 ? 3.6 : distance <= 3 ? 1.6 : -0.45 * Math.min(distance - 3, 12));
const outside = (d, min, max) => (d < min ? min - d : d > max ? d - max : 0);

function scoreSite(world, kind, tx, ty, anchor) {
  const def = BUILDINGS[kind];
  const { size, terrain, height, center } = world;
  const { w, h } = def;
  const cx = tx + w / 2;
  const cy = ty + h / 2;
  const fromCenter = Math.hypot(cx - center.x, cy - center.y);
  const roadDist = world.roadDistance();
  const waterDist = world.waterDistance();
  let road = Infinity;
  let water = Infinity;
  let fertile = 0;
  let barren = 0;
  let elevation = 0;
  for (let y = ty; y < ty + h; y++) {
    for (let x = tx; x < tx + w; x++) {
      const i = y * size + x;
      road = Math.min(road, roadDist[i]);
      water = Math.min(water, waterDist[i]);
      elevation += height[i] / (w * h);
      if (terrain[i] === TERRAIN.FERTILE) fertile += 1 / (w * h);
      else if (!SOFT_GROUND.has(terrain[i])) barren += 1 / (w * h);
    }
  }
  const near = surveyNeighbours(world, cx, cy);
  let score = hash2(world.noiseSeed, tx * 7 + w, ty * 13 + h) * 0.8;
  if (!PLAZA_KINDS.has(kind) && fromCenter - Math.max(w, h) / 2 < PLAZA_RADIUS) score -= 25;
  if (water < 2 && def.zone !== "scenic") score -= 2;
  const distanceCost = (min, max, weight) => (anchor ? 0 : outside(fromCenter, min, max) * weight);

  if (def.zone === "center") {
    const ideal = CENTER_RING[kind] ?? 7;
    score -= anchor ? 0 : Math.abs(fromCenter - ideal) * (kind === "campfire" ? 4 : 0.9);
    if (kind !== "campfire") score += roadside(road) - barren * 2;
  } else if (def.zone === "residential") {
    score += roadside(road) - distanceCost(6, 11, 0.55) - barren * 1.5 - near.industry * 1.5 - near.farms * 0.6;
    score += Math.min(near.houses, 3) * 0.7 - Math.max(0, near.houseCrowd - 5) * 1.1;
    if (kind === "house") {
      if (!near.houses && near.kin.some(([b]) => b.kind === "house")) score -= anchor ? 0 : 3;
      for (const [b, d] of near.kin) {
        if (b.kind === "house" && d < 5 && (b.x === tx || b.y === ty)) {
          score += 0.9;
          break;
        }
      }
    }
  } else if (def.zone === "fertile") {
    score += fertile * 7 - barren * 9 - distanceCost(9, 17, 0.7) - Math.max(0, Math.min(road, 12) - 3) * 0.3;
    score += water > 1.5 && water < 7 ? 1 : 0;
    score -= (near.houses + (near.closest < 3.4 ? 1 : 0)) * 0.7;
    for (const [b, d] of near.kin) {
      if (b.kind !== "farm" || d > 4) continue;
      score += (b.x === tx || b.y === ty) && d <= 3.05 ? 2.2 : -0.8;
    }
    score -= Math.max(0, near.farms - 3) * 1.4;
  } else if (def.zone === "industry") {
    const rough = roughNearby(world, cx, cy);
    score += Math.min(rough, 12) * 0.25 + roadside(road) * 0.6 - distanceCost(11, 18, 0.7) - near.houses * 1.6 + Math.min(near.industry, 2) * 0.7;
  } else if (def.zone === "scenic") {
    const rise = elevation - world.meanHeight(tx, ty, 5);
    score += clamp(rise, -0.5, 1.2) * 4 + clamp(elevation - 0.9, -0.5, 1.5) * 1.5 + (water < 6 ? 2.5 - water * 0.2 : 0);
    score -= distanceCost(9, 19, 0.6) + near.houses * 0.5 + Math.max(0, Math.min(road, 15) - 5) * 0.2;
    for (const [b, d] of near.kin) if (BUILDINGS[b.kind]?.zone === "scenic" && d < 9) score -= 2.5;
  } else {
    const rise = elevation - world.meanHeight(tx, ty, 6);
    score += clamp(rise, -0.5, 1.5) * 4 + elevation - distanceCost(15, 23, 0.8);
    for (const [b, d] of near.kin) if (b.kind === kind && d < 16) score -= (16 - d) * 0.5;
  }
  if (anchor) score -= Math.max(0, Math.hypot(cx - anchor.x, cy - anchor.y) - 2) * 1.3;
  return score;
}

function roughNearby(world, cx, cy) {
  const { size, terrain } = world;
  let rough = 0;
  for (let y = Math.max(0, (cy | 0) - 4); y <= Math.min(size - 1, (cy | 0) + 4); y++) {
    for (let x = Math.max(0, (cx | 0) - 4); x <= Math.min(size - 1, (cx | 0) + 4); x++) {
      const t = terrain[y * size + x];
      if (t === TERRAIN.FOREST || t === TERRAIN.ROCK) rough++;
    }
  }
  return rough;
}

export function findSite(world, kind, { near = null } = {}) {
  const def = BUILDINGS[kind];
  if (!def) return null;
  const { size, center } = world;
  const anchor = near && Math.hypot(near.x - center.x, near.y - center.y) > PLAZA_RADIUS ? near : null;
  const candidates = [];
  for (let ty = EDGE_MARGIN; ty <= size - EDGE_MARGIN - def.h; ty++) {
    for (let tx = EDGE_MARGIN; tx <= size - EDGE_MARGIN - def.w; tx++) {
      if (checkGround(world, kind, tx, ty)) continue;
      candidates.push({ x: tx, y: ty, score: scoreSite(world, kind, tx, ty, anchor) });
    }
  }
  candidates.sort((a, b) => b.score - a.score || a.y - b.y || a.x - b.x);
  const component = world.componentNear(near ?? center);
  for (const { x, y } of candidates) {
    if (checkAccess(world, kind, x, y) && touchesComponent(world, x, y, def, component)) return { x, y };
  }
  return null;
}

function touchesComponent(world, tx, ty, { w, h }, component) {
  const main = world.mainComponent();
  let reachable = false;
  for (const [x, y] of sideTiles(tx, ty, w, h)) {
    const i = y * world.size + x;
    if (!world.isClear(i)) continue;
    if (world.componentOf(i) === component) reachable = true;
    else if (world.componentOf(i) === main) return false;
  }
  return reachable;
}
