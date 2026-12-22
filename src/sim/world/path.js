import { TERRAIN } from "../../shared/content.js";

const ROAD_COST = 0.55;
const TRAIL_COST = 0.8;
const FIELD_COST = 2.6;
const TERRAIN_COST = { [TERRAIN.DEEP]: 1, [TERRAIN.SHALLOW]: 1, [TERRAIN.SAND]: 1.15, [TERRAIN.GRASS]: 1, [TERRAIN.FERTILE]: 1.05, [TERRAIN.FOREST]: 1.3, [TERRAIN.ROCK]: 1.35 };
const SLOPE_COST = 1.6;
const PAVED_COST = 0.3;
const BODY_RADIUS = 0.27;
const SMOOTH_WINDOW = 14;

const DX = [1, -1, 0, 0, 1, 1, -1, -1];
const DY = [0, 0, 1, -1, 1, -1, 1, -1];

export class PathFinder {
  constructor(world) {
    this.world = world;
    const n = world.size * world.size;
    this.g = new Float32Array(n);
    this.parent = new Int32Array(n);
    this.seen = new Uint32Array(n);
    this.closed = new Uint32Array(n);
    this.stamp = 0;
    this.heapNode = new Int32Array(n * 8);
    this.heapKey = new Float32Array(n * 8);
    this.heapSize = 0;
  }

  push(node, key) {
    const { heapNode, heapKey } = this;
    let i = this.heapSize++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapKey[p] <= key) break;
      heapNode[i] = heapNode[p];
      heapKey[i] = heapKey[p];
      i = p;
    }
    heapNode[i] = node;
    heapKey[i] = key;
  }

  pop() {
    const { heapNode, heapKey } = this;
    const top = heapNode[0];
    const n = --this.heapSize;
    const node = heapNode[n];
    const key = heapKey[n];
    let i = 0;
    for (;;) {
      let c = i * 2 + 1;
      if (c >= n) break;
      if (c + 1 < n && heapKey[c + 1] < heapKey[c]) c++;
      if (heapKey[c] >= key) break;
      heapNode[i] = heapNode[c];
      heapKey[i] = heapKey[c];
      i = c;
    }
    heapNode[i] = node;
    heapKey[i] = key;
    return top;
  }

  walkCost(i) {
    const { road, terrain, buildingGrid } = this.world;
    if (road[i] === 2) return ROAD_COST;
    if (buildingGrid[i]) return FIELD_COST;
    if (road[i] === 1) return TRAIL_COST;
    return TERRAIN_COST[terrain[i]];
  }

  search(start, isGoal, heuristic, passable, tileCost, slopeCost) {
    const { size, height } = this.world;
    const { g, parent, seen, closed } = this;
    const stamp = ++this.stamp;
    this.heapSize = 0;
    g[start] = 0;
    parent[start] = -1;
    seen[start] = stamp;
    this.push(start, heuristic(start % size, (start / size) | 0));
    while (this.heapSize > 0) {
      const cur = this.pop();
      if (closed[cur] === stamp) continue;
      closed[cur] = stamp;
      if (isGoal(cur)) return this.trace(cur);
      const cx = cur % size;
      const cy = (cur / size) | 0;
      const here = tileCost(cur);
      for (let d = 0; d < 8; d++) {
        const nx = cx + DX[d];
        const ny = cy + DY[d];
        if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
        const next = ny * size + nx;
        if (closed[next] === stamp || !passable(next)) continue;
        if (d > 3 && (!passable(cy * size + nx) || !passable(ny * size + cx))) continue;
        const step = d > 3 ? Math.SQRT2 : 1;
        const cost = g[cur] + step * 0.5 * (here + tileCost(next)) + slopeCost * Math.abs(height[next] - height[cur]);
        if (seen[next] === stamp && cost >= g[next]) continue;
        seen[next] = stamp;
        g[next] = cost;
        parent[next] = cur;
        this.push(next, cost + heuristic(nx, ny));
      }
    }
    return null;
  }

  trace(node) {
    const tiles = [];
    for (let i = node; i !== -1; i = this.parent[i]) tiles.push(i);
    return tiles.reverse();
  }

  findTiles(start, goal, { x, y, reach }) {
    const { size, walk } = this.world;
    const gx = goal % size;
    const gy = (goal / size) | 0;
    const slack = Math.max(0, reach);
    return this.search(
      start,
      (i) => i === goal || (reach > 0 && Math.hypot((i % size) + 0.5 - x, ((i / size) | 0) + 0.5 - y) <= reach + 1e-6),
      (tx, ty) => {
        const dx = Math.abs(tx - gx);
        const dy = Math.abs(ty - gy);
        const octile = dx > dy ? dx + 0.41421 * dy : dy + 0.41421 * dx;
        return Math.max(0, octile - slack * 1.42) * ROAD_COST;
      },
      (i) => walk[i] === 1,
      (i) => this.walkCost(i),
      SLOPE_COST,
    );
  }

  findRoute(start, goal, { detour = () => 0 } = {}) {
    const { size, walk, road, terrain, buildingGrid } = this.world;
    const gx = goal % size;
    const gy = (goal / size) | 0;
    return this.search(
      start,
      (i) => i === goal,
      (tx, ty) => Math.max(Math.abs(tx - gx), Math.abs(ty - gy)) * PAVED_COST,
      (i) => walk[i] === 1 && !buildingGrid[i],
      (i) => (road[i] === 2 ? PAVED_COST : (road[i] === 1 ? 0.85 : TERRAIN_COST[terrain[i]]) + detour(i)),
      SLOPE_COST * 1.8,
    );
  }

  lineCost(ax, ay, bx, by) {
    const { size, walk, height } = this.world;
    const length = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(1, Math.ceil(length / 0.25));
    const px = (-(by - ay) / (length || 1)) * BODY_RADIUS;
    const py = ((bx - ax) / (length || 1)) * BODY_RADIUS;
    let cost = 0;
    let previous = -1;
    for (let s = 0; s <= steps; s++) {
      const x = ax + ((bx - ax) * s) / steps;
      const y = ay + ((by - ay) * s) / steps;
      const i = (y | 0) * size + (x | 0);
      if (!walk[i] || !walk[((y + py) | 0) * size + ((x + px) | 0)] || !walk[((y - py) | 0) * size + ((x - px) | 0)]) return Infinity;
      cost += this.walkCost(i) * (s === 0 || s === steps ? 0.5 : 1);
      if (i !== previous && previous !== -1) cost += (SLOPE_COST * Math.abs(height[i] - height[previous]) * steps) / length;
      previous = i;
    }
    return (cost * length) / steps;
  }

  smooth(from, tiles) {
    const { size } = this.world;
    const points = tiles.map((i) => ({ x: (i % size) + 0.5, y: ((i / size) | 0) + 0.5 }));
    const travelled = tiles.map((i) => this.g[i]);
    points[0] = from;
    const path = [];
    let at = 0;
    while (at < points.length - 1) {
      let next = at + 1;
      for (let probe = at + 2; probe < Math.min(points.length, at + SMOOTH_WINDOW); probe++) {
        const direct = this.lineCost(points[at].x, points[at].y, points[probe].x, points[probe].y);
        if (direct === Infinity) break;
        if (direct <= (travelled[probe] - travelled[at]) * 1.03 + 0.05) next = probe;
      }
      const a = points[at];
      const b = points[next];
      const pieces = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 1.05));
      for (let p = 1; p < pieces; p++) path.push({ x: a.x + ((b.x - a.x) * p) / pieces, y: a.y + ((b.y - a.y) * p) / pieces });
      path.push(b);
      at = next;
    }
    return path;
  }
}
