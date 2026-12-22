import { mkdirSync, renameSync, existsSync } from "node:fs";
import path from "node:path";

export const SAVE_VERSION = 1;
const KEEP_SAVES = 3;
const KEEP_EVENTS = 60000;
const FLUSH_MS = 1000;
const NOISY_EVENTS = new Set(["task", "taskDone", "avatarAct", "react", "gathered", "ate", "vote"]);

const SCHEMA = `
CREATE TABLE IF NOT EXISTS saves (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  version INTEGER NOT NULL,
  village TEXT NOT NULL,
  day INTEGER NOT NULL,
  saved_at INTEGER NOT NULL,
  data TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS chronicle (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  village TEXT NOT NULL,
  type TEXT NOT NULL,
  day INTEGER NOT NULL,
  data TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS chronicle_by_village ON chronicle(village, id);
CREATE INDEX IF NOT EXISTS chronicle_by_type ON chronicle(village, type, id);
`;

export async function openSqlite() {
  const emitWarning = process.emitWarning;
  process.emitWarning = (warning, ...rest) => {
    if (!String(warning).includes("SQLite is an experimental feature")) emitWarning.call(process, warning, ...rest);
  };
  try {
    return await import("node:sqlite");
  } finally {
    process.emitWarning = emitWarning;
  }
}

function clampLimit(limit) {
  const n = Math.floor(Number(limit));
  return Number.isFinite(n) && n > 0 ? Math.min(n, 500) : 100;
}

function selectEvents(list, { village, types, before, limit }) {
  const size = clampLimit(limit);
  const out = [];
  for (let i = list.length - 1; i >= 0 && out.length < size; i--) {
    const event = list[i];
    if (village && event.village !== village) continue;
    if (types?.length && !types.includes(event.type)) continue;
    if (before && event.id >= before) continue;
    out.push(event);
  }
  return out.reverse();
}

export function createMemoryStore() {
  let nextId = 1;
  const list = [];
  return {
    persistent: false,
    load: () => null,
    save: () => true,
    logEvent(village, event) {
      if (NOISY_EVENTS.has(event.type)) return;
      list.push({ id: nextId++, village, type: event.type, day: event.day ?? 0, at: Date.now(), data: event });
      if (list.length > 5000) list.splice(0, 1000);
    },
    history: (query = {}) => selectEvents(list, query),
    flush() {},
    close() {},
  };
}

export async function openStore(file, { log = console } = {}) {
  const { DatabaseSync } = await openSqlite();
  mkdirSync(path.dirname(file), { recursive: true });

  const connect = () => {
    const db = new DatabaseSync(file);
    try {
      db.exec("PRAGMA busy_timeout = 3000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
      db.exec(SCHEMA);
      return db;
    } catch (error) {
      db.close();
      throw error;
    }
  };

  let db;
  try {
    db = connect();
  } catch (error) {
    if (!/not a database|malformed/i.test(error.message) || !existsSync(file)) throw error;
    const aside = `${file}.damaged-${Date.now()}`;
    renameSync(file, aside);
    log.warn(`[store] ${path.basename(file)} is damaged. Kept it as ${path.basename(aside)} and started a new one.`);
    db = connect();
  }

  const insertSave = db.prepare("INSERT INTO saves (version, village, day, saved_at, data) VALUES (?, ?, ?, ?, ?)");
  const pruneSaves = db.prepare(
    "DELETE FROM saves WHERE version = ? AND village = ? AND id NOT IN (SELECT id FROM saves WHERE version = ? AND village = ? ORDER BY id DESC LIMIT ?)",
  );
  const readSaves = db.prepare("SELECT id, village, data FROM saves WHERE version = ? ORDER BY id DESC LIMIT ?");
  const countForeign = db.prepare("SELECT COUNT(*) AS n FROM saves WHERE version <> ?");
  const insertEvent = db.prepare("INSERT INTO chronicle (village, type, day, data, at) VALUES (?, ?, ?, ?, ?)");
  const pruneEvents = db.prepare("DELETE FROM chronicle WHERE id <= (SELECT MAX(id) FROM chronicle) - ?");

  let pending = [];
  let open = true;

  function transaction(work) {
    db.exec("BEGIN IMMEDIATE");
    try {
      work();
      db.exec("COMMIT");
      return true;
    } catch (error) {
      try {
        db.exec("ROLLBACK");
      } catch {}
      log.warn(`[store] write failed: ${error.message}`);
      return false;
    }
  }

  function flush() {
    if (!open || pending.length === 0) return;
    const batch = pending;
    pending = [];
    try {
      const written = transaction(() => {
        for (const e of batch) insertEvent.run(e.village, e.type, e.day, e.data, e.at);
      });
      if (!written) pending = batch.concat(pending).slice(-2000);
    } catch (error) {
      pending = batch.concat(pending).slice(-2000);
      log.warn(`[store] busy: ${error.message}`);
    }
  }

  const timer = setInterval(flush, FLUSH_MS);
  timer.unref();

  return {
    persistent: true,
    file,
    load() {
      for (const row of readSaves.all(SAVE_VERSION, 20)) {
        try {
          const data = JSON.parse(row.data);
          if (data && typeof data === "object") return { village: row.village, data };
        } catch {
          log.warn(`[store] save #${row.id} is unreadable, trying an older one`);
        }
      }
      const foreign = countForeign.get(SAVE_VERSION).n;
      const legacy = db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN ('citizens', 'kv')").get().n;
      if (foreign || legacy) log.warn("[store] found a village from another version. Leaving it untouched and founding a new one.");
      return null;
    },
    save(village, day, data) {
      if (!open) return false;
      const body = JSON.stringify(data);
      try {
        return transaction(() => {
          insertSave.run(SAVE_VERSION, village, Math.floor(day) || 0, Date.now(), body);
          pruneSaves.run(SAVE_VERSION, village, SAVE_VERSION, village, KEEP_SAVES);
          pruneEvents.run(KEEP_EVENTS);
        });
      } catch (error) {
        log.warn(`[store] save skipped: ${error.message}`);
        return false;
      }
    },
    logEvent(village, event) {
      if (!open || NOISY_EVENTS.has(event.type)) return;
      pending.push({ village, type: event.type, day: Math.floor(event.day) || 0, data: JSON.stringify(event), at: Date.now() });
      if (pending.length > 500) flush();
    },
    history({ village, types = [], before, limit } = {}) {
      flush();
      const where = [];
      const args = [];
      if (village) {
        where.push("village = ?");
        args.push(village);
      }
      if (types.length) {
        where.push(`type IN (${types.map(() => "?").join(",")})`);
        args.push(...types);
      }
      if (before) {
        where.push("id < ?");
        args.push(before);
      }
      const rows = db
        .prepare(`SELECT id, type, day, data, at FROM chronicle ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY id DESC LIMIT ?`)
        .all(...args, clampLimit(limit));
      return rows.reverse().map((row) => ({ ...row, data: JSON.parse(row.data) }));
    },
    flush,
    close() {
      if (!open) return;
      flush();
      open = false;
      clearInterval(timer);
      db.close();
    },
  };
}
