import { BUILDINGS, WORLD_SIZE } from "../shared/content.js";
import {
  fold, findWords, toId, BUILDING_WORDS, PLACE_WORDS, COMPASS_WORDS, SPECIES_WORDS, ITEM_WORDS, NODE_WORDS,
  WEATHER_WORDS, SEASON_WORDS, HOUR_WORDS, NEED_WORDS, WORK_WORDS, ANIMAL_UNKNOWN,
} from "./lexicon.js";

export const EVERYONE = /^(all|everyone|everybody|todos|todas|todo el mundo|todo el pueblo|la gente|aldeanos|los aldeanos|villagers|the villagers|\*)$/;

const COMMON = new Set(
  [
    ...[SPECIES_WORDS, ITEM_WORDS, BUILDING_WORDS, NODE_WORDS, WEATHER_WORDS, SEASON_WORDS, PLACE_WORDS, COMPASS_WORDS, NEED_WORDS, WORK_WORDS].flatMap((t) => Object.values(t).flat()),
    ...HOUR_WORDS.flatMap(([, list]) => list),
    ...ANIMAL_UNKNOWN,
    ..."para como todos todas este esta estos estas aqui alla mata mate hace haga haceme hacele mandale manda mande dale dame cura cure poner pone crea cree nueva nuevo viejo vieja sea sean esten este mejor amor clara mar marina paz the this that with from make send give kill near into them they some more they will would have hope faith grace may summer dawn hunter hacia sobre entre desde nada algo alguien nadie rayo meteorito poneme rey reina luna sol montes robles roca paredes cordero pena lagos valle barrios fuentes flores campos bosque prado rosales vega costa rios cruz santos king queen moon field stone woods rivers hill marsh church cook baker".split(" "),
  ].flatMap((w) => w.split(" ")),
);

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function editDistance(a, b) {
  if (Math.abs(a.length - b.length) > 1) return 2;
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return row[b.length];
}

export const livingCitizens = (sim) => sim.citizens.filter((c) => c.alive !== false);

const nameTokens = (citizen) => fold(citizen.name).split(/\s+/).filter((t) => t.length > 1 && !/^(de|del|la|el|los|the|of|von|van)$/.test(t));

export function matchCitizens(sim, original, { loose = false } = {}) {
  const source = String(original ?? "").normalize("NFC");
  const text = fold(source);
  const hits = [];
  const ordered = [...sim.citizens].sort((a, b) => (b.alive !== false) - (a.alive !== false));
  const take = (citizen, index, length, score) => {
    const end = index + length;
    const clash = hits.findIndex((h) => index < h.end && h.index < end);
    if (clash >= 0) {
      if (hits[clash].score >= score) return;
      hits.splice(clash, 1);
    }
    hits.push({ citizen, index, end, score });
  };
  const tokens = [...text.matchAll(/[\p{L}\p{N}]+/gu)].map((m) => ({ word: m[0], index: m.index }));
  for (const citizen of ordered) {
    const full = fold(citizen.name).trim();
    if (!full) continue;
    const at = ` ${text} `.search(new RegExp(`(?<![\\p{L}\\p{N}])${full.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "u"));
    const capitalAt = (i) => source[i] !== text[i];
    if (at > 0 && (loose || full.includes(" ") || !COMMON.has(full) || capitalAt(at - 1))) take(citizen, at - 1, full.length, 100);
    const names = nameTokens(citizen);
    for (const { word, index } of tokens) {
      const addressed = loose || (index === 0 && word.length >= 5) || capitalAt(index) || /(^|\W)(a|al|to|que|con|with|y|and|e|de)\s$/.test(text.slice(0, index));
      const common = COMMON.has(word);
      names.forEach((name, order) => {
        if (word === name) {
          if (!common || loose || capitalAt(index) || (order === 0 && /(^|\W)a\s$/.test(text.slice(0, index)))) take(citizen, index, word.length, 80 - order * 5);
          return;
        }
        if (common || !addressed) return;
        const firstCapital = index === 0 && !loose && word.length < 5;
        if (word.length >= 3 && name.startsWith(word) && !firstCapital) take(citizen, index, word.length, 50 - order * 5);
        else if (word.length >= 5 && !firstCapital && editDistance(word, name) <= 1) take(citizen, index, word.length, 40 - order * 5);
      });
    }
  }
  return hits.sort((a, b) => a.index - b.index);
}

export function resolveCitizen(sim, ref) {
  if (ref === null || ref === undefined) return null;
  if (typeof ref === "object") return resolveCitizen(sim, ref.id ?? ref.citizen ?? ref.name);
  const direct = sim.citizens.find((c) => c.id === ref);
  if (direct) return direct;
  const wanted = fold(ref).trim();
  if (!wanted) return null;
  const same = sim.citizens.filter((c) => fold(c.name).trim() === wanted || String(c.id).toLowerCase() === wanted);
  if (same.length) return same.find((c) => c.alive !== false) ?? same[0];
  const matches = matchCitizens(sim, ref, { loose: true });
  return matches.sort((a, b) => b.score - a.score)[0]?.citizen ?? null;
}

export function resolveCitizens(sim, ref, { dead = false } = {}) {
  const eligible = (c) => (dead ? c.alive === false : true);
  if (Array.isArray(ref)) {
    const found = ref.map((r) => resolveCitizen(sim, r)).filter(Boolean);
    return [...new Set(found)];
  }
  if (typeof ref === "string" && EVERYONE.test(fold(ref).trim())) {
    return dead ? sim.citizens.filter(eligible) : livingCitizens(sim);
  }
  const one = resolveCitizen(sim, ref);
  return one ? [one] : [];
}

export const buildingCentre = (b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 });

export function resolveBuilding(sim, ref, { near, filter = () => true } = {}) {
  if (ref === null || ref === undefined) return null;
  if (typeof ref === "object") return resolveBuilding(sim, ref.id ?? ref.building, { near, filter });
  const direct = sim.world.buildings.get(ref);
  if (direct) return direct;
  const wanted = fold(ref).trim();
  if (!wanted) return null;
  const all = [...sim.world.buildings.values()];
  const named = all.find((b) => b.name && fold(b.name).trim() === wanted) ?? all.find((b) => b.name && wanted.length >= 4 && fold(b.name).includes(wanted));
  if (named) return named;
  const kind = BUILDINGS[wanted] ? wanted : toId(BUILDING_WORDS, wanted);
  if (!kind) return null;
  const candidates = all.filter((b) => b.kind === kind && filter(b));
  const origin = near ?? sim.world.center;
  return candidates.sort((a, b) => distance(buildingCentre(a), origin) - distance(buildingCentre(b), origin))[0] ?? null;
}

const COMPASS_VECTORS = { north: [0, -1], south: [0, 1], east: [1, 0], west: [-1, 0] };

export const worldSize = (sim) => sim.world.size ?? WORLD_SIZE;
export const clampPoint = (sim, p) => {
  const edge = worldSize(sim) - 0.01;
  return { x: Math.min(edge, Math.max(0, p.x)), y: Math.min(edge, Math.max(0, p.y)) };
};

export function landmark(sim, id) {
  const list = Array.isArray(sim.world.landmarks) ? sim.world.landmarks : Object.entries(sim.world.landmarks ?? {}).map(([key, p]) => ({ id: key, ...p }));
  const found = list.find((l) => l.id === id);
  return found ? { x: found.x, y: found.y } : null;
}

export function compassPoint(sim, id) {
  const [dx, dy] = COMPASS_VECTORS[id];
  const c = sim.world.center;
  const reach = worldSize(sim) * 0.32;
  for (let r = reach; r > 4; r -= 2) {
    const p = clampPoint(sim, { x: c.x + dx * r, y: c.y + dy * r });
    if (!sim.world.isWater(p.x, p.y)) return p;
  }
  return { x: c.x, y: c.y };
}

export function resolvePlace(sim, ref, { near } = {}) {
  if (ref === null || ref === undefined || ref === "") return null;
  if (typeof ref === "object") {
    if (Number.isFinite(Number(ref.x)) && Number.isFinite(Number(ref.y)) && ref.x !== null) return clampPoint(sim, { x: Number(ref.x), y: Number(ref.y) });
    return resolvePlace(sim, ref.id, { near });
  }
  const text = String(ref);
  const mark = landmark(sim, text);
  if (mark) return mark;
  const building = resolveBuilding(sim, text, { near });
  if (building) return buildingCentre(building);
  const person = resolveCitizen(sim, text);
  if (person) return { x: person.x, y: person.y };
  const known = findWords(PLACE_WORDS, fold(text))[0];
  if (known) return landmark(sim, known.id) ?? sim.world.center;
  const compass = findWords(COMPASS_WORDS, fold(text))[0];
  return compass ? compassPoint(sim, compass.id) : null;
}

export function readPoint(sim, params) {
  const { x, y } = params;
  if (x !== null && y !== null && x !== "" && y !== "" && Number.isFinite(Number(x)) && Number.isFinite(Number(y))) {
    return clampPoint(sim, { x: Number(x), y: Number(y) });
  }
  for (const key of ["at", "near", "place", "target", "citizen", "building"]) {
    const point = resolvePlace(sim, params[key]);
    if (point) return point;
  }
  return null;
}
