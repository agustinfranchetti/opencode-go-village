import { BUILDINGS } from "../shared/content.js";
import { createCitizen, pocket, remember, stir } from "./Citizen.js";
import { feel } from "./feelings.js";
import { clamp } from "./movement.js";
import { firstName, nameOf, t } from "./text.js";

const LABOR_RATE = 0.15;
export const MAX_OPEN_SITES = 5;

export const siteLimit = (sim) => Math.min(MAX_OPEN_SITES, 2 + Math.floor(sim.living().length / 12));

export const sitesOf = (sim) => [...sim.world.buildings.values()].filter((b) => b.status === "site");
export const doneOf = (sim, kind) => [...sim.world.buildings.values()].filter((b) => b.status === "done" && (!kind || b.kind === kind));

export function buildingName(sim, kind, by) {
  const owner = by ? firstName(by.name) : null;
  const personal = ["tavern", "farm", "garden", "workshop", "statue"].includes(kind);
  const name = personal && !owner ? nameOf(sim.language, "buildings", kind) : t(sim.language, "building.named", { kind, by: owner });
  const taken = new Set([...sim.world.buildings.values()].map((b) => b.name));
  if (kind === "house" || !taken.has(name)) return name;
  const plain = nameOf(sim.language, "buildings", kind);
  const signed = owner && (sim.language === "en" ? `${owner}'s ${plain.toLowerCase()}` : `${plain.charAt(0).toUpperCase()}${plain.slice(1)} de ${owner}`);
  if (signed && !taken.has(signed)) return signed;
  for (let n = 2; ; n++) if (!taken.has(`${name} ${n}`)) return `${name} ${n}`;
}

export function openSite(sim, { kind, name = null, by = null, near = null }) {
  const spot = sim.world.findSite(kind, near ? { near } : {});
  if (!spot) return null;
  const def = BUILDINGS[kind];
  const building = sim.world.addBuilding({
    kind, x: spot.x, y: spot.y, name: name || buildingName(sim, kind, by), builtBy: by?.id ?? null, ownerId: null, status: "site",
    need: { ...def.cost }, delivered: {}, labor: def.labor, laborDone: 0, createdAt: sim.time,
  });
  if (!building) return null;
  sim.emit("site", { building: building.id, kind, name: building.name, by: by?.id ?? null, byName: by?.name ?? null });
  return building;
}

export function missingFor(sim, site, except = null) {
  const missing = {};
  for (const [item, needed] of Object.entries(site.need)) {
    const coming = sim.citizens.reduce((sum, c) => sum + (c !== except && c.alive && c.task?.params.site === site.id ? c.inventory[item] ?? 0 : 0), 0);
    const left = needed - (site.delivered[item] ?? 0) - coming;
    if (left > 0) missing[item] = left;
  }
  return missing;
}

const undelivered = (site) => Object.entries(site.need).some(([item, n]) => (site.delivered[item] ?? 0) < n);

export function deliver(sim, c, site) {
  let given = 0;
  for (const item of Object.keys(site.need)) {
    const n = Math.min(c.inventory[item] ?? 0, site.need[item] - (site.delivered[item] ?? 0));
    if (n <= 0) continue;
    pocket(c, item, -n);
    site.delivered[item] = (site.delivered[item] ?? 0) + n;
    given += n;
  }
  if (given) sim.world.dirty.buildings.add(site.id);
  return given;
}

export function laborCeiling(site) {
  if (!undelivered(site)) return site.labor;
  const needed = Object.values(site.need).reduce((sum, n) => sum + n, 0);
  const delivered = Object.entries(site.need).reduce((sum, [item, n]) => sum + Math.min(n, site.delivered[item] ?? 0), 0);
  return needed ? site.labor * 0.9 * (delivered / needed) : site.labor;
}

export function addLabor(sim, site, amount, by = null) {
  if (site.status === "done") return false;
  const before = site.laborDone;
  site.laborDone = Math.min(laborCeiling(site), site.laborDone + amount);
  if (Math.floor((before / site.labor) * 20) !== Math.floor((site.laborDone / site.labor) * 20)) sim.world.dirty.buildings.add(site.id);
  if (site.laborDone >= site.labor - 1e-6 && !undelivered(site)) completeBuilding(sim, site, by);
  return site.laborDone > before;
}

export function laborOf(sim, c, site, dt) {
  const helpers = sim.citizens.filter((o) => o.alive && o.task?.params.site === site.id && o.task.step === "work").length;
  const tools = doneOf(sim, "workshop").length ? 1.15 : 1;
  return LABOR_RATE * dt * sim.society.workMultiplier(c, "building") * sim.society.laborMultiplier(helpers) * tools;
}

export function wreckBuilding(sim, building, severity) {
  if (building.status !== "done") return false;
  for (const c of sim.living()) if (c.inside === building.id && !c.cradle) sim.rouse(c);
  const kept = clamp(1 - severity, 0.1, 0.9);
  building.status = "site";
  building.damaged = true;
  building.laborDone = building.labor * kept;
  building.delivered = Object.fromEntries(Object.entries(building.need).map(([item, n]) => [item, Math.min(n, Math.ceil(n * (0.35 + kept * 0.65)))]));
  building.brokenAt = sim.time;
  sim.world.dirty.buildings.add(building.id);
  return true;
}

export function razeBuilding(sim, building) {
  for (const c of sim.living()) if (c.inside === building.id && !c.cradle) sim.rouse(c);
  sim.world.removeBuilding(building.id);
  sim.settled.delete(building.id);
  for (const c of sim.citizens) if (c.homeId === building.id) {
    c.homeId = null;
    sim.touch(c);
  }
  sim.emit("destroyed", { building: building.id, kind: building.kind, name: building.name });
}

export function completeBuilding(sim, building, by = null) {
  if (building.status === "done") return;
  const repaired = Boolean(building.damaged);
  building.status = "done";
  building.delivered = { ...building.need };
  building.laborDone = building.labor;
  building.completedAt = sim.time;
  delete building.damaged;
  delete building.brokenAt;
  sim.world.dirty.buildings.add(building.id);
  settleBuilding(sim, building, by, repaired);
}

export function settleBuilding(sim, building, by = null, repaired = false) {
  sim.settled.add(building.id);
  if (building.kind === "farm") building.crop ??= { stage: 0, tended: 0 };
  const builder = by?.name ? by : sim.citizen(building.builtBy);
  sim.emit("built", { building: building.id, kind: building.kind, name: building.name, by: builder?.id ?? building.builtBy ?? null, byName: builder?.name ?? null, ...(repaired ? { repaired } : {}) });
  if (building.kind !== "campfire") linkByRoad(sim, building);
  const crew = sim.citizens.filter((c) => c.alive && (c.id === building.builtBy || c.task?.params.site === building.id));
  for (const c of crew) {
    c.needs.purpose = clamp(c.needs.purpose + 0.22);
    stir(c, 0.12);
    if (repaired) feel(sim, c, "mended", { about: building.id, vars: { what: building.name } });
    remember(sim, c, t(sim.language, repaired ? "memory.mended" : "memory.built", { name: building.name }), 0.55);
  }
  for (const c of sim.citizens) if (c.alive) stir(c, 0.03);
  if (building.labor >= 36 && !repaired) sim.celebrateUntil = sim.time + 50;
  if (BUILDINGS[building.kind].beds) assignHomes(sim, building.builtBy);
}

export function adoptStrayBuildings(sim) {
  for (const building of sim.world.buildings.values()) {
    if (building.status !== "done" || sim.settled.has(building.id)) continue;
    sim.settled.add(building.id);
    if (building.kind === "farm") building.crop ??= { stage: 0, tended: 0 };
    if (building.kind !== "campfire") linkByRoad(sim, building);
  }
  if (sim.citizens.some((c) => c.alive && !sim.world.buildings.has(c.homeId))) assignHomes(sim);
}

export function linkByRoad(sim, building) {
  const { world } = sim;
  const hub = doneOf(sim, "campfire")[0];
  world.connectRoad(building, hub ? world.standBeside(hub, building.door) ?? world.center : world.center);
}

export const residentsOf = (sim, house) => sim.citizens.filter((c) => c.alive && c.homeId === house.id);

export function assignHomes(sim, firstId = null) {
  const houses = doneOf(sim).filter((b) => BUILDINGS[b.kind].beds);
  const ids = new Set([...sim.world.buildings.values()].filter((b) => BUILDINGS[b.kind].beds && (b.status === "done" || b.damaged)).map((b) => b.id));
  for (const c of sim.citizens) if (c.homeId && !ids.has(c.homeId)) c.homeId = null;
  const beds = new Map(houses.map((h) => [h, BUILDINGS[h.kind].beds - residentsOf(sim, h).length]));
  const homeless = sim.citizens.filter((c) => c.alive && !c.homeId).sort((a, b) => (b.id === firstId) - (a.id === firstId));
  for (const c of homeless) {
    if (c.cradle) continue;
    const partnerHome = sim.citizen(c.partnerId)?.homeId;
    const open = houses.filter((h) => beds.get(h) > 0);
    const house = open.find((h) => h.id === partnerHome) ?? open.sort((a, b) => beds.get(b) - beds.get(a))[0];
    if (!house) return;
    beds.set(house, beds.get(house) - 1);
    moveIn(sim, c, house);
  }
}

export function moveIn(sim, c, house) {
  c.homeId = house.id;
  if (!residentsOf(sim, house).some((r) => r.id === house.ownerId)) {
    house.ownerId = c.id;
    if (house.autoNamed !== false) house.name = t(sim.language, "building.house", { owner: firstName(c.name) });
  }
  sim.world.dirty.buildings.add(house.id);
  sim.touch(c);
  if (sim.time > sim.foundedAt) remember(sim, c, t(sim.language, "memory.home", { name: house.name }), 0.5);
}

export function shareHome(sim, a, b) {
  if (a.homeId === b.homeId && a.homeId) return;
  const [host, guest] = a.homeId ? [a, b] : [b, a];
  const house = sim.world.buildings.get(host.homeId);
  if (!house) return;
  const lodger = residentsOf(sim, house).find((c) => c !== host && c !== guest);
  const full = residentsOf(sim, house).length >= BUILDINGS[house.kind].beds;
  const vacated = sim.world.buildings.get(guest.homeId);
  if (full && !(lodger && vacated)) return;
  guest.homeId = null;
  if (full) moveIn(sim, lodger, vacated);
  moveIn(sim, guest, house);
}

export function foundVillage(sim, roster) {
  const placed = [];
  const raise = (kind, extra = {}) => {
    const spot = sim.world.findSite(kind);
    if (!spot) return null;
    const def = BUILDINGS[kind];
    const building = sim.world.addBuilding({
      kind, x: spot.x, y: spot.y, name: t(sim.language, ["farm", "house"].includes(kind) ? "building.old" : "building.named", { kind }), status: "done", need: { ...def.cost }, delivered: { ...def.cost },
      labor: def.labor, laborDone: def.labor, createdAt: 0, completedAt: 0, ...extra,
    });
    if (!building) return null;
    sim.settled.add(building.id);
    placed.push(building);
    if (kind !== "campfire") linkByRoad(sim, building);
    return building;
  };
  raise("campfire");
  raise("storehouse");
  raise("farm", { crop: { stage: 0.55, tended: 0.6 } });
  for (let n = 0; n < Math.max(1, Math.ceil(roster.length / 2)); n++) raise("house");
  const hub = placed[0] ? { x: placed[0].x + 0.5, y: placed[0].y + 0.5 } : sim.world.center;
  roster.forEach((entry, n) => {
    const angle = (n / Math.max(1, roster.length)) * Math.PI * 2;
    const radius = 2.2 + (n % 3) * 1.1;
    const spot = sim.world.nearestWalkable(hub.x + Math.cos(angle) * radius, hub.y + Math.sin(angle) * radius) ?? hub;
    const c = createCitizen(sim, { ...entry, x: spot.x, y: spot.y });
    sim.citizens.push(c);
    remember(sim, c, t(sim.language, "memory.born"), 0.8);
  });
  assignHomes(sim);
}
