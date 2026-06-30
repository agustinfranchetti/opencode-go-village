// http.js: serves the static frontend + a small REST API for control/inspection.

import http from "node:http";
import { promises as fs } from "node:fs";
import path from "node:path";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
};

export function createHttpServer({ city, publicDir }) {
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const pathname = url.pathname;

    try {
      if (pathname.startsWith("/api/")) {
        return await handleApi(req, res, pathname, city);
      }
      return await serveStatic(res, pathname, publicDir);
    } catch (e) {
      res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: e.message }));
    }
  });
}

async function handleApi(req, res, pathname, city) {
  if (pathname === "/api/health") return json(res, { ok: true, citizens: city.citizens.length });

  if (pathname === "/api/state") return json(res, city.snapshot());

  const inspectMatch = pathname.match(/^\/api\/citizen\/(.+)$/);
  if (inspectMatch) {
    const detail = city.inspect(decodeURIComponent(inspectMatch[1]));
    if (!detail) return json(res, { error: "not found" }, 404);
    return json(res, detail);
  }

  if (pathname === "/api/place" && req.method === "POST") {
    const body = await readJson(req);
    const detail = city.inspectPlace(Number(body.x), Number(body.y));
    if (!detail) return json(res, { empty: true }, 200);
    return json(res, detail);
  }

  if (pathname === "/api/pause" && req.method === "POST") {
    const body = await readJson(req);
    city.setPaused(!!body.paused);
    return json(res, { ok: true, sim: city.sim });
  }

  if (pathname === "/api/speed" && req.method === "POST") {
    const body = await readJson(req);
    city.setSpeed(body.speed);
    return json(res, { ok: true, sim: city.sim });
  }

  if (pathname === "/api/pray" && req.method === "POST") {
    const body = await readJson(req);
    const content = String(body.content || "").trim();
    if (!content) return json(res, { error: "empty prayer" }, 400);
    const reply = await city.playerPray(content);
    return json(res, { ok: true, reply: reply || "" });
  }

  json(res, { error: "not found" }, 404);
}

async function serveStatic(res, pathname, publicDir) {
  let rel = decodeURIComponent(pathname);
  if (rel === "/" || rel === "") rel = "/index.html";
  // prevent path traversal
  const safe = path.normalize(rel).replace(/^(\.\.[/\\])+/, "");
  const filePath = path.join(publicDir, safe);
  if (!filePath.startsWith(publicDir)) {
    res.writeHead(403);
    return res.end("forbidden");
  }
  try {
    const data = await fs.readFile(filePath);
    res.writeHead(200, { "content-type": MIME[path.extname(filePath)] || "application/octet-stream" });
    res.end(data);
  } catch (e) {
    if (e.code === "ENOENT") {
      res.writeHead(404, { "content-type": "text/plain" });
      return res.end("not found");
    }
    throw e;
  }
}

function json(res, obj, status = 200) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(obj));
}

async function readJson(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  try {
    return JSON.parse(Buffer.concat(chunks).toString() || "{}");
  } catch {
    return {};
  }
}
