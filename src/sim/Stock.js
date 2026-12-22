import { ITEMS, ITEM_IDS } from "../shared/content.js";

const amountOf = (n) => (Number.isFinite(n) ? Math.max(0, n) : 0);

export function createStock(initial = {}) {
  const amounts = Object.fromEntries(ITEM_IDS.map((id) => [id, amountOf(initial[id])]));
  let version = 0;
  return {
    get: (item) => amounts[item] ?? 0,
    add(item, n = 1) {
      if (!(item in amounts)) return 0;
      const added = amountOf(n);
      amounts[item] += added;
      version++;
      return added;
    },
    take(item, n = 1) {
      const taken = Math.min(amounts[item] ?? 0, amountOf(n));
      if (taken > 0) {
        amounts[item] -= taken;
        version++;
      }
      return taken;
    },
    food: () => ITEM_IDS.reduce((sum, id) => sum + amounts[id] * ITEMS[id].food, 0),
    items: () => ({ ...amounts }),
    serialize: () => ({ ...amounts }),
    get version() {
      return version;
    },
  };
}
