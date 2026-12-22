const opencode = (id, name, family, color, wire, input, output, options = {}) => ({
  id: `opencode:${id}`,
  remoteId: id,
  provider: "opencode",
  wire,
  name,
  family,
  color,
  price: { in: input, out: output },
  effort: null,
  headroom: 1200,
  enabledByDefault: true,
  ...options,
});

const vercel = (id, name, family, color, input, output, options = {}) => ({
  id: `vercel:${id}`,
  remoteId: id,
  provider: "vercel",
  wire: "chat",
  name,
  family,
  color,
  price: { in: input, out: output },
  effort: "low",
  headroom: 1200,
  enabledByDefault: options.tokenPass === true,
  ...options,
});

const LOW = { effort: "low" };
const QUIET = { effort: "none", headroom: 200 };
const THINKING_OFF = { thinking: "disabled", headroom: 400 };
const OFF_BY_DEFAULT = { enabledByDefault: false };

export const MODELS = [
  vercel("zai/glm-5.3-flash", "GLM 5.3 Flash", "GLM", "#a78bfa", 0.15, 0.5, { tokenPass: true }),
  vercel("deepseek/deepseek-v4.1-flash", "DeepSeek V4.1 Flash", "DeepSeek", "#60a5fa", 0.3, 1.2, { tokenPass: true, ...QUIET }),
  vercel("moonshotai/kimi-k3.1-pro", "Kimi K3.1 Pro", "Kimi", "#22d3ee", 2, 10, { tokenPass: true }),
  vercel("amazon/ergo-1.0", "Amazon Ergo", "Amazon", "#fb923c", 1, 3, { tokenPass: true }),
  vercel("zai/glm-5.3", "GLM 5.3", "GLM", "#c084fc", 1.4, 4.4, { tokenPass: true }),
  vercel("moonshotai/kimi-k3", "Kimi K3", "Kimi", "#0ea5e9", 3, 15, { tokenPass: true }),
  vercel("anthropic/claude-haiku-5.5", "Claude Haiku 5.5", "Claude", "#e08a5b", 0.1, 0.5, QUIET),
  vercel("openai/gpt-6-luna", "GPT 6 Luna", "GPT", "#34d399", 0.1, 0.5, QUIET),
  vercel("mistral/mistral-5-flash", "Mistral 5 Flash", "Mistral", "#f97316", 0.21, 0.6),
  vercel("meta/muse-ember-1.1", "Muse Ember 1.1", "Muse", "#f472b6", 0.07, 0.35, { effort: "minimal", headroom: 600 }),
  vercel("google/gemini-3.8-flash", "Gemini 3.8 Flash", "Gemini", "#facc15", 0.75, 3.75),
  vercel("zai/glm-5.4", "GLM 5.4", "GLM", "#8b5cf6", 1.4, 4.4),

  opencode("glm-5.3-flash", "GLM 5.3 Flash", "GLM", "#a78bfa", "chat", 0.15, 0.5, LOW),
  opencode("claude-haiku-5-5", "Claude Haiku 5.5", "Claude", "#e08a5b", "messages", 0.1, 0.5, { ...LOW, ...THINKING_OFF }),
  opencode("gpt-6-luna", "GPT 6 Luna", "GPT", "#34d399", "responses", 0.1, 0.5, QUIET),
  opencode("deepseek-v4.1-flash", "DeepSeek V4.1 Flash", "DeepSeek", "#60a5fa", "chat", 0.15, 0.6, LOW),
  opencode("kimi-k3.1-pro", "Kimi K3.1 Pro", "Kimi", "#22d3ee", "chat", 2, 10, LOW),
  opencode("qwen3.8-flash", "Qwen3.8 Flash", "Qwen", "#4ade80", "messages", 0.15, 0.47, THINKING_OFF),
  opencode("muse-ember-1.1", "Muse Ember 1.1", "Muse", "#f472b6", "responses", 0.07, 0.35, { effort: "minimal", headroom: 600 }),
  opencode("minimax-m3.1-flash", "MiniMax M3.1 Flash", "MiniMax", "#fb7185", "chat", 0.15, 0.6, LOW),
  opencode("grok-4.7", "Grok 4.7", "Grok", "#94a3b8", "responses", 2, 6, LOW),
  opencode("mimo-v2.6-pro", "MiMo V2.6 Pro", "MiMo", "#f59e0b", "chat", 0.435, 0.87, { headroom: 2400 }),
  opencode("hy4-flash", "Hy4 Flash", "Hy", "#2dd4bf", "chat", 0.07, 0.281, QUIET),
  opencode("step-5", "Step 5", "Step", "#a3e635", "chat", 1, 2.7, LOW),
  opencode("longcat-2.5", "LongCat 2.5", "LongCat", "#fdba74", "chat", 0.3, 1.2, THINKING_OFF),
  opencode("gemini-4-argon", "Gemini 4 Argon", "Gemini", "#facc15", "google", 4, 20, LOW),
  opencode("glm-5.4", "GLM 5.4", "GLM", "#8b5cf6", "chat", 1.4, 4.4, LOW),
  opencode("qwen4-max", "Qwen4 Max", "Qwen", "#16a34a", "messages", 1.5, 4.5, THINKING_OFF),
  opencode("minimax-m4", "MiniMax M4", "MiniMax", "#e11d48", "chat", 0.8, 3.1, LOW),
  opencode("deepseek-v4-pro", "DeepSeek V4 Pro", "DeepSeek", "#2563eb", "chat", 0.66, 1.98, { effort: "high", headroom: 3500, slow: true }),
  opencode("gpt-5.6-luna", "GPT 5.6 Luna", "GPT", "#059669", "responses", 0.2, 1.2, QUIET),
  opencode("mimo-v2.6-flash", "MiMo V2.6 Flash", "MiMo", "#fbbf24", "chat", 0.14, 0.28, { headroom: 2400 }),
  opencode("qwen3.7-plus", "Qwen3.7 Plus", "Qwen", "#86efac", "messages", 0.4, 1.6, THINKING_OFF),
  opencode("minimax-m3", "MiniMax M3", "MiniMax", "#fda4af", "messages", 0.3, 1.2, THINKING_OFF),
  opencode("hy4", "Hy4", "Hy", "#0d9488", "chat", 0.834, 2.501, QUIET),
  opencode("glm-5.3", "GLM 5.3", "GLM", "#c084fc", "chat", 1.4, 4.4, LOW),
  opencode("qwen3.8-max", "Qwen3.8 Max", "Qwen", "#22c55e", "messages", 2, 6, THINKING_OFF),
  opencode("subq-savant-1.4-free", "SubQ Savant 1.4", "SubQ", "#d6d3d1", "responses", 0, 0, LOW),
  opencode("kimi-k3", "Kimi K3", "Kimi", "#0ea5e9", "chat", 3, 15, { effort: "max", headroom: 7000, slow: true }),

  opencode("beam-contributor", "Beam Contributor", "Beam", "#e879f9", "chat", 0, 0, { ...LOW, ...OFF_BY_DEFAULT, trainsOnData: true }),
  opencode("iceman-contributor-free", "Iceman Contributor", "Iceman", "#7dd3fc", "chat", 0, 0, { ...OFF_BY_DEFAULT, headroom: 2400, trainsOnData: true }),
  opencode("glm-5.3-fast", "GLM 5.3 Fast", "GLM", "#c084fc", "chat", 2.8, 8.8, { ...LOW, ...OFF_BY_DEFAULT }),
  opencode("kimi-k3.1-pro-fast", "Kimi K3.1 Pro Fast", "Kimi", "#22d3ee", "chat", 4, 20, { ...LOW, ...OFF_BY_DEFAULT }),
  opencode("deepseek-v4.1-flash-fast", "DeepSeek V4.1 Flash Fast", "DeepSeek", "#60a5fa", "chat", 0.3, 1.2, { ...LOW, ...OFF_BY_DEFAULT }),
];

export const MOCK_MODEL = {
  id: "mock:folk",
  remoteId: "folk",
  provider: "mock",
  wire: "local",
  name: "Offline mind",
  family: "Offline",
  color: "#f2c078",
  price: { in: 0, out: 0 },
  effort: null,
  headroom: 0,
  enabledByDefault: true,
};

const MOCK_COLORS = [
  "#e08a5b", "#60a5fa", "#4ade80", "#f472b6", "#facc15", "#a78bfa", "#2dd4bf", "#fb7185", "#94a3b8",
  "#a3e635", "#22d3ee", "#fdba74", "#8b5cf6", "#34d399", "#e11d48", "#f59e0b", "#0ea5e9", "#d6d3d1",
];

const READERS = {
  opencode: ["claude-haiku-5-5", "gpt-6-luna", "glm-5.3-flash", "deepseek-v4.1-flash", "qwen3.8-flash", "minimax-m3.1-flash", "gpt-5.6-luna", "hy4-flash", "muse-ember-1.1", "longcat-2.5"],
  vercel: ["zai/glm-5.3-flash", "deepseek/deepseek-v4.1-flash", "anthropic/claude-haiku-5.5", "openai/gpt-6-luna", "google/gemini-3.8-flash", "mistral/mistral-5-flash", "amazon/ergo-1.0", "zai/glm-5.3"],
};

const byId = new Map([...MODELS, MOCK_MODEL].map((model) => [model.id, model]));

export function modelById(id) {
  return byId.get(id) ?? null;
}

export function resolveModels(reference, providers) {
  if (byId.has(reference)) return [byId.get(reference)];
  return MODELS.filter((model) => model.remoteId === reference && providers.includes(model.provider));
}

const WORDS = {
  es: {
    unknown: (id, near) => `MODELS incluye "${id}", que no existe o no está disponible con tus claves.${near ? ` ¿Quisiste decir ${near}?` : ""}`,
    none: "Ninguno de los modelos pedidos está disponible: uso la lista de siempre.",
    god: (id, near) => `GOD_MODEL="${id}" no está disponible con tus claves.${near ? ` ¿Quisiste decir ${near}?` : ""} Elijo otro.`,
  },
  en: {
    unknown: (id, near) => `MODELS lists "${id}", which does not exist or is not available with your keys.${near ? ` Did you mean ${near}?` : ""}`,
    none: "None of the requested models is available; using the default list.",
    god: (id, near) => `GOD_MODEL="${id}" is not available with your keys.${near ? ` Did you mean ${near}?` : ""} Choosing another.`,
  },
};

const wordsFor = (config) => WORDS[config.language] ?? WORDS.es;
const pairs = (text) => {
  const clean = String(text).toLowerCase().replace(/^(opencode|vercel):/, "").replace(/^.*\//, "").replace(/[^a-z0-9]/g, "");
  return Array.from({ length: Math.max(0, clean.length - 1) }, (_, i) => clean.slice(i, i + 2));
};

export function nearestModel(reference, config, missing = new Set()) {
  const wanted = pairs(reference);
  const likeness = (model) => {
    const own = pairs(model.remoteId);
    const shared = wanted.filter((pair) => own.includes(pair)).length;
    return (2 * shared) / Math.max(1, wanted.length + own.length);
  };
  const [best] = MODELS.filter((model) => config.providers.includes(model.provider) && !missing.has(model.id)).map((model) => ({ model, score: likeness(model) })).sort((a, b) => b.score - a.score);
  return best?.score > 0.45 ? best.model.remoteId : null;
}

export function availableModels(config, { missing = new Set(), warnings = [] } = {}) {
  const usable = (model) => config.providers.includes(model.provider) && !missing.has(model.id);
  if (!config.models.length) return MODELS.filter((model) => model.enabledByDefault && usable(model));

  const selected = [];
  for (const reference of config.models) {
    const matches = resolveModels(reference, config.providers).filter(usable);
    if (!matches.length) warnings.push(wordsFor(config).unknown(reference, nearestModel(reference, config, missing)));
    for (const model of matches) if (!selected.includes(model)) selected.push(model);
  }
  return selected;
}

function spreadInstances(models, instancesPerModel, limit) {
  const remaining = models.map((model, order) => ({ model, order, left: instancesPerModel[model.provider] ?? 1, used: 0 }));
  const nameUse = new Map();
  const picked = [];
  while (picked.length < limit) {
    const candidates = remaining.filter((entry) => entry.left > 0);
    if (!candidates.length) break;
    candidates.sort(
      (a, b) =>
        (nameUse.get(a.model.name) ?? 0) - (nameUse.get(b.model.name) ?? 0) || a.used - b.used || a.order - b.order,
    );
    const next = candidates[0];
    next.left--;
    next.used++;
    nameUse.set(next.model.name, (nameUse.get(next.model.name) ?? 0) + 1);
    picked.push(next.model);
  }
  return picked;
}

function chooseGodModel(config, usable, warnings, missing) {
  if (config.mock) return MOCK_MODEL.id;
  if (config.godModel) {
    const [chosen] = resolveModels(config.godModel, config.providers);
    if (chosen && config.providers.includes(chosen.provider) && !missing.has(chosen.id)) return chosen.id;
    warnings.push(wordsFor(config).god(config.godModel, nearestModel(config.godModel, config, missing)));
  }
  return rankReaders(usable, config.providers)[0]?.id ?? MOCK_MODEL.id;
}

function rankReaders(models, providers = Object.keys(READERS)) {
  const place = (model) => {
    const order = READERS[model.provider]?.indexOf(model.remoteId) ?? -1;
    return order < 0 ? 1000 + (model.slow ? 1000 : 0) + model.price.out : providers.indexOf(model.provider) * 100 + order;
  };
  return [...models].sort((a, b) => place(a) - place(b));
}

export function chooseReader(gateway, first, { purpose = "will", size = {}, after = null } = {}) {
  const fits = (id) => !gateway.pickModel || gateway.pickModel(id, purpose, size) === id;
  const ready = (id) => { const state = gateway.canThink?.(id, purpose, size); return !state || state.ok || state.kind === "budget"; };
  if (!after && ready(first)) return first;
  const failed = modelById(after ?? first);
  const others = rankReaders(gateway.assignable?.() ?? []).filter(({ id }) => id !== after && fits(id));
  if (after && after !== first && ready(first)) return first;
  const elsewhere = (model) => model.provider !== failed?.provider;
  const another = (model) => model.family !== failed?.family;
  const best = after ? others.find((model) => elsewhere(model) && another(model)) ?? others.find(another) ?? others.find(elsewhere) ?? others[0] : others[0];
  return best?.id ?? first;
}

export function buildRoster(config, { missing = new Set() } = {}) {
  const warnings = [];
  let models;
  let readers = [];
  if (config.mock) {
    models = Array.from({ length: config.maxCitizens }, (_, i) => ({ ...MOCK_MODEL, color: MOCK_COLORS[i % MOCK_COLORS.length] }));
  } else {
    let usable = availableModels(config, { missing, warnings });
    if (!usable.length) {
      warnings.push(wordsFor(config).none);
      usable = availableModels({ ...config, models: [] }, { missing });
    }
    readers = usable;
    models = spreadInstances(usable, config.instancesPerModel, config.maxCitizens);
  }
  const godModel = chooseGodModel(config, readers, warnings, missing);
  for (const warning of warnings) if (!config.warnings?.includes(warning)) config.warnings?.push(warning);
  const citizens = models.map((model, i) => ({
    id: `v${i + 1}`,
    modelId: model.id,
    modelName: model.name,
    color: model.color,
  }));
  return { citizens, godModel, warnings };
}
