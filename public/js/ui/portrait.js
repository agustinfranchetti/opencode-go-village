import { s } from "./dom.js";

const SKINS = ["#f2d0b1", "#e0ac84", "#c68a5e", "#9a623c", "#6e4427"];
const HAIRS = ["#2b1d14", "#5b3a1e", "#a8672b", "#d9b25f", "#8a8a8a", "#b1461f"];
const STYLES = ["short", "long", "bun", "curly", "bald", "braid"];
let serial = 0;

function hash(text) {
  let h = 2166136261;
  for (const ch of String(text)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

function shade(hex, amount) {
  const n = parseInt(String(hex).replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  const mix = (v) => Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount);
  return `rgb(${mix(n >> 16)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

const isColor = (v) => typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v);

function lookOf(citizen) {
  const seed = hash(citizen.id + (citizen.name ?? ""));
  const look = citizen.look ?? {};
  return {
    seed,
    skin: isColor(look.skin) ? look.skin : SKINS[seed % SKINS.length],
    hair: isColor(look.hair) ? look.hair : HAIRS[(seed >> 3) % HAIRS.length],
    style: STYLES.includes(look.hairStyle) ? look.hairStyle : STYLES[(seed >> 6) % STYLES.length],
    outfit: look.outfit,
    beard: look.beard,
    feminine: look.gender === "f",
    cloth: isColor(citizen.color) ? citizen.color : "#4a7fb5",
  };
}

function hairBack(style, color) {
  if (style === "long") return "M27 45C25 24 38 17 50 17s25 7 23 28c-1 12 3 22 5 30H22c2-8 6-18 5-30z";
  if (style === "braid") return "M29 44C27 25 38 18 50 18s23 7 21 26c0 8 1 13 2 17l-6 4c2 6 6 10 5 19-1 5-6 5-7 1-1-8-5-12-6-19H33z";
  if (style === "curly") return "M24 46c-4-6-2-13 3-15 0-8 7-13 13-12 5-6 15-6 20 0 7-1 13 4 13 12 6 3 7 10 3 15 2 6-1 11-5 13H29c-4-2-7-7-5-13z";
  if (style === "bun") return "M43 14a8 8 0 1 1 14 0c10 2 16 11 14 27H29c-2-16 4-25 14-27z";
  return null;
}

function hairFront(style) {
  switch (style) {
    case "short": return "M30 42c-2-15 7-23 20-23s22 8 20 23c-2-5-4-8-6-11-8 1-18 0-24-5-3 4-8 9-10 16z";
    case "long": return "M29 47c-2-19 8-28 21-28s23 9 21 28c-3-9-8-15-18-20-7 6-19 8-24 20z";
    case "bun": return "M30 41c0-13 8-20 20-20s20 7 20 20c-4-7-10-11-20-11s-16 4-20 11z";
    case "curly": return "M29 41c-2-5 2-9 6-9 0-5 7-7 11-4 4-4 11-3 13 1 6-1 10 3 9 7 4 1 4 4 3 7-3-3-6-4-9-4-4 2-8 1-11-1-5 3-9 3-12 0-4 0-7 1-10 3z";
    case "braid": return "M30 43c-2-16 8-23 20-23s22 7 20 23c-3-8-9-12-20-13-11 1-17 5-20 13z";
    default: return null;
  }
}

const FULL_BEARD = "M31.5 48c1 14 8 25 18.5 25S67.5 62 68.5 48c-3 5-5 8-8 8-3-1-6-2-10.5-2S42 55 39.5 56c-3 0-5-3-8-8z";
const BEARDS = {
  full: FULL_BEARD,
  stubble: FULL_BEARD,
  long: "M31.5 48c0 15 6 26 11 31 4 5 11 5 15 0 5-5 11-16 11-31-3 5-5 8-8 8-3-1-6-2-10.5-2S42 55 39.5 56c-3 0-5-3-8-8z",
  moustache: "M50 55c-3-1.6-7-1.2-10.5 2.4 3.6 1 7.6 0.8 10.5 -0.6 2.9 1.4 6.9 1.6 10.5 0.6C57 53.8 53 53.4 50 55z",
  goatee: "M43.5 63.5c1.5-1 11.5-1 13 0 0.5 5-2.5 9.5-6.5 9.5s-7-4.5-6.5-9.5z",
};

const MOUTHS = [
  "M43.5 61.5c3-3.5 10-3.5 13 0",
  "M44 60.5c3-1.8 9-1.8 12 0",
  "M44 59.5h12",
  "M43.5 58.5c3 2.6 10 2.6 13 0",
  "M42.5 57.8c2.5 5.2 12.5 5.2 15 0z",
];

export function portrait(citizen, { size = 72, mood = citizen.mood ?? 0.6, asleep = citizen.sleeping } = {}) {
  const look = lookOf(citizen);
  const id = `ico${++serial}`;
  const faith = citizen.belief?.faith ?? 0.15;
  const dead = citizen.alive === false;
  const level = Math.min(4, Math.max(0, Math.floor(mood * 5)));
  const dark = shade(look.skin, -0.28);
  const deep = shade(look.skin, -0.62);
  const haloRadius = 25 + faith * 13;
  const eyesClosed = asleep || dead;
  const old = (citizen.age ?? 30) > 52;
  const back = hairBack(look.style);
  const front = hairFront(look.style);
  const beard = BEARDS[look.beard];
  const fringe = look.outfit === "cloak" || look.outfit === "robe";

  const node = s("svg", { viewBox: "0 0 100 112", width: size, height: size * 1.12, class: `portrait${dead ? " is-dead" : ""}`, "aria-hidden": "true", focusable: "false" });
  node.append(
    s("defs", {},
      s("radialGradient", { id: `${id}g`, cx: "50%", cy: "36%", r: "78%" },
        s("stop", { offset: "0", "stop-color": "#f7dd94" }), s("stop", { offset: "0.55", "stop-color": "#d7a140" }), s("stop", { offset: "1", "stop-color": "#8a5a1d" })),
      s("linearGradient", { id: `${id}c`, x1: "0", y1: "0", x2: "0.6", y2: "1" },
        s("stop", { offset: "0", "stop-color": shade(look.cloth, 0.16) }), s("stop", { offset: "1", "stop-color": shade(look.cloth, -0.45) })),
      s("linearGradient", { id: `${id}s`, x1: "0.1", y1: "0", x2: "0.9", y2: "1" },
        s("stop", { offset: "0", "stop-color": shade(look.skin, 0.12) }), s("stop", { offset: "0.6", "stop-color": look.skin }), s("stop", { offset: "1", "stop-color": dark }))),
    s("rect", { width: 100, height: 112, fill: `url(#${id}g)` }),
  );

  const halo = s("g", { opacity: 0.35 + faith * 0.65 },
    s("circle", { cx: 50, cy: 43, r: haloRadius, fill: "#fff1bf", opacity: 0.5 }),
    s("circle", { cx: 50, cy: 43, r: haloRadius, fill: "none", stroke: "#7a2417", "stroke-width": 1.3 }),
    s("circle", { cx: 50, cy: 43, r: haloRadius - 3.2, fill: "none", stroke: "#8a5a1d", "stroke-width": 1.7, "stroke-dasharray": "0.1 3.6", "stroke-linecap": "round" }));
  node.append(halo);

  if (back) node.append(s("path", { d: back, fill: shade(look.hair, -0.25) }));
  node.append(
    s("path", { d: "M12 112c1-20 12-30 28-33h20c16 3 27 13 28 33z", fill: `url(#${id}c)` }),
    s("path", { d: "M41 66h18v13c-3 6-15 6-18 0z", fill: dark }),
    s("path", { d: fringe ? "M34 80c6 11 26 11 32 0l6 3c-6 18-38 18-44 0z" : "M38 79c5 9 19 9 24 0l3 1c-4 13-26 13-30 0z", fill: shade(look.cloth, -0.55), opacity: 0.75 }),
    s("path", { d: "M24 97c4 4 7 9 8 15M76 97c-4 4-7 9-8 15", stroke: shade(look.cloth, 0.35), "stroke-width": 1, fill: "none", opacity: 0.6 }),
    s("path", { d: "M31 42c0-13 8-20 19-20s19 7 19 20c0 16-8 28-19 28S31 58 31 42z", fill: `url(#${id}s)` }),
    s("path", { d: "M36 51.5c1.5 3 4 4 6.5 3.6M64 51.5c-1.5 3-4 4-6.5 3.6", stroke: shade(look.skin, -0.12), "stroke-width": 4, fill: "none", opacity: 0.35, "stroke-linecap": "round" }));

  if (beard) node.append(s("path", { d: beard, fill: look.hair, opacity: look.beard === "stubble" ? 0.28 : 0.94 }));

  const eyes = s("g", { stroke: deep, "stroke-linecap": "round", fill: "none" });
  if (eyesClosed) eyes.append(s("path", { d: "M37 46c2 1.8 6 1.8 8 0M55 46c2 1.8 6 1.8 8 0", "stroke-width": 1.8 }));
  else {
    eyes.append(
      s("path", { d: "M36.5 46c2-3.8 7-3.8 9 0-2 2.7-7 2.7-9 0zM54.5 46c2-3.8 7-3.8 9 0-2 2.7-7 2.7-9 0z", fill: "#fbf3e2", "stroke-width": 1.3 }),
      s("circle", { cx: 41.2, cy: 45.5, r: 2, fill: "#21140e", stroke: "none" }), s("circle", { cx: 59.2, cy: 45.5, r: 2, fill: "#21140e", stroke: "none" }));
  }
  const brow = level <= 1 ? "M36 39.5c3-.2 6-1.2 9-3.2M64 39.5c-3-.2-6-1.2-9-3.2" : level === 4 ? "M36 38c3-3 6.5-3 9-1M64 38c-3-3-6.5-3-9-1" : "M36 39c3-2 6.5-2 9-.8M64 39c-3-2-6.5-2-9-.8";
  eyes.append(s("path", { d: brow, "stroke-width": 1.9, stroke: shade(look.hair, -0.3) }));
  eyes.append(s("path", { d: "M50 44c-.3 4-1.7 7-2.5 9 .8 1.2 3.2 1.4 4.6.6", "stroke-width": 1.4, stroke: dark }));
  eyes.append(s("path", { d: MOUTHS[dead ? 2 : level], "stroke-width": 1.9, stroke: beard ? "#5a1f18" : shade(look.skin, -0.5), fill: level === 4 && !dead ? "#7a2417" : "none" }));
  if (look.feminine && !dead) eyes.append(s("path", { d: "M36.6 45.6l-2.4-1.7M63.4 45.6l2.4-1.7", "stroke-width": 1.3 }));
  if (old) eyes.append(s("path", { d: "M34 51c2 1.5 4 2 6 1.7M66 51c-2 1.5-4 2-6 1.7M43 32.5c4-1 10-1 14 0", "stroke-width": 0.9, stroke: dark }));
  node.append(eyes);

  if (front) node.append(s("path", { d: front, fill: look.hair }), s("path", { d: front, fill: "none", stroke: shade(look.hair, 0.3), "stroke-width": 0.8, opacity: 0.5 }));
  if (look.outfit === "cloak") node.append(s("path", { d: "M25 78c-4-34 6-60 25-62 19 2 29 28 25 62-3-3-6-5-9-6 6-22 0-46-16-46S28 50 34 72c-3 1-6 3-9 6z", fill: shade(look.cloth, -0.35) }));
  const small = { child: 0.74, youth: 0.9 }[citizen.stage];
  if (small) {
    const figure = s("g", { transform: `translate(${50 - 50 * small} ${112 - 112 * small}) scale(${small})` });
    figure.append(...[...node.children].slice(2));
    node.append(figure);
  }
  return node;
}
