#!/usr/bin/env node
import { existsSync, mkdirSync, renameSync } from "node:fs";
import path from "node:path";
import { DATA_FILE } from "../src/server/start.js";
import { keeperOf, openSqlite } from "../src/store/Store.js";

const file = process.env.VILLAGE_DB || DATA_FILE;
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const attic = path.join(path.dirname(file), "attic", stamp);
const found = ["", "-wal", "-shm"].map((suffix) => file + suffix).filter(existsSync);

if (!found.length) {
  console.log("There is no saved village. The next start founds a new one.");
} else {
  const holder = await whoLivesThere();
  if (holder) {
    console.error(`The village is awake (process ${holder.pid}). Close it first and run this again.`);
    process.exit(1);
  }
  mkdirSync(attic, { recursive: true });
  for (const source of found) renameSync(source, path.join(attic, path.basename(source)));
  console.log(`The old village rests in ${path.relative(process.cwd(), attic)}. The next start founds a new one.`);
}

async function whoLivesThere() {
  const { DatabaseSync } = await openSqlite();
  let db;
  try {
    db = new DatabaseSync(file, { readOnly: true });
    return keeperOf(db);
  } catch {
    return null;
  } finally {
    db?.close();
  }
}
