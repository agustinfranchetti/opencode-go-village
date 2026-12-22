import { createRng } from "../shared/rng.js";
import { MOCK_MODEL } from "./catalog.js";
import { improvise } from "./folk.js";

const THINKING_MS = { talk: [500, 1100], whisper: [500, 1200], reply: [400, 1200], plan: [500, 2200] };

export function createMockGateway(config = {}, { sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), seed = config.seed ?? "folk" } = {}) {
  const rng = createRng(`${seed}:folk`);
  let calls = 0;
  let inFlight = 0;
  let recent = [];

  const free = { ok: true, expected: 0, worst: 0 };
  return {
    async chat({ purpose = "plan", scene }) {
      if (!scene) throw new Error("the offline mind only improvises villagers");
      calls++;
      inFlight++;
      const [shortest, longest] = THINKING_MS[purpose] ?? THINKING_MS.plan;
      const ms = Math.round(rng.range(shortest, longest));
      try {
        const reply = improvise({ ...scene, crowdLines: [...(scene.crowdLines ?? []), ...recent] }, rng);
        recent = [...recent, reply.say?.text, reply.thought].filter(Boolean).slice(-260);
        const text = JSON.stringify(reply);
        await sleep(ms);
        return { text, usage: { in: 0, out: 0 }, costUsd: 0, ms, modelId: MOCK_MODEL.id };
      } finally {
        inFlight--;
      }
    },
    status: () => ({
      mode: "mock",
      message: config.language === "en"
        ? "Offline mode: villagers follow a built-in script. Add OPENCODE_API_KEY or AI_GATEWAY_API_KEY to .env to give each one a real model."
        : "Modo sin conexión: los aldeanos siguen un guion propio. Agregá OPENCODE_API_KEY o AI_GATEWAY_API_KEY en .env para darle un modelo real a cada uno.",
      providers: {},
      models: [{ modelId: MOCK_MODEL.id, name: MOCK_MODEL.name, provider: "mock", color: MOCK_MODEL.color, price: MOCK_MODEL.price, state: "ok", reason: null, retryInMs: 0, calls, errors: 0, costUsd: 0 }],
      budget: null,
      inFlight,
      queued: 0,
      calls,
      costUsd: 0,
    }),
    canThink: () => free,
    pickModel: () => MOCK_MODEL.id,
    estimate: () => ({ expected: 0, worst: 0 }),
    assignable: () => [MOCK_MODEL],
    missing: () => new Set(),
    budget: { planUsdPerSecond: () => Infinity },
    useBudget() {},
    on: () => () => {},
    start: async () => ({ missing: new Set() }),
    ready: Promise.resolve({ missing: new Set() }),
    stop() {},
  };
}
