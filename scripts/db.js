#!/usr/bin/env node
// npm run db — inspect the village database
import { DatabaseSync } from "node:sqlite";
import path from "node:path";

const p = path.join("data", "village.db");
try {
  const db = new DatabaseSync(p);
  const citizens = db.prepare("SELECT COUNT(*) as c FROM citizens").get().c;
  console.log(`Citizens in DB: ${citizens}`);
  const types = db.prepare("SELECT type, COUNT(*) as c FROM events GROUP BY type ORDER BY c DESC").all();
  if (types.length) {
    console.log("\nEvents by type:");
    types.forEach((r) => console.log(`  ${r.type}: ${r.c}`));
  }
  const kv = db.prepare("SELECT key FROM kv").all();
  if (kv.length) console.log(`\nStored: ${kv.map((r) => r.key).join(", ")}`);
  db.close();
} catch (e) {
  console.log("No database found. Run `npm start` first.");
}
