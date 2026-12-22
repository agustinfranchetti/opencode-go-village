import { fill, h } from "./dom.js";
import { icon } from "./icons.js";
import { portrait } from "./portrait.js";
import { iconButton } from "./widgets.js";
import { t } from "../i18n.js";

const SHOWN = 4;
const TICKER_MS = 9000;
const TOAST_MS = 3600;

export function createTicker({ describe }) {
  const node = h("ul.ticker", { "aria-live": "polite", "aria-label": t("menu.chronicle") });
  return {
    node,
    event(e) {
      if (!describe.inTicker(e)) return;
      const line = h("li", { class: describe.tone(e) }, icon(describe.icon(e)), h("span", {}, describe.parts(e)));
      node.append(line);
      while (node.childElementCount > SHOWN) node.firstChild.remove();
      setTimeout(() => line.classList.add("gone"), TICKER_MS);
      setTimeout(() => line.remove(), TICKER_MS + 900);
    },
  };
}

export function createToasts() {
  const node = h("div.toasts", { role: "status", "aria-live": "polite" });
  return {
    node,
    show(text, { bad = false, glyph } = {}) {
      const twin = [...node.children].find((n) => n.textContent === text && !n.classList.contains("gone"));
      twin?.remove();
      const line = h("div.toast.leaf", { class: bad ? "bad" : "" }, icon(glyph ?? (bad ? "close" : "check"), { size: 20 }), text);
      node.append(line);
      while (node.childElementCount > 3) node.firstChild.remove();
      setTimeout(() => line.classList.add("gone"), TOAST_MS);
      setTimeout(() => line.remove(), TOAST_MS + 450);
    },
  };
}

export function createMedals({ state, actions }) {
  const entries = [["book", "chronicle", () => actions.toggle("book")], ["rival", "rival", () => actions.toggle("rival")], ["mind", "minds", () => actions.toggle("minds")], ["settings", "settings", () => actions.toggle("settings")], ["help", "help", () => actions.toggle("help")]];
  const node = h("nav.medals", { "aria-label": t("menu.more") });
  const buttons = new Map(entries.map(([glyph, key, run]) => [key, iconButton(glyph, t(`menu.${key}`), () => {
    node.classList.remove("open");
    run();
  }, { class: "medal leaf" })]));
  node.append(iconButton("menu", t("menu.more"), () => node.classList.toggle("open"), { class: "medal leaf menu-toggle" }), ...buttons.values());
  const dot = h("span.dot");
  return {
    node,
    mark(open) {
      for (const [key, button] of buttons) button.setAttribute("aria-expanded", String(open === key || (open === "book" && key === "chronicle")));
      if (open === "rival") dot.remove();
    },
    event(e) {
      if (e.type === "rival" && state.rival?.enabled !== false && buttons.get("rival").getAttribute("aria-expanded") !== "true") buttons.get("rival").append(dot);
    },
  };
}

export function createLens({ state, kind, id, actions, describe }) {
  const frame = h("div");
  const thought = h("p");
  const title = h("h2");
  const node = h("section.lens.leaf", { "aria-label": t("follow.with", { name: state.nameOf(id) }) }, frame, h("div.words", {}, title, thought),
    h("div.ops", {},
      h("button.btn.small", { type: "button", onclick: () => actions.talk(id) }, icon("talk", { size: 19 }), t("do.talk")),
      h("button.btn.small", { type: "button", onclick: () => actions.watch(kind === "eyes" ? "follow" : "eyes", id) }, icon(kind === "eyes" ? "follow" : "eyes", { size: 19 }), t(kind === "eyes" ? "do.follow" : "do.eyes")),
      h("button.btn.gold.small", { type: "button", onclick: () => actions.watch(null) }, icon("ascend", { size: 19 }), t("follow.exit"))));
  let key = "";
  function render() {
    const c = state.citizens.get(id);
    if (!c) return actions.watch(null);
    const next = `${Math.floor((c.mood ?? 0.5) * 5)}${c.sleeping}`;
    if (next !== key) {
      key = next;
      fill(frame, portrait(c, { size: 46 }));
    }
    title.textContent = t(kind === "eyes" ? "follow.eyes" : "follow.with", { name: c.name });
    thought.textContent = [describe.taskLabel(c), c.thought && `«${c.thought}»`].filter(Boolean).join(". ");
  }
  render();
  return { node, dispose: state.on("tick", render) };
}
