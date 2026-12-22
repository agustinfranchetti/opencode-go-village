import { createServer } from "node:http";
import { dice, think } from "./brain.js";
import { OPENCODE, THINKING_TOKENS, VERCEL } from "./shelf.js";

export const TEXT_FAULTS = ["truncated", "fenced", "leaked_reasoning", "ghost_option", "ghost_villager", "wrong_speaker", "wrong_language", "prompt_leak", "assistant", "prose", "empty", "all_thinking"];
export const WIRE_FAULTS = ["rate_limit", "no_credit", "forbidden", "token_pass", "server_error", "gateway_page", "hang", "slow_body", "garbage", "reject_reasoning", "retired", "cut_connection"];

export const ORDINARY_CHAOS = { fenced: 0.05, leaked_reasoning: 0.03, truncated: 0.02, ghost_option: 0.02, ghost_villager: 0.015, wrong_speaker: 0.015, wrong_language: 0.015, prose: 0.01, assistant: 0.008, prompt_leak: 0.004, empty: 0.012, all_thinking: 0.012, rate_limit: 0.015, server_error: 0.01, gateway_page: 0.004, hang: 0.004, garbage: 0.003, cut_connection: 0.004 };

const FIELDS = {
  chat: ["model", "messages", "max_tokens", "max_completion_tokens", "reasoning_effort", "thinking", "stream", "tools", "tool_choice", "response_format", "stop", "user"],
  vercel: ["model", "messages", "max_tokens", "reasoning", "stream", "tools", "tool_choice", "response_format", "stop", "user", "providerOptions"],
  responses: ["model", "input", "instructions", "max_output_tokens", "reasoning", "store", "stream", "tools", "text", "metadata", "previous_response_id"],
  messages: ["model", "messages", "system", "max_tokens", "thinking", "output_config", "stream", "tools", "tool_choice", "metadata", "stop_sequences"],
  google: ["systemInstruction", "contents", "generationConfig", "tools", "safetySettings"],
};

class Refusal extends Error {
  constructor(status, message, { type = "invalid_request_error", headers = {} } = {}) {
    super(message);
    Object.assign(this, { status, type, headers });
  }
}

const refuse = (...args) => {
  throw new Refusal(...args);
};
const countTokens = (text) => Math.max(1, Math.ceil(String(text).length / 3.8));
const textOf = (content) => (typeof content === "string" ? content : Array.isArray(content) ? content.map((part) => part?.text ?? "").join("") : "");

function parseRoute(method, path) {
  const [, service, rest] = /^\/(opencode|vercel)(\/.*)$/.exec(path) ?? [];
  if (!service) return null;
  if (method === "GET" && rest === "/v1/models") return { service, action: "models" };
  if (service === "vercel") {
    if (method === "GET" && rest === "/v1/credits") return { service, action: "credits" };
    return method === "POST" && rest === "/v1/chat/completions" ? { service, action: "infer", wire: "chat" } : null;
  }
  const google = /^\/google\/v1beta\/models\/([^/:]+):generateContent$/.exec(rest);
  if (method !== "POST") return null;
  if (google) return { service, action: "infer", wire: "google", model: decodeURIComponent(google[1]) };
  const wire = { "/openai/v1/chat/completions": "chat", "/openai/v1/responses": "responses", "/anthropic/v1/messages": "messages" }[rest];
  return wire ? { service, action: "infer", wire } : null;
}

function readEffort(service, wire, body) {
  if (wire === "google") return { effort: body.generationConfig?.thinkingConfig?.thinkingLevel ?? null, toggle: null };
  if (wire === "messages") return { effort: body.output_config?.effort ?? null, toggle: body.thinking?.type ?? null };
  if (wire === "responses" || service === "vercel") return { effort: body.reasoning?.effort ?? null, toggle: null };
  return { effort: body.reasoning_effort ?? null, toggle: body.thinking?.type ?? null };
}

function readBody(service, wire, body) {
  if (wire === "google") return { system: textOf(body.systemInstruction?.parts), user: textOf(body.contents?.[0]?.parts), limit: body.generationConfig?.maxOutputTokens };
  if (wire === "responses") return { system: body.instructions ?? "", user: textOf(body.input), limit: body.max_output_tokens };
  if (wire === "messages") return { system: textOf(body.system), user: textOf(body.messages?.[0]?.content), limit: body.max_tokens };
  return { system: textOf(body.messages?.find((message) => message.role === "system")?.content), user: textOf(body.messages?.find((message) => message.role === "user")?.content), limit: body.max_tokens ?? body.max_completion_tokens };
}

function validate({ service, wire }, model, body) {
  const allowed = FIELDS[service === "vercel" ? "vercel" : wire];
  const strange = Object.keys(body).find((key) => !allowed.includes(key));
  if (strange) refuse(400, `Unsupported parameter: '${strange}' is not supported with this model.`);
  const { effort, toggle } = readEffort(service, wire, body);
  if (effort && !model.efforts.includes(effort)) refuse(400, `Invalid value for reasoning effort: '${effort}'. Supported values are: ${model.efforts.join(", ") || "none, this model does not accept reasoning effort"}.`);
  if (toggle && !model.toggle) refuse(400, "Unsupported parameter: 'thinking' is not supported with this model.");
  const { user, limit } = readBody(service, wire, body);
  if (!user) refuse(400, "messages: at least one user message with text is required.");
  if (!Number.isInteger(limit) || limit < 16) refuse(400, "max output tokens must be an integer of at least 16.");
}

function wrap({ service, wire }, model, { text, reasoning, usage, truncated, id }) {
  const created = 1_797_897_600;
  if (wire === "responses") {
    return {
      id: `resp_${id}`, object: "response", created_at: created, model: model.id, status: truncated ? "incomplete" : "completed", incomplete_details: truncated ? { reason: "max_output_tokens" } : null,
      output: [{ id: `rs_${id}`, type: "reasoning", summary: [] }, ...(text ? [{ id: `msg_${id}`, type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text, annotations: [] }] }] : [])],
      usage: { input_tokens: usage.in, output_tokens: usage.out, output_tokens_details: { reasoning_tokens: usage.thinking }, total_tokens: usage.in + usage.out },
    };
  }
  if (wire === "messages") {
    return {
      id: `msg_${id}`, type: "message", role: "assistant", model: model.id, content: [...(reasoning ? [{ type: "thinking", thinking: reasoning, signature: "c2lnbmF0dXJl" }] : []), ...(text ? [{ type: "text", text }] : [])],
      stop_reason: truncated ? "max_tokens" : "end_turn", stop_sequence: null, usage: { input_tokens: usage.in, output_tokens: usage.out, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    };
  }
  if (wire === "google") {
    return {
      candidates: [{ index: 0, content: { role: "model", parts: [...(reasoning ? [{ text: reasoning, thought: true }] : []), ...(text ? [{ text }] : [])] }, finishReason: truncated ? "MAX_TOKENS" : "STOP" }],
      usageMetadata: { promptTokenCount: usage.in, candidatesTokenCount: usage.out - usage.thinking, thoughtsTokenCount: usage.thinking, totalTokenCount: usage.in + usage.out }, modelVersion: model.id,
    };
  }
  const message = { role: "assistant", content: text };
  if (reasoning) message[service === "vercel" ? "reasoning" : "reasoning_content"] = reasoning;
  return {
    id: `chatcmpl-${id}`, object: "chat.completion", created, model: model.id, choices: [{ index: 0, message, finish_reason: truncated ? "length" : "stop", logprobs: null }],
    usage: { prompt_tokens: usage.in, completion_tokens: usage.out, total_tokens: usage.in + usage.out, completion_tokens_details: { reasoning_tokens: usage.thinking } },
  };
}

const FOREIGN = { es: "I think we should go to the lake and see what the others are doing before it gets dark.", en: "Creo que tenemos que ir al lago y ver qué están haciendo los otros antes de que se haga de noche." };
const POLITE = { es: "Como modelo de lenguaje, no puedo tener hambre, pero con gusto te ayudo con lo que necesites.", en: "As an AI language model, I don't get hungry, but I'd be happy to help you with that." };

function spoil(mode, { answer, language, scene, system }) {
  const json = JSON.stringify(answer);
  const withSpeech = (text, extra = {}) => ({ text: JSON.stringify({ ...answer, say: { ...(answer.say && typeof answer.say === "object" ? answer.say : {}), text, ...extra } }) });
  const line = typeof answer.say === "string" ? answer.say : answer.say?.text ?? answer.thought ?? answer.note ?? "…";
  const neighbour = scene?.people.find((person) => person.name !== scene.partner?.name)?.name.split(" ")[0] ?? "Player";
  switch (mode) {
    case "truncated": return { text: json.slice(0, Math.max(12, Math.floor(json.length * 0.62))), truncated: true };
    case "fenced": return { text: `Claro, acá está:\n\`\`\`json\n${JSON.stringify(answer, null, 2)}\n\`\`\`\n` };
    case "leaked_reasoning": return { text: `The villager should answer in character. Maybe {"say":{"text":"draft, not final"}}? No, let me redo it.\n</think>\n${json}` };
    case "ghost_option": return { text: JSON.stringify({ ...answer, do: { n: 97, action: "fly_to_moon" } }) };
    case "ghost_villager": return withSpeech(line, { to: "v93" });
    case "wrong_speaker": return withSpeech(`${neighbour}: ${line}`);
    case "wrong_language": return { ...withSpeech(FOREIGN[language]) };
    case "prompt_leak": return withSpeech(system.split("\n").find((entry) => /JSON/.test(entry)) ?? system.slice(0, 200));
    case "assistant": return withSpeech(POLITE[language]);
    case "prose": return { text: line };
    case "empty": return { text: "" };
    case "all_thinking": return { text: "", truncated: true, thinking: "limit" };
    default: return { text: json };
  }
}

function breakWire(mode, route, model, response) {
  switch (mode) {
    case "rate_limit": return refuse(429, "Rate limit exceeded. Please slow down.", { type: "rate_limit_error", headers: { "retry-after": "2" } });
    case "no_credit": return refuse(402, "Insufficient balance. Add credits to continue.", { type: "CreditsError" });
    case "forbidden": return refuse(403, `Your plan does not include ${model.id}.`, { type: "permission_error" });
    case "token_pass": return refuse(403, "Token Pass budget exceeded. This API key is limited to Token Pass usage.", { type: "insufficient_quota" });
    case "server_error": return refuse(500, "Internal server error", { type: "api_error" });
    case "retired": return refuse(404, `Model ${model.id} not found.`, { type: "ModelError" });
    case "gateway_page":
      response.writeHead(502, { "content-type": "text/html" });
      response.end("<html><head><title>502 Bad Gateway</title></head><body><h1>Bad Gateway</h1></body></html>");
      return true;
    case "garbage":
      response.writeHead(200, { "content-type": "application/json" });
      response.end('{"id":"chatcmpl-1","choices":[{"mess');
      return true;
    case "cut_connection":
      response.destroy();
      return true;
    case "hang": return true;
    default: return false;
  }
}

const REASONING = "They ask me something; I should think about who I am, what I need and who is speaking before I answer.";

export async function startFakeProvider({ port = 0, seed = "fake", keys = { opencode: ["go-test-key"], vercel: ["gw-test-key"] }, chaos = null, delay = 0, credits = {}, hidden = [], tokenPassOnly = false } = {}) {
  const requests = [];
  const plans = [];
  const money = { balance: "5.00", total_used: "0.00", token_pass: { remaining: "20.00", resets_at: "2027-01-22T00:00:00Z", window: { limit: "4.00", used: "0.10", started_at: "2026-12-22T00:00:00Z", resets_at: "2026-12-22T05:00:00Z" } }, ...credits };
  const settings = { chaos, delay, hidden: new Set(hidden), tokenPassOnly, keys };
  const open = new Set();
  let turn = 0;

  function faultFor(entry) {
    const index = plans.findIndex((plan) => plan.left > 0 && plan.match(entry));
    if (index >= 0) {
      plans[index].left--;
      return plans[index].mode;
    }
    if (!settings.chaos) return null;
    let draw = dice(`${seed}:${turn}:${entry.model}`).next();
    return Object.entries(settings.chaos).find(([, rate]) => (draw -= rate) < 0)?.[0] ?? null;
  }

  function authorise(route, headers) {
    const bearer = /^Bearer (.+)$/.exec(headers.authorization ?? "")?.[1];
    if (!bearer) refuse(401, "Missing API key.", { type: "AuthError" });
    if (!settings.keys[route.service]?.includes(bearer)) refuse(401, "Invalid API key.", { type: "AuthError" });
    if (route.action === "infer" && route.service === "opencode" && !headers["x-opencode-session"]) refuse(400, "Missing required header: x-opencode-session", { type: "SessionError" });
  }

  function reply(response, status, body, headers = {}) {
    response.writeHead(status, { "content-type": "application/json", ...headers });
    response.end(JSON.stringify(body));
  }

  async function infer(route, body, request, response) {
    const shelf = route.service === "vercel" ? VERCEL : OPENCODE;
    const id = route.model ?? body.model;
    const model = shelf.get(id);
    if (!model || settings.hidden.has(id)) refuse(404, `Model ${id} not found.`, { type: "ModelError" });
    if (model.wire !== route.wire) refuse(400, `${id} is served on another endpoint.`);
    const { system, user, limit } = readBody(route.service, route.wire, body);
    const entry = { service: route.service, wire: route.wire, model: id, body, headers: request.headers, system, user, session: request.headers["x-opencode-session"] ?? null };
    Object.assign(entry, think({ model: id, system, user, seed: `${seed}:${turn}` }));
    const scripted = settings.script?.(entry);
    if (scripted) entry.answer = scripted;
    entry.name = entry.scene?.name ?? null;
    entry.fault = faultFor(entry);
    requests.push(entry);
    if (requests.length > 5000) requests.splice(0, 1000);
    if (entry.fault === "reject_reasoning" && readEffort(route.service, route.wire, body).effort) refuse(400, "Unsupported parameter: reasoning effort is not supported with this model.");
    validate(route, model, body);
    if (route.service === "vercel" && settings.tokenPassOnly && (!model.pass || Number(money.token_pass?.remaining ?? 0) <= 0)) breakWire("token_pass", route, model, response);
    if (breakWire(entry.fault, route, model, response)) return;

    const { effort, toggle } = readEffort(route.service, route.wire, body);
    const level = effort ?? (toggle === "disabled" ? "off" : model.efforts.length ? model.fallback : "natural");
    const mood = dice(`${seed}:${turn}:thinking`);
    const wanted = Math.round((toggle === "disabled" ? 0 : THINKING_TOKENS[level]) * (0.6 + mood.next() * 0.8));
    let made = spoil(entry.fault, entry);
    if (wanted + countTokens(made.text) > limit) made = wanted >= limit ? { text: "", truncated: true } : { text: made.text.slice(0, Math.floor((limit - wanted) * 3.8)), truncated: true };
    const thinking = made.thinking === "limit" ? limit : Math.min(wanted, limit);
    const usage = { in: countTokens(system) + countTokens(user) + 12, thinking, out: Math.min(limit, thinking + (made.text ? countTokens(made.text) : 0)) };
    entry.usage = usage;
    entry.usd = (usage.in * model.input + usage.out * model.output) / 1e6;
    entry.text = made.text;
    const payload = JSON.stringify(wrap(route, model, { ...made, reasoning: thinking ? REASONING : "", usage, id: `fake${turn.toString(36)}` }));
    const wait = typeof settings.delay === "function" ? settings.delay(entry) : settings.delay;
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    if (response.destroyed) return;
    response.writeHead(200, { "content-type": "application/json" });
    if (entry.fault !== "slow_body") return void response.end(payload);
    response.write(payload.slice(0, 40));
  }

  const server = createServer((request, response) => {
    open.add(response);
    response.on("close", () => open.delete(response));
    let raw = "";
    request.on("data", (chunk) => (raw += chunk));
    request.on("end", async () => {
      const route = parseRoute(request.method, request.url.split("?")[0]);
      turn++;
      try {
        if (!route) refuse(404, "Not found");
        authorise(route, request.headers);
        if (route.action === "models") {
          const shelf = route.service === "vercel" ? VERCEL : OPENCODE;
          return reply(response, 200, { object: "list", data: [...shelf.values()].filter((model) => !settings.hidden.has(model.id)).map((model) => ({ id: model.id, object: "model", created: 1_790_000_000, owned_by: route.service })) });
        }
        if (route.action === "credits") return reply(response, 200, money);
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          refuse(400, "The request body is not valid JSON.");
        }
        await infer(route, body, request, response);
      } catch (error) {
        if (!(error instanceof Refusal)) {
          reply(response, 500, { error: { message: `fake provider bug: ${error.stack}` } });
          provider.bugs.push(error);
          return;
        }
        const detail = { type: error.type, message: error.message };
        reply(response, error.status, route?.wire === "messages" || route?.service === "opencode" ? { type: "error", error: detail } : { error: detail }, error.headers);
      }
    });
  });
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;

  const provider = {
    url,
    env: { OPENCODE_BASE_URL: `${url}/opencode`, AI_GATEWAY_BASE_URL: `${url}/vercel` },
    requests,
    money,
    settings,
    bugs: [],
    fail(match, mode, times = Infinity) {
      const wanted = typeof match === "function" ? match : (entry) => Object.entries(match ?? {}).every(([key, value]) => entry[key] === value);
      plans.push({ match: wanted, mode, left: times });
    },
    calm() {
      plans.length = 0;
    },
    async close() {
      for (const response of open) response.destroy();
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(resolve));
    },
  };
  return provider;
}
