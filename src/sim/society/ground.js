import { TERRAIN } from "../../shared/content.js";

const REFRESH_SECONDS = 3;
const BODY = 0.24;
const NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

export function createGround(world) {
  const size = world.size;
  const total = size * size;
  const footprint = new Uint8Array(total);
  const open = new Uint8Array(total);
  const region = new Int32Array(total);
  const cameFrom = new Int32Array(total);
  const visited = new Uint32Array(total);
  const queue = new Int32Array(total);
  let visit = 0;
  let age = Infinity;
  let knownBuildings = -1;
  let mainRegion = 0;
  let places = [];
  let fires = [];

  const inside = (tx, ty) => tx >= 0 && ty >= 0 && tx < size && ty < size;

  function isOpenTile(tx, ty) {
    return inside(tx, ty) && footprint[ty * size + tx] === 0 && world.isWalkable(tx, ty);
  }

  const isOpen = (x, y) => isOpenTile(Math.floor(x), Math.floor(y));

  function fits(x, y) {
    return isOpen(x - BODY, y - BODY) && isOpen(x + BODY, y - BODY) && isOpen(x - BODY, y + BODY) && isOpen(x + BODY, y + BODY);
  }

  function lineClear(ax, ay, bx, by) {
    const steps = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.25);
    for (let i = 1; i <= steps; i++) if (!fits(ax + ((bx - ax) * i) / steps, ay + ((by - ay) * i) / steps)) return false;
    return true;
  }

  function floodRegions() {
    region.fill(0);
    let label = 0;
    for (let start = 0; start < total; start++) {
      if (!open[start] || region[start]) continue;
      label++;
      let head = 0;
      let tail = 0;
      queue[tail++] = start;
      region[start] = label;
      while (head < tail) {
        const index = queue[head++];
        const tx = index % size;
        const ty = (index - tx) / size;
        for (let n = 0; n < 4; n++) {
          const nx = tx + NEIGHBOURS[n][0];
          const ny = ty + NEIGHBOURS[n][1];
          const next = ny * size + nx;
          if (!inside(nx, ny) || !open[next] || region[next]) continue;
          region[next] = label;
          queue[tail++] = next;
        }
      }
    }
  }

  function refresh() {
    age = 0;
    knownBuildings = world.buildings.size;
    footprint.fill(0);
    places = [];
    fires = [];
    for (const building of world.buildings.values()) {
      const place = { kind: building.kind, x: building.x + building.w / 2, y: building.y + building.h / 2, reach: Math.max(building.w, building.h) / 2 };
      places.push(place);
      if (building.status === "done" && building.kind === "campfire") fires.push({ ...place, radius: 5 });
      if (building.status === "done" && building.kind === "watchtower") fires.push({ ...place, radius: 9 });
      for (let ty = building.y; ty < building.y + building.h; ty++) {
        for (let tx = building.x; tx < building.x + building.w; tx++) if (inside(tx, ty)) footprint[ty * size + tx] = 1;
      }
    }
    for (let index = 0; index < total; index++) open[index] = isOpenTile(index % size, Math.floor(index / size)) ? 1 : 0;
    floodRegions();
    const middle = nearestOpen(world.center?.x ?? size / 2, world.center?.y ?? size / 2, { anyRegion: true, maxR: size });
    mainRegion = middle ? regionAt(middle.x, middle.y) : 0;
  }

  function tick(dt) {
    age += dt;
    if (age >= REFRESH_SECONDS || world.buildings.size !== knownBuildings) refresh();
  }

  function regionAt(x, y) {
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    return inside(tx, ty) ? region[ty * size + tx] : 0;
  }

  function nearestOpen(x, y, { anyRegion = false, maxR = 16 } = {}) {
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    let best = null;
    let bestDistance = Infinity;
    for (let r = 0; r <= maxR && !(best && bestDistance < (r - 1) ** 2); r++) {
      for (let ty = cy - r; ty <= cy + r; ty++) {
        const stride = Math.abs(ty - cy) === r || r === 0 ? 1 : 2 * r;
        for (let tx = cx - r; tx <= cx + r; tx += stride) {
          if (!isOpenTile(tx, ty) || (!anyRegion && region[ty * size + tx] !== mainRegion)) continue;
          const distance = (tx + 0.5 - x) ** 2 + (ty + 0.5 - y) ** 2;
          if (distance < bestDistance) {
            bestDistance = distance;
            best = { x: tx + 0.5, y: ty + 0.5 };
          }
        }
      }
    }
    return best;
  }

  function insideAny(circles, tx, ty) {
    for (const circle of circles) if ((tx + 0.5 - circle.x) ** 2 + (ty + 0.5 - circle.y) ** 2 < circle.radius ** 2) return true;
    return false;
  }

  function route(from, to, avoid = []) {
    const sx = Math.floor(from.x);
    const sy = Math.floor(from.y);
    const gx = Math.floor(to.x);
    const gy = Math.floor(to.y);
    if (!isOpenTile(sx, sy) || !isOpenTile(gx, gy) || regionAt(from.x, from.y) !== regionAt(to.x, to.y)) return null;
    const start = sy * size + sx;
    const goal = gy * size + gx;
    visit++;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    visited[start] = visit;
    while (head < tail) {
      const index = queue[head++];
      if (index === goal) break;
      const tx = index % size;
      const ty = (index - tx) / size;
      for (const [dx, dy] of NEIGHBOURS) {
        const nx = tx + dx;
        const ny = ty + dy;
        const next = ny * size + nx;
        if (!inside(nx, ny) || !open[next] || visited[next] === visit) continue;
        if (dx && dy && (!open[ty * size + nx] || !open[ny * size + tx])) continue;
        if (avoid.length && insideAny(avoid, nx, ny) && !insideAny(avoid, tx, ty)) continue;
        visited[next] = visit;
        cameFrom[next] = index;
        queue[tail++] = next;
      }
    }
    if (visited[goal] !== visit) return null;
    const tiles = [];
    for (let index = goal; index !== start; index = cameFrom[index]) tiles.push({ x: (index % size) + 0.5, y: Math.floor(index / size) + 0.5 });
    tiles.reverse();
    return straighten(from, tiles);
  }

  function straighten(from, tiles) {
    const points = [];
    let anchor = from;
    for (let i = 0; i < tiles.length; i++) {
      const next = tiles[i + 1];
      if (next && Math.hypot(next.x - anchor.x, next.y - anchor.y) < 8 && lineClear(anchor.x, anchor.y, next.x, next.y)) continue;
      points.push(tiles[i]);
      anchor = tiles[i];
    }
    return points;
  }

  function placeWithin(x, y, radius) {
    return places.some((place) => (place.x - x) ** 2 + (place.y - y) ** 2 < (radius + place.reach) ** 2);
  }

  return {
    size, tick, refresh, isOpen, fits, lineClear, regionAt, nearestOpen, route, placeWithin,
    isMain: (x, y) => mainRegion !== 0 && regionAt(x, y) === mainRegion,
    isForest: (x, y) => world.terrain[Math.floor(y) * size + Math.floor(x)] === TERRAIN.FOREST,
    isPasture: (x, y) => {
      const terrain = world.terrain[Math.floor(y) * size + Math.floor(x)];
      return terrain === TERRAIN.GRASS || terrain === TERRAIN.FERTILE;
    },
    get places() {
      return places;
    },
    get fires() {
      return fires;
    },
  };
}
