export const ENDPOINTS = {
  opencode: "https://opencode.ai/inference/go",
  vercel: "https://ai-gateway.vercel.sh",
};

const PATHS = {
  opencode: {
    chat: () => "/openai/v1/chat/completions",
    responses: () => "/openai/v1/responses",
    messages: () => "/anthropic/v1/messages",
    google: (id) => `/google/v1beta/models/${encodeURIComponent(id)}:generateContent`,
  },
  vercel: { chat: () => "/v1/chat/completions" },
};

const LIST_PATHS = { opencode: "/v1/models", vercel: "/v1/models" };

const joinText = (parts) => parts.filter((part) => typeof part === "string").join("").trim();
const list = (value) => (Array.isArray(value) ? value : []);
const count = (value) => (Number.isFinite(value) && value > 0 ? value : 0);

const bodies = {
  chat(model, { system, user, limit, plain }) {
    const body = {
      model: model.remoteId,
      max_tokens: limit,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    };
    if (plain) return body;
    if (model.effort) {
      if (model.provider === "vercel") body.reasoning = { effort: model.effort };
      else body.reasoning_effort = model.effort;
    }
    if (model.thinking) body.thinking = { type: model.thinking };
    return body;
  },
  responses(model, { system, user, limit, plain }) {
    const body = { model: model.remoteId, instructions: system, input: user, max_output_tokens: limit };
    if (plain) return body;
    body.store = false;
    if (model.effort) body.reasoning = { effort: model.effort };
    return body;
  },
  messages(model, { system, user, limit, plain }) {
    const body = { model: model.remoteId, system, max_tokens: limit, messages: [{ role: "user", content: user }] };
    if (plain) return body;
    if (model.thinking) body.thinking = { type: model.thinking };
    if (model.effort) body.output_config = { effort: model.effort };
    return body;
  },
  google(model, { system, user, limit, plain }) {
    const generationConfig = { maxOutputTokens: limit };
    if (model.effort && !plain) generationConfig.thinkingConfig = { thinkingLevel: model.effort };
    return {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig,
    };
  },
};

const readers = {
  chat(data) {
    const choice = list(data.choices)[0];
    const content = choice?.message?.content;
    const text = Array.isArray(content) ? joinText(content.map((part) => part?.text)) : joinText([content]);
    return {
      text,
      truncated: choice?.finish_reason === "length",
      usage: { in: count(data.usage?.prompt_tokens), out: count(data.usage?.completion_tokens) },
    };
  },
  responses(data) {
    const parts = list(data.output)
      .filter((item) => item?.type === "message")
      .flatMap((item) => list(item.content))
      .filter((part) => part?.type === "output_text")
      .map((part) => part.text);
    return {
      text: joinText(parts) || joinText([data.output_text]),
      truncated: data.status === "incomplete",
      usage: { in: count(data.usage?.input_tokens), out: count(data.usage?.output_tokens) },
    };
  },
  messages(data) {
    const usage = data.usage ?? {};
    return {
      text: joinText(list(data.content).filter((block) => block?.type === "text").map((block) => block.text)),
      truncated: data.stop_reason === "max_tokens",
      usage: {
        in: count(usage.input_tokens) + count(usage.cache_read_input_tokens) + count(usage.cache_creation_input_tokens),
        out: count(usage.output_tokens),
      },
    };
  },
  google(data) {
    const candidate = list(data.candidates)[0];
    const usage = data.usageMetadata ?? {};
    return {
      text: joinText(list(candidate?.content?.parts).filter((part) => !part?.thought).map((part) => part?.text)),
      truncated: candidate?.finishReason === "MAX_TOKENS",
      usage: {
        in: count(usage.promptTokenCount),
        out: count(usage.candidatesTokenCount) + count(usage.thoughtsTokenCount),
      },
    };
  },
};

export function authHeaders(provider, key, wire = "chat") {
  const headers = { authorization: `Bearer ${key}` };
  if (provider === "opencode" && wire === "messages") headers["x-api-key"] = key;
  if (provider === "opencode" && wire === "google") headers["x-goog-api-key"] = key;
  return headers;
}

export function buildRequest(model, { system, user, limit, key, sessionId, base, plain = false }) {
  const headers = { "content-type": "application/json", ...authHeaders(model.provider, key, model.wire) };
  if (model.provider === "opencode") headers["x-opencode-session"] = sessionId;
  if (model.wire === "messages") headers["anthropic-version"] = "2023-06-01";
  return {
    url: base + PATHS[model.provider][model.wire](model.remoteId),
    headers,
    body: bodies[model.wire](model, { system, user, limit, plain }),
  };
}

export function parseResponse(wire, data) {
  if (!data || typeof data !== "object") return { text: "", truncated: false, usage: { in: 0, out: 0 } };
  return readers[wire](data);
}

export function modelListUrl(provider, base) {
  return base + LIST_PATHS[provider];
}
