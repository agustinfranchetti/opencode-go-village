import { randomUUID } from "node:crypto";
import { mkdirSync, renameSync, existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";

export const SAVE_VERSION = 1;
const KEEP_SAVES = 3;
const KEEP_EVENTS = 60000;
const FLUSH_MS = 1000;
const KEEP_DAYS = 5;
const BEAT_MS = 10000;
const LEASE_MS = 45000;
const COMPLAIN_MS = 60000;
const BROKEN = /not a database|malformed|corrupt/i;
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
CREATE TABLE IF NOT EXISTS keepsakes (
  version INTEGER NOT NULL,
  village TEXT NOT NULL,
  day INTEGER NOT NULL,
  saved_at INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (village, version, day)
);
CREATE TABLE IF NOT EXISTS keeper (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  token TEXT NOT NULL,
  pid INTEGER NOT NULL,
  machine TEXT NOT NULL,
  beat INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS chronicle_by_village ON chronicle(village, id);
CREATE INDEX IF NOT EXISTS chronicle_by_type ON chronicle(village, type, id);
`;

export class OldNode extends Error {
  constructor() {
    super(`Node.js 22.5 or newer is needed; this is ${process.versions.node}. Get it from https://nodejs.org`);
    this.code = "OLD_NODE";
  }
}

export async function openSqlite() {
  const emitWarning = process.emitWarning;
  process.emitWarning = (warning, ...rest) => {
    if (!String(warning).includes("SQLite is an experimental feature")) emitWarning.call(process, warning, ...rest);
  };
  try {
    return await import("node:sqlite");
  } catch (error) {
    throw error.code === "ERR_UNKNOWN_BUILTIN_MODULE" ? new OldNode() : error;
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

function processLives(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

export function keeperOf(db) {
  const hasTable = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'keeper'").get();
  const row = hasTable && db.prepare("SELECT token, pid, machine, beat FROM keeper WHERE id = 1").get();
  if (!row || Math.abs(Date.now() - row.beat) > LEASE_MS) return null;
  if (row.machine === os.hostname() && (row.pid === process.pid || !processLives(row.pid))) return null;
  return row;
}

export class VillageInUse extends Error {
  constructor(file, { pid, machine }) {
    super(`${path.basename(file)} is already being lived in by another server (process ${pid} on ${machine}). Close that one first, or set VILLAGE_DB to another file.`);
    Object.assign(this, { code: "VILLAGE_IN_USE", file: path.basename(file), pid, machine });
  }
}

function explainWrite(error) {
  if (/full/i.test(error.message)) return "the disk is full. The village goes on, but nothing new is saved until there is room";
  if (/readonly/i.test(error.message)) return "the database cannot be written. Check its permissions";
  return error.message;
}

export async function openStore(file, { log = console } = {}) {
  const { DatabaseSync } = await openSqlite();
  mkdirSync(path.dirname(file), { recursive: true });
  const token = randomUUID();
  let db;
  let sql;
  let evicted = false;
  let complainedAt = 0;

  function complain(text) {
    if (Date.now() - complainedAt < COMPLAIN_MS) return;
    complainedAt = Date.now();
    log.warn(`[store] ${text}`);
  }

  function connect() {
    const fresh = new DatabaseSync(file);
    try {
      fresh.exec("PRAGMA busy_timeout = 3000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
      fresh.exec(SCHEMA);
      fresh.exec("BEGIN IMMEDIATE");
      const holder = keeperOf(fresh);
      if (holder && holder.token !== token) throw new VillageInUse(file, holder);
      fresh.prepare("INSERT OR REPLACE INTO keeper (id, token, pid, machine, beat) VALUES (1, ?, ?, ?, ?)").run(token, process.pid, os.hostname(), Date.now());
      fresh.exec("COMMIT");
      sql = {
        insertSave: fresh.prepare("INSERT INTO saves (version, village, day, saved_at, data) VALUES (?, ?, ?, ?, ?)"),
        pruneSaves: fresh.prepare(
          "DELETE FROM saves WHERE version = ? AND village = ? AND id NOT IN (SELECT id FROM saves WHERE version = ? AND village = ? ORDER BY id DESC LIMIT ?)",
        ),
        insertDay: fresh.prepare("INSERT OR IGNORE INTO keepsakes (version, village, day, saved_at, data) VALUES (?, ?, ?, ?, ?)"),
        pruneDays: fresh.prepare(
          "DELETE FROM keepsakes WHERE version = ? AND village = ? AND day NOT IN (SELECT day FROM keepsakes WHERE version = ? AND village = ? ORDER BY day DESC LIMIT ?)",
        ),
        insertEvent: fresh.prepare("INSERT INTO chronicle (village, type, day, data, at) VALUES (?, ?, ?, ?, ?)"),
        pruneEvents: fresh.prepare("DELETE FROM chronicle WHERE id <= (SELECT MAX(id) FROM chronicle) - ?"),
        beat: fresh.prepare("UPDATE keeper SET beat = ? WHERE id = 1 AND token = ?"),
        leave: fresh.prepare("DELETE FROM keeper WHERE token = ?"),
      };
      db = fresh;
    } catch (error) {
      fresh.close();
      throw error;
    }
  }

  function setAside(why) {
    const stamp = Date.now();
    try {
      db?.close();
    } catch {}
    db = null;
    for (const suffix of ["", "-wal", "-shm"]) if (existsSync(file + suffix)) renameSync(file + suffix, `${file}.damaged-${stamp}${suffix}`);
    log.warn(`[store] ${path.basename(file)} is damaged (${why}). Kept it as ${path.basename(file)}.damaged-${stamp} and started a new one.`);
    connect();
  }

  function renew(error) {
    if (!BROKEN.test(error.message)) return false;
    try {
      setAside(error.message);
      return true;
    } catch (failure) {
      complain(`could not start a new database: ${failure.message}`);
      return false;
    }
  }

  try {
    connect();
  } catch (error) {
    if (!BROKEN.test(error.message) || !existsSync(file)) throw error;
    setAside(error.message);
  }

  let pending = [];
  let open = true;
  let beatAt = Date.now();
  let damaged = null;

  function write(work) {
    if (evicted) return false;
    try {
      if (!existsSync(file)) {
        try {
          db.close();
        } catch {}
        connect();
        log.warn(`[store] ${path.basename(file)} had disappeared. Writing a new one.`);
      }
      db.exec("BEGIN IMMEDIATE");
      try {
        if (sql.beat.run(Date.now(), token).changes === 0) {
          evicted = true;
          throw new Error("another server took over this village. This one no longer saves");
        }
        beatAt = Date.now();
        work();
        db.exec("COMMIT");
        return true;
      } catch (error) {
        try {
          db.exec("ROLLBACK");
        } catch {}
        throw error;
      }
    } catch (error) {
      if (renew(error)) return write(work);
      complain(`not saved: ${explainWrite(error)}`);
      return false;
    }
  }

  function flush() {
    if (!open || (pending.length === 0 && Date.now() - beatAt < BEAT_MS)) return;
    const batch = pending;
    pending = [];
    const written = write(() => {
      for (const e of batch) sql.insertEvent.run(e.village, e.type, e.day, e.data, e.at);
    });
    if (!written) pending = batch.concat(pending).slice(-2000);
  }

  const timer = setInterval(flush, FLUSH_MS);
  timer.unref();

  function* candidates() {
    const sources = [
      ["saves", "SELECT id AS key FROM saves WHERE version = ? ORDER BY id DESC LIMIT 40", "SELECT village, data FROM saves WHERE id = ?"],
      ["keepsakes", "SELECT rowid AS key FROM keepsakes WHERE version = ? ORDER BY saved_at DESC, day DESC LIMIT 40", "SELECT village, data FROM keepsakes WHERE rowid = ?"],
    ];
    for (const [table, listing, reading] of sources) {
      let keys;
      try {
        keys = db.prepare(listing).all(SAVE_VERSION);
      } catch (error) {
        log.warn(`[store] ${table} cannot be listed: ${error.message}`);
        damaged ??= error;
        continue;
      }
      if (!keys.length) return;
      for (const { key } of keys) {
        try {
          const row = db.prepare(reading).get(key);
          const data = JSON.parse(row.data);
          if (data && typeof data === "object") yield { village: row.village, data };
        } catch (error) {
          if (BROKEN.test(error.message)) damaged ??= error;
          log.warn(`[store] save #${key} is unreadable, trying an older one`);
        }
      }
    }
  }

  return {
    persistent: true,
    file,
    load() {
      const found = candidates();
      const following = () => {
        const { value, done } = found.next();
        return done ? null : { ...value, older: following };
      };
      const newest = following();
      if (damaged) {
        const rest = [...found];
        renew(damaged);
        damaged = null;
        const chain = (n) => (rest[n] ? { ...rest[n], older: () => chain(n + 1) } : null);
        return newest && { ...newest, older: () => chain(0) };
      }
      if (newest) return newest;
      const foreign = db.prepare("SELECT COUNT(*) AS n FROM saves WHERE version <> ?").get(SAVE_VERSION).n;
      const legacy = db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN ('citizens', 'kv')").get().n;
      if (foreign || legacy) log.warn("[store] found a village from another version. Leaving it untouched and founding a new one.");
      return null;
    },
    save(village, day, data) {
      if (!open) return false;
      const body = JSON.stringify(data);
      const today = Math.floor(day) || 0;
      return write(() => {
        sql.insertSave.run(SAVE_VERSION, village, today, Date.now(), body);
        sql.pruneSaves.run(SAVE_VERSION, village, SAVE_VERSION, village, KEEP_SAVES);
        if (sql.insertDay.run(SAVE_VERSION, village, today, Date.now(), body).changes) sql.pruneDays.run(SAVE_VERSION, village, SAVE_VERSION, village, KEEP_DAYS);
        sql.pruneEvents.run(KEEP_EVENTS);
      });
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
      let rows = [];
      try {
        rows = db
          .prepare(`SELECT id, type, day, data, at FROM chronicle ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY id DESC LIMIT ?`)
          .all(...args, clampLimit(limit));
      } catch (error) {
        renew(error);
        complain(`the chronicle could not be read: ${error.message}`);
      }
      return rows.reverse().flatMap((row) => {
        try {
          return [{ ...row, data: JSON.parse(row.data) }];
        } catch {
          return [];
        }
      });
    },
    flush,
    close() {
      if (!open) return;
      flush();
      open = false;
      clearInterval(timer);
      try {
        sql.leave.run(token);
        db.close();
      } catch (error) {
        log.warn(`[store] closing: ${error.message}`);
      }
    },
  };
}
