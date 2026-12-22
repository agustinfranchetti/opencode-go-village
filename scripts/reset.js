#!/usr/bin/env node
import { existsSync, mkdirSync, renameSync } from "node:fs";
import path from "node:path";
import { DATA_FILE } from "../src/server/start.js";

const file = process.env.VILLAGE_DB || DATA_FILE;
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const attic = path.join(path.dirname(file), "attic", stamp);
const found = ["", "-wal", "-shm"].map((suffix) => file + suffix).filter(existsSync);

if (!found.length) {
  console.log("There is no saved village. The next start founds a new one.");
} else {
  mkdirSync(attic, { recursive: true });
  for (const source of found) renameSync(source, path.join(attic, path.basename(source)));
  console.log(`The old village rests in ${path.relative(process.cwd(), attic)}. The next start founds a new one.`);
}
