import { t } from "../i18n.js";

export const isSick = (c) => Boolean(c.illness || c.ill);

const CHECKS = [
  ["hunted", "wrath", (c) => c.action === "flee", 3],
  ["dying", "heal", (c) => (c.health ?? 1) < 0.35, 3],
  ["starving", "meal", (c) => (c.needs?.food ?? 1) < 0.12, 3],
  ["bleeding", "heal", (c) => c.illness?.kind === "wound", 3],
  ["fading", "moon", (c) => c.illness?.kind === "age", 2],
  ["sick", "fever", isSick, 2],
  ["hurt", "heal", (c) => (c.health ?? 1) < 0.6, 2],
  ["hungry", "meal", (c) => (c.needs?.food ?? 1) < 0.24, 1],
  ["spent", "moon", (c) => !c.sleeping && (c.needs?.energy ?? 1) < 0.14, 1],
  ["grieving", "souls", (c) => (c.mood ?? 0.5) < 0.2, 1],
  ["lonely", "talk", (c) => (c.needs?.social ?? 1) < 0.14, 1],
];

const REMEDIES = {
  dying: { power: "heal" }, bleeding: { power: "heal" }, fading: { power: "heal" }, sick: { power: "heal" }, hurt: { power: "heal" },
  starving: { power: "need", need: "food", amount: 1 }, hungry: { power: "need", need: "food", amount: 1 },
  spent: { power: "need", need: "energy", amount: 1 }, grieving: { talk: true }, lonely: { talk: true },
};

export function troubleOf(citizen) {
  if (!citizen || citizen.alive === false) return null;
  const found = CHECKS.find(([, , test]) => test(citizen));
  if (!found) return null;
  const [id, icon, , urgency] = found;
  return { id, icon, urgency, tag: t(`trouble.${id}`), text: t(`trouble.${id}.text`), remedy: REMEDIES[id] ? { ...REMEDIES[id], label: t(`trouble.${id}.fix`) } : null };
}
