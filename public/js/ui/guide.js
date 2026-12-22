import { t } from "../i18n.js";
import { fill, h, isTouch } from "./dom.js";
import { inTheOpen } from "./cinema.js";
import { icon } from "./icons.js";

const LOOK_MS = 80;
const PATIENCE_MS = 75000;
const FLIGHT_MS = 5000;
const RESPITE_MS = 12000;
const GLANCE_MS = 400;
const HIDDEN_MS = 2000;

export function createGuide({ state, view, busy, onmeet, onend }) {
  const done = { talk: false };
  const words = h("div", {});
  const node = h("section.invite.leaf", { role: "status", "aria-live": "polite", hidden: true }, words,
    h("button.shut", { type: "button", "aria-label": t("guide.skip"), title: t("guide.skip"), onclick: () => end() }, icon("close", { size: 18 })));
  const beacon = h("button.beacon", { type: "button", hidden: true, tabindex: "-1", "aria-hidden": "true", onclick: () => step === "meet" && star && onmeet(star.id) }, h("i"));
  let step = null;
  let star = null;
  let chosenAt = 0;
  let alone = 0;
  let glancedAt = 0;
  let seenAt = performance.now();
  let since = performance.now();

  const steps = {
    meet: () => [icon("hand", { size: 28 }), h("div", {}, h("strong", {}, t("guide.meet", { name: star.name })), h("p", {}, t(isTouch() ? "guide.meet.touch" : "guide.meet.mouse")))],
    talk: () => [icon("talk", { size: 28 }), h("div", {}, h("strong", {}, t("guide.talk", { name: state.selectedCitizen()?.name })), h("p", {}, t("guide.talk.text")))],
    descend: () => [icon("human", { size: 28 }), h("div", {}, h("strong", {}, t("guide.descend")), h("p", {}, t("guide.descend.text")))],
  };

  function onScreen(c) {
    const p = view.project?.(c.x, c.y, 0.6);
    return p?.visible && p.x > 100 && p.x < innerWidth - 100 && p.y > Math.max(130, node.getBoundingClientRect().bottom + 44) && p.y < innerHeight - 190 ? p : null;
  }

  const unseen = () => performance.now() - seenAt > HIDDEN_MS;

  function glance() {
    if (!star || performance.now() - glancedAt < GLANCE_MS) return;
    glancedAt = performance.now();
    if (star.alive !== false && !star.inside && !view.hides?.(star.id)) seenAt = glancedAt;
  }

  function choose() {
    glance();
    const lost = star?.sleeping || unseen();
    if (star && star.alive !== false && !star.inside && !lost && (onScreen(star) || performance.now() - chosenAt < FLIGHT_MS)) return star;
    if (lost && performance.now() - chosenAt < FLIGHT_MS) return star;
    const outside = state.living().filter((c) => !c.inside);
    const awake = outside.filter((c) => !c.sleeping);
    const people = awake.length ? awake : outside;
    const open = inTheOpen(state);
    const mid = { x: innerWidth / 2, y: innerHeight * 0.45 };
    const shown = people.map((c) => [c, onScreen(c)]).filter(([c, p]) => p && !view.hides?.(c.id));
    const near = shown.sort(([c, a], [d, b]) => Number(open(d)) - Number(open(c)) || Math.hypot(a.x - mid.x, a.y - mid.y) - Math.hypot(b.x - mid.x, b.y - mid.y));
    return near[0]?.[0] ?? (star?.alive && !star.inside ? star : null) ?? people[0] ?? state.living()[0];
  }

  function place(box) {
    beacon.hidden = !box;
    if (!box) return;
    beacon.style.transform = `translate(${Math.round(box.x)}px, ${Math.round(box.y)}px)`;
    beacon.style.width = `${Math.round(box.w)}px`;
    beacon.style.height = `${Math.round(box.h)}px`;
    beacon.classList.toggle("soul", Boolean(box.soul));
  }

  function around(selector) {
    const rect = document.querySelector(selector)?.getBoundingClientRect();
    const free = rect?.width && document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)?.closest(selector);
    return free ? { x: rect.left - 6, y: rect.top - 6, w: rect.width + 12, h: rect.height + 12 } : null;
  }

  function look() {
    if (state.modeKind() === "avatar") return end();
    const quiet = busy() || state.modeKind() !== "god" || performance.now() < alone || Boolean(document.querySelector(".answer:not([hidden])"));
    const next = done.talk ? "descend" : state.selectedCitizen() ? "talk" : "meet";
    const previous = star;
    if (next === "meet") star = choose();
    if (!star) return;
    if (next !== step || (next === "meet" && star !== previous)) {
      if (next !== step) since = performance.now();
      if (next === "meet" && star !== previous) {
        chosenAt = seenAt = performance.now();
        if (!step) view.focus?.(star.id, 19);
      }
      step = next;
      fill(words, steps[step]());
    }
    if (step === "descend" && performance.now() - since > PATIENCE_MS) return end();
    node.hidden = quiet;
    document.body.classList.toggle("has-invite", !quiet);
    if (quiet) {
      since = performance.now();
      return place(null);
    }
    if (step === "meet") {
      const p = unseen() ? null : onScreen(star);
      place(p ? { x: p.x - 24, y: p.y - 34, w: 48, h: 62, soul: true } : around(`.saint[data-person="${star.id}"]`));
    } else place(around(step === "talk" ? ".card [data-act=talk]" : ".doorway"));
  }

  const off = state.on("feed", (e) => {
    if (e.type === "playerSay") done.talk = true;
    if (e.type === "power" && e.by === "player" && e.ok !== false) alone = performance.now() + RESPITE_MS;
  });
  const timer = setInterval(look, LOOK_MS);

  function end() {
    clearInterval(timer);
    off();
    node.remove();
    beacon.remove();
    document.body.classList.remove("has-invite");
    onend();
  }

  return { nodes: [beacon, node], end };
}
