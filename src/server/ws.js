import { WebSocketServer } from "ws";
import {
  INPUT_PER_SECOND, WS_CLIENTS, WS_DROP_BYTES, WS_PAYLOAD_LIMIT, WS_SKIP_TICK_BYTES, encode, isObject, parseAvatarInput,
} from "./protocol.js";

const HEARTBEAT_MS = 20000;
const MISSED_PONGS = 3;

export function createWs({ server, guard, host, log = console }) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: WS_PAYLOAD_LIMIT });

  function onUpgrade(req, socket, head) {
    socket.on("error", () => socket.destroy());
    if (!guard.hostAllowed(req) || !guard.originAllowed(req)) {
      socket.end("HTTP/1.1 403 Forbidden\r\nconnection: close\r\n\r\n");
      return;
    }
    if (wss.clients.size >= WS_CLIENTS) {
      socket.end("HTTP/1.1 503 Service Unavailable\r\nconnection: close\r\n\r\n");
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
  }
  server.on("upgrade", onUpgrade);

  function receive(ws, raw) {
    let message;
    try {
      message = JSON.parse(raw);
    } catch {
      return;
    }
    if (!isObject(message) || message.type !== "avatar") return;
    const now = Date.now();
    if (now - ws.windowStart > 1000) {
      ws.windowStart = now;
      ws.windowCount = 0;
    }
    const input = parseAvatarInput(message.data);
    if (!input) return;
    const stopping = input.dx === 0 && input.dy === 0;
    if (++ws.windowCount > INPUT_PER_SECOND && !stopping) return;
    host.avatarInput(ws, input);
  }

  wss.on("connection", (ws) => {
    ws.missed = 0;
    ws.windowStart = 0;
    ws.windowCount = 0;
    ws.on("error", () => ws.terminate());
    ws.on("pong", () => {
      ws.missed = 0;
    });
    ws.on("message", (raw, isBinary) => {
      if (isBinary) return;
      try {
        receive(ws, raw);
      } catch (error) {
        log.error(`[ws] ${error?.stack || error}`);
      }
    });
    ws.on("close", () => host.releaseAvatar(ws));
    try {
      ws.send(encode("init", host.snapshot()));
    } catch (error) {
      log.error(`[ws] init failed: ${error?.stack || error}`);
      ws.close(1011, "snapshot failed");
    }
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.missed >= MISSED_PONGS) {
        ws.terminate();
        continue;
      }
      ws.missed++;
      ws.ping();
    }
  }, HEARTBEAT_MS);
  heartbeat.unref();

  return {
    get size() {
      return wss.clients.size;
    },
    broadcast(type, data) {
      if (wss.clients.size === 0) return;
      const message = encode(type, data);
      for (const ws of wss.clients) {
        if (ws.readyState !== ws.OPEN) continue;
        if (ws.bufferedAmount > WS_DROP_BYTES) ws.terminate();
        else if (type !== "tick" || ws.bufferedAmount < WS_SKIP_TICK_BYTES) ws.send(message);
      }
    },
    close() {
      clearInterval(heartbeat);
      server.off("upgrade", onUpgrade);
      for (const ws of wss.clients) ws.close(1001, "The village is closing");
      const stragglers = setTimeout(() => {
        for (const ws of wss.clients) ws.terminate();
      }, 300);
      stragglers.unref();
      wss.close();
    },
  };
}
