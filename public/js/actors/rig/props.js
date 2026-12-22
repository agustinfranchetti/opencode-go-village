import * as THREE from "three";
import { MeshBuilder, color, randomFrom, shade } from "./builder.js";
import { actorMaterial } from "./material.js";

const WOOD = "#8a5a33";
const DARK_WOOD = "#5f3b20";
const STEEL = "#b9c2ca";
const IRON = "#6d747c";
const GOLD = "#e0b04a";

const shaft = (b, from, to, radius = 0.0085, tint = WOOD) => b.tube([[0, from, 0], [0, to, 0]], radius, { seg: 7, color: tint, rough: 0.8, along: 3 });

const recipes = {
  axe(b) {
    shaft(b, -0.13, 0.24);
    b.box([0, 0.2, 0.012], [0.024, 0.05, 0.05], 0.007, { color: IRON, rough: 0.4 });
    b.surfaceGrid(16, 6, (u, v, out) => {
      const a = u * Math.PI * 2;
      out.set(Math.cos(a) * 0.01 * (1 - v * 0.95), 0.2 + Math.sin(a) * (0.022 + v * v * 0.04) - v * 0.006, 0.03 + v * 0.065);
    }, { closed: true, color: (p, u, v) => (v > 0.8 ? color("#eef3f6") : color(STEEL)), rough: 0.25 });
  },
  pick(b) {
    shaft(b, -0.13, 0.26);
    b.tube([[0, 0.2, -0.14], [0, 0.238, -0.07], [0, 0.25, 0], [0, 0.238, 0.07], [0, 0.2, 0.14]], [0.002, 0.011, 0.016, 0.011, 0.002], { seg: 7, color: STEEL, rough: 0.3 });
    b.box([0, 0.248, 0], [0.03, 0.036, 0.044], 0.006, { color: IRON, rough: 0.4 });
  },
  hoe(b) {
    shaft(b, -0.16, 0.36, 0.008);
    b.tube([[0, 0.35, 0], [0, 0.365, 0.03], [0, 0.345, 0.05]], 0.006, { seg: 6, color: IRON, rough: 0.4 });
    b.box([0, 0.325, 0.056], [0.085, 0.062, 0.008], 0.003, { color: STEEL, rough: 0.3 });
  },
  hammer(b) {
    shaft(b, -0.05, 0.12, 0.009);
    b.box([0, 0.125, 0.004], [0.034, 0.036, 0.085], 0.008, { color: IRON, rough: 0.35 });
    b.ball([0, 0.125, 0.046], [0.02, 0.021, 0.006], { seg: 10, color: STEEL, rough: 0.25 });
  },
  rod(b) {
    b.tube([[0, -0.12, 0], [0, 0.25, 0], [0, 0.52, 0.02], [0, 0.72, 0.075]], [0.0095, 0.007, 0.004, 0.002], { seg: 6, color: "#a97a42", rough: 0.6 });
    b.tube([[0, -0.1, 0], [0, -0.02, 0]], 0.0125, { seg: 8, color: DARK_WOOD, rough: 0.9 });
    b.ball([0, 0.05, 0.018], [0.012, 0.018, 0.018], { seg: 9, color: GOLD, rough: 0.3 });
  },
  ladle(b) {
    shaft(b, -0.03, 0.2, 0.0065, "#a97a42");
    b.ball([0, 0.212, 0.008], [0.028, 0.022, 0.026], { seg: 10, color: WOOD, rough: 0.7 });
  },
  spear(b) {
    shaft(b, -0.38, 0.42, 0.0085);
    b.loft([{ y: 0.54, rx: 0.001, rz: 0.001 }, { y: 0.47, rx: 0.008, rz: 0.026 }, { y: 0.43, rx: 0.01, rz: 0.012 }, { y: 0.4, rx: 0.011, rz: 0.011 }], { seg: 8, smooth: false, color: STEEL, rough: 0.25 });
    b.tube([[0, 0.39, 0], [0, 0.36, 0]], 0.014, { seg: 8, color: "#b13d34" });
  },
  sickle(b) {
    shaft(b, -0.035, 0.05, 0.01);
    b.tube([[0, 0.05, 0], [0, 0.11, 0.04], [0, 0.17, 0.02], [0, 0.185, -0.04], [0, 0.16, -0.08]], [0.006, 0.01, 0.011, 0.008, 0.001], { seg: 6, up: [1, 0, 0], flatten: 0.35, color: STEEL, rough: 0.25 });
  },
  bowl(b) {
    const matrix = new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, 0, 0.045);
    b.loft([{ y: 0.026, rx: 0.046, rz: 0.046 }, { y: 0.026, rx: 0.052, rz: 0.052 }, { y: 0.005, rx: 0.046, rz: 0.046 }, { y: -0.018, rx: 0.026, rz: 0.026 }, { y: -0.02, rx: 0.002, rz: 0.002 }], { seg: 18, matrix, color: WOOD, rough: 0.7 });
    b.loft([{ y: 0.021, rx: 0.002, rz: 0.002 }, { y: 0.017, rx: 0.046, rz: 0.046 }], { seg: 16, matrix, color: "#c9793a", rough: 0.4 });
    for (const [x, z] of [[0.015, 0.01], [-0.018, 0.012], [0.003, -0.02]]) b.ball([x, 0.02, z], 0.0085, { seg: 7, matrix, color: x > 0 ? "#e8a13c" : "#7d9b46", rough: 0.6 });
  },
  book(b) {
    for (const s of [1, -1]) {
      const matrix = new THREE.Matrix4().makeRotationY(s * 0.32).setPosition(s * 0.04, 0.03, 0.03);
      b.box([0, 0, -0.004], [0.084, 0.115, 0.007], 0.003, { matrix, color: "#8e3b34", rough: 0.7 });
      b.box([0, 0, 0.004], [0.076, 0.106, 0.011], 0.004, { matrix, color: "#f4ead2", rough: 0.9 });
    }
  },
  staff(b) {
    shaft(b, -0.42, 0.44, 0.0105, DARK_WOOD);
    b.tube([[0, 0.43, 0], [0, 0.51, -0.028], [0, 0.585, -0.006], [0, 0.605, 0.05], [0, 0.572, 0.094], [0, 0.536, 0.092]], [0.0115, 0.0125, 0.011, 0.0095, 0.008, 0.004], { seg: 8, along: 16, color: DARK_WOOD, rough: 0.8 });
    for (const [y, r] of [[0.4, 0.0145], [0.415, 0.016], [0.43, 0.0145]]) b.tube([[0, y - 0.004, 0], [0, y + 0.004, 0]], r, { seg: 9, along: 2, color: GOLD, rough: 0.3 });
  },
  beacon(b) {
    b.tube([[0, 0.004, 0], [0, -0.03, 0]], 0.0032, { seg: 5, color: GOLD });
    b.loft([{ y: -0.022, rx: 0.004, rz: 0.004 }, { y: -0.032, rx: 0.018, rz: 0.018 }, { y: -0.044, rx: 0.036, rz: 0.036 }, { y: -0.05, rx: 0.034, rz: 0.034 }], { seg: 6, smooth: false, color: GOLD, rough: 0.35 });
    b.ball([0, -0.086, 0], [0.02, 0.03, 0.02], { seg: 12, color: "#ffd98c", glow: 3.4, rough: 0.2 });
    for (let i = 0; i < 6; i++) {
      const [x, z] = [Math.sin((i / 6) * Math.PI * 2) * 0.029, Math.cos((i / 6) * Math.PI * 2) * 0.029];
      b.tube([[x, -0.046, z], [x * 1.08, -0.086, z * 1.08], [x, -0.124, z]], 0.0026, { seg: 5, color: GOLD, rough: 0.35 });
    }
    b.loft([{ y: -0.12, rx: 0.033, rz: 0.033 }, { y: -0.13, rx: 0.036, rz: 0.036 }, { y: -0.138, rx: 0.02, rz: 0.02 }, { y: -0.146, rx: 0.003, rz: 0.003 }], { seg: 6, smooth: false, color: GOLD, rough: 0.35 });
  },
  can(b) {
    b.loft([{ y: 0.05, rx: 0.035, rz: 0.035 }, { y: 0.045, rx: 0.045, rz: 0.045 }, { y: -0.035, rx: 0.05, rz: 0.05 }, { y: -0.04, rx: 0.02, rz: 0.02 }], { seg: 16, matrix: new THREE.Matrix4().makeTranslation(0, 0, 0.07), color: "#7fa0a8", rough: 0.35 });
    b.tube([[0, -0.01, 0.11], [0, 0.03, 0.16], [0, 0.06, 0.18]], [0.012, 0.009, 0.014], { seg: 8, color: "#6f909a", rough: 0.35 });
    b.tube([[0, 0.05, 0.05], [0, 0.03, 0.0], [0, -0.03, 0.03]], 0.006, { seg: 6, color: DARK_WOOD });
  },
  mug(b) {
    b.loft([{ y: 0.036, rx: 0.02, rz: 0.02 }, { y: 0.036, rx: 0.026, rz: 0.026 }, { y: -0.03, rx: 0.028, rz: 0.028 }, { y: -0.032, rx: 0.002, rz: 0.002 }], { seg: 14, matrix: new THREE.Matrix4().makeTranslation(0, 0, 0.034), color: WOOD, rough: 0.7 });
    b.ball([0, 0.04, 0.034], [0.026, 0.013, 0.026], { seg: 10, matrix: null, color: "#fff4dc", rough: 0.9 });
  },
  lantern(b) {
    b.tube([[0, 0, 0], [0, -0.03, 0]], 0.0035, { seg: 5, color: IRON });
    b.box([0, -0.036, 0], [0.05, 0.012, 0.05], 0.005, { color: IRON, rough: 0.4 });
    b.box([0, -0.07, 0], [0.034, 0.054, 0.034], 0.01, { color: "#ffc766", glow: 4.5 });
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.tube([[x * 0.02, -0.036, z * 0.02], [x * 0.02, -0.102, z * 0.02]], 0.003, { seg: 5, color: IRON });
    b.box([0, -0.103, 0], [0.05, 0.01, 0.05], 0.004, { color: IRON, rough: 0.4 });
  },
};

const cargo = {
  wood(b) {
    for (const [x, y, z, tilt] of [[0, 0, 0, 0.03], [0.01, 0.002, 0.052, -0.04], [-0.005, 0.044, 0.026, 0.02]]) {
      const [p, q] = [[-0.15 + x, y - tilt * 0.5, z], [0.15 + x, y + tilt * 0.5, z]];
      b.tube([p, q], 0.026, { seg: 9, blunt: true, along: 4, rough: 0.95, color: (v) => (Math.abs(v.x - x) > 0.151 ? color("#d9b27c") : color("#6e4a2d")) });
    }
    b.tube([[-0.05, -0.028, 0.026], [-0.05, 0.03, -0.028], [-0.05, 0.075, 0.026], [-0.05, 0.03, 0.082], [-0.05, -0.03, 0.026]], 0.005, { seg: 5, color: "#cdb98a" });
  },
  stone(b) {
    const random = randomFrom("cargo-stone");
    for (const [x, y, z, r] of [[-0.035, 0, 0.01, 0.052], [0.045, -0.004, 0.012, 0.045], [0.004, 0.05, 0.014, 0.04]]) b.ball([x, y, z], [r, r * 0.8, r * 0.9], { seg: 8, flat: true, color: shade("#8e959b", (random() - 0.5) * 0.2), rough: 0.9, shape: (p) => p.addScalar(Math.sin(p.x * 90 + p.y * 70) * 0.005) });
  },
  berries(b) {
    basket(b, "#a87c45");
    const random = randomFrom("cargo-berries");
    for (let i = 0; i < 18; i++) {
      const a = i * 2.4;
      const r = Math.sqrt(i / 18) * 0.052;
      b.ball([Math.sin(a) * r, 0.036 + (1 - i / 18) * 0.018, 0.03 + Math.cos(a) * r], 0.0145, { seg: 7, color: random() < 0.5 ? "#4757b8" : "#7a3f9e", rough: 0.3 });
    }
  },
  fish(b) {
    basket(b, "#8d7350");
    for (const [x, a] of [[-0.02, 0.5], [0.02, -0.35]]) {
      const matrix = new THREE.Matrix4().makeRotationZ(a).setPosition(x, 0.055, 0.03);
      fishShape(b, matrix, 0.75);
    }
  },
  meat(b) {
    b.ball([0.02, 0.01, 0.02], [0.062, 0.045, 0.045], { seg: 14, color: (v) => (v.y > 0.03 ? color("#c5694a") : color("#a8492f")), rough: 0.45 });
    b.tube([[-0.03, 0.01, 0.02], [-0.095, 0.022, 0.02]], [0.013, 0.01], { seg: 7, color: "#f3e8d2" });
    b.ball([-0.098, 0.031, 0.02], 0.014, { seg: 8, color: "#f3e8d2" });
    b.ball([-0.1, 0.014, 0.022], 0.014, { seg: 8, color: "#f3e8d2" });
  },
  wheat(b) {
    const random = randomFrom("cargo-wheat");
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4;
      const r = Math.sqrt(i / 26);
      const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
      const top = 0.15 + random() * 0.05;
      b.tube([[x * 0.045, -0.1, 0.02 + z * 0.04], [x * 0.016, 0, 0.02 + z * 0.016], [x * 0.07, top, 0.02 + z * 0.06]], [0.003, 0.003, 0.003], { seg: 4, color: "#d8b456", rough: 0.9 });
      b.ball([x * 0.077, top + 0.016, 0.02 + z * 0.066], [0.0085, 0.024, 0.0085], { seg: 6, color: random() < 0.5 ? "#f0cc62" : "#dba93d", rough: 0.8 });
    }
    b.loft([{ y: 0.014, z: 0.02, rx: 0.023, rz: 0.023 }, { y: 0, z: 0.02, rx: 0.026, rz: 0.026 }, { y: -0.014, z: 0.02, rx: 0.023, rz: 0.023 }], { seg: 10, color: "#a5482f" });
  },
  meal(b) {
    b.loft([{ y: 0.045, z: 0.02, rx: 0.07, rz: 0.07 }, { y: 0.045, z: 0.02, rx: 0.08, rz: 0.08 }, { y: 0.0, z: 0.02, rx: 0.07, rz: 0.07 }, { y: -0.03, z: 0.02, rx: 0.035, rz: 0.035 }, { y: -0.032, z: 0.02, rx: 0.002, rz: 0.002 }], { seg: 20, color: WOOD, rough: 0.7 });
    b.loft([{ y: 0.04, z: 0.02, rx: 0.002, rz: 0.002 }, { y: 0.034, z: 0.02, rx: 0.07, rz: 0.07 }], { seg: 18, color: "#cc7d38", rough: 0.35 });
    for (let i = 0; i < 7; i++) b.ball([Math.sin(i * 2.4) * 0.04, 0.04, 0.02 + Math.cos(i * 2.4) * 0.035], 0.012, { seg: 7, color: ["#e8a13c", "#7d9b46", "#efe0b8"][i % 3], rough: 0.6 });
  },
};

export function fishShape(b, matrix, scale = 1, tints = ["#8fa9b8", "#dfe7e6"]) {
  const s = (n) => n * scale;
  b.loft([{ y: s(0.085), rx: s(0.003), rz: s(0.004) }, { y: s(0.065), rx: s(0.013), rz: s(0.021) }, { y: s(0.02), rx: s(0.018), rz: s(0.032) }, { y: s(-0.04), rx: s(0.01), rz: s(0.018) }, { y: s(-0.07), rx: s(0.003), rz: s(0.007) }], { seg: 10, matrix, color: (v, u) => color(Math.cos(u * Math.PI * 2) > -0.1 ? tints[1] : tints[0]), rough: 0.25 });
  b.tube([[0, s(-0.066), 0], [0, s(-0.1), s(0.026)]], [s(0.008), s(0.002)], { seg: 5, up: [1, 0, 0], flatten: 0.3, matrix, color: tints[0], rough: 0.4 });
  b.tube([[0, s(-0.066), 0], [0, s(-0.1), s(-0.026)]], [s(0.008), s(0.002)], { seg: 5, up: [1, 0, 0], flatten: 0.3, matrix, color: tints[0], rough: 0.4 });
  for (const side of [1, -1]) b.ball([side * s(0.0125), s(0.062), s(0.006)], s(0.0045), { seg: 6, matrix, color: "#121212", rough: 0.1 });
}

function basket(b, tint) {
  const weave = (v, u) => color(tint).multiplyScalar(Math.sin(u * 90) * Math.sin(v.y * 330) > 0 ? 1.08 : 0.78);
  b.loft([{ y: 0.03, z: 0.03, rx: 0.074, rz: 0.066 }, { y: 0.036, z: 0.03, rx: 0.08, rz: 0.072 }, { y: 0.028, z: 0.03, rx: 0.081, rz: 0.073 }, { y: -0.035, z: 0.03, rx: 0.058, rz: 0.052 }, { y: -0.037, z: 0.03, rx: 0.002, rz: 0.002 }], { seg: 26, steps: 3, color: weave, rough: 0.95 });
  b.loft([{ y: 0.024, z: 0.03, rx: 0.002, rz: 0.002 }, { y: 0.022, z: 0.03, rx: 0.075, rz: 0.067 }], { seg: 16, color: "#3a2a1c" });
}

const furniture = {
  stump(b) {
    b.loft([{ y: 0.165, rx: 0.002, rz: 0.002 }, { y: 0.165, rx: 0.093, rz: 0.09 }, { y: 0.15, rx: 0.1, rz: 0.097 }, { y: 0.05, rx: 0.1, rz: 0.1 }, { y: 0.0, rx: 0.125, rz: 0.12 }, { y: -0.05, rx: 0.13, rz: 0.13 }], { seg: 18, smooth: false, rough: 0.95, wave: (a, v) => (v > 0.3 ? Math.sin(a * 6) * 0.007 : 0), color: (v) => (v.y > 0.155 ? color(Math.sin(Math.hypot(v.x, v.z) * 260) > 0 ? "#d6ad74" : "#c4965c") : color("#6b4a2e")) });
  },
  bedroll(b) {
    b.box([0, 0.012, -0.12], [0.3, 0.03, 0.98], 0.012, { seg: 16, color: "#b89b6a", rough: 1 });
    b.box([0, 0.055, -0.56], [0.22, 0.07, 0.13], 0.032, { seg: 16, color: "#efe6d2", rough: 1 });
    b.surfaceGrid(18, 20, (u, v, out) => {
      const x = (u - 0.5) * 2;
      out.set(x * 0.165, 0.168 * Math.sqrt(Math.max(0, 1 - Math.abs(x) ** 3.2)) + 0.012 + Math.sin(v * 16 + x * 3) * 0.004, -0.2 + v * 0.54);
      if (v > 0.9) out.y *= 1 - (v - 0.9) * 6;
    }, { rough: 1, color: (p, u, v) => color((Math.floor(u * 9) + Math.floor(v * 10)) % 2 ? "#a9473a" : v < 0.08 ? "#f0e4c8" : "#c8674e") });
  },
  grave(b) {
    b.ball([0, -0.02, 0.18], [0.16, 0.085, 0.32], { seg: 16, color: "#6d5238", rough: 1 });
    b.loft([{ y: 0.42, rx: 0.02, rz: 0.03, z: -0.17 }, { y: 0.4, rx: 0.085, rz: 0.036, z: -0.17 }, { y: 0.33, rx: 0.13, rz: 0.04, z: -0.17 }, { y: -0.05, rx: 0.135, rz: 0.044, z: -0.17 }], { seg: 20, color: "#9aa0a2", rough: 0.9 });
    b.box([0, 0.27, -0.128], [0.022, 0.13, 0.012], 0.004, { color: "#6d7375" });
    b.box([0, 0.295, -0.128], [0.08, 0.022, 0.012], 0.004, { color: "#6d7375" });
    const petals = ["#f3c6d8", "#f6e27a", "#ffffff", "#c9a8f0"];
    for (let i = 0; i < 9; i++) {
      const [x, z] = [Math.sin(i * 2.4) * 0.1, 0.1 + Math.cos(i * 1.7) * 0.18];
      const y = 0.062 - Math.abs(x) * 0.2;
      b.tube([[x, y - 0.03, z], [x, y + 0.035, z]], 0.003, { seg: 4, color: "#5b8a46" });
      for (let k = 0; k < 5; k++) b.ball([x + Math.sin(k * 1.257) * 0.012, y + 0.042, z + Math.cos(k * 1.257) * 0.012], [0.009, 0.004, 0.009], { seg: 6, color: petals[i % 4] });
      b.ball([x, y + 0.045, z], 0.006, { seg: 6, color: "#e8a13c" });
    }
  },
};

const libraries = { ...recipes, ...Object.fromEntries(Object.entries(cargo).map(([k, v]) => [`cargo:${k}`, v])), ...furniture };
const cache = new Map();

export function propGeometry(name) {
  if (!libraries[name]) return null;
  if (!cache.has(name)) {
    const b = new MeshBuilder({}, 1);
    libraries[name](b);
    cache.set(name, b.build());
  }
  return cache.get(name);
}

export function createProp(name) {
  const geometry = propGeometry(name);
  if (!geometry) return null;
  const mesh = new THREE.Mesh(geometry, actorMaterial());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = name;
  return mesh;
}
