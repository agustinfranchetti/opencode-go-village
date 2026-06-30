// ws.js: WebSocket layer. Broadcasts live world snapshots (~20fps) plus discrete
// events (speech, proposals, votes, laws, sim state) as they happen.

import { WebSocketServer } from "ws";

export function createWs({ server, getSnapshot }) {
  const wss = new WebSocketServer({ server });

  const broadcast = (type, payload) => {
    if (wss.clients.size === 0) return;
    const msg = JSON.stringify({ type, payload });
    for (const ws of wss.clients) {
      if (ws.readyState === ws.OPEN) ws.send(msg);
    }
  };

  wss.on("connection", (ws) => {
    // send an immediate snapshot so the client can render right away
    ws.send(JSON.stringify({ type: "snapshot", payload: getSnapshot() }));
    ws.on("message", () => {
      // currently no client->server messages; reserved for future interaction
    });
  });

  // ~20fps snapshot broadcast
  const snapTimer = setInterval(() => {
    broadcast("snapshot", getSnapshot());
  }, 50);

  return {
    wss,
    broadcast,
    close() {
      clearInterval(snapTimer);
      wss.close();
    },
  };
}
