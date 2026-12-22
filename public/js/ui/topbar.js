import { formatClock, formatNumber, t, tEnum } from "../i18n.js";
import { fill, h, s, setText } from "./dom.js";
import { icon } from "./icons.js";
import { iconButton } from "./widgets.js";
import { ITEM_IDS } from "/shared/content.js";

export const SPEEDS = [0.25, 0.5, 1, 2, 4, 8];

const SKY = [
  [0, "#0d1330", "#28305c"], [5, "#1c2450", "#5a4a72"], [6.5, "#4b5f9c", "#f2a65e"], [9, "#4e8fcf", "#c5e2f0"], [16, "#4687cb", "#d3e6ea"],
  [18.5, "#4a4f92", "#f3874b"], [20, "#1e2350", "#64416b"], [24, "#0d1330", "#28305c"],
];

function mix(a, b, k) {
  const read = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [x, y] = [read(a), read(b)];
  return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * k)).join(",")})`;
}

function skyAt(hour) {
  const at = SKY.findIndex(([from], i) => hour >= from && hour <= (SKY[i + 1]?.[0] ?? 24));
  const [from, top, low] = SKY[at];
  const [until, nextTop, nextLow] = SKY[at + 1] ?? SKY[at];
  const k = until === from ? 0 : (hour - from) / (until - from);
  return [mix(top, nextTop, k), mix(low, nextLow, k)];
}

export function createTopbar({ state, actions }) {
  const top = s("stop", { offset: 0 });
  const low = s("stop", { offset: 1 });
  const star = s("g");
  const sun = s("g", {}, s("circle", { r: 13, fill: "#ffdf80", opacity: 0.35 }), s("circle", { r: 8, fill: "#fff0b0", stroke: "#e2982c", "stroke-width": 1.4 }));
  const moon = s("path", { d: "M3 -9A9 9 0 1 0 9 5 7.5 7.5 0 0 1 3 -9z", fill: "#f2ecd8", stroke: "#a9a58f", "stroke-width": 0.8 });
  for (const [x, y] of [[22, 16], [40, 34], [58, 12], [82, 26], [102, 12], [112, 34], [70, 44]]) star.append(s("circle", { cx: x, cy: y, r: 0.9, fill: "#fff8dc" }));
  const face = s("svg", { viewBox: "0 0 128 81", preserveAspectRatio: "none", "aria-hidden": "true" },
    s("defs", {}, s("linearGradient", { id: "dialsky", x1: 0, y1: 0, x2: 0, y2: 1 }, top, low)),
    s("rect", { width: 128, height: 81, fill: "url(#dialsky)" }), star, sun, moon,
    s("path", { d: "M0 63c20-9 36-7 50-3s34 6 78-4v25H0z", fill: "#1f2f24", opacity: 0.85 }));
  const clock = h("b");
  const day = h("span");
  const dial = h("div.dial", { role: "group" }, h("div.dial-face", {}, face), h("div.clock", {}, clock, day));

  const weather = h("span.tally");
  const seasonName = h("span.tally.wide");
  const people = h("button.tally.wide", { type: "button", onclick: () => actions.openBook("people") }, icon("people", { size: 20 }), h("span"));
  const goods = ["wood", "stone"].map((id) => {
    const count = h("span");
    return { id, count, node: h("button.tally.wide.goods", { type: "button", "aria-label": tEnum("item", id), onclick: toggleLarder }, icon(id, { size: 20 }), count) };
  });
  const foodCount = h("span");
  const food = h("button.tally", { type: "button", "aria-expanded": "false", onclick: toggleLarder }, icon("food", { size: 20 }), foodCount);

  const pauseButton = h("button.knob.pause", { type: "button", onclick: () => actions.togglePause() });
  const pace = h("span.pace", { "aria-live": "polite" });
  const speedBox = h("div.wing.right", {}, pauseButton,
    iconButton("slower", t("top.slower"), () => actions.stepSpeed(-1)), pace,
    iconButton("faster", t("top.faster"), () => actions.stepSpeed(1)), weather, seasonName);
  const node = h("header.lintel.leaf", {}, h("div.wing.left", {}, people, ...goods.map((g) => g.node), food), dial, speedBox);

  const larder = h("div.larder.gesso", { hidden: true, role: "dialog", "aria-label": t("top.stock") });

  function toggleLarder() {
    larder.hidden = !larder.hidden;
    food.setAttribute("aria-expanded", String(!larder.hidden));
    renderLarder();
  }

  function renderLarder() {
    if (larder.hidden) return;
    const rows = ITEM_IDS.filter((id) => (state.stock[id] ?? 0) >= 0.5);
    fill(larder, h("h2", {}, t("top.stock")), rows.length
      ? h("ul", {}, rows.map((id) => h("li", {}, icon(id, { size: 20 }), tEnum("item", id), h("b", {}, formatNumber(Math.floor(state.stock[id]))))))
      : h("p", {}, t("top.stockEmpty")));
  }

  function renderStock() {
    for (const { id, count } of goods) setText(count, formatNumber(Math.floor(state.stock[id] ?? 0)));
    const portions = Math.floor(state.foodPortions());
    const living = state.living().length;
    setText(foodCount, formatNumber(portions));
    food.classList.toggle("low", portions < living);
    food.setAttribute("aria-label", t("top.food", { n: portions }));
    food.title = t("top.food", { n: portions });
    setText(people.lastChild, String(living));
    people.setAttribute("aria-label", t("top.people", { n: living }));
    renderLarder();
  }

  let lastMinute = "";
  function renderClock(force) {
    const text = formatClock(state.hour);
    if (text === lastMinute && !force) return;
    lastMinute = text;
    setText(clock, text);
    setText(day, t("top.day", { day: state.day }));
    const [a, b] = skyAt(state.hour);
    top.setAttribute("stop-color", a);
    low.setAttribute("stop-color", b);
    const isDay = state.hour >= 6 && state.hour < 19;
    const k = isDay ? (state.hour - 6) / 13 : ((state.hour + 5) % 24) / 11;
    const angle = Math.PI * (1 - k);
    const place = `translate(${64 + Math.cos(angle) * 50} ${62 - Math.sin(angle) * 46})`;
    (isDay ? sun : moon).setAttribute("transform", place);
    sun.style.display = isDay ? "" : "none";
    moon.style.display = isDay ? "none" : "";
    star.style.opacity = isDay ? 0 : 0.9;
  }

  let shownSky = "";
  function renderSky(force) {
    const { weather: w, season, temperature } = state.climate;
    const key = `${w}${season}${Math.round(temperature)}`;
    if (key === shownSky && !force) return;
    shownSky = key;
    fill(weather, icon(w, { size: 20, title: tEnum("weather", w) }), h("span.wide", {}, Number.isFinite(temperature) ? t("top.temperature", { n: Math.round(temperature) }) : ""));
    weather.title = tEnum("weather", w);
    fill(seasonName, tEnum("season", season));
  }

  function renderSpeed() {
    node.classList.toggle("is-paused", state.paused);
    fill(pauseButton, icon(state.paused ? "play" : "pause", { size: 19 }));
    pauseButton.setAttribute("aria-label", t(state.paused ? "top.play" : "top.pause"));
    pauseButton.title = pauseButton.getAttribute("aria-label");
    const speed = SPEEDS.includes(state.speed) ? { 0.25: "¼", 0.5: "½" }[state.speed] ?? state.speed : Math.round(state.speed * 100) / 100;
    setText(pace, `${speed}×`);
    pace.setAttribute("aria-label", t("top.speed", { n: speed }));
  }

  const offs = [
    state.on("tick", () => {
      renderClock();
      renderSky();
    }),
    state.on("patch", (data) => {
      if (data.stock || data.citizens || data.removedCitizens) renderStock();
      if (data.sim) renderSpeed();
      if (data.climate) renderSky();
    }),
  ];
  const outside = (event) => {
    if (!larder.hidden && !larder.contains(event.target) && !node.contains(event.target)) toggleLarder();
  };
  document.addEventListener("pointerdown", outside);
  renderClock(true);
  renderSky(true);
  renderStock();
  renderSpeed();
  return {
    nodes: [node, larder],
    renderSpeed,
    dispose() {
      offs.forEach((off) => off());
      document.removeEventListener("pointerdown", outside);
    },
  };
}
