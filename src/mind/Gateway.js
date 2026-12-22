import { randomUUID } from "node:crypto";
import { MODELS, availableModels, modelById } from "./catalog.js";
import { createBudget, priorityOf } from "./Budget.js";
import { ENDPOINTS, authHeaders, buildRequest, modelListUrl, parseResponse } from "./wires.js";
import { createMockGateway } from "./MockGateway.js";

const MINUTE = 60_000;
const CHEAP_TIER = 3;
const HOUR = 60 * MINUTE;
const FLEXIBLE = new Set(["will", "converse", "god"]);
const TIMEOUTS = { talk: 14_000, converse: 25_000, will: 25_000, whisper: 25_000, reply: 25_000, god: 45_000, plan: 40_000, check: 45_000 };
const RETRIES = { talk: 1, converse: 1, will: 1, check: 1 };
const RETRYABLE = new Set(["timeout", "network", "server", "garbage", "empty", "rate_limit"]);
const OUT_OF_CREDIT = /credit|balance|billing|insufficient|quota|token.?pass|payment|subscription/i;
const USAGE_LIMIT = /usage.?limit|usage cap|quota|(hourly|daily|weekly|monthly|plan|spending|subscription|account).{0,12}limit/i;
const ONE_MODEL_LIMIT = /rate.?limit|per.?(sec|min)|\b[rt]pm\b/i;
const BAD_KEY = /(invalid|incorrect|wrong|missing|expired|revoked|disabled|no).{0,24}(api.?key|token|credential)|(api.?key|credential).{0,24}(invalid|incorrect|not valid|missing|expired|revoked|disabled|not found)|unauthenticated|authentication.?(error|failed|required)/i;
const REJECTS_THINKING = /reason|think|effort|output_config/i;
const UNKNOWN_MODEL = /model.*(not found|not exist|unknown|invalid|not supported|unsupported|retired|deprecated)|(unknown|invalid|unsupported) model|no such model/i;

export const SERVICE = { opencode: "OpenCode Go", vercel: "Vercel AI Gateway" };

const WORDS = {
  es: {
    auth: (service, key) => `${service} no aceptó tu ${key}. Copiala de nuevo en .env, sin espacios ni comillas, y volvé a iniciar`,
    credit: (service, detail) => `${service} dice que no te queda crédito: ${detail}`,
    pass: "se agotó el Token Pass",
    passWindow: "se agotó el cupo de estas horas del Token Pass",
    noCredit: "no queda crédito en Vercel AI Gateway",
    paying: "Se agotó el Token Pass y las llamadas a Vercel ahora gastan tu crédito pago. Para evitarlo, usá una clave creada solo para el Token Pass",
    denied: (detail) => `esta clave no puede usar este modelo: ${detail}`,
    unknown: (detail) => `este modelo ya no existe o cambió de nombre: ${detail}`,
    rateLimit: (detail) => `demasiados pedidos seguidos: ${detail}`,
    server: (status, detail) => `falló el servicio (${status}): ${detail}`,
    rejected: (status, detail) => `no aceptó el pedido (${status}): ${detail}`,
    timeout: (seconds) => `no contestó en ${seconds} s`,
    network: (detail) => `no hay conexión con el servicio: ${detail}`,
    garbage: "el servicio devolvió algo que no es JSON",
    allThinking: "gastó todo su espacio en razonar y no contestó",
    noText: "contestó sin texto",
    missing: "el servicio ya no lo ofrece",
    unconfigured: "no está configurado",
    probing: "esperando una prueba para ver si volvió",
    budget: "se llegó al límite de gasto por hora",
    pacing: "se está cuidando el gasto",
    noDetail: "sin detalles",
    paused: (service, minutes, reason) => `[mente] ${service} en pausa por ${minutes} min: ${reason}`,
    gone: (service, ids) => `[mente] ${service} ya no ofrece: ${ids}. Sus aldeanos usan otro modelo`,
    unread: (service, detail) => `[mente] No pude leer la lista de modelos de ${service} (${detail}). Sigo con la lista incluida`,
    strange: (service) => `[mente] La lista de modelos de ${service} no incluye ninguno de los conocidos. La ignoro y pruebo igual`,
  },
  en: {
    auth: (service, key) => `${service} did not accept your ${key}. Copy it again into .env, without spaces or quotes, and restart`,
    credit: (service, detail) => `${service} says you are out of credit: ${detail}`,
    pass: "the Token Pass is used up",
    passWindow: "the Token Pass window is used up",
    noCredit: "no AI Gateway credit left",
    paying: "The Token Pass is used up and Vercel calls now spend your paid credit. To prevent that, use a key scoped to the Token Pass",
    denied: (detail) => `this key cannot use this model: ${detail}`,
    unknown: (detail) => `this model is gone or was renamed: ${detail}`,
    rateLimit: (detail) => `too many requests in a row: ${detail}`,
    server: (status, detail) => `the service failed (${status}): ${detail}`,
    rejected: (status, detail) => `rejected the request (${status}): ${detail}`,
    timeout: (seconds) => `no answer in ${seconds} s`,
    network: (detail) => `cannot reach the service: ${detail}`,
    garbage: "the provider returned something that is not JSON",
    allThinking: "spent all its tokens thinking",
    noText: "returned no text",
    missing: "not offered by the provider",
    unconfigured: "not configured",
    probing: "waiting for a recovery check",
    budget: "the hourly spending cap was reached",
    pacing: "spending is being paced",
    noDetail: "no details",
    paused: (service, minutes, reason) => `[mind] ${service} paused for ${minutes} min: ${reason}`,
    gone: (service, ids) => `[mind] ${service} no longer offers: ${ids}. Their villagers use another model`,
    unread: (service, detail) => `[mind] could not read the ${service} model list (${detail}); using the built-in list`,
    strange: (service) => `[mind] the ${service} model list has none of the known models; ignoring it and trying anyway`,
  },
};

export class GatewayError extends Error {
  constructor(kind, message, details = {}) {
    super(message);
    this.name = "GatewayError";
    this.kind = kind;
    Object.assign(this, details);
  }
}

const SENDABLE = /^[\x21-\x7e]+$/;
const sentence = (text) => (/[.!?…]$/.test(text) ? text : `${text}.`);
const estimateTokens = (chars, charsPerToken) => Math.ceil(chars / charsPerToken);
const roughly = (ms) => Math.ceil(ms / 10_000) * 10_000;
const ewma = (previous, value) => (previous === null ? value : previous * 0.75 + value * 0.25);
const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function parseRetryAfter(value, now) {
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - now) : null;
}

function createSlots({ total, reservedForPlayer, perModel }) {
  const active = new Map();
  const waiting = [];
  let running = 0;

  const fits = ({ modelId, priority }) =>
    running < (priority === 0 ? total : total - reservedForPlayer) &&
    (active.get(modelId) ?? 0) < (priority === 0 ? perModel + 1 : perModel);

  function take(request) {
    running++;
    active.set(request.modelId, (active.get(request.modelId) ?? 0) + 1);
  }

  function pump() {
    for (let i = 0; i < waiting.length; ) {
      if (!fits(waiting[i])) {
        i++;
        continue;
      }
      const [request] = waiting.splice(i, 1);
      take(request);
      request.resolve();
    }
  }

  return {
    acquire(modelId, priority) {
      const request = { modelId, priority };
      if (fits(request)) {
        take(request);
        return Promise.resolve();
      }
      return new Promise((resolve) => {
        request.resolve = resolve;
        const at = waiting.findIndex((other) => other.priority > priority);
        waiting.splice(at < 0 ? waiting.length : at, 0, request);
      });
    },
    release(modelId) {
      running--;
      active.set(modelId, active.get(modelId) - 1);
      pump();
    },
    activeFor: (modelId) => active.get(modelId) ?? 0,
    running: () => running,
    queued: () => waiting.length,
  };
}

export function createGateway(config, options = {}) {
  if (config.mock) return createMockGateway(config, options);

  const {
    fetch: request = globalThis.fetch,
    now = Date.now,
    sleep = defaultSleep,
    random = Math.random,
    endpoints = config.endpoints ?? ENDPOINTS,
    log = console,
    autoStart = true,
    creditPollMs = 5 * MINUTE,
    timers: clock = globalThis,
  } = options;

  const words = WORDS[config.language] ?? WORDS.es;
  const keyName = (provider) => config.keyNames?.[provider] ?? (provider === "vercel" ? "AI_GATEWAY_API_KEY" : "OPENCODE_API_KEY");
  const badKey = (provider, status) => new GatewayError("auth", words.auth(SERVICE[provider], keyName(provider)), { status });
  const demandKey = (provider) => {
    if (!SENDABLE.test(config.keys[provider] ?? "")) throw badKey(provider);
  };
  let budget = options.budget ?? createBudget({ usdPerHour: config.budgetUsdPerHour, now });
  const sessionBase = options.sessionId ?? `village-${randomUUID()}`;
  const slots = createSlots({ total: 8, reservedForPlayer: 2, perModel: 2 });
  const listeners = new Set();
  const pool = availableModels(config);
  const modelStates = new Map();
  const providerStates = new Map(
    config.providers.map((provider) => [provider, { pausedUntil: 0, pauseKind: null, reason: null, pauses: 0, credits: null, listed: null }]),
  );
  const timers = [];

  function stateOf(modelId) {
    if (!modelStates.has(modelId)) {
      modelStates.set(modelId, {
        failures: 0, benches: 0, benchedUntil: 0, reason: null, trouble: null, missing: false, plain: false, boost: 1,
        calls: 0, errors: 0, costUsd: 0, tokensIn: 0, tokensOut: 0, avgMs: null, avgOut: null, lastError: null,
      });
    }
    return modelStates.get(modelId);
  }

  function announce(modelId, state, reason) {
    for (const listener of listeners) listener({ modelId, state, reason });
  }

  function redact(text) {
    let clean = String(text);
    for (const key of Object.values(config.keys)) if (key) clean = clean.split(key).join("[key]");
    return clean.replace(/\s+/g, " ").slice(0, 240);
  }

  function costOf(model, tokensIn, tokensOut) {
    return (tokensIn * model.price.in + tokensOut * model.price.out) / 1e6;
  }

  function limitFor(model, maxTokens) {
    return Math.round(maxTokens + model.headroom * stateOf(model.id).boost);
  }

  function estimate(model, { chars = 4200, maxTokens = 320 } = {}) {
    const state = stateOf(model.id);
    const typicalOut = state.avgOut ?? maxTokens * 0.5 + model.headroom * 0.4;
    return {
      expected: costOf(model, estimateTokens(chars, 3.6), typicalOut),
      worst: costOf(model, estimateTokens(chars, 2.4), limitFor(model, maxTokens)),
    };
  }

  function bench(modelId, ms, reason, trouble) {
    const state = stateOf(modelId);
    const wasUp = state.benchedUntil <= now();
    state.benchedUntil = now() + ms;
    state.benches++;
    state.reason = reason;
    state.trouble = trouble;
    if (wasUp) announce(modelId, "benched", reason);
  }

  function pauseProvider(provider, kind, reason, ms) {
    const state = providerStates.get(provider);
    const wasUp = state.pausedUntil <= now();
    state.pauses++;
    state.pausedUntil = now() + ms;
    state.pauseKind = kind;
    state.reason = reason;
    if (!wasUp) return;
    log.warn(words.paused(SERVICE[provider], Math.max(1, Math.round(ms / MINUTE)), reason));
    for (const model of pool) if (model.provider === provider) announce(model.id, "paused", reason);
  }

  function resumeProvider(provider) {
    const state = providerStates.get(provider);
    if (!state.pauseKind) return;
    Object.assign(state, { pausedUntil: 0, pauseKind: null, reason: null, pauses: 0 });
    for (const model of pool) if (model.provider === provider) announce(model.id, "ok", null);
  }

  function unavailableReason(model) {
    if (!model || !providerStates.has(model.provider)) return words.unconfigured;
    const provider = providerStates.get(model.provider);
    const state = stateOf(model.id);
    if (state.missing) return words.missing;
    if (provider.pausedUntil > now()) return provider.reason;
    if (state.benchedUntil > now()) return state.reason;
    const probing = state.failures >= 3 || provider.pauseKind;
    if (probing && slots.activeFor(model.id) > 0) return words.probing;
    return null;
  }

  function errorDetail(text) {
    let detail = text;
    try {
      const data = JSON.parse(text);
      const error = data.error ?? data;
      detail = typeof error === "string" ? error : error.message ?? data.message ?? text;
    } catch {
      detail = String(text).replace(/<[^>]*>/g, " ");
    }
    return redact(detail).trim() || words.noDetail;
  }

  function classify(status, text, model) {
    const detail = errorDetail(text);
    const service = SERVICE[model.provider];
    if (status === 401) return badKey(model.provider, status);
    if (status === 402) return new GatewayError("credit", words.credit(service, detail), { status });
    if (status === 403) {
      const wholeProvider = OUT_OF_CREDIT.test(text) && (model.provider !== "vercel" || model.tokenPass);
      if (wholeProvider) return new GatewayError("credit", words.credit(service, detail), { status });
      return BAD_KEY.test(text) ? badKey(model.provider, status) : new GatewayError("forbidden", words.denied(detail), { status });
    }
    if (status === 404 || ([400, 410, 422].includes(status) && UNKNOWN_MODEL.test(text))) return new GatewayError("missing", words.unknown(detail), { status });
    if (status === 400 && BAD_KEY.test(text)) return badKey(model.provider, status);
    if (status === 429) return new GatewayError("rate_limit", words.rateLimit(detail), { status, usageLimit: USAGE_LIMIT.test(detail) && !ONE_MODEL_LIMIT.test(detail) });
    if (status === 408 || status >= 500) return new GatewayError("server", words.server(status, detail), { status });
    return new GatewayError("rejected", words.rejected(status, detail), { status, aboutThinking: REJECTS_THINKING.test(text) });
  }

  async function send(model, { system, user, maxTokens, sessionId, timeoutMs }) {
    demandKey(model.provider);
    const built = buildRequest(model, {
      system, user, sessionId,
      limit: limitFor(model, maxTokens),
      key: config.keys[model.provider],
      base: endpoints[model.provider],
      plain: stateOf(model.id).plain,
    });
    const controller = new AbortController();
    const timer = clock.setTimeout(() => controller.abort(), timeoutMs);
    const cut = new Promise((_, reject) => controller.signal.addEventListener("abort", () => reject(controller.signal.reason), { once: true }));
    let response;
    let text;
    try {
      const sending = request(built.url, {
        method: "POST",
        headers: built.headers,
        body: JSON.stringify(built.body),
        signal: controller.signal,
        redirect: "error",
      });
      response = await Promise.race([sending, cut]);
      text = await Promise.race([response.text(), cut]);
    } catch (error) {
      if (controller.signal.aborted) throw new GatewayError("timeout", words.timeout(Math.round(timeoutMs / 1000)));
      throw new GatewayError("network", words.network(redact(error.cause?.code ?? error.message)));
    } finally {
      clock.clearTimeout(timer);
    }
    if (!response.ok) {
      const error = classify(response.status, text, model);
      error.retryAfterMs = parseRetryAfter(response.headers.get("retry-after"), now());
      throw error;
    }
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new GatewayError("garbage", words.garbage, { mayHaveCost: true });
    }
    if (data?.error) throw classify(Number(data.error.code) || 500, JSON.stringify(data.error), model);
    return parseResponse(model.wire, data);
  }

  function settleCost(model, reservation, expected, outcome) {
    const { usage, failure } = outcome;
    let cost = 0;
    if (usage && usage.in + usage.out > 0) cost = costOf(model, usage.in, usage.out);
    else if (usage || failure?.kind === "timeout" || failure?.mayHaveCost) cost = expected;
    budget.settle(reservation, cost);
    stateOf(model.id).costUsd += cost;
    return cost;
  }

  function recordSuccess(model, result, ms) {
    const state = stateOf(model.id);
    const recovered = state.failures >= 3 || state.benchedUntil > 0;
    Object.assign(state, { failures: 0, benches: 0, benchedUntil: 0, reason: null, trouble: null, lastError: null });
    state.avgMs = ewma(state.avgMs, ms);
    if (providerStates.get(model.provider).pausedUntil <= now()) resumeProvider(model.provider);
    if (recovered) announce(model.id, "ok", null);
    return result;
  }

  function recordFailure(model, error) {
    const state = stateOf(model.id);
    state.errors++;
    state.lastError = error.message;
    const provider = providerStates.get(model.provider);
    if (error.kind === "auth") return pauseProvider(model.provider, "auth", error.message, 10 * MINUTE);
    if (error.kind === "credit") {
      return pauseProvider(model.provider, "credit", error.message, Math.min(HOUR, 5 * MINUTE * 2 ** Math.min(provider.pauses, 5)));
    }
    if (error.kind === "missing" || error.kind === "forbidden") return bench(model.id, HOUR, error.message, error.kind);
    if (error.kind === "rate_limit" && error.usageLimit) {
      return pauseProvider(model.provider, "limit", error.message, Math.min(6 * HOUR, Math.max(MINUTE, error.retryAfterMs ?? 10 * MINUTE)));
    }
    state.failures++;
    if (error.kind === "rate_limit" && error.retryAfterMs > 0) return bench(model.id, Math.min(HOUR, error.retryAfterMs), error.message, error.kind);
    if (state.failures >= 3) bench(model.id, Math.min(30 * MINUTE, 30_000 * 2 ** Math.min(state.benches, 7)), error.message, error.kind);
  }

  function standIn(modelId, purpose, size) {
    const refusal = unavailableReason(modelById(modelId));
    return refusal && FLEXIBLE.has(purpose) ? pickModel(modelId, purpose, size) ?? modelId : modelId;
  }

  async function chat({ modelId: requested, system = "", user = "", maxTokens = 320, purpose = "plan", session, timeoutMs, retries }) {
    const modelId = standIn(requested, purpose, { chars: system.length + user.length, maxTokens });
    const model = modelById(modelId);
    const refusal = unavailableReason(model);
    if (refusal) throw new GatewayError("unavailable", `${modelId}: ${refusal}`);

    const priority = priorityOf(purpose);
    const attempts = 1 + (retries ?? RETRIES[purpose] ?? 2);
    const patience = timeoutMs ?? (TIMEOUTS[purpose] ?? 40_000) * (model.slow && priority > 0 ? 2.5 : 1);
    const longestWait = priority === 0 ? 1500 : 10_000;
    const state = stateOf(model.id);
    let spent = 0;
    let blamed = null;

    await slots.acquire(model.id, priority);
    try {
      const lateRefusal = state.missing || providerStates.get(model.provider).pausedUntil > now() || state.benchedUntil > now();
      if (lateRefusal) throw new GatewayError("unavailable", `${modelId}: ${unavailableReason(model)}`);

      for (let attempt = 1; ; attempt++) {
        const { expected, worst } = estimate(model, { chars: system.length + user.length, maxTokens });
        const admission = budget.admit({ purpose, expected, worst });
        if (!admission.ok) throw new GatewayError("budget", admission.reason === "pacing" ? words.pacing : words.budget);

        const startedAt = now();
        const sentPlain = state.plain;
        state.calls++;
        let failure;
        try {
          const answer = await send(model, {
            system, user, maxTokens,
            sessionId: session ? `${sessionBase}-${session}` : sessionBase,
            timeoutMs: patience,
          });
          spent += settleCost(model, admission.id, expected, { usage: answer.usage });
          state.tokensIn += answer.usage.in;
          state.tokensOut += answer.usage.out;
          if (answer.usage.out) state.avgOut = ewma(state.avgOut, answer.usage.out);
          if (answer.text) {
            const ms = now() - startedAt;
            return recordSuccess(model, { text: answer.text, usage: answer.usage, costUsd: spent, ms, modelId: model.id }, ms);
          }
          if (answer.truncated) state.boost = Math.min(4, state.boost * 2);
          failure = new GatewayError("empty", answer.truncated ? words.allThinking : words.noText);
        } catch (error) {
          if (!(error instanceof GatewayError)) {
            budget.settle(admission.id, 0);
            throw error;
          }
          failure = error;
          spent += settleCost(model, admission.id, expected, { failure });
        }

        if (failure.kind === "rejected" && !sentPlain) {
          state.plain = true;
          state.boost = Math.max(2, state.boost);
          blamed = failure;
          continue;
        }
        if (failure.kind === "rejected" && blamed && !blamed.aboutThinking) state.plain = false;
        const wait = Math.max(failure.retryAfterMs ?? 0, 400 * 2 ** (attempt - 1) * (0.6 + random() * 0.8));
        const giveUp = attempt >= attempts || !RETRYABLE.has(failure.kind) || failure.usageLimit || wait > longestWait;
        if (giveUp) {
          recordFailure(model, failure);
          failure.costUsd = spent;
          failure.modelId = model.id;
          throw failure;
        }
        await sleep(wait);
      }
    } finally {
      slots.release(model.id);
    }
  }

  function canThink(modelId, purpose = "plan", size = {}) {
    const model = modelById(modelId);
    const refusal = unavailableReason(model);
    if (refusal) return { ok: false, reason: refusal, kind: "unavailable" };
    const cost = estimate(model, size);
    const verdict = budget.check({ purpose, ...cost });
    return verdict.ok ? { ok: true, ...cost } : { ok: false, reason: verdict.reason, kind: "budget", ...cost };
  }

  function pickModel(preferredId, purpose = "plan", size = {}, { exclude = null } = {}) {
    const preferred = preferredId === exclude ? null : modelById(preferredId);
    const { family } = modelById(preferredId) ?? {};
    const hurried = priorityOf(purpose) === 0;
    const isSlow = (model) => model.slow || (stateOf(model.id).avgMs ?? 0) > 11_000;
    const affordable = (model) => budget.canEverAfford({ purpose, worst: estimate(model, size).worst });
    if (preferred && !unavailableReason(preferred) && affordable(preferred) && !(hurried && isSlow(preferred))) return preferred.id;
    const substitutes = pool.filter((model) => model.id !== preferredId && model.id !== exclude && !unavailableReason(model) && affordable(model) && !(hurried && isSlow(model)));
    const score = (model) => estimate(model, size).expected * (model.family === family ? 0.3 : 1) + slots.activeFor(model.id) * 0.0005;
    substitutes.sort((a, b) => score(a) - score(b));
    if (substitutes.length) return substitutes[0].id;
    return preferred && !unavailableReason(preferred) && affordable(preferred) ? preferred.id : null;
  }

  function everydayModel(ownId, purpose, size, turn) {
    const own = modelById(ownId);
    const cost = (model) => estimate(model, size).expected;
    if (!own || cost(own) <= (budget.priceCeiling?.(purpose) ?? Infinity)) return ownId;
    const ready = pool.filter((model) => !model.slow && cost(model) > 0 && !unavailableReason(model));
    if (!ready.length) return ownId;
    const cheapest = Math.min(...ready.map(cost));
    const cheap = ready.filter((model) => cost(model) <= cheapest * CHEAP_TIER);
    if (cost(own) <= cheapest * CHEAP_TIER) return ownId;
    const family = cheap.filter((model) => model.family === own.family);
    const choices = family.length ? family : cheap;
    return choices[turn % choices.length].id;
  }

  async function getJson(provider, url) {
    demandKey(provider);
    const response = await request(url, { headers: authHeaders(provider, config.keys[provider]), redirect: "error", signal: AbortSignal.timeout(15_000) });
    const text = await response.text();
    if (response.status === 401 || (response.status === 403 && BAD_KEY.test(text))) throw badKey(provider, response.status);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return JSON.parse(text);
  }

  function rejectKey(provider, error) {
    if (error.kind === "auth") pauseProvider(provider, "auth", error.message, 10 * MINUTE);
    return error.kind === "auth";
  }

  async function checkProviderModels(provider) {
    const state = providerStates.get(provider);
    try {
      const data = await getJson(provider, modelListUrl(provider, endpoints[provider]));
      const entries = Array.isArray(data) ? data : data.data;
      const ids = new Set((entries ?? []).map((entry) => (typeof entry === "string" ? entry : entry?.id)).filter(Boolean));
      if (!ids.size) throw new Error("0");
      state.listed = ids.size;
      const mine = pool.filter((model) => model.provider === provider);
      const missing = mine.filter((model) => !ids.has(model.remoteId));
      if (missing.length && missing.length === mine.length && mine.length > 2) return void log.warn(words.strange(SERVICE[provider]));
      for (const model of missing) {
        stateOf(model.id).missing = true;
        announce(model.id, "missing", words.missing);
      }
      if (missing.length) log.warn(words.gone(SERVICE[provider], missing.map((model) => model.remoteId).join(", ")));
    } catch (error) {
      if (!rejectKey(provider, error)) log.warn(words.unread(SERVICE[provider], redact(error.cause?.code ?? error.message)));
    }
  }

  async function pollCredits() {
    const state = providerStates.get("vercel");
    if (!state) return;
    try {
      const data = await getJson("vercel", `${endpoints.vercel}/v1/credits`);
      const pass = data.token_pass;
      const window = pass?.window;
      state.credits = {
        balance: Number(data.balance) || 0,
        totalUsed: Number(data.total_used) || 0,
        tokenPass: pass && {
          remaining: Number(pass.remaining) || 0,
          resetsAt: pass.resets_at ?? null,
          window: window && { limit: Number(window.limit) || 0, used: Number(window.used) || 0, resetsAt: window.resets_at ?? null },
        },
      };
      const { balance, tokenPass } = state.credits;
      const windowOpen = !tokenPass?.window || tokenPass.window.used < tokenPass.window.limit;
      const passUsable = Boolean(tokenPass) && tokenPass.remaining > 0 && windowOpen;
      if (balance <= 0 && !passUsable) {
        const reset = tokenPass && !windowOpen ? Date.parse(tokenPass.window.resetsAt) - now() : NaN;
        const reason = !tokenPass ? words.noCredit : tokenPass.remaining > 0 ? words.passWindow : words.pass;
        pauseProvider("vercel", "credit", reason, Number.isFinite(reset) ? Math.min(6 * HOUR, Math.max(MINUTE, reset)) : creditPollMs * 2);
      } else if (state.pauseKind === "credit" && passUsable) {
        resumeProvider("vercel");
      }
      const paying = Boolean(tokenPass) && !passUsable && balance > 0;
      if (paying && !state.paying) log.warn(`[${config.language === "en" ? "mind" : "mente"}] ${words.paying}.`);
      state.paying = paying;
    } catch (error) {
      if (rejectKey("vercel", error)) return;
      state.creditsError = redact(error.message);
    }
  }

  async function start() {
    await Promise.all([...config.providers.map(checkProviderModels), pollCredits()]);
    if (providerStates.has("vercel")) {
      const timer = setInterval(pollCredits, creditPollMs);
      timer.unref?.();
      timers.push(timer);
    }
    return { missing: missing() };
  }

  function headline(providers) {
    const troubled = Object.values(providers).filter((provider) => provider.state === "paused");
    return troubled.length ? troubled.map((provider) => sentence(provider.reason)).join(" ") : providerStates.get("vercel")?.paying ? `${words.paying}.` : null;
  }

  function missing() {
    return new Set(MODELS.filter((model) => modelStates.get(model.id)?.missing).map((model) => model.id));
  }

  function status() {
    const t = now();
    const providers = {};
    for (const [name, state] of providerStates) {
      const paused = state.pausedUntil > t;
      providers[name] = {
        state: paused ? "paused" : "ok",
        reason: paused ? state.reason : null,
        trouble: paused ? state.pauseKind : null,
        retryInMs: paused ? roughly(state.pausedUntil - t) : 0,
        modelsListed: state.listed,
        credits: state.credits,
      };
    }
    const models = pool.map((model) => {
      const state = stateOf(model.id);
      const provider = providers[model.provider];
      const benched = state.benchedUntil > t;
      return {
        modelId: model.id,
        name: model.name,
        provider: model.provider,
        color: model.color,
        price: model.price,
        state: state.missing ? "missing" : provider.state === "paused" ? "paused" : benched ? "benched" : state.calls ? "ok" : "idle",
        reason: state.missing ? words.missing : provider.reason ?? (benched ? state.reason : null),
        trouble: state.missing ? "missing" : provider.trouble ?? (benched ? state.trouble : null),
        retryInMs: Math.max(provider.retryInMs, benched ? roughly(state.benchedUntil - t) : 0),
        thinking: slots.activeFor(model.id),
        calls: state.calls,
        errors: state.errors,
        lastError: state.lastError,
        avgMs: state.avgMs === null ? null : Math.round(state.avgMs),
        tokens: { in: state.tokensIn, out: state.tokensOut },
        costUsd: state.costUsd,
      };
    });
    return {
      mode: "live",
      message: headline(providers),
      providers,
      models,
      budget: budget.status(),
      inFlight: slots.running(),
      queued: slots.queued(),
      calls: models.reduce((sum, model) => sum + model.calls, 0),
      costUsd: models.reduce((sum, model) => sum + model.costUsd, 0),
    };
  }

  const gateway = {
    chat,
    estimate: (modelId, size) => (modelById(modelId) ? estimate(modelById(modelId), size) : { expected: 0, worst: 0 }),
    assignable: () => pool.filter((model) => !stateOf(model.id).missing),
    status,
    canThink,
    pickModel,
    everydayModel,
    missing,
    pollCredits,
    get budget() {
      return budget;
    },
    useBudget(next) {
      budget = next;
    },
    on(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    stop() {
      for (const timer of timers) clearInterval(timer);
    },
  };
  gateway.start = () => (gateway.ready ??= start());
  if (autoStart) gateway.start();
  return gateway;
}
