import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { inspect, parseEnv } from "node:util";

const PROVIDER_MODES = ["auto", "opencode", "vercel", "both"];
const LANGUAGES = ["es", "en"];
const PLACEHOLDER = /x{6,}|your[-_ ]?key|changeme|tu[-_ ]?clave/i;
const KEY_NAMES = { opencode: ["OPENCODE_API_KEY", "OPENCODE_GO_API_KEY"], vercel: ["AI_GATEWAY_API_KEY"] };
const BASE_URLS = {
  opencode: { name: "OPENCODE_BASE_URL", fallback: "https://opencode.ai/inference/go" },
  vercel: { name: "AI_GATEWAY_BASE_URL", fallback: "https://ai-gateway.vercel.sh" },
};

const WORDS = {
  es: {
    choice: (name, value, choices, fallback) => `${name}="${value}" no es una opción (${choices.join(", ")}). Uso ${fallback}.`,
    number: (name, raw, kind, min, max, fallback) => `${name}="${raw}" tiene que ser ${kind === "integer" ? "un entero" : "un número"} de ${min} a ${max}. Uso ${fallback ?? "el valor normal"}.`,
    noKey: (mode, name) => `MODEL_PROVIDER=${mode}, pero falta ${name} en .env.`,
    badUrl: (name, value) => `${name}="${value}" no es una dirección http(s). Uso la oficial.`,
    elsewhere: (name, key, host, open) => `${name} apunta a ${host}: tu ${key} se va a mandar ahí y no al servicio oficial${open ? ", y sin cifrar" : ""}.`,
    demo: "DEMO está activado: los aldeanos usan la mente sin conexión y no se llama a ningún modelo.",
    offline: "No encontré ninguna clave: los aldeanos usan la mente sin conexión. Poné OPENCODE_API_KEY o AI_GATEWAY_API_KEY en .env para darles modelos reales.",
  },
  en: {
    choice: (name, value, choices, fallback) => `${name}="${value}" is not one of ${choices.join(", ")}; using ${fallback}.`,
    number: (name, raw, kind, min, max, fallback) => `${name}="${raw}" must be ${kind === "integer" ? "an integer" : "a number"} from ${min} to ${max}; using ${fallback ?? "the default"}.`,
    noKey: (mode, name) => `MODEL_PROVIDER=${mode} but ${name} is missing from .env.`,
    badUrl: (name, value) => `${name}="${value}" is not an http(s) address; using the official one.`,
    elsewhere: (name, key, host, open) => `${name} points to ${host}: your ${key} will be sent there instead of the official service${open ? ", and without encryption" : ""}.`,
    demo: "DEMO is on: villagers use the built-in offline mind and no model is called.",
    offline: "No usable API key found: villagers use the built-in offline mind. Set OPENCODE_API_KEY or AI_GATEWAY_API_KEY in .env to give them real models.",
  },
};

function readEnvFile(path) {
  try {
    return parseEnv(readFileSync(path, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return {};
    throw error;
  }
}

function readKey(env, names) {
  for (const name of names) {
    const value = env[name]?.trim().replace(/^Bearer\s+/i, "").replace(/^(["'])(.*)\1$/, "$2").trim();
    if (value && !PLACEHOLDER.test(value)) return { name, value };
  }
  return { name: names[0], value: null };
}

const isLocal = (hostname) => hostname === "localhost" || hostname === "[::1]" || /^127\./.test(hostname);

function readBaseUrl(env, { name, fallback }, key, words, warnings) {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const url = URL.canParse(raw) ? new URL(raw) : null;
  if (!url || !["http:", "https:"].includes(url.protocol)) {
    warnings.push(words.badUrl(name, raw));
    return fallback;
  }
  const clean = `${url.origin}${url.pathname}`.replace(/\/+$/, "");
  if (key.value && !isLocal(url.hostname) && url.origin !== new URL(fallback).origin) warnings.push(words.elsewhere(name, key.name, url.host, url.protocol === "http:"));
  return clean;
}

function hideWhenPrinted(keys) {
  const summary = () => Object.fromEntries(Object.entries(keys).map(([provider, key]) => [provider, key ? "[set]" : null]));
  Object.defineProperty(keys, "toJSON", { value: summary });
  Object.defineProperty(keys, inspect.custom, { value: summary });
  return keys;
}

function readChoice(env, name, choices, fallback, words, warnings) {
  const value = env[name]?.trim().toLowerCase();
  if (!value) return fallback;
  if (choices.includes(value)) return value;
  warnings.push(words.choice(name, value, choices, fallback));
  return fallback;
}

function readNumber(env, name, { min, max, fallback, integer = false }, words, warnings) {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
    warnings.push(words.number(name, raw, integer ? "integer" : "number", min, max, fallback));
    return fallback;
  }
  return value;
}

function readLanguage(env) {
  const value = env.LANGUAGE?.trim().toLowerCase().slice(0, 2);
  return LANGUAGES.includes(value) ? value : "es";
}

function selectProviders(mode, keys, words, warnings) {
  const wanted = mode === "auto" || mode === "both" ? ["opencode", "vercel"] : [mode];
  const available = wanted.filter((provider) => keys[provider]);
  if (mode !== "auto") {
    for (const provider of wanted) {
      if (!keys[provider]) warnings.push(words.noKey(mode, KEY_NAMES[provider][0]));
    }
  }
  return available;
}

export function loadConfig({ env = process.env, envFile = resolve(process.cwd(), ".env") } = {}) {
  const values = { ...(envFile ? readEnvFile(envFile) : {}) };
  const isSystemLocale = (name, value) => name === "LANGUAGE" && values.LANGUAGE && /[_:]/.test(value);
  for (const [name, value] of Object.entries(env)) {
    if (value && !isSystemLocale(name, value)) values[name] = value;
  }

  const warnings = [];
  const language = readLanguage(values);
  const words = WORDS[language];
  const found = { opencode: readKey(values, KEY_NAMES.opencode), vercel: readKey(values, KEY_NAMES.vercel) };
  const keys = { opencode: found.opencode.value, vercel: found.vercel.value };
  const demo = /^(1|true|yes|on)$/i.test(values.DEMO?.trim() ?? "");
  const provider = readChoice(values, "MODEL_PROVIDER", PROVIDER_MODES, "auto", words, warnings);
  const providers = demo ? [] : selectProviders(provider, keys, words, warnings);
  const instances = readNumber(values, "INSTANCES_PER_MODEL", { min: 1, max: 6, fallback: null, integer: true }, words, warnings);
  const mock = providers.length === 0;
  const endpoints = Object.fromEntries(Object.entries(BASE_URLS).map(([name, source]) => [name, readBaseUrl(values, source, demo ? { value: null } : found[name], words, warnings)]));
  if (mock) warnings.push(demo ? words.demo : words.offline);

  return {
    provider,
    keys: hideWhenPrinted(keys),
    keyNames: { opencode: found.opencode.name, vercel: found.vercel.name },
    endpoints,
    providers,
    mock,
    demo,
    instancesPerModel: { opencode: instances ?? 1, vercel: instances ?? 3 },
    models: (values.MODELS ?? "").split(",").map((id) => id.trim()).filter(Boolean),
    maxCitizens: readNumber(values, "MAX_CITIZENS", { min: 1, max: 60, fallback: 18, integer: true }, words, warnings),
    godModel: values.GOD_MODEL?.trim() || null,
    budgetUsdPerHour: readNumber(values, "BUDGET_USD_PER_HOUR", { min: 0, max: 1000, fallback: 0.6 }, words, warnings),
    language,
    seed: values.SEED?.trim() || Math.random().toString(36).slice(2, 10),
    port: readNumber(values, "PORT", { min: 0, max: 65535, fallback: 3000, integer: true }, words, warnings),
    host: values.HOST?.trim() || "127.0.0.1",
    allowedHosts: (values.ALLOWED_HOSTS ?? "").split(",").map((name) => name.trim()).filter(Boolean),
    database: values.VILLAGE_DB?.trim() || null,
    warnings,
  };
}
