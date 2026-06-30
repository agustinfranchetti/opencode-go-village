// Ecosystem: wild animals (sheep, deer, wolf) and fish (trout) in the pond/river.
//
// Populations reproduce slowly up to a carrying capacity. Over-hunting or
// overfishing crashes a species to local extinction — at 0 it stays 0 (no
// respawn). Wolves prey on sheep and threaten citizens; citizens can hunt
// prey for food, fish the waters, and kill wolves.
//
// Sheep/deer/wolf are individual moving entities (rendered as sprites); fish
// are a population count in the pond+river (rendered as a few visible trout).

import { POIS, clampToWorld } from "./map.js";

const HABITAT = {
  sheep: ["park", "woods"],
  deer: ["woods"],
  wolf: ["woods"],
};
const CARRYING = { sheep: 10, deer: 6, wolf: 3 };
const FISH_CARRYING = 30;
const BIRTH = { sheep: 0.0009, deer: 0.0007, wolf: 0.0004, fish: 0.0025 };
const FLEE_R = 145;
const PREY_R = 240;
const THREAT_R = 95;
const HUNT_R = 115;
const SPEED = { sheep: 20, deer: 34, wolf: 44 };

function randHabitat(species) {
  const ids = HABITAT[species];
  const pickId = ids[Math.floor(Math.random() * ids.length)];
  return POIS.find((p) => p.id === pickId);
}

export class Ecosystem {
  constructor({ emit }) {
    this.emit = emit;
    this.city = null;
    this.animals = [];
    this.fish = 18;
    this._seq = 0;
    this._birthAcc = { sheep: 0, deer: 0, wolf: 0, fish: 0 };
    this._extinct = { sheep: false, deer: false, wolf: false, fish: false };
    this._spawnInitial();
  }

  _spawnInitial() {
    if (this.animals.length) return;
    for (let i = 0; i < 6; i++) this._spawn("sheep");
    for (let i = 0; i < 4; i++) this._spawn("deer");
    for (let i = 0; i < 2; i++) this._spawn("wolf");
  }

  _spawn(species, x, y) {
    const home = randHabitat(species);
    const hx = x ?? home.x + (Math.random() - 0.5) * home.r * 1.4;
    const hy = y ?? home.y + (Math.random() - 0.5) * home.r * 1.4;
    const [cx, cy] = clampToWorld(hx, hy);
    this.animals.push({
      id: `${species[0]}${this._seq++}`,
      species,
      x: cx, y: cy,
      vx: 0, vy: 0,
      home: { x: home.x, y: home.y, r: home.r },
      dir: Math.random() * Math.PI * 2,
      dirUntil: Math.random() * 3000,
      state: "wander",
    });
  }

  _pop(species) {
    return this.animals.filter((a) => a.species === species).length;
  }

  update(dt, citizens) {
    // ---- reproduction (slows near carrying capacity; 0 stays 0) ----
    for (const sp of ["sheep", "deer", "wolf"]) {
      const pop = this._pop(sp);
      if (pop > 0) {
        this._birthAcc[sp] += pop * BIRTH[sp] * dt * (1 - pop / CARRYING[sp]);
        while (this._birthAcc[sp] >= 1) { this._spawn(sp); this._birthAcc[sp] -= 1; }
      }
    }
    if (this.fish > 0) {
      this._birthAcc.fish += this.fish * BIRTH.fish * dt * (1 - this.fish / FISH_CARRYING);
      while (this._birthAcc.fish >= 1) { this.fish++; this._birthAcc.fish -= 1; }
    }

    // ---- movement + predation (collect removals to avoid mid-iteration splice) ----
    const wolves = this.animals.filter((a) => a.species === "wolf");
    const toRemove = new Set();
    for (const a of this.animals) {
      if (a.species === "wolf") this._updateWolf(a, dt, this.animals, citizens, toRemove);
      else this._updatePrey(a, dt, wolves, citizens);
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      const [cx, cy] = clampToWorld(a.x, a.y);
      a.x = cx; a.y = cy;
    }
    if (toRemove.size) this.animals = this.animals.filter((a) => !toRemove.has(a.id));

    this._extinct.sheep = this._pop("sheep") === 0;
    this._extinct.deer = this._pop("deer") === 0;
    this._extinct.wolf = this._pop("wolf") === 0;
    this._extinct.fish = this.fish === 0;
  }

  _updatePrey(a, dt, wolves, citizens) {
    let threat = null, td = FLEE_R;
    for (const w of wolves) {
      const d = Math.hypot(w.x - a.x, w.y - a.y);
      if (d < td) { td = d; threat = w; }
    }
    for (const c of citizens) {
      const d = Math.hypot(c.x - a.x, c.y - a.y);
      if (d < td) { td = d; threat = c; }
    }
    if (threat) {
      const dx = a.x - threat.x, dy = a.y - threat.y;
      const dist = Math.hypot(dx, dy) || 1;
      const sp = SPEED[a.species];
      a.vx = (dx / dist) * sp;
      a.vy = (dy / dist) * sp;
      a.state = "flee";
      return;
    }
    if (a.dirUntil <= 0) {
      a.dir = Math.random() * Math.PI * 2;
      a.dirUntil = 2000 + Math.random() * 4000;
    }
    a.dirUntil -= dt * 1000;
    const sp = SPEED[a.species] * 0.45;
    a.vx = Math.cos(a.dir) * sp;
    a.vy = Math.sin(a.dir) * sp;
    const dh = Math.hypot(a.home.x - a.x, a.home.y - a.y);
    if (dh > a.home.r * 2) {
      a.vx += ((a.home.x - a.x) / dh) * sp * 0.7;
      a.vy += ((a.home.y - a.y) / dh) * sp * 0.7;
    }
    a.state = "wander";
  }

  _updateWolf(a, dt, animals, citizens, toRemove) {
    let prey = null, pd = PREY_R;
    for (const m of animals) {
      if (m.species !== "sheep" && m.species !== "deer") continue;
      const d = Math.hypot(m.x - a.x, m.y - a.y);
      if (d < pd) { pd = d; prey = m; }
    }
    if (prey) {
      const dx = prey.x - a.x, dy = prey.y - a.y;
      const dist = Math.hypot(dx, dy) || 1;
      a.vx = (dx / dist) * SPEED.wolf;
      a.vy = (dy / dist) * SPEED.wolf;
      a.state = "hunt";
      if (dist < 14) {
        toRemove.add(prey.id);
        this.emit("predation", { by: "wolf", species: prey.species });
      }
      return;
    }
    let cit = null, cd = THREAT_R;
    for (const c of citizens) {
      const d = Math.hypot(c.x - a.x, c.y - a.y);
      if (d < cd) { cd = d; cit = c; }
    }
    if (cit) {
      const dx = cit.x - a.x, dy = cit.y - a.y;
      const dist = Math.hypot(dx, dy) || 1;
      a.vx = (dx / dist) * SPEED.wolf * 0.65;
      a.vy = (dy / dist) * SPEED.wolf * 0.65;
      a.state = "stalk";
      cit.mood = Math.max(0, cit.mood - 0.02 * dt);
      cit.needs.energy = Math.max(0, cit.needs.energy - 0.01 * dt);
      if (Math.random() < 0.0025) this.emit("wolfThreat", { from: cit.id, fromName: cit.name });
      return;
    }
    if (a.dirUntil <= 0) { a.dir = Math.random() * Math.PI * 2; a.dirUntil = 3000 + Math.random() * 4000; }
    a.dirUntil -= dt * 1000;
    a.vx = Math.cos(a.dir) * SPEED.wolf * 0.35;
    a.vy = Math.sin(a.dir) * SPEED.wolf * 0.35;
    a.state = "wander";
  }

  // ---- citizen interactions ----
  hunt(citizen, species) {
    if (species !== "sheep" && species !== "deer") return { ok: false, reason: "no such prey" };
    let best = null, bd = HUNT_R;
    for (const a of this.animals) {
      if (a.species !== species) continue;
      const d = Math.hypot(a.x - citizen.x, a.y - citizen.y);
      if (d < bd) { bd = d; best = a; }
    }
    if (!best) return { ok: false, reason: "none nearby" };
    this.animals = this.animals.filter((a) => a.id !== best.id);
    const food = species === "deer" ? 3 : 2;
    this.city.addResource("food", food);
    this.emit("hunt", { from: citizen.id, fromName: citizen.name, species, food });
    return { ok: true, food, species };
  }

  fish(citizen) {
    const pond = POIS.find((p) => p.id === "pond");
    const nearPond = pond && Math.hypot(pond.x - citizen.x, pond.y - citizen.y) < 110;
    if (!nearPond) return { ok: false, reason: "no water" };
    if (this.fish <= 0) return { ok: false, reason: "no fish" };
    this.fish--;
    this.city.addResource("food", 1);
    this.emit("fish", { from: citizen.id, fromName: citizen.name });
    return { ok: true, food: 1 };
  }

  killNearbyWolf(citizen) {
    let best = null, bd = HUNT_R;
    for (const a of this.animals) {
      if (a.species !== "wolf") continue;
      const d = Math.hypot(a.x - citizen.x, a.y - citizen.y);
      if (d < bd) { bd = d; best = a; }
    }
    if (!best) return { ok: false, reason: "no wolf nearby" };
    this.animals = this.animals.filter((a) => a.id !== best.id);
    this.emit("kill", { from: citizen.id, fromName: citizen.name, species: "wolf" });
    return { ok: true };
  }

  // God-driven creation. Bypasses carrying-capacity logic — the god wills
  // creatures into being. Also revives a locally-extinct species.
  godSpawn(species, count = 1, near) {
    if (!["sheep", "deer", "wolf"].includes(species)) return;
    if (this._extinct) this._extinct[species] = false;
    for (let i = 0; i < count; i++) {
      if (near) {
        this._spawn(
          species,
          near.x + (Math.random() - 0.5) * near.r * 1.2,
          near.y + (Math.random() - 0.5) * near.r * 1.2
        );
      } else {
        this._spawn(species);
      }
    }
  }

  nearbyWildlife(x, y) {
    const R = 165;
    const counts = { sheep: 0, deer: 0, wolf: 0 };
    for (const a of this.animals) {
      if (Math.hypot(a.x - x, a.y - y) < R) counts[a.species]++;
    }
    if (!counts.sheep && !counts.deer && !counts.wolf) return null;
    return counts;
  }

  snapshot() {
    return {
      animals: this.animals.map((a) => ({
        id: a.id, species: a.species, x: Math.round(a.x), y: Math.round(a.y), state: a.state,
      })),
      fish: this.fish,
      extinct: { ...this._extinct },
    };
  }

  serialize() {
    return {
      animals: this.animals.map((a) => ({ id: a.id, species: a.species, x: a.x, y: a.y, home: a.home })),
      fish: this.fish,
      birthAcc: this._birthAcc,
      extinct: this._extinct,
      seq: this._seq,
    };
  }

  hydrate(data) {
    if (!data) return;
    if (Array.isArray(data.animals)) {
      this.animals = data.animals.map((a) => ({
        id: a.id, species: a.species, x: a.x, y: a.y, vx: 0, vy: 0,
        home: a.home || randHabitat(a.species),
        dir: Math.random() * Math.PI * 2, dirUntil: 0, state: "wander",
      }));
    }
    if (typeof data.fish === "number") this.fish = data.fish;
    if (data.birthAcc) this._birthAcc = data.birthAcc;
    if (data.extinct) this._extinct = data.extinct;
    if (typeof data.seq === "number") this._seq = data.seq;
    if (!this.animals.length) this._spawnInitial();
  }
}
