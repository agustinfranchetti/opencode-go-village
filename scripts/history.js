#!/usr/bin/env node
// npm run history — show the last 50 events from the village log
import { DatabaseSync } from "node:sqlite";
import path from "node:path";

const p = path.join("data", "village.db");
try {
  const db = new DatabaseSync(p);
  const rows = db.prepare("SELECT type, data, ts FROM events ORDER BY ts DESC LIMIT 50").all().reverse();
  if (!rows.length) {
    console.log("No events recorded yet.");
  } else {
    for (const r of rows) {
      const d = JSON.parse(r.data);
      const time = new Date(r.ts).toISOString().slice(11, 19);
      const who = d.fromName || d.proposerName || d.founder || d.builtBy || "";
      const desc = d.content || d.text || d.description || d.reason || d.message || d.how || "";
      console.log(`${time} [${r.type}] ${who}: ${String(desc).slice(0, 80)}`);
    }
  }
  db.close();
} catch (e) {
  console.log("No database found. Run `npm start` first.");
}
