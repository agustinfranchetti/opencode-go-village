import { ANIMAL_KINDS } from "../shared/content.js";

export function isHarmful(action) {
  if (["lightning", "meteor", "kill", "destroy"].includes(action.power)) return !(action.power === "destroy" && /^(wolf|bear)$/.test(action.target ?? ""));
  if (action.power === "spawn_animal") return Boolean(ANIMAL_KINDS[action.species]?.predator);
  if (action.power === "weather") return action.weather === "storm";
  if (action.power === "season") return action.season === "winter";
  if (action.power === "terraform") return action.mode === "water" || action.mode === "lower";
  if (action.power === "bond") return (action.amount ?? 1) < 0;
  if (["need", "stock", "give"].includes(action.power)) return (action.amount ?? 1) < 0;
  return false;
}
