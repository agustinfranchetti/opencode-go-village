import { spawn } from "node:child_process";
import { register } from "node:module";
import assert from "node:assert/strict";
import http from "node:http";
import { closeSync, mkdtempSync, openSync, rmSync, writeSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import WebSocket from "ws";
import { createHost } from "../src/server/host.js";
import { POWERS } from "../src/shared/content.js";
import { mend } from "../src/server/repair.js";
import { WS_CLIENTS } from "../src/server/protocol.js";
import { applyPower } from "../src/divine/powers.js";
import { createRivalGod } from "../src/divine/RivalGod.js";
import { interpretLocally, interpretWill } from "../src/divine/interpret.js";
import { createVigil } from "../src/divine/vigil.js";
import { createBudget } from "../src/mind/Budget.js";
import { createSim } from "../src/sim/Sim.js";
import { explainStartError, startServer } from "../src/server/start.js";
import { createVillageFounder } from "../src/server/village.js";
import { SAVE_VERSION, createMemoryStore, openSqlite, openStore } from "../src/store/Store.js";

const quiet = { log() {}, warn() {}, error() {} };

function stubSim({ seed = "stub", saved = null } = {}) {
  const listeners = new Set();
  const inputs = [];
  let dirty = {};
  const citizens = saved?.citizens ?? [
    { id: "v1", name: "Mara", alive: true, x: 4, y: 4, memories: [{ t: 1, day: 1, text: "llegué", weight: 1 }] },
    { id: "v2", name: "Oskar", alive: false, x: 6, y: 4, memories: [] },
  ];
  const sim = {
    world: { seed },
    citizens,
    time: saved?.time ?? 0,
    day: 1,
    paused: false,
    speed: 1,
    language: "es",
    stepped: 0,
    inputs,
    said: [],
    avatar: {
      active: false,
      form: "human",
      enter({ form }) {
        this.active = true;
        this.form = form;
      },
      leave() {
        this.active = false;
      },
      input: (input) => inputs.push(input),
      act: (act) => ({ ok: act.kind !== "gather", reason: act.kind === "gather" ? "nada cerca" : undefined }),
      snapshot() {
        return { active: this.active, form: this.form };
      },
    },
    step(dt) {
      if (sim.explode) throw new Error("boom");
      sim.stepped += dt;
      sim.time += dt;
    },
    citizen: (id) => citizens.find((c) => c.id === id),
    attend: () => ({ ok: true }),
    playerSay(id, text) {
      sim.said.push([id, text]);
      return { ok: true };
    },
    on(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    emit(type, fields) {
      for (const fn of listeners) fn({ type, day: 1, hour: 7, ...fields });
    },
    touch: (patch) => Object.assign(dirty, patch),
    snapshot: () => ({ world: { seed }, citizens: citizens.map(({ memories, ...c }) => c), time: sim.time }),
    tickState: () => ({ time: sim.time, citizens: [] }),
    drainPatch() {
      const patch = dirty;
      dirty = {};
      return patch;
    },
    serialize: () => ({ seed, time: sim.time, citizens }),
  };
  return sim;
}

function stubModules() {
  return {
    buildRoster: () => ({ citizens: [], godModel: null }),
    createSim: (options) => stubSim(options),
    createMind: () => ({ attach() {}, stop() {}, update() {} }),
    createRivalGod: () => ({
      enabled: true,
      temper: "kind",
      update() {},
      setEnabled(on) {
        this.enabled = on;
      },
      setTemper(temper) {
        this.temper = temper;
      },
      converse: async (text) => ({ reply: `oí: ${text}`, results: [] }),
      snapshot() {
        return { enabled: this.enabled, temper: this.temper };
      },
      serialize: () => ({}),
      hydrate() {},
    }),
  };
}

const villages = [];
after(() => Promise.allSettled(villages.map((running) => running.close())));

async function boot({ store = createMemoryStore(), saved = null, modules = stubModules(), overrides = {} } = {}) {
  const found = createVillageFounder({ config: { language: "es", seed: "abc" }, gateway: null, budget: null, modules, log: quiet });
  const host = createHost({
    found,
    applyPower: (sim, { power, ...params }, { by }) => {
      if (power === "meteor") throw new Error("meteor broke");
      sim.touch({ stock: { wood: 3 } });
      return { ok: true, power, params, by, affected: ["v1"] };
    },
    interpretWill: async (text) => ({ actions: text === "nada" ? [] : [{ power: "weather", weather: "rain" }], note: "llueve", source: "local" }),
    store,
    log: quiet,
    ...overrides,
  });
  await host.open(saved);
  const running = await startServer({ host, port: 0, log: quiet });
  villages.push(running);
  return { host, running, url: running.url.replace("localhost", "127.0.0.1"), store };
}

const post = (url, body, headers = {}) =>
  fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });

function rawRequest(url, { method = "GET", target = "/", headers = {} } = {}) {
  const { hostname, port } = new URL(url);
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname, port, method, path: target, headers }, (res) => {
      let body = "";
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

function connect(url, options) {
  const ws = new WebSocket(url.replace("http", "ws"), options);
  const messages = [];
  ws.on("message", (raw) => messages.push(JSON.parse(raw)));
  const opened = new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
  const until = async (match, ms = 2000) => {
    const limit = Date.now() + ms;
    while (Date.now() < limit) {
      const found = messages.find(match);
      if (found) return found;
      await wait(10);
    }
    throw new Error("timed out waiting for a message");
  };
  return { ws, messages, opened, until };
}

describe("http", () => {
  let village;
  before(async () => {
    village = await boot();
  });
  after(() => village.running.close());

  test("serves the page, shared code and three with a policy", async () => {
    const page = await fetch(village.url);
    assert.equal(page.status, 200);
    const policy = page.headers.get("content-security-policy");
    assert.match(policy, /script-src 'self' 'sha256-[^']+';/);
    assert.match(policy, new RegExp(`connect-src 'self' ws://${new URL(village.url).host} wss://${new URL(village.url).host};`));
    assert.equal((await fetch(`${village.url}/shared/content.js`)).status, 200);
    assert.equal((await fetch(`${village.url}/vendor/three/build/three.module.js`)).status, 200);
    const again = await fetch(`${village.url}/shared/content.js`, { headers: { "if-none-match": (await fetch(`${village.url}/shared/content.js`)).headers.get("etag") } });
    assert.equal(again.status, 304);
  });

  test("never leaves its folders", async () => {
    for (const target of [
      "/../package.json", "/%2e%2e/package.json", "/..%2fpackage.json", "/shared/../index.js", "/shared/..%2findex.js",
      "/vendor/three/package.json", "/vendor/three/build/../package.json", "/.env", "/%2eenv", "/js", "/%00", "/%E0%A4%A", "/..%5cpackage.json",
    ]) {
      const { status } = await rawRequest(village.url, { target });
      assert.equal(status, 404, target);
    }
  });

  test("a full snapshot, a citizen with memories and useful errors", async () => {
    const state = await (await fetch(`${village.url}/api/state`)).json();
    assert.equal(state.citizens.length, 2);
    assert.equal(state.rival.temper, "kind");
    assert.equal(state.speed, 1);
    const mara = await (await fetch(`${village.url}/api/citizen/v1`)).json();
    assert.equal(mara.memories[0].text, "llegué");
    assert.equal((await fetch(`${village.url}/api/citizen/nobody`)).status, 404);
    assert.equal((await fetch(`${village.url}/api/nope`)).status, 404);
    assert.equal((await fetch(`${village.url}/api/power`)).status, 405);
  });

  test("rejects bad bodies without falling over", async () => {
    assert.equal((await post(`${village.url}/api/power`, "{nope")).status, 400);
    assert.equal((await post(`${village.url}/api/power`, "[1]")).status, 400);
    assert.equal((await post(`${village.url}/api/power`, { power: "constructor" })).status, 400);
    assert.equal((await post(`${village.url}/api/will`, { text: "x".repeat(20000) })).status, 413);
    assert.equal((await post(`${village.url}/api/will`, { text: "   " })).status, 400);
    assert.equal((await post(`${village.url}/api/power`, {}, { "content-type": "text/plain" })).status, 415);
    assert.equal((await fetch(`${village.url}/api/health`)).status, 200);
  });

  test("a power that throws is a 500, and the village goes on", async () => {
    assert.equal((await post(`${village.url}/api/power`, { power: "meteor", x: 1, y: 1 })).status, 500);
    assert.equal((await post(`${village.url}/api/power`, { power: "weather", weather: "rain" })).status, 200);
  });

  test("the caller cannot pretend to be the rival", async () => {
    const result = await (await post(`${village.url}/api/power`, { power: "heal", citizen: "v1", by: "rival" })).json();
    assert.equal(result.by, "player");
    assert.equal(result.ok, true);
  });

  test("blocks foreign origins and rebound hosts", async () => {
    const good = new URL(village.url).host;
    assert.equal((await post(`${village.url}/api/sim`, { paused: false }, { origin: "http://evil.example" })).status, 403);
    assert.equal((await post(`${village.url}/api/sim`, { paused: false }, { origin: "null" })).status, 403);
    assert.equal((await post(`${village.url}/api/sim`, { paused: false }, { origin: `http://${good}` })).status, 200);
    assert.equal((await rawRequest(village.url, { target: "/api/state", headers: { host: "evil.example" } })).status, 403);
    assert.equal((await rawRequest(village.url, { method: "POST", target: "/api/sim", headers: { "sec-fetch-site": "cross-site" } })).status, 403);
  });

  test("the spending cap changes at once, is checked, and only from this page", async () => {
    const budget = createBudget({ usdPerHour: 0.6 });
    const saves = [];
    const { url } = await boot({ store: { ...createMemoryStore(), persistent: true, save: (id, day, data) => saves.push(data.budget) }, overrides: { budget, gateway: { status: () => ({ mode: "live", budget: budget.status() }) } } });
    const set = async (cap) => (await post(`${url}/api/budget`, { cap })).json();
    const page = connect(url);
    await page.opened;
    const off = await set("off");
    assert.deepEqual([off.ok, off.saved, off.budget.unlimited, off.budget.capUsdPerHour, off.budget.source], [true, true, true, null, "game"]);
    assert.equal(saves.at(-1).chosen, "off");
    await page.until((m) => m.type === "patch" && m.data.minds?.budget?.unlimited);
    assert.equal((await set(2)).budget.capUsdPerHour, 2);
    assert.equal((await set(0)).budget.capUsdPerHour, 0);
    assert.deepEqual([(await set("env")).budget.capUsdPerHour, budget.status().source], [0.6, "env"]);
    for (const cap of [-1, 1001, "2", null, [], {}, true, "infinity"]) assert.equal((await post(`${url}/api/budget`, { cap })).status, 400, JSON.stringify(cap));
    assert.equal((await post(`${url}/api/budget`, '{"cap":1e999}')).status, 400);
    assert.equal((await post(`${url}/api/budget`, {})).status, 400);
    assert.equal((await fetch(`${url}/api/budget`)).status, 405);
    assert.equal((await post(`${url}/api/budget`, { cap: "off" }, { origin: "http://evil.example" })).status, 403);
    assert.equal((await rawRequest(url, { method: "POST", target: "/api/budget", headers: { host: "evil.example" } })).status, 403);
    assert.equal(budget.status().capUsdPerHour, 0.6);
    assert.equal((await post(`${village.url}/api/budget`, { cap: 1 })).status, 503);
    page.ws.close();
  });

  test("a will reports what was really done", async () => {
    const done = await (await post(`${village.url}/api/will`, { text: "que llueva" })).json();
    assert.equal(done.ok, true);
    assert.equal(done.results[0].power, "weather");
    const nothing = await (await post(`${village.url}/api/will`, { text: "nada" })).json();
    assert.equal(nothing.ok, false);
    assert.deepEqual(nothing.results, []);
  });

  test("a harmful wish read without a model waits for a yes, by button or in words", async () => {
    const real = createSim({ seed: "duda", language: "es" });
    const done = [];
    const readings = {
      "matá a todos": { actions: [{ power: "kill", citizen: "all" }] },
      "que nieve": { actions: [{ power: "weather", weather: "snow" }] },
      "de noche matá a uno": { actions: [], later: [{ when: { kind: "night" }, every: false, order: "matá a uno", condition: "de noche", foreseen: [{ power: "kill", citizen: "v1" }] }] },
      "el model manda": { source: "model", kind: "order", actions: [{ power: "kill", citizen: "v1" }] },
      "el model duda": { source: "model", kind: "order", ask: "¿La mato?", actions: [{ power: "kill", citizen: "v1" }] },
      "no lo mates": { source: "model", kind: "order", doubt: true, capped: false, actions: [{ power: "kill", citizen: "v1" }] },
      "el model pregunta": { source: "model", kind: "order", ask: "¿Que llueva?", actions: [{ power: "weather", weather: "rain" }] },
      "sin plata": { capped: true, actions: [{ power: "kill", citizen: "v1" }] },
      "ponele que sí": { source: "model", kind: "confirm", actions: [] },
    };
    const doom = await boot({
      modules: { ...stubModules(), createSim: () => real },
      overrides: {
        applyPower: (sim, action) => (done.push(action.power), { ok: true, power: action.power, params: {} }),
        interpretWill: async (text) => ({ later: [], note: "hecho", source: "local", ...(readings[text] ?? { actions: [] }) }),
      },
    });
    const send = async (body) => (await post(`${doom.url}/api/will`, body)).json();
    const will = (text) => send({ text });

    const first = await will("matá a todos");
    assert.deepEqual([first.ok, first.source, first.results], [false, "local", []]);
    assert.match(first.ask.text, /mataría a todos \(\d+ personas\).*¿Lo hago\?/);
    assert.deepEqual(done, []);
    assert.equal((await send({ confirm: true, id: "otra" })).ok, false);
    const sworn = await send({ confirm: true, id: first.ask.id });
    assert.deepEqual([sworn.ok, sworn.results.length, done], [true, 1, ["kill"]]);
    assert.equal((await send({ confirm: true, id: first.ask.id })).ok, false);

    const second = await will("matá a todos");
    assert.equal((await send({ confirm: false, id: second.ask.id })).ask, undefined);
    assert.equal((await will("sí")).ok, false);
    await will("matá a todos");
    assert.equal((await will("dale")).ok, true);
    await will("matá a todos");
    assert.match((await will("no")).note, /no hago nada/);
    await will("matá a todos");
    assert.equal((await will("que nieve")).ok, true);
    assert.equal((await will("sí")).ok, false);
    assert.deepEqual(done, ["kill", "kill", "weather"]);

    assert.match((await will("de noche matá a uno")).ask.text, /pendiente: de noche, mataría a/);
    const clear = await will("el model manda");
    assert.deepEqual([clear.ok, clear.source, clear.ask], [true, "model", undefined]);
    assert.match((await will("el model duda")).ask.text, /mataría a .*¿La mato\?$/);
    assert.equal((await will("ponele que sí")).ok, true);
    assert.deepEqual(done, ["kill", "kill", "weather", "kill", "kill"]);

    assert.match((await will("no lo mates")).ask.text, /mataría a/);
    assert.equal((await will("el model pregunta")).ask.text, "¿Que llueva?");
    const broke = await will("sin plata");
    assert.deepEqual([broke.capped, broke.source], [true, "local"]);
    const again = await will("mmm");
    assert.equal(again.ask.text, broke.ask.text);
    doom.host.village.held.at -= 200_000;
    assert.equal((await send({ confirm: true, id: again.ask.id })).ok, false);
    assert.equal(done.length, 5);
  });

  test("a law written with the tool is read too, and says what came of it", async () => {
    const read = [];
    const court = await boot({
      modules: { ...stubModules(), createSim: () => createSim({ seed: "ley", language: "es" }) },
      overrides: {
        interpretWill: async (text, { decree }) => (read.push([text, decree]), { source: "model", kind: "law", later: [], note: "Es ley.", actions: [{ power: "law", text, effect: "ban_hunting" }] }),
      },
    });
    const law = async (body) => (await post(`${court.url}/api/power`, { power: "law", ...body })).json();
    const done = await law({ text: "Los bichos no se tocan" });
    assert.deepEqual([done.ok, done.params.effect, done.source, done.note], [true, "ban_hunting", "model", "Es ley."]);
    assert.deepEqual([(await law({ text: "Vivan bien", effect: "none" })).params.effect, (await law({ text: "Todos adentro", effect: "curfew" })).params.effect], ["none", "curfew"]);
    assert.deepEqual(read, [["Los bichos no se tocan", true]]);
  });

  test("talk, rival, speed and avatar", async () => {
    assert.equal((await post(`${village.url}/api/say`, { to: "v1", text: "hola" })).status, 200);
    assert.equal((await post(`${village.url}/api/attend`, { to: "v1" })).status, 200);
    assert.equal((await post(`${village.url}/api/attend`, { to: "nobody" })).status, 404);
    assert.deepEqual(village.host.village.sim.said, [["v1", "hola"]]);
    assert.equal((await post(`${village.url}/api/say`, { to: "v2", text: "hola" })).status, 409);
    assert.equal((await (await post(`${village.url}/api/god/chat`, { text: "¿quién sos?" })).json()).reply, "oí: ¿quién sos?");
    assert.equal((await (await post(`${village.url}/api/god/settings`, { temper: "cruel", enabled: false })).json()).rival.temper, "cruel");
    assert.equal((await post(`${village.url}/api/god/settings`, { temper: "sweet" })).status, 400);
    assert.equal((await (await post(`${village.url}/api/sim`, { speed: 999 })).json()).speed, 8);
    assert.equal((await (await post(`${village.url}/api/sim`, { speed: 0 })).json()).speed, 0.25);
    assert.equal((await post(`${village.url}/api/sim`, { speed: "fast" })).status, 400);
    assert.equal((await post(`${village.url}/api/avatar`, { act: { kind: "dance" } })).status, 409);
    assert.equal((await (await post(`${village.url}/api/avatar`, { enter: { form: "giant", x: 3, y: 3 } })).json()).avatar.form, "giant");
    assert.equal((await (await post(`${village.url}/api/avatar`, { act: { kind: "gather", target: "n1" } })).json()).reason, "nada cerca");
    assert.equal((await (await post(`${village.url}/api/avatar`, { leave: true })).json()).avatar.active, false);
  });
});

describe("live", () => {
  test("init, ticks, patches and events arrive", async () => {
    const { host, running, url } = await boot();
    const client = connect(url);
    await client.opened;
    const init = await client.until((m) => m.type === "init");
    assert.equal(init.data.citizens.length, 2);
    await client.until((m) => m.type === "tick");
    host.village.sim.emit("say", { from: "v1", text: "hola" });
    assert.equal((await client.until((m) => m.type === "event")).data.text, "hola");
    host.village.sim.touch({ fish: 7 });
    assert.equal((await client.until((m) => m.type === "patch" && m.data.fish)).data.fish, 7);
    client.ws.close();
    await running.close();
  });

  test("time follows the clock, the speed and the pause", async () => {
    const { host, running } = await boot();
    const { sim } = host.village;
    sim.speed = 4;
    const start = sim.stepped;
    await wait(500);
    const fast = sim.stepped - start;
    assert.ok(fast > 1.4 && fast < 2.8, `advanced ${fast}`);
    sim.paused = true;
    const frozen = sim.stepped;
    await wait(150);
    assert.equal(sim.stepped, frozen);
    await running.close();
  });

  test("an order still being read when the village changes is not carried out in the new one", async () => {
    let answer;
    const { host, running, url } = await boot({ overrides: { interpretWill: () => new Promise((resolve) => (answer = resolve)) } });
    const order = post(`${url}/api/will`, { text: "matá a todos" });
    while (!answer) await wait(5);
    await post(`${url}/api/reset`, { seed: "otra" });
    answer({ actions: [{ power: "kill", citizen: "all" }], note: "", source: "model" });
    assert.equal((await order).status, 409);
    assert.deepEqual(host.village.sim.drainPatch(), {});
    await running.close();
  });

  test("with nobody watching the village goes on without its models, and they return with the player", async () => {
    const calls = { full: 0, paused: 0, alone: [] };
    const modules = stubModules();
    const rival = modules.createRivalGod();
    modules.createMind = () => ({ attach() {}, stop() {}, update: () => calls.full++, updatePaused: () => calls.paused++ });
    modules.createRivalGod = () => ({ ...rival, update: (_, { alone }) => calls.alone.push(alone) });
    const { host, running, url } = await boot({ modules, overrides: { restAfter: 60 } });
    await wait(250);
    assert.ok(calls.paused > 0);
    assert.equal(calls.alone.at(-1), true);
    assert.ok(host.village.sim.stepped > 0);
    assert.equal(host.village.sim.mind, null);
    const client = connect(url);
    await client.opened;
    await wait(120);
    const before = calls.full;
    await wait(120);
    assert.ok(calls.full > before);
    assert.equal(host.village.sim.mind, host.village.mind);
    client.ws.close();
    await running.close();
  });

  test("a village that cannot step goes back to its last good save, and is paused if that fails too", async () => {
    const modules = stubModules();
    let hopeless = false;
    modules.createSim = (options) => Object.assign(stubSim(options), { explode: hopeless });
    const { host, running, url } = await boot({ modules });
    host.village.sim.time = 42;
    assert.equal(host.saveNow(), true);
    const client = connect(url);
    await client.opened;
    host.village.sim.explode = true;
    for (let n = 0; n < 80; n++) host.step();
    await client.until((m) => m.type === "init" && m.data.time >= 42 && client.messages.indexOf(m) > 0);
    assert.equal(host.village.restored, true);
    hopeless = true;
    host.village.sim.explode = true;
    for (let round = 0; round < 6 && !host.village.sim.paused; round++) {
      for (let n = 0; n < 70; n++) host.step();
      await wait(20);
    }
    assert.equal(host.village.sim.paused, true);
    assert.equal((await fetch(`${url}/api/health`)).status, 200);
    client.ws.close();
    await running.close();
  });

  test("the clock of a machine that slept does not make the village race", async () => {
    const { host, running } = await boot();
    const before = host.village.sim.stepped;
    const { now } = performance;
    performance.now = () => now.call(performance) + 8 * 3600_000;
    try {
      host.step();
    } finally {
      performance.now = now;
    }
    assert.ok(host.village.sim.stepped - before <= 0.3);
    await running.close();
  });

  test("too many windows are turned away, and the rest keep going", async () => {
    const { running, url } = await boot();
    const crowd = Array.from({ length: WS_CLIENTS }, () => connect(url));
    await Promise.all(crowd.map((c) => c.opened));
    await assert.rejects(connect(url).opened, /503/);
    await Promise.all(crowd.map((c) => c.until((m) => m.type === "tick")));
    crowd.forEach((c) => c.ws.close());
    await running.close();
  });

  test("a sim that throws does not take the server down", async () => {
    const { host, running, url } = await boot();
    host.village.sim.explode = true;
    await wait(120);
    assert.equal((await fetch(`${url}/api/health`)).status, 200);
    await running.close();
  });

  test("the avatar stops when its socket goes away, and garbage is ignored", async () => {
    const { host, running, url } = await boot();
    const { sim } = host.village;
    sim.avatar.active = true;
    const client = connect(url);
    await client.opened;
    client.ws.send("not json");
    client.ws.send(JSON.stringify({ type: "avatar", data: { dx: "NaN", dy: 1 } }));
    client.ws.send(JSON.stringify({ type: "avatar", data: { dx: 3, dy: 4, run: true } }));
    await wait(80);
    assert.deepEqual(sim.inputs.at(-1), { dx: 0.6000000000000001, dy: 0.8, run: true });
    client.ws.terminate();
    await wait(80);
    assert.deepEqual(sim.inputs.at(-1), { dx: 0, dy: 0, run: false });
    await running.close();
  });

  test("a body nobody holds leaves the village, and one that is held stays", async () => {
    const { host, running, url } = await boot({ overrides: { leaveAfter: 250 } });
    const { avatar } = host.village.sim;
    const watcher = connect(url);
    await watcher.opened;
    await post(`${url}/api/avatar`, { enter: { form: "giant" } });
    await wait(600);
    assert.equal(avatar.active, false);

    const player = connect(url);
    await player.opened;
    await post(`${url}/api/avatar`, { enter: { form: "human" } });
    player.ws.send(JSON.stringify({ type: "avatar", data: { dx: 0, dy: 0 } }));
    await wait(600);
    assert.equal(avatar.active, true);
    player.ws.terminate();
    await wait(600);
    assert.equal(avatar.active, false);
    watcher.ws.close();
    await running.close();
  });

  test("foreign pages cannot open the socket", async () => {
    const { running, url } = await boot();
    await assert.rejects(connect(url, { origin: "http://evil.example" }).opened, /403/);
    await running.close();
  });

  test("reset founds another village and tells everyone", async () => {
    const { host, running, url } = await boot();
    const before = host.village.id;
    const client = connect(url);
    await client.until((m) => m.type === "init");
    const answer = await (await post(`${url}/api/reset`, { seed: "otra" })).json();
    assert.equal(answer.seed, "otra");
    assert.notEqual(answer.village, before);
    await client.until((m) => m.type === "init" && m.data.world.seed === "otra");
    client.ws.close();
    await running.close();
  });

  test("a busy port is explained", async () => {
    const { running } = await boot();
    const second = await boot().then((v) => v);
    await assert.rejects(startServer({ host: second.host, port: running.port, log: quiet }), (error) => {
      assert.match(explainStartError(error, { port: running.port, language: "en" }), /already in use.*PORT=\d+ in \.env/);
      assert.match(explainStartError(error, { port: running.port, language: "es" }), /ya está ocupado.*PORT=\d+ en \.env/);
      return true;
    });
    await second.running.close();
    await running.close();
  });
});

describe("store", () => {
  const folder = mkdtempSync(path.join(os.tmpdir(), "village-"));
  after(() => rmSync(folder, { recursive: true, force: true }));

  test("saves on exit, restores, and keeps the history", async () => {
    const file = path.join(folder, "a.db");
    const store = await openStore(file, { log: quiet });
    const first = await boot({ store });
    first.host.village.sim.time = 777;
    first.host.village.sim.emit("law", { text: "nadie pasa hambre" });
    const { id } = first.host.village;
    await first.running.close();
    store.close();

    const reopened = await openStore(file, { log: quiet });
    const saved = reopened.load();
    assert.equal(saved.village, id);
    const second = await boot({ store: reopened, saved });
    assert.equal(second.host.village.restored, true);
    assert.ok(second.host.village.sim.time >= 777);
    const history = await (await fetch(`${second.url}/api/history?types=law`)).json();
    assert.equal(history.events[0].data.text, "nadie pasa hambre");
    await second.running.close();
    reopened.close();
  });

  test("the cap chosen in the game is there after a restart, also in a new village", async () => {
    const file = path.join(folder, "cap.db");
    const live = async (usdPerHour) => {
      const store = await openStore(file, { log: quiet });
      const budget = createBudget({ usdPerHour });
      const saved = store.load();
      budget.hydrate(saved?.data.budget);
      const { running, url } = await boot({ store, saved, overrides: { budget } });
      return { budget, url, close: async () => (await running.close(), store.close()) };
    };
    const first = await live(0.6);
    assert.equal((await (await post(`${first.url}/api/budget`, { cap: "off" })).json()).saved, true);
    await post(`${first.url}/api/reset`, { seed: "otro" });
    await first.close();
    const second = await live(0.6);
    assert.deepEqual([second.budget.status().unlimited, second.budget.status().source], [true, "game"]);
    await post(`${second.url}/api/budget`, { cap: "env" });
    await second.close();
    const third = await live(3);
    assert.deepEqual([third.budget.status().capUsdPerHour, third.budget.status().source], [3, "env"]);
    await third.close();
  });

  test("ignores saves from another version and never deletes them", async () => {
    const file = path.join(folder, "old.db");
    const { DatabaseSync } = await openSqlite();
    const old = new DatabaseSync(file);
    old.exec("CREATE TABLE citizens (id TEXT, data TEXT); INSERT INTO citizens VALUES ('x', '{}'); CREATE TABLE events (id INTEGER, type TEXT, data TEXT, ts INTEGER)");
    old.close();
    const store = await openStore(file, { log: quiet });
    assert.equal(store.load(), null);
    for (let i = 0; i < 6; i++) store.save("mine", i, { i });
    store.logEvent("mine", { type: "law", day: 1, text: "x" });
    store.close();
    const check = new DatabaseSync(file);
    assert.equal(check.prepare("SELECT COUNT(*) AS n FROM citizens").get().n, 1);
    assert.equal(check.prepare("SELECT COUNT(*) AS n FROM saves").get().n, 3);
    check.prepare("UPDATE saves SET version = ?").run(SAVE_VERSION + 1);
    check.close();
    const later = await openStore(file, { log: quiet });
    assert.equal(later.load(), null);
    later.save("other", 1, {});
    later.close();
    const final = new DatabaseSync(file);
    assert.equal(final.prepare("SELECT COUNT(*) AS n FROM saves WHERE version = ?").get(SAVE_VERSION + 1).n, 3);
    final.close();
  });

  test("falls back to an older save when the newest is corrupt", async () => {
    const file = path.join(folder, "torn.db");
    const store = await openStore(file, { log: quiet });
    store.save("v", 1, { good: true });
    store.save("v", 2, { good: false });
    store.close();
    const { DatabaseSync } = await openSqlite();
    const db = new DatabaseSync(file);
    db.exec("UPDATE saves SET data = '{\"torn' WHERE day = 2");
    db.close();
    const again = await openStore(file, { log: quiet });
    assert.deepEqual(again.load().data, { good: true });
    again.close();
  });

  test("an older save is woken when the newest one is unusable", async () => {
    const store = await openStore(path.join(folder, "older.db"), { log: quiet });
    store.save("v", 1, { sim: { time: 5 } });
    store.save("v", 2, { sim: { time: 9, bad: true } });
    const modules = stubModules();
    modules.createSim = (options) => {
      if (options.saved?.bad) throw new Error("incompatible");
      return stubSim(options);
    };
    const village = await boot({ modules, store, saved: store.load() });
    assert.equal(village.host.village.restored, true);
    assert.equal(village.host.village.id, "v");
    await village.running.close();
    store.close();
  });

  test("one day of each of the last five is kept apart", async () => {
    const file = path.join(folder, "days.db");
    const store = await openStore(file, { log: quiet });
    for (let day = 1; day <= 9; day++) for (let n = 0; n < 4; n++) store.save("v", day, { day, n });
    store.close();
    const { DatabaseSync } = await openSqlite();
    const db = new DatabaseSync(file);
    assert.deepEqual(db.prepare("SELECT day FROM keepsakes ORDER BY day").all().map((row) => row.day), [5, 6, 7, 8, 9]);
    db.exec("UPDATE saves SET data = '{'");
    db.close();
    const again = await openStore(file, { log: quiet });
    assert.equal(again.load().data.day, 9);
    again.close();
  });

  test("pages damaged in the middle do not stop the start or the next save", async () => {
    for (const [at, size] of [[4096, 4096], [60000, 300000]]) {
      const file = path.join(folder, `torn-${at}.db`);
      const store = await openStore(file, { log: quiet });
      for (let day = 1; day < 8; day++) store.save("v", day, { day, pad: "y".repeat(150000) });
      store.close();
      const handle = openSync(file, "r+");
      writeSync(handle, Buffer.alloc(size, 0xab), 0, size, at);
      closeSync(handle);
      const again = await openStore(file, { log: quiet });
      again.load();
      assert.equal(again.save("v", 9, { day: 9 }), true);
      assert.equal(again.load().data.day, 9);
      again.close();
    }
  });

  test("a second server is turned away, and a killed one leaves its village whole", async () => {
    const file = path.join(folder, "shared.db");
    const script = `import { openStore } from ${JSON.stringify(new URL("../src/store/Store.js", import.meta.url).href)};
      const store = await openStore(${JSON.stringify(file)});
      const pad = "x".repeat(400000);
      store.save("v", 1, { n: 0, pad });
      console.log("ready");
      for (let n = 1; ; n++) store.save("v", 1, { n, pad });`;
    const child = spawn(process.execPath, ["--input-type=module", "-e", script], { stdio: ["ignore", "pipe", "ignore"] });
    await new Promise((resolve) => child.stdout.once("data", resolve));
    await assert.rejects(openStore(file, { log: quiet }), { code: "VILLAGE_IN_USE" });
    await wait(150);
    const gone = new Promise((resolve) => child.once("exit", resolve));
    child.kill("SIGKILL");
    await gone;
    const store = await openStore(file, { log: quiet });
    assert.equal(store.load().data.pad.length, 400000);
    store.close();
  });

  test("an unusable save founds a new village instead of failing", async () => {
    const modules = stubModules();
    modules.createSim = (options) => {
      if (options.saved) throw new Error("incompatible");
      return stubSim(options);
    };
    const village = await boot({ modules, saved: { village: "old", data: { sim: {} } } });
    assert.equal(village.host.village.restored, false);
    await village.running.close();
  });

  test("a damaged file is set aside", async () => {
    const { writeFileSync, readdirSync } = await import("node:fs");
    const file = path.join(folder, "junk.db");
    writeFileSync(file, "this is not a database, it is a poem about one".repeat(40));
    const store = await openStore(file, { log: quiet });
    assert.equal(store.save("v", 1, {}), true);
    store.close();
    assert.ok(readdirSync(folder).some((name) => name.startsWith("junk.db.damaged-")));
  });
});

describe("a real village", () => {
  const modules = { buildRoster: () => ({ citizens: [], godModel: null }), createSim, createMind: () => ({ attach() {}, stop() {}, update() {}, canThink: () => false }), createRivalGod };

  test("broken numbers are mended and never reach the save", async () => {
    const sim = createSim({ seed: 3 });
    sim.step(20);
    const [one, two] = sim.citizens;
    one.x = NaN;
    two.needs.food = NaN;
    two.mood = Infinity;
    sim.wildlife.animals[0].x = NaN;
    const herd = sim.wildlife.animals.length;
    const { time } = sim;
    sim.time = NaN;
    assert.equal(mend(sim, time), 5);
    assert.equal(sim.time, time);
    assert.equal(sim.wildlife.animals.length, herd - 1);
    sim.step(30);
    assert.ok(sim.citizens.every((c) => Number.isFinite(c.x) && Number.isFinite(c.mood) && Object.values(c.needs).every(Number.isFinite)));
    assert.equal(mend(sim, time), 0);
  });

  test("an order that waits is kept in the save and carried out when its moment comes", async () => {
    const place = mkdtempSync(path.join(os.tmpdir(), "village-"));
    const store = await openStore(path.join(place, "village.db"), { log: quiet });
    const waiting = { ...modules, createVigil: (options) => createVigil({ ...options, read: interpretLocally }) };
    const village = await boot({ store, modules: waiting, overrides: { applyPower, interpretWill } });
    const reply = await (await post(`${village.url}/api/will`, { text: "cuando sea de noche, que nieve" })).json();
    assert.equal(reply.ok, true);
    assert.deepEqual(reply.results, []);
    assert.match(reply.note, /Anotado/);
    assert.equal(reply.pending.length, 1);
    assert.equal(village.host.saveNow(), true);
    await village.running.close();

    const later = await boot({ store, saved: store.load(), modules: waiting, overrides: { applyPower, interpretWill } });
    const { sim } = later.host.village;
    const told = [];
    sim.on((event) => event.type === "vigil" && told.push(event.text));
    assert.equal(later.host.village.vigil.list().length, 1);
    applyPower(sim, { power: "time", hour: 22 });
    for (let n = 0; n < 200 && !told.length; n++) await wait(50);
    assert.equal(sim.climate.weather, "snow");
    assert.match(told[0], /cuando sea de noche/);
    assert.equal(later.host.village.vigil.list().length, 0);
    await later.running.close();
    store.close();
    rmSync(place, { recursive: true, force: true });
  });

  test("a mind that throws leaves the villagers living by instinct", async () => {
    const throwing = () => {
      throw new Error("no head");
    };
    const village = await boot({ modules: { ...modules, createMind: () => ({ attach() {}, stop: throwing, update: throwing, status: throwing, serialize: throwing, canThink: () => false }) }, overrides: { applyPower } });
    const { time } = village.host.village.sim;
    await wait(300);
    assert.ok(village.host.village.sim.time > time);
    assert.equal((await fetch(`${village.url}/api/status`)).status, 200);
    await village.running.close();
  });

  test("hostile text in every field stays text", async () => {
    const village = await boot({ modules, overrides: { applyPower } });
    const nasty = `<img src=x onerror=alert(1)>'); DROP TABLE saves;--\u0000$(id)`;
    for (const body of [
      { power: "spawn_villager", name: nasty, trait: nasty, __proto__x: 1 },
      { power: "law", text: nasty }, { power: "omen", text: nasty }, { power: "whisper", citizen: "v1", text: nasty },
      { power: "build", kind: "house", name: nasty }, { power: "build", kind: "constructor" }, { power: "need", citizen: "v1", need: "__proto__", amount: 1 },
      { power: "stock", item: "__proto__", amount: 5 }, { power: "give", citizen: "v1", item: "constructor", amount: 5 }, { power: "persona", citizen: "v1", name: nasty, trait: nasty },
      { power: "destroy", target: "../../etc/passwd" }, { power: "command", citizen: "v1", action: { action: "__proto__", place: "constructor" } }, { power: "terraform", mode: "toString", x: 1e308, y: -1e308, radius: 1e308 },
    ]) assert.ok((await post(`${village.url}/api/power`, body)).status < 500, JSON.stringify(body));
    const raw = '{"power":"weather","weather":"rain","__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}}';
    assert.equal((await post(`${village.url}/api/power`, raw)).status, 200);
    assert.equal({}.polluted, undefined);
    const { sim } = village.host.village;
    assert.ok(sim.citizens.every((c) => !/[<>]/.test(c.name + c.trait)));
    assert.ok(![...sim.world.buildings.values()].some((b) => /[<>]/.test(b.name ?? "")));
    assert.ok(Number.isFinite(sim.stock.get("wood")));
    assert.equal(mend(sim, sim.time), 0);
    await village.running.close();
  });
});

describe("the interface", () => {
  const SHARED = `export async function resolve(specifier, context, next) {
    return next(specifier.startsWith("/shared/") ? new URL("../src" + specifier, ${JSON.stringify(import.meta.url)}).href : specifier, context);
  }`;
  register(`data:text/javascript,${encodeURIComponent(SHARED)}`);

  test("every power has a place on the bar, a tool and words in both languages", async () => {
    const { CATEGORIES, TOOLS } = await import("../public/js/ui/powers.js");
    const { DICTIONARIES } = await import("../public/js/i18n.js");
    const shelved = CATEGORIES.flatMap((category) => category.powers);
    assert.deepEqual([...shelved].sort(), Object.keys(POWERS).sort());
    for (const power of shelved) {
      assert.ok(TOOLS[power], `${power} has no tool`);
      for (const words of Object.values(DICTIONARIES)) assert.ok(words[`power.${power}`] && words[`power.${power}.hint`], `${power} has no words`);
    }
  });

  test("Spanish and English carry the same keys and placeholders", async () => {
    const { DICTIONARIES } = await import("../public/js/i18n.js");
    const holes = (text) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort().join();
    assert.deepEqual(Object.keys(DICTIONARIES.es).sort(), Object.keys(DICTIONARIES.en).sort());
    for (const key of Object.keys(DICTIONARIES.es)) assert.equal(holes(DICTIONARIES.es[key]), holes(DICTIONARIES.en[key]), key);
  });
});
