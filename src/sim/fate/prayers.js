import { DAY_SECONDS } from "../../shared/content.js";
import { about, tell } from "../chronicle.js";
import { nudgeBelief } from "../belief.js";
import { feel, recall } from "../feelings.js";
import { arcText, beastName, pleaLine } from "../lore.js";
import { nearestPredator } from "../tasks.js";
import { firstName } from "../text.js";
import { firesOf } from "./fire.js";

const PATIENCE_DAYS = { heal: 0.8, self: 0.8, food: 1, fire: 0.12, rain: 1, calm: 0.3, beast: 0.5, wood: 0.8, home: 1.5, love: 2, lost: 1.5, peace: 1.5, mercy: 0.8, dream: 2, lonely: 0.6 };
const HELPS = {
  heal: ["heal"], self: ["heal"], food: ["stock", "give", "spawn_animal", "plant", "need"], fire: ["weather"], rain: ["weather"], calm: ["weather"], beast: ["destroy", "lightning", "move"], wood: ["stock", "season", "weather", "give"],
  home: ["build", "finish_building"], love: ["bond"], lost: ["revive"], peace: ["bond"], mercy: ["heal", "stock", "give", "weather", "omen", "revive"], dream: ["build", "finish_building", "bond", "persona", "stock", "destroy"], lonely: ["whisper", "bond", "need", "spawn_villager"],
};

export function urgentWish(sim, c) {
  const { economy, climate, language } = sim;
  const wishes = [];
  const add = (key, weight, vars = {}, about = null) => wishes.push({ key, weight, vars, about });
  const [fire] = firesOf(sim);
  if (fire) add("fire", 1.6, { building: fire.name }, fire.id);
  if (c.illness || c.health < 0.4) add("self", 1.2);
  const dear = Object.entries(c.relations).filter(([, r]) => r.affinity > 0.3 || r.bond === "love").map(([id]) => sim.citizen(id)).filter((o) => o?.alive && (o.illness?.severity > 0.4 || o.health < 0.4)).sort((a, b) => a.health - b.health)[0];
  if (dear) add("heal", 1.1 + (c.partnerId === dear.id ? 0.4 : 0), { name: firstName(dear.name) }, dear.id);
  if (c.belief.fear > 0.55) add("mercy", 0.7 + c.belief.fear * 0.5);
  if (economy.foodDays < 1.3) add("food", 1.3 - economy.foodDays * 0.4, { days: Math.max(0, Math.round(economy.foodDays)) });
  if (!economy.heated || (climate.season === "winter" && sim.stock.get("wood") < 8)) add("wood", 0.9);
  if (climate.moisture < 0.13 && climate.season !== "winter") add("rain", 0.65);
  if (climate.weather === "storm") add("calm", 0.7);
  const beast = nearestPredator(sim, sim.world.center.x, sim.world.center.y, 20);
  if (beast && c.temper.brave < 0.6) add("beast", 0.8, { animal: beastName(language, beast.kind) }, beast.id);
  if (!sim.world.buildings.has(c.homeId)) add("home", 0.85);
  if (c.bereftOf && sim.time - c.bereftOf.t < DAY_SECONDS * 3) add("lost", 0.9, { name: firstName(c.bereftOf.name) }, c.bereftOf.id);
  if (c.arc?.kind === "court") add("love", 0.6, { name: firstName(c.arc.withName) }, c.arc.with);
  if (c.arc?.kind === "reconcile") add("peace", 0.6, { name: firstName(c.arc.withName) }, c.arc.with);
  if (c.arc && !["court", "reconcile", "feud", "avenge"].includes(c.arc.kind)) add("dream", 0.35, { goal: lower(arcText(language, c.arc, "goal")) });
  if (c.needs.social < 0.25) add("lonely", 0.55);
  return wishes.sort((a, b) => b.weight - a.weight)[0] ?? { key: "thanks", weight: 0.12, vars: {}, about: null };
}

const lower = (text) => text.charAt(0).toLowerCase() + text.slice(1);

export function composePrayer(sim, c) {
  const wish = urgentWish(sim, c);
  return { ...wish, text: pleaLine(sim.rng, sim.language, wish.key, wish.vars, (sim.fate.state.prayed ??= [])) };
}

export function rememberPlea(sim, c, wish) {
  c.plea = wish.key === "thanks" ? null : { key: wish.key, about: wish.about, text: wish.text, t: sim.time, until: sim.time + PATIENCE_DAYS[wish.key] * DAY_SECONDS, food: sim.stock.food(), wood: sim.stock.get("wood"), arc: c.arc?.kind ?? null, touched: null };
}

const beastGone = (sim, id) => !sim.wildlife.animals.some((animal) => animal.id === id && Math.hypot(animal.x - sim.world.center.x, animal.y - sim.world.center.y) < 24);

const GRANTED = {
  heal: (sim, c, p) => { const o = sim.citizen(p.about); return Boolean(o?.alive && !o.illness && o.health > 0.7); },
  self: (sim, c) => !c.illness && c.health > 0.7,
  food: (sim, c, p) => sim.stock.food() > p.food + sim.living().length * 0.7 || c.needs.food > 0.9 && p.touched === c.id,
  fire: (sim, c, p) => !(sim.world.buildings.get(p.about)?.fire > 0) && sim.world.buildings.has(p.about),
  rain: (sim) => ["rain", "storm"].includes(sim.climate.weather),
  calm: (sim) => sim.climate.weather !== "storm",
  beast: (sim, c, p) => beastGone(sim, p.about),
  wood: (sim, c, p) => sim.stock.get("wood") > p.wood + 10 || sim.climate.season !== "winter",
  home: (sim, c) => sim.world.buildings.has(c.homeId),
  love: (sim, c, p) => c.partnerId === p.about,
  lost: (sim, c, p) => Boolean(sim.citizen(p.about)?.alive),
  peace: (sim, c, p) => (c.relations[p.about]?.affinity ?? 0) > 0,
  mercy: (sim, c) => c.belief.fear < 0.45,
  dream: (sim, c, p) => c.arc?.kind !== p.arc,
  lonely: (sim, c) => c.needs.social > 0.5,
};

export function noteMercy(sim, event) {
  for (const c of sim.living()) if (c.plea && HELPS[c.plea.key]?.includes(event.power) && event.impact !== "harm") c.plea.touched = { by: event.by, name: event.byName, citizen: event.affected?.includes(c.id) ? c.id : null };
}

export function weighPrayers(sim) {
  for (const c of sim.living()) {
    const { plea } = c;
    if (!plea) continue;
    const divine = plea.touched;
    if (GRANTED[plea.key](sim, c, plea)) {
      c.plea = null;
      if (!divine) continue;
      feel(sim, c, "answered");
      recall(sim, c, "answered", { prayer: plea.text }, 0.9);
      if (divine.by === "player") nudgeBelief(sim, c, { faith: 0.18, fear: -0.06 });
      tell(sim, "answered", { name: firstName(c.name), prayer: plea.text, god: divine.name ?? null }, { ...about(c), by: divine.by, byName: divine.name, plea: plea.key });
      continue;
    }
    if (sim.time < plea.until) continue;
    c.plea = null;
    if (!["heal", "self", "food", "lost", "home", "wood", "mercy"].includes(plea.key)) continue;
    feel(sim, c, "forsaken");
    recall(sim, c, "forsaken", { prayer: plea.text }, 0.6);
    nudgeBelief(sim, c, { faith: -0.05 });
    if (sim.fate.rng.chance(0.25)) tell(sim, "unanswered", { name: firstName(c.name), prayer: plea.text }, { ...about(c), plea: plea.key });
  }
}
