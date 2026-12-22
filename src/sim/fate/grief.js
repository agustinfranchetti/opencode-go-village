import { DAY_SECONDS } from "../../shared/content.js";
import { about, tell } from "../chronicle.js";
import { feel, forgetFeeling, recall } from "../feelings.js";
import { clamp } from "../movement.js";
import { remember, stir } from "../Citizen.js";
import { firstName, t } from "../text.js";

const isKin = (a, b) => Boolean(a.parents?.includes(b.id) || b.parents?.includes(a.id));
const DAYLIGHT = [8.5, 18.5];

export function mournFor(sim, lost, cause, by) {
  const divine = ["player", "rival"].includes(by) && cause !== "strike";
  const vars = { name: firstName(lost.name) };
  for (const c of sim.living()) {
    if (c.cradle) continue;
    const affinity = c.relations[lost.id]?.affinity ?? 0;
    const partner = lost.partnerId === c.id;
    const kin = isKin(c, lost);
    if (partner) feel(sim, c, "widowed", { about: lost.id, vars });
    else if (kin) feel(sim, c, "bereaved", { about: lost.id, vars });
    else if (affinity > 0.12) feel(sim, c, "grief", { about: lost.id, vars, scale: clamp(0.25 + affinity, 0.3, 1.1) });
    else if (affinity < -0.4) feel(sim, c, "relief", { about: lost.id, vars });
    if (affinity >= -0.4) stir(c, -(0.05 + Math.max(0, affinity) * 0.15 + (partner || kin ? 0.12 : 0)));
    if (!divine) remember(sim, c, t(sim.language, "memory.died", { name: lost.name }), partner || kin ? 1 : clamp(0.55 + affinity * 0.35, 0.4, 0.95));
    if (["wolf", "bear"].includes(cause) && affinity > 0.35) c.vengeance = { id: lost.id, name: lost.name, beast: cause, t: sim.time };
    if (partner || kin || affinity > 0.6) c.bereftOf = { id: lost.id, name: lost.name, t: sim.time };
  }
  const grave = sim.graves.find((entry) => entry.citizen === lost.id);
  if (grave) sim.fate.state.funerals.push({ grave: grave.id, citizen: lost.id, name: lost.name, at: funeralTime(sim), came: [], open: false });
}

function funeralTime(sim) {
  const soon = sim.time + DAY_SECONDS / 20;
  const hour = ((soon % DAY_SECONDS) / DAY_SECONDS) * 24;
  if (hour >= DAYLIGHT[0] && hour <= DAYLIGHT[1]) return soon;
  const morning = (Math.floor(soon / DAY_SECONDS) + (hour > DAYLIGHT[1] ? 1 : 0)) * DAY_SECONDS;
  return morning + (DAYLIGHT[0] / 24) * DAY_SECONDS;
}

export const graveOf = (sim, funeral) => sim.graves.find((grave) => grave.id === funeral.grave) ?? null;

export function funeralFor(sim, c) {
  if (c.cradle || c.illness || c.health < 0.35) return null;
  return sim.fate.state.funerals.find((funeral) => funeral.open && !funeral.came.includes(c.id) && funeral.guests.includes(c.id)) ?? null;
}

export function holdFunerals(sim) {
  const { state } = sim.fate;
  for (const funeral of [...state.funerals]) {
    const grave = graveOf(sim, funeral);
    if (!grave) {
      state.funerals.splice(state.funerals.indexOf(funeral), 1);
      continue;
    }
    if (!funeral.open) {
      if (sim.time < funeral.at || sim.world.buildings.size && [...sim.world.buildings.values()].some((b) => b.fire > 0)) continue;
      const bondWith = (c) => (c.relations[funeral.citizen]?.affinity ?? 0) + (c.bereftOf?.id === funeral.citizen ? 1 : 0);
      const near = sim.living().filter((c) => !c.cradle && sim.world.reachable(c.inside ? sim.world.buildings.get(c.inside)?.door ?? c : c, grave));
      funeral.guests = near.filter((c) => bondWith(c) > 0.05).sort((a, b) => bondWith(b) - bondWith(a)).slice(0, 12).map((c) => c.id);
      funeral.open = true;
      funeral.until = sim.time + 75;
      continue;
    }
    const waiting = funeral.guests.some((id) => sim.citizen(id)?.alive && sim.citizen(id).task?.kind === "funeral");
    if (sim.time < funeral.until || (waiting && sim.time < funeral.until + 40)) continue;
    state.funerals.splice(state.funerals.indexOf(funeral), 1);
    if (funeral.came.length) tell(sim, "funeral", { name: funeral.name, count: funeral.came.length }, { ...about({ id: funeral.citizen, name: funeral.name }), x: grave.x, y: grave.y, mourners: funeral.came });
  }
}

export function sayFarewell(sim, c, funeral) {
  if (funeral.came.includes(c.id)) return;
  funeral.came.push(c.id);
  feel(sim, c, "farewell", { about: funeral.citizen, vars: { name: firstName(funeral.name) } });
  recall(sim, c, "funeral", { name: firstName(funeral.name) }, 0.6);
}

export function comfortAfterReturn(sim, back) {
  for (const c of sim.living()) for (const key of ["grief", "widowed", "bereaved", "relief", "farewell"]) forgetFeeling(c, key, back.id);
  for (const c of sim.living()) {
    if (c.bereftOf?.id === back.id) c.bereftOf = null;
    if (c.vengeance?.id === back.id) c.vengeance = null;
  }
  sim.fate.state.funerals = sim.fate.state.funerals.filter((funeral) => funeral.citizen !== back.id);
}
