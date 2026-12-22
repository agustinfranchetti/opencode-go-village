import { BUILDINGS, DAY_SECONDS, NODE_KINDS, TERRAIN, WORLD_SIZE } from "../../shared/content.js";
import { createRng, hashSeed } from "../../shared/rng.js";
import { clamp, distanceField, lerp } from "./noise.js";
import { PathFinder } from "./path.js";
import { canPlace, findSite, isSolid, pickDoor, ringOf, splits } from "./sites.js";

export { generateWorld } from "./worldgen.js";

export const DEEP_BELOW = -0.62;
const MIN_LAND = 0.2;
const MAX_LAND = 4;
const MIN_DEPTH = -2;
const BRIDGE_DECK = 0.42;
const WEAR_STEP = 0.07;
const WEAR_INTERVAL = 0.6;
const TRAIL_AT = 1;
const TRAIL_FADES_AT = 0.35;
const WEAR_DECAY_PER_DAY = 0.3;
const UPDATE_EVERY = 1;
const SPROUT_EVERY = DAY_SECONDS / 4;
const SEASON_GROWTH = {
  tree: { spring: 1.3, summer: 1.1, autumn: 0.8, winter: 0.35 },
  berry: { spring: 1.1, summer: 1.35, autumn: 1, winter: 0.2 },
  rock: { spring: 0, summer: 0, autumn: 0, winter: 0 },
};
const NODE_HABITAT = { tree: TERRAIN.FOREST, berry: TERRAIN.FOREST, rock: TERRAIN.ROCK };

const roundHeight = (h) => Math.round(h * 1000) / 1000;
const freshDirty = () => ({ tiles: new Set(), nodes: new Set(), removedNodes: new Set(), buildings: new Set(), removedBuildings: new Set(), bridges: new Set() });

export class World {
  constructor({ seed, size = WORLD_SIZE }) {
    this.seed = seed;
    this.size = size;
    this.noiseSeed = hashSeed(seed);
    this.rng = createRng(this.noiseSeed ^ 0x5bd1e995);
    const n = size * size;
    this.terrain = new Uint8Array(n).fill(TERRAIN.GRASS);
    this.height = new Float32Array(n).fill(1);
    this.road = new Uint8Array(n);
    this.wear = new Float32Array(n);
    this.wornAt = new Float64Array(n).fill(-1e9);
    this.walk = new Uint8Array(n).fill(1);
    this.nodeGrid = new Array(n).fill(null);
    this.buildingGrid = new Array(n).fill(null);
    this.nodes = new Map();
    this.buildings = new Map();
    this.landmarks = [];
    this.bridges = [];
    this.center = { x: size / 2, y: size / 2 };
    this.dirty = freshDirty();
    this.clock = 0;
    this.nextNodeId = 1;
    this.nextBuildingId = 1;
    this.initialNodes = { tree: 0, berry: 0, rock: 0 };
    this.nodeAmounts = new Map();
    this.unevenBuildings = new Set();
    this.pendingTime = 0;
    this.sproutTime = 0;
    this.finder = new PathFinder(this);
    this.floodQueue = new Int32Array(n);
    this.floodMark = new Uint32Array(n);
    this.floodStamp = 0;
    this.cache = {};
  }

  idx(tx, ty) {
    return ty * this.size + tx;
  }

  inBounds(tx, ty) {
    return tx >= 0 && ty >= 0 && tx < this.size && ty < this.size;
  }

  tileAt(x, y) {
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    return this.inBounds(tx, ty) ? ty * this.size + tx : -1;
  }

  terrainAt(x, y) {
    const i = this.tileAt(x, y);
    return i < 0 ? TERRAIN.DEEP : this.terrain[i];
  }

  heightAt(x, y) {
    const { size, height } = this;
    const gx = clamp(x - 0.5, 0, size - 1);
    const gy = clamp(y - 0.5, 0, size - 1);
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const x1 = Math.min(x0 + 1, size - 1);
    const y1 = Math.min(y0 + 1, size - 1);
    const top = lerp(height[y0 * size + x0], height[y0 * size + x1], gx - x0);
    const bottom = lerp(height[y1 * size + x0], height[y1 * size + x1], gx - x0);
    return lerp(top, bottom, gy - y0);
  }

  surfaceAt(x, y) {
    const ground = this.heightAt(x, y);
    const bridge = this.bridgeAt(x, y);
    return bridge ? Math.max(ground, bridge.deck) : ground;
  }

  isBridge(tx, ty) {
    const i = this.tileAt(tx, ty);
    return i >= 0 && this.terrain[i] === TERRAIN.SHALLOW && this.road[i] === 2;
  }

  bridgeAt(x, y) {
    if (!this.isBridge(x, y)) return null;
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    return this.bridges.find((b) => tx >= b.x && ty >= b.y && tx < b.x + b.w && ty < b.y + b.h) ?? null;
  }

  isWater(x, y) {
    const i = this.tileAt(x, y);
    return i < 0 || (this.terrain[i] <= TERRAIN.SHALLOW && this.road[i] !== 2);
  }

  isWalkable(tx, ty) {
    const i = this.tileAt(tx, ty);
    return i >= 0 && this.walk[i] === 1;
  }

  nodeAt(x, y) {
    const i = this.tileAt(x, y);
    return i < 0 ? null : this.nodes.get(this.nodeGrid[i]) ?? null;
  }

  buildingAt(x, y) {
    const i = this.tileAt(x, y);
    return i < 0 ? null : this.buildings.get(this.buildingGrid[i]) ?? null;
  }

  landmark(id) {
    return this.landmarks.find((l) => l.id === id) ?? null;
  }

  refreshTile(i) {
    const node = this.nodes.get(this.nodeGrid[i]);
    const building = this.buildings.get(this.buildingGrid[i]);
    const wet = this.terrain[i] <= TERRAIN.SHALLOW && !(this.terrain[i] === TERRAIN.SHALLOW && this.road[i] === 2);
    const open = !wet && !(node && NODE_KINDS[node.kind].blocks) && !(building && isSolid(building.kind)) ? 1 : 0;
    if (this.walk[i] === open) return;
    this.walk[i] = open;
    this.cache.components = null;
    this.cache.clearings = null;
    this.cache.banks = null;
    this.cache.shore = null;
  }

  refreshAll() {
    for (let i = 0; i < this.walk.length; i++) this.refreshTile(i);
    this.cache = {};
  }

  label(passable) {
    const { size, floodQueue } = this;
    const labels = new Int32Array(size * size);
    const sizes = [0];
    for (let s = 0; s < labels.length; s++) {
      if (labels[s] || !passable(s)) continue;
      const id = sizes.length;
      let head = 0;
      let tail = 0;
      floodQueue[tail++] = s;
      labels[s] = id;
      while (head < tail) {
        const i = floodQueue[head++];
        const x = i % size;
        if (x > 0 && !labels[i - 1] && passable(i - 1)) labels[(floodQueue[tail++] = i - 1)] = id;
        if (x < size - 1 && !labels[i + 1] && passable(i + 1)) labels[(floodQueue[tail++] = i + 1)] = id;
        if (i >= size && !labels[i - size] && passable(i - size)) labels[(floodQueue[tail++] = i - size)] = id;
        if (i < labels.length - size && !labels[i + size] && passable(i + size)) labels[(floodQueue[tail++] = i + size)] = id;
      }
      sizes.push(tail);
    }
    let main = 0;
    for (let id = 1; id < sizes.length; id++) if (sizes[id] > sizes[main]) main = id;
    return { labels, sizes, main };
  }

  components() {
    return (this.cache.components ??= this.label((i) => this.walk[i] === 1));
  }

  isClear(i) {
    return this.walk[i] === 1 && this.buildingGrid[i] === null;
  }

  clearings() {
    return (this.cache.clearings ??= this.label((i) => this.isClear(i)));
  }

  banks() {
    return (this.cache.banks ??= this.label((i) => this.walk[i] === 1 && this.terrain[i] !== TERRAIN.SHALLOW));
  }

  componentOf(i) {
    return i < 0 ? 0 : this.components().labels[i];
  }

  mainComponent() {
    return this.components().main;
  }

  componentNear({ x, y }) {
    const spot = this.nearestWalkable(x, y);
    return spot ? this.componentOf(this.tileAt(spot.x, spot.y)) : this.mainComponent();
  }

  stayConnected(tiles, blocked) {
    const { size, walk, buildingGrid, floodQueue, floodMark } = this;
    const stamp = ++this.floodStamp;
    const wanted = new Set(tiles);
    let head = 0;
    let tail = 0;
    let found = 1;
    floodQueue[tail++] = tiles[0];
    floodMark[tiles[0]] = stamp;
    const visit = (i) => {
      if (floodMark[i] === stamp || !walk[i] || buildingGrid[i] || blocked.has(i)) return;
      floodMark[i] = stamp;
      floodQueue[tail++] = i;
      if (wanted.has(i)) found++;
    };
    while (head < tail && found < wanted.size) {
      const i = floodQueue[head++];
      const x = i % size;
      if (x > 0) visit(i - 1);
      if (x < size - 1) visit(i + 1);
      if (i >= size) visit(i - size);
      if (i < walk.length - size) visit(i + size);
    }
    return found >= wanted.size;
  }

  waterDistance() {
    return (this.cache.water ??= distanceField(this.size, (i) => this.terrain[i] <= TERRAIN.SHALLOW));
  }

  roadDistance() {
    return (this.cache.road ??= distanceField(this.size, (i) => this.road[i] === 2 && this.terrain[i] > TERRAIN.SHALLOW));
  }

  meanHeight(tx, ty, radius) {
    let sum = 0;
    let count = 0;
    for (let y = Math.max(0, ty - radius); y <= Math.min(this.size - 1, ty + radius); y++) {
      for (let x = Math.max(0, tx - radius); x <= Math.min(this.size - 1, tx + radius); x++) {
        sum += Math.max(0, this.height[y * this.size + x]);
        count++;
      }
    }
    return sum / count;
  }

  nearestTile(x, y, maxR, accept) {
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    let best = -1;
    let bestD = maxR + 0.75;
    for (let r = 0; r <= maxR && r - 0.75 <= bestD; r++) {
      for (let ty = cy - r; ty <= cy + r; ty++) {
        const step = Math.abs(ty - cy) === r || r === 0 ? 1 : r * 2;
        for (let tx = cx - r; tx <= cx + r; tx += step) {
          if (!this.inBounds(tx, ty)) continue;
          const i = ty * this.size + tx;
          const d = Math.hypot(tx + 0.5 - x, ty + 0.5 - y);
          if (d < bestD && accept(i)) {
            bestD = d;
            best = i;
          }
        }
      }
    }
    return best;
  }

  tileCentre(i) {
    return i < 0 ? null : { x: (i % this.size) + 0.5, y: Math.floor(i / this.size) + 0.5 };
  }

  nearestWalkable(x, y, maxR = 12) {
    const own = this.tileAt(x, y);
    if (own >= 0 && this.walk[own]) return this.tileCentre(own);
    const main = this.mainComponent();
    const inMain = this.nearestTile(x, y, maxR, (i) => this.componentOf(i) === main && main > 0);
    return this.tileCentre(inMain >= 0 ? inMain : this.nearestTile(x, y, maxR, (i) => this.walk[i] === 1));
  }

  spotOf(target) {
    if (target.w) return { x: target.x + target.w / 2, y: target.y + target.h / 2, w: target.w, h: target.h, tx: target.x, ty: target.y };
    const isNode = target.amount !== undefined && Number.isInteger(target.x) && Number.isInteger(target.y);
    const tx = Math.floor(target.x);
    const ty = Math.floor(target.y);
    return { x: isNode ? tx + 0.5 : target.x, y: isNode ? ty + 0.5 : target.y, w: 1, h: 1, tx, ty };
  }

  startTile(from, component) {
    const own = this.tileAt(from.x, from.y);
    if (own >= 0 && this.walk[own]) return own;
    const linked = component ? this.nearestTile(from.x, from.y, 8, (i) => this.componentOf(i) === component) : -1;
    if (linked >= 0) return linked;
    const spot = this.nearestWalkable(from.x, from.y);
    return spot ? this.tileAt(spot.x, spot.y) : -1;
  }

  findPath(from, to, { range = 0 } = {}) {
    if (!from || !to || !Number.isFinite(from.x + from.y + to.x + to.y)) return null;
    if (to.w) return this.findPathBeside(from, to);
    const spot = this.spotOf(to);
    const goal = this.tileAt(spot.x, spot.y);
    if (goal < 0) return null;
    let { x, y } = spot;
    let reach = Math.max(0, range);
    if (!this.walk[goal] && reach < 1.5) {
      x = spot.tx + 0.5;
      y = spot.ty + 0.5;
      reach = 1.5;
    }
    const targets = this.componentsWithin(x, y, goal, reach);
    if (!targets.size) return null;
    const start = this.startTile(from, targets.values().next().value);
    if (start < 0 || !targets.has(this.componentOf(start))) return null;
    const onStart = this.tileAt(from.x, from.y) === start;
    if (onStart && reach > 0 && Math.hypot(from.x - x, from.y - y) <= reach) return [];
    return this.routeTo(from, start, onStart, goal, { x, y, reach });
  }

  routeTo(from, start, onStart, goal, target) {
    const tiles = this.finder.findTiles(start, goal, target);
    if (!tiles) return null;
    const entry = this.tileCentre(start);
    if (!onStart) return tiles.length === 1 ? [entry] : [entry, ...this.finder.smooth(entry, tiles)];
    if (tiles.length > 1) return this.finder.smooth({ x: from.x, y: from.y }, tiles);
    return Math.hypot(from.x - entry.x, from.y - entry.y) < 0.05 ? [] : [entry];
  }

  findPathBeside(from, target) {
    const spot = this.standBeside(target, from);
    return spot ? this.findPath(from, spot) : null;
  }

  componentsWithin(x, y, goal, reach) {
    const found = new Set();
    if (this.walk[goal]) found.add(this.componentOf(goal));
    if (reach <= 0) return found;
    const r = Math.ceil(reach);
    for (let ty = Math.floor(y) - r; ty <= Math.floor(y) + r; ty++) {
      for (let tx = Math.floor(x) - r; tx <= Math.floor(x) + r; tx++) {
        if (!this.isWalkable(tx, ty) || Math.hypot(tx + 0.5 - x, ty + 0.5 - y) > reach) continue;
        found.add(this.componentOf(ty * this.size + tx));
      }
    }
    return found;
  }

  reachable(a, b) {
    const to = this.spotOf(b);
    const goal = this.tileAt(to.x, to.y);
    if (goal < 0) return false;
    const targets = new Set();
    if (this.walk[goal]) targets.add(this.componentOf(goal));
    else for (const i of this.besideTiles(b)) targets.add(this.componentOf(i));
    const first = targets.values().next().value;
    const start = this.startTile(this.spotOf(a), first);
    return start >= 0 && targets.has(this.componentOf(start));
  }

  besideTiles(target) {
    const { tx, ty, w, h } = this.spotOf(target);
    const sides = [];
    const corners = [];
    for (let y = ty - 1; y <= ty + h; y++) {
      for (let x = tx - 1; x <= tx + w; x++) {
        const outX = x < tx || x >= tx + w;
        const outY = y < ty || y >= ty + h;
        if ((!outX && !outY) || !this.isWalkable(x, y)) continue;
        (outX && outY ? corners : sides).push(y * this.size + x);
      }
    }
    return sides.length ? sides : corners;
  }

  standBeside(target, from = null) {
    if (!target) return null;
    if (target.w && target.door && !from && this.isWalkable(target.door.x, target.door.y)) return { x: target.door.x, y: target.door.y };
    const origin = from ?? this.center;
    const start = this.startTile(origin, 0);
    const component = from && start >= 0 ? this.componentOf(start) : this.mainComponent();
    let best = -1;
    let bestScore = Infinity;
    for (const i of this.besideTiles(target)) {
      const { x, y } = this.tileCentre(i);
      const score = Math.hypot(x - origin.x, y - origin.y) + (this.componentOf(i) === component ? 0 : 1000);
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    return this.tileCentre(best);
  }

  travelDistance(ax, ay, bankA, bx, by, bankB) {
    if (bankA === bankB || !bankA || !bankB) return Math.hypot(bx - ax, by - ay);
    let best = Infinity;
    for (const b of this.bridges) best = Math.min(best, Math.hypot(b.from.x - ax, b.from.y - ay) + Math.hypot(b.to.x - bx, b.to.y - by), Math.hypot(b.to.x - ax, b.to.y - ay) + Math.hypot(b.from.x - bx, b.from.y - by));
    return best === Infinity ? Math.hypot(bx - ax, by - ay) + 20 : best + 2;
  }

  nearestNode(kind, x, y, { minAmount = 1, reachable = true, filter = null } = {}) {
    const start = reachable ? this.startTile({ x, y }, 0) : -1;
    if (reachable && start < 0) return null;
    const component = this.componentOf(start);
    const banks = this.banks().labels;
    const bank = start >= 0 ? banks[start] : 0;
    let best = null;
    let bestD = Infinity;
    for (const node of this.nodes.values()) {
      if (node.kind !== kind || node.amount < minAmount) continue;
      const nx = node.x + 0.5;
      const ny = node.y + 0.5;
      if (Math.hypot(nx - x, ny - y) >= bestD || (filter && !filter(node))) continue;
      if (!reachable) {
        bestD = Math.hypot(nx - x, ny - y);
        best = node;
        continue;
      }
      let d = Infinity;
      for (const i of this.besideTiles(node)) if (this.componentOf(i) === component) d = Math.min(d, this.travelDistance(x, y, bank, nx, ny, banks[i]));
      if (d < bestD) {
        bestD = d;
        best = node;
      }
    }
    return best;
  }

  shore() {
    if (this.cache.shore) return this.cache.shore;
    const { size } = this;
    const shore = [];
    for (let i = 0; i < this.walk.length; i++) {
      if (!this.walk[i] || this.terrain[i] <= TERRAIN.SHALLOW || this.buildingGrid[i]) continue;
      const x = i % size;
      const y = Math.floor(i / size);
      for (const [dx, dy] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
        if (!this.inBounds(x + dx, y + dy) || !this.isWater(x + dx, y + dy)) continue;
        shore.push({ i, x: x + 0.5, y: y + 0.5, water: { x: x + dx + 0.5, y: y + dy + 0.5 } });
        break;
      }
    }
    return (this.cache.shore = shore);
  }

  nearestWater(x, y, { filter = null } = {}) {
    const start = this.startTile({ x, y }, 0);
    if (start < 0) return null;
    const component = this.componentOf(start);
    const banks = this.banks().labels;
    let best = null;
    let bestD = Infinity;
    for (const s of this.shore()) {
      if (Math.hypot(s.x - x, s.y - y) >= bestD || this.componentOf(s.i) !== component || (filter && !filter(s))) continue;
      const d = this.travelDistance(x, y, banks[start], s.x, s.y, banks[s.i]);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best && { x: best.x, y: best.y, water: { ...best.water } };
  }

  canPlace(kind, tx, ty) {
    return canPlace(this, kind, tx, ty);
  }

  findSite(kind, options = {}) {
    return findSite(this, kind, options);
  }

  addBuilding(building, { force = false } = {}) {
    const def = BUILDINGS[building.kind];
    if (!def) return null;
    const x = Math.floor(building.x);
    const y = Math.floor(building.y);
    if (!force && !this.canPlace(building.kind, x, y).ok) return null;
    if (!this.inBounds(x, y) || !this.inBounds(x + def.w - 1, y + def.h - 1)) return null;
    building.id ??= `b${this.nextBuildingId}`;
    while (this.buildings.has(`b${this.nextBuildingId}`) || building.id === `b${this.nextBuildingId}`) this.nextBuildingId++;
    const defaults = { name: null, ownerId: null, builtBy: null, status: "site", need: { ...def.cost }, delivered: {}, labor: def.labor, laborDone: 0, createdAt: 0 };
    for (const [key, value] of Object.entries(defaults)) building[key] ??= value;
    Object.assign(building, { x, y, w: def.w, h: def.h });
    if (building.kind === "farm") building.crop ??= { stage: 0, tended: 0 };
    this.eachFootprintTile(building, (i) => {
      const occupant = this.buildingGrid[i];
      if (occupant) this.removeBuilding(occupant);
      if (this.nodeGrid[i]) this.removeNode(this.nodeGrid[i]);
      this.wear[i] = 0;
      this.road[i] = 0;
      this.dirty.tiles.add(i);
    });
    this.flatten(building);
    this.buildings.set(building.id, building);
    this.eachFootprintTile(building, (i) => {
      this.buildingGrid[i] = building.id;
      this.refreshTile(i);
    });
    this.cache = {};
    building.door = pickDoor(this, building) ?? building.door ?? this.fallbackDoor(building);
    this.cache.doors = null;
    this.dirty.removedBuildings.delete(building.id);
    this.dirty.buildings.add(building.id);
    this.settleLandmarks();
    return building;
  }

  fallbackDoor(building) {
    return { x: building.x + Math.floor(building.w / 2) + 0.5, y: Math.min(this.size - 0.5, building.y + building.h + 0.5) };
  }

  eachFootprintTile({ x, y, w, h }, visit) {
    for (let ty = y; ty < y + h; ty++) for (let tx = x; tx < x + w; tx++) if (this.inBounds(tx, ty)) visit(ty * this.size + tx, tx, ty);
  }

  flatten(building) {
    let sum = 0;
    this.eachFootprintTile(building, (i) => (sum += this.height[i]));
    const level = roundHeight(clamp(sum / (building.w * building.h), 0.3, MAX_LAND));
    this.eachFootprintTile(building, (i) => {
      if (this.terrain[i] <= TERRAIN.SHALLOW) this.terrain[i] = TERRAIN.GRASS;
      this.height[i] = level;
      this.dirty.tiles.add(i);
    });
    for (const i of ringOf(this, building.x, building.y, building.w, building.h)) {
      if (this.terrain[i] <= TERRAIN.SHALLOW || this.buildingGrid[i]) continue;
      this.height[i] = roundHeight(lerp(this.height[i], level, 0.55));
      this.dirty.tiles.add(i);
    }
  }

  levelBuildings() {
    for (const id of this.unevenBuildings) if (this.buildings.has(id)) this.flatten(this.buildings.get(id));
    this.unevenBuildings.clear();
  }

  removeBuilding(id) {
    const building = this.buildings.get(id);
    if (!building) return false;
    this.buildings.delete(id);
    this.eachFootprintTile(building, (i) => {
      if (this.buildingGrid[i] === id) this.buildingGrid[i] = null;
      this.refreshTile(i);
    });
    this.cache = {};
    this.dirty.buildings.delete(id);
    this.dirty.removedBuildings.add(id);
    this.repairDoors(building.x, building.y, building.w + 1, building.h + 1);
    return true;
  }

  repairDoors(tx, ty, w = 1, h = 1) {
    for (const b of this.buildings.values()) {
      if (b.x > tx + w + 1 || b.y > ty + h + 1 || b.x + b.w < tx - 1 || b.y + b.h < ty - 1) continue;
      if (b.door && this.isWalkable(b.door.x, b.door.y) && !this.buildingAt(b.door.x, b.door.y)) continue;
      const door = pickDoor(this, b);
      if (!door || (b.door && door.x === b.door.x && door.y === b.door.y)) continue;
      b.door = door;
      this.cache.doors = null;
      this.dirty.buildings.add(b.id);
    }
  }

  isDoor(tx, ty) {
    this.cache.doors ??= new Set([...this.buildings.values()].filter((b) => b.door).map((b) => this.tileAt(b.door.x, b.door.y)));
    return this.cache.doors.has(ty * this.size + tx);
  }

  addNode(kind, tx, ty, props = {}) {
    const def = NODE_KINDS[kind];
    const x = Math.floor(tx);
    const y = Math.floor(ty);
    if (!def || !this.inBounds(x, y)) return null;
    const i = y * this.size + x;
    if (this.terrain[i] <= TERRAIN.SHALLOW || this.buildingGrid[i] || this.nodeGrid[i] || this.road[i] === 2 || this.isDoor(x, y)) return null;
    const { force = false, ...fields } = props;
    if (!force && def.blocks && splits(this, [i], ringOf(this, x, y))) return null;
    const max = fields.max ?? def.max;
    const growth = fields.growth ?? 1;
    const node = { id: fields.id ?? `n${this.nextNodeId++}`, kind, x, y, amount: Math.floor(max * growth), max, variant: Math.floor(this.rng.next() * 4), growth, ...fields };
    this.nodes.set(node.id, node);
    this.nodeAmounts.set(node.id, node.amount);
    this.nodeGrid[i] = node.id;
    if (this.road[i]) {
      this.road[i] = 0;
      this.wear[i] = 0;
      this.dirty.tiles.add(i);
    }
    this.refreshTile(i);
    this.dirty.removedNodes.delete(node.id);
    this.dirty.nodes.add(node.id);
    this.settleLandmarks();
    return node;
  }

  removeNode(id) {
    const node = this.nodes.get(id);
    if (!node) return false;
    this.nodes.delete(id);
    this.nodeAmounts.delete(id);
    const i = node.y * this.size + node.x;
    if (this.nodeGrid[i] === id) this.nodeGrid[i] = null;
    this.refreshTile(i);
    this.dirty.nodes.delete(id);
    this.dirty.removedNodes.add(id);
    this.repairDoors(node.x, node.y);
    return true;
  }

  takeFromNode(id, amount = 1) {
    const node = this.nodes.get(id);
    if (!node) return 0;
    const taken = Math.min(node.amount, Math.max(0, Math.floor(amount)));
    node.amount -= taken;
    this.noticeHarvest(node);
    return taken;
  }

  noticeHarvest(node) {
    if (this.nodeAmounts.get(node.id) === node.amount) return;
    this.dirty.nodes.add(node.id);
    if (node.amount < 1) {
      if (node.kind === "tree") node.growth = 0.12;
      if (NODE_KINDS[node.kind].regrowDays === 0) {
        this.removeNode(node.id);
        return;
      }
    }
    this.nodeAmounts.set(node.id, node.amount);
  }

  setTerrain(tx, ty, terrain) {
    const lost = { removedBuildings: [], removedNodes: [] };
    if (!this.inBounds(tx, ty)) return lost;
    const i = ty * this.size + tx;
    const wet = terrain <= TERRAIN.SHALLOW;
    const bridge = this.isBridge(tx, ty);
    this.terrain[i] = wet && bridge ? TERRAIN.SHALLOW : terrain;
    const h = this.height[i];
    if (terrain === TERRAIN.DEEP && h >= DEEP_BELOW) this.height[i] = -1.2;
    else if (terrain === TERRAIN.SHALLOW && (h >= 0 || h < DEEP_BELOW)) this.height[i] = -0.35;
    else if (!wet && h < MIN_LAND) this.height[i] = 0.35;
    this.height[i] = roundHeight(this.height[i]);
    this.settleTile(i, tx, ty, wet && !bridge, lost);
    return lost;
  }

  setHeight(tx, ty, h) {
    const lost = { removedBuildings: [], removedNodes: [] };
    if (!this.inBounds(tx, ty) || !Number.isFinite(h)) return lost;
    const i = ty * this.size + tx;
    const wet = h <= 0;
    const building = this.buildings.get(this.buildingGrid[i]);
    const level = roundHeight(wet ? clamp(h, MIN_DEPTH, -0.1) : clamp(h, MIN_LAND, MAX_LAND));
    if (building && !wet) this.unevenBuildings.add(building.id);
    const bridge = this.isBridge(tx, ty);
    this.height[i] = level;
    if (wet) this.terrain[i] = level < DEEP_BELOW && !bridge ? TERRAIN.DEEP : TERRAIN.SHALLOW;
    else if (this.terrain[i] <= TERRAIN.SHALLOW) this.terrain[i] = level < 0.5 ? TERRAIN.SAND : TERRAIN.GRASS;
    this.settleTile(i, tx, ty, wet && !bridge, lost);
    return lost;
  }

  settleTile(i, tx, ty, flooded, lost) {
    if (flooded) {
      this.road[i] = 0;
      this.wear[i] = 0;
      const buildingId = this.buildingGrid[i];
      if (buildingId && this.removeBuilding(buildingId)) lost.removedBuildings.push(buildingId);
      const nodeId = this.nodeGrid[i];
      if (nodeId && this.removeNode(nodeId)) lost.removedNodes.push(nodeId);
    }
    this.refreshTile(i);
    this.cache = {};
    this.dirty.tiles.add(i);
    if (this.terrain[i] > TERRAIN.SHALLOW) this.dropBuriedBridges();
    this.repairDoors(tx, ty);
    this.settleLandmarks();
  }

  dropBuriedBridges() {
    const kept = this.bridges.filter((b) => b.tiles.some((t) => this.terrain[t.y * this.size + t.x] <= TERRAIN.SHALLOW));
    if (kept.length === this.bridges.length) return;
    for (const b of this.bridges) if (!kept.includes(b)) this.dirty.bridges.add(b.id);
    this.bridges = kept;
  }

  settleLandmarks() {
    for (const mark of this.landmarks) {
      if (this.isWalkable(mark.x, mark.y)) continue;
      const spot = this.nearestWalkable(mark.x, mark.y, 20);
      if (spot) Object.assign(mark, spot);
    }
  }

  addBridge(tiles, axis) {
    const xs = tiles.map((t) => t.x);
    const ys = tiles.map((t) => t.y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    const dx = axis === "x" ? 1 : 0;
    const dy = 1 - dx;
    const w = Math.max(...xs) - x + 1;
    const h = Math.max(...ys) - y + 1;
    const from = { x: x - dx + 0.5, y: y - dy + 0.5 };
    const to = { x: x + w - 1 + dx + 0.5, y: y + h - 1 + dy + 0.5 };
    for (const t of tiles) {
      const i = t.y * this.size + t.x;
      this.terrain[i] = TERRAIN.SHALLOW;
      this.height[i] = roundHeight(clamp(this.height[i], DEEP_BELOW, -0.15));
      this.road[i] = 2;
      this.dirty.tiles.add(i);
      this.refreshTile(i);
    }
    for (const end of [from, to]) {
      const i = this.tileAt(end.x, end.y);
      if (this.nodeGrid[i]) this.removeNode(this.nodeGrid[i]);
      this.road[i] = 2;
      this.height[i] = roundHeight(clamp(this.height[i], 0.3, 0.6));
      this.dirty.tiles.add(i);
    }
    let serial = this.bridges.length + 1;
    while (this.bridges.some((b) => b.id === `bridge${serial}`)) serial++;
    const bridge = { id: `bridge${serial}`, x, y, w, h, axis, deck: BRIDGE_DECK, from, to, tiles: tiles.map((t) => ({ x: t.x, y: t.y })) };
    this.bridges.push(bridge);
    this.dirty.bridges.add(bridge.id);
    this.cache = {};
    return bridge;
  }

  bridgeCandidates({ maxLength = 9 } = {}) {
    const { size, terrain } = this;
    const found = [];
    const landing = (x, y) => {
      if (x < 1 || y < 1 || x >= size - 1 || y >= size - 1) return false;
      const i = y * size + x;
      return terrain[i] > TERRAIN.SHALLOW && !this.buildingGrid[i] && this.height[i] < 1.6;
    };
    const scan = (axis) => {
      const dx = axis === "x" ? 1 : 0;
      const dy = 1 - dx;
      for (let y = 1; y < size - 1; y++) {
        for (let x = 1; x < size - 1; x++) {
          if (!landing(x, y) || terrain[(y + dy) * size + x + dx] > TERRAIN.SHALLOW) continue;
          const tiles = [];
          let px = x + dx;
          let py = y + dy;
          while (tiles.length <= maxLength && this.inBounds(px, py) && terrain[py * size + px] <= TERRAIN.SHALLOW) {
            tiles.push({ x: px, y: py });
            px += dx;
            py += dy;
          }
          if (tiles.length > maxLength || !this.inBounds(px, py) || !landing(px, py)) continue;
          const slack = tiles.filter((t) => this.terrainAt(t.x + dy, t.y + dx) <= TERRAIN.SHALLOW && this.terrainAt(t.x - dy, t.y - dx) <= TERRAIN.SHALLOW).length;
          const middle = tiles[tiles.length >> 1];
          found.push({ axis, tiles, a: y * size + x, b: py * size + px, x: middle.x + 0.5, y: middle.y + 0.5, spans: slack / tiles.length });
        }
      }
    };
    scan("x");
    scan("y");
    return found;
  }

  healConnectivity({ minTiles = 12, maxLength = 14 } = {}) {
    const built = [];
    for (let pass = 0; pass < 24; pass++) {
      const { labels, sizes, main } = this.components();
      let best = null;
      let bestScore = Infinity;
      for (const c of this.bridgeCandidates({ maxLength })) {
        const a = labels[c.a];
        const b = labels[c.b];
        if (a === b || (a !== main && b !== main) || !a || !b || sizes[a === main ? b : a] < minTiles) continue;
        const score = c.tiles.length + Math.hypot(c.x - this.center.x, c.y - this.center.y) * 0.12 - c.spans * 2;
        if (score < bestScore) {
          bestScore = score;
          best = c;
        }
      }
      if (!best) break;
      built.push(this.addBridge(best.tiles, best.axis));
    }
    return built;
  }

  connectRoad(from, to, { kind = 2, detour } = {}) {
    if (!from || !to) return null;
    const goalSpot = to.w ? this.standBeside(to) : this.nearestWalkable(to.x, to.y);
    const fromSpot = from.w ? this.standBeside(from) : this.nearestWalkable(from.x, from.y);
    if (!goalSpot || !fromSpot) return null;
    const start = this.tileAt(fromSpot.x, fromSpot.y);
    const goal = this.tileAt(goalSpot.x, goalSpot.y);
    if (this.componentOf(start) !== this.componentOf(goal) || this.buildingGrid[start] || this.buildingGrid[goal]) return null;
    const tiles = this.finder.findRoute(start, goal, { detour });
    if (!tiles) return null;
    const paved = [];
    for (let k = 0; k < tiles.length; k++) {
      if (k > 0) paved.push(...this.elbow(tiles[k - 1], tiles[k]));
      paved.push(tiles[k]);
    }
    for (const i of paved) this.pave(i, kind);
    return paved.map((i) => this.tileCentre(i));
  }

  elbow(a, b) {
    const { size, road, height } = this;
    const ax = a % size;
    const ay = Math.floor(a / size);
    const bx = b % size;
    const by = Math.floor(b / size);
    if (ax === bx || ay === by) return [];
    const one = ay * size + bx;
    const two = by * size + ax;
    if (road[one] === 2 || road[two] === 2) return [];
    const level = (height[a] + height[b]) / 2;
    const rank = (i) => (this.buildingGrid[i] ? 100 : 0) + Math.abs(height[i] - level);
    return [rank(one) <= rank(two) ? one : two];
  }

  pave(i, kind = 2) {
    if (this.road[i] >= kind || this.buildingGrid[i] || this.terrain[i] <= TERRAIN.SHALLOW) return;
    this.road[i] = kind;
    if (kind === 1) this.wear[i] = Math.max(this.wear[i], 4);
    this.dirty.tiles.add(i);
    this.cache.road = null;
  }

  addWear(x, y, amount = WEAR_STEP) {
    const i = this.tileAt(x, y);
    if (i < 0 || this.road[i] === 2 || this.buildingGrid[i] || this.terrain[i] <= TERRAIN.SHALLOW) return;
    if (this.clock - this.wornAt[i] < WEAR_INTERVAL) return;
    this.wornAt[i] = this.clock;
    this.wear[i] = Math.min(5, this.wear[i] + amount);
    if (this.road[i] === 0 && this.wear[i] >= TRAIL_AT) {
      this.road[i] = 1;
      this.dirty.tiles.add(i);
    }
  }

  update(dt, { season = "summer" } = {}) {
    this.clock += dt;
    this.pendingTime += dt;
    this.sproutTime += dt;
    this.levelBuildings();
    if (this.pendingTime < UPDATE_EVERY) return;
    const days = this.pendingTime / DAY_SECONDS;
    this.pendingTime = 0;
    for (const node of [...this.nodes.values()]) {
      this.noticeHarvest(node);
      this.regrow(node, days, season);
    }
    const decay = WEAR_DECAY_PER_DAY * days;
    for (let i = 0; i < this.wear.length; i++) {
      if (this.wear[i] <= 0) continue;
      this.wear[i] = Math.max(0, this.wear[i] - decay);
      if (this.road[i] === 1 && this.wear[i] < TRAIL_FADES_AT) {
        this.road[i] = 0;
        this.dirty.tiles.add(i);
      }
    }
    while (this.sproutTime >= SPROUT_EVERY) {
      this.sproutTime -= SPROUT_EVERY;
      this.sprout();
    }
  }

  regrow(node, days, season) {
    const def = NODE_KINDS[node.kind];
    if (!def?.regrowDays || (node.amount >= node.max && node.growth >= 1)) return;
    const progress = (days / def.regrowDays) * (SEASON_GROWTH[node.kind][season] ?? 1);
    let amount = node.amount;
    if (node.growth < 1) {
      const stage = Math.floor(node.growth * 20);
      node.growth = Math.min(1, node.growth + progress);
      if (Math.floor(node.growth * 20) !== stage) this.dirty.nodes.add(node.id);
      amount = Math.max(amount, Math.floor(node.growth * node.max + 1e-6));
    } else {
      node.regrow = (node.regrow ?? 0) + progress * node.max;
      const whole = Math.floor(node.regrow);
      node.regrow -= whole;
      amount = Math.min(node.max, amount + whole);
      if (amount >= node.max) delete node.regrow;
    }
    if (amount === node.amount) return;
    node.amount = amount;
    this.nodeAmounts.set(node.id, amount);
    this.dirty.nodes.add(node.id);
  }

  sprout() {
    const counts = { tree: 0, berry: 0, rock: 0 };
    for (const node of this.nodes.values()) counts[node.kind]++;
    for (const kind of Object.keys(counts)) {
      if (counts[kind] >= this.initialNodes[kind] * 0.6) continue;
      for (let attempt = 0; attempt < 60; attempt++) {
        const tx = this.rng.int(1, this.size - 2);
        const ty = this.rng.int(1, this.size - 2);
        const i = ty * this.size + tx;
        if (this.terrain[i] !== NODE_HABITAT[kind] || this.componentOf(i) !== this.mainComponent()) continue;
        if (this.addNode(kind, tx, ty, { growth: kind === "tree" ? 0.12 : 1 })) break;
      }
    }
  }

  drainDirty() {
    const { dirty } = this;
    this.dirty = freshDirty();
    const patch = {
      tiles: [...dirty.tiles].map((i) => [i, this.terrain[i], roundHeight(this.height[i]), this.road[i]]),
      nodes: [...dirty.nodes].map((id) => this.nodes.get(id)).filter(Boolean),
      removedNodes: [...dirty.removedNodes],
      buildings: [...dirty.buildings].map((id) => this.buildings.get(id)).filter(Boolean),
      removedBuildings: [...dirty.removedBuildings],
    };
    for (const key of Object.keys(patch)) if (!patch[key].length) delete patch[key];
    if (dirty.bridges.size) patch.bridges = this.bridges;
    return patch;
  }

  snapshot() {
    return {
      seed: this.seed,
      size: this.size,
      terrain: Array.from(this.terrain),
      height: Array.from(this.height, roundHeight),
      road: Array.from(this.road),
      center: { ...this.center },
      landmarks: this.landmarks.map((l) => ({ ...l })),
      bridges: structuredCopy(this.bridges),
      nodes: [...this.nodes.values()].map((n) => ({ ...n })),
      buildings: structuredCopy([...this.buildings.values()]),
    };
  }

  serialize() {
    return {
      ...this.snapshot(),
      wear: Array.from(this.wear),
      clock: this.clock,
      pendingTime: this.pendingTime,
      sproutTime: this.sproutTime,
      nextNodeId: this.nextNodeId,
      nextBuildingId: this.nextBuildingId,
      initialNodes: { ...this.initialNodes },
      rng: this.rng.state(),
    };
  }

  static hydrate(json) {
    const world = new World({ seed: json.seed, size: json.size });
    world.terrain.set(json.terrain);
    world.height.set(json.height);
    world.road.set(json.road);
    if (json.wear) world.wear.set(json.wear);
    world.center = { ...json.center };
    world.landmarks = structuredCopy(json.landmarks ?? []);
    world.bridges = structuredCopy(json.bridges ?? []);
    for (const node of structuredCopy(json.nodes ?? [])) {
      world.nodes.set(node.id, node);
      world.nodeAmounts.set(node.id, node.amount);
      world.nodeGrid[node.y * world.size + node.x] = node.id;
    }
    for (const building of structuredCopy(json.buildings ?? [])) {
      world.buildings.set(building.id, building);
      world.eachFootprintTile(building, (i) => (world.buildingGrid[i] = building.id));
    }
    for (const key of ["clock", "pendingTime", "sproutTime", "nextNodeId", "nextBuildingId"]) if (json[key] !== undefined) world[key] = json[key];
    if (json.initialNodes) world.initialNodes = { ...json.initialNodes };
    if (json.rng !== undefined) world.rng.restore(json.rng);
    world.refreshAll();
    return world;
  }
}

function structuredCopy(value) {
  return JSON.parse(JSON.stringify(value));
}
