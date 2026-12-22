import * as THREE from "three";
import { blend, color, lerp, shade, smooth } from "./builder.js";
import { HUMAN_REST } from "./skeleton.js";

const GOLD = "#e8b64c";
const LEATHER = "#6b4226";

const cloakSkin = (v) => {
  const t = smooth(0.6, 0.26, v.y);
  return [["chest", 1 - t], ["cape", t * 0.85], ["hips", t * 0.15]];
};

function drape(inset) {
  return (u, v, out) => {
    const a = lerp(0.98, Math.PI * 2 - 0.98, u);
    const back = Math.max(0, -Math.cos(a));
    const fold = Math.sin(u * Math.PI * 2 * 5.5 + 0.4) * 0.012 * v ** 1.2;
    const spread = lerp(0.086, 0.182, v ** 0.62) - inset + fold;
    out.set(Math.sin(a) * spread * lerp(1.5, 1.06, v ** 0.5), lerp(0.676, 0.2, v) - back * v * 0.035 + Math.sin(a) ** 2 * 0.008, Math.cos(a) * spread * 0.9 - v * 0.018 - 0.004);
  };
}

function cloak(b, spec) {
  const cloth = color(spec.cloth);
  const worn = blend(spec.cloth, "#a5835a", 0.75);
  const gold = color(GOLD);
  const nu = b.segments(58, 14);
  const nv = b.segments(20, 6);
  b.surfaceGrid(nu, nv, drape(0), {
    skin: cloakSkin, rough: 0.95,
    color: (v, u, t) => {
      if (u < 0.022 || u > 0.978 || (t > 0.86 && t < 0.91)) return gold;
      return cloth.clone().lerp(worn, smooth(0.7, 1, t) * 0.6 + (0.5 - 0.5 * Math.sin(u * Math.PI * 2 * 5.5 + 0.4)) * 0.22 * t);
    },
  });
  b.surfaceGrid(nu, nv, drape(0.007), { skin: cloakSkin, rough: 1, flip: true, color: "#8c2f33" });
  const surface = drape(-0.004);
  const at = new THREE.Vector3();
  const onBack = (x, y) => {
    surface(0.5 - x * 0.98, (0.676 - y) / 0.5, at);
    return [at.x, at.y, at.z - 0.002];
  };
  const stitch = (points, width) => b.tube(points.map(([x, y]) => onBack(x, y)), width, { seg: 5, along: Math.max(2, points.length * 2), skin: cloakSkin, color: "#ffd873", glow: 0.9, rough: 0.35, cap: false });
  const [cx, cy, radius] = [0.012, 0.4, 0.05];
  const ring = [];
  for (let i = 0; i <= 18; i++) ring.push([cx + Math.sin((i / 18) * Math.PI * 2) * radius, cy + Math.cos((i / 18) * Math.PI * 2) * radius]);
  stitch(ring, 0.0042);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const reach = i % 2 ? 0.076 : 0.098;
    stitch([[cx + Math.sin(a) * 0.061, cy + Math.cos(a) * 0.061], [cx + Math.sin(a) * reach, cy + Math.cos(a) * reach]], 0.0038);
  }
  b.ball(onBack(cx, cy), [0.016, 0.016, 0.006], { seg: 12, skin: cloakSkin, color: "#ffe6a0", glow: 1.5, rough: 0.3 });

  b.loft([{ y: 0.692, rx: 0.056, rz: 0.055 }, { y: 0.676, rx: 0.1, rz: 0.076 }, { y: 0.648, rx: 0.14, rz: 0.098 }, { y: 0.61, rx: 0.153, rz: 0.108 }, { y: 0.585, rx: 0.156, rz: 0.112 }], {
    seg: 32, bone: "chest", wave: (a, v) => Math.sin(a * 9) * 0.005 * v, color: (v) => (v.y < 0.598 ? gold : cloth), rough: 0.95,
  });
}

function scarf(b, spec) {
  const cloth = color(spec.accent);
  const deep = shade(spec.accent, -0.3);
  const weave = (v, u, t) => (t > 0.86 && Math.sin(t * 130) > 0 ? color(GOLD) : Math.sin(t * 46) > 0.75 ? deep : cloth);
  for (const [y, r, tilt] of [[0.694, 0.066, 0.008], [0.716, 0.06, -0.007]]) {
    const ring = [];
    for (let i = 0; i <= 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ring.push([Math.sin(a) * r, y + Math.cos(a + 0.5) * tilt, Math.cos(a) * r * 0.98]);
    }
    b.tube(ring, 0.021, { seg: 10, along: b.segments(26, 8), cap: false, skin: () => [["chest", 0.55], ["neck", 0.45]], color: (v, u, t) => (Math.sin(t * 50) > 0.8 ? deep : cloth), rough: 0.95 });
  }
  const tail = (v) => {
    const t = smooth(0.68, 0.52, v.y);
    return [["chest", 1 - t], ["cape", t]];
  };
  b.tube([[-0.03, 0.7, -0.06], [-0.05, 0.655, -0.108], [-0.086, 0.57, -0.142], [-0.112, 0.48, -0.16], [-0.118, 0.4, -0.166]], [0.018, 0.026, 0.031, 0.033, 0.034], { seg: 10, flatten: 0.3, blunt: true, skin: tail, color: weave, rough: 0.95 });
  b.tube([[-0.02, 0.7, -0.062], [-0.034, 0.65, -0.114], [-0.056, 0.59, -0.146], [-0.07, 0.535, -0.16]], [0.016, 0.022, 0.026, 0.028], { seg: 10, flatten: 0.3, blunt: true, skin: tail, color: weave, rough: 0.95 });
}

function hat(b) {
  const at = HUMAN_REST.head;
  const matrix = new THREE.Matrix4().makeRotationX(-0.15).setPosition(at.x, at.y + 0.2, at.z - 0.008).scale(new THREE.Vector3(1.13, 1.08, 1.13));
  const felt = color("#4a352a");
  const pale = color("#6d5140");
  const bend = (a, v) => (v > 0.62 ? Math.sin(a * 2 + 0.7) * 0.014 + Math.sin(a * 3) * 0.006 : 0);
  b.loft([
    { y: 0.27, x: -0.034, z: -0.1, rx: 0.004, rz: 0.004 }, { y: 0.258, x: -0.028, z: -0.088, rx: 0.022, rz: 0.022 }, { y: 0.2, x: -0.01, z: -0.044, rx: 0.068, rz: 0.066 }, { y: 0.13, z: -0.012, rx: 0.123, rz: 0.126 }, { y: 0.07, z: -0.004, rx: 0.153, rz: 0.158 }, { y: 0.03, rx: 0.163, rz: 0.169 },
    { y: 0.0, rx: 0.17, rz: 0.176 }, { y: -0.012, rx: 0.214, rz: 0.218 }, { y: -0.02, rx: 0.27, rz: 0.272 }, { y: -0.012, rx: 0.312, rz: 0.31 },
  ], { seg: 44, matrix, bone: "head", rough: 0.95, wave: bend, color: (v, u, t) => felt.clone().lerp(pale, smooth(0.5, 1, t) * 0.7 + 0.15 * Math.sin(t * 40)) });
  b.loft([{ y: -0.016, rx: 0.311, rz: 0.309 }, { y: -0.027, rx: 0.268, rz: 0.27 }, { y: -0.018, rx: 0.2, rz: 0.205 }, { y: -0.004, rx: 0.15, rz: 0.158 }], { seg: 40, matrix, bone: "head", color: "#33231b", rough: 1, flip: true, wave: (a, v) => (v < 0.4 ? Math.sin(a * 2 + 0.7) * 0.014 + Math.sin(a * 3) * 0.006 : 0) });
  b.loft([{ y: 0.05, rx: 0.155, rz: 0.161 }, { y: 0.046, rx: 0.166, rz: 0.172 }, { y: 0.012, rx: 0.175, rz: 0.181 }, { y: 0.008, rx: 0.166, rz: 0.172 }], { seg: 36, matrix, bone: "head", color: GOLD, rough: 0.4 });
  b.surfaceGrid(6, 14, (u, v, out) => {
    const x = (u - 0.5) * 2;
    const width = Math.sin(Math.min(1, v * 0.96 + 0.06) * Math.PI) ** 0.6 * 0.026;
    out.set(0.168 + v * 0.05 + Math.abs(x) * 0.004, 0.03 + v * 0.2 + x * width * 0.5, -0.03 - v * 0.15 - v * v * 0.06 + x * width);
  }, { matrix, bone: "head", rough: 0.8, color: (v, u, t) => (Math.abs(u - 0.5) < 0.1 ? color("#fff6dd") : t > 0.75 ? color("#e39a3c") : color("#f6ecd2")) });
  b.surfaceGrid(6, 14, (u, v, out) => {
    const x = (u - 0.5) * 2;
    const width = Math.sin(Math.min(1, v * 0.96 + 0.06) * Math.PI) ** 0.6 * 0.026;
    out.set(0.165 + v * 0.05 + Math.abs(x) * 0.004, 0.03 + v * 0.2 + x * width * 0.5, -0.03 - v * 0.15 - v * v * 0.06 + x * width);
  }, { matrix, bone: "head", flip: true, rough: 0.8, color: (v, u, t) => (t > 0.75 ? color("#c97f2b") : color("#d9caa6")) });
}

function baggage(b) {
  const roll = (v) => (Math.sin(Math.hypot(v.y - 0.33, v.z + 0.02) * 420) > 0 ? color("#b7683c") : color("#d49a5c"));
  b.tube([[0.128, 0.4, -0.06], [0.142, 0.4, 0.055]], 0.034, { seg: 14, blunt: true, along: 5, bone: "hips", rough: 0.95, color: roll });
  for (const z of [-0.035, 0.03]) b.tube([[0.135, 0.4, z - 0.006], [0.135, 0.4, z + 0.006]], 0.0365, { seg: 14, blunt: true, along: 2, bone: "hips", color: LEATHER, rough: 0.7 });
  const strap = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    strap.push([lerp(-0.082, 0.108, t), lerp(0.655, 0.43, t), 0.05 + Math.sin(t * Math.PI) * 0.05]);
  }
  b.tube(strap, 0.011, { seg: 6, flatten: 0.4, color: LEATHER, rough: 0.7, skin: (v) => { const t = smooth(0.46, 0.58, v.y); return [["hips", 1 - t], ["chest", t]]; } });
}

export function addTraveller(b, spec) {
  cloak(b, spec);
  scarf(b, spec);
  hat(b);
  baggage(b);
}
