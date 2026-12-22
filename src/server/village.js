import { randomUUID } from "node:crypto";

export function createVillageFounder({ config, gateway, budget, modules, log = console }) {
  const { createSim, createMind, createRivalGod, buildRoster } = modules;

  return async function found({ saved = null, seed, language } = {}) {
    const { citizens: roster, godModel } = buildRoster(config, { missing: gateway?.missing() });
    const spokenLanguage = language || saved?.data?.sim?.language || config.language;
    const build = (state) => {
      const mind = createMind({ gateway, budget, language: spokenLanguage });
      const sim = createSim({ seed: seed ?? config.seed, roster, mind, language: spokenLanguage, saved: state?.sim ?? null });
      const rival = createRivalGod({ sim, gateway, modelId: modelIdOf(godModel), language: spokenLanguage });
      if (state?.rival) rival.hydrate(state.rival);
      if (state?.mind) mind.hydrate?.(state.mind);
      sim.rival = rival;
      mind.attach(sim);
      return { sim, mind, rival };
    };

    let parts;
    let id = randomUUID();
    let restored = false;
    if (saved) {
      try {
        parts = build(saved.data);
        id = saved.village;
        restored = true;
      } catch (error) {
        log.warn(`[store] the saved village could not be woken (${error.message}). Founding a new one; the save stays in the database.`);
      }
    }
    parts ??= build(null);

    if (!restored && parts.mind.inventPersonas) {
      Promise.resolve()
        .then(() => parts.mind.inventPersonas(parts.sim.citizens))
        .catch((error) => log.warn(`[mind] personas: ${error.message}`));
    }
    return { id, restored, ...parts };
  };
}

export function modelIdOf(model) {
  if (!model) return null;
  return typeof model === "string" ? model : (model.id ?? model.modelId ?? null);
}
