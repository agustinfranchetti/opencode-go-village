import * as THREE from "three";
import { blend, color, lerp, shade, smooth } from "./builder.js";
import { HUMAN_REST } from "./skeleton.js";

const TILT = -0.08;

function place(y = 0, z = 0, tilt = TILT, roll = 0) {
  const at = HUMAN_REST.head;
  return new THREE.Matrix4().makeTranslation(at.x, at.y + y, at.z + z).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tilt, 0, roll)));
}

export function hoodShell(b, { open = 1.02, radius = [0.172, 0.182, 0.176], lift = 0.15, back = -0.004, peak = 0, drape = 0, tint, trim, lining }) {
  const at = HUMAN_REST.head;
  const matrix = new THREE.Matrix4().makeTranslation(at.x, at.y + lift, at.z + back);
  const point = (scale) => (u, v, out) => {
    const a = u * Math.PI * 2;
    const t = lerp(open, Math.PI, v);
    const rim = v < 0.12 ? 1 + Math.sin((v / 0.12) * Math.PI) * 0.03 : 1;
    out.set(Math.sin(t) * Math.sin(a) * radius[0] * scale * rim, Math.sin(t) * Math.cos(a) * radius[1] * scale * rim, Math.cos(t) * radius[2] * scale);
    const up = Math.max(0, Math.cos(a)) ** 3;
    out.y += up * peak * smooth(1, 0, v) + (Math.cos(a) < 0 ? Math.cos(a) * drape * Math.sin(t) : 0);
    out.z += up * peak * 1.6 * smooth(0.5, 0, v) - up * peak * 1.2 * smooth(0.3, 0.8, v);
    out.x *= 1 - 0.12 * smooth(0.2, -1, Math.cos(a));
  };
  const nu = b.segments(38, 10);
  const nv = b.segments(20, 6);
  const paint = (v, u, t) => (t < 0.1 ? color(trim) : color(tint));
  b.surfaceGrid(nu, nv, point(1), { closed: true, matrix, bone: "head", rough: 1, color: paint });
  b.surfaceGrid(nu, nv, point(0.955), { matrix, bone: "head", rough: 1, color: lining || shade(tint, -0.5) });
}

const hats = {
  straw(b, spec) {
    const matrix = place(0.205, -0.004, -0.1);
    const straw = color("#e3bf6c");
    const deep = color("#c29443");
    const weave = (v) => (Math.sin(v.y * 420 + Math.hypot(v.x, v.z) * 260) > 0 ? straw : straw.clone().lerp(deep, 0.35));
    b.loft([{ y: 0.12, rx: 0.02, rz: 0.02 }, { y: 0.115, rx: 0.085, rz: 0.088 }, { y: 0.07, rx: 0.132, rz: 0.138 }, { y: 0.012, rx: 0.158, rz: 0.166 }, { y: 0.0, rx: 0.17, rz: 0.178 }, { y: -0.012, rx: 0.23, rz: 0.232 }, { y: -0.03, rx: 0.29, rz: 0.285 }], { seg: 34, matrix, bone: "head", color: weave, rough: 0.95, wave: (a, v) => (v > 0.7 ? Math.sin(a * 3) * 0.008 : 0) });
    b.loft([{ y: -0.034, rx: 0.288, rz: 0.283 }, { y: -0.018, rx: 0.22, rz: 0.222 }, { y: -0.004, rx: 0.15, rz: 0.158 }], { seg: 30, matrix, bone: "head", color: deep, rough: 1, flip: true });
    b.loft([{ y: 0.044, rx: 0.151, rz: 0.158 }, { y: 0.03, rx: 0.158, rz: 0.166 }, { y: 0.006, rx: 0.17, rz: 0.177 }], { seg: 30, matrix, bone: "head", color: spec.accent, rough: 0.8 });
  },
  beanie(b, spec) {
    const matrix = place(0.17, -0.006, -0.12);
    const wool = blend(spec.accent, "#5b2f2a", 0.35);
    b.loft([{ y: 0.16, rx: 0.01, rz: 0.01 }, { y: 0.155, rx: 0.06, rz: 0.062 }, { y: 0.11, rx: 0.125, rz: 0.13 }, { y: 0.04, rx: 0.16, rz: 0.165 }, { y: 0.015, rx: 0.163, rz: 0.168 }], { seg: 40, matrix, bone: "head", color: wool, rough: 1, wave: (a) => Math.abs(Math.sin(a * 11)) * 0.006 });
    b.loft([{ y: 0.055, rx: 0.164, rz: 0.169 }, { y: 0.045, rx: 0.175, rz: 0.18 }, { y: 0.01, rx: 0.176, rz: 0.181 }, { y: 0.0, rx: 0.164, rz: 0.17 }], { seg: 40, matrix, bone: "head", color: shade(spec.accent, 0.1), rough: 1, wave: (a) => Math.abs(Math.sin(a * 14)) * 0.005 });
    b.ball([0, 0.182, 0], 0.034, { seg: 12, matrix, bone: "head", color: "#f1e7d3", rough: 1 });
  },
  miner(b, spec) {
    const matrix = place(0.175, -0.004, -0.08);
    b.loft([{ y: 0.15, rx: 0.012, rz: 0.012 }, { y: 0.14, rx: 0.08, rz: 0.084 }, { y: 0.09, rx: 0.14, rz: 0.146 }, { y: 0.02, rx: 0.168, rz: 0.175 }, { y: 0.008, rx: 0.195, rz: 0.21 }, { y: -0.002, rx: 0.196, rz: 0.212 }], { seg: 30, matrix, bone: "head", color: "#9a6b3a", rough: 0.55 });
    b.box([0, 0.085, 0], [0.034, 0.15, 0.31], 0.015, { matrix, bone: "head", color: "#7c5229", rough: 0.6 });
    b.loft([{ y: 0.05, rx: 0.163, rz: 0.169 }, { y: 0.03, rx: 0.17, rz: 0.177 }], { seg: 28, matrix, bone: "head", color: spec.accent });
    b.loft([{ y: 0.128, z: 0.168, rx: 0.014, rz: 0.014 }, { y: 0.07, z: 0.17, rx: 0.015, rz: 0.015 }], { seg: 10, smooth: false, matrix, bone: "head", color: "#f4ead0", glow: 0.25 });
    b.ball([0, 0.148, 0.168], [0.009, 0.02, 0.009], { seg: 8, matrix, bone: "head", color: "#ffb347", glow: 4 });
  },
  kerchief(b, spec) {
    const matrix = place(0.16, -0.006, -0.16);
    const cloth = color(spec.accent);
    const dot = shade(spec.accent, 0.55);
    b.loft([{ y: 0.165, rx: 0.012, rz: 0.012 }, { y: 0.155, rx: 0.08, rz: 0.084 }, { y: 0.1, rx: 0.14, rz: 0.146 }, { y: 0.03, rx: 0.163, rz: 0.17 }, { y: 0.0, rx: 0.16, rz: 0.168 }], { seg: 40, steps: 5, matrix, bone: "head", rough: 0.95, color: (v) => (Math.sin(v.x * 130) * Math.sin(v.y * 130 + 1) * Math.sin(v.z * 130) > 0.35 ? dot : cloth) });
    b.ball([0, 0.0, -0.17], [0.024, 0.02, 0.018], { seg: 10, matrix, bone: "head", color: cloth });
    for (const s of [1, -1]) b.tube([[0, 0.0, -0.175], [s * 0.035, -0.02, -0.2], [s * 0.05, -0.07, -0.205]], [0.012, 0.022, 0.006], { seg: 7, flatten: 0.4, matrix, bone: "hair", color: cloth });
  },
  bucket(b, spec) {
    const matrix = place(0.185, -0.004, -0.06);
    b.loft([{ y: 0.122, rx: 0.02, rz: 0.02 }, { y: 0.12, rx: 0.1, rz: 0.104 }, { y: 0.105, rx: 0.125, rz: 0.13 }, { y: 0.02, rx: 0.16, rz: 0.167 }, { y: 0.005, rx: 0.17, rz: 0.177 }, { y: -0.05, rx: 0.222, rz: 0.228 }], { seg: 30, matrix, bone: "head", color: "#7d8a63", rough: 0.95 });
    b.loft([{ y: -0.05, rx: 0.219, rz: 0.225 }, { y: 0.0, rx: 0.15, rz: 0.155 }], { seg: 26, matrix, bone: "head", color: "#4f5a40", rough: 1, flip: true });
    b.loft([{ y: 0.045, rx: 0.153, rz: 0.16 }, { y: 0.02, rx: 0.164, rz: 0.171 }], { seg: 28, matrix, bone: "head", color: spec.accent });
    b.tube([[0.12, 0.05, 0.115], [0.135, 0.075, 0.12], [0.12, 0.09, 0.115]], 0.003, { seg: 5, matrix, bone: "head", color: "#d8d8d8", rough: 0.3 });
  },
  feather(b, spec) {
    const matrix = place(0.19, -0.004, -0.1, 0.06);
    const felt = color("#4c6b45");
    b.loft([{ y: 0.15, rx: 0.02, rz: 0.09, z: 0.01 }, { y: 0.135, rx: 0.075, rz: 0.12, z: 0.005 }, { y: 0.03, rx: 0.155, rz: 0.166 }, { y: 0.01, rx: 0.165, rz: 0.175 }], { seg: 28, matrix, bone: "head", color: felt, rough: 0.95 });
    b.loft([{ y: 0.03, rx: 0.17, rz: 0.18 }, { y: 0.02, rx: 0.19, rz: 0.25, z: 0.05 }, { y: 0.0, rx: 0.17, rz: 0.18 }], { seg: 30, matrix, bone: "head", color: "#5d8054", rough: 0.95 });
    b.loft([{ y: 0.062, rx: 0.145, rz: 0.157 }, { y: 0.034, rx: 0.161, rz: 0.17 }], { seg: 26, matrix, bone: "head", color: spec.accent });
    b.tube([[-0.15, 0.05, -0.02], [-0.19, 0.14, -0.08], [-0.17, 0.24, -0.17], [-0.14, 0.28, -0.25]], [0.006, 0.024, 0.026, 0.002], { seg: 8, flatten: 0.25, up: [1, 0, 0], matrix, bone: "head", color: (v, u, t) => (t > 0.7 ? "#f5efe0" : "#c0483a"), rough: 0.8 });
  },
  toque(b, spec) {
    const matrix = place(0.2, -0.008, -0.1);
    b.loft([{ y: 0.25, rx: 0.02, rz: 0.02 }, { y: 0.245, rx: 0.1, rz: 0.1 }, { y: 0.2, rx: 0.175, rz: 0.17 }, { y: 0.14, rx: 0.172, rz: 0.168 }, { y: 0.09, rx: 0.14, rz: 0.144 }, { y: 0.07, rx: 0.138, rz: 0.145 }], { seg: 40, steps: 4, matrix, bone: "head", color: "#fbf6ea", rough: 1, wave: (a, v) => Math.sin(a * 9) * 0.013 * smooth(0, 0.3, v) * smooth(1, 0.6, v) });
    b.loft([{ y: 0.09, rx: 0.138, rz: 0.145 }, { y: 0.085, rx: 0.146, rz: 0.153 }, { y: 0.0, rx: 0.158, rz: 0.166 }, { y: -0.004, rx: 0.15, rz: 0.158 }], { seg: 30, matrix, bone: "head", color: (v, u, t) => (t > 0.72 ? color(spec.accent) : color("#f6efdf")), rough: 0.95 });
  },
  flatcap(b, spec) {
    const matrix = place(0.18, 0.004, -0.02);
    const tweed = color("#7b7366");
    b.loft([{ y: 0.115, rx: 0.03, rz: 0.04, z: -0.02 }, { y: 0.108, rx: 0.115, rz: 0.13, z: -0.01 }, { y: 0.07, rx: 0.168, rz: 0.18, z: 0.004 }, { y: 0.03, rx: 0.165, rz: 0.175 }, { y: 0.015, rx: 0.155, rz: 0.164 }], { seg: 30, matrix, bone: "head", rough: 1, color: (v) => (Math.sin(v.x * 190) * Math.sin(v.z * 190) > 0 ? tweed : shade("#7b7366", -0.18)) });
    b.box([0, 0.036, 0.175], [0.2, 0.014, 0.12], 0.007, { matrix, bone: "head", color: "#5f584d", rough: 0.9, shape: (p) => { p.y -= p.x * p.x * 1.4; } });
    b.loft([{ y: 0.034, rx: 0.162, rz: 0.17 }, { y: 0.012, rx: 0.16, rz: 0.168 }], { seg: 24, matrix, bone: "head", color: spec.accent });
    b.tube([[-0.158, 0.06, 0.09], [-0.166, 0.055, -0.06]], 0.0065, { seg: 6, matrix, bone: "head", color: "#e8b33d" });
  },
  helm(b, spec) {
    const matrix = place(0.17, -0.004, -0.06);
    const steel = color("#aab3bb");
    b.loft([{ y: 0.18, rx: 0.008, rz: 0.008 }, { y: 0.165, rx: 0.06, rz: 0.062 }, { y: 0.11, rx: 0.13, rz: 0.136 }, { y: 0.02, rx: 0.164, rz: 0.171 }, { y: 0.006, rx: 0.185, rz: 0.195 }, { y: -0.012, rx: 0.205, rz: 0.215 }], { seg: 32, matrix, bone: "head", color: steel, rough: 0.28 });
    b.loft([{ y: 0.038, rx: 0.162, rz: 0.169 }, { y: 0.014, rx: 0.171, rz: 0.178 }], { seg: 28, matrix, bone: "head", color: "#c59a45", rough: 0.3 });
    b.box([0, 0.0, 0.178], [0.026, 0.1, 0.014], 0.006, { matrix, bone: "head", color: steel, rough: 0.3, shape: (p) => { p.z -= Math.max(0, p.y) * 0.4; } });
    b.tube([[0, 0.175, 0], [0, 0.235, -0.02], [0, 0.24, -0.1], [0, 0.17, -0.18]], [0.012, 0.03, 0.032, 0.006], { seg: 9, matrix, bone: "head", color: spec.accent, rough: 0.9 });
  },
  coif(b, spec) {
    hoodShell(b, { open: 1.0, radius: [0.16, 0.17, 0.166], tint: "#f7f2e6", trim: spec.accent, lining: "#cfc6b2" });
    const matrix = place(0.145, 0.004, -0.42);
    b.box([0, 0.176, 0.012], [0.04, 0.012, 0.012], 0.004, { matrix, bone: "head", color: "#6f9d64" });
    b.box([0, 0.176, 0.012], [0.012, 0.012, 0.04], 0.004, { matrix, bone: "head", color: "#6f9d64" });
  },
  glasses(b) {
    const at = HUMAN_REST.head;
    const matrix = new THREE.Matrix4().makeTranslation(at.x, at.y, at.z);
    for (const s of [1, -1]) {
      const ring = [];
      for (let i = 0; i <= 14; i++) ring.push([s * 0.057 + Math.sin((i / 14) * Math.PI * 2) * 0.043, 0.134 + Math.cos((i / 14) * Math.PI * 2) * 0.041, 0.153 - Math.max(0, s * Math.sin((i / 14) * Math.PI * 2)) * 0.016]);
      b.tube(ring, 0.0036, { seg: 6, along: b.segments(24, 10), cap: false, matrix, bone: "head", color: "#b98a3c", rough: 0.25 });
      b.tube([[s * 0.098, 0.142, 0.135], [s * 0.147, 0.146, 0.03], [s * 0.15, 0.138, -0.02]], 0.0034, { seg: 6, matrix, bone: "head", color: "#b98a3c", rough: 0.25 });
    }
    b.tube([[0.016, 0.142, 0.155], [0, 0.148, 0.158], [-0.016, 0.142, 0.155]], 0.0034, { seg: 6, matrix, bone: "head", color: "#b98a3c", rough: 0.25 });
  },
  circlet(b, spec) {
    const matrix = place(0.205, -0.008, -0.14);
    b.loft([{ y: 0.014, rx: 0.158, rz: 0.165 }, { y: 0.01, rx: 0.165, rz: 0.172 }, { y: -0.012, rx: 0.166, rz: 0.173 }, { y: -0.016, rx: 0.16, rz: 0.166 }], { seg: 34, matrix, bone: "head", color: "#e3b64c", rough: 0.22 });
    for (let i = 0; i < 7; i++) {
      const a = ((i - 3) / 3) * 1.25;
      const tall = 0.05 - Math.abs(i - 3) * 0.008;
      b.tube([[Math.sin(a) * 0.164, 0.0, Math.cos(a) * 0.171], [Math.sin(a) * 0.17, tall, Math.cos(a) * 0.177]], [0.012, 0.002], { seg: 6, flatten: 0.4, matrix, bone: "head", color: "#e3b64c", rough: 0.22 });
    }
    b.ball([0, 0.004, 0.177], [0.013, 0.015, 0.008], { seg: 8, matrix, bone: "head", color: spec.accent, glow: 0.5, rough: 0.1 });
  },
  beret(b, spec) {
    const matrix = place(0.2, -0.012, -0.12, -0.2);
    b.loft([{ y: 0.1, rx: 0.012, rz: 0.012 }, { y: 0.092, rx: 0.09, rz: 0.09 }, { y: 0.065, rx: 0.175, rz: 0.17 }, { y: 0.035, rx: 0.188, rz: 0.183 }, { y: 0.01, rx: 0.155, rz: 0.158 }, { y: -0.004, rx: 0.15, rz: 0.156 }], { seg: 30, matrix, bone: "head", color: spec.accent, rough: 1 });
    b.tube([[0, 0.095, 0], [0.004, 0.125, 0]], [0.007, 0.005], { seg: 6, matrix, bone: "head", color: shade(spec.accent, -0.3) });
  },
  cowl(b, spec) {
    const cloth = color(spec.main);
    hoodShell(b, { open: 0.96, radius: [0.18, 0.192, 0.19], peak: 0.012, drape: 0.012, tint: spec.main, trim: spec.accent });
    b.loft([{ y: 0.695, rx: 0.06, rz: 0.058 }, { y: 0.678, rx: 0.1, rz: 0.076 }, { y: 0.645, rx: 0.142, rz: 0.099 }, { y: 0.6, rx: 0.15, rz: 0.108 }], { seg: 24, bone: "chest", color: cloth, rough: 1 });
    b.ball([0, 0.56, 0.082], [0.016, 0.016, 0.006], { seg: 12, bone: "chest", color: "#e3b64c", rough: 0.2, glow: 0.25 });
  },
};

export function addHat(b, spec, shape) {
  if (spec.hat && hats[spec.hat]) hats[spec.hat](b, spec, shape);
}
