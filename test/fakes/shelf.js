const LEVELS = {
  upTo: { max: ["low", "medium", "high", "xhigh", "max"], xhigh: ["low", "medium", "high", "xhigh"], high: ["low", "medium", "high"] },
  sparse: ["low", "high", "max"],
  withNone: ["none", "low", "medium", "high", "xhigh", "max"],
  minimal: ["minimal", "low", "medium", "high", "xhigh", "max"],
};
const go = (id, wire, input, output, efforts, extra = {}) => [id, { id, wire, input, output, efforts, toggle: false, fallback: "medium", ...extra }];
const TOGGLE = { toggle: true };

export const OPENCODE = new Map([
  go("beam-contributor", "chat", 0, 0, LEVELS.upTo.max),
  go("claude-haiku-5-5", "messages", 0.1, 0.5, LEVELS.upTo.max, TOGGLE),
  go("deepseek-v4-pro", "chat", 0.66, 1.98, ["high", "max"], { fallback: "high" }),
  go("deepseek-v4.1-flash", "chat", 0.15, 0.6, LEVELS.sparse),
  go("deepseek-v4.1-flash-fast", "chat", 0.3, 1.2, LEVELS.sparse),
  go("gemini-4-argon", "google", 4, 20, LEVELS.upTo.high),
  go("glm-5.3", "chat", 1.4, 4.4, LEVELS.sparse),
  go("glm-5.3-fast", "chat", 2.8, 8.8, LEVELS.sparse),
  go("glm-5.3-flash", "chat", 0.15, 0.5, LEVELS.sparse),
  go("glm-5.4", "chat", 1.4, 4.4, LEVELS.sparse),
  go("gpt-5.6-luna", "responses", 0.2, 1.2, LEVELS.withNone),
  go("gpt-6-luna", "responses", 0.1, 0.5, LEVELS.withNone),
  go("grok-4.7", "responses", 2, 6, LEVELS.upTo.xhigh),
  go("hy4", "chat", 0.834, 2.501, ["none", "high"]),
  go("hy4-flash", "chat", 0.07, 0.281, ["none", "high"]),
  go("iceman-contributor-free", "chat", 0, 0, []),
  go("kimi-k3", "chat", 3, 15, ["max"], { fallback: "max" }),
  go("kimi-k3.1-pro", "chat", 2, 10, LEVELS.sparse, { fallback: "max" }),
  go("kimi-k3.1-pro-fast", "chat", 4, 20, LEVELS.sparse, { fallback: "max" }),
  go("longcat-2.5", "chat", 0.3, 1.2, [], TOGGLE),
  go("mimo-v2.6-flash", "chat", 0.14, 0.28, []),
  go("mimo-v2.6-pro", "chat", 0.435, 0.87, []),
  go("minimax-m3", "messages", 0.3, 1.2, [], TOGGLE),
  go("minimax-m3.1-flash", "chat", 0.15, 0.6, LEVELS.upTo.max),
  go("minimax-m4", "chat", 0.8, 3.1, LEVELS.upTo.max, { fallback: "max" }),
  go("muse-ember-1.1", "responses", 0.07, 0.35, LEVELS.minimal),
  go("qwen3.7-plus", "messages", 0.4, 1.6, [], TOGGLE),
  go("qwen3.8-flash", "messages", 0.15, 0.47, ["low", "medium", "xhigh"], TOGGLE),
  go("qwen3.8-max", "messages", 2, 6, ["low", "medium", "xhigh"], TOGGLE),
  go("qwen4-max", "messages", 1.5, 4.5, ["low", "high", "xhigh"], TOGGLE),
  go("step-5", "chat", 1, 2.7, LEVELS.upTo.max),
  go("subq-savant-1.4-free", "responses", 0, 0, LEVELS.sparse),
]);

export const VERCEL = new Map([
  go("zai/glm-5.3-flash", "chat", 0.15, 0.5, LEVELS.sparse, { pass: true }),
  go("zai/glm-5.3", "chat", 1.4, 4.4, LEVELS.sparse, { pass: true }),
  go("zai/glm-5.4", "chat", 1.4, 4.4, LEVELS.sparse),
  go("deepseek/deepseek-v4.1-flash", "chat", 0.3, 1.2, ["none", ...LEVELS.sparse], { pass: true }),
  go("moonshotai/kimi-k3", "chat", 3, 15, LEVELS.sparse, { pass: true, fallback: "max" }),
  go("moonshotai/kimi-k3.1-pro", "chat", 2, 10, LEVELS.sparse, { pass: true, fallback: "max" }),
  go("amazon/ergo-1.0", "chat", 1, 3, LEVELS.upTo.max, { pass: true }),
  go("anthropic/claude-haiku-5.5", "chat", 0.1, 0.5, LEVELS.withNone),
  go("openai/gpt-6-luna", "chat", 0.1, 0.5, LEVELS.withNone),
  go("mistral/mistral-5-flash", "chat", 0.21, 0.6, LEVELS.sparse),
  go("meta/muse-ember-1.1", "chat", 0.07, 0.35, LEVELS.minimal),
  go("google/gemini-3.8-flash", "chat", 0.75, 3.75, LEVELS.upTo.high),
]);

export const THINKING_TOKENS = { none: 0, off: 0, minimal: 60, low: 260, medium: 900, high: 1900, xhigh: 3000, max: 4800, natural: 900 };
