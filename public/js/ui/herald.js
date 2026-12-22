import { t } from "../i18n.js";
import { isErrand } from "./describe.js";
import { h } from "./dom.js";
import { icon } from "./icons.js";
import { portrait } from "./portrait.js";

const WEIGHTS = {
  died: 5, revived: 4, law: 4, prayer: 3, arrived: 3, attack: 4, proposal: 3, bond: 3, repealed: 3, destroyed: 3,
  built: 3, trade: 2, season: 2, rejected: 2, rival: 2, sighting: 2,
};
const TALES = {
  meteor: 5, giant: 4, glow: 4, fire: 5, birth: 5, fading: 4, fireLost: 4, wedding: 4, fever: 4, funeral: 4, accident: 4, wolvesNear: 4, bearNear: 4, foundling: 4, hungry: 4, quarrel: 4, orphan: 4, arcDone: 4, answered: 4, lean: 4, expecting: 4,
  envy: 2, steps: 2, recovered: 2, shoal: 2, herd: 2, storyNight: 2, unanswered: 2, arcLost: 2,
};
const SILENT = new Set(["say", "playerSay", "thought", "goal", "task", "taskDone", "react", "vote", "ate", "gathered", "avatarAct", "avatar", "site", "day", "weather", "thunder", "gift", "killed", "mind", "power"]);
const LIFE_MS = { 2: 7000, 3: 10000, 4: 16000, 5: 24000 };
const QUIET_MS = 2600;

export function weightOf(e) {
  if (e.type === "tale") return TALES[e.kind] ?? 3;
  if (e.type === "power") return e.ok === false || e.by === "player" || isErrand(e) || e.power === "meteor" ? 0 : ["lightning", "kill", "destroy"].includes(e.power) ? 5 : 3;
  if (e.type === "trade" && !e.founded) return 0;
  if (e.type === "sighting" && e.first === false) return 0;
  if (e.type === "bond") return e.kind === "love" ? 4 : 3;
  if (e.type in WEIGHTS) return WEIGHTS[e.type];
  return !SILENT.has(e.type) && typeof e.text === "string" && e.text ? 3 : 0;
}

export function placeOf(e, state) {
  const { params = {} } = e;
  const people = [e.from, e.a, e.b, e.type === "attack" ? e.target : null, params.citizen, e.affected?.length === 1 ? e.affected[0] : null, e.by].filter((id) => state.citizens.has(id));
  const building = [e.building, params.building].find((id) => state.buildings.has(id));
  if (building && (e.type === "built" || !people.length)) return { building };
  if (people.length) return { citizen: people[0] };
  if (Number.isFinite(e.x) && Number.isFinite(e.y)) return { x: e.x, y: e.y };
  if (Number.isFinite(params.x) && Number.isFinite(params.y)) return { x: params.x, y: params.y };
  return null;
}

export function createHerald({ state, describe, actions }) {
  const node = h("ol.herald", { "aria-live": "polite", "aria-label": t("herald.label") });
  const notices = new Set();
  let spokeAt = 0;

  function drop(notice, slow = true) {
    if (!notices.delete(notice)) return;
    clearTimeout(notice.timer);
    notice.node.classList.add("gone");
    setTimeout(() => notice.node.remove(), slow ? 500 : 0);
  }

  function room() {
    if (state.modeKind() === "avatar") return 2;
    return innerWidth < 760 ? 1 : innerHeight < 800 ? 3 : 4;
  }

  function post({ key, weight, tone, glyph, face, content, onopen, life, razed = false }) {
    for (const known of notices) if (known.key === key) drop(known, false);
    const calm = [...notices].sort((a, b) => a.weight - b.weight || a.at - b.at);
    while (notices.size >= room() && calm.length) {
      const weakest = calm.shift();
      if (weakest.weight > weight) return;
      drop(weakest, false);
    }
    const body = [h("span.crest", {}, face ? portrait(face, { size: 34 }) : icon(glyph, { size: 21 })), h("span.news", {}, content)];
    const open = onopen && state.modeKind() !== "avatar";
    const notice = {
      key, weight, at: performance.now(),
      node: h("li.notice", { class: `${tone} w${weight}` },
        open ? h("button", { type: "button", onclick: () => {
          drop(notice);
          onopen();
        } }, body, icon("eyes", { size: 18 })) : h("div", {}, body)),
    };
    const expire = () => (notice.timer = setTimeout(() => drop(notice), life ?? LIFE_MS[weight] ?? 9000));
    notice.node.addEventListener("pointerenter", () => clearTimeout(notice.timer));
    notice.node.addEventListener("pointerleave", expire);
    expire();
    if (razed) notice.razed = true;
    notices.add(notice);
    node.append(notice.node);
  }

  return {
    node, post,
    event(e) {
      const weight = weightOf(e);
      if (!weight) return;
      if (e.type === "tale" && ["meteor", "fireLost"].includes(e.kind)) for (const known of [...notices]) if (known.razed) drop(known, false);
      const now = performance.now();
      if (weight < 4 && now - spokeAt < QUIET_MS) return;
      if (weight === 2 && notices.size >= 2) return;
      spokeAt = now;
      const place = placeOf(e, state) ?? (e.building && e.type !== "destroyed" ? { building: e.building } : null);
      const face = place?.citizen && !["law", "built"].includes(e.type) ? state.citizens.get(place.citizen) : null;
      const text = h("span", {}, describe.parts(e)).textContent;
      const open = place ? () => actions.goTo(place) : ["law", "repealed", "rejected", "proposal"].includes(e.type) ? () => actions.openBook("law") : e.type === "rival" ? () => actions.toggle("rival") : null;
      post({ key: `${e.type}${e.kind ?? ""}${e.from ?? e.a ?? e.id ?? e.building ?? ""}`, weight, tone: describe.tone(e), glyph: describe.icon(e), face, content: text, onopen: ["law", "proposal"].includes(e.type) ? () => actions.openBook("law") : open, razed: e.type === "destroyed" });
    },
    clear() {
      for (const notice of notices) drop(notice, false);
    },
  };
}
