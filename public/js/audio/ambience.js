import { createInstruments } from "./instruments.js";

const HAMMERING = new Set(["build", "help_build"]);

export function createAmbience({ state, prefs }) {
  let engine = null;
  let clock = 0;
  let nextBird = 0;
  let nextCrackle = 0;
  let nextKnock = 0;
  let nextPhrase = 0;

  function wake() {
    if (engine || !prefs.get("sound")) return;
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    try {
      engine = createInstruments(new Context({ latencyHint: "playback" }));
    } catch {
      return;
    }
    engine.master(prefs.get("volume"));
    clock = setInterval(listen, 180);
  }

  function apply() {
    if (!engine) return wake();
    engine.master(prefs.get("sound") ? prefs.get("volume") : 0);
  }

  const chance = (p) => Math.random() < p;

  function listen() {
    if (document.hidden || !state.ready) return engine.hush();
    const { context } = engine;
    if (context.state === "suspended") context.resume().catch(() => {});
    const now = context.currentTime;
    const { hour, paused } = state;
    const { weather, season } = state.climate;
    const night = hour < 5.8 || hour > 20;
    const wet = { rain: 0.7, storm: 1 }[weather] ?? 0;
    const near = ["follow", "eyes", "avatar"].includes(state.modeKind()) ? 1 : 0.55;
    engine.level("wind", ({ storm: 0.2, snow: 0.12, fog: 0.03 }[weather] ?? 0.05) * (season === "winter" ? 1.3 : 1));
    engine.level("rain", wet * 0.2);
    engine.level("crickets", night && !wet && season !== "winter" ? 0.05 * near : 0);
    engine.level("fire", night ? 0.05 * near : 0.012 * near);
    if (paused || !prefs.get("sound")) return;

    if (!night && !wet && weather !== "snow" && now > nextBird) {
      const dawn = hour < 9;
      engine.bird(near * (season === "winter" ? 0.4 : 1));
      nextBird = now + (dawn ? 0.6 : 2.4) + Math.random() * (dawn ? 2.5 : 8) * (season === "winter" ? 3 : 1);
    }
    if (now > nextCrackle) {
      engine.crackle(night ? near : near * 0.3);
      nextCrackle = now + 0.08 + Math.random() * 0.7;
    }
    if (now > nextKnock) {
      const crew = [...state.citizens.values()].filter((c) => HAMMERING.has(c.action) && c.step === "work").length;
      if (crew) engine.knock(near);
      nextKnock = now + (crew ? 0.38 / Math.min(3, crew) + Math.random() * 0.35 : 1);
    }
    if (weather === "storm" && chance(0.006)) engine.thunder(0.5);
    if (prefs.get("music") && now > nextPhrase) {
      if (nextPhrase) engine.phrase(night, season);
      nextPhrase = now + 14 + Math.random() * 22;
    }
  }

  const ON_EVENT = {
    law: () => engine.bell(1),
    repealed: () => engine.bell(0.7),
    day: () => engine.bell(1.5),
    died: () => engine.bell(0.5),
    revived: () => engine.chime(),
    built: () => engine.chime(0.7),
    prayer: () => engine.breath(),
    rival: () => engine.omen(),
    bond: (e) => e.kind !== "rival" && engine.chime(0.5),
    tale(e) {
      if (["birth", "wedding", "foundling", "arcDone", "answered", "feverOver", "reconciled"].includes(e.kind)) engine.chime(0.8);
      else if (e.kind === "fire") for (const at of [0, 420, 840]) setTimeout(() => engine?.bell(1.2), at);
      else if (["funeral", "fireLost", "hungry"].includes(e.kind)) engine.bell(0.5);
      else if (["wolvesNear", "bearNear", "stormComing"].includes(e.kind)) engine.omen();
      else if (e.kind === "bolt") engine.thunder(1);
    },
    power(e) {
      if (e.power === "lightning") engine.thunder(1);
      else if (e.power === "meteor") engine.impact();
      else if (e.power === "omen") engine.omen();
      else if (e.power === "kill" || e.power === "destroy") engine.impact(0.45);
      else engine.chime(0.6);
    },
  };

  for (const gesture of ["pointerdown", "keydown", "touchend"]) addEventListener(gesture, wake, { capture: true, passive: true });
  prefs.on(["sound", "volume"], apply);

  return {
    play(name) {
      if (!engine || !prefs.get("sound")) return;
      if (name === "tick") engine.tap();
      else if (name === "shutter") engine.shutter();
      else if (name === "voice") engine.voice();
      else if (name === "descend") engine.sweep(false);
      else if (name === "ascend") engine.sweep(true);
    },
    event(e) {
      if (!engine || !prefs.get("sound") || document.hidden) return;
      ON_EVENT[e.type]?.(e);
    },
    dispose() {
      clearInterval(clock);
      engine?.context.close();
      engine = null;
    },
  };
}
