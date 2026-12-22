import http from "node:http";
import { createGuard } from "./guard.js";
import { createStatic } from "./static.js";
import { BODY_LIMIT, HttpError, isObject } from "./protocol.js";

const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin",
};

function sendJson(res, status, payload) {
  if (res.headersSent || res.destroyed) return;
  const body = Buffer.from(JSON.stringify(payload));
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": body.length,
    "cache-control": "no-store",
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    if (!/^application\/json\b/i.test(req.headers["content-type"] || "")) {
      req.resume();
      reject(new HttpError(415, "bad_content_type", "Send JSON with content-type: application/json"));
      return;
    }
    const chunks = [];
    let size = 0;
    let rejected = false;
    req.on("data", (chunk) => {
      if (rejected) return;
      size += chunk.length;
      if (size > BODY_LIMIT) {
        rejected = true;
        chunks.length = 0;
        reject(new HttpError(413, "too_large", `The body is larger than ${BODY_LIMIT} bytes`));
        return;
      }
      chunks.push(chunk);
    });
    req.on("error", reject);
    req.on("end", () => {
      if (rejected) return;
      let body;
      try {
        body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
      } catch {
        reject(new HttpError(400, "bad_json", "The body is not valid JSON"));
        return;
      }
      if (isObject(body)) resolve(body);
      else reject(new HttpError(400, "bad_json", "The body must be a JSON object"));
    });
  });
}

function buildRoutes(host) {
  return {
    "GET /api/health": () => ({ ok: true }),
    "GET /api/state": () => host.snapshot(),
    "GET /api/status": () => host.status(),
    "GET /api/history": (_, query) => host.history(query),
    "POST /api/power": (body) => host.power(body),
    "POST /api/will": (body) => host.will(body),
    "POST /api/say": (body) => host.say(body),
    "POST /api/attend": (body) => host.attend(body),
    "POST /api/god/chat": (body) => host.rivalChat(body),
    "POST /api/god/settings": (body) => host.rivalSettings(body),
    "POST /api/budget": (body) => host.setBudget(body),
    "POST /api/sim": (body) => host.setSim(body),
    "POST /api/reset": (body) => host.reset(body),
    "POST /api/avatar": (body) => host.avatar(body),
  };
}

export function createHttpServer({ host, publicDir, sharedDir, threeDir, allowedHosts, log = console }) {
  const guard = createGuard({ allowedHosts });
  const serveStatic = createStatic({ publicDir, sharedDir, threeDir });
  const routes = buildRoutes(host);
  const paths = new Set(Object.keys(routes).map((key) => key.split(" ")[1]));

  async function handleApi(req, url) {
    if (req.method === "GET" && url.pathname.startsWith("/api/citizen/")) {
      let id;
      try {
        id = decodeURIComponent(url.pathname.slice("/api/citizen/".length));
      } catch {
        throw new HttpError(400, "bad_request", "Malformed citizen id");
      }
      return host.citizen(id);
    }
    const route = routes[`${req.method} ${url.pathname}`];
    if (!route) {
      if (paths.has(url.pathname)) throw new HttpError(405, "method_not_allowed", `${req.method} is not supported here`);
      throw new HttpError(404, "not_found", `No such endpoint: ${url.pathname}`);
    }
    return route(req.method === "POST" ? await readBody(req) : {}, url.searchParams);
  }

  async function handle(req, res) {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
    if (!guard.hostAllowed(req)) {
      throw new HttpError(403, "bad_host", "Unknown Host header. Add it to ALLOWED_HOSTS to serve the village under that name.");
    }
    const url = new URL(req.url, "http://village");
    const isWrite = req.method !== "GET" && req.method !== "HEAD";
    if (isWrite && !guard.originAllowed(req)) {
      throw new HttpError(403, "cross_origin", "Cross-origin writes are not allowed");
    }
    if (url.pathname.startsWith("/api/")) {
      sendJson(res, 200, await handleApi(req, url));
      return;
    }
    if (isWrite) throw new HttpError(405, "method_not_allowed", "Only GET is supported here");
    if (!(await serveStatic(req, res, url.pathname))) {
      throw new HttpError(404, "not_found", `Nothing lives at ${url.pathname}`);
    }
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch((error) => {
      if (error instanceof HttpError) {
        if (error.status === 413) res.setHeader("connection", "close");
        sendJson(res, error.status, { ok: false, error: error.code, message: error.message });
        return;
      }
      if (error?.code === "ERR_INVALID_URL") {
        sendJson(res, 400, { ok: false, error: "bad_request", message: "Malformed URL" });
        return;
      }
      log.error(`[http] ${req.method} ${req.url}: ${error?.stack || error}`);
      sendJson(res, 500, { ok: false, error: "internal", message: "Something broke on the server. The village keeps running." });
    });
  });
  server.requestTimeout = 30000;
  server.headersTimeout = 10000;
  server.on("clientError", (error, socket) => {
    if (error.code === "ERR_HTTP_REQUEST_TIMEOUT") socket.destroy();
    else if (socket.writable) socket.end("HTTP/1.1 400 Bad Request\r\nconnection: close\r\n\r\n");
    else socket.destroy();
  });
  return { server, guard };
}
