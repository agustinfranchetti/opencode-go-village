import { taleTexts, taleTone } from "./lore.js";

const KEPT = 40;
const MINOR = new Set(["envy", "feverSpread", "storyNight", "answered", "unanswered", "steps", "stormComing", "shoal", "herd", "recovered", "arcLost"]);

export function tell(sim, kind, vars = {}, fields = {}) {
  const texts = taleTexts(kind, vars);
  const event = sim.emit("tale", { kind, tone: taleTone(kind), text: texts[sim.language], texts, ...fields });
  if (!MINOR.has(kind)) {
    sim.chronicle.push({ day: sim.day, kind, texts });
    if (sim.chronicle.length > KEPT) sim.chronicle.splice(0, sim.chronicle.length - KEPT);
  }
  return event;
}

export const about = (c, role = "from") => ({ [role]: c?.id ?? null, [`${role}Name`]: c?.name ?? null });

export const recentTales = (sim, amount = 4) => sim.chronicle.slice(-amount).map(({ day, kind, texts }) => ({ day, kind, text: texts[sim.language] }));
