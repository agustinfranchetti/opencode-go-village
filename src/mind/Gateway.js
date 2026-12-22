import { randomUUID } from "node:crypto";
import { MODELS, availableModels, modelById } from "./catalog.js";
import { createBudget, priorityOf } from "./Budget.js";
import { ENDPOINTS, authHeaders, buildRequest, modelListUrl, parseResponse } from "./wires.js";
import { createMockGateway } from "./MockGateway.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const TIMEOUTS = { talk: 14_000, converse: 25_000, will: 25_000, whisper: 25_000, reply: 25_000, god: 45_000, plan: 40_000, check: 45_000 };
const RETRIES = { talk: 1, converse: 1, will: 1, check: 0 };
const RETRYABLE = new Set(["timeout", "network", "server", "garbage", "empty", "rate_limit"]);
const OUT_OF_CREDIT = /credit|balance|billing|insufficient|quota|token.?pass|payment|subscription/i;
const USAGE_LIMIT = /usage.?limit|quota|limit reached/i;
const REJECTS_THINKING = /reason|think|effort|output_config/i;
const UNKNOWN_MODEL = /model.*(not found|not exist|unknown|invalid|not supported|unsupported|retired|deprecated)|(unknown|invalid|unsupported) model|no such model/i;

export class GatewayError extends Error {
  constructor(kind, message, details = {}) {
    super(message);
    this.name = "GatewayError";
    this.kind = kind;
    Object.assign(this, details);
  }
}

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
    endpoints = ENDPOINTS,
    log = console,
    autoStart = true,
    creditPollMs = 5 * MINUTE,
  } = options;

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
        failures: 0, benches: 0, benchedUntil: 0, reason: null, missing: false, plain: false, boost: 1,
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

  function bench(modelId, ms, reason) {
    const state = stateOf(modelId);
    const wasUp = state.benchedUntil <= now();
    state.benchedUntil = now() + ms;
    state.benches++;
    state.reason = reason;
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
    log.warn(`[mind] ${provider} paused for ${Math.round(ms / MINUTE)} min: ${reason}`);
    for (const model of pool) if (model.provider === provider) announce(model.id, "paused", reason);
  }

  function resumeProvider(provider) {
    const state = providerStates.get(provider);
    if (!state.pauseKind) return;
    Object.assign(state, { pausedUntil: 0, pauseKind: null, reason: null, pauses: 0 });
    for (const model of pool) if (model.provider === provider) announce(model.id, "ok", null);
  }

  function unavailableReason(model) {
    if (!model || !providerStates.has(model.provider)) return "not configured";
    const provider = providerStates.get(model.provider);
    const state = stateOf(model.id);
    if (state.missing) return "not offered by the provider";
    if (provider.pausedUntil > now()) return provider.reason;
    if (state.benchedUntil > now()) return state.reason;
    const probing = state.failures >= 3 || provider.pauseKind;
    if (probing && slots.activeFor(model.id) > 0) return "waiting for a recovery check";
    return null;
  }

  function classify(status, text, model) {
    const detail = redact(text) || "no details";
    if (status === 401) return new GatewayError("auth", `invalid API key for ${model.provider}`, { status });
    if (status === 402) return new GatewayError("credit", `${model.provider} is out of credit: ${detail}`, { status });
    if (status === 403) {
      const wholeProvider = OUT_OF_CREDIT.test(text) && (model.provider !== "vercel" || model.tokenPass);
      return wholeProvider
        ? new GatewayError("credit", `${model.provider} refused for lack of credit: ${detail}`, { status })
        : new GatewayError("forbidden", `access denied: ${detail}`, { status });
    }
    if (status === 404 || (status === 400 && UNKNOWN_MODEL.test(text))) {
      return new GatewayError("missing", `model not available: ${detail}`, { status });
    }
    if (status === 429) return new GatewayError("rate_limit", `rate limited: ${detail}`, { status, usageLimit: USAGE_LIMIT.test(text) });
    if (status === 408 || status >= 500) return new GatewayError("server", `server error ${status}: ${detail}`, { status });
    return new GatewayError("rejected", `rejected with ${status}: ${detail}`, { status, aboutThinking: REJECTS_THINKING.test(text) });
  }

  async function send(model, { system, user, maxTokens, sessionId, timeoutMs }) {
    const built = buildRequest(model, {
      system, user, sessionId,
      limit: limitFor(model, maxTokens),
      key: config.keys[model.provider],
      base: endpoints[model.provider],
      plain: stateOf(model.id).plain,
    });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    let text;
    try {
      response = await request(built.url, {
        method: "POST",
        headers: built.headers,
        body: JSON.stringify(built.body),
        signal: controller.signal,
      });
      text = await response.text();
    } catch (error) {
      if (controller.signal.aborted) throw new GatewayError("timeout", `no answer in ${Math.round(timeoutMs / 1000)} s`);
      throw new GatewayError("network", `network error: ${redact(error.cause?.code ?? error.message)}`);
    } finally {
      clearTimeout(timer);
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
      throw new GatewayError("garbage", "the provider returned something that is not JSON", { mayHaveCost: true });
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
    Object.assign(state, { failures: 0, benches: 0, benchedUntil: 0, reason: null, lastError: null });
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
    if (error.kind === "missing" || error.kind === "forbidden") return bench(model.id, HOUR, error.message);
    if (error.kind === "rate_limit" && error.usageLimit) {
      return pauseProvider(model.provider, "limit", error.message, Math.min(6 * HOUR, Math.max(MINUTE, error.retryAfterMs ?? 10 * MINUTE)));
    }
    state.failures++;
    if (error.kind === "rate_limit" && error.retryAfterMs > 0) return bench(model.id, Math.min(HOUR, error.retryAfterMs), error.message);
    if (state.failures >= 3) bench(model.id, Math.min(30 * MINUTE, 30_000 * 2 ** Math.min(state.benches, 7)), error.message);
  }

  async function chat({ modelId, system = "", user = "", maxTokens = 320, purpose = "plan", session, timeoutMs, retries }) {
    const model = modelById(modelId);
    const refusal = unavailableReason(model);
    if (refusal) throw new GatewayError("unavailable", `${modelId}: ${refusal}`);

    const priority = priorityOf(purpose);
    const attempts = 1 + (retries ?? RETRIES[purpose] ?? 2);
    const patience = timeoutMs ?? (TIMEOUTS[purpose] ?? 40_000) * (model.slow && priority > 0 ? 2.5 : 1);
    const longestWait = priority === 0 ? 1500 : 10_000;
    const state = stateOf(model.id);
    let spent = 0;

    await slots.acquire(model.id, priority);
    try {
      const lateRefusal = state.missing || providerStates.get(model.provider).pausedUntil > now() || state.benchedUntil > now();
      if (lateRefusal) throw new GatewayError("unavailable", `${modelId}: ${unavailableReason(model)}`);

      for (let attempt = 1; ; attempt++) {
        const { expected, worst } = estimate(model, { chars: system.length + user.length, maxTokens });
        const admission = budget.admit({ purpose, expected, worst });
        if (!admission.ok) throw new GatewayError("budget", `over budget (${admission.reason})`);

        const startedAt = now();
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
          failure = new GatewayError("empty", answer.truncated ? "spent all its tokens thinking" : "returned no text");
        } catch (error) {
          if (!(error instanceof GatewayError)) {
            budget.settle(admission.id, 0);
            throw error;
          }
          failure = error;
          spent += settleCost(model, admission.id, expected, { failure });
        }

        if (failure.kind === "rejected" && failure.aboutThinking && !state.plain) {
          state.plain = true;
          continue;
        }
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

  function pickModel(preferredId, purpose = "plan", size = {}) {
    const preferred = modelById(preferredId);
    const hurried = priorityOf(purpose) === 0;
    const isSlow = (model) => model.slow || (stateOf(model.id).avgMs ?? 0) > 11_000;
    const affordable = (model) => budget.canEverAfford({ purpose, worst: estimate(model, size).worst });
    if (preferred && !unavailableReason(preferred) && affordable(preferred) && !(hurried && isSlow(preferred))) return preferred.id;
    const substitutes = pool.filter((model) => model.id !== preferredId && !unavailableReason(model) && affordable(model) && !(hurried && isSlow(model)));
    const score = (model) => estimate(model, size).expected * (model.family === preferred?.family ? 0.3 : 1) + slots.activeFor(model.id) * 0.0005;
    substitutes.sort((a, b) => score(a) - score(b));
    if (substitutes.length) return substitutes[0].id;
    return preferred && !unavailableReason(preferred) && affordable(preferred) ? preferred.id : null;
  }

  async function getJson(url, headers) {
    const response = await request(url, { headers, signal: AbortSignal.timeout(15_000) });
    const text = await response.text();
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return JSON.parse(text);
  }

  async function checkProviderModels(provider) {
    const state = providerStates.get(provider);
    try {
      const data = await getJson(modelListUrl(provider, endpoints[provider]), authHeaders(provider, config.keys[provider]));
      const entries = Array.isArray(data) ? data : data.data;
      const ids = new Set((entries ?? []).map((entry) => (typeof entry === "string" ? entry : entry?.id)).filter(Boolean));
      if (!ids.size) throw new Error("the list is empty");
      state.listed = ids.size;
      const missing = pool.filter((model) => model.provider === provider && !ids.has(model.remoteId));
      for (const model of missing) {
        stateOf(model.id).missing = true;
        announce(model.id, "missing", "not offered by the provider");
      }
      if (missing.length) log.warn(`[mind] ${provider} no longer offers: ${missing.map((model) => model.remoteId).join(", ")}`);
    } catch (error) {
      log.warn(`[mind] could not read the ${provider} model list (${redact(error.message)}); using the built-in catalog`);
    }
  }

  async function pollCredits() {
    const state = providerStates.get("vercel");
    if (!state) return;
    try {
      const data = await getJson(`${endpoints.vercel}/v1/credits`, authHeaders("vercel", config.keys.vercel));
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
        const reason = tokenPass && tokenPass.remaining > 0 ? "the Token Pass window is used up" : "no AI Gateway credit left";
        pauseProvider("vercel", "credit", reason, Number.isFinite(reset) ? Math.min(6 * HOUR, Math.max(MINUTE, reset)) : creditPollMs * 2);
      } else if (state.pauseKind === "credit" && passUsable) {
        resumeProvider("vercel");
      }
    } catch (error) {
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
        reason: state.missing ? "not offered by the provider" : provider.reason ?? (benched ? state.reason : null),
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
      message: null,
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
