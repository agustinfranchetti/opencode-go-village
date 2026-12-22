import { loadConfig } from "./config.js";
import { buildRoster } from "./mind/catalog.js";
import { SERVICE, createGateway } from "./mind/Gateway.js";
import { createBudget } from "./mind/Budget.js";
import { createMind } from "./mind/Mind.js";
import { createSim } from "./sim/Sim.js";
import { applyPower } from "./divine/powers.js";
import { interpretLocally, interpretWill } from "./divine/interpret.js";
import { createRivalGod } from "./divine/RivalGod.js";
import { createVigil } from "./divine/vigil.js";
import { isLoopback } from "./server/guard.js";
import { createHost } from "./server/host.js";
import { DATA_FILE, explainStartError, startServer } from "./server/start.js";
import { createVillageFounder, modelIdOf } from "./server/village.js";
import { createMemoryStore, openStore } from "./store/Store.js";

const say = (line = "") => console.log(line ? `  ${line}` : "");

process.on("unhandledRejection", (error) => console.error(`[async] ${error?.stack || error}`));
process.on("uncaughtException", (error) => console.error(`[uncaught] ${error?.stack || error}`));

let config = {};

async function main() {
  config = loadConfig();
  const gateway = createGateway(config);
  const budget = createBudget(config);
  const store = config.demo ? createMemoryStore() : await openStore(config.database ?? DATA_FILE);
  await gateway.ready;
  const found = createVillageFounder({
    config,
    gateway,
    budget,
    modules: { createSim, createMind, createRivalGod, createVigil: (options) => createVigil({ ...options, read: interpretLocally }), buildRoster },
  });
  const host = createHost({
    found,
    applyPower,
    interpretWill,
    gateway,
    budget,
    godModel: modelIdOf(buildRoster(config, { missing: gateway.missing() }).godModel),
    store,
    demo: config.demo,
  });

  const saved = store.load();
  if (saved?.data?.budget) budget.hydrate?.(saved.data.budget);
  const village = await host.open(saved);

  let running;
  try {
    running = await startServer({ host, port: config.port, address: config.host, allowedHosts: config.allowedHosts });
  } catch (error) {
    store.close();
    throw error;
  }

  const tell = (es, en) => say(config.language === "en" ? en : es);
  const { day } = village.sim;
  const count = village.sim.living().length;
  say();
  say(`Agent Village  ${running.url}`);
  tell(`${village.restored ? "El pueblo sigue donde lo dejaste" : "Empieza un pueblo nuevo"}: día ${day}, ${count} habitantes, semilla ${village.sim.world.seed}`, `${village.restored ? "The village is where you left it" : "A new village begins"}: day ${day}, ${count} villagers, seed ${village.sim.world.seed}`);
  if (!config.mock) {
    const { providers } = gateway.status();
    const models = new Set(village.sim.living().map((c) => c.modelId)).size;
    const services = Object.keys(providers).filter((id) => providers[id].state === "ok").map((id) => SERVICE[id]);
    const { unlimited, capUsdPerHour, source } = budget.status();
    const picked = source === "game" ? { es: " (elegido en el juego)", en: " (chosen in the game)" } : { es: "", en: "" };
    const cap = unlimited ? { es: "Sin límite de gasto", en: "No spending limit" } : { es: `Tope de gasto: US$ ${capUsdPerHour.toFixed(2)} por hora`, en: `Spending cap: $${capUsdPerHour.toFixed(2)} an hour` };
    if (services.length) tell(`Mentes reales: ${models} modelos por ${services.join(" y ")}. ${cap.es}${picked.es}. Tecla M para verlas y cambiarlo.`, `Real minds: ${models} models through ${services.join(" and ")}. ${cap.en}${picked.en}. Press M to see them and change it.`);
    else tell("Por ahora ningún servicio responde a tu clave: los aldeanos usan la mente sin conexión y lo vuelvo a intentar solo.", "No service accepts your key for now: villagers use the offline mind and I will keep trying.");
  }
  for (const warning of config.warnings) say(warning);
  if (!store.persistent) tell("Demo: no se guarda nada.", "Demo: nothing is saved.");
  if (!isLoopback(config.host)) tell("Abierto a la red y sin contraseña. Cualquiera que llegue a esta dirección puede jugar a ser dios y gastar tu presupuesto de modelos.", "Open to the network without a password. Anyone who can reach this address can play god and spend your model budget.");
  say();

  let closing = false;
  const shutdown = async () => {
    if (closing) process.exit(1);
    closing = true;
    tell("Guardando el pueblo...", "Saving the village...");
    const giveUp = setTimeout(() => process.exit(1), 5000);
    giveUp.unref();
    try {
      await running.close();
    } finally {
      store.close();
    }
    process.exit(0);
  };
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, shutdown);
}

main().catch((error) => {
  console.error(`\n  ${explainStartError(error, config)}\n`);
  if (process.env.DEBUG) console.error(error.stack);
  process.exit(1);
});
