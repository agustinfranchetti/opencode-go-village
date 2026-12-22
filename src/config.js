import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { inspect, parseEnv } from "node:util";

const PROVIDER_MODES = ["auto", "opencode", "vercel", "both"];
const LANGUAGES = ["es", "en"];
const PLACEHOLDER = /x{6,}|your[-_ ]?key|changeme/i;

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
    const value = env[name]?.trim();
    if (value && !PLACEHOLDER.test(value)) return value;
  }
  return null;
}

function hideWhenPrinted(keys) {
  const summary = () => Object.fromEntries(Object.entries(keys).map(([provider, key]) => [provider, key ? "[set]" : null]));
  Object.defineProperty(keys, "toJSON", { value: summary });
  Object.defineProperty(keys, inspect.custom, { value: summary });
  return keys;
}

function readChoice(env, name, choices, fallback, warnings) {
  const value = env[name]?.trim().toLowerCase();
  if (!value) return fallback;
  if (choices.includes(value)) return value;
  warnings.push(`${name}="${value}" is not one of ${choices.join(", ")}; using ${fallback}.`);
  return fallback;
}

function readNumber(env, name, { min, max, fallback, integer = false }, warnings) {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
    warnings.push(`${name}="${raw}" must be ${integer ? "an integer" : "a number"} from ${min} to ${max}; using ${fallback ?? "the default"}.`);
    return fallback;
  }
  return value;
}

function readLanguage(env) {
  const value = env.LANGUAGE?.trim().toLowerCase().slice(0, 2);
  return LANGUAGES.includes(value) ? value : "es";
}

function selectProviders(mode, keys, warnings) {
  const wanted = mode === "auto" || mode === "both" ? ["opencode", "vercel"] : [mode];
  const available = wanted.filter((provider) => keys[provider]);
  if (mode !== "auto") {
    for (const provider of wanted) {
      if (!keys[provider]) warnings.push(`MODEL_PROVIDER=${mode} but there is no key for ${provider}.`);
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
  const keys = {
    opencode: readKey(values, ["OPENCODE_API_KEY", "OPENCODE_GO_API_KEY"]),
    vercel: readKey(values, ["AI_GATEWAY_API_KEY"]),
  };
  const demo = /^(1|true|yes|on)$/i.test(values.DEMO?.trim() ?? "");
  const provider = readChoice(values, "MODEL_PROVIDER", PROVIDER_MODES, "auto", warnings);
  const providers = demo ? [] : selectProviders(provider, keys, warnings);
  const instances = readNumber(values, "INSTANCES_PER_MODEL", { min: 1, max: 6, fallback: null, integer: true }, warnings);
  const mock = providers.length === 0;
  if (mock) {
    warnings.push(
      demo
        ? "DEMO is on: villagers use the built-in offline mind and no model is called."
        : "No usable API key found: villagers use the built-in offline mind. Set OPENCODE_API_KEY or AI_GATEWAY_API_KEY to give them real models.",
    );
  }

  return {
    provider,
    keys: hideWhenPrinted(keys),
    providers,
    mock,
    demo,
    instancesPerModel: { opencode: instances ?? 1, vercel: instances ?? 3 },
    models: (values.MODELS ?? "").split(",").map((id) => id.trim()).filter(Boolean),
    maxCitizens: readNumber(values, "MAX_CITIZENS", { min: 1, max: 60, fallback: 18, integer: true }, warnings),
    godModel: values.GOD_MODEL?.trim() || null,
    budgetUsdPerHour: readNumber(values, "BUDGET_USD_PER_HOUR", { min: 0, max: 1000, fallback: 0.6 }, warnings),
    language: readLanguage(values),
    seed: values.SEED?.trim() || Math.random().toString(36).slice(2, 10),
    port: readNumber(values, "PORT", { min: 0, max: 65535, fallback: 3000, integer: true }, warnings),
    host: values.HOST?.trim() || "127.0.0.1",
    warnings,
  };
}
