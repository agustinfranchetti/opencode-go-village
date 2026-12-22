import { t } from "../i18n.js";
import { fill, h } from "./dom.js";
import { icon } from "./icons.js";
import { portrait } from "./portrait.js";

const REFRESH_MS = 900;

function troubleOf(c) {
  if (c.alive === false) return null;
  if (c.action === "flee") return ["wrath", t("action.flee")];
  if ((c.health ?? 1) < 0.45) return ["heal", t("card.health")];
  const low = ["food", "energy", "social"].find((need) => (c.needs?.[need] ?? 1) < 0.22 && !(need === "energy" && c.sleeping));
  return low ? [{ food: "meal", energy: "moon", social: "talk" }[low], t(`need.${low}.low`)] : null;
}

export function createSaints({ state, actions }) {
  const node = h("nav.saints", { "aria-label": t("menu.people") });
  const seats = new Map();

  function render() {
    const people = [...state.citizens.values()].filter((c) => c.alive !== false);
    const ids = new Set(people.map((c) => c.id));
    for (const [id, seat] of seats) {
      if (ids.has(id)) continue;
      seat.button.remove();
      seats.delete(id);
    }
    for (const c of people) {
      let seat = seats.get(c.id);
      if (!seat) {
        seat = { button: h("button.saint", { type: "button", onclick: () => actions.summon(c.id) }), key: "" };
        seats.set(c.id, seat);
        node.append(seat.button);
      }
      const trouble = troubleOf(c);
      const key = [c.name, Math.floor((c.mood ?? 0.5) * 5), Boolean(c.sleeping), trouble?.[0], Math.round((c.belief?.faith ?? 0) * 8), c.color].join("|");
      if (key !== seat.key) {
        seat.key = key;
        fill(seat.button, portrait(c, { size: 44 }), (trouble || c.sleeping) && h("span.state", {}, icon(trouble?.[0] ?? "moon", { size: 13 })));
        seat.button.classList.toggle("in-need", Boolean(trouble));
        const label = trouble ? `${c.name}: ${trouble[1]}` : c.name;
        seat.button.setAttribute("aria-label", label);
        seat.button.title = label;
      }
      seat.button.classList.toggle("thinking", Boolean(c.busy));
      seat.button.setAttribute("aria-pressed", String(state.selection?.id === c.id));
    }
  }
  const timer = setInterval(render, REFRESH_MS);
  const offs = [state.on("select init", render)];
  render();
  return {
    node,
    dispose() {
      clearInterval(timer);
      offs.forEach((off) => off());
    },
  };
}
