import { isIP } from "node:net";
import os from "node:os";

const LOOPBACK_NAMES = new Set(["localhost", "127.0.0.1", "::1"]);

function splitHost(header) {
  if (typeof header !== "string" || !header || /[\s/@\\]/.test(header)) return null;
  try {
    const url = new URL(`http://${header}`);
    return { name: url.hostname.replace(/^\[|\]$/g, "").toLowerCase(), host: url.host.toLowerCase() };
  } catch {
    return null;
  }
}

export function isLoopback(host) {
  return LOOPBACK_NAMES.has(String(host).toLowerCase()) || /^127\./.test(host);
}

export function createGuard({ allowedHosts = [] } = {}) {
  const machine = os.hostname().toLowerCase();
  const allowed = new Set([...LOOPBACK_NAMES, machine, `${machine}.local`, ...allowedHosts.map((h) => h.toLowerCase())]);

  const knownName = (name) => allowed.has(name) || isIP(name) !== 0;

  function hostAllowed(req) {
    const host = splitHost(req.headers.host);
    return Boolean(host && knownName(host.name));
  }

  function originAllowed(req) {
    const site = req.headers["sec-fetch-site"];
    if (site && site !== "same-origin" && site !== "none") return false;
    const origin = req.headers.origin;
    if (origin === undefined) return true;
    let parsed;
    try {
      parsed = new URL(origin);
    } catch {
      return false;
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = splitHost(req.headers.host);
    if (host && parsed.host.toLowerCase() === host.host) return true;
    return allowedHosts.some((h) => h.toLowerCase() === parsed.hostname.toLowerCase());
  }

  return { hostAllowed, originAllowed };
}
