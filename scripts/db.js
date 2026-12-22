#!/usr/bin/env node
import { existsSync, statSync } from "node:fs";
import { DATA_FILE } from "../src/server/start.js";
import { SAVE_VERSION, openSqlite } from "../src/store/Store.js";

const file = process.env.VILLAGE_DB || DATA_FILE;
if (!existsSync(file)) {
  console.log("There is no saved village yet. Run npm start first.");
  process.exit(0);
}

const { DatabaseSync } = await openSqlite();
const db = new DatabaseSync(file, { readOnly: true });
const hasTable = (name) => db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);

console.log(`${file} (${(statSync(file).size / 1048576).toFixed(1)} MB)`);
if (!hasTable("saves")) {
  console.log("This database belongs to an older version. The next start leaves it untouched and founds a new village beside it.");
} else {
  console.log("\nSaves");
  for (const row of db.prepare("SELECT id, version, village, day, saved_at, length(data) AS size FROM saves ORDER BY id DESC").all()) {
    const note = row.version === SAVE_VERSION ? "" : `  (version ${row.version}, ignored)`;
    console.log(`  #${row.id}  day ${row.day}  ${new Date(row.saved_at).toLocaleString()}  ${(row.size / 1024).toFixed(0)} KB  ${row.village.slice(0, 8)}${note}`);
  }
  console.log("\nChronicle");
  for (const row of db.prepare("SELECT type, COUNT(*) AS n FROM chronicle GROUP BY type ORDER BY n DESC").all()) {
    console.log(`  ${row.type.padEnd(12)} ${row.n}`);
  }
}
db.close();
