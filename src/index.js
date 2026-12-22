import { loadConfig } from "./config.js";
import { buildRoster } from "./mind/catalog.js";
import { createGateway } from "./mind/Gateway.js";
import { createBudget } from "./mind/Budget.js";
import { createMind } from "./mind/Mind.js";
import { createSim } from "./sim/Sim.js";
import { applyPower } from "./divine/powers.js";
import { interpretLocally, interpretWill } from "./divine/interpret.js";
import { createRivalGod } from "./divine/RivalGod.js";
import { createVigil } from "./divine/vigil.js";
import { isLoopback } from "./server/guard.js";
import { createHost } from "./server/host.js";
import { DATA_FILE, explainListenError, startServer } from "./server/start.js";
import { createVillageFounder, modelIdOf } from "./server/village.js";
import { createMemoryStore, openStore } from "./store/Store.js";

const say = (line = "") => console.log(line ? `  ${line}` : "");

process.on("unhandledRejection", (error) => console.error(`[async] ${error?.stack || error}`));
process.on("uncaughtException", (error) => console.error(`[uncaught] ${error?.stack || error}`));

async function main() {
  const config = loadConfig();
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
    console.error(`\n  ${explainListenError(error, config.port, config.host)}\n`);
    store.close();
    process.exit(1);
  }

  const tell = (es, en) => say(config.language === "en" ? en : es);
  const { day } = village.sim;
  const count = village.sim.living().length;
  say();
  say(`Agent Village  ${running.url}`);
  tell(`${village.restored ? "El pueblo sigue donde lo dejaste" : "Empieza un pueblo nuevo"}: día ${day}, ${count} habitantes, semilla ${village.sim.world.seed}`, `${village.restored ? "The village is where you left it" : "A new village begins"}: day ${day}, ${count} villagers, seed ${village.sim.world.seed}`);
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
  console.error(`\n  The village could not start: ${error.message}\n`);
  if (process.env.DEBUG) console.error(error.stack);
  process.exit(1);
});
