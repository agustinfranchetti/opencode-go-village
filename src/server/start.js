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

export function explainListenError(error, port, address) {
  if (error.code === "EADDRINUSE") {
    return `Port ${port} is already in use. Another village may be running. Close it, or start this one with PORT=${port + 1} npm start`;
  }
  if (error.code === "EACCES") return `No permission to use port ${port}. Try PORT=3000 npm start`;
  if (error.code === "EADDRNOTAVAIL") return `HOST=${address} is not an address of this machine. Use 127.0.0.1, or 0.0.0.0 for every network.`;
  return error.message;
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
