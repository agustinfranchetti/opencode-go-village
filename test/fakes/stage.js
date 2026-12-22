import { loadConfig } from "../../src/config.js";
import { createRivalGod } from "../../src/divine/RivalGod.js";
import { interpretWill } from "../../src/divine/interpret.js";
import { createBudget } from "../../src/mind/Budget.js";
import { buildRoster, modelById } from "../../src/mind/catalog.js";
import { createGateway } from "../../src/mind/Gateway.js";
import { createMind } from "../../src/mind/Mind.js";
import { createSim } from "../../src/sim/Sim.js";
import { dice } from "./brain.js";
import { startFakeProvider } from "./provider.js";

const TICK_MS = 100;
const PATIENCE_MS = 120;
const SILENT = { warn() {}, error() {}, log() {} };
const breathe = () => new Promise((resolve) => setImmediate(resolve));

function createClock(start = 1_800_000_000_000) {
  let now = start;
  let ids = 0;
  const alarms = new Map();
  return {
    now: () => now,
    setTimeout(fn, ms) {
      alarms.set(++ids, { at: now + Math.max(0, ms), fn });
      return ids;
    },
    clearTimeout: (id) => void alarms.delete(id),
    sleep(ms) {
      return new Promise((resolve) => this.setTimeout(resolve, ms));
    },
    advance(ms) {
      now += ms;
      for (const [id, alarm] of [...alarms]) {
        if (alarm.at > now) continue;
        alarms.delete(id);
        alarm.fn();
      }
    },
  };
}

function createWire(clock, latency) {
  const travelling = new Set();
  async function request(url, options = {}) {
    const trip = { since: performance.now() };
    travelling.add(trip);
    const leftAt = clock.now();
    let answer;
    try {
      const response = await fetch(url, options);
      answer = { ok: response.ok, status: response.status, headers: response.headers, body: await response.text() };
    } finally {
      travelling.delete(trip);
    }
    if (options.method === "POST") {
      const wait = leftAt + latency(url, options) - clock.now();
      if (wait > 0) await clock.sleep(wait);
      if (options.signal?.aborted) throw new Error("aborted");
    }
    return { ...answer, text: async () => answer.body };
  }
  async function settle() {
    await breathe();
    while ([...travelling].some((trip) => performance.now() - trip.since < PATIENCE_MS)) await breathe();
    await breathe();
  }
  return { request, settle };
}

export async function openStage({ env = {}, language = "es", seed = "ensayo", people = 8, offline = false, provider: providerOptions = {}, temper = null, latency = null, rivalAwake = false, budget: budgetUsd = "50", log = SILENT } = {}) {
  const provider = await startFakeProvider({ seed, ...providerOptions });
  const config = loadConfig({
    env: { ...(offline ? {} : { OPENCODE_API_KEY: "go-test-key" }), LANGUAGE: language, SEED: seed, MAX_CITIZENS: String(people), BUDGET_USD_PER_HOUR: String(budgetUsd), ...provider.env, ...env },
    envFile: null,
  });
  const clock = createClock();
  const roll = dice(`${seed}:latency`);
  const wire = createWire(clock, latency ?? (() => 900 + roll.next() * 3200));
  const gateway = createGateway(config, { now: clock.now, sleep: (ms) => clock.sleep(ms), timers: clock, random: roll.next, fetch: wire.request, log, autoStart: false, sessionId: "rehearsal" });
  if (gateway.start) await gateway.start();
  const budget = createBudget({ usdPerHour: config.budgetUsdPerHour, now: clock.now });
  const { citizens: roster, godModel, warnings } = buildRoster(config, { missing: gateway.missing?.() });
  const mind = createMind({ gateway, budget, language, now: clock.now });
  const sim = createSim({ seed, roster, mind, language });
  const rival = createRivalGod({ sim, gateway, modelId: godModel, language, temper });
  rival.setEnabled(rivalAwake);
  sim.rival = rival;
  mind.attach(sim);
  await mind.inventPersonas(sim.citizens);

  const events = [];
  sim.on((event) => events.push({ ...event, at: sim.time, day: sim.day, hour: sim.hour }));

  async function tick() {
    clock.advance(TICK_MS);
    sim.step(TICK_MS / 1000);
    mind.update(TICK_MS / 1000);
    rival.update(TICK_MS / 1000);
    await wire.settle();
  }

  async function run(seconds, until = null) {
    for (let i = 0; i < seconds * (1000 / TICK_MS); i++) {
      await tick();
      if (until?.()) return true;
    }
    return !until;
  }

  async function during(promise, limit = 60) {
    let settled = false;
    const watched = Promise.resolve(promise).finally(() => (settled = true));
    watched.catch(() => {});
    await run(limit, () => settled);
    if (!settled) throw new Error(`nothing came back in ${limit} s`);
    return watched;
  }

  const answersFrom = (id, since = 0) => events.slice(since).filter((event) => event.type === "say" && event.from === id && event.to === "player");

  async function talk(id, text, { limit = 40 } = {}) {
    const since = events.length;
    const startedAt = clock.now();
    const sent = sim.playerSay(id, text);
    if (!sent.ok) return { ok: false, reason: sent.reason };
    await run(limit, () => answersFrom(id, since).length > 0);
    const [answer] = answersFrom(id, since);
    return { ok: Boolean(answer), text: answer?.text ?? null, tone: answer?.tone ?? null, seconds: (clock.now() - startedAt) / 1000 };
  }

  async function enterNear(citizen, form = "human", name = "Agus") {
    sim.avatar.enter({ x: citizen.x + 1.5, y: citizen.y, form, name });
    await run(0.5);
  }

  const wish = (text, selection = null) => during(interpretWill(text, { sim, gateway, godModel, language, selection }), 30);

  return {
    provider, config, clock, gateway, budget, mind, sim, rival, events, godModel, warnings, run, during, talk, enterNear, answersFrom, wish,
    familyOf: (citizen) => modelById(citizen.modelId)?.family ?? null,
    async close() {
      mind.stop();
      gateway.stop?.();
      await provider.close();
    },
  };
}
