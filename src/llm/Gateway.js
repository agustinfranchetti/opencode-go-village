// Gateway: calls the OpenCode Go endpoints for a given model.
// Handles two wire formats (OpenAI-style chat/completions + Anthropic-style messages),
// caps output tokens, retries on 429, enforces per-model rate limits and a global
// concurrency cap so many citizens can think at once without hammering the API.

import { endpointUrl } from "./models.js";

const MAX_CONCURRENCY = 6;
const MAX_RETRIES = 3;

// Min gap between calls for the same model, by talk tier. Keeps us under limits.
const TIER_GAP_MS = {
  quiet: 9000,
  moderate: 4000,
  gregarious: 1500,
};

export class Gateway {
  constructor(apiKey) {
    if (!apiKey) throw new Error("OPENCODE_GO_API_KEY is required");
    this.apiKey = apiKey;
    // simple promise-based semaphore for global concurrency
    this._active = 0;
    this._waiters = [];
    this._lastCall = new Map(); // modelId -> timestamp
  }

  async _acquire() {
    if (this._active < MAX_CONCURRENCY) {
      this._active++;
      return;
    }
    await new Promise((resolve) => this._waiters.push(resolve));
    this._active++;
  }

  _release() {
    this._active--;
    const next = this._waiters.shift();
    if (next) next();
  }

  async _respectGap(modelId, gapMs) {
    const last = this._lastCall.get(modelId) || 0;
    const elapsed = Date.now() - last;
    if (elapsed < gapMs) {
      await sleep(gapMs - elapsed);
    }
    this._lastCall.set(modelId, Date.now());
  }

  // Ask a model. Returns the raw text response.
  async chat(model, system, user, { maxTokens = 120, temperature = 0.9 } = {}) {
    const gap = TIER_GAP_MS[model.talkTier] || 4000;
    let lastErr;
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      await this._respectGap(model.id, gap);
      await this._acquire();
      try {
        return await this._callOnce(model, system, user, maxTokens, temperature);
      } catch (err) {
        lastErr = err;
        const retryable = err.status === 429 || err.status >= 500 || err.status === 408;
        if (!retryable || attempt === MAX_RETRIES) throw err;
        const backoff = Math.min(12000, 1500 * 2 ** attempt) + Math.random() * 800;
        await sleep(backoff);
      } finally {
        this._release();
      }
    }
    throw lastErr;
  }

  async _callOnce(model, system, user, maxTokens, temperature) {
    const url = endpointUrl(model.endpoint);
    const isMessages = model.endpoint === "messages";
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${this.apiKey}`,
    };
    let body;
    if (isMessages) {
      headers["x-api-key"] = this.apiKey;
      headers["anthropic-version"] = "2023-06-01";
      body = {
        model: model.id,
        system,
        max_tokens: maxTokens,
        messages: [{ role: "user", content: user }],
      };
    } else {
      body = {
        model: model.id,
        max_tokens: maxTokens,
        temperature,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);
    let res;
    try {
      res = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const err = new Error(
        `Gateway ${res.status} for ${model.id}: ${text.slice(0, 300)}`
      );
      err.status = res.status;
      throw err;
    }

    const data = await res.json();
    return extractText(data, isMessages);
  }
}

function extractText(data, isMessages) {
  if (isMessages) {
    const blocks = Array.isArray(data.content) ? data.content : [];
    // prefer text blocks (the actual answer); fall back to thinking blocks
    // when the model spent its whole budget reasoning and never emitted text.
    const text = blocks
      .filter((b) => b && b.type === "text")
      .map((b) => b.text)
      .join("")
      .trim();
    if (text) return text;
    return blocks
      .filter((b) => b && (b.type === "thinking" || (b.thinking && !b.type)))
      .map((b) => b.thinking || b.text || "")
      .join("")
      .trim();
  }
  const choice = data.choices && data.choices[0];
  const msg = choice && choice.message;
  if (!msg) return "";
  const content = msg.content && String(msg.content).trim();
  if (content) return content;
  // reasoning models may put everything in reasoning_content when budget is tight
  return (msg.reasoning_content && String(msg.reasoning_content).trim()) || "";
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
