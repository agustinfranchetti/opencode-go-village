import {
  ANIMAL_KINDS,
  BUILDINGS,
  DAY_SECONDS,
  NODE_KINDS,
  SEASON_DAYS,
  SEASONS,
  START_STOCK,
  TERRAIN,
  WORLD_SIZE,
} from "../../src/shared/content.js";
import { createRng } from "../../src/shared/rng.js";

const { DEEP, SHALLOW, SAND, GRASS, FERTILE, FOREST, ROCK } = TERRAIN;

const NAMES = ["Martina", "Bruno", "Lucía", "Tadeo", "Renata", "Ismael", "Clara", "Fausto", "Olivia", "Simón", "Pilar", "Gael"];
const TRAITS = ["curioso", "terco", "generosa", "miedoso", "alegre", "callado", "ambiciosa", "leal", "soñadora", "bromista", "sabia", "inquieto"];
const COLORS = ["#e4572e", "#2e86ab", "#f3a712", "#669d31", "#a846a0", "#29bf9f", "#d64550", "#5b6ee1", "#e07be0", "#8c6d46", "#3fa7d6", "#c0ca33"];
const SKINS = ["#f2d0b1", "#e0ac84", "#c68a5e", "#9a623c", "#6e4427"];
const HAIRS = ["#2b1d14", "#5b3a1e", "#a8672b", "#d9b25f", "#8a8a8a", "#b1461f"];
const HAIR_STYLES = ["short", "long", "bun", "curly", "bald", "braid"];
const OUTFITS = ["tunic", "apron", "vest", "dress", "robe", "cloak"];

const LAYOUT = [
  ["campfire", 36, 37, 1],
  ["storehouse", 30, 33, 1],
  ["townhall", 39, 31, 1],
  ["kitchen", 32, 39, 1],
  ["well", 38, 40, 1],
  ["tavern", 41, 37, 1],
  ["market", 34, 43, 1],
  ["house", 26, 37, 1],
  ["house", 26, 41, 1],
  ["house", 29, 45, 1],
  ["house", 40, 45, 1],
  ["house", 45, 42, 1],
  ["house", 44, 33, 0.72],
  ["house", 34, 28, 0.38],
  ["workshop", 26, 32, 1],
  ["school", 38, 26, 0.55],
  ["shrine", 47, 37, 1],
  ["church", 30, 25, 1],
  ["watchtower", 22, 27, 1],
  ["garden", 38, 43, 1],
  ["statue", 37, 34, 1],
  ["farm", 24, 46, 1],
  ["farm", 21, 41, 1],
  ["farm", 28, 50, 1],
  ["storehouse", 45, 47, 0.08],
];

function valueNoise(seed) {
  const table = new Float32Array(4096);
  const rng = createRng(seed);
  for (let i = 0; i < table.length; i++) table[i] = rng.next();
  const at = (x, y) => table[(Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) & 4095];
  const smooth = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = smooth(x - x0);
    const fy = smooth(y - y0);
    const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
    const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
    return top + (bottom - top) * fy;
  };
}

function buildTerrain(seed, size) {
  const noise = valueNoise(seed);
  const terrain = new Array(size * size);
  const height = new Array(size * size);
  const riverX = (y) => 53 + Math.sin(y * 0.16) * 2.6 + Math.sin(y * 0.41) * 0.9;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const rough = noise(x * 0.09, y * 0.09) * 0.65 + noise(x * 0.21 + 40, y * 0.21) * 0.35;
      const town = Math.max(0, 1 - Math.hypot(x - 36, y - 37) / 17);
      const hill = Math.exp(-((x - 13) ** 2 + (y - 14) ** 2) / 95) * 3.3;
      const ridge = Math.exp(-((x - 63) ** 2 + (y - 50) ** 2) / 60) * 1.7;
      let h = 0.45 + rough * 1.15 * (1 - town * 0.8) + hill + ridge;
      const lake = Math.hypot((x - 54) / 9.5, (y - 14) / 7.5) + (noise(x * 0.2, y * 0.2) - 0.5) * 0.35;
      const river = y > 17 ? Math.abs(x + 0.5 - riverX(y)) : 99;
      const sea = y - (64 + Math.sin(x * 0.13) * 2.2 + (noise(x * 0.18, 9) - 0.5) * 3);
      let t = GRASS;
      if (lake < 1.12) t = SAND;
      if (river < 2.6) h = Math.min(h, 0.32);
      if (sea > -3) {
        t = SAND;
        h = Math.min(h, 0.22 + Math.max(0, -sea) * 0.1);
      }
      if (lake < 1.25) h = Math.min(h, 0.25 + Math.max(0, lake - 1) * 1.4);
      if (lake < 0.98 || river < 1.35 || sea > 0) {
        t = SHALLOW;
        h = 0;
      }
      if (lake < 0.68 || river < 0.45 || sea > 2.4) t = DEEP;
      if (t === GRASS) {
        const woods = noise(x * 0.11 + 90, y * 0.11 + 20);
        const outside = Math.hypot(x - 36, y - 37) > 15;
        if (hill > 1.7) t = ROCK;
        else if (outside && (woods > 0.52 || (x < 20 && y > 22 && y < 40))) t = FOREST;
        else if (Math.hypot(x - 25, y - 47) < 8) t = FERTILE;
      }
      terrain[i] = t;
      height[i] = Math.round(h * 1000) / 1000;
    }
  }
  return { terrain, height, riverX };
}

function doorFor(kind, x, y, w, h, toward) {
  if (BUILDINGS[kind].door === false) return { x: x + Math.floor(w / 2), y: y + h };
  const dx = toward.x - (x + w / 2);
  const dy = toward.y - (y + h / 2);
  if (Math.abs(dx) > Math.abs(dy)) return { x: dx > 0 ? x + w : x - 1, y: y + Math.floor(h / 2) };
  return { x: x + Math.floor(w / 2), y: dy > 0 ? y + h : y - 1 };
}

export function makeSnapshot({ seed = 7, size = WORLD_SIZE, season = "summer", hour = 9.5, weather = "clear", citizens = 12 } = {}) {
  const rng = createRng(seed);
  const { terrain, height, riverX } = buildTerrain(seed, size);
  const road = new Array(size * size).fill(0);
  const wear = new Array(size * size).fill(0);
  const idx = (x, y) => y * size + x;
  const taken = new Set();
  const center = { x: 36, y: 37 };

  const buildings = LAYOUT.map(([kind, x, y, progress], n) => {
    const { w, h, cost, labor } = BUILDINGS[kind];
    let base = 0;
    for (let ty = y; ty < y + h; ty++) for (let tx = x; tx < x + w; tx++) base += height[idx(tx, ty)] / (w * h);
    for (let ty = y; ty < y + h; ty++) {
      for (let tx = x; tx < x + w; tx++) {
        height[idx(tx, ty)] = Math.round(base * 1000) / 1000;
        taken.add(idx(tx, ty));
      }
    }
    const done = progress >= 1;
    const building = {
      id: `b${n + 1}`,
      kind,
      x,
      y,
      w,
      h,
      name: `${kind} ${n + 1}`,
      ownerId: kind === "house" ? `v${n - 6}` : null,
      builtBy: `v${(n % 12) + 1}`,
      status: done ? "done" : "site",
      need: { ...cost },
      delivered: Object.fromEntries(Object.entries(cost).map(([item, amount]) => [item, Math.min(amount, Math.ceil(amount * Math.min(1, progress * 1.6 + 0.1)))])),
      labor,
      laborDone: labor * progress,
      door: doorFor(kind, x, y, w, h, center),
      createdAt: n,
    };
    if (kind === "farm") building.crop = { stage: [1, 0.55, 0.2][n % 3], tended: 1 };
    return building;
  });

  const pave = (ax, ay, bx, by, level) => {
    let x = ax;
    let y = ay;
    while (x !== bx || y !== by) {
      if (!taken.has(idx(x, y)) && terrain[idx(x, y)] > SHALLOW) road[idx(x, y)] = Math.max(road[idx(x, y)], level);
      if (Math.abs(bx - x) > Math.abs(by - y)) x += Math.sign(bx - x);
      else y += Math.sign(by - y);
    }
  };
  for (const b of buildings) if (b.kind !== "farm") pave(b.door.x, b.door.y, 36, 38, b.status === "done" ? 2 : 1);
  pave(36, 38, 36, 62, 1);
  pave(36, 38, 62, 38, 2);
  pave(36, 38, 16, 38, 1);

  const bridgeY = 38;
  const bridgeTiles = [];
  for (let x = Math.floor(riverX(bridgeY)) - 4; x < riverX(bridgeY) + 4; x++) {
    if (terrain[idx(x, bridgeY)] <= SHALLOW) bridgeTiles.push({ x, y: bridgeY });
  }
  for (const tile of bridgeTiles) road[idx(tile.x, tile.y)] = 2;

  const nodes = [];
  const near = new Set();
  for (const b of buildings) {
    for (let y = b.y - 1; y <= b.y + b.h; y++) for (let x = b.x - 1; x <= b.x + b.w; x++) near.add(idx(x, y));
  }
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const i = idx(x, y);
      const t = terrain[i];
      if (near.has(i) || road[i] || t <= SHALLOW || t === SAND) continue;
      const far = Math.hypot(x - center.x, y - center.y);
      const roll = rng.next();
      let kind = null;
      if (t === FOREST && roll < 0.42) kind = "tree";
      else if (t === FOREST && roll < 0.47) kind = "berry";
      else if (t === ROCK && roll < 0.24) kind = "rock";
      else if (t === ROCK && roll < 0.3) kind = "tree";
      else if (t === GRASS && far > 9 && roll < 0.045) kind = "tree";
      else if (t === GRASS && far > 7 && roll < 0.06) kind = "berry";
      else if (t === GRASS && far > 12 && roll < 0.068) kind = "rock";
      if (!kind) continue;
      const max = NODE_KINDS[kind].max;
      nodes.push({ id: `n${nodes.length + 1}`, kind, x, y, amount: rng.chance(0.75) ? max : rng.int(0, max), max, variant: rng.int(0, 7), growth: rng.chance(0.85) ? 1 : rng.range(0.25, 1) });
    }
  }
  const blocked = new Set([...taken, ...nodes.map((n) => idx(n.x, n.y))]);

  const openSpot = (cx, cy, r) => {
    for (let tries = 0; tries < 200; tries++) {
      const x = Math.floor(cx + rng.range(-r, r));
      const y = Math.floor(cy + rng.range(-r, r));
      if (x > 0 && y > 0 && x < size && y < size && terrain[idx(x, y)] > SHALLOW && !blocked.has(idx(x, y))) return { x: x + 0.5, y: y + 0.5 };
    }
    return { x: cx, y: cy };
  };

  const people = Array.from({ length: citizens }, (_, n) => ({
    id: `v${n + 1}`,
    name: NAMES[n % NAMES.length],
    age: rng.int(18, 70),
    trait: TRAITS[n % TRAITS.length],
    bio: "",
    modelId: "mock:mock",
    modelName: "Mock",
    color: COLORS[n % COLORS.length],
    look: { skin: rng.pick(SKINS), hair: rng.pick(HAIRS), hairStyle: rng.pick(HAIR_STYLES), outfit: rng.pick(OUTFITS) },
    ...openSpot(center.x, center.y, 7),
    facing: rng.range(-Math.PI, Math.PI),
    needs: { food: rng.range(0.3, 1), energy: rng.range(0.4, 1), social: rng.range(0.3, 1), purpose: rng.range(0.4, 1) },
    health: 1,
    mood: rng.range(0.4, 1),
    alive: true,
    inventory: {},
    homeId: `b${(n % 5) + 8}`,
    tradeId: null,
    skills: {},
    relations: {},
    belief: { faith: rng.next(), fear: rng.range(0, 0.4), seen: 0, opinion: "" },
    goal: "Construir una casa junto al río",
    task: null,
    conversation: null,
    thought: "",
    busy: false,
  }));

  const herd = [["sheep", 7, 47, 52], ["deer", 5, 17, 48], ["chicken", 6, 29, 42], ["wolf", 2, 12, 22], ["bear", 1, 10, 30]];
  const animals = herd.flatMap(([kind, count, x, y]) =>
    Array.from({ length: count }, (_, n) => ({ id: `${kind}${n + 1}`, kind, ...openSpot(x, y, 4), facing: rng.range(-Math.PI, Math.PI), hp: ANIMAL_KINDS[kind].hp, state: "graze" })),
  );

  const day = SEASONS.indexOf(season) * SEASON_DAYS + 1;
  return {
    world: {
      seed,
      size,
      terrain,
      height,
      road,
      wear,
      center,
      landmarks: [
        { id: "center", x: 36, y: 38 },
        { id: "lake", x: 46, y: 20 },
        { id: "forest", x: 18, y: 30 },
        { id: "hill", x: 14, y: 16 },
        { id: "beach", x: 34, y: 61 },
      ],
      bridges: [
        {
          id: "bridge1",
          x: bridgeTiles[0].x,
          y: bridgeY,
          w: bridgeTiles.length,
          h: 1,
          axis: "x",
          deck: 0.42,
          from: { x: bridgeTiles[0].x - 0.5, y: bridgeY + 0.5 },
          to: { x: bridgeTiles.at(-1).x + 1.5, y: bridgeY + 0.5 },
          tiles: bridgeTiles,
        },
      ],
      nodes,
      buildings,
    },
    citizens: people,
    animals,
    fish: 40,
    stock: { ...START_STOCK },
    society: { proposals: [], laws: [], history: [], trades: [] },
    climate: { weather, season, temperature: 20 },
    time: ((day - 1) * 24 + hour) * (DAY_SECONDS / 24),
    day,
    hour,
    paused: false,
    speed: 1,
    language: "es",
    avatar: { active: false, form: "human", name: "", x: center.x, y: center.y + 3, facing: 0, moving: false, carry: null, act: null },
    rival: { name: "Nyx", temper: "trickster", mana: 40, enabled: true, faith: 0.2, log: [] },
    minds: {},
  };
}

export function daylight(hour) {
  return Math.max(0, Math.min(1, (Math.sin(((hour - 6) / 12) * Math.PI) + 0.12) * 2.4));
}

const ROUTINES = [
  ["gather", "work", "wood"],
  ["talk", "talk", null],
  ["wander", "walk", null],
  ["farm", "work", null],
  ["cook", "work", "meal"],
  ["build", "work", "stone"],
  ["sleep", "sleep", null],
  ["eat", "eat", "berries"],
  ["wander", "walk", "wood"],
  ["relax", "idle", null],
  ["pray", "work", null],
  ["celebrate", "work", null],
];

export function makeTickState(snapshot, elapsed) {
  const time = snapshot.time + elapsed;
  const hour = ((time % DAY_SECONDS) / DAY_SECONDS) * 24;
  const roam = (entity, n, radius, speed) => {
    const angle = (elapsed * speed) / radius + n * 2.3;
    return { x: entity.x + Math.cos(angle) * radius - radius, y: entity.y + Math.sin(angle) * radius, facing: Math.atan2(Math.cos(angle), -Math.sin(angle)) };
  };
  return {
    time,
    day: Math.floor(time / DAY_SECONDS) + 1,
    hour,
    light: daylight(hour),
    weather: snapshot.climate.weather,
    citizens: snapshot.citizens.map((c, n) => {
      const [action, step, carry] = ROUTINES[n % ROUTINES.length];
      const moving = step === "walk";
      const pose = moving ? roam(c, n, 1.4, 1.2) : { x: c.x, y: c.y, facing: c.facing };
      return { id: c.id, ...pose, action, step, moving, busy: n % 5 === 0, mood: c.mood, health: c.health, needs: c.needs, alive: c.alive, carry, talkingTo: null, sleeping: step === "sleep", react: null };
    }),
    animals: snapshot.animals.map((a, n) => ({ id: a.id, kind: a.kind, ...roam(a, n, 1.1, 0.4), state: n % 3 ? "walk" : "graze" })),
    avatar: snapshot.avatar,
  };
}
