import { and, t } from "../i18n.js";
import { h } from "./dom.js";
import { isLive } from "./minds.js";

const CUT_MS = 420;
const CLOSE_UP = 14;
const ease = (k) => k * k * (3 - 2 * k);
const mix = (a, b, k) => a + (b - a) * k;

export function createCinema({ view, shots, calm = false, hint, onend }) {
  const caption = h("div.caption", { role: "status", "aria-live": "polite" });
  const veil = h("div.cut");
  const skip = h("button.btn.small", { type: "button", onclick: (event) => {
    event.stopPropagation();
    end();
  } }, hint);
  const node = h("section.cinema", { "aria-label": t("cinema.label"), onclick: () => end() }, h("i.bar"), h("i.bar"), veil, caption, skip);
  let frame = 0;
  let shot = null;
  let startedAt = 0;
  let ended = false;
  let cutTimer = 0;

  function unblocked({ from, to }) {
    const { yaw, tilt } = view.vantage?.(to) ?? to;
    return { from: { ...from, yaw: from.yaw + yaw - to.yaw, tilt: from.tilt + tilt - to.tilt }, to: { ...to, yaw, tilt } };
  }

  function begin(next) {
    shot = next.pose?.to.distance < CLOSE_UP ? { ...next, pose: unblocked(next.pose) } : next;
    next = shot;
    startedAt = performance.now();
    const { eyes, follow, focus, pose } = shot;
    if (eyes) view.setMode({ eyes });
    else if (follow) view.setMode({ follow });
    else {
      if (view.mode !== "god") view.setMode("god");
      if (pose) {
        view.rig?.lookAt(pose.from.x, pose.from.z, pose.from.distance);
        view.rig?.jump(pose.from);
      } else if (focus) {
        view.focus(focus, shot.distance ?? 6);
        view.face?.(focus);
      }
    }
    caption.classList.remove("shown");
    setTimeout(() => {
      if (shot !== next || ended) return;
      caption.replaceChildren(...[shot.title && h("strong", {}, shot.title), shot.text && h("p", {}, shot.text)].filter(Boolean));
      caption.classList.toggle("shown", Boolean(shot.title || shot.text));
    }, 500);
  }

  function advance() {
    const { value, done } = shots.next();
    if (done || !value) return end();
    if (!shot) return begin(value);
    if (value.flow || calm) return begin(value);
    veil.classList.add("shut");
    clearTimeout(cutTimer);
    shot = { ...shot, ms: Infinity, pose: null };
    cutTimer = setTimeout(() => {
      if (ended) return;
      begin(value);
      setTimeout(() => veil.classList.remove("shut"), 90);
    }, CUT_MS);
  }

  function loop() {
    if (ended) return;
    frame = requestAnimationFrame(loop);
    if (!shot) return;
    const k = Math.min(1, (performance.now() - startedAt) / shot.ms);
    if (shot.pose && !calm) {
      const { from, to } = shot.pose;
      const e = ease(k);
      view.rig?.jump(Object.fromEntries(Object.keys(from).map((key) => [key, key === "distance" ? Math.exp(mix(Math.log(from[key]), Math.log(to[key] ?? from[key]), e)) : mix(from[key], to[key] ?? from[key], e)])));
    }
    if (k >= 1) advance();
  }

  function end() {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(frame);
    clearTimeout(cutTimer);
    node.classList.add("gone");
    setTimeout(() => node.remove(), 700);
    onend?.();
  }

  return {
    node, end,
    start() {
      advance();
      frame = requestAnimationFrame(loop);
    },
  };
}

const dreamOf = (c) => c.arc?.goal ?? c.goal ?? "";
const outdoors = (c) => c.alive !== false && !c.inside && !c.sleeping;

export function inTheOpen(state) {
  const trees = [...state.nodes.values()].filter((n) => n.kind !== "berry");
  const walls = [...state.buildings.values()];
  return (c) => !trees.some((n) => Math.hypot(n.x + 0.5 - c.x, n.y + 0.5 - c.y) < 2) && !walls.some((b) => !["farm", "garden", "campfire"].includes(b.kind) && c.x > b.x - 0.8 && c.x < b.x + b.w + 0.8 && c.y > b.y - 0.8 && c.y < b.y + b.h + 0.8);
}

export function* openingShots({ state, calm }) {
  const center = state.world.center ?? { x: state.world.size / 2, y: state.world.size / 2 };
  const heart = { x: center.x, z: center.y };
  const people = state.living();
  yield {
    ms: 6500, title: t("opening.valley.title", { n: people.length }), text: t(isLive(state.minds) ? "opening.valley.text" : "opening.valley.offline"),
    pose: { from: { ...heart, distance: 88, yaw: 1.5, tilt: -0.34 }, to: { ...heart, distance: 44, yaw: 0.72, tilt: -0.24 } },
  };
  const cast = () => {
    const seen = inTheOpen(state);
    return state.living().filter(outdoors).sort((a, b) => Number(seen(b)) - Number(seen(a)) || Number(Boolean(b.thought)) - Number(Boolean(a.thought)) || Number(Boolean(b.talkingTo)) - Number(Boolean(a.talkingTo)));
  };
  const [first] = cast();
  if (first) yield { ms: 5200, focus: first.id, distance: 4.4, title: first.name, text: dreamOf(first) ? t("opening.wants", { goal: dreamOf(first) }) : first.trait };
  const others = cast().filter((c) => c.id !== first?.id);
  const second = others.find((c) => c.thought) ?? others[0];
  if (second) yield { ms: 5200, focus: second.id, distance: 4.4, title: second.name, text: second.thought ? t("opening.thinks", { thought: second.thought }) : dreamOf(second) ? t("opening.wants", { goal: dreamOf(second) }) : second.trait };
  const known = people.some((c) => c.belief?.divine || (c.belief?.seen ?? 0) > 1);
  yield {
    ms: 5600, title: t(known ? "opening.known.title" : "opening.unknown.title"), text: t(known ? "opening.known.text" : "opening.unknown.text"),
    pose: { from: { ...heart, distance: 9, yaw: -0.35, tilt: 0 }, to: { ...heart, distance: calm ? 9 : 27, yaw: 0.2, tilt: 0 } },
  };
}


export function* tourShots({ state, describe, latest }) {
  let last = null;
  let round = Math.floor(performance.now()) % 5;
  const told = new Set();
  const seen = [];
  const remember = (id) => {
    seen.push(id);
    if (seen.length > 6) seen.shift();
    last = id;
  };
  while (true) {
    round++;
    const open = inTheOpen(state);
    const center = state.world.center ?? { x: 36, y: 36 };
    const news = latest().find(({ event, place }) => !told.has(event) && place && !(place.citizen && state.citizens.get(place.citizen)?.inside));
    if (news) {
      told.add(news.event);
      const text = h("span", {}, describe.parts(news.event)).textContent;
      if (news.place.citizen) {
        remember(news.place.citizen);
        yield { ms: 8500, focus: news.place.citizen, distance: 5.4, text };
      } else {
        const b = state.buildings.get(news.place.building);
        const spot = b ? { x: b.x + b.w / 2, z: b.y + b.h / 2 } : { x: news.place.x, z: news.place.y };
        const yaw = round * 1.3;
        yield { ms: 8500, text, pose: { from: { ...spot, distance: 12, yaw, tilt: -0.1 }, to: { ...spot, distance: 8, yaw: yaw + 0.5, tilt: -0.14 } } };
      }
      continue;
    }
    const people = state.living().filter((c) => outdoors(c) && !seen.includes(c.id) && open(c));
    if (round % 5 === 0 || !people.length) {
      const marks = [center, ...state.world.landmarks];
      const mark = marks[round % marks.length];
      const spot = { x: mark.x, z: mark.y };
      const yaw = round * 0.9;
      yield { ms: 9500, pose: { from: { ...spot, distance: 34, yaw, tilt: -0.3 }, to: { ...spot, distance: 22, yaw: yaw + 0.55, tilt: -0.26 } } };
      continue;
    }
    const talkers = people.filter((c) => c.talkingTo && state.citizens.has(c.talkingTo));
    const star = talkers[0] ?? people.filter((c) => c.id !== last).sort((a, b) => Number(Boolean(b.thought)) - Number(Boolean(a.thought)))[round % Math.min(4, people.length)] ?? people[0];
    remember(star.id);
    if (talkers.length) {
      const other = state.citizens.get(star.talkingTo);
      seen.push(other.id);
      const spot = { x: (star.x + other.x) / 2, z: (star.y + other.y) / 2 };
      const yaw = Math.atan2(star.x - other.x, star.y - other.y) + Math.PI / 2 + (round % 2 ? 0.35 : -0.35);
      yield { ms: 9000, title: `${star.name} ${and(other.name)} ${other.name}`, pose: { from: { ...spot, distance: 5.6, yaw, tilt: -0.1 }, to: { ...spot, distance: 4.4, yaw: yaw + 0.3, tilt: -0.14 } } };
    } else if (round % 3 === 0) yield { ms: 8000, eyes: star.id, title: star.name, text: t("cinema.eyes") };
    else if (round % 3 === 1 && star.moving) yield { ms: 8000, follow: star.id, title: star.name, text: describe.taskLabel(star) };
    else yield { ms: 8000, focus: star.id, distance: 4.6, title: star.name, text: describe.taskLabel(star) };
  }
}
