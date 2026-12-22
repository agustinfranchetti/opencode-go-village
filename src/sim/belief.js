import { clamp, distance } from "./movement.js";
import { remember, stir } from "./Citizen.js";
import { t } from "./text.js";

const EFFECTS = {
  help: { faith: 0.22, fear: -0.1, mood: 0.08 },
  wonder: { faith: 0.14, fear: 0.05, mood: 0.02 },
  harm: { faith: -0.08, fear: 0.32, mood: -0.12 },
};

export function opinionOf(sim, belief) {
  const { faith, fear, divine, seen } = belief;
  const key = !divine
    ? !seen ? "none" : fear > 0.4 ? "strangerBad" : faith > 0.4 ? "strangerGood" : "stranger"
    : fear > 0.55 && faith < fear ? "terror" : faith > 0.6 && fear > 0.35 ? "awe" : faith > 0.75 ? "adore" : faith > 0.4 ? "trust" : "doubt";
  return t(sim.language, `opinion.${key}`);
}

export function nudgeBelief(sim, c, { faith = 0, fear = 0, divine = false }) {
  const { belief } = c;
  const before = opinionOf(sim, belief);
  belief.faith = clamp(belief.faith + faith * (faith > 0 ? 1.15 - belief.faith : 1));
  belief.fear = clamp(belief.fear + fear * (fear > 0 ? 1.25 - c.temper.brave * 0.6 : 1));
  if (divine) belief.divine = true;
  const after = opinionOf(sim, belief);
  if (after !== before || !belief.opinion) belief.opinion = after;
  sim.touch(c);
}

export function witness(sim, x, y, { kind = "wonder", strength = 0.5, by = "player", radius = 14, text = null, reveals = true } = {}) {
  const effect = EFFECTS[kind] ?? EFFECTS.wonder;
  const ours = by === "player";
  const seen = [];
  const avatarNear = ours && sim.avatar.active && distance(sim.avatar, { x, y }) < 9;
  for (const c of sim.citizens) {
    if (!c.alive) continue;
    const gap = distance(c, { x, y });
    if (gap > radius || (c.sleeping && gap > 4 && radius < sim.world.size)) continue;
    const near = radius >= sim.world.size ? 0.6 : 1 - (gap / radius) * 0.6;
    const force = clamp(strength, 0, 1.5) * near;
    const recognised = !c.belief.divine && avatarNear && sim.avatar.form === "human";
    if (ours) {
      c.belief.seen++;
      nudgeBelief(sim, c, { faith: effect.faith * force * (0.7 + c.temper.pious * 0.6), fear: effect.fear * force, divine: reveals });
    }
    stir(c, effect.mood * force);
    if (text) remember(sim, c, text, clamp(0.3 + force * 0.5));
    if (recognised && reveals) remember(sim, c, t(sim.language, "memory.reveal"), 0.85);
    if (ours && !c.sleeping) c.lastReactionAt = Math.min(c.lastReactionAt, sim.time - 20);
    seen.push(c.id);
  }
  return seen;
}
