// index.js: entry point. Loads config, wires Gateway -> City -> HTTP/WS servers,
// orchestrates persona self-invention on first run, and persists state.

import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { MODELS, modelById } from "./llm/models.js";
import { Gateway } from "./llm/Gateway.js";
import { MockGateway } from "./llm/MockGateway.js";
import { City } from "./city/City.js";
import { God } from "./city/God.js";
import { createHttpServer } from "./server/http.js";
import { createWs } from "./server/ws.js";
import { Store } from "./store/state.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT, "public");

// ---- tiny .env loader (no dotenv dependency) ----
async function loadEnv() {
  try {
    const raw = await fs.readFile(path.join(ROOT, ".env"), "utf8");
    for (const line of raw.split("\n")) {
      const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      const val = m[2].replace(/^["']|["']$/g, "");
      if (process.env[m[1]] === undefined) process.env[m[1]] = val;
    }
  } catch (e) {
    if (e.code !== "ENOENT") console.warn("env load:", e.message);
  }
}

async function main() {
  await loadEnv();

  // DEMO=1 -> run the whole sim on a mock gateway (no API key, no spend).
  // `npm run demo` sets this. Great for previewing UI changes locally.
  const DEMO = process.env.DEMO === "1";

  const apiKey = process.env.OPENCODE_GO_API_KEY;
  if (!DEMO && !apiKey) {
    console.error("\n  Missing OPENCODE_GO_API_KEY.");
    console.error("  Copy .env.example to .env and paste your Go API key from https://opencode.ai/auth");
    console.error("  — or run `npm run demo` to preview the UI with mocked personas (no API key needed).\n");
    process.exit(1);
  }
  const port = Number(process.env.PORT) || 3000;
  const simSpeed = Math.max(0.1, Math.min(4, Number(process.env.SIM_SPEED) || 1));

  // Split: GLM-5.2 is the God, the rest are citizens.
  const GOD_ID = "glm-5.2";
  const godModel = modelById(GOD_ID);
  const citizenModels = MODELS.filter((m) => m.id !== GOD_ID);
  const max = Number(process.env.MAX_CITIZENS) || citizenModels.length;
  const models = citizenModels.slice(0, Math.min(max, citizenModels.length));

  const gateway = DEMO ? new MockGateway() : new Gateway(apiKey);

  const store = new Store();
  // In demo mode we skip the database entirely: state lives in memory and
  // starts fresh each run. emit() still broadcasts to WebSocket clients, so the
  // live feed/UI works; only on-disk persistence is dropped.
  if (!DEMO) store.open();
  const saved = DEMO ? null : store.load();

  // emit bus: broadcasts to WebSocket clients AND logs events to SQLite.
  let _broadcast = () => {};
  const emit = (type, payload) => {
    _broadcast(type, payload);
    store.logEvent(type, payload);
  };

  // ---- God first (so City can reference it) ----
  const god = new God({ model: godModel, gateway, emit, city: null, store });
  god.hydrate(saved?.god);
  if (!god.personaReady) {
    console.log(`\n  Awakening the divine presence (${godModel.name})${DEMO ? " [mocked]" : ""}...`);
    const p = await god.inventPersona();
    console.log(`    God awakened: "${p.name}", ${p.demeanor}`);
    if (!DEMO) store.save({ god: god.serialize() });
  } else {
    console.log(`\n  God present: ${god.name}`);
  }

  const city = new City({ models, gateway, emit, god });
  god.city = city; // back-reference
  city.hydrate(saved);
  city.setSpeed(simSpeed);

  // ---- citizen persona self-invention ----
  // Done in sequence (not parallel) so each citizen knows the names already
  // claimed and can pick something distinctly its own. One-time cost on first
  // run; cached by the store thereafter.
  const need = city.citizens.filter((c) => !c.personaReady);
  if (need.length) {
    console.log(`\n  Inventing personas for ${need.length} citizens (one model call each, in turn so no two share a name)${DEMO ? " [mocked]" : ""}...`);
    // seed the taken list with names already present (hydrated citizens + the god)
    const taken = city.citizens
      .filter((c) => c.personaReady && c.name && c.name !== c.model.name)
      .map((c) => c.name);
    if (god.personaReady && god.name && god.name !== "The Presence") taken.push(god.name);
    for (const c of need) {
      const p = await c.inventPersona(taken);
      if (p && p.name) taken.push(p.name);
      console.log(`    ${c.id} -> "${p.name}", ${p.age}, ${p.personalityTrait}`);
    }
    if (!DEMO) store.save({ ...city.serialize(), god: god.serialize() });
  }

  // ---- servers ----
  const httpServer = createHttpServer({ city, publicDir: PUBLIC_DIR });
  httpServer.listen(port, () => {
    console.log(`\n  Agent Village is running -> http://localhost:${port}${DEMO ? "  (DEMO — mocked personas, no API usage)" : ""}`);
    console.log(`  ${city.citizens.length} citizens + 1 god, speed ${city.sim.speed}x${city.sim.paused ? " (paused)" : ""}\n`);
  });

  const ws = createWs({ server: httpServer, getSnapshot: () => city.snapshot() });
  _broadcast = ws.broadcast;

  // ---- go ----
  city.start();
  god.start();

  // periodic save (includes god state)
  const saveTimer = setInterval(() => store.save({ ...city.serialize(), god: god.serialize() }), 15000);

  // graceful shutdown
  const shutdown = (sig) => {
    console.log(`\n  ${sig} received, shutting down...`);
    clearInterval(saveTimer);
    city.stop();
    god.stop();
    store.save({ ...city.serialize(), god: god.serialize() });
    store.close();
    ws.close();
    httpServer.close();
    process.exit(0);
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
