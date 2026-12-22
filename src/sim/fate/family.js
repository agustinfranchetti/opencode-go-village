import { DAY_SECONDS } from "../../shared/content.js";
import { about, tell } from "../chronicle.js";
import { isAdult, relationOf, stageOf } from "../Citizen.js";
import { assignHomes, moveIn, residentsOf } from "../Construction.js";
import { bedsOf } from "../economy.js";
import { feel, recall } from "../feelings.js";
import { firstName, t } from "../text.js";
import { fade } from "./fever.js";

const CRADLE_DAYS = 0.9;
const CHILD_YEARS_PER_DAY = 3.2;
const YEARS_PER_DAY = 0.5;
const GESTATION_DAYS = 1.1;
const CONCEPTION_PER_DAY = 0.4;
const MAX_CHILDREN = 2;
const FRAIL_AT = 62;

export const roomFor = (sim) => Math.max(6, sim.roster.length + 2 + Math.floor(sim.roster.length / 6)) + (sim.society.strangersWelcome() ? Math.ceil(sim.roster.length / 4) : 0);
const childrenOf = (sim, c) => sim.citizens.filter((o) => o.parents?.includes(c.id));
const pair = (a, b) => ({ a: firstName(a.name), b: firstName(b.name) });

function conceive(sim, dt) {
  const { state } = sim.fate;
  if (sim.living().length + state.cradles.length >= roomFor(sim) || sim.economy.foodDays < 1.6) return;
  for (const a of sim.living()) {
    const b = sim.citizen(a.partnerId);
    if (!b?.alive || a.id > b.id || !isAdult(a) || !isAdult(b) || !a.homeId || a.homeId !== b.homeId) continue;
    if (sim.world.buildings.get(a.homeId)?.status !== "done" || a.mood < 0.5 || b.mood < 0.5 || a.illness || b.illness) continue;
    if (state.cradles.some((entry) => entry.a === a.id) || childrenOf(sim, a).filter((c) => c.alive).length >= MAX_CHILDREN) continue;
    const eager = [a, b].some((c) => c.arc?.kind === "child") ? 2 : 1;
    const natural = a.look.gender !== b.look.gender && Math.max(a.age, b.age) < 52 && [a, b].find((c) => c.look.gender === "f")?.age < 46;
    const married = (a.married ? 1 : 0.35) * (natural ? 1 : 0.14);
    if (!sim.fate.happens(CONCEPTION_PER_DAY * eager * married, dt)) continue;
    state.cradles.push({ a: a.id, b: b.id, natural, due: sim.time + GESTATION_DAYS * DAY_SECONDS });
    if (!natural) continue;
    tell(sim, "expecting", pair(a, b), { a: a.id, b: b.id, aName: a.name, bName: b.name });
    for (const c of [a, b]) feel(sim, c, "expecting");
  }
}

function deliver(sim) {
  const { state } = sim.fate;
  for (const entry of state.cradles.filter((one) => sim.time >= one.due)) {
    state.cradles.splice(state.cradles.indexOf(entry), 1);
    const [a, b] = [sim.citizen(entry.a), sim.citizen(entry.b)];
    const mother = entry.natural ? [a, b].find((c) => c?.look.gender === "f") : null;
    if (entry.natural ? !mother?.alive : !a?.alive || !b?.alive) continue;
    bringChild(sim, a, b, entry.natural);
  }
}

function bringChild(sim, a, b, natural) {
  const parents = [a, b].filter((c) => c?.alive);
  const surname = sim.fate.rng.pick(parents).name.split(" ").slice(1).join(" ");
  const loads = sim.roster.map((entry) => ({ entry, n: sim.living().filter((c) => c.modelId === entry.modelId).length })).sort((x, y) => x.n - y.n);
  const { entry } = loads[0] ?? { entry: {} };
  const home = parents[0];
  const age = natural ? 1 : 5;
  const child = sim.addCitizen({
    modelId: entry.modelId, modelName: entry.modelName, x: home.x, y: home.y, age, surname, quiet: true, parents: [a.id, b.id],
    bio: t(sim.language, "child.bio", pair(a, b)), look: { skin: sim.fate.rng.pick(parents).look.skin, hair: sim.fate.rng.pick(parents).look.hair },
  });
  child.years = age;
  child.homeId = home.homeId;
  if (natural) Object.assign(child, { cradle: { until: sim.time + CRADLE_DAYS * DAY_SECONDS }, sleeping: true });
  const names = { ...pair(a, b), name: firstName(child.name) };
  for (const c of parents) {
    relationOf(sim, c, child).affinity = 0.85;
    relationOf(sim, child, c).affinity = 0.9;
    feel(sim, c, "parent", { about: child.id, vars: { name: names.name } });
    recall(sim, c, natural ? "birth" : "adopted", { name: names.name }, 1);
  }
  for (const c of sim.living()) if (c !== child && !parents.includes(c) && !c.cradle) recall(sim, c, "villageBirth", { name: names.name }, 0.45);
  recall(sim, child, "born", names, 0.8);
  tell(sim, natural ? "birth" : "foundling", names, { ...about(child), parents: [a.id, b.id], parentNames: [a.name, b.name] });
  carry(sim, child);
  return child;
}

function carry(sim, child) {
  const guardian = child.parents?.map((id) => sim.citizen(id)).find((c) => c?.alive) ?? sim.living().find((c) => c.homeId === child.homeId && c !== child && !c.cradle) ?? sim.living().find((c) => !c.cradle);
  const home = sim.world.buildings.get(guardian?.homeId);
  child.inside = home?.status === "done" ? home.id : "arms";
  child.homeId = guardian?.homeId ?? null;
  const at = home?.status === "done" ? { x: home.x + home.w / 2, y: home.y + home.h / 2 } : guardian ?? child;
  child.x = at.x;
  child.y = at.y;
}

function raise(sim, dt) {
  for (const c of sim.living()) {
    if (Math.floor(c.years ?? -1) !== c.age) c.years = c.age;
    if (c.cradle) {
      carry(sim, c);
      if (sim.time < c.cradle.until || sim.isNight || sim.hour < 8) continue;
      Object.assign(c, { cradle: null, sleeping: false, years: 4, age: 4 });
      const door = sim.world.buildings.get(c.inside)?.door ?? c;
      c.inside = null;
      const spot = sim.world.nearestWalkable(door.x, door.y, 12) ?? door;
      Object.assign(c, { x: spot.x, y: spot.y });
      tell(sim, "steps", { name: firstName(c.name) }, about(c));
      sim.touch(c);
      continue;
    }
    const before = c.age;
    c.years += (dt / DAY_SECONDS) * (c.years < 18 ? CHILD_YEARS_PER_DAY : YEARS_PER_DAY);
    c.age = Math.floor(c.years);
    if (c.age === before) continue;
    sim.touch(c);
    if (before < 18 && c.age >= 18 && c.parents) {
      c.goal = t(sim.language, "goal", { work: c.calling });
      tell(sim, "grown", { name: firstName(c.name) }, about(c));
    }
  }
}

function age(sim, dt) {
  const { state } = sim.fate;
  for (const c of sim.living()) {
    if (c.age < FRAIL_AT) continue;
    if (c.illness || sim.time < (c.graceUntil ?? 0)) continue;
    if (!c.frailSince) {
      c.frailSince = sim.time;
      if (c.age >= FRAIL_AT + 3 || sim.day > 3) {
        tell(sim, "frail", { name: firstName(c.name), age: c.age }, about(c));
        feel(sim, c, "frail");
      }
      continue;
    }
    if (sim.time - c.frailSince < DAY_SECONDS * 2.5 || !c.sleeping || sim.time - (state.oldAgeAt ?? -1e9) < DAY_SECONDS * 3.5) continue;
    if (sim.living().length <= Math.max(4, sim.roster.length * 0.5)) continue;
    if (!sim.fate.happens(Math.min(0.2, 0.035 + (c.age - FRAIL_AT) * 0.008) * 1.9, dt)) continue;
    state.oldAgeAt = sim.time;
    fade(sim, c);
  }
}

function protectOrphans(sim) {
  for (const c of sim.living()) {
    if (!c.parents || stageOf(c) !== "child" || c.orphaned || c.parents.some((id) => sim.citizen(id)?.alive)) continue;
    c.orphaned = true;
    const keeper = sim.living().filter((o) => isAdult(o) && o.homeId).sort((a, b) => (c.relations[b.id]?.affinity ?? 0) + b.temper.warm - (c.relations[a.id]?.affinity ?? 0) - a.temper.warm)[0];
    if (!keeper) continue;
    c.parents = [...c.parents, keeper.id];
    c.homeId = keeper.homeId;
    relationOf(sim, keeper, c).affinity = Math.max(0.6, relationOf(sim, keeper, c).affinity);
    relationOf(sim, c, keeper).affinity = Math.max(0.6, relationOf(sim, c, keeper).affinity);
    recall(sim, keeper, "adopted", { name: firstName(c.name) }, 0.9);
    tell(sim, "orphan", { name: firstName(c.name), by: firstName(keeper.name) }, about(c));
  }
}

function settleNewcomers(sim, dt) {
  const people = sim.living().length;
  if (!people || people >= sim.roster.length * 0.84 || sim.hour < 8 || sim.hour > 17 || sim.economy.foodDays < 1.2 || bedsOf(sim) <= people) return;
  if (sim.time - (sim.fate.state.strangerAt ?? sim.foundedAt) < DAY_SECONDS * 1.6 || !sim.fate.happens(1.2, dt)) return;
  sim.fate.state.strangerAt = sim.time;
  sim.welcomeNewcomer();
}

export function claimHouse(sim, c, house) {
  const guests = residentsOf(sim, house).filter((o) => o !== c && o.id !== c.partnerId && !o.parents?.includes(c.id));
  for (const guest of guests) guest.homeId = null;
  house.ownerId = null;
  moveIn(sim, c, house);
  const partner = sim.citizen(c.partnerId);
  if (partner?.alive && partner.homeId !== house.id) moveIn(sim, partner, house);
  for (const child of childrenOf(sim, c)) if (child.alive && stageOf(child) === "child") child.homeId = house.id;
  assignHomes(sim);
}

export function keepFamilies(sim, dt) {
  conceive(sim, dt);
  deliver(sim);
  raise(sim, dt);
  age(sim, dt);
  protectOrphans(sim);
  settleNewcomers(sim, dt);
}
