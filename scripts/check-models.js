#!/usr/bin/env node
import { loadConfig } from "../src/config.js";
import { buildRoster, modelById } from "../src/mind/catalog.js";
import { createGateway } from "../src/mind/Gateway.js";
import { extractJson } from "../src/mind/parse.js";

const TEXT = {
  es: {
    noKey: [
      "No hay ninguna clave para probar.",
      "",
      "  1. Copiá .env.example como .env",
      "  2. Pegá tu clave en OPENCODE_API_KEY (OpenCode Go) o en AI_GATEWAY_API_KEY (Vercel AI Gateway)",
      "  3. Volvé a correr: npm run models:check",
      "",
      "Mientras tanto podés jugar sin claves con: npm run demo",
    ],
    testing: (count) => `Pruebo ${count} modelos con un saludo cada uno. Cuesta unos centavos de dólar.\n`,
    system: "Sos un habitante de un pueblo chico. Respondé solo con un objeto JSON.",
    user: 'Saludá a tu vecino. Formato: {"say":{"text":"una frase corta"}}',
    missing: "el servicio ya no lo ofrece",
    notJson: "contestó, pero sin el formato pedido",
    ok: "BIEN ", bad: "FALLA",
    credit: (balance, pass) => `Crédito en Vercel: US$ ${balance}${pass ? `. Token Pass: US$ ${pass}` : ""}`,
    total: (good, all, usd) => `Contestaron ${good} de ${all}. Costo total: US$ ${usd}`,
    ready: "Listo. Ahora: npm start",
    some: "Alcanza para jugar: los aldeanos de los modelos que fallaron piensan con otro. Ahora: npm start",
    exclude: (ids) => `Tu clave no puede usar los que faltan. Para dejarlos afuera, poné en .env:\n  MODELS=${ids}`,
    passing: "Las fallas parecen pasajeras: no hace falta cambiar nada.",
    stopped: "en pausa: el motivo está abajo",
    none: "No contestó ninguno. Revisá lo de arriba y volvé a correr: npm run models:check",
    scoped: "Con Token Pass conviene una clave que no pueda gastar crédito pago:\n  vercel ai-gateway api-keys create --name token-pass --token-pass",
  },
  en: {
    noKey: [
      "There is no key to test.",
      "",
      "  1. Copy .env.example to .env",
      "  2. Paste your key in OPENCODE_API_KEY (OpenCode Go) or AI_GATEWAY_API_KEY (Vercel AI Gateway)",
      "  3. Run again: npm run models:check",
      "",
      "Meanwhile you can play without keys: npm run demo",
    ],
    testing: (count) => `Testing ${count} models with one greeting each. It costs a few cents.\n`,
    system: "You live in a small village. Answer only with one JSON object.",
    user: 'Greet your neighbour. Format: {"say":{"text":"one short sentence"}}',
    missing: "no longer offered by the service",
    notJson: "answered, but not in the requested format",
    ok: "OK  ", bad: "FAIL",
    credit: (balance, pass) => `Vercel credit: $${balance}${pass ? `. Token Pass: $${pass}` : ""}`,
    total: (good, all, usd) => `${good} of ${all} answered. Total cost: $${usd}`,
    ready: "Ready. Now: npm start",
    some: "Good enough to play: villagers whose model failed think with another one. Now: npm start",
    exclude: (ids) => `Your key cannot use the ones left out. To drop them, put this in .env:\n  MODELS=${ids}`,
    passing: "The failures look temporary: nothing needs changing.",
    stopped: "paused: the reason is below",
    none: "None answered. Check the lines above and run again: npm run models:check",
    scoped: "With a Token Pass, prefer a key that cannot spend paid credit:\n  vercel ai-gateway api-keys create --name token-pass --token-pass",
  },
};

async function main() {
  const config = loadConfig();
  const text = TEXT[config.language];
  if (config.mock) {
    if (config.demo) console.log(config.warnings.join("\n"));
    else console.log(text.noKey.join("\n"));
    return 1;
  }

  const gateway = createGateway({ ...config, budgetUsdPerHour: Infinity }, { autoStart: false });
  const { missing } = await gateway.start();
  const { citizens, godModel } = buildRoster(config, { missing });
  for (const warning of config.warnings) console.log(warning);

  const paused = () => Object.values(gateway.status().providers).filter((provider) => provider.state === "paused");
  const usable = (id) => gateway.status().providers[modelById(id).provider].state !== "paused";
  const ids = [...new Set([...citizens.map((citizen) => citizen.modelId), godModel])].filter(usable);
  if (!ids.length) {
    console.log(`\n${text.none}`);
    gateway.stop();
    return 1;
  }

  console.log(text.testing(ids.length));
  const width = Math.max(...ids.map((id) => id.length));
  const working = [];
  const barred = [];
  let total = 0;

  async function check(modelId) {
    try {
      const answer = await gateway.chat({ modelId, purpose: "check", system: text.system, user: text.user, maxTokens: 80 });
      total += answer.costUsd;
      const said = extractJson(answer.text)?.value?.say?.text;
      working.push(modelId);
      return { ok: true, detail: `${(answer.ms / 1000).toFixed(1).padStart(5)} s  ${said ? `«${String(said).slice(0, 70)}»` : text.notJson}` };
    } catch (error) {
      total += error.costUsd ?? 0;
      if (["missing", "forbidden"].includes(error.kind)) barred.push(modelId);
      return { ok: false, detail: usable(modelId) ? error.message : text.stopped };
    }
  }

  const queue = [...ids];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let id = queue.shift(); id; id = queue.shift()) {
        if (!usable(id)) continue;
        const { ok, detail } = await check(id);
        console.log(`${ok ? text.ok : text.bad}  ${id.padEnd(width)}  ${detail}`);
      }
    }),
  );

  const { credits } = gateway.status().providers.vercel ?? {};
  if (credits) console.log(`\n${text.credit(credits.balance.toFixed(2), credits.tokenPass?.remaining.toFixed(2))}`);
  if (credits?.tokenPass && credits.balance > 0) console.log(text.scoped);
  console.log(`\n${text.total(working.length, ids.length, total.toFixed(5))}`);
  for (const provider of paused()) console.log(/[.!?…]$/.test(provider.reason) ? provider.reason : `${provider.reason}.`);
  if (!working.length) console.log(text.none);
  else if (working.length === ids.length) console.log(text.ready);
  else {
    console.log(text.some);
    if (barred.length) console.log(text.exclude(ids.filter((id) => !barred.includes(id)).join(",")));
    else if (!paused().length) console.log(text.passing);
  }
  gateway.stop();
  return working.length ? 0 : 1;
}

main().then(
  (code) => (process.exitCode = code),
  (error) => {
    console.error(error.message);
    process.exitCode = 1;
  },
);
