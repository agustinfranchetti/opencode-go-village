import {
  ANIMAL_KINDS, BUILDINGS, CARRY_LIMIT, DAY_SECONDS, ITEMS, NEEDS, NODE_KINDS, POWERS, SEASONS, TERRAFORM_MODES, TERRAIN, WEATHERS,
} from "../shared/content.js";
import {
  fold, findNumbers, findWords, firstWord, toId, BUILDING_WORDS, HOUR_WORDS, ITEM_WORDS, LAW_WORDS, NEED_WORDS, NODE_WORDS,
  SEASON_WORDS, SPECIES_WORDS, WEATHER_WORDS,
} from "./lexicon.js";
import {
  EVERYONE, buildingCentre, landmark, livingCitizens, readPoint, resolveBuilding, resolveCitizen, resolveCitizens, resolvePlace, worldSize,
} from "./resolve.js";
import {
  burnable, clamp, cleanLine, distance, forgetBuilding, godName, hurt, interrupt, isWaterTerrain, mourn, numberIn, place, remember,
  removeBuilding, reroute, settle, slay, speak, stir, touchBuilding, witness,
} from "./body.js";
import { normalizeOrder } from "./orders.js";
import { startTask } from "../sim/tasks.js";
import { buildingName, completeBuilding } from "../sim/Construction.js";
import { isAdult, relationOf } from "../sim/Citizen.js";
import { tell } from "../sim/chronicle.js";
import { feel } from "../sim/feelings.js";
import { suited } from "../sim/fate/bonds.js";
import { leaveConversation } from "../sim/social.js";
import { canBurn, ignite } from "../sim/fate/fire.js";
import { fallIll, recover } from "../sim/fate/fever.js";

const ALIASES = {
  spawn: "spawn_animal", animals: "spawn_animal", spawn_citizen: "spawn_villager", smite: "lightning", teleport: "move",
  feed: "need", resource: "stock", ban: "law", rename: "persona", love: "bond", remove: "destroy", burn: "destroy", thunder: "lightning",
};
const MODE_WORDS = {
  raise: ["subir", "elevar", "montana", "colina", "raise", "mountain", "hill"],
  lower: ["bajar", "hundir", "lower", "sink", "valle", "valley"],
  water: ["agua", "lago", "water", "lake", "flood"],
  land: ["tierra", "secar", "land", "ground", "dry", "island", "isla"],
  sand: ["arena", "playa", "sand", "beach", "desert", "desierto"],
  fertile: ["fertil", "tierra fertil", "fertile", "soil"],
  rock: ["roca", "piedra", "rock", "stone"],
};
const NAME_POOL = {
  es: ["Amparo", "Benicio", "Catalina", "Dalmiro", "Eulalia", "Fermín", "Greta", "Hilario", "Inés", "Jacinto", "Leonor", "Máximo", "Nieves", "Octavio", "Pilar", "Quintín", "Renata", "Salvador", "Úrsula", "Vicente"],
  en: ["Ada", "Barnaby", "Clementine", "Dorian", "Edith", "Fletcher", "Greta", "Hollis", "Imogen", "Jasper", "Leonora", "Magnus", "Nell", "Otis", "Primrose", "Quentin", "Rowena", "Silas", "Tabitha", "Wendell"],
};

const fail = (error, extra = {}) => ({ ok: false, error, ...extra });
const done = (params, affected = [], extra = {}) => ({ ok: true, params, affected, ...extra });
const round = (n) => Math.round(n * 100) / 100;
const spot = (p) => ({ x: round(p.x), y: round(p.y) });

function people(ctx, ref, { dead = false } = {}) {
  if (ref === undefined || ref === null || ref === "") return fail("missing_citizen");
  const pool = dead && typeof ref === "string" ? { citizens: ctx.sim.citizens.filter((c) => c.alive === false) } : null;
  const buried = pool && !EVERYONE.test(fold(ref)) ? resolveCitizen(pool, ref) : null;
  const found = buried ? [buried] : resolveCitizens(ctx.sim, ref, { dead });
  if (!found.length) return fail("unknown_citizen", { asked: ref });
  const wanted = found.filter((c) => (dead ? c.alive === false : c.alive !== false));
  if (!wanted.length) return fail(dead ? "already_alive" : "dead", { affected: found.map((c) => c.id) });
  return { list: wanted, ref: wanted.length > 1 || (typeof ref === "string" && EVERYONE.test(fold(ref))) ? (Array.isArray(ref) ? wanted.map((c) => c.id) : "all") : wanted[0].id };
}

function around(sim, centre, radius) {
  const size = worldSize(sim);
  const tiles = [];
  for (let ty = Math.max(0, Math.floor(centre.y - radius)); ty <= Math.min(size - 1, Math.floor(centre.y + radius)); ty++) {
    for (let tx = Math.max(0, Math.floor(centre.x - radius)); tx <= Math.min(size - 1, Math.floor(centre.x + radius)); tx++) {
      const d = Math.hypot(tx + 0.5 - centre.x, ty + 0.5 - centre.y);
      if (d <= radius || (tx === Math.floor(centre.x) && ty === Math.floor(centre.y))) tiles.push({ tx, ty, d });
    }
  }
  return tiles.sort((a, b) => a.d - b.d);
}

function alongPath(sim, path, radius) {
  const tiles = new Map();
  for (const [i, p] of path.entries()) {
    const q = path[Math.min(i + 1, path.length - 1)];
    const steps = Math.max(1, Math.ceil(distance(p, q) / 0.5));
    for (let n = 0; n < steps; n++) {
      for (const tile of around(sim, { x: p.x + ((q.x - p.x) * n) / steps, y: p.y + ((q.y - p.y) * n) / steps }, radius)) {
        const key = `${tile.tx},${tile.ty}`;
        if (!(tiles.get(key)?.d <= tile.d)) tiles.set(key, tile);
      }
    }
  }
  return [...tiles.values()];
}

const pathOf = (sim, raw) => (Array.isArray(raw.points) ? raw.points.slice(0, 60).map((p) => readPoint(sim, { x: p?.x, y: p?.y })).filter(Boolean) : []);

const footprintHas = (b, tx, ty) => tx >= b.x && tx < b.x + b.w && ty >= b.y && ty < b.y + b.h;
const buildingAt = (sim, x, y) => [...sim.world.buildings.values()].find((b) => footprintHas(b, Math.floor(x), Math.floor(y))) ?? null;
const heightOf = (sim, tx, ty) => sim.world.height[sim.world.idx(tx, ty)];
const terrainOf = (sim, tx, ty) => sim.world.terrain[sim.world.idx(tx, ty)];

function defaultSpot(sim, landmarkId, spread = 4) {
  const base = landmark(sim, landmarkId) ?? sim.world.center;
  return sim.world.nearestWalkable(base.x + sim.rng.range(-spread, spread), base.y + sim.rng.range(-spread, spread), 20) ?? { ...sim.world.center };
}

function sweepDrowned(sim) {
  const lost = [];
  for (const b of [...sim.world.buildings.values()]) {
    let wet = false;
    for (let ty = b.y; ty < b.y + b.h && !wet; ty++) for (let tx = b.x; tx < b.x + b.w && !wet; tx++) wet = isWaterTerrain(terrainOf(sim, tx, ty));
    if (wet) {
      removeBuilding(sim, b);
      lost.push(b.id);
    }
  }
  for (const n of [...sim.world.nodes.values()]) if (isWaterTerrain(terrainOf(sim, n.x, n.y))) sim.world.removeNode(n.id);
  return lost;
}

function damageBuilding(sim, building, severity) {
  if (building.status !== "done" || severity >= 1) {
    removeBuilding(sim, building);
    return "destroyed";
  }
  building.status = "site";
  building.damaged = true;
  building.need = { ...(building.need ?? BUILDINGS[building.kind].cost) };
  building.delivered = { ...building.need };
  building.labor = building.labor || BUILDINGS[building.kind].labor;
  building.laborDone = round(building.labor * (1 - severity));
  if (building.crop) building.crop = { ...building.crop, stage: 0 };
  sim.settled?.delete(building.id);
  for (const c of livingCitizens(sim)) if (c.inside === building.id) interrupt(sim, c);
  touchBuilding(sim, building);
  return "damaged";
}

function spawnAnimal(ctx) {
  const { sim, raw } = ctx;
  const species = toId({ ...ANIMAL_KINDS, fish: null }, raw.species) ?? toId(SPECIES_WORDS, raw.species ?? raw.kind ?? raw.animal);
  if (!species) return fail("unknown_species", { asked: raw.species ?? null, options: [...Object.keys(ANIMAL_KINDS), "fish"] });
  const count = Math.round(numberIn(raw.count ?? raw.amount, 1, 40, 1));
  if (species === "fish") {
    const before = sim.wildlife.fish;
    sim.wildlife.fish = clamp(before + count, 0, 60);
    const added = sim.wildlife.fish - before;
    if (added <= 0) return fail("waters_full");
    const lake = landmark(sim, "lake") ?? sim.world.center;
    return done({ species, count: Math.round(added), ...spot(lake) }, [], { deed: { kind: "help", strength: 0.4, at: lake } });
  }
  const predator = ANIMAL_KINDS[species].predator;
  const at = readPoint(sim, raw) ?? defaultSpot(sim, predator ? "forest" : species === "deer" ? "forest" : "center", 7);
  const before = new Set(sim.wildlife.animals.map((a) => a.id));
  const ground = sim.world.nearestWalkable(at.x, at.y, 40) ?? at;
  sim.wildlife.spawn(species, count, ground.x, ground.y);
  const born = sim.wildlife.animals.filter((a) => !before.has(a.id));
  if (!born.length) return fail("no_room");
  return done({ species, count: born.length, ...spot(ground) }, born.map((a) => a.id), {
    deed: predator
      ? { kind: "harm", strength: 0.7, at: ground, text: speak(sim, `De la nada aparecieron ${born.length > 1 ? "bestias" : "una bestia"} cerca nuestro.`, "Beasts appeared near us out of nowhere.") }
      : { kind: "wonder", strength: 0.6, at: ground, text: speak(sim, "Vi aparecer animales donde no había nada.", "I saw animals appear where there was nothing.") },
  });
}

function expectChild(ctx, parent, partner) {
  const { sim, raw, who } = ctx;
  const count = Math.round(numberIn(raw.count, 1, 5, 1));
  const natural = [parent, partner].some((c) => c.look.gender === "f") && parent.look.gender !== partner.look.gender;
  const waiting = sim.fate.state.cradles.length;
  for (let i = 0; i < count; i++) sim.fate.state.cradles.push({ a: parent.id, b: partner.id, natural, due: sim.time + (0.15 + (waiting + i) * 0.05) * DAY_SECONDS });
  const names = { a: parent.name.split(" ")[0], b: partner.name.split(" ")[0] };
  tell(sim, "expecting", names, { a: parent.id, b: partner.id, aName: parent.name, bName: partner.name });
  for (const c of [parent, partner]) {
    feel(sim, c, "expecting");
    remember(sim, c, speak(sim, `Vamos a tener una criatura. ${capital(who)} lo quiso así.`, `We are going to have a child. ${capital(who)} willed it.`), 1);
  }
  return done({ name: null, parents: [parent.name, partner.name], count, ...spot(parent) }, [parent.id, partner.id], { expecting: true, deed: { kind: "help", strength: 0.7, at: parent } });
}

function familyOf(ctx) {
  const { sim, raw } = ctx;
  const [parent, named] = [raw.parents ?? []].flat().slice(0, 2).map((ref) => resolveCitizen(sim, ref)).filter((c) => c?.alive);
  if (!parent || !sim.fate || !isAdult(parent)) return null;
  const fits = (c) => c !== parent && isAdult(c) && !c.cradle;
  const love = sim.citizen(parent.partnerId);
  const closest = livingCitizens(sim).filter((c) => fits(c) && !c.parents?.includes(parent.id) && !parent.parents?.includes(c.id)).sort((a, b) => suited(parent, b) - suited(parent, a) || (a.look.gender === parent.look.gender) - (b.look.gender === parent.look.gender) || (parent.relations[b.id]?.affinity ?? 0) - (parent.relations[a.id]?.affinity ?? 0))[0];
  const partner = [named, love, closest].find((c) => c?.alive && fits(c));
  return partner ? [parent, partner] : null;
}

function spawnVillager(ctx) {
  const { sim, raw } = ctx;
  const family = familyOf(ctx);
  if (family) return expectChild(ctx, ...family);
  const count = Math.round(numberIn(raw.count, 1, 12, 1));
  const at = readPoint(sim, raw) ?? defaultSpot(sim, "center", 3);
  const born = [];
  const models = [...sim.citizens, ...(sim.roster ?? [])].filter((c) => c.modelId);
  const asked = cleanLine(raw.model, 120);
  const known = asked ? models.find((c) => [c.modelId, c.modelName].some((m) => m && fold(m).includes(fold(asked)))) : null;
  for (let i = 0; i < count; i++) {
    const taken = new Set(sim.citizens.map((c) => fold(c.name)));
    const pool = NAME_POOL[sim.language === "en" ? "en" : "es"].filter((n) => !taken.has(fold(n)));
    let name = cleanLine(raw.name, 40);
    if (!name || i > 0) name = pool.length ? sim.rng.pick(pool) : `${speak(sim, "Peregrino", "Pilgrim")} ${sim.citizens.length + 1}`;
    else if (taken.has(fold(name))) name = `${name} ${["II", "III", "IV", "V", "VI", "VII"].find((s) => !taken.has(fold(`${name} ${s}`))) ?? sim.citizens.length + 1}`;
    const model = known ?? (models.length ? sim.rng.pick(models) : {});
    const ground = sim.world.nearestWalkable(at.x + (i ? sim.rng.range(-2, 2) : 0), at.y + (i ? sim.rng.range(-2, 2) : 0), 40) ?? at;
    const citizen = sim.addCitizen({
      name, modelId: model.modelId, modelName: model.modelName, color: /^#[0-9a-f]{6}$/i.test(raw.color ?? "") ? raw.color : model.color, x: ground.x, y: ground.y,
      trait: cleanLine(raw.trait, 60) || undefined, bio: cleanLine(raw.bio, 240) || undefined,
      ...(Number.isFinite(Number(raw.age ?? NaN)) && { age: Math.round(numberIn(raw.age, 4, 90, 30)) }),
    });
    if (!citizen) continue;
    remember(sim, citizen, speak(sim, `Desperté en este valle hecho de luz. ${capital(ctx.who)} me trajo.`, `I woke in this valley, made of light. ${capital(ctx.who)} brought me here.`), 0.9);
    born.push(citizen);
  }
  if (!born.length) return fail("no_room");
  const names = born.map((c) => c.name).join(", ");
  return done({ name: born[0].name, names: born.map((c) => c.name), model: born[0].modelId ?? null, count: born.length, ...spot(born[0]) }, born.map((c) => c.id), {
    deed: { kind: "wonder", strength: 0.9, at: born[0], text: speak(sim, `Vi nacer de la luz a ${names}.`, `I saw ${names} step out of the light.`) },
  });
}

const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function plant(ctx) {
  const { sim, raw } = ctx;
  const node = toId(NODE_KINDS, raw.node) ?? toId(NODE_WORDS, raw.node ?? raw.kind ?? "tree");
  if (!NODE_KINDS[node]) return fail("unknown_node", { asked: raw.node ?? null, options: Object.keys(NODE_KINDS) });
  const at = readPoint(sim, raw) ?? defaultSpot(sim, "center", 9);
  const wanted = numberIn(raw.count, 1, 80, null);
  const radius = numberIn(raw.radius, 0, 10, wanted ? Math.min(10, 1 + Math.sqrt(wanted)) : 2);
  const limit = Math.round(wanted ?? Math.max(1, Math.PI * radius * radius * { tree: 0.3, berry: 0.2, rock: 0.14 }[node]));
  const doors = new Set([...sim.world.buildings.values()].filter((b) => b.door).map((b) => `${Math.floor(b.door.x)},${Math.floor(b.door.y)}`));
  const occupied = new Set([...sim.world.nodes.values()].map((n) => `${n.x},${n.y}`));
  const standing = new Set(livingCitizens(sim).map((c) => `${Math.floor(c.x)},${Math.floor(c.y)}`));
  const created = [];
  const mine = new Set();
  const open = around(sim, at, Math.max(radius, 0.7)).filter(({ tx, ty }) => sim.world.isWalkable(tx, ty) && !buildingAt(sim, tx, ty) && !sim.world.road[sim.world.idx(tx, ty)]);
  const nearDoor = (tx, ty) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => doors.has(`${tx + dx},${ty + dy}`));
  const crowded = (tx, ty) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (mine.has(`${tx + dx},${ty + dy}`)) return true;
    return false;
  };
  const ordered = open.map((t, i) => ({ ...t, order: i === 0 ? -1 : t.d + sim.rng.next() * radius * 1.4 })).sort((a, b) => a.order - b.order);
  for (const { tx, ty } of ordered) {
    if (created.length >= limit) break;
    const key = `${tx},${ty}`;
    if (occupied.has(key) || standing.has(key) || nearDoor(tx, ty) || crowded(tx, ty)) continue;
    const { max } = NODE_KINDS[node];
    const made = sim.world.addNode(node, tx, ty, { amount: max, max, variant: sim.rng.int(0, 3), growth: 1 });
    if (!made) continue;
    mine.add(key);
    created.push(made);
  }
  if (!created.length) return fail(sim.world.isWater(at.x, at.y) ? "water" : "no_room", spot(at));
  reroute(sim, (p) => mine.has(`${Math.floor(p.x)},${Math.floor(p.y)}`));
  settle(sim);
  return done({ node, radius: round(radius), count: created.length, ...spot(at) }, created.map((n) => n.id ?? n), {
    deed: { kind: node === "berry" ? "help" : "wonder", strength: 0.5, at, text: speak(sim, "La tierra brotó de golpe delante de mí.", "The earth burst into growth before my eyes.") },
  });
}

function terraform(ctx) {
  const { sim, raw } = ctx;
  const mode = TERRAFORM_MODES.includes(raw.mode) ? raw.mode : toId(MODE_WORDS, raw.mode);
  if (!mode) return fail("unknown_mode", { asked: raw.mode ?? null, options: TERRAFORM_MODES });
  const path = pathOf(sim, raw);
  const at = path.length ? path[Math.floor(path.length / 2)] : readPoint(sim, raw) ?? defaultSpot(sim, "center", 12);
  const radius = numberIn(raw.radius, 0, 16, 3);
  const cover = (reach) => (path.length > 1 ? alongPath(sim, path, reach) : around(sim, at, reach));
  const amount = numberIn(raw.amount, 0.1, 3, 1.1);
  const world = sim.world;
  const buildingsBefore = new Map(world.buildings);
  const tiles = cover(Math.max(0.7, radius));
  const reach = Math.max(1, radius + 0.7);
  const falloffAt = (d) => { const s = clamp(1 - d / reach, 0, 1); return s * s * (3 - 2 * s); };
  const levelled = new Map();
  for (const b of world.buildings.values()) {
    const c = buildingCentre(b);
    levelled.set(b.id, falloffAt(Math.min(...(path.length > 1 ? path : [at]).map((p) => Math.hypot(c.x - p.x, c.y - p.y)))));
  }
  const changed = new Set();
  const touched = new Set();
  const shaped = new Set();
  const shape = (tx, ty, terrain, height) => {
    const i = world.idx(tx, ty);
    const before = [world.terrain[i], world.height[i]];
    if (terrain !== before[0]) world.setTerrain(tx, ty, terrain);
    if (Math.abs(world.height[i] - height) > 1e-4) world.setHeight(tx, ty, height);
    if (before[0] !== world.terrain[i] || Math.abs(before[1] - world.height[i]) > 1e-4) {
      changed.add(i);
      touched.add(`${tx},${ty}`);
    }
  };
  for (const { tx, ty, d } of tiles) {
    const terrain = terrainOf(sim, tx, ty);
    const height = heightOf(sim, tx, ty);
    const wet = isWaterTerrain(terrain);
    const building = buildingAt(sim, tx, ty);
    if (building && ["raise", "lower"].includes(mode)) {
      if (shaped.has(building.id)) continue;
      shaped.add(building.id);
    }
    const falloff = building ? levelled.get(building.id) : falloffAt(d);
    if (mode === "raise") {
      const next = clamp(height + amount * falloff, -3, 4);
      shape(tx, ty, wet && next > 0.08 ? (next > 0.35 ? TERRAIN.GRASS : TERRAIN.SAND) : terrain, next);
    } else if (mode === "lower") {
      const next = clamp(height - amount * falloff, -2.5, 4);
      shape(tx, ty, next > 0.02 ? terrain : next < -0.6 ? TERRAIN.DEEP : TERRAIN.SHALLOW, next);
    } else if (mode === "water") {
      if (wet && terrain === TERRAIN.DEEP) continue;
      const deep = d < radius * 0.6 && radius >= 1.5;
      shape(tx, ty, deep ? TERRAIN.DEEP : wet ? terrain : TERRAIN.SHALLOW, Math.min(height, -0.2 - 1.3 * falloff));
    } else if (mode === "land") {
      if (wet) shape(tx, ty, d > radius * 0.8 && radius > 2 ? TERRAIN.SAND : TERRAIN.GRASS, 0.25 + 0.35 * falloff);
    } else {
      const kind = { sand: TERRAIN.SAND, fertile: TERRAIN.FERTILE, rock: TERRAIN.ROCK }[mode];
      const lift = mode === "rock" && !building ? 0.35 * falloff : 0;
      shape(tx, ty, kind, Math.max(height, mode === "sand" ? 0.2 : 0.35) + lift);
    }
  }
  if (!changed.size) return fail("nothing_changed", { mode, ...spot(at) });
  if (mode === "water" && radius >= 1.5) {
    for (const { tx, ty } of cover(radius + 1.6)) {
      const terrain = terrainOf(sim, tx, ty);
      if (isWaterTerrain(terrain) || buildingAt(sim, tx, ty) || heightOf(sim, tx, ty) < 0.3) continue;
      shape(tx, ty, terrain === TERRAIN.ROCK ? terrain : TERRAIN.SAND, Math.min(heightOf(sim, tx, ty), 0.3));
    }
  }
  const drowned = sweepDrowned(sim);
  for (const [id, b] of buildingsBefore) {
    if (world.buildings.has(id) || drowned.includes(id)) continue;
    forgetBuilding(sim, b);
    sim.emit("destroyed", { building: id, kind: b.kind, name: b.name });
    drowned.push(id);
  }
  reroute(sim, (p) => touched.has(`${Math.floor(p.x)},${Math.floor(p.y)}`));
  const moved = settle(sim);
  const lines = {
    water: ["El agua se tragó la tierra.", "Water swallowed the land."], land: ["La tierra salió del agua.", "Land rose out of the water."],
    raise: ["El suelo se levantó como si respirara.", "The ground rose as if it were breathing."], lower: ["El suelo se hundió bajo nosotros.", "The ground sank beneath us."],
  };
  const [es, en] = lines[mode] ?? ["La tierra cambió de piel.", "The earth changed its skin."];
  return done({ mode, radius: round(radius), ...spot(at), ...(path.length > 1 && { points: path.map(spot) }) }, [...moved, ...drowned], {
    tiles: changed.size, movedCitizens: moved, lostBuildings: drowned,
    deed: { kind: drowned.length || moved.length ? "harm" : mode === "fertile" ? "help" : "wonder", strength: drowned.length ? 1 : 0.7, at, text: speak(sim, es, en) },
  });
}

function legalSite(sim, kind, at) {
  const { w, h } = BUILDINGS[kind];
  const tx = Math.floor(at.x);
  const ty = Math.floor(at.y);
  const exact = sim.world.canPlace(kind, tx, ty);
  if (exact.ok) return { x: tx, y: ty, moved: false };
  for (let r = 1; r <= 14; r++) {
    const ring = [];
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r) ring.push([dx, dy]);
    ring.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    for (const [dx, dy] of ring) {
      if (tx + dx < 0 || ty + dy < 0 || tx + dx + w > worldSize(sim) || ty + dy + h > worldSize(sim)) continue;
      if (sim.world.canPlace(kind, tx + dx, ty + dy).ok) return { x: tx + dx, y: ty + dy, moved: true, reason: exact.reason };
    }
  }
  const any = sim.world.findSite(kind, { near: at });
  return any ? { x: Math.floor(any.x), y: Math.floor(any.y), moved: true, reason: exact.reason } : null;
}

function build(ctx) {
  const { sim, raw, by } = ctx;
  const kind = BUILDINGS[raw.kind] ? raw.kind : toId(BUILDING_WORDS, raw.kind ?? raw.building);
  if (!kind) return fail("unknown_building_kind", { asked: raw.kind ?? null, options: Object.keys(BUILDINGS) });
  const spec = BUILDINGS[kind];
  const asked = readPoint(sim, raw);
  const site = asked ? legalSite(sim, kind, asked) : sim.world.findSite(kind, { near: sim.world.center });
  if (!site) return fail("no_site", { kind });
  const x = Math.floor(site.x);
  const y = Math.floor(site.y);
  const building = sim.world.addBuilding({
    kind, x, y, w: spec.w, h: spec.h, name: cleanLine(raw.name, 48) || buildingName(sim, kind), ownerId: null, builtBy: by, status: "site",
    need: { ...spec.cost }, delivered: { ...spec.cost }, labor: spec.labor, laborDone: 0, createdAt: sim.time,
    ...(cleanLine(raw.name, 48) && { autoNamed: false }), ...(kind === "farm" && { crop: { stage: 0.4, tended: 1 } }),
  });
  if (!building) return fail("no_site", { kind });
  completeBuilding(sim, building);
  const inside = (p) => p.x >= x - 0.2 && p.x < x + spec.w + 0.2 && p.y >= y - 0.2 && p.y < y + spec.h + 0.2;
  if (!spec.walkable) reroute(sim, inside);
  const moved = [];
  for (const c of livingCitizens(sim)) if (!spec.walkable && inside(c) && place(sim, c, building.door?.x ?? c.x, building.door?.y ?? c.y)) moved.push(c.id);
  const centre = buildingCentre(building);
  return done({ kind, name: building.name ?? null, x, y }, [building.id], {
    building: building.id, movedCitizens: moved,
    ...(site.moved ? { relocated: true, requested: spot(asked), because: site.reason, shift: round(distance(centre, asked)) } : { relocated: false }),
    deed: { kind: "help", strength: 0.9, at: centre, text: speak(sim, `${capital(ctx.who)} levantó ${article(kind)} en un parpadeo.`, `${capital(ctx.who)} raised a ${kind} in the blink of an eye.`) },
  });
}

const SPANISH_BUILDINGS = {
  campfire: "un fogón", storehouse: "un almacén", house: "una casa", farm: "una granja", kitchen: "una cocina", well: "un pozo", tavern: "una taberna",
  townhall: "un ayuntamiento", market: "un mercado", workshop: "un taller", school: "una escuela", shrine: "un altar", church: "una iglesia",
  watchtower: "una torre", garden: "un jardín", statue: "una estatua",
};
const article = (kind) => SPANISH_BUILDINGS[kind] ?? kind;

function finishSite(sim, building) {
  delete building.damaged;
  completeBuilding(sim, building);
}

function finishBuilding(ctx) {
  const { sim, raw, by } = ctx;
  const sites = [...sim.world.buildings.values()].filter((b) => b.status !== "done");
  const ref = raw.building ?? raw.target;
  if (!sites.length && (!ref || EVERYONE.test(fold(ref)))) return fail("no_sites");
  if (typeof ref === "string" && EVERYONE.test(fold(ref)) && sites.length) {
    for (const s of sites) finishSite(sim, s);
    return done({ building: "all", count: sites.length }, sites.map((s) => s.id), { deed: { kind: "help", strength: 0.8, at: sim.world.center, everywhere: true } });
  }
  const near = readPoint(sim, { x: raw.x, y: raw.y }) ?? sim.world.center;
  const building = ref ? resolveBuilding(sim, ref, { near, filter: (b) => b.status !== "done" }) ?? resolveBuilding(sim, ref) : [...sites].sort((a, b) => distance(buildingCentre(a), near) - distance(buildingCentre(b), near))[0];
  if (!building) return fail(ref ? "unknown_building" : "no_sites", { asked: ref ?? null });
  if (building.status === "done") return fail("already_done", { building: building.id });
  finishSite(sim, building);
  const at = buildingCentre(building);
  return done({ building: building.id, kind: building.kind, name: building.name ?? null, ...spot(at) }, [building.id], {
    deed: { kind: "help", strength: 0.7, at, text: speak(sim, "La obra se terminó sola, piedra sobre piedra.", "The building finished itself, stone upon stone.") },
  });
}

function destroy(ctx) {
  const { sim, raw, by } = ctx;
  const ref = raw.target ?? raw.building ?? raw.id ?? raw.citizen;
  const limit = Math.round(numberIn(raw.count, 1, 500, 500));
  const spared = new Set([raw.except ?? []].flat());
  const unspared = (list) => list.filter(({ id }) => !spared.has(id));
  const point = readPoint(sim, { x: raw.x, y: raw.y });
  const wipe = (animals, label) => {
    const gone = animals.slice(0, limit);
    if (!gone.length) return fail("nothing_there", { asked: label });
    for (const a of gone) sim.wildlife.remove(a.id);
    const at = { x: gone[0].x, y: gone[0].y };
    return done({ target: label, count: gone.length, ...spot(at) }, gone.map((a) => a.id), { deed: { kind: ANIMAL_KINDS[gone[0].kind]?.predator ? "help" : "harm", strength: 0.5, at, text: speak(sim, "Los animales se deshicieron en el aire.", "The animals dissolved into the air.") } });
  };
  const fell = (nodes, label, at) => {
    const gone = nodes.slice(0, limit);
    if (!gone.length) return fail("nothing_there", { asked: label });
    for (const n of gone) sim.world.removeNode(n.id);
    return done({ target: label, count: gone.length, ...spot(at) }, gone.map((n) => n.id), { deed: { kind: "harm", strength: 0.5, at, text: speak(sim, "La naturaleza desapareció de golpe.", "Nature vanished all at once.") } });
  };
  const raze = (list, label) => {
    const at = buildingCentre(list[0]);
    const fuel = raw.fire === true ? list.filter((b) => canBurn(b)) : [];
    if (fuel.length) {
      const lit = fuel.filter((b) => ignite(sim, b, "god"));
      for (const b of lit) (b.fire = 0.4, touchBuilding(sim, b));
      if (!lit.length) return fail("already_burning", { asked: label });
      return done({ target: label, kind: lit[0].kind, name: lit[0].name ?? null, count: lit.length, fire: true, ...spot(at) }, lit.map((b) => b.id), {
        deed: { kind: "harm", strength: 1, at, everywhere: lit.length > 3, text: speak(sim, `El fuego prendió solo en ${lit[0].name ?? article(lit[0].kind)}. No fue un accidente.`, `Fire caught by itself at ${lit[0].name ?? `the ${lit[0].kind}`}. It was no accident.`) },
      });
    }
    for (const b of list) removeBuilding(sim, b);
    settle(sim);
    return done({ target: label, kind: list[0].kind, name: list[0].name ?? null, count: list.length, ...spot(at) }, list.map((b) => b.id), {
      deed: { kind: "harm", strength: 1, at, everywhere: list.length > 3, text: speak(sim, `Vi derrumbarse ${article(list[0].kind)} sin que nadie la tocara.`, `I saw a ${list[0].kind} collapse with no one touching it.`) },
    });
  };

  if (ref === undefined || ref === null || ref === "") {
    if (!point) return fail("missing_target");
    const b = buildingAt(sim, point.x, point.y);
    if (b) return raze([b], b.id);
    const nodes = burnable(sim, point.x, point.y, numberIn(raw.radius, 0.5, 12, 1.2), Object.keys(NODE_KINDS));
    if (nodes.length) return fell(nodes, nodes[0].kind, point);
    const animal = sim.wildlife.animals.find((a) => distance(a, point) < 1.2);
    return animal ? wipe([animal], animal.id) : fail("nothing_there", spot(point));
  }
  const byId = typeof ref === "object" ? ref.id : ref;
  if (sim.world.buildings.has(byId)) return raze([sim.world.buildings.get(byId)], byId);
  if (sim.world.nodes.has(byId)) {
    const n = sim.world.nodes.get(byId);
    return fell([n], byId, { x: n.x + 0.5, y: n.y + 0.5 });
  }
  const animal = sim.wildlife.animals.find((a) => a.id === byId);
  if (animal) return wipe([animal], animal.id);
  if (sim.citizens.some((c) => c.id === byId)) return HANDLERS.kill({ ...ctx, raw: { citizen: byId } });

  const text = fold(byId);
  const origin = point ?? sim.world.center;
  const named = [...sim.world.buildings.values()].find((b) => b.name && fold(b.name) === text.trim());
  if (named) return raze([named], named.id);
  if (/^(all_buildings|todos los edificios|all buildings)$/.test(text) && sim.world.buildings.size) {
    const doomed = unspared([...sim.world.buildings.values()]);
    return doomed.length ? raze(doomed, "all_buildings") : fail("nothing_there", { asked: "all_buildings" });
  }
  if (/^(all_animals|animales|todos los animales|all animals|animals)$/.test(text)) return wipe(unspared(sim.wildlife.animals), "animals");
  const species = ANIMAL_KINDS[text] ? text : firstWord(SPECIES_WORDS, text);
  if (species === "fish") {
    if (sim.wildlife.fish <= 0) return fail("nothing_there", { asked: "fish" });
    const count = Math.min(limit, Math.round(sim.wildlife.fish));
    sim.wildlife.fish -= count;
    return done({ target: "fish", count }, [], { deed: { kind: "harm", strength: 0.4, at: landmark(sim, "lake") ?? sim.world.center } });
  }
  if (species) return wipe(unspared(sim.wildlife.animals).filter((a) => a.kind === species).sort((a, b) => distance(a, origin) - distance(b, origin)), species);
  const kind = BUILDINGS[text] ? text : firstWord(BUILDING_WORDS, text);
  if (kind) {
    const list = unspared([...sim.world.buildings.values()]).filter((b) => b.kind === kind).sort((a, b) => distance(buildingCentre(a), origin) - distance(buildingCentre(b), origin));
    const wanted = list.slice(0, Math.round(numberIn(raw.count, 1, 500, raw.count === "all" || spared.size ? 500 : 1)));
    return wanted.length ? raze(wanted, wanted.length > 1 ? kind : wanted[0].id) : fail("nothing_there", { asked: kind });
  }
  const node = NODE_KINDS[text] ? text : firstWord(NODE_WORDS, text);
  if (node) {
    const from = point ?? landmark(sim, node === "tree" ? "forest" : "center") ?? sim.world.center;
    const radius = numberIn(raw.radius, 0.5, 80, raw.count ? 80 : 6);
    const nodes = burnable(sim, from.x, from.y, radius, [node]).sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y));
    return fell(nodes, node, nodes.length ? { x: nodes[0].x, y: nodes[0].y } : from);
  }
  const citizen = resolveCitizen(sim, byId);
  if (citizen) return HANDLERS.kill({ ...ctx, raw: { citizen: citizen.id } });
  return fail("unknown_target", { asked: String(byId).slice(0, 60) });
}

function strikePoint(ctx, fallback) {
  const { sim, raw } = ctx;
  if (raw.citizen !== undefined && raw.citizen !== null) {
    const c = resolveCitizen(sim, raw.citizen);
    if (c) return { x: c.x, y: c.y };
  }
  if (raw.target !== undefined && raw.target !== null) {
    const animal = sim.wildlife.animals.find((a) => a.id === raw.target) ?? sim.wildlife.animals.find((a) => a.kind === firstWord(SPECIES_WORDS, fold(raw.target)));
    if (animal) return { x: animal.x, y: animal.y };
    const p = resolvePlace(sim, raw.target);
    if (p) return p;
  }
  return readPoint(sim, raw) ?? fallback();
}

function lightning(ctx) {
  const { sim, by, who } = ctx;
  const at = strikePoint(ctx, () => {
    const trees = [...sim.world.nodes.values()].filter((n) => n.kind === "tree");
    const tree = trees.length ? sim.rng.pick(trees) : null;
    return tree ? { x: tree.x + 0.5, y: tree.y + 0.5 } : defaultSpot(sim, "center", 12);
  });
  const burned = burnable(sim, at.x, at.y, 2.4).filter((n) => Math.hypot(n.x + 0.5 - at.x, n.y + 0.5 - at.y) < 1.1 || sim.rng.chance(0.55));
  for (const n of burned) sim.world.removeNode(n.id);
  const hit = [];
  const killed = [];
  for (const c of livingCitizens(sim)) {
    const d = distance(c, at);
    if (d > 2.6) continue;
    interrupt(sim, c);
    if (hurt(sim, c, d < 0.9 ? 0.72 : 0.42 * (1 - d / 3), { cause: "lightning", by })) {
      killed.push(c.id);
      mourn(sim, c, capital(who));
    } else {
      stir(sim, c, { mood: d < 0.9 ? -0.35 : -0.15 });
      remember(sim, c, d < 0.9 ? speak(sim, `Un rayo de ${who} me atravesó y todavía respiro.`, `A bolt from ${who} went through me and I still live.`) : speak(sim, "Un rayo cayó a un paso de mí.", "Lightning struck one step away from me."), 0.95);
    }
    hit.push(c.id);
  }
  const animals = sim.wildlife.animals.filter((a) => distance(a, at) < 1.4);
  for (const a of animals) sim.wildlife.hurt(a.id, 99, by);
  const building = buildingAt(sim, at.x, at.y);
  const damage = building ? damageBuilding(sim, building, building.kind === "campfire" ? 0.2 : 0.6) : null;
  settle(sim);
  return done(spot(at), [...hit, ...animals.map((a) => a.id), ...(building ? [building.id] : []), ...burned.map((n) => n.id)], {
    burned: burned.length, hitCitizens: hit, killed, building: building?.id ?? null, damage,
    deed: { kind: hit.length || building ? "harm" : "wonder", strength: hit.length || building ? 1 : 0.7, at, text: speak(sim, `Un rayo partió el cielo. Fue ${who}.`, `Lightning split the sky. It was ${who}.`) },
  });
}

function meteor(ctx) {
  const { sim, by, who } = ctx;
  const world = sim.world;
  const at = strikePoint(ctx, () => {
    const c = world.center;
    for (let i = 0; i < 40; i++) {
      const angle = sim.rng.range(0, Math.PI * 2);
      const p = { x: c.x + Math.cos(angle) * sim.rng.range(12, 24), y: c.y + Math.sin(angle) * sim.rng.range(12, 24) };
      if (world.inBounds(Math.floor(p.x), Math.floor(p.y)) && !world.isWater(p.x, p.y)) return p;
    }
    return { ...c };
  });
  const splash = world.isWater(at.x, at.y);
  const destroyed = [];
  const damaged = [];
  const ruins = [];
  const raze = (b) => {
    if (b.status === "done") ruins.push(b.name);
    destroyed.push(b.id);
  };
  for (const b of [...world.buildings.values()]) {
    const nx = clamp(at.x, b.x, b.x + b.w);
    const ny = clamp(at.y, b.y, b.y + b.h);
    const d = Math.hypot(at.x - nx, at.y - ny);
    if (d < 2.2) {
      raze(b);
      removeBuilding(sim, b);
    } else if (d < 4.2) {
      if (damageBuilding(sim, b, 0.55) === "destroyed") destroyed.push(b.id);
      else damaged.push(b.id);
    }
  }
  const burned = burnable(sim, at.x, at.y, 4.2, Object.keys(NODE_KINDS));
  for (const n of burned) world.removeNode(n.id);
  const killed = [];
  const thrown = [];
  const fleeing = [];
  for (const c of livingCitizens(sim)) {
    const d = distance(c, at);
    if (d > 9) continue;
    interrupt(sim, c);
    if (d < 5 && hurt(sim, c, d < 1.7 ? 1 : 0.75 * (1 - (d - 1.7) / 3.6), { cause: "meteor", by })) {
      killed.push(c.id);
      continue;
    }
    const angle = d > 0.05 ? Math.atan2(c.y - at.y, c.x - at.x) : sim.rng.range(0, Math.PI * 2);
    const push = d < 5 ? 7 - d * 0.6 : 0;
    if (push) {
      place(sim, c, clamp(at.x + Math.cos(angle) * (d + push), 1, worldSize(sim) - 1), clamp(at.y + Math.sin(angle) * (d + push), 1, worldSize(sim) - 1));
      thrown.push(c.id);
    } else fleeing.push(c.id);
    stir(sim, c, { mood: -0.3 });
  }
  for (const a of [...sim.wildlife.animals]) if (distance(a, at) < 4) sim.wildlife.hurt(a.id, 99, by);
  let ejecta = 0;
  if (!splash) {
    for (const { tx, ty, d } of around(sim, at, 4.4)) {
      if (isWaterTerrain(terrainOf(sim, tx, ty)) || buildingAt(sim, tx, ty)) continue;
      const height = heightOf(sim, tx, ty);
      if (d < 2.9) {
        world.setTerrain(tx, ty, TERRAIN.ROCK);
        world.setHeight(tx, ty, Math.max(0.12, height - 0.95 * (1 - (d / 2.9) ** 2)));
      } else world.setHeight(tx, ty, Math.min(4, height + 0.4 * (1 - Math.abs(d - 3.5) / 1.1)));
    }
    const rim = around(sim, at, 4.4).filter(({ tx, ty, d }) => d > 2.6 && world.isWalkable(tx, ty) && !buildingAt(sim, tx, ty) && !world.road[world.idx(tx, ty)]);
    const people = new Set(livingCitizens(sim).map((c) => `${Math.floor(c.x)},${Math.floor(c.y)}`));
    const used = [];
    while (rim.length && ejecta < 5) {
      const [t] = rim.splice(sim.rng.int(0, rim.length - 1), 1);
      if (people.has(`${t.tx},${t.ty}`) || used.some((u) => Math.max(Math.abs(u.tx - t.tx), Math.abs(u.ty - t.ty)) < 2)) continue;
      if (world.addNode("rock", t.tx, t.ty, { amount: NODE_KINDS.rock.max, max: NODE_KINDS.rock.max, variant: sim.rng.int(0, 3), growth: 1 })) {
        used.push(t);
        ejecta++;
      }
    }
  } else sim.wildlife.fish = Math.max(0, Math.round(sim.wildlife.fish * 0.6));
  destroyed.push(...sweepDrowned(sim));
  reroute(sim, (p) => distance(p, at) < 5.5);
  settle(sim);
  for (const id of killed) mourn(sim, sim.citizen(id), capital(who));
  return done({ ...spot(at), radius: 3 }, [...killed, ...thrown, ...destroyed, ...damaged], {
    killed, thrown, scattered: fleeing, destroyed, damaged, burned: burned.length, rocks: ejecta, splash, ruins, victims: killed.map((id) => sim.citizen(id).name.split(" ")[0]),
    deed: { kind: "harm", strength: 1, at, everywhere: true },
  });
}

function weather(ctx) {
  const { sim, raw } = ctx;
  const wanted = WEATHERS.includes(raw.weather) ? raw.weather : toId(WEATHER_WORDS, raw.weather ?? raw.kind);
  if (!wanted) return fail("unknown_weather", { asked: raw.weather ?? null, options: WEATHERS });
  const hours = round(numberIn(raw.hours, 0.5, 240, 8));
  const before = sim.climate.weather;
  const result = sim.climate.setWeather(wanted, hours);
  if (result?.ok === false || sim.climate.weather !== wanted) return fail("refused_by_sky", { reason: result?.reason });
  const parched = ["rain", "storm"].includes(wanted) && !["rain", "storm"].includes(before);
  return done({ weather: wanted, hours, previous: before }, [], {
    deed: before === wanted ? null : { kind: wanted === "storm" ? "harm" : "wonder", strength: wanted === "storm" ? 0.25 : parched ? 0.35 : 0.25, at: sim.world.center, everywhere: true },
  });
}

function time(ctx) {
  const { sim, raw } = ctx;
  let hour = numberIn(raw.hour, 0, 24, null);
  if (hour === null && raw.hour !== undefined) hour = findWords(HOUR_WORDS, fold(raw.hour))[0]?.id ?? null;
  if (hour === null) return fail("missing_hour");
  const value = Number(hour) % 24;
  const before = sim.hour;
  const result = sim.climate.setHour(value);
  if (result?.ok === false) return fail("refused_by_sky", { reason: result.reason });
  const jump = Math.abs(((sim.hour - before + 36) % 24) - 12);
  return done({ hour: round(value), previous: round(before) }, [], {
    deed: jump < 0.5 ? null : { kind: "wonder", strength: 0.6, at: sim.world.center, everywhere: true, text: speak(sim, "El sol saltó por el cielo. Nadie pudo explicarlo.", "The sun leapt across the sky. No one could explain it.") },
  });
}

function season(ctx) {
  const { sim, raw } = ctx;
  const wanted = SEASONS.includes(raw.season) ? raw.season : toId(SEASON_WORDS, raw.season);
  if (!wanted) return fail("unknown_season", { asked: raw.season ?? null, options: SEASONS });
  const before = sim.climate.season;
  if (before === wanted) return fail("already_season", { season: wanted });
  const result = sim.climate.setSeason(wanted);
  if (result?.ok === false) return fail("refused_by_sky", { reason: result.reason });
  return done({ season: wanted, previous: before }, [], {
    deed: { kind: "wonder", strength: 0.6, at: sim.world.center, everywhere: true, text: speak(sim, "La estación cambió de un momento a otro.", "The season changed from one moment to the next.") },
  });
}

function stock(ctx) {
  const { sim, raw } = ctx;
  const item = ITEMS[raw.item] ? raw.item : toId(ITEM_WORDS, raw.item ?? raw.name);
  if (!item) return fail("unknown_item", { asked: raw.item ?? null, options: Object.keys(ITEMS) });
  const amount = Math.round(numberIn(raw.amount ?? raw.count, -999, 999, 20));
  if (!amount) return fail("zero_amount");
  const before = sim.stock.get(item);
  if (amount > 0) sim.stock.add(item, amount);
  else sim.stock.take(item, -amount);
  const delta = Math.round((sim.stock.get(item) - before) * 100) / 100;
  if (!delta) return fail(amount > 0 ? "no_room" : "nothing_to_take", { item });
  const store = [...sim.world.buildings.values()].find((b) => b.kind === "storehouse");
  const at = store ? buildingCentre(store) : sim.world.center;
  return done({ item, amount: delta, ...spot(at) }, [], {
    deed: {
      kind: delta > 0 ? "help" : "harm", strength: clamp(Math.abs(delta) / 40, 0.2, 0.9), at, everywhere: Math.abs(delta) >= 20,
      text: delta > 0 ? speak(sim, "El almacén amaneció más lleno de lo que lo dejamos.", "The storehouse was fuller than we left it.") : speak(sim, "Falta comida o material en el almacén y nadie lo tocó.", "Things vanished from the storehouse and no one touched them."),
    },
  });
}

function give(ctx) {
  const { sim, raw, who } = ctx;
  const target = people(ctx, raw.citizen);
  if (!target.list) return target;
  const item = ITEMS[raw.item] ? raw.item : toId(ITEM_WORDS, raw.item);
  if (!item) return fail("unknown_item", { asked: raw.item ?? null, options: Object.keys(ITEMS) });
  const amount = Math.round(numberIn(raw.amount ?? raw.count, -99, 99, 1));
  if (!amount) return fail("zero_amount");
  const affected = [];
  let handed = 0;
  let overflow = 0;
  for (const c of target.list) {
    sim.touch?.(c);
    const carried = Object.values(c.inventory).reduce((s, n) => s + n, 0);
    const room = Math.max(0, CARRY_LIMIT - carried);
    const delta = amount > 0 ? Math.min(amount, room) : -Math.min(-amount, c.inventory[item] ?? 0);
    if (delta) {
      c.inventory[item] = (c.inventory[item] ?? 0) + delta;
      if (c.inventory[item] <= 0) delete c.inventory[item];
    }
    if (amount > delta && amount > 0) {
      sim.stock.add(item, amount - delta);
      overflow += amount - delta;
    }
    if (!delta && amount < 0) continue;
    handed += delta;
    affected.push(c.id);
    stir(sim, c, { mood: amount > 0 ? 0.08 : -0.1 });
    remember(sim, c, amount > 0
      ? speak(sim, `${capital(who)} hizo aparecer comida o cosas en mis manos: ${itemName(sim, item)} x${amount}.`, `${capital(who)} made things appear in my hands: ${itemName(sim, item)} x${amount}.`)
      : speak(sim, `${capital(who)} me quitó ${itemName(sim, item)} de las manos.`, `${capital(who)} took ${itemName(sim, item)} out of my hands.`), 0.7);
  }
  if (!affected.length) return fail("nothing_to_take", { item });
  return done({ citizen: target.ref, item, amount }, affected, { handed, storedInstead: overflow, deed: { kind: amount > 0 ? "help" : "harm", strength: 0.5, at: target.list[0] } });
}

const ITEM_NAMES = { wood: "madera", stone: "piedra", berries: "bayas", fish: "pescado", meat: "carne", wheat: "trigo", meal: "comida" };
const itemName = (sim, item) => speak(sim, ITEM_NAMES[item] ?? item, item);

function sicken(ctx, target, amount) {
  const { sim, who } = ctx;
  if (amount > 0) return heal({ ...ctx, raw: { citizen: target.ref } });
  const affected = target.list.filter((c) => {
    c.immuneUntil = Math.min(c.immuneUntil ?? 0, sim.time);
    return fallIll(sim, c);
  });
  if (!affected.length) return fail("already_ill", { citizen: target.ref });
  for (const c of affected) remember(sim, c, speak(sim, `La fiebre me subió de golpe, sin motivo. Creo que fue ${who}.`, `The fever rose in me all at once, for no reason. I think it was ${who}.`), 0.8);
  return done({ citizen: target.ref, need: "health", amount: -1 }, affected.map((c) => c.id), { deed: { kind: "harm", strength: 0.8, at: affected[0], everywhere: affected.length > 3 } });
}

function need(ctx) {
  const { sim, raw, who } = ctx;
  const target = people(ctx, raw.citizen);
  if (!target.list) return target;
  const text = fold(raw.need ?? "food").trim();
  if (/^(health|salud|fever|fiebre|illness|enfermedad|peste|plague|sickness)$/.test(text)) return sicken(ctx, target, numberIn(raw.amount, -1, 1, -1));
  const which = [...NEEDS, "mood", "all"].includes(text) ? text : /^(todo|todas|everything)$/.test(text) ? "all" : toId(NEED_WORDS, text);
  if (!which) return fail("unknown_need", { asked: raw.need ?? null, options: [...NEEDS, "mood", "all"] });
  const amount = round(numberIn(raw.amount, -1, 1, 1));
  if (!amount) return fail("zero_amount");
  const deltas = which === "all" ? Object.fromEntries([...NEEDS, "mood"].map((n) => [n, amount])) : { [which]: amount };
  const affected = target.list.filter((c) => stir(sim, c, deltas));
  if (!affected.length) return fail(amount > 0 ? "already_full" : "already_empty", { need: which });
  const lines = {
    food: ["Se me llenó la panza sin comer nada.", "My belly filled without eating a thing.", "Un hambre que no es mía me vació por dentro.", "A hunger that is not mine hollowed me out."],
    energy: ["De golpe se me fue todo el cansancio.", "All my tiredness left at once.", "Un cansancio enorme me cayó encima de la nada.", "A huge weariness fell on me from nowhere."],
    mood: ["Me inundó una alegría que no sé explicar.", "A joy I cannot explain flooded me.", "Una tristeza ajena se me metió en el pecho.", "A sorrow that is not mine crept into my chest."],
  };
  const l = lines[which] ?? lines.mood;
  for (const c of affected) remember(sim, c, `${amount > 0 ? speak(sim, l[0], l[1]) : speak(sim, l[2], l[3])} ${speak(sim, `Creo que fue ${who}.`, `I think it was ${who}.`)}`, 0.6);
  return done({ citizen: target.ref, need: which, amount }, affected.map((c) => c.id), {
    deed: { kind: amount > 0 ? "help" : "harm", strength: Math.abs(amount) * 0.6, at: affected[0], everywhere: affected.length > 3 },
  });
}

function heal(ctx) {
  const { sim, raw, who } = ctx;
  const target = people(ctx, raw.citizen);
  if (!target.list) return target;
  const affected = target.list.filter((c) => {
    const wounded = c.health < 1 || Boolean(c.illness);
    if (c.illness) recover(sim, c);
    c.health = 1;
    const relieved = stir(sim, c, { food: Math.max(0, 0.6 - c.needs.food), energy: Math.max(0, 0.6 - c.needs.energy), mood: 0.12 });
    return wounded || relieved;
  });
  if (!affected.length) return fail("already_healthy", { citizen: target.ref });
  for (const c of affected) remember(sim, c, speak(sim, `Una luz tibia me curó. Fue ${who}.`, `A warm light healed me. It was ${who}.`), 0.8);
  return done({ citizen: target.ref }, affected.map((c) => c.id), { deed: { kind: "help", strength: 0.9, at: affected[0], everywhere: affected.length > 3 } });
}

function kill(ctx) {
  const { sim, raw, by, who } = ctx;
  const target = people(ctx, raw.citizen);
  if (!target.list) return target;
  const at = { x: target.list[0].x, y: target.list[0].y };
  for (const c of target.list) slay(sim, c, { cause: by === "rival" ? "rival" : "god", by });
  const grieving = new Set();
  if (target.list.length <= 6) for (const c of target.list) for (const id of mourn(sim, c, capital(who))) grieving.add(id);
  const names = target.list.map((c) => c.name);
  return done({ citizen: target.ref, names }, target.list.map((c) => c.id), { grieving: [...grieving], deed: { kind: "harm", strength: 1, at, everywhere: target.list.length > 2 } });
}

function revive(ctx) {
  const { sim, raw, who } = ctx;
  let ref = raw.citizen;
  if (ref === undefined || ref === null || ref === "") {
    const dead = sim.citizens.filter((c) => c.alive === false);
    if (!dead.length) return fail("no_dead");
    ref = dead.sort((a, b) => (b.diedAt ?? 0) - (a.diedAt ?? 0))[0].id;
  }
  if (typeof ref === "string" && EVERYONE.test(fold(ref)) && !sim.citizens.some((c) => c.alive === false)) return fail("no_dead");
  const target = people(ctx, ref, { dead: true });
  if (!target.list) return target;
  const risen = [];
  for (const c of target.list) {
    sim.revive(c);
    c.health = 1;
    for (const n of NEEDS) c.needs[n] = Math.max(c.needs[n], 0.7);
    remember(sim, c, speak(sim, `Crucé la muerte. Recuerdo el silencio. ${capital(who)} me trajo de vuelta.`, `I was dead. I remember the silence. ${capital(who)} brought me back.`), 1);
    risen.push(c);
  }
  const names = risen.map((c) => c.name).join(", ");
  for (const c of livingCitizens(sim)) {
    if (risen.includes(c)) continue;
    const loved = risen.some((r) => (c.relations?.[r.id]?.affinity ?? 0) > 0.3);
    stir(sim, c, { mood: loved ? 0.4 : 0.12 });
    if (risen.length <= 6) remember(sim, c, speak(sim, `${names} volvió de la muerte y caminó otra vez delante de todos.`, `${names} came back from the dead. I saw them walk again.`), 1);
  }
  return done({ citizen: target.ref, names: risen.map((c) => c.name), ...spot(risen[0]) }, risen.map((c) => c.id), { deed: { kind: "help", strength: 1, at: risen[0], everywhere: true } });
}

function move(ctx) {
  const { sim, raw, who } = ctx;
  const target = people(ctx, raw.citizen);
  if (!target.list) return target;
  const goal = readPoint(sim, { x: raw.x, y: raw.y, at: raw.at, near: raw.near, place: raw.place, target: raw.target }) ?? { ...sim.world.center };
  const placed = [];
  target.list.forEach((c, i) => {
    const angle = i * 2.4;
    const r = i ? 0.8 + Math.sqrt(i) * 0.7 : 0;
    const landed = place(sim, c, clamp(goal.x + Math.cos(angle) * r, 0.5, worldSize(sim) - 0.5), clamp(goal.y + Math.sin(angle) * r, 0.5, worldSize(sim) - 0.5));
    if (!landed) return;
    placed.push(c);
    stir(sim, c, { mood: -0.03 });
    remember(sim, c, speak(sim, `${capital(who)} me levantó del suelo y me dejó en otro lugar.`, `${capital(who)} lifted me off the ground and set me somewhere else.`), 0.75);
  });
  if (!placed.length) return fail("no_room");
  const landed = placed[0];
  return done({ citizen: target.ref, ...spot(landed) }, placed.map((c) => c.id), {
    relocated: distance(landed, goal) > 0.75, requested: spot(goal), deed: { kind: "wonder", strength: 0.6, at: landed },
  });
}

function whisper(ctx) {
  const { sim, raw, by, who } = ctx;
  const target = people(ctx, raw.citizen);
  if (!target.list) return target;
  const text = cleanLine(raw.text, 400);
  if (!text) return fail("missing_text");
  for (const c of target.list) {
    remember(sim, c, speak(sim, `${capital(who)} me susurró al oído: «${text}»`, `${capital(who)} whispered in my ear: "${text}"`), 1);
    c.whisper = { text, by, byName: ctx.who, t: sim.time };
    if (c.belief && by === "player") c.belief.faith = clamp((c.belief.faith ?? 0) + 0.05, 0, 1);
  }
  return done({ citizen: target.ref, text }, target.list.map((c) => c.id));
}

function readyBody(sim, c, wanted) {
  const { action } = wanted;
  if (action === "sleep") c.needs.energy = Math.min(c.needs.energy, 0.7);
  if (action === "eat") c.needs.food = Math.min(c.needs.food, 0.85);
  const other = ["talk", "teach", "give", "tend"].includes(action) ? sim.citizen(wanted.to ?? wanted.params?.to) : null;
  if (!other?.alive || other === c) return;
  sim.rouse?.(other);
  if (action === "talk" || action === "teach") {
    leaveConversation(sim, other);
    if (other.task?.source === "god") sim.cancelTask(other);
  }
}

function command(ctx) {
  const { sim, raw, who } = ctx;
  const target = people(ctx, raw.citizen);
  if (!target.list) return target;
  const { citizen, action: rawAction, power, ...rest } = raw;
  const affected = [];
  const refused = [];
  let order = null;
  for (const c of target.list) {
    const wanted = normalizeOrder(sim, typeof rawAction === "string" ? { ...rest, action: rawAction } : { ...rest, ...rawAction }, c);
    if (!wanted) {
      refused.push({ id: c.id, reason: "unknown_action" });
      continue;
    }
    sim.rouse?.(c);
    readyBody(sim, c, wanted);
    const result = startTask(sim, c, wanted, "god");
    if (!result.ok) {
      refused.push({ id: c.id, reason: result.reason });
      continue;
    }
    leaveConversation(sim, c);
    c.reaction = null;
    c.pauseUntil = sim.time;
    order = wanted;
    affected.push(c.id);
    remember(sim, c, speak(sim, `${capital(who)} me ordenó algo y mi cuerpo obedeció.`, `${capital(who)} gave me an order and my body obeyed.`), 0.8);
  }
  if (!affected.length) return fail(refused.every((r) => r.reason === "unknown_action") ? "unknown_action" : "impossible", { reason: refused[0]?.reason, refused });
  return done({ citizen: target.ref, action: order }, affected, { refused, deed: { kind: "wonder", strength: 0.25, at: sim.citizen(affected[0]) ?? target.list[0] } });
}

function setBond(sim, a, b, ab, ba, romance) {
  const level = Math.min(ab.affinity, ba.affinity);
  const before = ab.bond ?? null;
  const next = romance && level > 0.5 ? "love" : level < -0.32 ? "rival" : before === "love" && level > 0.15 ? "love" : level > 0.42 ? "friend" : null;
  if (before === "love" && next !== "love") {
    a.partnerId = null;
    b.partnerId = null;
    sim.emit("parted", { a: a.id, b: b.id, aName: a.name, bName: b.name });
  }
  if (next === "love" && before !== "love") {
    for (const [c, other] of [[a, b], [b, a]]) {
      const former = sim.citizen(c.partnerId);
      if (former && former !== other) {
        former.partnerId = null;
        for (const [x, y] of [[c, former], [former, c]]) if (x.relations[y.id]) x.relations[y.id].bond = "friend";
      }
      c.partnerId = other.id;
    }
    sim.shareHome?.(a, b);
  }
  ab.bond = next;
  ba.bond = next;
  sim.touch?.(a);
  sim.touch?.(b);
  return next && next !== before ? next : null;
}

function quarrel(sim, a, b) {
  for (const c of [a, b]) {
    sim.rouse?.(c);
    leaveConversation(sim, c);
  }
  if (distance(a, b) > 3) {
    const beside = sim.world.nearestWalkable(b.x + 1.2, b.y, 6);
    if (beside) place(sim, a, beside.x, beside.y);
  }
  const why = a.relations[b.id]?.grudge ?? "insult";
  const second = startTask(sim, b, { action: "brawl", to: a.id, why, answering: true }, "god").ok;
  return startTask(sim, a, { action: "brawl", to: b.id, why }, "god").ok && second;
}

function bond(ctx) {
  const { sim, raw } = ctx;
  const first = people(ctx, raw.a ?? raw.citizen);
  if (!first.list) return first;
  const second = people(ctx, raw.b ?? raw.with ?? raw.to);
  if (!second.list) return second;
  const amount = round(numberIn(raw.amount, -2, 2, 0.6));
  if (!amount) return fail("zero_amount");
  const pairs = new Map();
  for (const a of first.list) for (const b of second.list) if (a !== b) pairs.set([a.id, b.id].sort().join("|"), [a, b]);
  if (!pairs.size) return fail("same_citizen");
  const touched = new Set();
  let changed = 0;
  for (const [a, b] of pairs.values()) {
    const [ab, ba] = [[a, b], [b, a]].map(([p, q]) => relationOf(sim, p, q));
    const before = Math.min(ab.affinity ?? 0, ba.affinity ?? 0);
    for (const r of [ab, ba]) {
      r.affinity = clamp((r.affinity ?? 0) + amount, -1, 1);
    }
    if (Math.min(ab.affinity, ba.affinity) === before) continue;
    changed++;
    touched.add(a.id).add(b.id);
    if (pairs.size <= 6) {
      for (const [p, q] of [[a, b], [b, a]]) {
        remember(sim, p, amount > 0
          ? speak(sim, `De golpe siento algo muy fuerte por ${q.name}. No sé de dónde vino.`, `Suddenly I feel something strong for ${q.name}. I do not know where it came from.`)
          : speak(sim, `No soporto a ${q.name}. El odio me llegó como una fiebre.`, `I cannot stand ${q.name}. The hatred came like a fever.`), 0.9);
      }
    }
    const bond = setBond(sim, a, b, ab, ba, raw.love === true);
    if (bond && pairs.size <= 6) sim.emit("bond", { a: a.id, b: b.id, aName: a.name, bName: b.name, kind: bond });
  }
  const [duel] = pairs.values();
  const fighting = raw.fight === true && pairs.size === 1 && duel.every((c) => !c.cradle) && quarrel(sim, ...duel);
  if (!changed && !fighting) return fail("nothing_changed");
  return done({ a: first.ref, b: second.ref, amount }, [...touched], { pairs: changed, ...(fighting && { fighting }) });
}

function persona(ctx) {
  const { sim, raw, who } = ctx;
  const target = people(ctx, raw.citizen);
  if (!target.list) return target;
  const name = cleanLine(raw.name, 40);
  const trait = cleanLine(raw.trait, 80);
  const bio = cleanLine(raw.bio, 280);
  if (!name && !trait && !bio) return fail("missing_persona");
  const changed = [];
  for (const c of target.list) {
    const before = [c.name, c.trait, c.bio].join("|");
    const previous = c.name;
    if (name && target.list.length === 1) c.name = name;
    if (trait) c.trait = trait;
    if (bio) c.bio = bio;
    if ([c.name, c.trait, c.bio].join("|") === before) continue;
    changed.push(c);
    sim.touch?.(c);
    remember(sim, c, speak(sim,
      `${capital(who)} me reescribió. ${name && previous !== c.name ? `Antes me llamaba ${previous}, ahora soy ${c.name}. ` : ""}${trait ? `Ahora soy ${trait}.` : ""}`,
      `${capital(who)} rewrote me. ${name && previous !== c.name ? `I used to be ${previous}, now I am ${c.name}. ` : ""}${trait ? `Now I am ${trait}.` : ""}`).trim(), 1);
  }
  if (!changed.length) return fail("nothing_changed");
  return done({ citizen: target.ref, ...(name && { name }), ...(trait && { trait }), ...(bio && { bio }) }, changed.map((c) => c.id));
}

function law(ctx) {
  const { sim, raw, by } = ctx;
  const text = cleanLine(raw.text, 160);
  const known = raw.effect && Object.hasOwn(LAW_WORDS, raw.effect) ? raw.effect : null;
  const effect = known ?? (raw.effect === "none" ? null : lawEffectOf(text));
  if (!text && !effect) return fail("missing_text");
  if (effect && sim.society.hasLaw(effect)) return fail("already_law", { effect });
  const result = sim.society.enact(text, effect, by);
  if (!result || result.ok === false) return fail("refused", { reason: result?.reason });
  const enacted = result.law ?? result;
  return done({ text: enacted.text ?? text, effect: enacted.effect ?? null, law: enacted.id ?? null }, livingCitizens(sim).map((c) => c.id), { deed: { kind: "wonder", strength: 0.3, at: sim.world.center, everywhere: true } });
}

const FORBIDS = /prohib|nadie|(?<!\p{L})no (?:se |a la |al )?|no one|nobody|ban|forbid|proteg|protej|protect|cuid|illegal|ilegal|sin /u;
const FREES = /permit|allow|libre|free to|(?<!\p{L})(?:(?:nadie|nobody|no one|no|ya no|not) (?:\p{L}+ ){0,2}(?:prohib|forbid|ban)|ya se puede|(?<!no )se puede|(?:todos|cualquiera|everyone|anyone) (?:puede|can|may)|(?:termin|acab|fin|levant|abol|derog|lift|end|repeal)\p{L}* )/u;
const LIFTED = /(?<!\p{L})(?:no|ya no|nunca|basta|fin|final|sin|nadie|fuera|(?:termin|acab|abol|derog|levant|sac|quit|prohib|ech|expuls|lift|end|repeal|abolish|forbid|ban|cancel|kick)\p{L}*|without|out|nobody|no one)(?: (?:mas|more|de|del|el|la|los|las|al|a|con|the|any|to|in|out|un|una|hay|habra|haya|esta|(?:recib|entr|acept|dej|acog|dar|dan|da|welcom|let|accept|receiv)\p{L}*))* $/u;
const LIFTED_LATER = /^(?: \p{L}+){0,2}? (?:(?:se )?(?:termin|acab)\p{L}*|ya no|no va mas|(?:queda|quedan|esta|estan) (?:sin efecto|prohib|abolid|derogad|cancelad)\p{L}*|(?:is|are) (?:over|forbidden|banned)|ends?)(?!\p{L})/u;

export function lawEffectOf(source) {
  const text = fold(source);
  const hit = findWords(LAW_WORDS, text)[0];
  if (!hit) return null;
  const forbidden = ["ban_hunting", "protect_forest"].includes(hit.id) || (hit.id === "curfew" && !/queda|curfew/.test(hit.word));
  if (forbidden) return FORBIDS.test(text) && !FREES.test(text) ? hit.id : null;
  return LIFTED.test(text.slice(0, hit.index)) || LIFTED_LATER.test(text.slice(hit.index + hit.word.length)) ? null : hit.id;
}

function repeal(ctx) {
  const { sim, raw, by } = ctx;
  const laws = sim.society.laws;
  if (!laws.length) return fail("no_laws");
  const ref = raw.law ?? raw.id ?? raw.effect ?? raw.text;
  if (typeof ref === "string" && EVERYONE.test(fold(ref))) {
    const gone = [...laws];
    for (const l of gone) sim.society.repeal(l.id, by);
    return done({ law: "all", count: gone.length }, [], { deed: { kind: "wonder", strength: 0.3, at: sim.world.center, everywhere: true } });
  }
  const text = fold(ref ?? "").trim();
  const words = text.split(/\s+/).filter((w) => w.length > 3);
  const found = laws.find((l) => l.id === ref || l.effect === ref) ?? (text ? (laws.find((l) => fold(l.text).includes(text)) ?? laws.find((l) => l.effect && l.effect === firstWord(LAW_WORDS, text)) ?? laws.find((l) => words.some((w) => fold(l.text).includes(w)))) : laws[laws.length - 1]);
  if (!found) return fail("unknown_law", { asked: ref ?? null, options: laws.map((l) => l.id) });
  const label = found.text;
  const result = sim.society.repeal(found.id, by);
  if (result === false || result?.ok === false) return fail("refused", { reason: result?.reason });
  return done({ law: found.id, text: label, effect: found.effect ?? null }, [], { deed: { kind: "wonder", strength: 0.2, at: sim.world.center, everywhere: true } });
}

function omen(ctx) {
  const { sim, raw, who } = ctx;
  const text = cleanLine(raw.text, 400);
  if (!text) return fail("missing_text");
  const audience = livingCitizens(sim);
  for (const c of audience) {
    remember(sim, c, speak(sim, `El cielo habló con la voz de ${who}: «${text}»`, `The sky spoke with the voice of ${who}: "${text}"`), 0.95);
    c.whisper = { text, by: ctx.by, byName: who, t: sim.time, omen: true };
  }
  return done({ text }, audience.map((c) => c.id), { deed: { kind: "wonder", strength: 0.5, at: sim.world.center, everywhere: true } });
}

const HANDLERS = {
  spawn_animal: spawnAnimal, spawn_villager: spawnVillager, plant, terraform, build, finish_building: finishBuilding, destroy, lightning, meteor,
  weather, time, season, stock, give, need, heal, kill, revive, move, whisper, command, bond, persona, law, repeal, omen,
};

export function powerId(value) {
  const id = fold(value).trim().replace(/[\s-]+/g, "_");
  if (Object.hasOwn(POWERS, id)) return id;
  return Object.hasOwn(ALIASES, id) ? ALIASES[id] : null;
}

export function applyPower(sim, input, { by = "player", byName } = {}) {
  const { power: asked, params: nested, ...flat } = input && typeof input === "object" ? input : {};
  const raw = { ...(nested && typeof nested === "object" ? nested : {}), ...flat };
  const power = powerId(asked);
  if (!power) return { ok: false, error: "unknown_power", power: asked ?? null, params: raw, affected: [] };
  const ctx = { sim, raw, by, who: godName(sim, by, byName) };
  let outcome;
  try {
    outcome = HANDLERS[power](ctx);
  } catch (error) {
    outcome = fail("internal", { reason: error.message });
  }
  const { ok, error, params, affected = [], deed, ...details } = outcome;
  if (!ok) return { ok: false, error, power, params: params ?? raw, affected, ...details };
  const witnesses = deed ? witness(sim, deed.at.x, deed.at.y, { kind: deed.kind, strength: deed.strength, by, everywhere: deed.everywhere, text: deed.text }) : [];
  const result = { ok: true, error: null, power, params, affected, ...details, impact: deed?.kind ?? null, witnesses };
  sim.emit("power", { by, byName: by === "player" ? null : ctx.who, power, params, ok: true, affected, impact: result.impact, ...details });
  return result;
}

const NEEDS_CITIZEN = new Set(["give", "need", "heal", "kill", "move", "whisper", "command", "persona"]);
const VOCABULARY = {
  spawn_animal: ["species", { ...SPECIES_WORDS }], plant: ["node", NODE_WORDS], build: ["kind", BUILDING_WORDS], weather: ["weather", WEATHER_WORDS],
  season: ["season", SEASON_WORDS], stock: ["item", ITEM_WORDS], give: ["item", ITEM_WORDS], terraform: ["mode", MODE_WORDS],
};

export function reviewPower(sim, raw, { coming = new Set() } = {}) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "unknown_power" };
  const { power: asked, params: nested, ...flat } = raw;
  const power = powerId(asked);
  if (!power) return { ok: false, error: "unknown_power" };
  const action = { power, ...(nested && typeof nested === "object" ? nested : {}), ...flat };
  const known = (ref) => resolveCitizens(sim, ref).length || [ref].flat().every((r) => typeof r === "string" && coming.has(fold(r)));
  if (NEEDS_CITIZEN.has(power) && (action.citizen === undefined || !known(action.citizen))) return { ok: false, error: "unknown_citizen" };
  if (power === "bond" && (!known(action.a) || !known(action.b))) return { ok: false, error: "unknown_citizen" };
  if (VOCABULARY[power]) {
    const [key, table] = VOCABULARY[power];
    const value = toId(table, action[key]);
    if (!value) return { ok: false, error: `unknown_${key}` };
    action[key] = value;
  }
  if (["whisper", "omen"].includes(power) && !cleanLine(action.text)) return { ok: false, error: "missing_text" };
  if (power === "law" && !cleanLine(action.text) && !action.effect) return { ok: false, error: "missing_text" };
  if (power === "command" && !action.action) return { ok: false, error: "unknown_action" };
  if (power === "time" && action.hour === undefined) return { ok: false, error: "missing_hour" };
  for (const key of ["x", "y"]) if (action[key] !== undefined && !Number.isFinite(Number(action[key]))) delete action[key];
  return { ok: true, action };
}
