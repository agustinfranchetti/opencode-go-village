import * as THREE from "three";
import { emotionOf } from "./behaviour.js";
import { BUBBLE_CSS } from "./fx/bubbleStyle.js";
import { EMOTES } from "./fx/emotes.js";
import { blocked, readingTime, settle, splitSpeech } from "./fx/speech.js";
import { clamp, smooth } from "./rig/builder.js";

const TONES = new Set(["warm", "neutral", "cold", "playful", "angry", "sad", "afraid"]);
const toneFor = (tone) => (tone === "hostile" ? "angry" : TONES.has(tone) ? tone : "neutral");
const LIMITS = {
  god: { speech: 5, thought: 2, dots: 5, emotes: 7, names: 7, range: 62, thoughtRange: 30, dotRange: 26, nameRange: 24 },
  near: { speech: 3, thought: 1, dots: 3, emotes: 5, names: 6, range: 24, thoughtRange: 9, dotRange: 11, nameRange: 9 },
};
const RISE = { house: 2, church: 3.4, townhall: 3, watchtower: 3.2, tavern: 2.6, storehouse: 2.2, workshop: 2, school: 2.4, kitchen: 2.1, shrine: 1.6, market: 1.6, statue: 1.4, well: 1, farm: 0.2, garden: 0.5, campfire: 0.3 };
const REACT_EMOTES = { stare: "stare", greet: "greet", kneel: "kneel", follow: "follow", flee: "fear" };
const STYLE_ID = "agent-village-voices";
const GOD = "player";
const head = new THREE.Vector3();
const view3 = new THREE.Vector3();

const element = (name, className) => {
  const node = document.createElement(name);
  if (className) node.className = className;
  return node;
};

const put = (node, key, value) => {
  if (node.dataset[key] !== value) node.dataset[key] = value;
};

class Voice {
  constructor(id, layer) {
    this.id = id;
    this.root = element("div", "voice");
    this.stem = element("div", "voice-stem");
    this.stack = element("div", "voice-stack");
    this.line = element("div", "voice-line");
    this.who = element("span", "who");
    this.words = element("span");
    this.dots = element("div", "voice-dots");
    this.dots.append(element("i"), element("i"), element("i"));
    this.badge = element("div", "voice-emote");
    this.name = element("div", "voice-name");
    this.line.append(this.who, this.words);
    this.stack.append(this.line, this.dots, this.badge, this.name);
    this.root.append(this.stem, this.stack);
    this.line.hidden = this.dots.hidden = this.badge.hidden = true;
    this.root.style.opacity = "0";
    layer.append(this.root);
    this.queue = [];
    this.current = null;
    this.emote = null;
    this.nextEmote = 0;
    this.shown = { line: false, dots: false, badge: null, name: false };
    this.alpha = 0;
    this.shift = 0;
    this.slide = 0;
    this.size = { w: 0, h: 0 };
    this.stale = true;
    this.hiddenBehind = false;
  }

  say(kind, text, options = {}) {
    const { now, size = 110, tone = "neutral", aimed = false, loud = false, who = null } = options;
    const parts = splitSpeech(text, size);
    if (!parts.length) return;
    if (kind === "thought" && this.current && this.current.kind !== "thought" && this.current.until > now) return;
    this.queue = parts.map((part, i) => ({ kind, text: part + (i < parts.length - 1 && !/[.!?…]$/.test(part) ? "…" : ""), tone, aimed, loud, who, seconds: readingTime(part) }));
    this.current = null;
    this.advance(now);
  }

  advance(now) {
    if (this.current && this.current.until > now) return;
    const next = this.queue.shift();
    this.current = next ? { ...next, until: now + next.seconds } : null;
    if (!next) return;
    this.words.textContent = next.text;
    this.who.textContent = next.who ?? "";
    this.who.hidden = !next.who;
    put(this.root, "kind", next.kind);
    put(this.root, "tone", next.tone);
    put(this.root, "aimed", next.aimed ? "1" : "");
    put(this.root, "loud", next.loud ? "1" : "");
    if (this.shown.line) {
      this.line.style.animation = "none";
      void this.line.offsetWidth;
      this.line.style.animation = "";
    }
    this.stale = true;
  }

  show({ line, dots, badge, name }) {
    const { shown } = this;
    if (shown.line === line && shown.dots === dots && shown.badge === badge && shown.name === name) return;
    this.line.hidden = !line;
    this.dots.hidden = !dots;
    if (shown.badge !== badge) {
      this.badge.hidden = !badge;
      if (badge) this.badge.innerHTML = EMOTES[badge];
    }
    put(this.root, "name", name ? "1" : "");
    this.shown = { line, dots, badge, name };
    this.stale = true;
  }

  measure() {
    if (this.stale) {
      this.size = { w: this.stack.offsetWidth, h: this.stack.offsetHeight };
      this.stale = false;
    }
    return this.size;
  }

  dispose() {
    this.root.remove();
  }
}

export function createBubbles({ camera, container = document.body, heightAt = () => 0, actors = {}, quality = "high" }) {
  if (!document.getElementById(STYLE_ID)) {
    const style = element("style");
    style.id = STYLE_ID;
    style.textContent = BUBBLE_CSS;
    document.head.append(style);
  }
  const layer = element("div", "voices");
  layer.setAttribute("aria-hidden", "true");
  container.append(layer);
  const voices = new Map();
  const people = new Map();
  const ticks = new Map();
  const buildings = new Map();
  let boxes = [];
  let avatar = null;
  let now = 0;
  let frame = 0;
  let level = quality;
  let near = false;
  let width = container.clientWidth || 1;
  let height = container.clientHeight || 1;
  let enabled = true;
  let walls = [];

  const voiceOf = (id) => {
    if (!voices.has(id)) voices.set(id, new Voice(id, layer));
    return voices.get(id);
  };

  const forget = (id) => {
    voices.get(id)?.dispose();
    voices.delete(id);
  };

  function emote(id, name, seconds = 2.6) {
    if (!EMOTES[name] || (!people.has(id) && id !== GOD)) return;
    const voice = voiceOf(id);
    voice.emote = { name, until: now + seconds };
    voice.nextEmote = now + seconds + 7;
  }

  function speak(id, text, options = {}) {
    if (id !== GOD && !people.has(id)) return;
    const { kind = "speech", tone, ...rest } = options;
    voiceOf(id).say(kind, text, { now, size: near ? 125 : 90, tone: toneFor(tone), ...rest });
  }

  const EVENTS = {
    say: (e) => speak(e.from, e.text, { tone: e.tone, aimed: e.to === GOD }),
    thought: (e) => speak(e.from, e.text, { kind: "thought" }),
    playerSay: (e) => (avatar?.active ? speak(GOD, e.text, { kind: "god" }) : speak(e.to, e.text, { kind: "god", who: "✦" })),
    rival: (e) => e.to && speak(e.to, e.text, { kind: "rival", who: e.name ?? null }),
    avatarAct: (e) => e.ok !== false && e.text && speak(GOD, e.text, { kind: "god", loud: e.kind === "shout" }),
    prayer(e) {
      speak(e.from, e.text, { tone: "warm" });
      emote(e.from, "kneel", 3.4);
    },
    react: (e) => emote(e.from, REACT_EMOTES[e.react]),
    bond: (e) => [e.a, e.b].forEach((id) => emote(id, e.kind, 3.4)),
    vote: (e) => emote(e.from, e.stance === "against" ? "against" : "for", 2.6),
    proposal: (e) => emote(e.by, "law", 3.2),
    goal: (e) => emote(e.from, "idea", 2.8),
    attack: (e) => emote(e.target, "fear", 2.4),
    died: (e) => forget(e.from),
  };

  function knowBuildings(list = [], removed = []) {
    for (const b of list) buildings.set(b.id, b);
    for (const id of removed) buildings.delete(id);
    boxes = [...buildings.values()].filter((b) => (RISE[b.kind] ?? 2) > 0.8 && b.status !== "site").map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h, rise: RISE[b.kind] ?? 2, floor: heightAt(b.x + b.w / 2, b.y + b.h / 2) }));
  }

  function anchor(id) {
    if (id === GOD) return avatar?.active ? actors.avatar?.headOf?.(head) ?? head.set(avatar.x, heightAt(avatar.x, avatar.y) + 1, avatar.y) : null;
    const known = actors.villagers?.headOf?.(id, head);
    if (known) return known;
    const t = ticks.get(id);
    return t ? head.set(t.x, heightAt(t.x, t.y) + 0.9, t.y) : null;
  }

  function considerEmote(voice, tick) {
    if (now < voice.nextEmote || !tick) return;
    const feeling = emotionOf(tick);
    voice.nextEmote = now + 6 + ((voice.id.length * 37 + frame) % 50) / 10;
    if (feeling) emote(voice.id, feeling, 2.4);
  }

  function locate(voice, state) {
    const { id } = voice;
    const own = id === GOD ? state.firstPerson && state.mode === "avatar" : state.hiddenId === id;
    if (own) return { x: width / 2, y: height * 0.76, distance: 0.1, caption: true };
    const tick = ticks.get(id);
    if (id !== GOD && (!tick || tick.alive === false || tick.inside)) return null;
    const at = anchor(id);
    if (!at) return null;
    view3.copy(at).setY(at.y + (id === GOD && avatar.form === "giant" ? 1.1 : near ? 0.24 : 0.34)).applyMatrix4(camera.matrixWorldInverse);
    if (view3.z > -0.25) return null;
    const distance = -view3.z * Math.tan((camera.fov * Math.PI) / 360) * 2;
    if ((frame + id.length + voices.size) % 9 === 0 || voice.checked === undefined) {
      voice.hiddenBehind = near && blocked(camera.position, at, boxes);
      voice.checked = true;
    }
    view3.applyMatrix4(camera.projectionMatrix);
    const across = (view3.x * 0.5 + 0.5) * width;
    const { left = 0, right = 0, bottom = 0 } = state.insets ?? {};
    const down = (0.5 - view3.y * 0.5) * height;
    if (across < left - 40 || across > width - right + 40 || down > height * 1.07 - bottom || view3.y > 1.3) return null;
    return { x: across, y: down, distance, caption: false, face: 0.21 * (id === GOD && avatar.form === "giant" ? 4 : 1) * (height / distance), drop: (near ? 0.24 : 0.34) * (height / distance) };
  }

  function update(dt, state = {}) {
    now += Math.min(dt, 0.25);
    frame++;
    if (state.avatar) avatar = state.avatar;
    const kind = state.mode ?? "god";
    near = kind === "eyes" || kind === "avatar";
    if (frame % 20 === 1) {
      width = container.clientWidth || width;
      height = container.clientHeight || height;
    }
    if (frame % 8 === 1) walls = state.walls?.() ?? [];
    put(layer, "near", near ? "1" : "");
    if (!enabled) return;
    const limits = LIMITS[near ? "near" : "god"];
    const { left = 0, right = 0, top = 0 } = state.insets ?? {};
    const thrift = level === "low" ? 0.6 : 1;
    const entries = [];
    for (const id of people.keys()) if (!voices.has(id)) voiceOf(id);
    for (const voice of voices.values()) {
      if (voice.current || voice.queue.length) voice.advance(now);
      const tick = ticks.get(voice.id);
      if (voice.emote && voice.emote.until < now) voice.emote = null;
      considerEmote(voice, tick);
      const place = locate(voice, state);
      if (!place) {
        voice.goal = 0;
        continue;
      }
      const chosen = state.selectedId === voice.id;
      const pointed = state.hoveredId === voice.id;
      const speaks = voice.current;
      const weight = (chosen ? 60 : 0) + (pointed ? 40 : 0) + (speaks?.aimed || speaks?.kind === "god" ? 50 : 0) + (speaks && speaks.kind !== "thought" ? 25 : 0) - place.distance;
      entries.push({ voice, place, tick, chosen, pointed, speaks, weight });
    }
    entries.sort((a, b) => b.weight - a.weight);
    const used = { speech: 0, thought: 0, dots: 0, emotes: 0, names: 0 };
    const allow = (what, wanted) => wanted && used[what] < Math.ceil(limits[what] * thrift) && Boolean(++used[what]);
    const visible = [];
    const faces = [];
    for (const { voice, place, chosen } of entries) if (place.face > 9 && faces.length < 14 && !voice.hiddenBehind) faces.push({ owner: voice.id, firm: chosen, x: place.x, y: place.y + place.drop - place.face * 0.25, r: place.face });
    for (const entry of entries) {
      const { voice, place, tick, chosen, pointed, speaks } = entry;
      const special = chosen || pointed;
      const d = place.distance;
      const veiled = voice.hiddenBehind && !special;
      const isThought = speaks?.kind === "thought";
      const line = Boolean(speaks) && allow(isThought ? "thought" : "speech", isThought ? (d < limits.thoughtRange || chosen) && !veiled : d < limits.range || special || speaks.aimed);
      const dots = !line && !place.caption && allow("dots", Boolean(tick?.busy) && !tick.sleeping && (d < limits.dotRange || chosen) && !veiled);
      const badge = !line && !dots && !place.caption && voice.emote && allow("emotes", d < limits.range * 0.8 && !veiled) ? voice.emote.name : null;
      const name = !place.caption && voice.id !== GOD && (pointed || chosen || allow("names", d < limits.nameRange && !veiled && (near || line)));
      voice.show({ line, dots, badge, name });
      put(voice.root, "chosen", chosen ? "1" : "");
      voice.root.classList.toggle("caption", place.caption);
      voice.goal = line || dots || badge || name ? (veiled ? 0.5 : 1) * (special || place.caption ? 1 : smooth(limits.range * 1.15, limits.range * 0.75, d)) : 0;
      if (!voice.goal) continue;
      const scale = place.caption ? 1 : near ? clamp(5.2 / Math.max(1, d), 0.62, 1.12) : clamp(1.18 - d * 0.0085, 0.72, 1.06);
      const { w, h } = voice.measure();
      const half = (w * scale) / 2;
      const west = left + half + 8;
      const x = clamp(place.x, west, Math.max(west, width - right - half - 8));
      visible.push({ entry, scale, box: { x, y: Math.max(place.y, top + h * scale + 8), w: w * scale, h: h * scale, still: !line, owner: voice.id }, z: Math.round(1000 - Math.min(d, 90) * 10 + (special ? 1000 : 0)) });
    }
    const laid = settle(visible.map((v) => v.box), { left, width: width - right, top: top + 6, faces, walls, reach: near ? 210 : 130 });
    visible.forEach(({ entry, scale, box, z }, i) => {
      const { voice } = entry;
      const { dx, shift, fits } = laid[i];
      if (!fits) voice.goal = 0;
      const pace = 1 - Math.exp(-13 * dt);
      const settled = voice.alpha < 0.05 ? 1 : pace;
      voice.shift += (shift - voice.shift) * settled;
      voice.slide += (dx - voice.slide) * settled;
      const y = box.y - voice.shift;
      voice.root.style.transform = `translate3d(${(box.x + voice.slide).toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
      if (voice.z !== z) voice.root.style.zIndex = voice.z = z;
      const run = Math.hypot(voice.slide, voice.shift);
      const stem = voice.shift > 0 && run > 11 && voice.shown.line && Math.abs(voice.slide) < Math.abs(voice.shift) * 1.3 ? Math.round((run - 3) / scale) : 0;
      const lean = stem ? Math.round((Math.atan2(voice.slide, voice.shift) * 180) / Math.PI) : 0;
      if (voice.stemLength !== stem || voice.lean !== lean) {
        Object.assign(voice, { stemLength: stem, lean });
        voice.stem.style.display = stem ? "block" : "none";
        voice.stem.style.height = `${stem}px`;
        voice.stem.style.transform = `rotate(${lean}deg)`;
      }
    });
    for (const voice of voices.values()) {
      const target = voice.goal ?? 0;
      voice.alpha += (target - voice.alpha) * (1 - Math.exp(-(target > voice.alpha ? 14 : 9) * dt));
      if (voice.alpha < 0.012 && target === 0) voice.alpha = 0;
      const opacity = voice.alpha.toFixed(2);
      if (voice.opacity === opacity) continue;
      voice.opacity = opacity;
      voice.root.style.opacity = opacity;
      voice.root.style.visibility = voice.alpha === 0 ? "hidden" : "visible";
    }
  }

  function know(citizen) {
    people.set(citizen.id, { ...people.get(citizen.id), ...citizen });
    const voice = voiceOf(citizen.id);
    const { name, color } = people.get(citizen.id);
    if (voice.name.textContent !== name) {
      voice.name.textContent = name ?? "";
      voice.stale = true;
    }
    if (/^#[0-9a-f]{3,8}$/i.test(color ?? "")) voice.root.style.setProperty("--accent", color);
  }

  return {
    init(snapshot) {
      for (const id of [...voices.keys()]) forget(id);
      people.clear();
      ticks.clear();
      buildings.clear();
      avatar = snapshot.avatar ?? null;
      knowBuildings(snapshot.world?.buildings);
      for (const citizen of snapshot.citizens ?? []) {
        know(citizen);
        ticks.set(citizen.id, citizen);
      }
    },
    tick(state) {
      if (state.avatar) avatar = state.avatar;
      for (const citizen of state.citizens ?? []) ticks.set(citizen.id, { ...ticks.get(citizen.id), ...citizen });
    },
    patch(change) {
      if (change.buildings || change.removedBuildings) knowBuildings(change.buildings, change.removedBuildings);
      for (const citizen of change.citizens ?? []) {
        know(citizen);
        if (!ticks.has(citizen.id)) ticks.set(citizen.id, citizen);
      }
      for (const id of change.removedCitizens ?? []) {
        people.delete(id);
        ticks.delete(id);
        forget(id);
      }
    },
    event: (e) => EVENTS[e.type]?.(e),
    update,
    pick: () => null,
    speak,
    emote,
    voice: (id) => voices.get(id) ?? null,
    setEnabled(value) {
      enabled = Boolean(value);
      layer.style.display = enabled ? "" : "none";
    },
    setQuality(next) {
      level = next;
    },
    dispose() {
      for (const id of [...voices.keys()]) forget(id);
      layer.remove();
    },
  };
}
