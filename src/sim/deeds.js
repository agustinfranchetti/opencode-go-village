import { DAY_SECONDS } from "../shared/content.js";
import { isAdult, relationOf, stir } from "./Citizen.js";
import { doneOf } from "./Construction.js";
import { feel } from "./feelings.js";
import { makePeace, marry, settleBrawl, startBrawl } from "./fate/bonds.js";
import { throwWater } from "./fate/fire.js";
import { graveOf, sayFarewell } from "./fate/grief.js";
import { beastName, spokenLine, taskText } from "./lore.js";
import { clamp, distance, distanceTo, spotAround, spotBeside, spotFor } from "./movement.js";
import { canConverse, realTime, speechSeconds, utter } from "./social.js";
import { act, approach, enter, labour, need, refugeFrom, wake, walk } from "./tasks.js";
import { firstName, nameOf } from "./text.js";
import { tell } from "./chronicle.js";

export const CHORES = {
  workshop: { pose: "craft", shows: "help_build", work: "building", seconds: 16, rounds: 2 },
  garden: { pose: "water", shows: "farm", work: "farming", seconds: 8, rounds: 3 },
  storehouse: { pose: "lift", shows: "gather", work: "leading", seconds: 8, rounds: 2 },
  house: { pose: "hammer", shows: "help_build", work: "building", seconds: 12, rounds: 2 },
  market: { pose: "give", shows: "give", work: "leading", seconds: 9, rounds: 2 },
  school: { pose: "paint", shows: "teach", work: "teaching", seconds: 12, rounds: 2 },
  well: { pose: "water", shows: "gather", work: "farming", seconds: 7, rounds: 1 },
  kitchen: { pose: "stir", shows: "cook", work: "cooking", seconds: 10, rounds: 2 },
  tavern: { pose: "stir", shows: "cook", work: "cooking", seconds: 10, rounds: 2 },
  shrine: { pose: "tend", shows: "pray", work: "faith", seconds: 9, rounds: 2 },
  church: { pose: "tend", shows: "pray", work: "faith", seconds: 10, rounds: 2 },
  statue: { pose: "craft", shows: "help_build", work: "art", seconds: 9, rounds: 2 },
  townhall: { pose: "paint", shows: "help_build", work: "leading", seconds: 12, rounds: 2 },
  watchtower: { pose: "guard", shows: "defend", work: "guarding", seconds: 14, rounds: 2 },
  campfire: { text: "carve", pose: "craft", shows: "help_build", work: "art", seconds: 15, rounds: 2 },
};

const label = (sim, key, vars) => taskText(sim.language, key, vars);
const person = (sim, c, id) => need(sim.citizen(id)?.alive && sim.citizen(id) !== c ? sim.citizen(id) : null, "fail.nobody");

function* reach(sim, c, other, range = 1.6, options = {}) {
  need(yield* approach(sim, c, () => (other.alive && !other.inside ? other : null), range, { seconds: 35, ...options }), "fail.path", { place: firstName(other.name) });
}

export const DEEDS = {
  douse(sim, c, params) {
    const fire = need(sim.world.buildings.get(params.building), "fail.sitegone");
    need(fire.fire > 0, "fail.sitedone");
    return {
      label: label(sim, "douse", { building: fire.name }),
      shows: "help_build",
      *run() {
        const burning = () => sim.world.buildings.get(fire.id) === fire && fire.fire > 0;
        const well = doneOf(sim, "well").filter((b) => sim.world.reachable(c, b)).sort((a, b) => distanceTo(fire, a) - distanceTo(fire, b))[0];
        const shore = sim.world.nearestWater(fire.x + fire.w / 2, fire.y + fire.h / 2);
        const useWell = well && (!shore || distanceTo(fire, well) < distance(shore, { x: fire.x, y: fire.y }));
        need(useWell || shore, "fail.path", { place: nameOf(sim.language, "landmarks", "lake") });
        while (burning()) {
          yield* walk(sim, c, () => (useWell ? spotBeside(sim, c, well) : spotAround(sim, c, shore, { min: 0, max: 2 }) ?? shore), { run: true });
          yield act(sim, c, 1.6, "water", { face: useWell ? well : shore.water ?? shore });
          if (!burning()) break;
          yield* walk(sim, c, () => spotBeside(sim, c, fire), { run: true });
          yield act(sim, c, 0.9, "throw", { face: fire });
          if (!burning()) break;
          throwWater(sim, c, fire);
          if (sim.fate.rng.chance(0.03 * fire.fire)) sim.hurt(c, 0.12, "fire");
        }
      },
    };
  },

  chore(sim, c, params) {
    const place = need(sim.world.buildings.get(params.place) ?? doneOf(sim, params.place)[0], "fail.place", { place: params.place });
    need(place.status === "done" && !(place.fire > 0) && sim.world.reachable(c, place), "fail.path", { place: place.name });
    const spec = need(CHORES[place.kind], "fail.act");
    params.place = place.id;
    return {
      label: label(sim, spec.text ?? place.kind),
      shows: spec.shows,
      *run() {
        for (let round = 0; round < spec.rounds; round++) {
          yield* walk(sim, c, () => (place.kind === "campfire" ? spotAround(sim, c, place, { min: 1.2, max: 3.2 }) : spotFor(sim, c, place)));
          yield labour(sim, c, spec.work, spec.seconds, spec.pose, { face: place });
          if (sim.world.buildings.get(place.id) !== place) return;
        }
        place.tendedAt = sim.time;
        if (place.kind === "workshop") sim.economy.tools = clamp(sim.economy.tools + 0.3);
        c.needs.purpose = clamp(c.needs.purpose + 0.06);
      },
    };
  },

  feed_chickens(sim, c) {
    const bird = need(sim.wildlife.nearest("chicken", c.x, c.y, 26), "fail.noprey");
    return {
      label: label(sim, "chickens"),
      shows: "farm",
      *run() {
        for (let round = 0; round < 3; round++) {
          const target = sim.wildlife.get(bird.id) ?? sim.wildlife.nearest("chicken", c.x, c.y, 12);
          if (!target || !(yield* approach(sim, c, () => sim.wildlife.get(target.id), 1.7, { seconds: 18 }))) return;
          yield act(sim, c, 5, "sow", { face: target });
        }
        c.needs.purpose = clamp(c.needs.purpose + 0.05);
      },
    };
  },

  play(sim, c) {
    return {
      label: label(sim, "play"),
      shows: "celebrate",
      *run() {
        const friend = sim.living().filter((o) => o !== c && o.age < 14 && !o.cradle && !o.inside && distance(o, c) < 16)[0];
        const home = friend ?? doneOf(sim, "campfire")[0] ?? sim.world.center;
        for (let round = 0; round < 3; round++) {
          yield* walk(sim, c, () => spotAround(sim, c, friend?.alive && !friend.inside ? friend : home, { min: 1, max: 5 }) ?? { x: c.x, y: c.y }, { run: true });
          yield act(sim, c, sim.rng.range(3, 6), sim.rng.pick(["cheer", "dance", "wave"]), { step: "work" });
          c.needs.social = clamp(c.needs.social + 0.05);
        }
        stir(c, 0.06);
      },
    };
  },

  funeral(sim, c, params) {
    const funeral = need(sim.fate.state.funerals.find((entry) => entry.citizen === params.of), "fail.absent");
    const grave = need(graveOf(sim, funeral), "fail.absent");
    return {
      label: label(sim, "funeral", { name: firstName(funeral.name) }),
      shows: "pray",
      *run() {
        yield* walk(sim, c, () => spotAround(sim, c, grave, { min: 1.1, max: 3.6 }));
        yield act(sim, c, 5, "stand", { step: "idle", face: grave });
        if (funeral.guests[0] === c.id || (!funeral.spoken && sim.time > funeral.until - 25)) {
          funeral.spoken = true;
          const text = spokenLine(sim.fate.rng, sim.language, "eulogy", { name: firstName(funeral.name) });
          utter(sim, c, null, text, "warm");
          yield act(sim, c, Math.min(14, realTime(sim, speechSeconds(text))), "speak", { step: "talk", face: grave });
        }
        yield act(sim, c, 11, "kneel", { step: "idle", face: grave });
        sayFarewell(sim, c, funeral);
      },
    };
  },

  visit(sim, c, params) {
    const grave = need(sim.graves.find((entry) => entry.citizen === params.of), "fail.absent");
    need(sim.world.reachable(c, grave), "fail.path", { place: firstName(grave.name) });
    return {
      label: label(sim, "visit", { name: firstName(grave.name) }),
      shows: "pray",
      *run() {
        yield* walk(sim, c, () => spotAround(sim, c, grave, { min: 0.9, max: 2.6 }));
        yield act(sim, c, 9, "kneel", { step: "idle", face: grave });
        c.lastVisitDay = sim.day;
        stir(c, 0.05);
      },
    };
  },

  wed(sim, c, params) {
    const love = person(sim, c, params.to);
    const fire = doneOf(sim, "campfire")[0] ?? sim.world.center;
    return {
      label: label(sim, "wedding", { name: firstName(love.name) }),
      shows: "celebrate",
      *run() {
        yield* walk(sim, c, () => spotAround(sim, c, fire, { min: 1.4, max: 3 }));
        yield act(sim, c, 30, "wait", { step: "idle", face: love, until: () => (!love.alive || love.task?.kind !== "wed" ? "off" : distance(c, love) < 3.4 && love.task.step !== "walk" ? "ready" : null) });
        if (!love.alive || love.task?.kind !== "wed" || distance(c, love) > 4) return;
        const text = spokenLine(sim.fate.rng, sim.language, "vows", { name: firstName(love.name) });
        utter(sim, c, love.id, text, "warm");
        yield act(sim, c, 7, "speak", { step: "talk", face: love });
        marry(sim, c, love);
        yield act(sim, c, 12, "dance", { face: love });
      },
    };
  },

  panic(sim, c, params) {
    const danger = { x: params.x, y: params.y };
    return {
      label: label(sim, "panic"),
      shows: "flee",
      *run() {
        const calm = sim.time + (params.seconds ?? 10);
        if (sim.fate.rng.chance(0.3)) utter(sim, c, null, spokenLine(sim.fate.rng, sim.language, "panic"), "hostile");
        const refuge = refugeFrom(sim, c, danger, 12);
        if (refuge) yield* walk(sim, c, refuge, { run: true });
        while (sim.time < calm) yield act(sim, c, Math.min(4, calm - sim.time + 0.1), sim.fate.rng.pick(["cower", "look", "cower"]), { step: "idle", face: danger });
      },
    };
  },

  confront(sim, c, params) {
    const rival = person(sim, c, params.to);
    return {
      label: label(sim, "confront", { name: firstName(rival.name) }),
      shows: "talk",
      *run() {
        yield* reach(sim, c, rival, 1.8);
        yield act(sim, c, 8, "wait", { step: "idle", face: rival, until: () => (canConverse(sim, rival) ? "free" : null) });
        need(startBrawlFrom(sim, c, rival), "fail.engaged", { to: firstName(rival.name) });
      },
    };
  },

  brawl(sim, c, params) {
    const rival = person(sim, c, params.to);
    return {
      label: label(sim, "brawl", { name: firstName(rival.name) }),
      shows: "talk",
      *run() {
        if (!params.answering) utter(sim, c, rival.id, spokenLine(sim.fate.rng, sim.language, "brawl", { name: firstName(rival.name) }), "hostile");
        yield* reach(sim, c, rival, 1.3, { run: true, seconds: 6 });
        yield act(sim, c, 5, "fight", { face: rival });
        if (!params.answering && rival.alive) {
          settleBrawl(sim, c, rival, params.why);
          if (c.arc?.kind === "feud" && c.arc.with === rival.id) c.arc.settled = true;
          if (rival.arc?.kind === "feud" && rival.arc.with === c.id) rival.arc.settled = true;
        }
        yield act(sim, c, 2.5, "guard", { step: "idle", face: rival });
      },
    };
  },

  story(sim, c) {
    const fire = need(doneOf(sim, "campfire")[0], "fail.nofire");
    const tale = need(sim.chronicle.length ? sim.fate.rng.pick(sim.chronicle.slice(-14)) : null, "fail.notext");
    return {
      label: label(sim, "story"),
      shows: "relax",
      *run() {
        yield* walk(sim, c, () => spotAround(sim, c, fire, { min: 1.2, max: 2.6 }));
        const story = tale.texts[sim.language];
        const text = spokenLine(sim.fate.rng, sim.language, "story", { story });
        utter(sim, c, null, text, "warm");
        yield act(sim, c, 14, "speak", { step: "talk", face: fire });
        const listeners = sim.living().filter((o) => o !== c && !o.sleeping && !o.inside && distance(o, fire) < 7);
        if (listeners.length < 2) return;
        for (const o of [...listeners, c]) {
          feel(sim, o, "story");
          o.needs.social = clamp(o.needs.social + 0.08);
        }
        sim.fate.state.storyDay = sim.day;
        tell(sim, "storyNight", { name: firstName(c.name), story }, { from: c.id, fromName: c.name });
      },
    };
  },

  hunt_beast(sim, c, params) {
    const quarry = () => sim.wildlife.animals.filter((animal) => animal.kind === params.beast && sim.world.reachable(c, animal)).sort((a, b) => distance(a, c) - distance(b, c))[0] ?? null;
    need(quarry(), "fail.noprey");
    return {
      label: label(sim, "hunt", { name: firstName(params.name), animal: beastName(sim.language, params.beast) }),
      shows: "defend",
      *run() {
        const deadline = sim.time + 80;
        while (sim.time < deadline && c.health > 0.45 && c.arc?.kind === "avenge" && !c.arc.settled) {
          const beast = quarry();
          if (!beast || !(yield* approach(sim, c, () => sim.wildlife.get(beast.id), 4.2, { run: distance(c, beast) < 16, seconds: 30 }))) break;
          yield labour(sim, c, "hunting", 1.4, "throw", { face: beast });
          if (!sim.wildlife.get(beast.id)) continue;
          if (sim.fate.rng.chance(0.4 + sim.society.skillOf(c, "hunting") * 0.4)) sim.wildlife.hurt(beast.id, 1.5, c.id);
        }
      },
    };
  },

  bed_rest(sim, c) {
    const home = shelterOf(sim, c);
    return {
      label: label(sim, "rest"),
      shows: "sleep",
      *run() {
        yield* restIndoors(sim, c, home, () => (!c.illness && c.health > 0.55 ? "well" : c.needs.food < 0.28 && sim.stock.food() > 0.3 ? "hungry" : null));
      },
    };
  },
};

function startBrawlFrom(sim, c, rival) {
  if (!canConverse(sim, rival) || rival.task?.source === "god") return false;
  if (relationOf(sim, c, rival).affinity > -0.05) return makePeace(sim, c, rival) ?? true;
  return startBrawl(sim, c, rival);
}

export function shelterOf(sim, c) {
  const usable = (b) => b?.status === "done" && !(b.fire > 0) && sim.world.reachable(c, b);
  const own = sim.world.buildings.get(c.homeId);
  if (usable(own)) return own;
  const hosts = sim.living().filter((o) => o !== c && usable(sim.world.buildings.get(o.homeId)) && ((c.relations[o.id]?.affinity ?? 0) > 0.1 || c.parents?.includes(o.id) || o.parents?.includes(c.id)));
  hosts.sort((a, b) => (c.relations[b.id]?.affinity ?? 0) - (c.relations[a.id]?.affinity ?? 0));
  return sim.world.buildings.get(hosts[0]?.homeId) ?? null;
}

export function* restIndoors(sim, c, home, until) {
  if (home) yield* walk(sim, c, home.door, { near: 0.9 });
  else {
    const fire = doneOf(sim, "campfire")[0];
    if (fire) yield* walk(sim, c, () => spotAround(sim, c, fire, { min: 1.6, max: 4.2 }));
  }
  c.sleeping = true;
  if (home) enter(c, home);
  try {
    yield act(sim, c, 1e6, "sleep", { step: "sleep", until });
  } finally {
    wake(sim, c);
  }
}

export function choreOptions(sim, c) {
  const { hour } = sim;
  if (hour < 6.5 || hour > 19) return [];
  const calling = sim.society.workOf(c) ?? c.calling;
  const options = [];
  for (const b of doneOf(sim)) {
    const spec = CHORES[b.kind];
    if (!spec || b.fire > 0 || (b.kind === "house" && b.id !== c.homeId)) continue;
    const crowd = sim.citizens.filter((o) => o !== c && o.alive && o.task?.kind === "chore" && o.task.params.place === b.id).length;
    if (crowd >= (["campfire", "workshop", "market"].includes(b.kind) ? 2 : 1)) continue;
    const stale = clamp((sim.time - (b.tendedAt ?? b.completedAt ?? 0)) / (DAY_SECONDS * 0.4));
    const again = c.recentWork.filter((key) => key === `chore:${b.id}`).length * 0.14;
    options.push({ action: { action: "chore", place: b.id }, score: 0.12 + stale * 0.2 + (calling === spec.work ? 0.28 : 0) + sim.society.skillOf(c, spec.work) * 0.1 - again - distanceTo(c, b) * 0.004 });
  }
  if (sim.wildlife.nearest("chicken", c.x, c.y, 26) && !sim.citizens.some((o) => o.alive && o !== c && o.task?.kind === "feed_chickens")) options.push({ action: { action: "feed_chickens" }, score: 0.3 + (calling === "farming" ? 0.15 : 0) - c.recentWork.filter((key) => key === "feed_chickens").length * 0.2 });
  return options;
}

export const mayTell = (sim, c) => isAdult(c) && sim.chronicle.length > 2 && sim.fate.state.storyDay !== sim.day && !sim.citizens.some((o) => o.alive && o.task?.kind === "story");
