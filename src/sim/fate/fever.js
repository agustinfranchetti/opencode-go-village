import { DAY_SECONDS } from "../../shared/content.js";
import { about, tell } from "../chronicle.js";
import { sap } from "../Citizen.js";
import { feel, forgetFeeling, recall } from "../feelings.js";
import { clamp, distance } from "../movement.js";
import { firstName } from "../text.js";

const ONSET_PER_DAY = 0.026;
const SEASON_RISK = { spring: 0.9, summer: 0.7, autumn: 1.4, winter: 2.2 };
const DRAIN_PER_DAY = 0.88;
const CATCHING = 0.0045;
const REACH = 1.9;
const CARE_LASTS = 0.32;
const VIRULENT = 0.2;
const BLEEDING_PER_DAY = 0.95;
const FADING_PER_DAY = 0.95;
const REPRIEVE_DAYS = 9;
const EASED = { fever: 0.5, wound: 0.25, age: 0.8 };

export const ailmentOf = (c) => c.illness && (c.illness.kind ?? "fever");
export const ailing = (sim) => sim.living().filter((c) => ailmentOf(c) === "fever");
const elderly = (c) => c.age >= 60;

const frailty = (sim, c) => 1 + (elderly(c) ? 0.55 : 0) + (c.age < 12 ? 0.15 : 0) + (c.needs.food < 0.2 ? 0.5 : 0) + (sim.economy.heated ? 0 : 0.35);

export function fallIll(sim, c, { from = null } = {}) {
  if (!c?.alive || c.illness || c.cradle || sim.time < (c.immuneUntil ?? 0)) return false;
  c.illness = { since: sim.time, until: sim.time + sim.fate.rng.range(1.2, 2.2) * DAY_SECONDS, severity: 0.12, care: 0, from, kind: "fever", force: sim.fate.rng.chance(VIRULENT) ? 2.3 : sim.fate.rng.range(0.75, 1.15) };
  c.health = Math.min(c.health, 0.94);
  feel(sim, c, "ill", { days: 2.5 });
  recall(sim, c, "ill", {}, 0.7);
  const count = ailing(sim).length;
  tell(sim, count > 1 ? "feverSpread" : "fever", { name: firstName(c.name), count }, about(c));
  sim.touch(c);
  return true;
}

function takeToBed(sim, c, kind, days, force) {
  if (!c.alive || c.cradle) return false;
  c.illness = { since: sim.time, until: sim.time + days * DAY_SECONDS, severity: 1, care: 0, from: null, kind, force };
  sim.touch(c);
  return true;
}

export const bleed = (sim, c) => takeToBed(sim, c, "wound", 0.7, sim.fate.rng.range(0.7, 1.9));

export function fade(sim, c) {
  if (!takeToBed(sim, c, "age", 2.6, 1)) return;
  c.health = Math.min(c.health, 0.7);
  feel(sim, c, "frail");
  recall(sim, c, "fading", {}, 0.9);
  tell(sim, "fading", { name: firstName(c.name), age: c.age }, about(c));
}

export function recover(sim, c, by = null) {
  if (!c.illness) return;
  const kind = ailmentOf(c);
  c.illness = null;
  if (kind === "fever") c.immuneUntil = sim.time + DAY_SECONDS * 8;
  if (kind === "age") c.graceUntil = sim.time + DAY_SECONDS * REPRIEVE_DAYS;
  if (kind === "wound") c.health = Math.max(c.health, 0.45);
  forgetFeeling(c, "ill");
  feel(sim, c, "recovered");
  recall(sim, c, "cured", { by: by ? firstName(by.name) : null, kind }, 0.65);
  tell(sim, "recovered", { name: firstName(c.name), by: by ? firstName(by.name) : null, kind }, { ...about(c), ...(by ? { by: by.id, byName: by.name } : {}) });
  if (kind !== "fever") return sim.touch(c);
  if (!ailing(sim).length && sim.fate.state.outbreak > 3) tell(sim, "feverOver");
  if (!ailing(sim).length) sim.fate.state.outbreak = 0;
  sim.touch(c);
}

export function nurse(sim, c, other) {
  if (!other.illness) return;
  other.illness.care = 1;
  other.illness.nurse = c.id;
  if (ailmentOf(other) === "age") return sim.fate.warm(other, c, 0.08);
  other.illness.until -= (0.12 + sim.society.skillOf(c, "healing") * 0.25) * DAY_SECONDS;
  sim.fate.warm(other, c, 0.08);
}

function suffer(sim, dt) {
  for (const c of sim.living()) {
    const kind = ailmentOf(c);
    if (!kind || kind === "fever") continue;
    const { illness } = c;
    if (c.health >= 0.999 || sim.time >= illness.until) {
      recover(sim, c, kind === "wound" ? sim.citizen(illness.nurse) : null);
      continue;
    }
    illness.care = Math.max(0, illness.care - dt / (DAY_SECONDS * CARE_LASTS));
    const perDay = (kind === "wound" ? BLEEDING_PER_DAY : FADING_PER_DAY) * (illness.force ?? 1) * (illness.care > 0 ? EASED[kind] : 1);
    sap(sim, c, (perDay / DAY_SECONDS) * dt, kind === "wound" ? "accident" : "age");
  }
}

export function spreadFever(sim, dt) {
  suffer(sim, dt);
  const { rng, state } = sim.fate;
  const ill = ailing(sim);
  for (const c of ill) {
    const { illness } = c;
    if (c.health >= 0.999) {
      recover(sim, c);
      continue;
    }
    const age = (sim.time - illness.since) / DAY_SECONDS;
    illness.severity = clamp(Math.min(0.12 + age * 1.3, 1));
    illness.care = Math.max(0, illness.care - dt / (DAY_SECONDS * CARE_LASTS));
    sap(sim, c, ((DRAIN_PER_DAY * (illness.force ?? 1) * illness.severity * frailty(sim, c) * (illness.care > 0 ? EASED.fever : 1) * (c.inside ? 0.85 : 1.2)) / DAY_SECONDS) * dt, "illness");
    if (sim.time >= illness.until) {
      recover(sim, c, sim.citizen(illness.nurse));
      continue;
    }
    if (illness.severity < 0.17) continue;
    for (const o of sim.living()) {
      if (o.illness || o.cradle || sim.time < (o.immuneUntil ?? 0)) continue;
      const close = c.inside ? o.inside === c.inside : !o.inside && distance(o, c) < REACH;
      if (close && rng.next() < CATCHING * (elderly(o) ? 1.3 : 1) * dt) {
        state.outbreak = Math.max(state.outbreak, ill.length + 1);
        fallIll(sim, o, { from: c.id });
      }
    }
  }
  if (ill.length || sim.time - sim.foundedAt < DAY_SECONDS * 2 || sim.time - state.feverAt < DAY_SECONDS * 2.5) return;
  const people = sim.living().filter((c) => !c.cradle && sim.time >= (c.immuneUntil ?? 0));
  if (!people.length || !sim.fate.happens(ONSET_PER_DAY * people.length * SEASON_RISK[sim.climate.season] * (sim.economy.heated ? 1 : 1.6), dt)) return;
  const weights = people.map((c) => 0.4 + (1 - c.health) * 2 + (1 - c.needs.food) + (elderly(c) ? 0.7 : 0) + (c.homeId ? 0 : 1));
  let roll = rng.next() * weights.reduce((sum, w) => sum + w, 0);
  const chosen = people.find((_, i) => (roll -= weights[i]) < 0) ?? people[0];
  state.feverAt = sim.time;
  state.outbreak = 1;
  fallIll(sim, chosen);
}
