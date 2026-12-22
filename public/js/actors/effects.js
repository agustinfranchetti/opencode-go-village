import * as THREE from "three";
import { createGlow } from "./fx/glow.js";
import { lightsFor } from "./fx/lights.js";
import { shakerOf } from "./fx/link.js";
import { Particles } from "./fx/particles.js";
import { createSigns } from "./fx/signs.js";
import { createBolts, createMeteors } from "./fx/sky.js";
import { clamp, smooth } from "./rig/builder.js";

const DIVINE = {
  player: { tint: "#ffc64d", pale: "#fff0bf", deep: "#ff8f1f", bolt: "#ffe2a0", sign: "player" },
  rival: { tint: "#a94dff", pale: "#e6c3ff", deep: "#5e12c9", bolt: "#c58bff", sign: "rival" },
};
const BUDGET = { high: [2600, 1800], medium: [1600, 1100], low: [800, 600] };
const DENSITY = { high: 1, medium: 0.7, low: 0.42 };
const LEAVES = ["#c9571f", "#e08a26", "#a93a1c", "#d9b13a"];
const PETALS = ["#f7c9d8", "#fff1f4", "#f2a9c0"];
const NEED_TINT = { food: "#ff9d4a", energy: "#7ec8ff", social: "#ff7fb0" };
const SKY_TINT = { clear: "#ffe08a", rain: "#7fb4ff", storm: "#8d8cff", snow: "#e6f3ff", fog: "#cfd6e0", spring: "#ff9fc4", summer: "#ffd24a", autumn: "#ff8b3d", winter: "#bfe3ff" };
const QUIET = new Set(["whisper", "persona", "need"]);

const rand = (a = 1, b) => (b === undefined ? (Math.random() * 2 - 1) * a : a + Math.random() * (b - a));
const spot = new THREE.Vector3();
const scratch = new THREE.Vector3();
const dark = new THREE.Color("#5b6690");
const bright = new THREE.Color("#ffffff");

export function createEffects({ scene, heightAt, camera, quality = "high", actors = null, view = null, onShake = shakerOf(view) }) {
  const [solidCount, glowCount] = BUDGET.high;
  const solid = new Particles(scene, { capacity: solidCount, order: 6 });
  const shine = new Particles(scene, { capacity: glowCount, additive: true, order: 8 });
  const signs = createSigns(scene, heightAt);
  const bolts = createBolts(scene);
  const meteors = createMeteors(scene);
  const halos = createGlow(scene, 96);
  const lights = lightsFor("effects", { scene, camera, quality });
  const buildings = new Map();
  const nodes = new Map();
  const lingering = [];
  const flares = [];
  let center = { x: 36, y: 36 };
  let density = DENSITY[quality] ?? 1;
  let now = 0;
  let light = 1;
  let season = "summer";
  let weather = "clear";
  let flies = 0;
  let falling = 0;
  let working = 0;
  let trees = [];
  let treesDirty = true;

  const ground = (x, z) => Math.max(0, heightAt(x, z));
  const amount = (n) => Math.max(1, Math.round(n * density));
  const near = (x, z, range = 90) => Math.hypot(camera.position.x - x, camera.position.z - z) < range + camera.position.y;
  const later = (seconds, run) => lingering.push({ at: now + seconds, run });
  const flare = (x, y, z, color, size, seconds, power = 1) => flares.push({ x, y, z, color, size, seconds, power, age: 0 });

  function shakeFrom(x, z, power, reach = 45) {
    const falloff = clamp(1 - Math.hypot(camera.position.x - x, camera.position.z - z) / (reach + camera.position.y));
    if (falloff > 0) onShake?.(power * falloff);
  }

  function dust(x, y, z, { count = 8, color = "#b89f7a", size = 0.3, spread = 0.3, rise = 0.35, life = 1.1, speed = 0.7, alpha = 0.5 } = {}) {
    for (let i = 0; i < amount(count); i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * rand(0.4, 1);
      solid.spawn({ x: x + Math.cos(a) * spread * Math.random(), y: y + rand(0.02, 0.12), z: z + Math.sin(a) * spread * Math.random(), vx: Math.cos(a) * v, vy: rise * rand(0.4, 1.2), vz: Math.sin(a) * v, drag: 2.6, life: life * rand(0.7, 1.3), size: size * rand(0.5, 1), grow: 2.4, color, alpha, frame: "smoke", spin: rand(0.8) });
    }
  }

  function chips(x, y, z, { count = 7, colors = ["#c99a62"], size = 0.06, speed = 1.4, up = 1.6, frame = "chip", life = 0.9 } = {}) {
    for (let i = 0; i < amount(count); i++) {
      solid.spawn({ x, y, z, vx: rand(speed), vy: up * rand(0.5, 1.2), vz: rand(speed), gravity: 6.5, floor: ground(x, z) + 0.02, bounce: 0.3, life: life * rand(0.7, 1.3), size: size * rand(0.6, 1.2), color: colors[Math.floor(Math.random() * colors.length)], frame, spin: rand(12), ease: 0.02 });
    }
  }

  function sparks(x, y, z, { count = 12, color = "#ffcf6a", fade = "#ff6a1a", speed = 2.2, up = 2, size = 0.045, life = 0.7, power = 2.4, gravity = 5 } = {}) {
    for (let i = 0; i < amount(count); i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * rand(0.3, 1);
      shine.spawn({ x, y, z, vx: Math.cos(a) * v, vy: up * rand(0.2, 1.2), vz: Math.sin(a) * v, gravity, drag: 0.8, floor: ground(x, z) + 0.02, bounce: 0.35, life: life * rand(0.6, 1.3), size: size * rand(0.6, 1.2), color, fade, power, stretch: 0.045, frame: "dot", ease: 0.02 });
    }
  }

  function rising(x, y, z, { count = 14, color = "#ffd36b", radius = 0.45, height = 1.2, size = 0.09, life = 1.5, power = 1.6, frame = "star", swirl = 2.5 } = {}) {
    for (let i = 0; i < amount(count); i++) {
      const a = Math.random() * Math.PI * 2;
      const r = radius * rand(0.5, 1);
      shine.spawn({ x: x + Math.cos(a) * r, y: y + Math.random() * height * 0.25, z: z + Math.sin(a) * r, vx: -Math.sin(a) * swirl * r, vz: Math.cos(a) * swirl * r, vy: height * rand(0.6, 1.2), attract: { x, y: y + height * 1.6, z, pull: swirl * swirl * 0.55, turn: 0 }, drag: 1.4, delay: Math.random() * 0.4, life: life * rand(0.6, 1.1), size: size * rand(0.6, 1.4), color, power, frame, spin: rand(2) });
    }
  }

  function splash(x, y, z, scale = 1) {
    for (let i = 0; i < amount(9 * scale); i++) solid.spawn({ x: x + rand(0.06), y: y + 0.02, z: z + rand(0.06), vx: rand(0.7) * scale, vy: rand(1.1, 2.3) * scale, vz: rand(0.7) * scale, gravity: 6.5, life: rand(0.35, 0.7), size: rand(0.035, 0.08) * scale, color: "#e4f4ff", alpha: 0.85, frame: "drop", stretch: 0.04, ease: 0.02 });
    signs.place("ring", x, z, { radius: 0.8 * scale, seconds: 1.3, color: "#a8d4ee", power: 0.5 });
  }

  function puff(position, color = "#efe6d2", count = 8) {
    dust(position.x, position.y, position.z, { count, color, size: 0.34, spread: 0.2, speed: 0.8, rise: 0.5 });
  }

  function footstep(x, y, z, run) {
    if (!near(x, z, 14)) return;
    const wet = y < 0.06;
    if (wet) return splash(x, 0.02, z, 0.35);
    if (weather === "snow" || season === "winter") return dust(x, y, z, { count: run ? 3 : 1, color: "#f3f8ff", size: 0.13, speed: 0.25, life: 0.7, alpha: 0.5 });
    if (weather === "rain" || weather === "storm") return splash(x, y + 0.02, z, 0.22);
    if (run || Math.random() < 0.35) dust(x, y, z, { count: run ? 3 : 1, size: 0.14, speed: 0.25, life: 0.7, alpha: 0.32 });
  }

  function stomp(position) {
    const { x, y, z } = position;
    dust(x, y, z, { count: 22, size: 0.85, spread: 0.7, speed: 2.2, rise: 0.5, life: 1.5, alpha: 0.45 });
    chips(x, y + 0.05, z, { count: 8, colors: ["#6d5a3f", "#7f9a45"], size: 0.09, speed: 1.6, up: 2.4 });
    signs.place("ring", x, z, { radius: 2.6, seconds: 0.9, color: "#8fa6ff", power: 0.7 });
    shine.spawn({ x, y: y + 0.12, z, life: 0.5, size: 2.2, color: "#7f94ff", alpha: 0.35 });
  }

  const IMPACTS = {
    wood: ({ x, y, z }) => chips(x, y, z, { count: 6, colors: ["#e0b985", "#c99a62", "#8a5a34"], size: 0.055 }),
    stone: ({ x, y, z }) => {
      chips(x, y, z, { count: 5, colors: ["#a9a29a", "#8b8580"], size: 0.05 });
      sparks(x, y, z, { count: 4, speed: 1.6, up: 1.2, size: 0.03, life: 0.35 });
      dust(x, y, z, { count: 2, color: "#cfc8bd", size: 0.16, life: 0.6, alpha: 0.35 });
    },
    soil: ({ x, y, z }) => {
      chips(x, y, z, { count: 5, colors: ["#6b4a2e", "#54371f"], size: 0.05, up: 1.4, speed: 0.8 });
      dust(x, y, z, { count: 2, color: "#9c7b54", size: 0.16, life: 0.7, alpha: 0.35 });
    },
    leaf: ({ x, y, z }) => chips(x, y, z, { count: 3, colors: ["#7aa83f", "#9cc257"], size: 0.06, frame: "leaf", up: 0.9, speed: 0.6 }),
    straw: ({ x, y, z }) => chips(x, y, z, { count: 5, colors: ["#ecd27a", "#d8b34f"], size: 0.09, frame: "straw", up: 1.2, speed: 0.8 }),
    seed: ({ x, y, z }) => chips(x, y, z, { count: 6, colors: ["#e6cf8e"], size: 0.025, frame: "drop", up: 0.5, speed: 0.7, life: 0.6 }),
    douse: ({ x, y, z }, from) => {
      const facing = from?.track?.facing ?? 0;
      for (let i = 0; i < 16; i++) solid.spawn({ x, y: y + 0.05, z, vx: Math.cos(facing) * rand(1.6, 3) + rand(0.35), vy: rand(1.3, 2.4), vz: Math.sin(facing) * rand(1.6, 3) + rand(0.35), gravity: 5.5, life: rand(0.6, 0.95), size: rand(0.07, 0.15), color: "#bfe2fb", alpha: 0.85, frame: "drop" });
    },
    drops: ({ x, y, z }) => chips(x, y, z, { count: 3, colors: ["#bfe2fb"], size: 0.035, frame: "drop", up: 0.2, speed: 0.35, life: 0.5 }),
    nail: ({ x, y, z }) => {
      sparks(x, y, z, { count: 3, speed: 1.2, up: 1, size: 0.028, life: 0.3 });
      dust(x, y, z, { count: 1, color: "#d9c49c", size: 0.14, life: 0.5, alpha: 0.35 });
    },
    spark: ({ x, y, z }) => sparks(x, y, z, { count: 9, speed: 1.7, up: 1.7, size: 0.035, life: 0.5 }),
    splash: ({ x, z }) => splash(x, 0.02, z, 0.6),
    steam: ({ x, y, z }) => solid.spawn({ x: x + rand(0.08), y: y + 0.1, z: z + rand(0.08), vx: rand(0.05), vy: 0.35, vz: rand(0.05), life: 1.4, size: 0.12, grow: 2.6, color: "#ffffff", alpha: 0.28, frame: "smoke", spin: rand(0.6) }),
    note: ({ x, y, z }) => solid.spawn({ x: x + rand(0.2), y, z: z + rand(0.2), vx: rand(0.15), vy: 0.42, vz: rand(0.15), life: 1.5, size: 0.17, color: ["#ffd35c", "#ff8fb2", "#8fd3ff"][Math.floor(Math.random() * 3)], frame: "note", rot: rand(0.3), wander: 0.8 }),
    heal: ({ x, y, z }) => shine.spawn({ x: x + rand(0.18), y: y + rand(0.1), z: z + rand(0.18), vy: 0.4, life: 1, size: 0.09, color: "#8dffb0", power: 1.6, frame: "cross", rot: 0 }),
    hit: ({ x, y, z }) => {
      shine.spawn({ x, y, z, life: 0.22, size: 0.45, grow: 1.8, color: "#fff2cc", power: 1.6, frame: "star" });
      sparks(x, y, z, { count: 5, speed: 1.8, up: 1.2, size: 0.03, life: 0.3 });
    },
  };

  function impact(kind, position, from) {
    if (near(position.x, position.z, 26)) IMPACTS[kind]?.(position, from);
  }

  function heal(position, scale = 1) {
    const { x, z } = position;
    const y = ground(x, z);
    for (let i = 0; i < amount(12 * scale); i++) shine.spawn({ x: x + rand(0.35), y: y + Math.random() * 0.7, z: z + rand(0.35), vy: rand(0.4, 0.9), delay: Math.random() * 0.6, life: rand(0.8, 1.5), size: rand(0.07, 0.13) * scale, color: "#7dffa8", power: 1.5, frame: "cross", rot: 0, wander: 0.4 });
    signs.place("circle", x, z, { radius: 0.75 * scale, seconds: 1.8, color: "#66f29a", power: 0.9 });
    flare(x, y + 0.6, z, "#6bff9f", 1.8 * scale, 1.4, 0.7);
  }

  function divine(position, by = "player", scale = 1, { beam = true, sign = true, height = 20 } = {}) {
    const { tint, pale, deep, sign: mark } = DIVINE[by] ?? DIVINE.player;
    const { x, z } = position;
    const y = ground(x, z);
    if (sign) signs.place(mark, x, z, { radius: 1.35 * scale, seconds: 2.3, color: tint, power: 1.3 });
    if (beam) signs.beam(x, z, { radius: 0.5 * scale, height, seconds: 1.5, color: tint, power: 1.1 });
    rising(x, y, z, { count: 14 * scale, color: pale, radius: 0.7 * scale, height: 1.6 * scale, size: 0.1 * Math.sqrt(scale) });
    if (by === "rival") for (let i = 0; i < amount(9 * scale); i++) solid.spawn({ x: x + rand(0.5) * scale, y: y + 0.1, z: z + rand(0.5) * scale, vx: rand(0.3), vy: rand(0.5, 1.1), vz: rand(0.3), life: rand(1, 1.9), size: 0.3 * scale, grow: 2.2, color: "#3a1560", fade: "#120522", alpha: 0.5, frame: "wisp", spin: rand(0.9), wander: 1.2 });
    else for (let i = 0; i < amount(5 * scale); i++) solid.spawn({ x: x + rand(0.6) * scale, y: y + rand(1.2, 2) * scale, z: z + rand(0.6) * scale, vx: rand(0.15), vy: -0.35, vz: rand(0.15), life: rand(1.6, 2.6), size: 0.13, color: "#fff6dd", frame: "feather", tumble: true, wander: 0.7, spin: rand(0.8) });
    flare(x, y + 1, z, by === "rival" ? deep : tint, 3 * scale, 1.3, 1);
  }

  function shockring(position, color = "#ffd77a", radius = 8, seconds = 1.1) {
    signs.place("ring", position.x, position.z, { radius, seconds, color, power: 0.5 });
  }

  function appear(position) {
    const { x, y, z } = position;
    puff(spot.set(x, y + 0.15, z), "#fff3da", 9);
    rising(x, y, z, { count: 9, color: "#ffe6a3", height: 1, size: 0.08 });
  }

  function death(position) {
    const { x, y, z } = position;
    for (let i = 0; i < amount(16); i++) shine.spawn({ x: x + rand(0.2), y: y + rand(0.2), z: z + rand(0.2), vx: rand(0.12), vy: rand(0.4, 1), vz: rand(0.12), delay: rand(0.4, 1.6), life: rand(1.6, 2.8), size: rand(0.04, 0.1), color: "#cfe3ff", fade: "#7f9dff", power: 1.4, wander: 0.9 });
    later(0.9, () => {
      shine.spawn({ x, y: ground(x, z) + 0.4, z, vy: 0.65, life: 3, size: 0.75, grow: 1.5, color: "#bcd4ff", alpha: 0.65, frame: "wisp", rot: 0, wander: 0.35 });
      signs.beam(x, z, { radius: 0.35, height: 9, seconds: 2.4, color: "#a9c4ff", power: 0.45 });
    });
  }

  function manifest(position, form, entering) {
    const { x, z } = position;
    const y = ground(x, z);
    const color = form === "giant" ? "#8aa0ff" : "#ffd070";
    const scale = { human: 1, giant: 3, light: 1.7 }[form] ?? 1;
    signs.beam(x, z, { radius: 0.75 * scale, height: 30, seconds: 1.9, color, power: 1.7 });
    signs.place("player", x, z, { radius: 1.7 * scale, seconds: 2.8, color, power: 1.5 });
    signs.place("ring", x, z, { radius: 5 * scale, seconds: 1.3, color, power: 0.5 });
    rising(x, y, z, { count: 40, color: form === "giant" ? "#c5d1ff" : "#fff0bf", radius: scale, height: 2.2 * scale, size: 0.12, life: 2.2 });
    dust(x, y, z, { count: 14, size: 0.5 * scale, spread: scale * 0.6, speed: 2 * scale, alpha: 0.35 });
    flare(x, y + scale, z, color, 7 * scale, 1.7, 1.2);
    shakeFrom(x, z, form === "giant" ? 0.7 : 0.25);
    if (!entering) for (let i = 0; i < amount(26); i++) shine.spawn({ x: x + rand(0.3) * scale, y: y + Math.random() * scale, z: z + rand(0.3) * scale, vy: rand(1.5, 4), life: rand(0.9, 1.8), size: rand(0.06, 0.15), color, power: 1.8, stretch: 0.05 });
  }

  function mote(x, y, z, color, scale = 1) {
    shine.spawn({ x, y, z, vx: rand(0.12), vy: rand(0.1, 0.45), vz: rand(0.12), life: rand(0.9, 2), size: rand(0.025, 0.07) * scale, color, power: 1.5, frame: Math.random() < 0.3 ? "star" : "dot", wander: 0.5 });
  }

  function strike(x, z, by) {
    const y = ground(x, z);
    const { bolt, tint } = DIVINE[by] ?? DIVINE.player;
    bolts.strike(x, y, z, { color: bolt });
    signs.place("scorch", x, z, { radius: 1.3, seconds: 16 });
    signs.place("ring", x, z, { radius: 4.5, seconds: 0.8, color: tint, power: 0.6 });
    sparks(x, y + 0.1, z, { count: 34, color: "#fff4d0", fade: tint, speed: 4.5, up: 4.5, size: 0.06, life: 0.9, power: 3 });
    chips(x, y + 0.1, z, { count: 12, colors: ["#3c2c20", "#5a4632", "#26201c"], size: 0.1, speed: 2.8, up: 3.6, life: 1.3 });
    dust(x, y, z, { count: 14, color: "#6f665e", size: 0.7, spread: 0.6, speed: 1.6, rise: 0.9, life: 2.2, alpha: 0.5 });
    burn(x, z, 1.1, 5);
    flare(x, y + 1.2, z, bolt, 13, 0.45, 2.2);
    shakeFrom(x, z, 0.45);
  }

  function burn(x, z, radius, seconds) {
    const until = now + seconds;
    const lick = () => {
      if (now > until) return;
      const k = clamp((until - now) / seconds);
      for (let i = 0; i < 2; i++) {
        const [px, pz] = [x + rand(radius) * k, z + rand(radius) * k];
        shine.spawn({ x: px, y: ground(px, pz) + 0.1, z: pz, vy: rand(0.6, 1.2), vx: rand(0.1), vz: rand(0.1), life: rand(0.4, 0.8), size: rand(0.22, 0.42) * (0.5 + k * 0.5), grow: 0.4, color: "#ffb347", fade: "#ff3b0a", power: 1.5, frame: "flame", rot: 0, ease: 0.2 });
      }
      if (Math.random() < 0.5) solid.spawn({ x: x + rand(radius) * 0.6, y: ground(x, z) + 0.5, z: z + rand(radius) * 0.6, vx: 0.2, vy: rand(0.6, 1), vz: 0.1, life: rand(1.8, 3), size: 0.4, grow: 3, color: "#4a4440", fade: "#8b857f", alpha: 0.4, frame: "smoke", spin: rand(0.6) });
      later(0.07 / Math.max(0.4, density), lick);
    };
    lick();
  }

  function meteor(x, z, by, splashes) {
    const { tint } = DIVINE[by] ?? DIVINE.player;
    let trail = 0;
    meteors.launch({
      x, y: ground(x, z), z, seconds: 0.62,
      onTrail(p, dt) {
        trail += dt * 150 * density;
        while (trail > 1) {
          trail--;
          shine.spawn({ x: p.x + rand(0.35), y: p.y + rand(0.35), z: p.z + rand(0.35), vx: -4 + rand(1), vy: 8 + rand(1), vz: -2.6 + rand(1), drag: 3, life: rand(0.35, 0.8), size: rand(0.8, 1.6), grow: 0.3, color: "#ffc061", fade: Math.random() < 0.3 ? tint : "#ff3a08", power: 1.7, frame: "flame" });
          if (Math.random() < 0.35) solid.spawn({ x: p.x + rand(0.4), y: p.y + rand(0.4), z: p.z + rand(0.4), vy: 1.2, life: rand(1.5, 3), size: rand(0.8, 1.4), grow: 2, color: "#4b423d", fade: "#9a918a", alpha: 0.42, frame: "smoke", spin: rand(0.6), delay: 0.1 });
        }
      },
      onImpact() {
        const y = ground(x, z);
        shakeFrom(x, z, 1.1, 80);
        flare(x, y + 1.5, z, "#ffb45a", 26, 0.9, 2.4);
        signs.place("ring", x, z, { radius: 14, seconds: 1.4, color: "#ff9a3d", power: 0.55 });
        signs.place("ring", x, z, { radius: 8, seconds: 0.9, color: tint, power: 0.6 });
        if (splashes) {
          for (let i = 0; i < 5; i++) splash(x + rand(1.6), 0.05, z + rand(1.6), 2.4);
          dust(x, 0.4, z, { count: 34, color: "#eaf5ff", size: 1.7, spread: 1.6, speed: 3, rise: 2.6, life: 2.4, alpha: 0.5 });
          return;
        }
        signs.place("scorch", x, z, { radius: 4.2, seconds: 26 });
        for (let i = 0; i < amount(60); i++) {
          const a = Math.random() * Math.PI * 2;
          const v = rand(2, 7);
          solid.spawn({ x, y: y + 0.4, z, vx: Math.cos(a) * v, vy: rand(3, 9), vz: Math.sin(a) * v, gravity: 10, floor: ground(x + Math.cos(a) * 3, z + Math.sin(a) * 3), bounce: 0.25, life: rand(1.2, 2.6), size: rand(0.1, 0.34), color: Math.random() < 0.4 ? "#7a6248" : "#3a302a", frame: "chip", spin: rand(12), ease: 0.01 });
        }
        sparks(x, y + 0.4, z, { count: 70, speed: 8, up: 8, size: 0.11, life: 1.3, power: 3, gravity: 7 });
        dust(x, y + 0.3, z, { count: 34, color: "#8d7a64", size: 2, spread: 1.4, speed: 5.5, rise: 0.8, life: 2.8, alpha: 0.6 });
        for (let i = 0; i < amount(22); i++) {
          const h = i / 22;
          shine.spawn({ x: x + rand(0.8), y: y + 0.4 + h, z: z + rand(0.8), vx: rand(0.8), vy: 1.5 + h * 6, vz: rand(0.8), drag: 1.2, life: rand(0.5, 1.1), size: rand(1.4, 2.6), color: "#ffab4a", fade: "#c81e02", power: 1.6, frame: "flame" });
          solid.spawn({ x: x + rand(0.8), y: y + 0.6 + h, z: z + rand(0.8), vx: rand(0.6), vy: 1.2 + h * 4.6, vz: rand(0.6), drag: 0.9, delay: 0.15, life: rand(3, 5.5), size: rand(1.2, 2), grow: 2.4, color: "#3c3430", fade: "#8d857e", alpha: 0.6, frame: "smoke", spin: rand(0.4) });
        }
        burn(x, z, 2.6, 9);
      },
    });
  }

  function areaOf(b) {
    return b && { x: b.x + (b.w ?? 0) / 2, z: b.y + (b.h ?? 0) / 2, w: b.w ?? 1, h: b.h ?? 1 };
  }

  function wave(b, { color = "#ffd36b", count = 26, frame = "star", dusty = true } = {}) {
    const a = areaOf(b);
    if (!a) return;
    const y = ground(a.x, a.z);
    for (let i = 0; i < amount(count * Math.sqrt(a.w * a.h) * 0.5); i++) {
      const side = Math.floor(Math.random() * 4);
      const u = rand(0.5);
      const px = a.x + (side < 2 ? (side ? 0.5 : -0.5) : u) * (a.w + 0.3);
      const pz = a.z + (side < 2 ? u : side === 2 ? 0.5 : -0.5) * (a.h + 0.3);
      if (dusty) solid.spawn({ x: px, y: y + 0.08, z: pz, vx: (px - a.x) * 0.5, vy: rand(0.2, 0.7), vz: (pz - a.z) * 0.5, drag: 1.8, life: rand(1, 2), size: rand(0.35, 0.7), grow: 2.2, color: "#cdb491", alpha: 0.5, frame: "smoke", spin: rand(0.6) });
      shine.spawn({ x: px, y: y + 0.1, z: pz, vy: rand(0.6, 1.9), delay: Math.random() * 0.7, life: rand(0.9, 1.8), size: rand(0.08, 0.17), color, power: 1.6, frame, wander: 0.5 });
    }
  }

  function confetti(b) {
    const a = areaOf(b);
    if (!a) return;
    const y = ground(a.x, a.z) + 1.4;
    for (let i = 0; i < amount(46); i++) solid.spawn({ x: a.x + rand(0.4), y, z: a.z + rand(0.4), vx: rand(1.9), vy: rand(2, 4.2), vz: rand(1.9), gravity: 3.4, drag: 0.9, floor: ground(a.x, a.z) + 0.03, life: rand(1.8, 3.2), size: rand(0.07, 0.12), color: ["#ffd35c", "#ff6f61", "#6fd3ff", "#8fe388", "#f7f1e3"][i % 5], frame: "petal", tumble: true, spin: rand(6) });
  }

  function collapse(b, tint = null) {
    const a = areaOf(b);
    if (!a) return;
    const y = ground(a.x, a.z);
    const reach = Math.hypot(a.w, a.h) / 2;
    dust(a.x, y + 0.2, a.z, { count: 34, color: "#b7a488", size: 1.1, spread: reach, speed: 2.4, rise: 0.9, life: 2.6, alpha: 0.6 });
    for (let i = 0; i < 6; i++) chips(a.x + rand(a.w / 2), y + rand(0.5, 1.4), a.z + rand(a.h / 2), { count: 6, colors: ["#a87b4c", "#7c5a39", "#b9b0a5", "#a9492f"], size: 0.15, speed: 2, up: 2.6, life: 1.7 });
    if (tint) signs.place("ring", a.x, a.z, { radius: reach + 3, seconds: 1, color: tint, power: 1.2 });
    shakeFrom(a.x, a.z, 0.35);
  }

  function hearts(x, y, z, kind) {
    const look = { love: ["heart", "#ff5d86"], friend: ["star", "#ffcf5c"], rival: ["crack", "#c04bff"] }[kind] ?? ["star", "#ffcf5c"];
    for (let i = 0; i < amount(kind === "love" ? 12 : 8); i++) solid.spawn({ x: x + rand(0.35), y: y + rand(0.15), z: z + rand(0.35), vx: rand(0.12), vy: rand(0.35, 0.8), vz: rand(0.12), delay: Math.random() * 0.9, life: rand(1.1, 1.9), size: rand(0.12, 0.22), color: look[1], frame: look[0], rot: rand(0.35), wander: 0.6 });
  }

  function heavens(color, by) {
    const { focus } = view?.state ?? {};
    const [x, z] = focus ? [focus.x, focus.z] : [center.x, center.y];
    signs.place("ring", x, z, { radius: 26, seconds: 2.6, color, power: 0.4 });
    signs.beam(x, z, { radius: 1.1, height: 40, seconds: 2.2, color, power: 1 });
    signs.place(DIVINE[by]?.sign ?? "player", x, z, { radius: 3.6, seconds: 3, color: DIVINE[by]?.tint ?? color, power: 1.1 });
    for (let i = 0; i < amount(70); i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * 15;
      const [px, pz] = [x + Math.cos(a) * r, z + Math.sin(a) * r];
      shine.spawn({ x: px, y: ground(px, pz) + 0.2, z: pz, vy: rand(1.2, 3.4), delay: r * 0.07, life: rand(1.1, 2.2), size: rand(0.1, 0.24), color, power: 1.5, frame: "star", wander: 0.8 });
    }
  }

  function placeOf(id) {
    if (!id) return null;
    const person = actors?.villagers?.positionOf?.(id, scratch) ?? actors?.animals?.positionOf?.(id, scratch);
    if (person) return { x: person.x, z: person.z };
    const area = areaOf(buildings.get(id));
    if (area) return area;
    const node = nodes.get(id);
    return node ? { x: node.x + 0.5, z: node.y + 0.5 } : null;
  }

  const POWERS = {
    lightning: (at, e) => strike(at.x, at.z, e.by),
    meteor: (at, e) => meteor(at.x, at.z, e.by, e.splash),
    spawn_animal: (at, e, all) => all.forEach((p) => puff(spot.set(p.x, ground(p.x, p.z) + 0.25, p.z), "#fff6e2", 10)),
    spawn_villager: (at, e, all) => all.forEach((p) => divine(p, e.by, 1.3)),
    revive: (at, e, all) => all.forEach((p) => (divine(p, e.by, 1.5), heal(p, 1.3))),
    heal: (at, e, all) => all.forEach((p) => heal(p, 1.2)),
    plant(at, e, all) {
      const radius = e.params.radius ?? 1.5;
      signs.place("circle", at.x, at.z, { radius: radius + 0.6, seconds: 2, color: "#8fe05a", power: 0.9 });
      for (const p of all.length ? all : [at]) for (let i = 0; i < amount(9); i++) {
        solid.spawn({ x: p.x + rand(0.35), y: ground(p.x, p.z) + 0.1, z: p.z + rand(0.35), vx: rand(0.7), vy: rand(1, 2.4), vz: rand(0.7), gravity: 2.4, drag: 1, life: rand(1, 2), size: rand(0.09, 0.17), color: i % 3 ? "#86c04a" : "#c9ea85", frame: "leaf", tumble: true, spin: rand(5), delay: Math.random() * 0.4 });
        shine.spawn({ x: p.x + rand(0.4), y: ground(p.x, p.z), z: p.z + rand(0.4), vy: rand(0.5, 1.6), life: rand(0.9, 1.6), size: 0.09, color: "#c9ff7d", power: 1.5, frame: "star", delay: Math.random() * 0.4 });
      }
    },
    terraform(at, e) {
      const radius = e.params.radius ?? 2;
      const wet = e.params.mode === "water";
      for (let i = 0; i < amount(18 * Math.sqrt(radius)); i++) {
        const a = Math.random() * Math.PI * 2;
        const [px, pz] = [at.x + Math.cos(a) * radius, at.z + Math.sin(a) * radius];
        if (wet) solid.spawn({ x: px, y: 0.2, z: pz, vy: rand(1.4, 3), vx: rand(0.5), vz: rand(0.5), gravity: 6, life: 0.9, size: 0.12, color: "#d9f0ff", frame: "drop", stretch: 0.04 });
        else dust(px, ground(px, pz), pz, { count: 1, size: 0.9, speed: 1, life: 1.9, alpha: 0.45 });
      }
      signs.place("ring", at.x, at.z, { radius: radius + 1.5, seconds: 1.1, color: DIVINE[e.by]?.tint, power: 1.2 });
      shakeFrom(at.x, at.z, 0.45);
    },
    build: (at, e, all) => all.forEach((p) => wave(buildings.get(p.id) ?? { x: at.x - 1.5, y: at.z - 1.5, w: 3, h: 3 }, { color: DIVINE[e.by]?.pale })),
    finish_building: (at, e, all) => all.forEach((p) => wave(buildings.get(p.id), { color: DIVINE[e.by]?.pale, count: 40 })),
    destroy: (at) => {
      dust(at.x, ground(at.x, at.z), at.z, { count: 20, size: 0.9, spread: 1, speed: 2, life: 1.8 });
      shakeFrom(at.x, at.z, 0.3);
    },
    kill: (at, e, all) => all.forEach((p) => curse(p, e.by)),
    give: (at, e, all) => all.slice(0, 12).forEach((p) => rising(p.x, ground(p.x, p.z) + 0.3, p.z, { count: 12, color: DIVINE[e.by]?.pale, height: 0.9 })),
    need(at, e, all) {
      const good = (e.params.amount ?? 1) > 0;
      for (const p of all.slice(0, 16)) {
        if (!good) curse(p, e.by, 0.6);
        else rising(p.x, ground(p.x, p.z), p.z, { count: 14, color: NEED_TINT[e.params.need] ?? "#ffd36b", height: 1.1 });
      }
    },
    move: (at, e, all) => all.slice(0, 12).forEach((p) => rising(p.x, ground(p.x, p.z), p.z, { count: 10, color: DIVINE[e.by]?.pale })),
    whisper: (at, e, all) => all.slice(0, 16).forEach((p) => whisper(p, e.by)),
    command: (at, e, all) => all.slice(0, 16).forEach((p) => {
      whisper(p, e.by);
      signs.place(DIVINE[e.by]?.sign ?? "player", p.x, p.z, { radius: 0.7, seconds: 1.6, color: DIVINE[e.by]?.tint, power: 1 });
    }),
    persona: (at, e, all) => all.slice(0, 16).forEach((p) => rising(p.x, ground(p.x, p.z), p.z, { count: 16, color: "#ff9fe0", swirl: 4 })),
    bond: (at, e, all) => all.slice(0, 12).forEach((p) => hearts(p.x, ground(p.x, p.z) + 1.1, p.z, (e.params.amount ?? 1) > 0 ? "love" : "rival")),
    stock(at, e) {
      const good = (e.params.amount ?? 1) > 0;
      rising(at.x, ground(at.x, at.z) + 0.4, at.z, { count: 26, color: good ? DIVINE[e.by]?.pale : "#b46bff", radius: 1.4, height: 2 });
    },
    weather: (at, e) => heavens(SKY_TINT[e.params.weather] ?? "#ffffff", e.by),
    season: (at, e) => heavens(SKY_TINT[e.params.season] ?? "#ffffff", e.by),
    time: (at, e) => heavens(e.params.hour > 6 && e.params.hour < 19 ? "#ffdf8a" : "#8fa0ff", e.by),
    law: (at, e) => heavens(DIVINE[e.by]?.pale, e.by),
    repeal: (at, e) => heavens(DIVINE[e.by]?.pale, e.by),
    omen: (at, e) => heavens(DIVINE[e.by]?.tint, e.by),
  };
  const UNSIGNED = new Set(["lightning", "meteor", "spawn_villager", "revive", "weather", "season", "time", "law", "repeal", "omen", "heal", "command"]);

  function whisper(p, by) {
    const { tint } = DIVINE[by] ?? DIVINE.player;
    const y = ground(p.x, p.z) + 1.1;
    for (let i = 0; i < amount(16); i++) {
      const k = i / 16;
      const a = k * 11;
      shine.spawn({ x: p.x + Math.cos(a) * (0.6 - k * 0.35), y: y + 1.6 * (1 - k), z: p.z + Math.sin(a) * (0.6 - k * 0.35), vy: -0.35, delay: k * 0.5, life: 0.9, size: 0.09, color: tint, power: 1.8, frame: "star" });
    }
  }

  function curse(p, by = "rival", scale = 1) {
    const y = ground(p.x, p.z);
    for (let i = 0; i < amount(16 * scale); i++) {
      const a = Math.random() * Math.PI * 2;
      solid.spawn({ x: p.x + Math.cos(a) * 0.4, y: y + Math.random() * 0.5, z: p.z + Math.sin(a) * 0.4, vx: -Math.sin(a) * 0.9, vy: rand(0.3, 1), vz: Math.cos(a) * 0.9, attract: { x: p.x, y: y + 1, z: p.z, pull: 2.2, turn: 0 }, drag: 0.6, life: rand(1.1, 2.1), size: rand(0.25, 0.5) * scale, grow: 1.8, color: by === "rival" ? "#48157a" : "#4a3410", fade: "#0d0614", alpha: 0.65, frame: Math.random() < 0.4 ? "wisp" : "smoke", spin: rand(1.4) });
    }
    signs.place(DIVINE[by]?.sign ?? "rival", p.x, p.z, { radius: 0.9 * scale, seconds: 1.9, color: DIVINE[by]?.deep, power: 1.1 });
  }

  function power(e) {
    if (e.ok === false) return;
    const params = e.params ?? {};
    const affected = (e.affected ?? []).map((id) => ({ id, ...placeOf(id) })).filter((p) => Number.isFinite(p.x));
    const own = placeOf(params.citizen ?? params.building ?? params.target);
    const at = Number.isFinite(params.x) ? { x: params.x, z: params.y } : own ?? affected[0] ?? { x: center.x, z: center.y };
    if (e.power === "build" && Number.isInteger(params.x)) Object.assign(at, areaOf(buildings.get(e.affected?.[0])) ?? { x: params.x + 1.5, z: params.y + 1.5 });
    POWERS[e.power]?.(at, { ...e, params, by: e.by === "rival" ? "rival" : "player" }, affected.length ? affected : own ? [at] : []);
    if (!UNSIGNED.has(e.power)) divine(at, e.by === "rival" ? "rival" : "player", QUIET.has(e.power) ? 0.8 : 1.2, { beam: !QUIET.has(e.power) });
  }

  const EVENTS = {
    power,
    site: (e) => wave(buildings.get(e.building), { count: 14, color: "#ffe9b0" }),
    built(e) {
      const b = buildings.get(e.building);
      wave(b, { count: 34, color: "#ffe08a" });
      confetti(b);
    },
    destroyed: (e) => collapse(buildings.get(e.building)),
    revived: (e) => {
      const p = placeOf(e.from);
      if (p) signs.beam(p.x, p.z, { radius: 0.7, height: 18, seconds: 2, color: "#fff0bf", power: 1.2 });
    },
    arrived(e) {
      const p = placeOf(e.from);
      if (p) appear(spot.set(p.x, ground(p.x, p.z), p.z));
    },
    bond(e) {
      for (const id of [e.a, e.b]) {
        const p = placeOf(id);
        if (p) hearts(p.x, ground(p.x, p.z) + 1.1, p.z, e.kind);
      }
    },
    prayer(e) {
      const p = placeOf(e.from);
      if (!p) return;
      signs.beam(p.x, p.z, { radius: 0.3, height: 12, seconds: 2.6, color: "#fff0c4", power: 0.55 });
      for (let i = 0; i < amount(14); i++) shine.spawn({ x: p.x + rand(0.2), y: ground(p.x, p.z) + rand(0.4, 0.9), z: p.z + rand(0.2), vy: rand(0.7, 1.5), delay: Math.random() * 1.4, life: rand(1.6, 2.6), size: 0.08, color: "#fff0c4", power: 1.4, frame: "star", wander: 0.4 });
    },
    gift(e) {
      const from = e.from === "player" ? actors?.avatar?.positionOf?.() : placeOf(e.from);
      const to = placeOf(e.to);
      if (!to) return;
      const y = ground(to.x, to.z) + 0.6;
      if (from) for (let i = 0; i < amount(12); i++) {
        const k = i / 12;
        shine.spawn({ x: from.x + (to.x - from.x) * k, y: y + Math.sin(k * Math.PI) * 0.4, z: from.z + (to.z - from.z) * k, vy: 0.1, delay: k * 0.45, life: 0.7, size: 0.08, color: "#ffe08a", power: 1.6, frame: "star" });
      }
      rising(to.x, y - 0.3, to.z, { count: 9, color: "#ffe9a8", height: 0.8 });
    },
    attack(e) {
      const p = placeOf(e.target);
      if (!p) return;
      const y = ground(p.x, p.z) + 0.6;
      shine.spawn({ x: p.x, y, z: p.z, life: 0.3, size: 0.8, grow: 1.7, color: "#ffe1c2", power: 1.8, frame: "star" });
      sparks(p.x, y, p.z, { count: 9, color: "#ffb199", fade: "#c0291a", speed: 2, up: 1.5 });
    },
    killed(e) {
      const p = placeOf(e.animal);
      if (p) dust(p.x, ground(p.x, p.z) + 0.1, p.z, { count: 10, color: "#d8ccb6", size: 0.4 });
    },
    law: () => {
      const hall = [...buildings.values()].find((b) => b.kind === "townhall");
      if (hall) confetti(hall);
    },
    trade(e) {
      const p = placeOf(e.from);
      if (p) rising(p.x, ground(p.x, p.z) + 0.2, p.z, { count: 18, color: e.founded ? "#ffd35c" : "#a8e0ff", height: 1.2 });
    },
    ate(e) {
      const p = placeOf(e.from);
      if (p && near(p.x, p.z, 14)) chips(p.x, ground(p.x, p.z) + 0.8, p.z, { count: 4, colors: ["#e8c187", "#c98d4b"], size: 0.025, up: 0.5, speed: 0.3, frame: "drop", life: 0.6 });
    },
    react(e) {
      const p = placeOf(e.from);
      if (!p) return;
      const y = ground(p.x, p.z) + 1;
      if (e.react === "kneel") rising(p.x, y - 1, p.z, { count: 9, color: "#fff0bf", height: 0.9 });
      if (e.react === "flee") dust(p.x, y - 1, p.z, { count: 7, size: 0.28, speed: 1.1 });
    },
    avatarAct(e) {
      if (e.ok === false) return;
      const own = actors?.avatar?.positionOf?.(new THREE.Vector3());
      const target = placeOf(e.target);
      if (e.kind === "bless" && target) heal(target, 1.1);
      if (e.kind === "comfort" && target) hearts(target.x, ground(target.x, target.z) + 1, target.z, "love");
      if (e.kind === "strike" && target) {
        const y = ground(target.x, target.z);
        if (actors?.avatar?.form === "human") {
          shine.spawn({ x: target.x, y: y + 0.6, z: target.z, life: 0.3, size: 1.1, grow: 1.6, color: "#fff0c0", power: 1.8, frame: "star" });
          sparks(target.x, y + 0.6, target.z, { count: 18, speed: 3 });
        } else {
          signs.place("ring", target.x, target.z, { radius: 4, seconds: 0.8, color: "#ffd36b", power: 1.5 });
          dust(target.x, y, target.z, { count: 20, size: 0.8, speed: 3 });
          sparks(target.x, y + 0.3, target.z, { count: 26, speed: 4, up: 4 });
        }
      }
      if (e.kind === "lead" && target) signs.place("player", target.x, target.z, { radius: 0.8, seconds: 1.5, color: "#ffd36b", power: 1 });
      if (["help", "gather"].includes(e.kind) && target) sparks(target.x, ground(target.x, target.z) + 0.5, target.z, { count: 12, color: "#ffe9a8" });
      if (e.kind === "dance" && own) for (let i = 0; i < 6; i++) later(i * 0.4, () => IMPACTS.note({ x: own.x + rand(0.4), y: own.y + 1.3, z: own.z + rand(0.4) }));
    },
    weather: (e) => (weather = e.weather ?? weather),
    season: (e) => (season = e.season ?? season),
  };

  function indexWorld(change) {
    for (const node of change.nodes ?? []) {
      const before = nodes.get(node.id);
      nodes.set(node.id, node);
      if (!before && change.live) puff(spot.set(node.x + 0.5, ground(node.x + 0.5, node.y + 0.5) + 0.1, node.y + 0.5), "#cfe3a0", 3);
      treesDirty = true;
    }
    for (const id of change.removedNodes ?? []) {
      const gone = nodes.get(id);
      if (gone?.kind === "tree") {
        const [x, z] = [gone.x + 0.5, gone.y + 0.5];
        const y = ground(x, z);
        dust(x, y + 0.1, z, { count: 10, color: "#a8936d", size: 0.5, spread: 0.6 });
        for (let i = 0; i < amount(18); i++) solid.spawn({ x: x + rand(0.7), y: y + rand(0.4, 2), z: z + rand(0.7), vx: rand(0.7), vy: rand(0, 1), vz: rand(0.7), gravity: 1.6, drag: 1.4, floor: y + 0.03, life: rand(1.4, 2.6), size: rand(0.08, 0.15), color: season === "autumn" ? LEAVES[i % 4] : "#7fae48", frame: "leaf", tumble: true, spin: rand(4) });
      }
      nodes.delete(id);
      treesDirty = true;
    }
    for (const b of change.buildings ?? []) buildings.set(b.id, b);
    for (const id of change.removedBuildings ?? []) later(1.5, () => buildings.delete(id));
  }

  function ambient(dt) {
    const { x: cx, y: cy, z: cz } = camera.position;
    const focus = view?.state?.focus ?? { x: cx, z: cz };
    const calm = weather === "clear" || weather === "fog";
    const height = cy - ground(cx, cz);
    if (height > 45) return;
    if (light < 0.3 && calm && (season === "summer" || season === "spring")) {
      flies += dt * 16 * density;
      while (flies > 1) {
        flies--;
        const a = Math.random() * Math.PI * 2;
        const r = rand(2, 14);
        const [x, z] = [focus.x + Math.cos(a) * r, focus.z + Math.sin(a) * r];
        if (heightAt(x, z) < 0.05) continue;
        shine.spawn({ x, y: ground(x, z) + rand(0.2, 1.1), z, vx: rand(0.2), vy: rand(0.08), vz: rand(0.2), life: rand(2.5, 5), size: rand(0.06, 0.1), color: "#d8ff5c", power: 2.4, wander: 0.55, ease: 0.3 });
      }
    }
    if (season === "autumn" || season === "spring") {
      if (treesDirty) {
        trees = [...nodes.values()].filter((n) => n.kind === "tree");
        treesDirty = false;
      }
      falling += dt * 11 * density * (weather === "storm" ? 2 : 1) * (season === "spring" ? 0.5 : 1);
      for (; falling > 1; falling--) {
        for (let attempt = 0; attempt < 7; attempt++) {
          const tree = trees[Math.floor(Math.random() * trees.length)];
          if (!tree || Math.hypot(tree.x - focus.x, tree.y - focus.z) > 18) continue;
          const [x, z] = [tree.x + 0.5 + rand(0.7), tree.y + 0.5 + rand(0.7)];
          const palette = season === "autumn" ? LEAVES : PETALS;
          solid.spawn({ x, y: ground(x, z) + rand(1.1, 2.2), z, vx: 0.3, vy: -0.2, vz: 0.16, gravity: 0.18, drag: 0.5, wander: 1.3, floor: ground(x, z) + 0.03, life: rand(4, 7), size: season === "autumn" ? rand(0.1, 0.16) : rand(0.05, 0.08), color: palette[Math.floor(Math.random() * palette.length)], frame: season === "autumn" ? "leaf" : "petal", tumble: true, spin: rand(2) });
          break;
        }
      }
    }
    if (light > 0.45 && calm && height < 14) {
      if (Math.random() < dt * 7 * density) {
        const [x, z] = [focus.x + rand(7), focus.z + rand(7)];
        shine.spawn({ x, y: ground(x, z) + rand(0.4, 2.4), z, vx: 0.12, vy: rand(0.04), vz: 0.08, life: rand(3, 6), size: rand(0.012, 0.028), color: "#fff2cf", power: 1, alpha: 0.7, wander: 0.2, ease: 0.3 });
      }
    }
  }

  function construction(dt) {
    working += dt;
    if (working < 0.5) return;
    working = 0;
    for (const b of buildings.values()) {
      if (b.status !== "site" || !(b.laborDone > 0) || b.laborDone >= (b.labor ?? Infinity) || !near(b.x, b.y, 26)) continue;
      if (b.laborDone === b.seenLabor) continue;
      b.seenLabor = b.laborDone;
      const [x, z] = [b.x + Math.random() * b.w, b.y + Math.random() * b.h];
      dust(x, ground(x, z) + rand(0.1, 0.8), z, { count: 3, color: "#dcc9a5", size: 0.3, life: 1.3, alpha: 0.4 });
    }
  }

  function update(dt, state = {}) {
    const step = Math.min(dt, 0.1);
    now += step;
    if (typeof state.light === "number") light = state.light;
    if (state.season) season = state.season;
    if (state.weather) weather = state.weather;
    for (let i = lingering.length - 1; i >= 0; i--) if (lingering[i].at <= now) lingering.splice(i, 1)[0].run();
    ambient(step);
    construction(step);
    halos.begin();
    lights.begin();
    for (let i = flares.length - 1; i >= 0; i--) {
      const f = flares[i];
      f.age += step / f.seconds;
      if (f.age >= 1) {
        flares.splice(i, 1);
        continue;
      }
      const k = (1 - f.age) ** 1.7 * smooth(0, 0.08, f.age);
      halos.halo(f.x, f.y, f.z, f.size * 0.6, f.color, 0.4 * k * f.power);
      halos.pool(f.x, ground(f.x, f.z) + 0.06, f.z, f.size, f.color, 0.3 * k * f.power * (1.2 - light * 0.7));
      lights.request(f.x, f.y + 0.6, f.z, f.color, 7 * k * f.power, f.size * 1.6 + 3, 5);
    }
    bolts.update(step, (b, strength) => lights.request(b.x, b.y + 2.5, b.z, b.color, 60 * strength, 26, 20));
    meteors.update(step, now, (p) => {
      halos.halo(p.x, p.y, p.z, 7, "#ff9d45", 0.6);
      lights.request(p.x, p.y, p.z, "#ff9440", 40, 30, 20);
    });
    halos.end();
    lights.end();
    solid.uniforms.uLight.value.copy(dark).lerp(bright, clamp(light * 1.15)).multiplyScalar(0.32 + 0.68 * light);
    signs.update(step);
    solid.update(step);
    shine.update(step);
  }

  return {
    init(snapshot) {
      buildings.clear();
      nodes.clear();
      lingering.length = 0;
      center = snapshot.world?.center ?? center;
      season = snapshot.climate?.season ?? season;
      weather = snapshot.climate?.weather ?? weather;
      indexWorld(snapshot.world ?? {});
    },
    tick(state) {
      if (typeof state.light === "number") light = state.light;
      if (state.weather) weather = state.weather;
    },
    patch: (change) => indexWorld({ ...change, live: true }),
    event: (e) => EVENTS[e.type]?.(e),
    update,
    pick: () => null,
    impact, footstep, stomp, appear, death, puff, splash, manifest, divine, heal, shockring, mote, strike, meteor, curse, heavens,
    get counts() {
      return { solid: solid.active.length, shine: shine.active.length };
    },
    setQuality(next) {
      density = DENSITY[next] ?? 1;
      [solid.limit, shine.limit] = BUDGET[next] ?? BUDGET.high;
    },
    dispose() {
      for (const part of [solid, shine, signs, bolts, meteors, halos, lights]) part.dispose();
    },
  };
}
