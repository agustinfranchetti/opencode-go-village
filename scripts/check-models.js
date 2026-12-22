#!/usr/bin/env node
import { loadConfig } from "../src/config.js";
import { buildRoster, modelById } from "../src/mind/catalog.js";
import { createGateway } from "../src/mind/Gateway.js";
import { extractJson } from "../src/mind/parse.js";

const config = loadConfig();
if (config.mock) {
  console.error(config.warnings.join("\n"));
  process.exit(1);
}

const gateway = createGateway(config, { autoStart: false });
const { missing } = await gateway.start();
const { citizens, godModel, warnings } = buildRoster({ ...config, maxCitizens: 200, instancesPerModel: { opencode: 1, vercel: 1 } });
for (const warning of [...config.warnings, ...warnings]) console.warn(warning);

const ids = [...new Set([...citizens.map((citizen) => citizen.modelId), godModel])];
const width = Math.max(...ids.map((id) => id.length));
let failures = 0;
let total = 0;

async function check(modelId) {
  if (missing.has(modelId)) return { ok: false, detail: "not offered by the provider" };
  try {
    const { text, ms, costUsd, usage } = await gateway.chat({
      modelId,
      purpose: "check",
      system: "You are a villager. Answer only with one JSON object.",
      user: 'Greet your neighbor. Format: {"say":{"text":"one short sentence"}}',
      maxTokens: 80,
    });
    total += costUsd;
    const said = extractJson(text)?.value?.say?.text;
    const facts = `${String(ms).padStart(6)} ms  $${costUsd.toFixed(6)}  ${usage.in}/${usage.out} tokens`;
    return { ok: true, detail: `${facts}  ${said ? `"${String(said).slice(0, 60)}"` : "(answered, but not in JSON)"}` };
  } catch (error) {
    total += error.costUsd ?? 0;
    return { ok: false, detail: error.message };
  }
}

const queue = [...ids];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let id = queue.shift(); id; id = queue.shift()) {
      const { ok, detail } = await check(id);
      if (!ok) failures++;
      const { price } = modelById(id);
      console.log(`${ok ? "OK  " : "FAIL"}  ${id.padEnd(width)}  $${price.in}/$${price.out}  ${detail}`);
    }
  }),
);

const { vercel } = gateway.status().providers;
if (vercel?.credits) {
  const { balance, tokenPass } = vercel.credits;
  console.log(`\nVercel credit: $${balance.toFixed(2)}${tokenPass ? `, Token Pass: $${tokenPass.remaining.toFixed(2)} left` : ""}`);
}
console.log(`\n${ids.length - failures} of ${ids.length} models answered. Total cost: $${total.toFixed(5)}`);
gateway.stop();
process.exitCode = failures === ids.length ? 1 : 0;
