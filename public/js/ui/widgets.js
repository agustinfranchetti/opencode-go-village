import { h, s, setText } from "./dom.js";
import { icon } from "./icons.js";
import { t } from "../i18n.js";
import { portrait } from "./portrait.js";

export const closeButton = (onclose) => h("button.shut", { type: "button", "aria-label": t("app.close"), onclick: onclose }, icon("close", { size: 20 }));

export function consentRow(answer) {
  return h("div.consent", {}, h("button.btn.gold", { type: "button", onclick: () => answer(true) }, icon("check", { size: 18 }), t("ask.yes")), h("button.btn", { type: "button", onclick: () => answer(false) }, icon("close", { size: 18 }), t("ask.no")));
}

export function readingNote({ source, capped }, { live, changeCap }) {
  if (source !== "local") return null;
  return h("p.muted", {}, t(capped ? "ask.local.capped" : live ? "ask.local.failing" : "ask.local.offline"), capped && h("button.btn", { type: "button", onclick: changeCap }, t("cap.change")));
}

export function iconButton(name, label, onclick, { class: extra = "knob", size = 22, side } = {}) {
  return h("button", { type: "button", class: extra, "aria-label": label, dataset: { tip: label, ...(side ? { side } : {}) }, onclick }, icon(name, { size }));
}

export function face(citizen, onclick, { pressed, note } = {}) {
  return h("button.face", { type: "button", onclick, "aria-pressed": pressed === undefined ? undefined : String(pressed) }, portrait(citizen, { size: 30 }), citizen.name, note);
}

export function chipGroup(options, value, onpick, { label } = {}) {
  const group = h("div.chips", { role: "group", "aria-label": label });
  const buttons = options.map(({ id, text, iconName, attrs }) => {
    const button = h("button.chip", { type: "button", "aria-pressed": String(id === value), ...attrs, onclick: () => {
      group.set(id);
      onpick(id);
    } }, iconName && icon(iconName, { size: 18 }), text);
    button.dataset.id = id;
    return button;
  });
  group.append(...buttons);
  group.set = (id) => buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.id === String(id))));
  return group;
}

export function slider({ min, max, step = 1, value, label, format = String, oninput }) {
  const output = h("output", {}, format(value));
  const input = h("input", { type: "range", min, max, step, "aria-label": label });
  const paint = () => {
    input.style.setProperty("--fill", `${((input.value - min) / (max - min)) * 100}%`);
    input.setAttribute("aria-valuetext", format(Number(input.value)));
    setText(output, format(Number(input.value)));
  };
  input.value = value;
  input.addEventListener("input", () => {
    paint();
    oninput(Number(input.value));
  });
  paint();
  return h("label", {}, h("span", {}, label), input, output);
}

export function switchRow(label, checked, onchange, hint) {
  const input = h("input", { type: "checkbox", role: "switch", checked, onchange: () => onchange(input.checked) });
  return h("label.switch", {}, input, h("span.track", { "aria-hidden": "true" }), h("span", {}, h("strong", {}, label), hint && h("span.muted", { style: { display: "block" } }, hint)));
}

export function tabs(entries, active, onpick) {
  const list = h("div.tabs", { role: "tablist" });
  const buttons = entries.map(([id, text]) => h("button.tab", { type: "button", role: "tab", dataset: { id }, onclick: () => pick(id) }, text));
  function mark(id) {
    for (const b of buttons) {
      const on = b.dataset.id === id;
      b.setAttribute("aria-selected", String(on));
      b.tabIndex = on ? 0 : -1;
    }
  }
  function pick(id) {
    mark(id);
    onpick(id);
  }
  list.addEventListener("keydown", (event) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    event.stopPropagation();
    const at = buttons.findIndex((b) => b.getAttribute("aria-selected") === "true");
    const next = buttons[(at + step + buttons.length) % buttons.length];
    pick(next.dataset.id);
    next.focus();
  });
  list.append(...buttons);
  list.mark = mark;
  mark(active);
  return list;
}

const CANDLE_TOP = 26;
const CANDLE_BASE = 68;

export function votive(label) {
  const wax = s("rect", { x: 25, width: 14, rx: 1.5, fill: "url(#wax)" });
  const lip = s("ellipse", { cx: 32, rx: 7, ry: 1.7, fill: "#fff6de" });
  const wick = s("path", { stroke: "#2a1912", "stroke-width": 1.3, fill: "none" });
  const flame = s("g", { class: "flame" });
  const glow = s("circle", { cx: 32, r: 17, fill: "url(#halo)" });
  const body = s("path", { fill: "url(#fire)" });
  flame.append(body);
  const art = s("svg", { viewBox: "0 0 64 72", "aria-hidden": "true" },
    s("defs", {},
      s("linearGradient", { id: "wax", x1: 0, x2: 1 }, s("stop", { offset: 0, "stop-color": "#c9b48a" }), s("stop", { offset: 0.35, "stop-color": "#fdf4dc" }), s("stop", { offset: 1, "stop-color": "#a98f62" })),
      s("radialGradient", { id: "fire", cx: "50%", cy: "72%", r: "65%" }, s("stop", { offset: 0, "stop-color": "#fffbe0" }), s("stop", { offset: 0.5, "stop-color": "#ffd05a" }), s("stop", { offset: 1, "stop-color": "#ea6a1f" })),
      s("radialGradient", { id: "halo" }, s("stop", { offset: 0, "stop-color": "#ffcf66", "stop-opacity": 0.6 }), s("stop", { offset: 1, "stop-color": "#ffcf66", "stop-opacity": 0 }))),
    glow, s("ellipse", { cx: 32, cy: 69, rx: 13, ry: 2.6, fill: "#b27a2a" }), wax, lip, wick, flame);
  const node = h("div.votive", { role: "meter", "aria-valuemin": 0, "aria-valuemax": 100 }, art, label);
  node.set = (value) => {
    const v = Math.max(0, Math.min(1, value ?? 0));
    const top = CANDLE_BASE - 3 - v * (CANDLE_BASE - CANDLE_TOP);
    const size = v <= 0.02 ? 0 : 0.55 + v * 0.55;
    const tip = top - 5 - 15 * size;
    wax.setAttribute("y", top);
    wax.setAttribute("height", CANDLE_BASE - top);
    lip.setAttribute("cy", top);
    wick.setAttribute("d", `M32 ${top}v-5`);
    glow.setAttribute("cy", top - 9);
    glow.setAttribute("opacity", v < 0.02 ? 0 : 0.35 + v * 0.65);
    body.setAttribute("d", size ? `M32 ${tip}c${4.5 * size} ${6 * size} ${6 * size} ${9 * size} 0 ${17 * size}c${-6 * size} ${-8 * size} ${-4.5 * size} ${-11 * size} 0 ${-17 * size}z` : "M0 0");
    node.classList.toggle("low", v < 0.25);
    node.setAttribute("aria-valuenow", Math.round(v * 100));
    node.setAttribute("aria-label", `${label}: ${Math.round(v * 100)}%`);
    node.title = `${label}: ${Math.round(v * 100)}%`;
  };
  return node;
}

export function meter(label, tone) {
  const value = h("b");
  const bar = h("i", { style: { "--tone": tone } });
  const node = h("div.meter", {}, value, label, bar);
  node.set = (v) => {
    const percent = Math.round(Math.max(0, Math.min(1, v ?? 0)) * 100);
    setText(value, `${percent}%`);
    bar.style.setProperty("--v", `${percent}%`);
  };
  return node;
}

export function drawer({ title, right, onclose }) {
  const page = h("div.page.gesso.scroll");
  const node = h("aside.drawer.leaf", { class: right ? "right" : "", "aria-label": title }, h("header", {}, h("h2", {}, title), closeButton(onclose)), page);
  return { node, page };
}
