import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";

const gzipAsync = promisify(gzip);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json",
};
const COMPRESSIBLE = new Set([".html", ".js", ".mjs", ".css", ".json", ".svg", ".webmanifest"]);
const SOCKETS = "{sockets}";
const VENDOR_FOLDERS = ["build", "examples/jsm"];

function inlineScriptHashes(html) {
  const hashes = [];
  for (const [, attributes, body] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/\bsrc\s*=/.test(attributes) || !body.trim()) continue;
    hashes.push(`'sha256-${createHash("sha256").update(body).digest("base64")}'`);
  }
  return hashes;
}

function contentPolicy(html) {
  return [
    "default-src 'self'",
    `script-src 'self' ${inlineScriptHashes(html).join(" ")}`.trim(),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self' ${SOCKETS}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export function createStatic({ publicDir, sharedDir, threeDir }) {
  const mounts = [
    { prefix: "/shared/", root: path.resolve(sharedDir), maxAge: 0 },
    { prefix: "/vendor/three/", root: path.resolve(threeDir), maxAge: 3600, folders: VENDOR_FOLDERS },
    { prefix: "/", root: path.resolve(publicDir), maxAge: 0 },
  ];
  const cache = new Map();

  function locate(pathname) {
    let decoded;
    try {
      decoded = decodeURIComponent(pathname);
    } catch {
      return null;
    }
    if (decoded.includes("\0") || decoded.includes("\\")) return null;
    if (decoded === "/") decoded = "/index.html";
    if (decoded.split("/").some((part) => part.startsWith("."))) return null;
    const mount = mounts.find((m) => decoded.startsWith(m.prefix));
    const relative = decoded.slice(mount.prefix.length);
    if (!relative) return null;
    if (mount.folders && !mount.folders.some((folder) => relative.startsWith(`${folder}/`))) return null;
    const file = path.resolve(mount.root, relative);
    if (!file.startsWith(mount.root + path.sep)) return null;
    return { file, maxAge: mount.maxAge };
  }

  async function load(file) {
    const stat = await fs.stat(file);
    if (!stat.isFile()) return null;
    const known = cache.get(file);
    if (known && known.mtimeMs === stat.mtimeMs && known.size === stat.size) return known;
    const body = await fs.readFile(file);
    const ext = path.extname(file).toLowerCase();
    const entry = {
      mtimeMs: stat.mtimeMs,
      size: stat.size,
      body,
      zipped: COMPRESSIBLE.has(ext) && body.length > 1024 ? await gzipAsync(body) : null,
      type: MIME[ext] || "application/octet-stream",
      etag: `"${createHash("sha1").update(body).digest("base64url")}"`,
      policy: ext === ".html" ? contentPolicy(body.toString("utf8")) : null,
    };
    cache.set(file, entry);
    return entry;
  }

  return async function serveStatic(req, res, pathname) {
    const target = locate(pathname);
    if (!target) return false;
    let entry;
    try {
      entry = await load(target.file);
    } catch (error) {
      if (error.code === "ENOENT" || error.code === "ENOTDIR" || error.code === "ENAMETOOLONG") return false;
      throw error;
    }
    if (!entry) return false;
    const headers = {
      "content-type": entry.type,
      "cache-control": target.maxAge ? `public, max-age=${target.maxAge}` : "no-cache",
      etag: entry.etag,
      vary: "accept-encoding",
    };
    if (entry.policy) headers["content-security-policy"] = entry.policy.replace(SOCKETS, `ws://${req.headers.host} wss://${req.headers.host}`);
    if (req.headers["if-none-match"] === entry.etag) {
      res.writeHead(304, headers);
      res.end();
      return true;
    }
    const zipped = entry.zipped && /\bgzip\b/.test(req.headers["accept-encoding"] || "");
    const body = zipped ? entry.zipped : entry.body;
    if (zipped) headers["content-encoding"] = "gzip";
    headers["content-length"] = body.length;
    res.writeHead(200, headers);
    res.end(req.method === "HEAD" ? undefined : body);
    return true;
  };
}
