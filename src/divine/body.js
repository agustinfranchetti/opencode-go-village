import { TERRAIN } from "../shared/content.js";
import { livingCitizens, worldSize } from "./resolve.js";

const SIGHT = 14;

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const speak = (sim, es, en) => (sim.language === "en" ? en : es);

export function numberIn(value, min, max, fallback) {
  const n = typeof value === "string" ? Number(value.replace(",", ".")) : Number(value);
  return value === null || value === undefined || value === "" || !Number.isFinite(n) ? fallback : clamp(n, min, max);
}

export function cleanLine(value, max = 200) {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069<>]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

export function godName(sim, by, byName) {
  if (by === "player") return speak(sim, "el dios", "the god");
  return byName || speak(sim, "el otro dios", "the other god");
}

export function remember(sim, citizen, text, weight) {
  if (sim.remember) sim.remember(citizen, text, weight);
  else (citizen.memories ??= []).push({ t: sim.time, day: sim.day, text, weight });
}

export function stir(sim, citizen, { food = 0, energy = 0, social = 0, purpose = 0, mood = 0 } = {}) {
  const reading = () => JSON.stringify([citizen.needs, citizen.mood]);
  const before = reading();
  for (const [need, delta] of Object.entries({ food, energy, social, purpose })) if (delta) citizen.needs[need] = clamp((citizen.needs[need] ?? 0.5) + delta, 0, 1);
  if (mood) {
    citizen.mood = clamp((citizen.mood ?? 0.5) + mood, 0, 1);
    citizen.moodEvent = clamp((citizen.moodEvent ?? 0) + mood, -0.5, 0.35);
  }
  sim.touch?.(citizen);
  return before !== reading();
}

export function witness(sim, x, y, { kind, strength, by, everywhere = false, text }) {
  const radius = everywhere ? worldSize(sim) * 2 : SIGHT;
  if (sim.witness) return sim.witness(x, y, { kind, strength, by, radius, text }) ?? [];
  const seen = livingCitizens(sim).filter((c) => distance(c, { x, y }) <= radius);
  for (const citizen of seen) {
    const belief = (citizen.belief ??= { faith: 0.2, fear: 0.1, seen: 0, opinion: "" });
    const force = strength * (everywhere ? 0.6 : 1 - (distance(citizen, { x, y }) / radius) * 0.6);
    if (by === "player") {
      belief.seen = (belief.seen ?? 0) + 1;
      belief.faith = clamp(belief.faith + { help: 0.22, wonder: 0.14, harm: 0.03 }[kind] * force, 0, 1);
      belief.fear = clamp(belief.fear + { help: -0.1, wonder: 0.05, harm: 0.32 }[kind] * force, 0, 1);
    }
    if (text) remember(sim, citizen, text, clamp(0.3 + force * 0.5, 0, 1));
  }
  return seen.map((c) => c.id);
}

export function interrupt(sim, citizen) {
  sim.rouse?.(citizen);
  if (sim.cancelTask) sim.cancelTask(citizen);
  else citizen.task = null;
  citizen.path = null;
}

function nearestDry(sim, x, y) {
  for (const reach of [4, 12, 30, worldSize(sim) * 1.5]) {
    const spot = sim.world.nearestWalkable(x, y, reach);
    if (spot) return spot;
  }
  return null;
}

export function place(sim, citizen, x, y) {
  const spot = sim.world.isWalkable(Math.floor(x), Math.floor(y)) ? { x, y } : nearestDry(sim, x, y);
  if (!spot) return null;
  interrupt(sim, citizen);
  citizen.x = spot.x;
  citizen.y = spot.y;
  citizen.spot = null;
  sim.touch?.(citizen);
  return spot;
}

export function settle(sim) {
  const moved = [];
  for (const citizen of livingCitizens(sim)) {
    if (citizen.inside && sim.world.buildings.has(citizen.inside)) continue;
    if (citizen.inside) interrupt(sim, citizen);
    if (sim.world.isWalkable(Math.floor(citizen.x), Math.floor(citizen.y))) continue;
    if (place(sim, citizen, citizen.x, citizen.y)) moved.push(citizen.id);
  }
  for (const animal of sim.wildlife?.animals ?? []) {
    if (sim.world.isWalkable(Math.floor(animal.x), Math.floor(animal.y))) continue;
    const spot = nearestDry(sim, animal.x, animal.y);
    if (spot) Object.assign(animal, { x: spot.x, y: spot.y });
  }
  for (const grave of sim.graves ?? []) {
    if (!sim.world.isWater(grave.x, grave.y)) continue;
    const spot = nearestDry(sim, grave.x, grave.y);
    if (spot) Object.assign(grave, { x: spot.x, y: spot.y });
  }
  return moved;
}

export function reroute(sim, inside) {
  for (const citizen of livingCitizens(sim)) {
    const waypoints = [...(citizen.path ?? []), ...(citizen.spot ? [citizen.spot] : [])];
    if (waypoints.some(inside)) interrupt(sim, citizen);
  }
}

export function removeBuilding(sim, building) {
  forgetBuilding(sim, building);
  if (sim.world.buildings.has(building.id)) sim.world.removeBuilding(building.id);
  sim.emit("destroyed", { building: building.id, kind: building.kind, name: building.name });
}

export function forgetBuilding(sim, building) {
  sim.settled?.delete(building.id);
  for (const citizen of sim.citizens) {
    if (citizen.inside === building.id) interrupt(sim, citizen);
    if (citizen.homeId !== building.id) continue;
    citizen.homeId = null;
    sim.touch?.(citizen);
    if (citizen.alive !== false) remember(sim, citizen, speak(sim, "Me quedé sin casa.", "I lost my home."), 0.8);
  }
}

export function touchBuilding(sim, building) {
  sim.world.dirty?.buildings?.add(building.id);
}

export function hurt(sim, citizen, amount, { cause, by }) {
  if (citizen.alive === false) return false;
  if (sim.hurt) return sim.hurt(citizen, amount, cause, by);
  citizen.health = clamp(citizen.health - amount, 0, 1);
  if (citizen.health > 0.001) return false;
  slay(sim, citizen, { cause, by });
  return true;
}

export function slay(sim, citizen, { cause, by }) {
  if (sim.kill) return sim.kill(citizen, cause, by);
  Object.assign(citizen, { alive: false, health: 0, task: null, conversation: null, diedAt: sim.time });
  sim.emit("died", { from: citizen.id, fromName: citizen.name, cause, by });
  return true;
}

export function mourn(sim, lost, who) {
  const grieving = [];
  for (const citizen of livingCitizens(sim)) {
    if (citizen === lost) continue;
    const affinity = citizen.relations?.[lost.id]?.affinity ?? 0;
    const near = distance(citizen, lost) <= SIGHT && !citizen.sleeping;
    if (affinity <= 0.15 && !near) continue;
    if (affinity < -0.4) {
      remember(sim, citizen, speak(sim, `${who} mató a ${lost.name}. No voy a llorar, pero nadie está a salvo.`, `${who} killed ${lost.name}. I will not weep, but no one is safe.`), 0.7);
      continue;
    }
    stir(sim, citizen, { mood: -(0.12 + Math.max(0, affinity) * 0.4), social: -0.08 });
    remember(sim, citizen, speak(sim, `${who} mató a ${lost.name}. ${affinity > 0.4 ? "Me falta en todos lados." : "Pasó delante de mí."}`, `${who} killed ${lost.name}. ${affinity > 0.4 ? "I miss them with my whole body." : "I saw it happen."}`), 0.95);
    grieving.push(citizen.id);
  }
  return grieving;
}

export function burnable(sim, x, y, radius, kinds = ["tree", "berry"]) {
  return [...sim.world.nodes.values()].filter((n) => kinds.includes(n.kind) && Math.hypot(n.x + 0.5 - x, n.y + 0.5 - y) <= radius);
}

export const isWaterTerrain = (t) => t === TERRAIN.DEEP || t === TERRAIN.SHALLOW;
