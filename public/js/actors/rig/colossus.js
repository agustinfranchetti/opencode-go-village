import * as THREE from "three";
import { MeshBuilder, blend, clamp, color, lerp, shade, smooth } from "./builder.js";
import { HUMAN_BONES, Pose, indexBones, restPositions } from "./skeleton.js";

const OFFSETS = {
  hips: [0, 0.5, 0], spine: [0, 0.075, 0], chest: [0, 0.1, 0], neck: [0, 0.14, 0.014], head: [0, 0.058, 0.02],
  armL: [0.2, 0.09, -0.006], foreL: [0, -0.18, 0], handL: [0, -0.17, 0], armR: [-0.2, 0.09, -0.006], foreR: [0, -0.18, 0], handR: [0, -0.17, 0],
  thighL: [0.07, -0.01, 0], shinL: [0, -0.235, 0], footL: [0, -0.215, 0], thighR: [-0.07, -0.01, 0], shinR: [0, -0.235, 0], footR: [0, -0.215, 0],
  cape: [0, 0.09, -0.08],
};
export const COLOSSUS_BONES = HUMAN_BONES.map(([name, parent, offset]) => [name, parent, OFFSETS[name] ?? offset]);
const INDEX = indexBones(COLOSSUS_BONES);
const REST = restPositions(COLOSSUS_BONES);

const NIGHT = "#1b2358";
const ROBE = "#2b3474";
const GOLD = "#e9b64c";
const STONE = "#8fa3cf";
const VOID = "#070a1e";
const IVORY = "#f3e3bd";
const REACH = 1.5;

export class ColossusPose extends Pose {
  constructor() {
    super(COLOSSUS_BONES);
  }

  hand(side, x, y, z, options) {
    return super.hand(side, x * REACH, y * REACH, z * REACH, options);
  }

  body(x, y, z) {
    return super.body(x, y * 1.25, z);
  }

  foot(side, x, y, z, options) {
    return super.foot(side, x * 1.45, y, z * 1.3, options);
  }
}

export function colossalStride(speed) {
  const cadence = clamp(0.62 + speed * 0.24, 0.6, 1.7);
  const stride = Math.max(speed, 0.05) / cadence;
  const amplitude = Math.min(stride * 0.32, 0.2);
  return { cadence, stride, amplitude, duty: clamp((2 * amplitude) / stride, 0.3, 0.64), run: smooth(1.9, 3.2, speed) * 0.5 };
}

const legs = (v, from, to, amount) => {
  const w = smooth(from, to, v.y) * amount;
  const left = smooth(-0.07, 0.07, v.x);
  const shin = smooth(0.27, 0.08, v.y) * 0.62;
  return [["hips", 1 - w], ["thighL", w * left * (1 - shin)], ["thighR", w * (1 - left) * (1 - shin)], ["shinL", w * left * shin], ["shinR", w * (1 - left) * shin]].sort((p, q) => q[1] - p[1]).slice(0, 4);
};

const robeSkin = (v) => {
  if (v.y > 0.66) {
    const t = smooth(0.66, 0.71, v.y);
    return [["spine", 1 - t], ["chest", t]];
  }
  if (v.y > 0.54) {
    const t = smooth(0.54, 0.62, v.y);
    return [["hips", 1 - t], ["spine", t]];
  }
  return legs(v, 0.52, 0.36, 0.95);
};

const HEM = 0.018;
const rings = [
  { y: 0.83, rx: 0.05, rz: 0.052, z: 0.008 }, { y: 0.81, rx: 0.1, rz: 0.075 }, { y: 0.78, rx: 0.17, rz: 0.096 }, { y: 0.735, rx: 0.182, rz: 0.112, z: 0.006 }, { y: 0.68, rx: 0.16, rz: 0.108, z: 0.008 },
  { y: 0.6, rx: 0.122, rz: 0.09, z: 0.004 }, { y: 0.54, rx: 0.12, rz: 0.092 }, { y: 0.47, rx: 0.134, rz: 0.106 }, { y: 0.36, rx: 0.148, rz: 0.124 }, { y: 0.24, rx: 0.164, rz: 0.144 }, { y: 0.12, rx: 0.184, rz: 0.168 }, { y: HEM, rx: 0.212, rz: 0.2 },
];

function robeAt(y) {
  const i = Math.max(1, rings.findIndex((ring) => ring.y <= y));
  const [a, b] = [rings[i - 1], rings[i]];
  const t = clamp((a.y - y) / (a.y - b.y));
  return [lerp(a.rx, b.rx, t), lerp(a.rz, b.rz, t), lerp(a.z ?? 0, b.z ?? 0, t)];
}

function robe(b) {
  const cloth = color(ROBE);
  const deep = color("#141a44");
  const gold = color(GOLD);
  const light = color("#8fb2ff");
  const folds = (a, v) => (Math.sin(a * 9 + 0.6) * 0.012 + Math.sin(a * 17 + 2) * 0.004) * smooth(0.42, 1, v);
  b.loft(rings, {
    seg: 54, steps: 3, wave: folds, skin: robeSkin, rough: 0.82,
    color: (v, u) => {
      if (v.y < HEM + 0.02 || (v.y > 0.056 && v.y < 0.068)) return gold;
      const crease = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 9 + 0.6);
      return cloth.clone().lerp(deep, (1 - crease) * 0.55 * smooth(0.6, 0.2, v.y) + smooth(0.62, 0.8, v.y) * 0.2).lerp(light, smooth(0.2, 0.02, v.y) * 0.3);
    },
  });
  b.loft([{ y: 0.2, rx: 0.02, rz: 0.02 }, { y: HEM, rx: 0.198, rz: 0.186 }], { seg: 30, smooth: false, skin: robeSkin, color: "#0b0f2c", rough: 1 });

  for (const [width, tint, lift] of [[0.078, gold, 0.01], [0.064, color("#101644"), 0.014]]) {
    b.surfaceGrid(8, 34, (u, v, out) => {
      const y = lerp(0.79, 0.085, v);
      const [rx, rz, z] = robeAt(y);
      const spread = width * lerp(0.85, 1.5, v);
      const a = ((u - 0.5) * 2 * spread) / rx;
      const point = v > 0.96 ? (1 - Math.abs(u - 0.5) * 2) * 0.03 : 0;
      out.set(Math.sin(a) * (rx + lift), y - point, z + Math.cos(a) * (rz + lift) + folds(a, 1 - (y - HEM) / 0.8) * 0.4);
    }, { skin: robeSkin, rough: 0.5, color: tint });
  }
  const runes = [[0.71, 0], [0.42, 1], [0.33, 2], [0.24, 0], [0.155, 1]];
  for (const [y, shape] of runes) {
    const [, rz, z] = robeAt(y);
    const at = z + rz + 0.022;
    const size = 0.021 + (0.75 - y) * 0.016;
    const bar = (x0, y0, x1, y1) => b.tube([[x0 * size, y + y0 * size, at], [x1 * size, y + y1 * size, at]], 0.0042, { seg: 5, skin: robeSkin, color: "#ffe3a0", glow: 1.7, rough: 0.3, along: 2 });
    if (shape === 0) {
      bar(-1, 0, 0, 1);
      bar(0, 1, 1, 0);
      bar(1, 0, 0, -1);
      bar(0, -1, -1, 0);
    } else if (shape === 1) {
      bar(0, -1.1, 0, 1.1);
      bar(-0.8, 0.5, 0, -0.1);
      bar(0.8, 0.5, 0, -0.1);
    } else {
      bar(-0.8, 0.8, 0.8, 0.8);
      bar(0, 0.8, 0, -1);
      bar(-0.5, -0.2, 0.5, -0.2);
    }
  }

  b.loft([{ y: 0.578, rx: 0.123, rz: 0.094 }, { y: 0.566, rx: 0.135, rz: 0.105 }, { y: 0.532, rx: 0.136, rz: 0.108 }, { y: 0.52, rx: 0.124, rz: 0.098 }], { seg: 34, skin: () => [["hips", 0.7], ["spine", 0.3]], color: gold, rough: 0.35 });
  b.ball([0, 0.549, 0.112], [0.036, 0.036, 0.013], { seg: 18, skin: () => [["hips", 0.7], ["spine", 0.3]], color: "#fff0c2", glow: 1.6, rough: 0.2 });
}

function arms(b) {
  const cloth = color(ROBE);
  const gold = color(GOLD);
  const stone = color(STONE);
  for (const side of ["L", "R"]) {
    const s = side === "L" ? 1 : -1;
    const shoulder = REST[`arm${side}`];
    const elbow = REST[`fore${side}`];
    const wrist = REST[`hand${side}`];
    const skin = (v) => {
      const k = smooth(elbow.y + 0.04, elbow.y - 0.04, v.y);
      return [[`arm${side}`, 1 - k], [`fore${side}`, k]];
    };
    const x = shoulder.x;
    b.loft([
      { y: shoulder.y + 0.055, x: x - s * 0.02, rx: 0.02, rz: 0.02 }, { y: shoulder.y + 0.035, x: x - s * 0.01, rx: 0.056, rz: 0.06 }, { y: shoulder.y - 0.02, x, rx: 0.067, rz: 0.07 }, { y: shoulder.y - 0.09, x, rx: 0.056, rz: 0.06 },
      { y: elbow.y + 0.01, x, rx: 0.053, rz: 0.056 }, { y: elbow.y - 0.05, x, rx: 0.06, rz: 0.064, z: -0.004 }, { y: elbow.y - 0.105, x, rx: 0.077, rz: 0.086, z: -0.014 }, { y: elbow.y - 0.13, x, rx: 0.083, rz: 0.095, z: -0.02 },
    ], { seg: 24, skin, rough: 0.85, wave: (a, v) => Math.sin(a * 6) * 0.005 * v, color: (v) => (v.y < elbow.y - 0.115 ? gold : cloth) });
    b.loft([{ y: elbow.y - 0.03, x, rx: 0.04, rz: 0.042 }, { y: elbow.y - 0.126, x, rx: 0.075, rz: 0.085, z: -0.018 }], { seg: 18, smooth: false, skin, color: "#0b0f2c", rough: 1 });
    b.loft([{ y: elbow.y + 0.01, x, rx: 0.036, rz: 0.038 }, { y: elbow.y - 0.06, x, rx: 0.043, rz: 0.046 }, { y: wrist.y + 0.02, x, rx: 0.031, rz: 0.034 }, { y: wrist.y - 0.012, x, rx: 0.027, rz: 0.032 }], { seg: 14, skin, color: stone, rough: 0.55, glow: 0.07 });
    b.loft([{ y: wrist.y + 0.048, x, rx: 0.036, rz: 0.039 }, { y: wrist.y + 0.044, x, rx: 0.042, rz: 0.045 }, { y: wrist.y + 0.006, x, rx: 0.038, rz: 0.042 }, { y: wrist.y + 0.002, x, rx: 0.032, rz: 0.036 }], { seg: 16, bone: `fore${side}`, color: gold, rough: 0.3 });
    const hand = `hand${side}`;
    b.ball([x, wrist.y - 0.036, 0.002], [0.026, 0.043, 0.042], { seg: 14, bone: hand, color: stone, rough: 0.55, glow: 0.07 });
    for (let i = 0; i < 4; i++) {
      const z = 0.03 - i * 0.02;
      const drop = [0.042, 0.052, 0.049, 0.037][i];
      b.tube([[x, wrist.y - 0.06, z], [x - s * 0.003, wrist.y - 0.072 - drop * 0.55, z * 1.08], [x - s * 0.013, wrist.y - 0.072 - drop, z * 1.05]], [0.0125, 0.0115, 0.0085], { seg: 8, bone: hand, color: stone, rough: 0.55, glow: 0.07, along: 3 });
    }
    b.tube([[x - s * 0.004, wrist.y - 0.016, 0.034], [x - s * 0.01, wrist.y - 0.042, 0.058], [x - s * 0.014, wrist.y - 0.068, 0.062]], [0.0145, 0.013, 0.0095], { seg: 8, bone: hand, color: stone, rough: 0.55, glow: 0.07, along: 3 });
    const foot = REST[`foot${side}`];
    b.box([foot.x, 0.034, 0.04], [0.1, 0.064, 0.21], 0.03, { seg: 16, bone: `foot${side}`, color: stone, rough: 0.6 });
    b.loft([{ y: 0.3, x: foot.x, rx: 0.05, rz: 0.052 }, { y: 0.1, x: foot.x, rx: 0.042, rz: 0.046 }, { y: 0.05, x: foot.x, rx: 0.044, rz: 0.05 }], { seg: 12, bone: `shin${side}`, color: stone, rough: 0.6 });
  }
}

function mantle(b) {
  const gold = color(GOLD);
  const rows = [
    { count: 24, y: 0.775, rx: 0.272, rz: 0.14, length: 0.13, width: 0.05, tilt: 0.24, tint: "#202a68" },
    { count: 21, y: 0.812, rx: 0.235, rz: 0.118, length: 0.115, width: 0.048, tilt: 0.42, tint: "#3a4a9c" },
    { count: 16, y: 0.838, rx: 0.17, rz: 0.092, length: 0.1, width: 0.044, tilt: 0.62, tint: "#6c84d6" },
  ];
  b.loft([{ y: 0.9, rx: 0.042, rz: 0.044, z: 0.02 }, { y: 0.86, rx: 0.056, rz: 0.055, z: 0.008 }, { y: 0.846, rx: 0.1, rz: 0.072 }, { y: 0.834, rx: 0.19, rz: 0.1 }, { y: 0.79, rx: 0.256, rz: 0.128 }, { y: 0.74, rx: 0.256, rz: 0.134 }], {
    seg: 34, color: "#161c4a", rough: 0.9, skin: mantleSkin,
  });
  for (const row of rows) {
    const base = color(row.tint);
    for (let i = 0; i < row.count; i++) {
      const a = ((i + 0.5) / row.count) * Math.PI * 2;
      const front = Math.max(0, Math.cos(a)) ** 3;
      const peak = Math.abs(Math.sin(a)) ** 6 * 0.022;
      const origin = new THREE.Vector3(Math.sin(a) * row.rx, row.y - front * 0.075 + peak, Math.cos(a) * row.rz);
      const outward = new THREE.Vector3(Math.sin(a) * row.rz, 0, Math.cos(a) * row.rx).normalize();
      const side = new THREE.Vector3(outward.z, 0, -outward.x);
      const length = row.length * (1 + (i % 2) * 0.12) * (1 - front * 0.35);
      b.surfaceGrid(6, 6, (u, v, out) => {
        const x = (u - 0.5) * 2;
        const shape = Math.sin(clamp(v * 0.92 + 0.12) * Math.PI) ** 0.55 * (v > 0.98 ? 0.05 : 1);
        const down = v * length;
        out.copy(origin).addScaledVector(side, x * row.width * shape);
        out.addScaledVector(outward, Math.sin(row.tilt) * down * 0.9 + (1 - x * x) * 0.011 - v * v * 0.012 + 0.004);
        out.y -= Math.cos(row.tilt) * down - 0.03;
      }, { skin: mantleSkin, rough: 0.6, color: (v, u, t) => (Math.abs(u - 0.5) > 0.4 || t > 0.84 ? gold : Math.abs(u - 0.5) < 0.09 ? base.clone().lerp(gold, 0.4) : base.clone().multiplyScalar(0.75 + t * 0.5)) });
    }
  }
}

const mantleSkin = (v) => {
  const w = smooth(0.15, 0.3, Math.abs(v.x)) * 0.5;
  return [["chest", 1 - w], [v.x > 0 ? "armL" : "armR", w]];
};

function head(b) {
  const at = REST.head;
  const matrix = new THREE.Matrix4().makeTranslation(at.x, at.y, at.z).scale(new THREE.Vector3(0.94, 0.94, 0.94));
  const options = { matrix, bone: "head" };
  const face = color("#5a6fae");
  b.ball([0, 0.06, 0.012], [0.062, 0.08, 0.066], { ...options, seg: 22, color: (v) => face.clone().multiplyScalar(0.35 + 0.65 * smooth(0.02, 0.07, v.z)), rough: 0.6, glow: 0.12, shape: (p) => { p.x *= 1 - smooth(0.05, -0.02, p.y) * 0.32; } });
  b.tube([[0, 0.092, 0.07], [0, 0.064, 0.087], [0, 0.048, 0.081]], [0.007, 0.0105, 0.009], { ...options, seg: 8, color: "#7f94cf", rough: 0.5, glow: 0.12 });
  for (const s of [1, -1]) {
    b.tube([[s * 0.008, 0.087, 0.078], [s * 0.028, 0.095, 0.073], [s * 0.051, 0.092, 0.055]], [0.007, 0.0085, 0.004], { ...options, seg: 7, color: "#7f94cf", rough: 0.5, glow: 0.12 });
    b.ball([s * 0.0265, 0.076, 0.069], [0.0155, 0.0072, 0.007], { ...options, seg: 12, color: "#fff3cf", glow: 8, rough: 0.2, shape: (p) => { p.y += Math.abs(p.x - s * 0.012) * 0.2; } });
  }
  for (let i = -5; i <= 5; i++) {
    const side = i / 5;
    const layer = i % 2 ? 0.006 : 0;
    const reach = 0.23 - Math.abs(side) ** 1.4 * 0.13 - layer * 2;
    const x = Math.sin(side * 1.25) * 0.056;
    const z = Math.cos(side * 1.25) * 0.058 + 0.014 + layer;
    const curl = Math.sin(i * 2.1) * 0.008;
    b.tube([[x, 0.026 + Math.abs(side) * 0.026, z], [x * 1.12 + curl, -reach * 0.3, z + 0.02], [x * 0.85 - curl, -reach * 0.68, z * 0.6 + 0.076], [x * 0.35 + curl * 1.5, -reach, z * 0.3 + 0.11]], [0.012, 0.017, 0.0125, 0.0008], { ...options, seg: 8, along: 4, color: (v, u, t) => blend(i % 2 ? "#b9c8ee" : "#e4ebff", "#7f95d6", t * 0.8), rough: 0.7, glow: 0.12, skin: beardSkin });
  }
  b.tube([[0, 0.034, 0.081], [0.022, 0.031, 0.077], [0.04, 0.012, 0.066]], [0.007, 0.009, 0.002], { ...options, seg: 7, color: "#e9efff", glow: 0.12 });
  b.tube([[0, 0.034, 0.081], [-0.022, 0.031, 0.077], [-0.04, 0.012, 0.066]], [0.007, 0.009, 0.002], { ...options, seg: 7, color: "#e9efff", glow: 0.12 });

  const hood = (scale, sheet) => (u, v, out) => {
    const a = u * Math.PI * 2;
    const t = lerp(0.98, Math.PI, v);
    const up = Math.max(0, Math.cos(a)) ** 2;
    out.set(Math.sin(t) * Math.sin(a) * 0.095 * scale, 0.066 + Math.sin(t) * Math.cos(a) * 0.108 * scale, Math.cos(t) * 0.112 * scale - 0.002);
    out.z += up * 0.03 * smooth(0.55, 0, v);
    out.y += up * 0.012 * smooth(0.6, 0, v) - smooth(0.4, 1, -Math.cos(a)) * 0.035;
    out.z -= Math.max(0, Math.sin(t)) * smooth(0.55, 1, v) * 0.02;
    return sheet;
  };
  b.surfaceGrid(38, 18, hood(1), { closed: true, ...options, rough: 0.85, color: (v, u, t) => (t < 0.09 ? color(GOLD) : color(NIGHT)) });
  b.surfaceGrid(38, 14, hood(0.95), { ...options, rough: 1, color: VOID });

  const horn = (s, points, radii) => b.tube(points.map(([x, y, z]) => [s * x, y, z]), radii, { ...options, seg: 10, rough: 0.45, color: (v) => blend("#9a7a4a", IVORY, smooth(0.95, 1.18, v.y)), glow: 0.1 });
  for (const s of [1, -1]) {
    horn(s, [[0.045, 0.135, 0.0], [0.085, 0.19, -0.022], [0.15, 0.24, -0.035], [0.185, 0.32, -0.02], [0.168, 0.41, 0.015]], [0.0185, 0.0175, 0.015, 0.0115, 0.002]);
    horn(s, [[0.078, 0.18, -0.02], [0.082, 0.235, 0.02], [0.074, 0.285, 0.06]], [0.013, 0.01, 0.0015]);
    horn(s, [[0.13, 0.226, -0.033], [0.118, 0.29, -0.03], [0.108, 0.355, -0.01]], [0.0125, 0.009, 0.0015]);
    horn(s, [[0.162, 0.255, -0.033], [0.22, 0.285, -0.04], [0.262, 0.345, -0.025]], [0.0125, 0.0095, 0.0015]);
    horn(s, [[0.186, 0.325, -0.018], [0.222, 0.375, -0.01], [0.236, 0.425, 0.012]], [0.0095, 0.007, 0.0012]);
    for (const [x, y, z] of [[0.168, 0.41, 0.015], [0.074, 0.285, 0.06], [0.108, 0.355, -0.01], [0.262, 0.345, -0.025], [0.236, 0.425, 0.012]]) b.ball([s * x, y, z], 0.0075, { ...options, seg: 8, color: "#fff2c4", glow: 5 });
  }
  b.loft([{ y: 0.146, rx: 0.084, rz: 0.097, z: -0.008 }, { y: 0.144, rx: 0.09, rz: 0.103, z: -0.007 }, { y: 0.13, rx: 0.093, rz: 0.107, z: -0.005 }, { y: 0.128, rx: 0.088, rz: 0.1, z: -0.005 }], { ...options, seg: 34, color: GOLD, rough: 0.28 });
  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * Math.PI * 2;
    const tall = 0.05 + Math.max(0, Math.cos(a)) ** 2 * 0.055;
    const [x, z] = [Math.sin(a), Math.cos(a)];
    b.tube([[x * 0.09, 0.136, z * 0.103 - 0.006], [x * 0.098, 0.136 + tall * 0.5, z * 0.112 - 0.006], [x * 0.112, 0.136 + tall, z * 0.128 - 0.006]], [0.0105, 0.0075, 0.0008], { ...options, seg: 6, along: 3, color: GOLD, rough: 0.28, glow: 0.12 });
  }
  b.ball([0, 0.14, 0.101], [0.012, 0.016, 0.008], { ...options, seg: 12, color: "#bfe0ff", glow: 2, rough: 0.1 });
}

const beardSkin = (v) => {
  const w = smooth(REST.head.y + 0.02, REST.head.y - 0.12, v.y) * 0.6;
  return [["head", 1 - w], ["chest", w]];
};

export function buildColossus(spec, detail = 1) {
  const b = new MeshBuilder(INDEX, detail);
  robe(b);
  arms(b);
  mantle(b);
  head(b);
  return b.build();
}

export function buildFirmament() {
  const b = new MeshBuilder(INDEX, 1);
  b.uvs = [];
  const skin = (v) => {
    const t = smooth(0.76, 0.3, v.y);
    return [["chest", 1 - t], ["cape", t * 0.82], ["hips", t * 0.18]];
  };
  const point = (inset) => (u, v, out) => {
    const a = lerp(1.2, Math.PI * 2 - 1.2, u);
    const fall = Math.min(1, v / 0.9);
    const trail = Math.max(0, v - 0.9) / 0.1;
    const spread = fall ** 0.75;
    const fold = Math.sin(u * Math.PI * 2 * 6.5) * 0.02 * fall ** 1.3 + Math.sin(u * Math.PI * 2 * 11 + 1) * 0.006 * fall;
    const rx = lerp(0.235, 0.3, spread) - inset + fold;
    const rz = lerp(0.115, 0.27, spread) - inset + fold;
    out.set(Math.sin(a) * rx * (1 + trail * 0.1), lerp(0.8, 0.02, fall) + inset * 0.5, Math.cos(a) * rz - fall * fall * 0.06 - trail * 0.26 * Math.max(0, -Math.cos(a)));
  };
  b.surfaceGrid(72, 34, point(0), { skin, rough: 0.7, color: (v, u, t) => (t > 0.975 || u < 0.014 || u > 0.986 ? color(GOLD) : color(NIGHT)) });
  b.surfaceGrid(48, 20, point(0.012), { skin, rough: 0.9, flip: true, sheet: 4, color: (v, u, t) => blend("#5a2148", "#1a0d2c", t) });
  return b.build();
}

const STARS = [
  [0, 0.17, 1.5], [0.02, 0.44, 1.7], [-0.115, 0.31, 1.45], [0.1, 0.265, 1.2], [0.05, 0.36, 0.7],
  [0.235, 0.475, 1.4], [0.39, 0.46, 1.1], [0.31, 0.425, 0.7], [0.288, 0.6, 1.05], [0.315, 0.592, 1.05], [0.342, 0.584, 1.05], [0.25, 0.74, 1.1], [0.4, 0.72, 1.5],
  [-0.42, 0.44, 0.9], [-0.38, 0.5, 0.9], [-0.42, 0.55, 0.8], [-0.33, 0.52, 1.6], [-0.27, 0.6, 1], [-0.25, 0.69, 1], [-0.2, 0.77, 1], [-0.12, 0.8, 1], [-0.07, 0.75, 1.1], [-0.09, 0.7, 1.2],
];
const LINES = [[0, 1], [2, 3], [5, 7], [7, 6], [5, 8], [6, 10], [8, 9], [9, 10], [8, 11], [10, 12], [13, 16], [14, 16], [15, 16], [16, 17], [17, 18], [18, 19], [19, 20], [20, 21], [21, 22]];

export function firmamentMaterial() {
  const uniforms = {
    uTime: { value: 0 }, uPulse: { value: 0 }, uGust: { value: 0 },
    uStars: { value: STARS.map(([x, y, s]) => new THREE.Vector3(x, y, s)) },
    uLines: { value: LINES.map(([a, b]) => new THREE.Vector4(STARS[a][0], STARS[a][1], STARS[b][0], STARS[b][1])) },
  };
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  material.uniforms = uniforms;
  const ripple = `
    vDrape = drape;
    float loose = drape.y * drape.y;
    float across = mod(drape.x, 4.0);
    transformed += objectNormal * (drape.x > 2.0 ? -1.0 : 1.0) * loose * (sin(uTime * 1.5 + drape.y * 7.0 + across * 9.0) * 0.012 + sin(uTime * 2.7 - drape.y * 9.0 + across * 21.0) * 0.007) * (1.0 + uGust * 2.2);`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 drape;\nattribute vec2 surface;\nvarying vec2 vDrape;\nvarying vec2 vSurface;\nuniform float uTime;\nuniform float uGust;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>\nvSurface = surface;${ripple}`);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec2 vDrape; varying vec2 vSurface;
        uniform float uTime; uniform float uPulse;
        uniform vec3 uStars[${STARS.length}]; uniform vec4 uLines[${LINES.length}];
        float skyHash(vec2 p) { p = fract(p * vec2(443.897, 441.423)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
        float skyNoise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(skyHash(i), skyHash(i + vec2(1, 0)), f.x), mix(skyHash(i + vec2(0, 1)), skyHash(i + vec2(1, 1)), f.x), f.y); }
        float skyDust(vec2 p, float scale, float share) {
          vec2 g = p * scale; vec2 id = floor(g); float h = skyHash(id + scale);
          vec2 o = vec2(fract(h * 34.7), fract(h * 71.3)) - 0.5;
          return step(1.0 - share, h) * smoothstep(0.17, 0.02, length(fract(g) - 0.5 - o * 0.6)) * (0.45 + 0.55 * sin(uTime * (0.8 + h * 3.0) + h * 50.0));
        }
        vec3 firmament(vec2 uv) {
          vec2 p = vec2((uv.x - 0.5) * 1.12, uv.y);
          float cloud = skyNoise(p * 5.0 + uTime * 0.02) * 0.6 + skyNoise(p * 12.0 - uTime * 0.03) * 0.4;
          float band = exp(-pow((p.x * 0.85 + p.y * 0.5 - 0.24) * 4.4, 2.0));
          vec3 c = mix(vec3(0.002, 0.004, 0.022), vec3(0.006, 0.018, 0.075), uv.y);
          c += band * mix(vec3(0.10, 0.03, 0.2), vec3(0.03, 0.15, 0.26), cloud) * smoothstep(0.3, 0.85, cloud);
          c += vec3(0.75, 0.86, 1.2) * (skyDust(p, 26.0, 0.3) + skyDust(p + 3.7, 47.0, 0.35) * 0.6 + band * skyDust(p + 9.1, 80.0, 0.5) * 0.55);
          float web = 0.0;
          for (int i = 0; i < ${LINES.length}; i++) {
            vec2 a = uLines[i].xy; vec2 d = uLines[i].zw - a; float t = clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0);
            float gap = length(p - a - d * t);
            web = max(web, smoothstep(0.0042, 0.0012, gap) + 0.22 * smoothstep(0.018, 0.0, gap));
          }
          c += vec3(0.42, 0.62, 1.15) * web * (0.55 + uPulse);
          for (int i = 0; i < ${STARS.length}; i++) {
            vec2 q = p - uStars[i].xy; float r = length(q) / uStars[i].z;
            float beam = smoothstep(0.03, 0.0, r) * (smoothstep(0.0028, 0.0, abs(q.x)) + smoothstep(0.0028, 0.0, abs(q.y)));
            c += vec3(1.25, 1.12, 0.8) * (smoothstep(0.0095, 0.004, r) * 2.4 + exp(-r * r * 5200.0) * 0.7 + beam * 0.9) * (0.75 + 0.25 * sin(uTime * 1.6 + float(i) * 2.4) + uPulse * 1.5);
          }
          float when = fract(uTime * 0.11); vec2 s = vec2(-0.5 + when * 6.0, 0.12 + when * 2.6); vec2 back = normalize(vec2(-6.0, -2.6)); vec2 m = p - s;
          float along = dot(m, back);
          c += vec3(1.0, 1.1, 1.4) * smoothstep(0.004, 0.0, abs(m.x * back.y - m.y * back.x)) * step(0.0, along) * smoothstep(0.2, 0.0, along) * 1.6;
          return c;
        }`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = roughness * vSurface.x;")
      .replace("#include <emissivemap_fragment>", `
        float outside = step(vDrape.x, 2.0) * step(vDrape.y, 0.975) * step(0.014, vDrape.x) * step(vDrape.x, 0.986);
        diffuseColor.rgb *= 1.0 - outside * 0.78;
        totalEmissiveRadiance += outside * firmament(vDrape);
        totalEmissiveRadiance += diffuseColor.rgb * (1.0 - outside) * 0.12;`)
      .replace("#include <opaque_fragment>", `
        float skyEdge = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.6);
        outgoingLight += skyEdge * mix(vec3(0.07, 0.15, 0.5), vec3(1.1, 0.75, 0.3), saturate(uPulse)) * (0.75 + uPulse);
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => "firmament";
  return material;
}
