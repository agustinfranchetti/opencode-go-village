// The 13 OpenCode Go models, each a citizen of the village.
// Endpoint + pricing/limit data sourced from https://opencode.ai/docs/go/
// talkTier drives how often a citizen speaks (cost control + personality diversity):
//   quiet     -> expensive models (~<=1000 req/5h), long reflective pauses
//   moderate  -> mid models, normal cadence
//   gregarious-> cheap models (~>10000 req/5h), chatty

const BASE = "https://opencode.ai/zen/go";

export const MODELS = [
  {
    id: "glm-5.2",
    name: "GLM-5.2",
    family: "GLM",
    endpoint: "chat",
    requestsPer5h: 880,
    talkTier: "quiet",
    color: "#e879f9",
  },
  {
    id: "glm-5.1",
    name: "GLM-5.1",
    family: "GLM",
    endpoint: "chat",
    requestsPer5h: 880,
    talkTier: "quiet",
    color: "#c026d3",
  },
  {
    id: "kimi-k2.7-code",
    name: "Kimi K2.7 Code",
    family: "Kimi",
    endpoint: "chat",
    requestsPer5h: 1350,
    talkTier: "moderate",
    color: "#22d3ee",
  },
  {
    id: "kimi-k2.6",
    name: "Kimi K2.6",
    family: "Kimi",
    endpoint: "chat",
    requestsPer5h: 1150,
    talkTier: "moderate",
    color: "#06b6d4",
  },
  {
    id: "deepseek-v4-pro",
    name: "DeepSeek V4 Pro",
    family: "DeepSeek",
    endpoint: "chat",
    requestsPer5h: 3450,
    talkTier: "moderate",
    color: "#3b82f6",
  },
  {
    id: "deepseek-v4-flash",
    name: "DeepSeek V4 Flash",
    family: "DeepSeek",
    endpoint: "chat",
    requestsPer5h: 31650,
    talkTier: "gregarious",
    color: "#60a5fa",
  },
  {
    id: "mimo-v2.5",
    name: "MiMo V2.5",
    family: "MiMo",
    endpoint: "chat",
    requestsPer5h: 30100,
    talkTier: "gregarious",
    color: "#f59e0b",
  },
  {
    id: "mimo-v2.5-pro",
    name: "MiMo V2.5 Pro",
    family: "MiMo",
    endpoint: "chat",
    requestsPer5h: 3250,
    talkTier: "moderate",
    color: "#f97316",
  },
  {
    id: "minimax-m3",
    name: "MiniMax M3",
    family: "MiniMax",
    endpoint: "messages",
    requestsPer5h: 3200,
    talkTier: "moderate",
    color: "#ef4444",
  },
  {
    id: "minimax-m2.7",
    name: "MiniMax M2.7",
    family: "MiniMax",
    endpoint: "messages",
    requestsPer5h: 3400,
    talkTier: "moderate",
    color: "#dc2626",
  },
  {
    id: "qwen3.7-max",
    name: "Qwen3.7 Max",
    family: "Qwen",
    endpoint: "messages",
    requestsPer5h: 950,
    talkTier: "quiet",
    color: "#10b981",
  },
  {
    id: "qwen3.7-plus",
    name: "Qwen3.7 Plus",
    family: "Qwen",
    endpoint: "messages",
    requestsPer5h: 4300,
    talkTier: "moderate",
    color: "#059669",
  },
  {
    id: "qwen3.6-plus",
    name: "Qwen3.6 Plus",
    family: "Qwen",
    endpoint: "messages",
    requestsPer5h: 3300,
    talkTier: "moderate",
    color: "#047857",
  },
];

export function endpointUrl(endpoint) {
  return endpoint === "messages"
    ? `${BASE}/v1/messages`
    : `${BASE}/v1/chat/completions`;
}

export function modelById(id) {
  return MODELS.find((m) => m.id === id);
}
