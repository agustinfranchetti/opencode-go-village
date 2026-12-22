import * as THREE from "three";
import { MeshBuilder, blend, clamp, color, lerp, shade, smooth } from "./builder.js";
import { footPath } from "./clips.js";
import { Pose, indexBones, restPositions } from "./skeleton.js";

export const BEASTS = {
  sheep: { hip: 0.33, length: 0.36, width: 0.085, neck: [0, 0.1, 0.09], head: [0, 0.075, 0.05], legRadius: 0.026, graze: 1.1, coats: ["#f3ecdc", "#eae0cb", "#cdbfa8", "#5a4b42"], step: 0.13, top: 0.62 },
  deer: { hip: 0.56, length: 0.42, width: 0.065, neck: [0, 0.09, 0.09], head: [0, 0.25, 0.1], legRadius: 0.024, graze: 1.75, coats: ["#9a7550", "#8a6746", "#a88260"], step: 0.24, top: 1.05 },
  wolf: { hip: 0.4, length: 0.4, width: 0.065, neck: [0, 0.06, 0.1], head: [0, 0.12, 0.09], legRadius: 0.026, graze: 0.9, coats: ["#747b85", "#5d6068", "#8b8378"], step: 0.2, top: 0.72 },
  bear: { hip: 0.52, length: 0.58, width: 0.15, neck: [0, 0.08, 0.17], head: [0, 0.07, 0.15], legRadius: 0.075, graze: 0.75, coats: ["#4a3528", "#665040"], step: 0.2, top: 1.0 },
};

export function beastBones(kind) {
  const c = BEASTS[kind];
  const half = c.length / 2;
  const upper = c.hip * 0.5;
  const lower = c.hip * 0.42;
  const legs = [["FL", 1, half], ["FR", -1, half], ["BL", 1, -half], ["BR", -1, -half]].flatMap(([name, s, z]) => [
    [`upper${name}`, "body", [s * c.width, 0, z]], [`lower${name}`, `upper${name}`, [0, -upper, 0]], [`foot${name}`, `lower${name}`, [0, -lower, 0]],
  ]);
  return [
    ["body", null, [0, c.hip, 0]],
    ["neck", "body", [c.neck[0], c.neck[1], half + c.neck[2] * 0.4]],
    ["head", "neck", c.head],
    ["earL", "head", [0.04, 0.05, -0.01]],
    ["earR", "head", [-0.04, 0.05, -0.01]],
    ["tail", "body", [0, c.neck[1], -half - 0.08]],
    ...legs,
  ];
}

const CHICKEN_BONES = [
  ["body", null, [0, 0.17, 0]],
  ["neck", "body", [0, 0.05, 0.06]],
  ["head", "neck", [0, 0.075, 0.025]],
  ["wingL", "body", [0.055, 0.03, 0.02]],
  ["wingR", "body", [-0.055, 0.03, 0.02]],
  ["tail", "body", [0, 0.045, -0.075]],
  ["upperL", "body", [0.032, -0.03, 0]],
  ["lowerL", "upperL", [0, -0.065, 0]],
  ["footL", "lowerL", [0, -0.062, 0]],
  ["upperR", "body", [-0.032, -0.03, 0]],
  ["lowerR", "upperR", [0, -0.065, 0]],
  ["footR", "lowerR", [0, -0.062, 0]],
];

export const bonesOf = (kind) => (kind === "chicken" ? CHICKEN_BONES : beastBones(kind));

function legs(b, kind, rest, tint, hoof) {
  const c = BEASTS[kind];
  const r = c.legRadius;
  for (const name of ["FL", "FR", "BL", "BR"]) {
    const hind = name[0] === "B";
    const [top, mid, foot] = [rest[`upper${name}`], rest[`lower${name}`], rest[`foot${name}`]];
    const skin = (v) => {
      const k = smooth(mid.y + 0.03, mid.y - 0.03, v.y);
      const f = smooth(foot.y + 0.012, foot.y - 0.004, v.y);
      return [[`upper${name}`, 1 - k], [`lower${name}`, k * (1 - f)], [`foot${name}`, k * f]];
    };
    const bulk = kind === "bear" ? 1.15 : hind ? 2.5 : 1.9;
    b.loft([
      { y: top.y + r * 1.6, x: top.x * 0.8, z: top.z, rx: r * 0.7, rz: r * bulk * 0.8 }, { y: top.y - 0.02, x: top.x, z: top.z, rx: r * 1.35, rz: r * bulk }, { y: mid.y + 0.04, x: top.x, z: top.z, rx: r * 1.02, rz: r * 1.2 },
      { y: mid.y - 0.02, x: top.x, z: top.z, rx: r * 0.86, rz: r * 0.95 }, { y: foot.y + 0.02, x: top.x, z: top.z, rx: r * 0.72, rz: r * 0.8 }, { y: foot.y - 0.01, x: top.x, z: top.z, rx: r * 0.86, rz: r * 0.95 },
    ], { seg: 11, skin, color: (v) => tint(v), rough: 0.92 });
    if (kind === "wolf" || kind === "bear") b.ball([top.x, foot.y * 0.42, top.z + r * 0.55], [r * 1.22, foot.y * 0.8, r * 1.75], { seg: 14, bone: `foot${name}`, color: hoof, rough: 0.9, shape: (p) => { p.y = Math.max(0.002, p.y); } });
    else b.loft([{ y: foot.y + 0.006, x: top.x, z: top.z, rx: r * 0.8, rz: r * 0.95 }, { y: 0, x: top.x, z: top.z + 0.006, rx: r * 1.1, rz: r * 1.3 }], { seg: 10, smooth: false, bone: `foot${name}`, color: hoof, rough: 0.5 });
  }
}

function eyes(b, head, x, y, z, r, tint = "#17100b", glow = 0) {
  for (const s of [1, -1]) {
    b.ball([head.x + s * x, head.y + y, head.z + z], [r * 0.75, r, r], { seg: 9, bone: "head", color: tint, rough: 0.08, glow });
    b.ball([head.x + s * (x + r * 0.62), head.y + y + r * 0.42, head.z + z + r * 0.42], r * 0.3, { seg: 6, bone: "head", color: "#ffffff", glow: 0.8 });
  }
}

const sculptors = {
  sheep(b, rest, coat) {
    const wool = color(coat);
    const face = coat === "#5a4b42" ? "#d8c9b0" : "#3a2f2b";
    const c = BEASTS.sheep;
    const mid = c.hip + 0.07;
    const fluff = (v) => wool.clone().multiplyScalar(lerp(0.72, 1.04, smooth(mid - 0.19, mid + 0.12, v.y)) * (0.96 + 0.06 * Math.sin(v.x * 60) * Math.sin(v.z * 55)));
    const puff = (p) => {
      const n = Math.sin(p.x * 34 + 1) * Math.sin(p.y * 37) * Math.sin(p.z * 32 + 2);
      const k = 1 + n * 0.1;
      p.set(p.x * k, mid + (p.y - mid) * k, p.z * k);
    };
    b.ball([0, mid, -0.01], [0.175, 0.175, 0.3], { seg: 34, bone: "body", color: fluff, rough: 1, shape: puff });
    const count = b.detail > 0.6 ? 46 : 20;
    for (let i = 0; i < count; i++) {
      const y = 1 - (i / count) * 1.72;
      const a = i * 2.39996;
      const flat = Math.sqrt(Math.max(0, 1 - y * y));
      b.ball([Math.sin(a) * flat * 0.16, mid + y * 0.16, -0.01 + Math.cos(a) * flat * 0.285], (count < 30 ? 0.082 : 0.056) + (i % 3) * 0.006, { seg: 9, bone: "body", color: fluff, rough: 1 });
    }
    const { neck, head } = rest;
    b.tube([[0, neck.y - 0.03, neck.z - 0.07], neck.toArray(), [0, head.y - 0.01, head.z]], [0.095, 0.085, 0.058], { seg: 12, skin: (v) => { const t = smooth(neck.z - 0.05, head.z, v.z); return [["body", 1 - t], ["neck", t]]; }, color: fluff, rough: 1, shape: (p) => { p.y += Math.sin(p.z * 70) * Math.sin(p.x * 60) * 0.008; } });
    b.tube([[0, head.y + 0.02, head.z - 0.02], [0, head.y + 0.005, head.z + 0.055], [0, head.y - 0.035, head.z + 0.13]], [0.058, 0.054, 0.034], { seg: 14, bone: "head", color: face, rough: 0.8 });
    for (let i = 0; i < 9; i++) b.ball([Math.sin(i * 2.4) * 0.036, head.y + 0.06 + (i % 2) * 0.012, head.z - 0.015 + Math.cos(i * 2.4) * 0.034], 0.031, { seg: 8, bone: "head", color: wool, rough: 1 });
    for (const [bone, s] of [["earL", 1], ["earR", -1]]) b.tube([[s * 0.045, head.y + 0.03, head.z], [s * 0.09, head.y + 0.022, head.z - 0.004], [s * 0.125, head.y - 0.006, head.z]], [0.012, 0.021, 0.004], { seg: 8, flatten: 0.45, bone, color: face });
    eyes(b, head, 0.05, 0.016, 0.052, 0.0115);
    for (const s of [1, -1]) b.ball([s * 0.013, head.y - 0.036, head.z + 0.159], [0.005, 0.004, 0.003], { seg: 5, bone: "head", color: "#120c0a" });
    b.ball([0, rest.tail.y - 0.01, rest.tail.z - 0.06], [0.036, 0.048, 0.04], { seg: 10, bone: "tail", color: wool, rough: 1 });
    legs(b, "sheep", rest, () => color(face), "#1d1715");
  },
  deer(b, rest, coat, { antlers }) {
    const tan = color(coat);
    const belly = color("#f0dfc2");
    const dark = shade(coat, -0.45);
    const c = BEASTS.deer;
    const y0 = c.hip + 0.045;
    const hide = (v) => {
      const k = tan.clone().lerp(dark, smooth(y0 + 0.08, y0 + 0.13, v.y) * 0.5).lerp(belly, smooth(y0 - 0.05, y0 - 0.105, v.y));
      if (Math.sin(v.x * 95 + v.z * 20) * Math.sin(v.z * 90) > 0.72 && v.y > y0 - 0.02 && v.y < y0 + 0.1) k.lerp(belly, 0.85);
      return k;
    };
    b.tube([[0, y0 - 0.005, -0.3], [0, y0 + 0.01, -0.2], [0, y0 - 0.005, 0], [0, y0 + 0.005, 0.19], [0, y0 + 0.045, 0.29]], [0.075, 0.122, 0.108, 0.122, 0.082], { seg: 22, along: b.segments(26, 10), flatten: 1.1, bone: "body", color: hide, rough: 0.9 });
    const { neck, head } = rest;
    b.tube([[0, neck.y - 0.06, neck.z - 0.06], [0, neck.y + 0.06, neck.z + 0.015], [0, head.y - 0.06, head.z - 0.035], [0, head.y + 0.012, head.z]], [0.088, 0.064, 0.047, 0.044], { seg: 14, skin: (v) => { const t = smooth(neck.y - 0.03, neck.y + 0.1, v.y); return [["body", 1 - t], ["neck", t]]; }, color: (v) => (v.z > neck.z + (v.y - neck.y) * 0.4 + 0.036 ? tan.clone().lerp(belly, 0.7) : tan), rough: 0.9 });
    b.tube([[0, head.y + 0.018, head.z - 0.025], [0, head.y + 0.012, head.z + 0.045], [0, head.y - 0.018, head.z + 0.125], [0, head.y - 0.026, head.z + 0.155]], [0.047, 0.05, 0.031, 0.026], { seg: 14, bone: "head", color: (v) => (v.z > head.z + 0.125 ? tan.clone().lerp(belly, 0.65) : v.y < head.y - 0.02 ? belly : tan), rough: 0.85 });
    b.ball([0, head.y - 0.014, head.z + 0.18], [0.015, 0.012, 0.009], { seg: 9, bone: "head", color: "#1a1210", rough: 0.25 });
    for (const [bone, s] of [["earL", 1], ["earR", -1]]) {
      b.tube([[s * 0.035, head.y + 0.05, head.z - 0.015], [s * 0.082, head.y + 0.09, head.z - 0.025], [s * 0.125, head.y + 0.112, head.z - 0.03]], [0.014, 0.027, 0.004], { seg: 9, flatten: 0.4, bone, color: tan });
      b.tube([[s * 0.05, head.y + 0.066, head.z - 0.01], [s * 0.105, head.y + 0.1, head.z - 0.018]], [0.012, 0.007], { seg: 7, flatten: 0.4, bone, color: "#f0cdb4" });
    }
    eyes(b, head, 0.041, 0.022, 0.045, 0.0145);
    if (antlers) for (const s of [1, -1]) {
      const p = (x, y, z) => [s * x, head.y + y, head.z + z];
      b.tube([p(0.02, 0.055, -0.01), p(0.06, 0.14, -0.05), p(0.12, 0.23, -0.05), p(0.11, 0.32, 0.0)], [0.012, 0.0105, 0.008, 0.002], { seg: 7, bone: "head", color: "#d9c39a", rough: 0.6 });
      b.tube([p(0.04, 0.095, -0.03), p(0.055, 0.15, 0.035)], [0.008, 0.002], { seg: 6, bone: "head", color: "#d9c39a", rough: 0.6 });
      b.tube([p(0.09, 0.19, -0.05), p(0.155, 0.25, -0.08), p(0.17, 0.3, -0.07)], [0.008, 0.006, 0.0015], { seg: 6, bone: "head", color: "#d9c39a", rough: 0.6 });
    }
    b.tube([[0, rest.tail.y - 0.02, -0.33], [0, rest.tail.y - 0.045, -0.37], [0, rest.tail.y - 0.095, -0.375]], [0.018, 0.028, 0.006], { seg: 8, flatten: 0.6, bone: "tail", color: (v) => (v.z < -0.365 ? color("#fff7e6") : tan) });
    b.ball([0, y0 + 0.005, -0.335], [0.05, 0.065, 0.03], { seg: 12, bone: "body", color: "#fbf1dd" });
    legs(b, "deer", rest, (v) => tan.clone().lerp(dark, smooth(0.3, 0.05, v.y) * 0.55), "#201612");
  },
  wolf(b, rest, coat) {
    const fur = color(coat);
    const dark = shade(coat, -0.5);
    const light = blend(coat, "#f3efe6", 0.72);
    const c = BEASTS.wolf;
    const y0 = c.hip + 0.035;
    const tone = (v) => fur.clone().lerp(dark, smooth(y0 + 0.055, y0 + 0.12, v.y) * 0.75).lerp(light, smooth(y0 - 0.03, y0 - 0.09, v.y));
    const shaggy = (p) => { p.x *= 1 + Math.sin(p.z * 90 + p.y * 40) * 0.035; p.y += Math.sin(p.z * 80 + p.x * 50) * 0.004; };
    b.tube([[0, y0 + 0.005, -0.27], [0, y0 + 0.012, -0.17], [0, y0 + 0.012, -0.02], [0, y0 + 0.01, 0.15], [0, y0 + 0.04, 0.25]], [0.072, 0.1, 0.088, 0.122, 0.092], { seg: 22, along: b.segments(26, 10), flatten: 1.12, bone: "body", color: tone, rough: 1, shape: shaggy });
    const { neck, head } = rest;
    b.tube([[0, neck.y - 0.04, neck.z - 0.08], [0, neck.y + 0.03, neck.z], [0, head.y - 0.005, head.z - 0.02]], [0.115, 0.1, 0.064], { seg: 16, skin: (v) => { const t = smooth(neck.z - 0.07, neck.z + 0.05, v.z); return [["body", 1 - t], ["neck", t]]; }, color: (v) => tone({ y: v.y - 0.05 }), rough: 1, shape: (p) => { const k = 1 + Math.sin(Math.atan2(p.x, p.y - neck.y) * 9) * 0.05; p.x *= k; } });
    b.ball([0, head.y + 0.01, head.z + 0.01], [0.068, 0.061, 0.067], { seg: 16, bone: "head", color: (v) => (v.y < head.y - 0.01 ? light : fur.clone().lerp(dark, smooth(head.y + 0.03, head.y + 0.07, v.y) * 0.6)), rough: 0.95 });
    for (const s of [1, -1]) b.ball([s * 0.043, head.y - 0.02, head.z + 0.008], [0.027, 0.036, 0.042], { seg: 10, bone: "head", color: light, rough: 1 });
    b.tube([[0, head.y - 0.004, head.z + 0.05], [0, head.y - 0.016, head.z + 0.105], [0, head.y - 0.02, head.z + 0.145]], [0.037, 0.028, 0.019], { seg: 12, bone: "head", color: (v) => (v.y > head.y - 0.004 ? dark.clone().lerp(fur, 0.5) : light), rough: 0.9 });
    b.ball([0, head.y - 0.007, head.z + 0.166], [0.0145, 0.011, 0.01], { seg: 9, bone: "head", color: "#0f0c0c", rough: 0.2 });
    b.tube([[0, head.y - 0.034, head.z + 0.07], [0, head.y - 0.038, head.z + 0.135]], [0.021, 0.012], { seg: 8, flatten: 0.6, bone: "head", color: light });
    for (const s of [1, -1]) b.tube([[s * 0.0135, head.y - 0.028, head.z + 0.142], [s * 0.0135, head.y - 0.045, head.z + 0.142]], [0.0045, 0.0008], { seg: 5, bone: "head", color: "#fffaf0" });
    for (const [bone, s] of [["earL", 1], ["earR", -1]]) {
      b.tube([[s * 0.037, head.y + 0.045, head.z - 0.01], [s * 0.046, head.y + 0.09, head.z - 0.014], [s * 0.05, head.y + 0.132, head.z - 0.012]], [0.027, 0.02, 0.002], { seg: 9, flatten: 0.55, bone, color: dark });
      b.tube([[s * 0.039, head.y + 0.055, head.z + 0.002], [s * 0.048, head.y + 0.105, head.z - 0.002]], [0.013, 0.004], { seg: 7, flatten: 0.4, bone, color: "#c79a8b" });
    }
    eyes(b, head, 0.036, 0.019, 0.056, 0.0105, "#f2b632", 0.9);
    b.tube([[0, rest.tail.y - 0.01, -0.26], [0, rest.tail.y - 0.04, -0.35], [0, rest.tail.y - 0.13, -0.42], [0, rest.tail.y - 0.21, -0.43]], [0.03, 0.056, 0.055, 0.008], { seg: 12, bone: "tail", color: (v) => (v.y < rest.tail.y - 0.17 ? dark : fur), rough: 1, shape: shaggy });
    legs(b, "wolf", rest, (v) => fur.clone().lerp(light, smooth(0.32, 0.12, v.y)), light);
  },
  bear(b, rest, coat) {
    const fur = color(coat);
    const dark = shade(coat, -0.4);
    const muzzle = blend(coat, "#d3a878", 0.62);
    const c = BEASTS.bear;
    const y0 = c.hip + 0.06;
    const tone = (v) => fur.clone().lerp(dark, smooth(y0 - 0.05, y0 - 0.24, v.y) * 0.7).multiplyScalar(0.94 + 0.09 * Math.sin(v.z * 120 + v.x * 60) * Math.sin(v.y * 90));
    const shaggy = (p) => { const k = 1 + Math.sin(p.z * 60 + p.y * 45) * Math.sin(p.x * 50) * 0.035; p.x *= k; };
    b.tube([[0, y0 - 0.01, -0.42], [0, y0 + 0.01, -0.27], [0, y0 - 0.01, 0], [0, y0 + 0.035, 0.24], [0, y0 + 0.02, 0.37]], [0.17, 0.255, 0.25, 0.262, 0.17], { seg: 26, along: b.segments(30, 10), flatten: 0.98, bone: "body", color: tone, rough: 1, shape: shaggy });
    b.ball([0, y0 + 0.17, 0.22], [0.17, 0.14, 0.2], { seg: 18, bone: "body", color: tone, rough: 1 });
    const { neck, head } = rest;
    b.tube([[0, neck.y - 0.02, neck.z - 0.12], [0, neck.y + 0.02, neck.z + 0.03], [0, head.y + 0.005, head.z]], [0.2, 0.175, 0.13], { seg: 18, skin: (v) => { const t = smooth(neck.z - 0.12, neck.z + 0.08, v.z); return [["body", 1 - t], ["neck", t]]; }, color: tone, rough: 1 });
    b.ball([0, head.y + 0.01, head.z + 0.03], [0.128, 0.12, 0.12], { seg: 20, bone: "head", color: fur, rough: 0.95 });
    b.tube([[0, head.y - 0.02, head.z + 0.1], [0, head.y - 0.034, head.z + 0.18], [0, head.y - 0.036, head.z + 0.215]], [0.076, 0.06, 0.05], { seg: 16, bone: "head", color: muzzle, rough: 0.9 });
    b.ball([0, head.y - 0.004, head.z + 0.262], [0.032, 0.022, 0.018], { seg: 12, bone: "head", color: "#120d0b", rough: 0.18 });
    b.tube([[-0.03, head.y - 0.062, head.z + 0.23], [0, head.y - 0.056, head.z + 0.255], [0.03, head.y - 0.062, head.z + 0.23]], 0.004, { seg: 5, bone: "head", color: "#2b1812" });
    for (const [bone, s] of [["earL", 1], ["earR", -1]]) {
      b.ball([s * 0.095, head.y + 0.105, head.z], [0.042, 0.044, 0.025], { seg: 12, bone, color: fur });
      b.ball([s * 0.096, head.y + 0.105, head.z + 0.014], [0.026, 0.028, 0.016], { seg: 10, bone, color: muzzle });
    }
    eyes(b, head, 0.056, 0.03, 0.128, 0.0145);
    b.ball([0, rest.tail.y + 0.02, -0.52], [0.045, 0.045, 0.035], { seg: 9, bone: "tail", color: fur });
    legs(b, "bear", rest, (v) => fur.clone().lerp(dark, smooth(0.45, 0.1, v.y)), dark);
  },
};

function sculptChicken(b, rest, coat) {
  const plume = color(coat);
  const dark = shade(coat, -0.35);
  const { body, neck, head } = rest;
  const tone = (v) => plume.clone().lerp(dark, smooth(body.y + 0.02, body.y - 0.08, v.y) * 0.4 + (Math.sin(v.y * 190) * Math.sin(v.z * 150 + v.x * 80) > 0.4 ? 0.22 : 0));
  b.ball([0, body.y + 0.005, -0.005], [0.072, 0.074, 0.1], { seg: 20, bone: "body", color: tone, rough: 0.95, shape: (p) => { if (p.z < -0.02) p.y += (-0.02 - p.z) * 0.55; } });
  b.tube([[0, neck.y - 0.02, neck.z - 0.02], [0, neck.y + 0.03, neck.z + 0.01], [0, head.y, head.z]], [0.055, 0.04, 0.029], { seg: 12, skin: (v) => { const t = smooth(neck.y - 0.02, neck.y + 0.04, v.y); return [["body", 1 - t], ["neck", t]]; }, color: tone, rough: 0.95 });
  b.ball([0, head.y + 0.006, head.z + 0.004], [0.031, 0.033, 0.034], { seg: 12, bone: "head", color: plume });
  b.tube([[0, head.y + 0.003, head.z + 0.03], [0, head.y - 0.004, head.z + 0.062]], [0.012, 0.001], { seg: 7, bone: "head", color: "#f0a62e", rough: 0.4 });
  for (let i = 0; i < 4; i++) b.ball([0, head.y + 0.042 - Math.abs(i - 1) * 0.004, head.z + 0.02 - i * 0.014], [0.006, 0.013, 0.009], { seg: 7, bone: "head", color: "#d8342c", rough: 0.5 });
  for (const s of [1, -1]) b.ball([s * 0.007, head.y - 0.022, head.z + 0.031], [0.006, 0.014, 0.007], { seg: 7, bone: "head", color: "#d8342c", rough: 0.5 });
  eyes(b, head, 0.026, 0.012, 0.015, 0.0065);
  for (const [bone, s] of [["wingL", 1], ["wingR", -1]]) b.tube([[s * 0.06, body.y + 0.035, 0.045], [s * 0.076, body.y + 0.015, -0.01], [s * 0.068, body.y + 0.004, -0.075]], [0.026, 0.044, 0.006], { seg: 9, flatten: 0.35, up: [1, 0, 0], bone, color: (v) => (v.z < -0.035 ? dark : plume), rough: 0.9 });
  for (let i = -2; i <= 2; i++) b.tube([[i * 0.008, rest.tail.y - 0.01, -0.075], [i * 0.017, rest.tail.y + 0.05, -0.115], [i * 0.022, rest.tail.y + 0.085 - Math.abs(i) * 0.012, -0.15 + Math.abs(i) * 0.008]], [0.012, 0.022, 0.004], { seg: 7, flatten: 0.4, up: [1, 0, 0], bone: "tail", color: i % 2 ? dark : plume });
  for (const [side, s] of [["L", 1], ["R", -1]]) {
    const x = s * 0.032;
    const [top, mid, foot] = [rest[`upper${side}`], rest[`lower${side}`], rest[`foot${side}`]];
    b.tube([[x, top.y, 0], [x, mid.y, 0]], [0.026, 0.01], { seg: 8, bone: `upper${side}`, color: plume });
    b.tube([[x, mid.y, 0], [x, foot.y, 0]], 0.0065, { seg: 6, bone: `lower${side}`, color: "#e8952b", rough: 0.6 });
    for (const [dx, dz] of [[0, 0.036], [0.02, 0.028], [-0.02, 0.028], [0, -0.022]]) b.tube([[x, foot.y, 0], [x + dx, 0.004, dz]], [0.006, 0.003], { seg: 5, bone: `foot${side}`, color: "#e8952b", rough: 0.6 });
  }
}

const CHICKEN_COATS = ["#f5efe2", "#b5622f", "#5a4036", "#e4b260"];
const cache = new Map();

export function beastGeometry(kind, variant = 0, detail = 1) {
  const key = `${kind}:${variant}:${detail}`;
  if (cache.has(key)) return cache.get(key);
  const bones = bonesOf(kind);
  const b = new MeshBuilder(indexBones(bones), detail);
  const rest = restPositions(bones);
  if (kind === "chicken") sculptChicken(b, rest, CHICKEN_COATS[variant % CHICKEN_COATS.length]);
  else sculptors[kind](b, rest, BEASTS[kind].coats[variant % BEASTS[kind].coats.length], { antlers: variant % 2 === 0 });
  const geometry = b.build();
  cache.set(key, geometry);
  return geometry;
}

export const variantsOf = (kind) => (kind === "chicken" ? CHICKEN_COATS.length : BEASTS[kind].coats.length);

const TAU = Math.PI * 2;
const target = new THREE.Vector3();
const pole = new THREE.Vector3();

export class BeastPose extends Pose {
  constructor(kind) {
    super(bonesOf(kind));
    this.kind = kind;
  }

  leg(name, x, y, z, pitch = 0) {
    const chicken = this.kind === "chicken";
    const hind = chicken || name[0] === "B";
    const inverse = this.scratch || (this.scratch = new THREE.Quaternion());
    const foot = this.offsets[0].y + this.offsets[this.index[`upper${name}`]].y + this.offsets[this.index[`lower${name}`]].y + this.offsets[this.index[`foot${name}`]].y;
    target.set(x, y + foot, z).sub(this.hips).applyQuaternion(inverse.copy(this.q[0]).invert());
    pole.set(0, 0.05, hind ? -1 : 1).applyQuaternion(inverse);
    this.solve(`upper${name}`, `lower${name}`, target, pole, hind ? 1 : -1);
    this.add(`foot${name}`, pitch);
  }
}

export function beastGait(kind, speed) {
  const stepSize = kind === "chicken" ? 0.055 : BEASTS[kind].step;
  const cadence = clamp(0.9 + (speed / stepSize) * 0.19, 0.8, kind === "chicken" ? 5.5 : 3.4);
  const stride = Math.max(0.02, speed) / cadence;
  const amplitude = Math.min(stride * 0.32, stepSize * 0.8);
  return { cadence, stride, amplitude, duty: clamp((2 * amplitude) / stride, 0.2, 0.64), run: smooth(stepSize * 6.5, stepSize * 13, speed) };
}

const PHASES = {
  walk: { FL: 0.25, FR: 0.75, BL: 0, BR: 0.5 },
  trot: { FL: 0, FR: 0.5, BL: 0.5, BR: 0 },
  gallop: { FL: 0.5, FR: 0.62, BL: 0, BR: 0.12 },
};

function legsFor(p, kind, c, g, height) {
  const spec = BEASTS[kind];
  const half = spec.length / 2;
  const table = g.run > 0.5 ? PHASES.gallop : c.speed > spec.step * 4.5 ? PHASES.trot : PHASES.walk;
  for (const name of ["FL", "FR", "BL", "BR"]) {
    const s = name[1] === "L" ? 1 : -1;
    const z = name[0] === "F" ? half : -half;
    if (!c.moving) p.leg(name, s * spec.width, 0, z + (name === "FL" ? 0.02 : name === "BR" ? -0.02 : 0));
    else {
      const f = footPath(c.phase + table[name], g);
      p.leg(name, s * spec.width * lerp(1, 0.75, g.run), Math.max(0, f.y * height), z + f.z, f.pitch * 0.6);
    }
  }
}

function headTo(p, kind, down, turn = 0) {
  const max = kind === "chicken" ? 1.5 : BEASTS[kind].graze;
  p.rot("neck", down * max, turn * 0.5, 0);
  p.rot("head", down * -max * 0.35, turn * 0.5, 0);
}

export function poseBeast(p, kind, state, t, c) {
  p.reset();
  if (kind === "chicken") return poseChicken(p, state, t, c);
  const spec = BEASTS[kind];
  const g = beastGait(kind, c.speed);
  const a = c.phase * TAU;
  const breath = Math.sin(t * 1.6 + c.seed);
  const lying = c.lie;
  if (c.moving) {
    const bound = g.run * Math.sin(a + 0.6);
    p.body(0, Math.sin(a * 2) * 0.012 * (1 - g.run) + Math.abs(Math.sin(a)) * spec.hip * 0.13 * g.run - spec.hip * 0.03, 0);
    p.rot("body", bound * 0.13, 0, Math.sin(a) * 0.025 * (1 - g.run));
    headTo(p, kind, state === "stalk" ? 0.42 : state === "hunt" || state === "attack" ? 0.3 : g.run * 0.2 + 0.05, 0);
    p.add("neck", Math.sin(a * 2) * 0.045 - bound * 0.1);
    p.rot("tail", g.run * 0.7 + 0.1, Math.sin(a) * 0.22, 0);
    legsFor(p, kind, c, g, kind === "deer" ? 1.7 : 1);
  } else if (lying > 0.01) {
    const drop = lying * (spec.hip - (kind === "bear" ? 0.17 : kind === "sheep" ? 0.1 : 0.085));
    p.body(0, -drop + breath * 0.003, 0);
    p.rot("body", 0, 0, 0.03);
    const curl = c.seed % 2 ? 1 : -1;
    p.rot("neck", 0.7 * lying, curl * 0.9 * lying, 0);
    p.rot("head", -0.1 * lying, curl * 0.7 * lying, 0);
    p.rot("tail", -0.25, curl * 0.9 * lying, 0);
    for (const name of ["FL", "FR", "BL", "BR"]) {
      const s = name[1] === "L" ? 1 : -1;
      p.rot(`upper${name}`, -1.42 * lying, s * 0.16 * lying, s * 0.1 * lying);
      p.rot(`lower${name}`, 2.75 * lying);
      p.rot(`foot${name}`, 0.5 * lying);
    }
  } else {
    p.body(0, breath * 0.003, 0);
    const howl = state === "howl" ? smooth(0, 0.6, t % 4) * smooth(4, 3.3, t % 4) : 0;
    const lunge = state === "attack" ? Math.max(0, Math.sin(t * 8)) : 0;
    const idleTurn = Math.sin(t * 0.37 + c.seed) * 0.55;
    const eating = state === "graze" || state === "feed" || state === "eat";
    const dip = eating ? smooth(-0.35, 0.05, Math.sin(t * 0.42 + c.seed)) : state === "stalk" ? 0.4 : 0.06;
    headTo(p, kind, dip * c.graze - howl * 0.85, eating ? Math.sin(t * 0.7 + c.seed) * 0.28 * dip : idleTurn * (1 - howl));
    p.add("head", dip > 0.7 ? Math.sin(t * 8) * 0.05 : 0);
    if (howl) p.add("head", -0.35 * howl);
    if (lunge) {
      p.body(0, -0.01, lunge * 0.09);
      p.rot("body", -lunge * 0.12);
      p.rot("neck", -0.25 + lunge * 0.7);
    }
    p.rot("tail", Math.sin(t * 0.9) * 0.06, Math.sin(t * (kind === "wolf" ? 2 : 9) + c.seed) * (kind === "wolf" ? 0.16 : 0.25 * smooth(0.6, 0.9, Math.sin(t * 0.8 + c.seed))), 0);
    legsFor(p, kind, c, g, 1);
  }
  const flick = smooth(0.93, 1, Math.sin(t * 1.7 + c.seed * 3));
  const back = state === "attack" || state === "hunt" || (state === "flee" && kind !== "bear") ? 0.6 : 0;
  p.rot("earL", -back, flick * Math.sin(t * 40) * 0.5, -back * 0.3);
  p.rot("earR", -back, -smooth(0.93, 1, Math.sin(t * 1.3 + c.seed)) * Math.sin(t * 40) * 0.5, back * 0.3);
  return p;
}

function poseChicken(p, state, t, c) {
  const g = beastGait("chicken", c.speed);
  const lying = c.lie;
  const a = c.phase * TAU;
  if (c.moving) {
    p.body(0, Math.abs(Math.sin(a)) * 0.008, 0);
    p.rot("body", 0.08 + g.run * 0.3, 0, Math.sin(a) * 0.12);
    const jerk = ((c.phase * 2) % 1) < 0.5 ? smooth(0, 0.5, (c.phase * 2) % 1) : smooth(1, 0.5, (c.phase * 2) % 1);
    p.rot("neck", 0.1 + jerk * 0.35 - g.run * 0.2);
    p.rot("head", -0.15 - jerk * 0.3);
    for (const [name, s, offset] of [["L", 1, 0], ["R", -1, 0.5]]) {
      const f = footPath(c.phase + offset, g);
      p.leg(name, s * 0.032, Math.max(0, f.y * 0.45), f.z, f.pitch * 0.6);
    }
    const flap = g.run * (0.6 + Math.sin(t * 46) * 0.6);
    p.rot("wingL", 0, 0, flap * 1.3);
    p.rot("wingR", 0, 0, -flap * 1.3);
    return p;
  }
  p.body(0, -lying * 0.078 + Math.sin(t * 2 + c.seed) * 0.0015, 0);
  const cycle = (t * 0.55 + c.seed) % 3;
  const peck = state === "graze" || state === "feed" ? smooth(0.7, 0.95, cycle) * smooth(2.4, 2.1, cycle) : 0;
  const tap = peck > 0.9 ? Math.max(0, Math.sin(t * 13)) * 0.3 : 0;
  p.rot("body", peck * 0.55 * c.graze);
  p.rot("neck", (peck * 0.85 + tap) * c.graze + lying * 0.35, Math.round(Math.sin(t * 0.9 + c.seed) * 2) * 0.22 * (1 - peck), 0);
  p.rot("head", -peck * 0.15 - 0.05 + lying * 0.4, Math.round(Math.sin(t * 1.7 + c.seed) * 2) * 0.24 * (1 - peck) * (1 - lying), 0);
  p.rot("tail", Math.sin(t * 3) * 0.04);
  p.leg("L", 0.032, 0, 0.008 - peck * 0.012);
  p.leg("R", -0.032, 0, -0.004 - peck * 0.012);
  return p;
}
