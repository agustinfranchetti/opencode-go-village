import { tell } from "../chronicle.js";
import { remember } from "../Citizen.js";
import { feel } from "../feelings.js";
import { taleTexts, wordOf } from "../lore.js";
import { distance } from "../movement.js";
import { startTask } from "../tasks.js";
import { t } from "../text.js";

const PANIC = { meteor: 26, lightning: 9 };

export function scatterFrom(sim, at, reach, seconds) {
  for (const c of sim.living()) {
    const gap = distance(c, at);
    if (gap > reach || c.sleeping || c.inside || c.cradle || c.task?.source === "god" || c.conversation?.with === "player") continue;
    startTask(sim, c, { action: "panic", x: at.x, y: at.y, seconds: seconds * (1.25 - gap / reach / 2) }, "instinct");
  }
}

export function skyFalls(sim, { params, by, byName, ruins = [], victims = [], splash = false }) {
  const { x, y } = params;
  const vars = { ruins, victims, splash, by: by === "rival" ? byName : null };
  const memory = taleTexts("meteor", { ...vars, by: vars.by ?? t(sim.language, "god") })[sim.language];
  for (const c of sim.living()) {
    if (c.cradle) continue;
    remember(sim, c, memory, 1);
    if (distance(c, params) < PANIC.meteor) feel(sim, c, "fright", { vars: { what: wordOf(sim.language, "sky") } });
  }
  tell(sim, "meteor", vars, { x, y, by });
  scatterFrom(sim, params, PANIC.meteor, 16);
}

export function boltStrikes(sim, { params, hitCitizens = [] }) {
  scatterFrom(sim, params, PANIC.lightning, hitCitizens.length ? 9 : 4);
}

