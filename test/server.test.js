import { register } from "node:module";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import WebSocket from "ws";
import { createHost } from "../src/server/host.js";
import { POWERS } from "../src/shared/content.js";
import { explainListenError, startServer } from "../src/server/start.js";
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
    assert.match(page.headers.get("content-security-policy"), /script-src 'self'/);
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

  test("a will reports what was really done", async () => {
    const done = await (await post(`${village.url}/api/will`, { text: "que llueva" })).json();
    assert.equal(done.ok, true);
    assert.equal(done.results[0].power, "weather");
    const nothing = await (await post(`${village.url}/api/will`, { text: "nada" })).json();
    assert.equal(nothing.ok, false);
    assert.deepEqual(nothing.results, []);
  });

  test("talk, rival, speed and avatar", async () => {
    assert.equal((await post(`${village.url}/api/say`, { to: "v1", text: "hola" })).status, 200);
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
      assert.match(explainListenError(error, running.port, "127.0.0.1"), /already in use/);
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
