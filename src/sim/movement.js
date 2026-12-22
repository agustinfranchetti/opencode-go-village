import { BUILDINGS } from "../shared/content.js";

export const WALK_SPEED = 2;
export const RUN_FACTOR = 1.7;
const ARRIVE = 0.12;
const PERSONAL_SPACE = 0.72;
const TURN_RATE = 9;

export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));

export function centreOf(target) {
  if (target.w) return { x: target.x + target.w / 2, y: target.y + target.h / 2 };
  if (target.amount !== undefined) return { x: target.x + 0.5, y: target.y + 0.5 };
  return { x: target.x, y: target.y };
}

export function distanceTo(c, target) {
  if (!target.w) return distance(c, centreOf(target));
  const dx = Math.max(target.x - c.x, 0, c.x - target.x - target.w);
  const dy = Math.max(target.y - c.y, 0, c.y - target.y - target.h);
  return Math.hypot(dx, dy);
}

export function faceToward(c, target, dt = null) {
  const point = centreOf(target);
  const wanted = Math.atan2(point.y - c.y, point.x - c.x);
  if (dt === null) {
    c.facing = wanted;
    return;
  }
  const gap = Math.atan2(Math.sin(wanted - c.facing), Math.cos(wanted - c.facing));
  c.facing += gap * Math.min(1, dt * TURN_RATE);
}

const walkableAt = (world, x, y) => world.isWalkable(Math.floor(x), Math.floor(y));

export function tryMove(world, body, dx, dy) {
  const free = (x, y) => walkableAt(world, x, y);
  const x = body.x + dx;
  const y = body.y + dy;
  if (free(x, y) || !free(body.x, body.y)) {
    body.x = clamp(x, 0.05, world.size - 0.05);
    body.y = clamp(y, 0.05, world.size - 0.05);
    return true;
  }
  if (Math.abs(dx) > 1e-6 && free(x, body.y)) {
    body.x = x;
    return true;
  }
  if (Math.abs(dy) > 1e-6 && free(body.x, y)) {
    body.y = y;
    return true;
  }
  return false;
}

function taken(sim, c, x, y) {
  let crowd = 0;
  for (const other of sim.citizens) {
    if (other === c || !other.alive || other.inside) continue;
    const spot = other.spot ?? other;
    if (Math.abs(spot.x - x) < 0.7 && Math.abs(spot.y - y) < 0.7) crowd++;
  }
  return crowd;
}

function bestSpot(sim, c, tiles, preferredDistance) {
  const { world } = sim;
  const here = world.tileAt(c.x, c.y);
  const component = world.isWalkable(Math.floor(c.x), Math.floor(c.y)) ? world.componentOf(here) : null;
  let best = null;
  let bestScore = Infinity;
  for (const i of tiles) {
    if (component !== null && world.componentOf(i) !== component) continue;
    const spot = world.tileCentre(i);
    const score = distance(c, spot) + taken(sim, c, spot.x, spot.y) * 6 + (preferredDistance ? preferredDistance(spot) : 0);
    if (score < bestScore) {
      bestScore = score;
      best = spot;
    }
  }
  return best;
}

export function spotBeside(sim, c, target) {
  return bestSpot(sim, c, sim.world.besideTiles(target));
}

export function spotInside(sim, c, building, index = 0) {
  const { world } = sim;
  const tiles = [];
  for (let y = building.y; y < building.y + building.h; y++) {
    for (let x = building.x; x < building.x + building.w; x++) if (world.isWalkable(x, y)) tiles.push(world.idx(x, y));
  }
  if (!tiles.length) return spotBeside(sim, c, building);
  return world.tileCentre(tiles[(index * 5 + 2) % tiles.length]);
}

export function spotAround(sim, c, target, { min = 1.2, max = 3.2 } = {}) {
  const { world } = sim;
  const centre = centreOf(target);
  const tiles = [];
  const r = Math.ceil(max);
  for (let ty = Math.floor(centre.y) - r; ty <= Math.floor(centre.y) + r; ty++) {
    for (let tx = Math.floor(centre.x) - r; tx <= Math.floor(centre.x) + r; tx++) {
      const d = Math.hypot(tx + 0.5 - centre.x, ty + 0.5 - centre.y);
      if (d >= min && d <= max && world.isWalkable(tx, ty)) tiles.push(world.idx(tx, ty));
    }
  }
  return bestSpot(sim, c, tiles, (spot) => distance(spot, centre) * 1.5);
}

export function spotFor(sim, c, building) {
  const def = BUILDINGS[building.kind];
  if (def.walkable) return spotInside(sim, c, building, sim.rng.int(0, 20));
  return building.w === 1 ? spotAround(sim, c, building) : spotBeside(sim, c, building);
}

export function setCourse(sim, c, goal, options) {
  const path = sim.world.findPath({ x: c.x, y: c.y }, goal, options);
  c.path = path;
  c.pathAt = 0;
  c.stuckFor = 0;
  return path !== null;
}

export function clearCourse(c) {
  c.path = null;
  c.pathAt = 0;
  c.moving = false;
  c.stuckFor = 0;
}

function paceOf(sim, c, run) {
  const road = sim.world.road[sim.world.tileAt(c.x, c.y)] ?? 0;
  const weather = sim.climate.weather;
  return (
    WALK_SPEED *
    (run ? RUN_FACTOR : 1) *
    (road === 2 ? 1.2 : road === 1 ? 1.08 : 1) *
    (c.needs.energy < 0.15 ? 0.75 : 1) *
    (c.age > 60 ? 0.9 : 1) *
    (c.health < 0.4 ? 0.8 : 1) *
    (weather === "storm" || weather === "snow" ? 0.88 : 1)
  );
}

export function followCourse(sim, c, dt, run = false) {
  if (!c.path) return "stuck";
  let budget = paceOf(sim, c, run) * dt;
  const expected = budget;
  let travelled = 0;
  while (budget > 1e-4) {
    const waypoint = c.path[c.pathAt];
    if (!waypoint) {
      clearCourse(c);
      return "arrived";
    }
    const gap = distance(c, waypoint);
    if (gap < ARRIVE) {
      c.pathAt++;
      continue;
    }
    const stride = Math.min(gap, budget);
    const from = { x: c.x, y: c.y };
    if (!tryMove(sim.world, c, ((waypoint.x - c.x) / gap) * stride, ((waypoint.y - c.y) / gap) * stride)) break;
    travelled += distance(from, c);
    faceToward(c, waypoint, dt);
    budget -= stride;
  }
  c.moving = true;
  sim.world.addWear(c.x, c.y);
  const last = c.pathAt >= c.path.length - 1 ? c.path[c.path.length - 1] : null;
  const settling = last && distance(c, last) < 0.45;
  c.stuckFor = travelled < expected * 0.25 || settling ? c.stuckFor + dt : Math.max(0, c.stuckFor - dt);
  if (settling && c.stuckFor > 0.6) {
    clearCourse(c);
    return "arrived";
  }
  if (c.stuckFor > 1.2) return "stuck";
  return "moving";
}

export function regainFooting(sim, c, dt) {
  const { world } = sim;
  if (world.isWalkable(Math.floor(c.x), Math.floor(c.y))) return false;
  const shore = [12, 30, world.size * 1.5].map((r) => world.nearestWalkable(c.x, c.y, r)).find(Boolean);
  if (!shore) return false;
  const gap = distance(c, shore);
  const stride = Math.min(gap, WALK_SPEED * 0.7 * dt);
  if (gap > 0.01) {
    c.x += ((shore.x - c.x) / gap) * stride;
    c.y += ((shore.y - c.y) / gap) * stride;
    faceToward(c, shore, dt);
  }
  c.moving = true;
  return true;
}

export function separate(sim, dt) {
  const bodies = sim.citizens.filter((c) => c.alive && !c.inside);
  if (sim.avatar?.active && sim.avatar.form === "human") bodies.push(sim.avatar);
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i];
      const b = bodies[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      if (dx > PERSONAL_SPACE || dx < -PERSONAL_SPACE || dy > PERSONAL_SPACE || dy < -PERSONAL_SPACE) continue;
      const gap = Math.hypot(dx, dy);
      if (gap >= PERSONAL_SPACE) continue;
      const angle = gap > 0.02 ? Math.atan2(dy, dx) : (i * 2.4 + j) % (Math.PI * 2);
      const push = (PERSONAL_SPACE - gap) * Math.min(1, dt * 3);
      const share = weightOf(b) / (weightOf(a) + weightOf(b));
      if (a !== sim.avatar) tryMove(sim.world, a, -Math.cos(angle) * push * share, -Math.sin(angle) * push * share);
      if (b !== sim.avatar) tryMove(sim.world, b, Math.cos(angle) * push * (1 - share), Math.sin(angle) * push * (1 - share));
    }
  }
}

const weightOf = (body) => (body.sleeping ? 6 : body.moving ? 1 : 2.5);
