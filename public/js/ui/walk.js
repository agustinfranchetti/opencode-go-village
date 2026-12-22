import { ITEM_IDS } from "/shared/content.js";
import { capitalize, t, tEnum } from "../i18n.js";
import { thing as named } from "./describe.js";
import { fill, h, isTouch } from "./dom.js";
import { icon } from "./icons.js";
import { iconButton } from "./widgets.js";

const GESTURES = [
  ["talk", "talk"], ["shout", "shout"], ["give", "give"], ["bless", "bless"], ["comfort", "comfort"], ["lead", "lead"], ["kneel", "kneel"], ["dance", "dance"], ["strike", "strike"],
];
const PROMPT_MS = 120;
const HINT_MS = 14000;
const idOf = (v) => (v && typeof v === "object" ? v.id : v) ?? null;

export function createWalk({ state, view, net, actions, describe }) {
  const up = h("button.up.leaf", { type: "button", onclick: () => actions.ascend() }, icon("ascend"), t("walk.back"), h("kbd", {}, "Esc"));
  const bodies = h("div.bodies", {}, ["human", "giant", "light"].map((form) => iconButton(form, t(`descend.${form}`), () => actions.wear(form), { class: "medal leaf" })));
  const prompt = h("button.prompt-e.leaf", { type: "button", hidden: true, onclick: () => interact() });
  const hints = h("ul.hints", { "aria-hidden": "true" }, [["move", "WASD"], ["run", "Shift"], ["talk", "E"], ["acts", "Q"], ["sky", "Esc"]].map(([id, key]) => h("li", {}, t(`walk.hint.${id}`), h("kbd", {}, key))));
  const wheel = h("div.wheel", { hidden: true, role: "menu", "aria-label": t("walk.acts") });
  const murmur = h("div.murmur.gesso", { hidden: true });
  const open = h("button.medal.leaf.acts-toggle", { type: "button", "aria-label": t("walk.acts"), dataset: { tip: t("walk.acts"), side: "up" }, onclick: () => toggleWheel() }, icon("hand", { size: 26 }));
  const node = h("div.walk", {}, h("span.reticle"), up, bodies, prompt, hints, wheel, murmur, open);
  let near = null;
  let promptKey = "";

  function target() {
    let found = null;
    try {
      found = view.nearestTarget?.() ?? null;
    } catch {}
    if (!found) return null;
    for (const kind of ["citizen", "building", "node"]) {
      const id = idOf(found[kind]);
      if (!id) continue;
      const thing = { citizen: state.citizens, building: state.buildings, node: state.nodes }[kind].get(id);
      if (thing) return { kind, id, thing };
    }
    return null;
  }

  function promptFor(found) {
    if (!found) return null;
    const { kind, thing } = found;
    if (kind === "citizen") return thing.alive === false ? null : ["talk", t("walk.talk", { name: thing.name })];
    if (kind === "building") {
      const site = thing.status === "site";
      return site || thing.kind === "farm" ? ["help_work", t(site ? "walk.help" : "walk.work", { name: named(thing.kind, thing.name) })] : null;
    }
    return thing.amount >= 1 ? ["gather", t("walk.gather", { item: tEnum("item", { tree: "wood", berry: "berries", rock: "stone" }[thing.kind]) })] : null;
  }

  function refresh() {
    near = target();
    const offer = actions.talking() || !wheel.hidden || !murmur.hidden ? null : promptFor(near);
    const key = offer ? `${near.id}${offer[1]}` : "";
    if (key !== promptKey) {
      promptKey = key;
      prompt.hidden = !offer;
      if (offer) fill(prompt, h("kbd", {}, "E"), icon(offer[0], { size: 24 }), offer[1]);
    }
    for (const [i, form] of ["human", "giant", "light"].entries()) bodies.children[i].setAttribute("aria-expanded", String(state.avatar.form === form));
  }

  function interact() {
    if (!near) return actions.toast(t("act.nobody"), { bad: true });
    if (near.kind === "citizen") return actions.talk(near.id);
    return perform(near.kind === "node" ? "gather" : "help", { target: near.id });
  }

  async function perform(kind, extra = {}) {
    try {
      const result = await net.act({ kind, ...extra });
      if (!result.ok) actions.toast(capitalize(result.reason) || t("act.failed"), { bad: true });
      return result.ok;
    } catch (error) {
      actions.toast(actions.explain(error), { bad: true });
      return false;
    }
  }

  function closeAsides() {
    const wasOpen = !wheel.hidden || !murmur.hidden;
    wheel.hidden = true;
    murmur.hidden = true;
    return wasOpen;
  }

  function gesture(kind) {
    closeAsides();
    const person = near?.kind === "citizen" ? near : null;
    if (kind === "shout") {
      const input = h("input.field", { type: "text", maxlength: 300, placeholder: t("act.shoutPlaceholder"), "aria-label": t("act.shout"), style: { flex: 1 } });
      fill(murmur, h("form.speak", { style: { width: "100%" }, onsubmit: (event) => {
        event.preventDefault();
        if (!input.value.trim()) return;
        perform("shout", { text: input.value.trim() });
        closeAsides();
      } }, input, h("button.btn.gold", { type: "submit" }, t("act.shout"))));
      murmur.hidden = false;
      document.exitPointerLock?.();
      return input.focus();
    }
    if (kind === "kneel" || kind === "dance") return perform(kind);
    if (!person) return actions.toast(t("act.nobody"), { bad: true });
    if (kind === "talk") return actions.talk(person.id);
    if (kind === "give") {
      fill(murmur, h("strong", {}, `${t("act.give")}: ${person.thing.name}`), h("div.goods", {}, ITEM_IDS.map((item) => h("button", { type: "button", "aria-label": tEnum("item", item), title: capitalize(tEnum("item", item)), onclick: () => {
        perform("give", { target: person.id, item, amount: 2 });
        closeAsides();
      } }, icon(item), h("small", {}, tEnum("item", item))))));
      murmur.hidden = false;
      document.exitPointerLock?.();
      return murmur.querySelector(".goods button").focus();
    }
    if (kind === "lead" && (person.thing.following || person.thing.ledByPlayer)) return perform("release", { target: person.id });
    return perform(kind, { target: person.id });
  }

  function toggleWheel() {
    murmur.hidden = true;
    wheel.hidden = !wheel.hidden;
    if (wheel.hidden) return;
    document.exitPointerLock?.();
    const person = near?.kind === "citizen" ? near.thing : null;
    const label = h("div.hub", {}, person ? person.name : t("walk.acts"));
    fill(wheel, label, GESTURES.map(([kind, glyph], i) => {
      const angle = (i / GESTURES.length) * Math.PI * 2 - Math.PI / 2;
      const needs = !["shout", "kneel", "dance"].includes(kind);
      const freed = kind === "lead" && person && state.citizens.get(near.id)?.following;
      const text = t(`act.${freed ? "release" : kind}`);
      return h("button.gesture.leaf", { type: "button", role: "menuitem", disabled: needs && !person, dataset: { act: kind }, style: { "--x": Math.cos(angle).toFixed(3), "--y": Math.sin(angle).toFixed(3) }, onclick: () => gesture(kind) },
        h("i", {}, String(i + 1)), icon(freed ? "release" : glyph, { size: 26 }), text);
    }));
    wheel.querySelector("button:not(:disabled)")?.focus({ preventScroll: true });
  }

  const stick = isTouch() ? createStick() : null;
  if (stick) node.append(stick.node);
  const timer = setInterval(refresh, PROMPT_MS);
  const hintTimer = setTimeout(() => hints.classList.add("gone"), HINT_MS);

  return {
    node, interact, toggleWheel, closeAsides,
    tap(chosen) {
      if (chosen.citizen && near?.id === chosen.citizen && !actions.talking()) actions.talk(chosen.citizen);
    },
    gestureAt: (i) => GESTURES[i] && gesture(GESTURES[i][0]),
    dispose() {
      clearInterval(timer);
      clearTimeout(hintTimer);
      stick?.dispose();
    },
  };
}

function createStick() {
  const knob = h("i");
  const node = h("div.stick", { "aria-hidden": "true" }, knob);
  let origin = null;
  const inReach = (x, y) => x < innerWidth * 0.42 && y > innerHeight * 0.4;
  const show = (x, y) => (knob.style.transform = `translate(${x * 42}px, ${y * 42}px)`);
  const down = (event) => {
    if (event.pointerType !== "touch" || event.target.closest?.("#hud") || !inReach(event.clientX, event.clientY)) return;
    origin = { id: event.pointerId, x: event.clientX, y: event.clientY };
  };
  const move = (event) => {
    if (event.pointerId !== origin?.id) return;
    const x = (event.clientX - origin.x) / 56;
    const y = (event.clientY - origin.y) / 56;
    const length = Math.max(1, Math.hypot(x, y));
    show(x / length, y / length);
  };
  const up = (event) => {
    if (event.pointerId !== origin?.id) return;
    origin = null;
    show(0, 0);
  };
  const pairs = [["pointerdown", down], ["pointermove", move], ["pointerup", up], ["pointercancel", up]];
  for (const [type, fn] of pairs) addEventListener(type, fn, true);
  return { node, dispose: () => pairs.forEach(([type, fn]) => removeEventListener(type, fn, true)) };
}
