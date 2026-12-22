import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHttpServer } from "./http.js";
import { createWs } from "./ws.js";
import { isLoopback } from "./guard.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

export const DIRECTORIES = {
  publicDir: path.join(ROOT, "public"),
  sharedDir: path.join(ROOT, "src/shared"),
  threeDir: path.join(ROOT, "node_modules/three"),
};
export const DATA_FILE = path.join(ROOT, "data", "village.db");

function listen(server, port, address) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, address, () => {
      server.off("error", reject);
      resolve(server.address());
    });
  });
}

const FAILURES = {
  es: {
    EADDRINUSE: ({ port }) => `El puerto ${port} ya está ocupado. Quizás haya otro pueblo abierto: cerralo, o poné PORT=${port + 1} en .env y volvé a iniciar.`,
    EACCES: ({ port }) => `No hay permiso para usar el puerto ${port}. Poné PORT=3000 en .env.`,
    EADDRNOTAVAIL: ({ address }) => `HOST=${address} no es una dirección de esta máquina. Usá 127.0.0.1, o 0.0.0.0 para todas las redes.`,
    OLD_NODE: () => `Necesitás Node.js 22.5 o más nuevo, y este es ${process.versions.node}. Bajalo de https://nodejs.org`,
    VILLAGE_IN_USE: ({ error }) => `Otro servidor ya tiene abierto ${error.file} (proceso ${error.pid} en ${error.machine}). Cerralo primero, o poné otro archivo en VILLAGE_DB.`,
    other: ({ error }) => `El pueblo no pudo iniciar: ${error.message}`,
  },
  en: {
    EADDRINUSE: ({ port }) => `Port ${port} is already in use. Another village may be running: close it, or put PORT=${port + 1} in .env and start again.`,
    EACCES: ({ port }) => `No permission to use port ${port}. Put PORT=3000 in .env.`,
    EADDRNOTAVAIL: ({ address }) => `HOST=${address} is not an address of this machine. Use 127.0.0.1, or 0.0.0.0 for every network.`,
    OLD_NODE: ({ error }) => error.message,
    VILLAGE_IN_USE: ({ error }) => error.message,
    other: ({ error }) => `The village could not start: ${error.message}`,
  },
};

export function explainStartError(error, { port, host: address, language } = {}) {
  const words = FAILURES[language] ?? FAILURES.es;
  return (words[error.code] ?? words.other)({ error, port, address });
}

export async function startServer({ host, port = 3000, address = "127.0.0.1", allowedHosts = [], directories = DIRECTORIES, log = console }) {
  const named = isLoopback(address) || address === "0.0.0.0" || address === "::" ? allowedHosts : [...allowedHosts, address];
  const { server, guard } = createHttpServer({ host, allowedHosts: named, log, ...directories });
  const ws = createWs({ server, guard, host, log });
  const bound = await listen(server, port, address);
  server.on("error", (error) => log.error(`[http] ${error.message}`));
  host.connect(ws.broadcast, () => ws.size);
  host.start();

  const shown = isLoopback(address) || address === "0.0.0.0" || address === "::" ? "localhost" : address;
  return {
    server,
    ws,
    port: bound.port,
    url: `http://${shown}:${bound.port}`,
    async close() {
      host.stop();
      ws.close();
      const closed = new Promise((resolve) => server.close(resolve));
      server.closeIdleConnections();
      const force = setTimeout(() => server.closeAllConnections(), 500);
      await closed;
      clearTimeout(force);
    },
  };
}
