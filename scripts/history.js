#!/usr/bin/env node
import { existsSync } from "node:fs";
import { DATA_FILE } from "../src/server/start.js";
import { openSqlite } from "../src/store/Store.js";

const file = process.env.VILLAGE_DB || DATA_FILE;
const limit = Math.max(1, Math.min(5000, Number(process.argv[2]) || 60));
if (!existsSync(file)) {
  console.log("Nothing has happened yet. Run npm start first.");
  process.exit(0);
}

const { DatabaseSync } = await openSqlite();
const db = new DatabaseSync(file, { readOnly: true });
if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'chronicle'").get()) {
  console.log("Nothing has been written in this village's chronicle yet.");
  process.exit(0);
}

const rows = db.prepare("SELECT type, day, data FROM chronicle ORDER BY id DESC LIMIT ?").all(limit).reverse();
if (!rows.length) console.log("Nothing has been written in this village's chronicle yet.");
for (const { type, day, data } of rows) {
  const event = JSON.parse(data);
  const minutes = Math.floor((Number(event.hour) || 0) * 60);
  const clock = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  const who = event.fromName || event.byName || event.from || event.by || "";
  const target = event.toName || event.to || event.target || "";
  const what = event.text || event.name || event.kind || event.item || event.power || event.weather || event.season || "";
  console.log(`day ${day} ${clock}  ${type.padEnd(10)} ${[who, target && `> ${target}`, what].filter(Boolean).join("  ")}`);
}
db.close();
