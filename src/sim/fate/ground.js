import { TERRAIN } from "../../shared/content.js";
import { tell } from "../chronicle.js";
import { doneOf } from "../Construction.js";

const PATIENCE = 20;
const LONGEST = 40;

const campOf = (sim) => doneOf(sim, "campfire")[0] ?? doneOf(sim, "storehouse")[0] ?? sim.world.center;

function strandedLands(sim) {
  const { world } = sim;
  const home = world.componentNear(campOf(sim));
  const lands = new Map();
  const visit = (spot) => {
    const tile = world.tileAt(spot.x, spot.y);
    const land = world.componentOf(tile);
    if (land && land !== home && !lands.has(land)) lands.set(land, tile);
  };
  for (const c of sim.living()) if (!c.inside) visit(c);
  for (const b of world.buildings.values()) if (b.door) visit(b.door);
  return { home, lands };
}

function layPath(world, from, home) {
  const { size } = world;
  const cost = new Int32Array(size * size).fill(-1);
  const back = new Int32Array(size * size).fill(-1);
  const { labels } = world.components();
  let frontier = [];
  for (let i = 0; i < labels.length; i++) if (labels[i] === labels[from]) {
    cost[i] = 0;
    frontier.push(i);
  }
  for (let depth = 0; depth < LONGEST && frontier.length; depth++) {
    const next = [];
    for (const i of frontier) {
      const x = i % size;
      const y = Math.floor(i / size);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const tx = x + dx;
        const ty = y + dy;
        if (tx < 1 || ty < 1 || tx >= size - 1 || ty >= size - 1) continue;
        const j = ty * size + tx;
        if (cost[j] >= 0 || world.buildingGrid[j]) continue;
        cost[j] = depth + 1;
        back[j] = i;
        if (labels[j] === home) return trace(back, j, labels, labels[from], home);
        next.push(j);
      }
    }
    frontier = next;
  }
  return null;
}

function trace(back, end, labels, start, home) {
  const tiles = [];
  for (let i = back[end]; i >= 0 && labels[i] !== start; i = back[i]) if (labels[i] !== home) tiles.push(i);
  return tiles;
}

function openPath(world, tiles) {
  for (const i of tiles) {
    const x = i % world.size;
    const y = Math.floor(i / world.size);
    if (world.nodeGrid[i]) world.removeNode(world.nodeGrid[i]);
    if (world.terrain[i] > TERRAIN.SHALLOW) continue;
    world.setHeight(x, y, 0.3);
    world.setTerrain(x, y, TERRAIN.SAND);
  }
  for (const i of tiles) world.pave(i, 1);
}

export function joinLands(sim) {
  const { state } = sim.fate;
  const { world } = sim;
  const { lands } = strandedLands(sim);
  if (!lands.size) {
    state.splitAt = null;
    return null;
  }
  state.splitAt ??= sim.time;
  if (sim.time - state.splitAt < PATIENCE) return null;
  state.splitAt = null;
  const bridges = world.healConnectivity({ minTiles: 6, maxLength: 16 });
  let kind = bridges.length ? "bridge" : null;
  for (let pass = 0; pass < 6; pass++) {
    const split = strandedLands(sim);
    const [tile] = split.lands.values();
    if (tile === undefined) break;
    const tiles = layPath(world, tile, split.home);
    if (!tiles?.length) break;
    openPath(world, tiles);
    kind ??= "path";
  }
  if (kind) tell(sim, "causeway", { kind });
  return kind;
}
