import { DAY_SECONDS } from "../../shared/content.js";
import { createRng, hashSeed } from "../../shared/rng.js";
import { recover, spreadFever } from "./fever.js";
import { burn, firesOf, sparkNear } from "./fire.js";
import { argued, loveBlooms, partWays, sour, tendBonds, warm } from "./bonds.js";
import { comfortAfterReturn, holdFunerals, mournFor } from "./grief.js";
import { joinLands } from "./ground.js";
import { keepFamilies } from "./family.js";
import { noteMercy, weighPrayers } from "./prayers.js";
import { pursueArcs } from "./arcs.js";
import { boltStrikes, skyFalls } from "./sky.js";
import { stageOf } from "../Citizen.js";
import { fadeFeelings } from "../feelings.js";
import { seasonTurns, stormBreaks, tryLuck } from "./luck.js";

const MOURNING_DAYS = 4;
const TOLL = 0.1;
const ENDURING = 0.45;

const freshState = () => ({ deaths: [], wrathUntil: 0, funerals: [], cradles: [], omens: [], said: {}, outbreak: 0, feverAt: -1e9, brawlAt: -1e9, wedAt: -1e9, splitAt: null, wintered: false, storyDay: 0, strangerAt: null, oldAgeAt: null });

export function createFate(sim) {
  const rng = createRng(hashSeed(`${sim.seed}:fate`));
  let groundClock = 0;
  let slowClock = 0;

  const fate = {
    rng,
    state: freshState(),
    happens: (perDay, dt) => rng.next() < (perDay * dt) / DAY_SECONDS,
    warm: (c, other, amount) => warm(sim, c, other, amount),
    sour: (c, other, amount, why) => sour(sim, c, other, amount, why),
    argued: (a, b, tone) => argued(sim, a, b, tone),
    firesNow: () => firesOf(sim),
    spares,
    update,
    notice,
    onDeath,
    onRevival(c) {
      comfortAfterReturn(sim, c);
      fate.state.deaths = fate.state.deaths.filter((entry) => entry.id !== c.id);
    },
    serialize: () => ({ ...fate.state, rng: rng.state() }),
    hydrate(saved) {
      if (!saved) return;
      const { rng: seed, ...state } = JSON.parse(JSON.stringify(saved));
      fate.state = { ...freshState(), ...state };
      if (seed !== undefined) rng.restore(seed);
    },
  };

  function spares(c, cause) {
    if (cause === "quarrel" || (stageOf(c) === "child" && cause !== "god")) return true;
    if (sim.time < fate.state.wrathUntil) return false;
    const people = sim.living().length;
    if (people <= Math.max(3, Math.ceil(sim.roster.length * ENDURING))) return true;
    const recent = fate.state.deaths.filter((entry) => entry.natural && sim.time - entry.t < MOURNING_DAYS * DAY_SECONDS).length;
    return recent >= Math.max(1, Math.round(people * TOLL));
  }

  function onDeath(c, cause, by) {
    fate.state.deaths = [...fate.state.deaths, { id: c.id, t: sim.time, natural: !["player", "rival"].includes(by) }].slice(-40);
    mournFor(sim, c, cause, by);
  }

  function notice(event) {
    if (event.type === "weather" && event.weather === "storm") stormBreaks(sim);
    if (event.type === "season") seasonTurns(sim, event.season);
    if (event.type === "bond" && event.kind === "love") loveBlooms(sim, sim.citizen(event.a), sim.citizen(event.b));
    if (event.type === "parted") partWays(sim, sim.citizen(event.a), sim.citizen(event.b));
    if (event.type === "killed") for (const c of sim.living()) if (c.arc?.kind === "avenge" && c.arc.beast === event.kind && (c.id === event.by || sim.citizen(event.by)?.task?.kind === "hunt_beast")) c.arc.settled = true;
    if (event.type !== "power" || !event.ok) return;
    if (event.impact === "harm") fate.state.wrathUntil = sim.time + DAY_SECONDS;
    if (event.power === "heal") for (const id of event.affected ?? []) if (sim.citizen(id)?.illness) recover(sim, sim.citizen(id));
    if (event.power === "lightning" && Number.isFinite(event.params?.x)) {
      sparkNear(sim, event.params.x, event.params.y);
      boltStrikes(sim, event);
    }
    if (event.power === "meteor") skyFalls(sim, event);
    noteMercy(sim, event);
  }

  function update(dt) {
    burn(sim, dt);
    spreadFever(sim, dt);
    tryLuck(sim, dt);
    tendBonds(sim, dt);
    keepFamilies(sim, dt);
    holdFunerals(sim);
    groundClock += dt;
    if (groundClock >= 4) {
      groundClock = 0;
      joinLands(sim);
    }
    slowClock += dt;
    if (slowClock < 2) return;
    pursueArcs(sim, slowClock);
    weighPrayers(sim);
    for (const c of sim.living()) fadeFeelings(sim, c);
    slowClock = 0;
  }

  return fate;
}
