// state.js: SQLite-backed persistence for the entire village.
//
// Uses Node 25's built-in node:sqlite (no npm dependency). Everything is stored
// in data/village.db:
//   - citizens: one row per citizen (full state as JSON)
//   - buildings: dynamic houses citizens built
//   - professions: trades founded by citizens
//   - kv: key-value singletons (resources, god, ledger)
//   - events: append-only log of every event (speech, prayer, miracle, law…)
//
// The event log means the village's full history survives forever and can be
// queried — you never lose a conversation, a prayer, or a miracle.

import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "../../data");
const DB_FILE = path.join(DATA_DIR, "village.db");

const SCHEMA = `
CREATE TABLE IF NOT EXISTS citizens (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS buildings (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS professions (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS kv (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  data TEXT NOT NULL,
  ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_ts ON events(ts);
CREATE INDEX IF NOT EXISTS idx_events_type ON events(type);
`;

export class Store {
  constructor() {
    this._timer = null;
    this._pending = null;
    this._db = null;
  }

  // Open the database and create tables. Call once at startup.
  open() {
    try {
      mkdirSync(DATA_DIR, { recursive: true });
    } catch {}
    this._db = new DatabaseSync(DB_FILE);
    this._db.exec("PRAGMA journal_mode = WAL;");
    this._db.exec("PRAGMA synchronous = NORMAL;");
    this._db.exec(SCHEMA);
    this._stmtSetKV = this._db.prepare("INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)");
    this._stmtGetKV = this._db.prepare("SELECT value FROM kv WHERE key = ?");
    this._stmtUpsertCitizen = this._db.prepare("INSERT OR REPLACE INTO citizens (id, data) VALUES (?, ?)");
    this._stmtAllCitizens = this._db.prepare("SELECT data FROM citizens");
    this._stmtUpsertBuilding = this._db.prepare("INSERT OR REPLACE INTO buildings (id, data) VALUES (?, ?)");
    this._stmtAllBuildings = this._db.prepare("SELECT data FROM buildings");
    this._stmtUpsertProfession = this._db.prepare("INSERT OR REPLACE INTO professions (id, data) VALUES (?, ?)");
    this._stmtAllProfessions = this._db.prepare("SELECT data FROM professions");
    this._stmtInsertEvent = this._db.prepare("INSERT INTO events (type, data, ts) VALUES (?, ?, ?)");
  }

  // Log an event to the append-only event log. Called for every emit.
  logEvent(type, data) {
    if (!this._db) return;
    try {
      this._stmtInsertEvent.run(type, JSON.stringify(data), Date.now());
    } catch (e) {
      // don't let event logging crash the sim
    }
  }

  // Load the full state from the database.
  load() {
    if (!this._db) return null;
    try {
      const citizens = this._stmtAllCitizens.all().map((r) => JSON.parse(r.data));
      const buildings = this._stmtAllBuildings.all().map((r) => JSON.parse(r.data));
      const professions = this._stmtAllProfessions.all().map((r) => JSON.parse(r.data));
      const getKV = (key) => {
        const row = this._stmtGetKV.get(key);
        return row ? JSON.parse(row.value) : null;
      };
      return {
        citizens,
        buildings,
        professions,
        ledger: getKV("ledger"),
        resources: getKV("resources"),
        god: getKV("god"),
        ecosystem: getKV("ecosystem"),
      };
    } catch (e) {
      console.warn("[store] load failed:", e.message);
      return null;
    }
  }

  // Queue a debounced save. The full state is written in one transaction.
  save(data) {
    this._pending = data;
    if (this._timer) return;
    this._timer = setTimeout(() => {
      this._timer = null;
      const snap = this._pending;
      this._pending = null;
      this._write(snap);
    }, 3000);
  }

  // Force an immediate save (used on shutdown).
  flush() {
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
    }
    if (this._pending) {
      this._write(this._pending);
      this._pending = null;
    }
  }

  _write(data) {
    if (!this._db) return;
    try {
      this._db.exec("BEGIN");
      // citizens
      if (data.citizens) {
        for (const c of data.citizens) {
          this._stmtUpsertCitizen.run(c.id, JSON.stringify(c));
        }
      }
      // buildings
      if (data.buildings) {
        for (const b of data.buildings) {
          this._stmtUpsertBuilding.run(b.id, JSON.stringify(b));
        }
      }
      // professions
      if (data.professions) {
        for (const p of data.professions) {
          this._stmtUpsertProfession.run(p.id, JSON.stringify(p));
        }
      }
      // key-value singletons
      if (data.ledger) this._stmtSetKV.run("ledger", JSON.stringify(data.ledger));
      if (data.resources) this._stmtSetKV.run("resources", JSON.stringify(data.resources));
      if (data.god) this._stmtSetKV.run("god", JSON.stringify(data.god));
      if (data.ecosystem) this._stmtSetKV.run("ecosystem", JSON.stringify(data.ecosystem));
      this._db.exec("COMMIT");
    } catch (e) {
      try { this._db.exec("ROLLBACK"); } catch {}
      console.warn("[store] write failed:", e.message);
    }
  }

  // Query recent events (for a potential history view).
  recentEvents(limit = 100, type = null) {
    if (!this._db) return [];
    try {
      if (type) {
        return this._db.prepare("SELECT type, data, ts FROM events WHERE type = ? ORDER BY ts DESC LIMIT ?").all(type, limit).reverse();
      }
      return this._db.prepare("SELECT type, data, ts FROM events ORDER BY ts DESC LIMIT ?").all(limit).reverse();
    } catch {
      return [];
    }
  }

  close() {
    this.flush();
    if (this._db) {
      try { this._db.close(); } catch {}
    }
  }
}
