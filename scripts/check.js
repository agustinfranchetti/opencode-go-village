#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function collect(folder) {
  return readdirSync(folder).flatMap((name) => {
    const file = path.join(folder, name);
    if (statSync(file).isDirectory()) return collect(file);
    return /\.m?js$/.test(name) ? [file] : [];
  });
}

const files = ["src", "public", "scripts", "test"].flatMap((folder) => collect(path.join(root, folder)));
let broken = 0;
for (const file of files) {
  const { status, stderr } = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (status === 0) continue;
  broken++;
  console.error(`${path.relative(root, file)}\n${stderr}`);
}
console.log(broken ? `${broken} of ${files.length} files do not parse` : `${files.length} files parse`);
process.exit(broken ? 1 : 0);
