import { DAY_SECONDS } from "../shared/content.js";
import { feelingOf, feelingText, memoryText } from "./lore.js";
import { remember } from "./Citizen.js";
import { clamp } from "./movement.js";

const MOST = 12;

const strength = (sim, f) => f.amount * Math.max(0, 1 - (sim.time - f.t) / (f.days * DAY_SECONDS));

export function feel(sim, c, key, { about = null, vars = {}, scale = 1, days } = {}) {
  if (!c?.alive) return;
  const base = feelingOf(key);
  const entry = { key, about, vars, amount: base.amount * scale, t: sim.time, days: days ?? base.days };
  const twin = c.feelings.findIndex((f) => f.key === key && f.about === about);
  if (twin >= 0) {
    if (Math.abs(strength(sim, c.feelings[twin])) > Math.abs(entry.amount)) entry.amount = c.feelings[twin].amount;
    c.feelings.splice(twin, 1);
  }
  c.feelings.push(entry);
  if (c.feelings.length > MOST) c.feelings.sort((a, b) => Math.abs(strength(sim, b)) - Math.abs(strength(sim, a))).length = MOST;
  sim.touch(c);
}

export function forgetFeeling(c, key, about = undefined) {
  c.feelings = c.feelings.filter((f) => f.key !== key || (about !== undefined && f.about !== about));
}

export const feels = (c, key) => c.feelings.some((f) => f.key === key);

export function heartOf(sim, c) {
  let sum = 0;
  for (const f of c.feelings) sum += strength(sim, f);
  return clamp(sum, -0.55, 0.32);
}

export function fadeFeelings(sim, c) {
  if (c.feelings.some((f) => sim.time - f.t > f.days * DAY_SECONDS)) c.feelings = c.feelings.filter((f) => sim.time - f.t <= f.days * DAY_SECONDS);
}

export function feelingsNow(sim, c) {
  return c.feelings
    .map((f) => ({ key: f.key, about: f.about, text: feelingText(sim.language, f.key, f.vars), amount: Math.round(strength(sim, f) * 100) / 100 }))
    .filter((f) => Math.abs(f.amount) >= 0.02)
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
}

export const recall = (sim, c, key, vars, weight = 0.5) => remember(sim, c, memoryText(sim.language, key, vars), weight);
