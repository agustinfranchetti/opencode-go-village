// City: the world. Owns all citizens + the ledger, runs a fixed-timestep
// movement loop (so the village always looks alive between model decisions),
// and produces snapshots the server broadcasts to the UI.
// Also holds the emergent world state: professions villagers have founded and
// houses they have built. These grow over time as citizens use those actions.

import { Citizen } from "./Citizen.js";
import { TownLedger } from "./TownLedger.js";
import { Ecosystem } from "./Ecosystem.js";
import { POIS, housePlots, WORLD_W, WORLD_H, COLS, ROWS, TILE, clampToWorld, RIVER } from "./map.js";

const PHYSICS_HZ = 30;
const LEDGER_TICK_MS = 10000;

let bid = 0; // dynamic building id counter
let pidf = 0; // profession id counter

export class City {
  constructor({ models, gateway, emit, god }) {
    this.gateway = gateway;
    this.emit = emit;
    this.sim = { paused: false, speed: 1 };
    this.models = models;
    this.god = god || null;

    const houses = housePlots(models.length);
    this.houses = houses; // static starter houses (one per citizen)

    // emergent world state — starts empty, grows as citizens act
    this.buildings = []; // {id, x, y, label, builtBy}
    this.professions = []; // {id, name, description, founder}
    this.resources = { wood: 0, food: 0 }; // village stores, accumulated by gathering

    this.ledger = new TownLedger({ activeCount: models.length, emit });
    this.ecosystem = new Ecosystem({ emit });
    this.ecosystem.city = this;
    this.citizens = models.map((m, i) => {
      const c = new Citizen({
        model: m,
        gateway,
        ledger: this.ledger,
        sim: this.sim,
        emit,
        house: houses[i],
        index: i,
        city: this,
      });
      return c;
    });
    for (const c of this.citizens) c.setPeers(this.citizens);

    this.pois = POIS;
    this.world = { w: WORLD_W, h: WORLD_H, cols: COLS, rows: ROWS, tile: TILE };
    this._acc = 0;
    this._last = 0;
    this._running = false;
  }

  start() {
    if (this._running) return;
    this._running = true;
    this._last = Date.now();
    this._physicsTimer = setInterval(() => this._tick(), 1000 / PHYSICS_HZ);
    this._ledgerTimer = setInterval(() => this.ledger.tick(), LEDGER_TICK_MS);
    for (const c of this.citizens) c.start();
  }

  stop() {
    this._running = false;
    if (this._physicsTimer) clearInterval(this._physicsTimer);
    if (this._ledgerTimer) clearInterval(this._ledgerTimer);
    for (const c of this.citizens) c.stop();
  }

  _tick() {
    const now = Date.now();
    let dt = (now - this._last) / 1000;
    this._last = now;
    if (this.sim.paused) return;
    dt = Math.min(0.1, dt) * (this.sim.speed || 1);
    for (const c of this.citizens) c.update(dt);
    this.ecosystem.update(dt, this.citizens);
  }

  setPaused(p) {
    this.sim.paused = !!p;
    this.emit("sim", { paused: this.sim.paused, speed: this.sim.speed });
  }

  setSpeed(s) {
    this.sim.speed = Math.max(0.1, Math.min(4, Number(s) || 1));
    this.emit("sim", { paused: this.sim.paused, speed: this.sim.speed });
  }

  citizenById(id) {
    return this.citizens.find((c) => c.id === id) || null;
  }

  // ---- emergent world mutations (called by citizens) ----
  buildHouse(citizen, label) {
    // place a small house a little ahead of the citizen, clamped to the world
    const angle = Math.atan2(citizen.vy || 0.001, citizen.vx || 0.001) + (Math.random() - 0.5);
    let x = citizen.x + Math.cos(angle) * 60;
    let y = citizen.y + Math.sin(angle) * 60;
    [x, y] = clampToWorld(x, y);
    // avoid stacking exactly on an existing building
    const tooClose = [...this.houses, ...this.buildings].some(
      (b) => Math.hypot(b.x - x, b.y - y) < 50
    );
    if (tooClose) {
      x += (Math.random() - 0.5) * 80;
      y += (Math.random() - 0.5) * 80;
      [x, y] = clampToWorld(x, y);
    }
    const built = {
      id: `b${++bid}`,
      x,
      y,
      label: String(label || "").trim().slice(0, 40) || null,
      builtBy: citizen.name,
      builtAt: Date.now(),
    };
    this.buildings.push(built);
    this.emit("build", { id: built.id, x, y, label: built.label, builtBy: citizen.name });
    this.moodNudge(citizen, 0.05);
    return built;
  }

  createProfession(citizen, name, description) {
    name = String(name || "").trim().slice(0, 40);
    if (!name) return null;
    // don't duplicate
    if (this.professions.some((p) => p.name.toLowerCase() === name.toLowerCase())) return null;
    const prof = {
      id: `prof${++pidf}`,
      name,
      description: String(description || "").trim().slice(0, 120),
      founder: citizen.name,
      createdAt: Date.now(),
    };
    this.professions.push(prof);
    this.emit("profession", prof);
    this.moodNudge(citizen, 0.04);
    return prof;
  }

  takeProfession(citizen, name) {
    name = String(name || "").trim();
    const prof = this.professions.find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (!prof) return false;
    citizen.profession = prof.name;
    this.emit("professionTaken", { citizenId: citizen.id, citizenName: citizen.name, profession: prof.name });
    return true;
  }

  professionsSummary() {
    if (!this.professions.length) return "";
    return this.professions.map((p) => `${p.name}${p.description ? ` — ${p.description}` : ""}`).join("; ");
  }

  // Add (or remove) a resource. Called by _interpretDo when citizens do things
  // that produce or consume resources.
  addResource(name, amount) {
    this.resources[name] = Math.max(0, (this.resources[name] || 0) + amount);
    this.emit("resource", { ...this.resources });
  }

  // A citizen prays at the shrine. The prayer is passed to the God, who decides
  // whether to grant it (potentially by editing the simulation code).
  pray(citizen, content) {
    if (this.god) {
      this.god.receivePrayer(citizen, content);
    }
  }

  // The human player speaks to the god directly — treated as a fellow god.
  // Returns the god's reply (a string) for the UI to display.
  async playerPray(content) {
    if (this.god) return await this.god.converse(content);
    return null;
  }

  moodNudge(citizen, amt) {
    citizen.mood = Math.max(0, Math.min(1, citizen.mood + amt));
  }

  // Compact world snapshot for the WebSocket broadcast (~20fps caller rate).
  snapshot() {
    return {
      world: this.world,
      pois: this.pois.map((p) => ({ id: p.id, name: p.name, type: p.type, x: p.x, y: p.y, r: p.r, color: p.color })),
      houses: this.houses.map((h) => ({ id: h.id, x: h.x, y: h.y, r: h.r, color: h.color })),
      buildings: this.buildings.map((b) => ({ id: b.id, x: b.x, y: b.y, label: b.label, builtBy: b.builtBy })),
      professions: this.professions.map((p) => ({ id: p.id, name: p.name, description: p.description, founder: p.founder })),
      resources: { ...this.resources },
      citizens: this.citizens.map((c) => ({
        id: c.id,
        name: c.name,
        color: c.model.color,
        profession: c.profession,
        x: Math.round(c.x),
        y: Math.round(c.y),
        facing: c.facing,
        moving: !!(c.vx || c.vy),
        mood: Math.round(c.mood * 100) / 100,
        needs: {
          hunger: Math.round(c.needs.hunger * 100) / 100,
          energy: Math.round(c.needs.energy * 100) / 100,
          social: Math.round(c.needs.social * 100) / 100,
          purpose: Math.round(c.needs.purpose * 100) / 100,
        },
        busy: c.busy,
        personaReady: c.personaReady,
      })),
      ledger: this.ledger.snapshot(),
      god: this.god ? this.god.snapshot() : null,
      ecosystem: this.ecosystem.snapshot(),
      river: RIVER,
      sim: { paused: this.sim.paused, speed: this.sim.speed },
    };
  }

  // Full detail for the inspector when a citizen is clicked.
  inspect(id) {
    const c = this.citizenById(id);
    if (!c) return null;
    return c.snapshot();
  }

  // Find what's at a world point (POI, building, or house) and who's near it.
  inspectPlace(x, y) {
    const VISIT_R = 80;
    // check POIs first (largest)
    let place = null;
    let bestD = Infinity;
    for (const p of this.pois) {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < p.r && d < bestD) { bestD = d; place = { kind: "poi", id: p.id, name: p.name, type: p.type, x: p.x, y: p.y, color: p.color }; }
    }
    // dynamic buildings
    for (const b of this.buildings) {
      const d = Math.hypot(b.x - x, b.y - y);
      if (d < 24 && d < bestD) { bestD = d; place = { kind: "building", id: b.id, name: b.label || "House", x: b.x, y: b.y, builtBy: b.builtBy }; }
    }
    // starter houses
    for (const h of this.houses) {
      const d = Math.hypot(h.x - x, h.y - y);
      if (d < 24 && d < bestD) {
        const resident = this.citizens.find((c) => c.house && c.house.id === h.id);
        bestD = d;
        place = { kind: "house", id: h.id, name: "Home", x: h.x, y: h.y, residentName: resident ? resident.name : null, residentId: resident ? resident.id : null };
      }
    }
    if (!place) return null;
    // who's currently visiting?
    const visitors = this.citizens
      .filter((c) => Math.hypot(c.x - place.x, c.y - place.y) < VISIT_R)
      .map((c) => ({ id: c.id, name: c.name, color: c.model.color, profession: c.profession }));
    place.visitors = visitors;
    return place;
  }

  serialize() {
    return {
      citizens: this.citizens.map((c) => c.serialize()),
      ledger: this.ledger.serialize(),
      buildings: this.buildings,
      professions: this.professions,
      resources: this.resources,
      ecosystem: this.ecosystem.serialize(),
    };
  }

  hydrate(data) {
    if (!data) return;
    if (data.citizens) {
      for (const c of this.citizens) {
        const cd = data.citizens.find((x) => x.id === c.id);
        c.hydrate(cd);
      }
    }
    this.ledger.hydrate(data.ledger);
    this.buildings = Array.isArray(data.buildings) ? data.buildings : [];
    this.professions = Array.isArray(data.professions) ? data.professions : [];
    if (data.resources && typeof data.resources === "object") {
      this.resources = { wood: data.resources.wood || 0, food: data.resources.food || 0 };
    }
    this.ecosystem.hydrate(data.ecosystem);
    bid = Math.max(bid, ...this.buildings.map((b) => parseInt(String(b.id).slice(1)) || 0), 0);
    pidf = Math.max(pidf, ...this.professions.map((p) => parseInt(String(p.id).slice(4)) || 0), 0);
  }
}
