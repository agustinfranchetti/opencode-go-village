import { Euler, Group, Matrix4, Quaternion, Vector3 } from "three";
import { TERRAIN } from "/shared/content.js";
import { createRng } from "/shared/rng.js";
import { Instances } from "./instances.js";
import { Kit, MAT } from "./kit.js";
import { createMatte, matteUniforms } from "./matte.js";
import { hash2, valueNoise } from "./noise.js";

function reeds(coarse = false) {
  const k = new Kit(2, coarse);
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4;
    const r = 0.05 * Math.sqrt(i);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const h = 0.45 + k.rng.next() * 0.4;
    const lx = Math.cos(a) * 0.12;
    const lz = Math.sin(a) * 0.12;
    k.sway = 1.6;
    if (coarse && i % 2) continue;
    const wide = coarse ? 0.028 : 0.017;
    for (const f of [1, -1]) k.tri([x - wide * f, -0.2, z], [x + wide * f, -0.2, z], [x + lx, h, z + lz], i % 2 ? "#7f9a45" : "#96a850", MAT.plain);
    if (i % 3 === 0) k.tubeBetween([x + lx * 0.7, h * 0.8, z + lz * 0.7], [x + lx * 0.95, h * 1.05, z + lz * 0.95], 0.026, 0.022, 5, "#6b4226", MAT.plain);
  }
  return k.geometry();
}

function pebbles(coarse = false) {
  const k = new Kit(3, coarse);
  for (let i = 0; i < 4; i++) k.blob((k.rng.next() - 0.5) * 0.4, 0.02, (k.rng.next() - 0.5) * 0.4, 0.05 + k.rng.next() * 0.05, 0.04, 0.05 + k.rng.next() * 0.03, ["#9b938a", "#b3a896", "#857f7a", "#a79c8a"][i], MAT.stone, { detail: 0, rough: 0.12, flat: true, seed: i });
  return k.geometry();
}

function fern(coarse = false) {
  const k = new Kit(4, coarse);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + (i % 2) * 0.3;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const r = 0.26 + (i % 3) * 0.05;
    const tone = i % 2 ? "#4f7d34" : "#639040";
    k.sway = 0.8;
    const p = (t, w) => [c * r * t - s * w, 0.02 + Math.sin(t * 2.3) * 0.2, s * r * t + c * w];
    for (const [t0, t1, w0, w1] of coarse ? [[0.1, 0.9, 0.03, 0.03]] : [[0, 0.5, 0.012, 0.055], [0.5, 1.05, 0.055, 0.004]]) {
      k.quad(p(t0, -w0), p(t1, -w1), p(t1, w1), p(t0, w0), tone, MAT.plain);
      k.quad(p(t0, w0), p(t1, w1), p(t1, -w1), p(t0, -w0), tone, MAT.plain);
    }
  }
  return k.geometry();
}

function mushrooms(coarse = false) {
  const k = new Kit(5, coarse);
  for (const [x, z, s] of [[0, 0, 1], [0.11, 0.05, 0.7], [-0.06, 0.1, 0.55]]) {
    k.tube(x, 0, z, 0.022 * s, 0.018 * s, 0.1 * s, 7, "#f3e7cf", MAT.plain);
    k.blob(x, 0.1 * s, z, 0.07 * s, 0.045 * s, 0.07 * s, "#c8412f", MAT.plain, { detail: 1 });
    for (let i = 0; i < (coarse ? 0 : 4); i++) k.blob(x + Math.cos(i * 1.7) * 0.04 * s, 0.13 * s, z + Math.sin(i * 1.7) * 0.04 * s, 0.011, 0.008, 0.011, "#fff6e4", MAT.plain, { detail: 0 });
  }
  return k.geometry();
}

function lilies(coarse = false) {
  const k = new Kit(6, coarse);
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4;
    const r = 0.17 * Math.sqrt(i);
    k.tube(Math.cos(a) * r, 0.015, Math.sin(a) * r, 0.1 + (i % 3) * 0.02, 0.1 + (i % 3) * 0.02, 0.012, 9, i % 2 ? "#4f8a44" : "#66a04c", MAT.plain);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.283;
    k.blob(0.02 + Math.cos(a) * 0.035, 0.05, Math.sin(a) * 0.035, 0.028, 0.035, 0.028, "#f7c3d6", MAT.plain, { detail: 0 });
  }
  return k.geometry();
}

function fallenLog(coarse = false) {
  const k = new Kit(7, coarse);
  k.tube(-0.5, 0.1, 0, 0.12, 0.1, 1.0, 9, "#6d523a", MAT.bark, { rz: -Math.PI / 2 });
  k.tube(0.49, 0.1, 0, 0.095, 0.095, 0.02, 9, "#cda36c", MAT.wood, { rz: -Math.PI / 2 });
  k.tubeBetween([0.1, 0.14, 0], [0.22, 0.36, 0.1], 0.04, 0.02, 5, "#6d523a");
  for (let i = 0; i < 6; i++) k.blob(-0.4 + i * 0.13, 0.2, (k.rng.next() - 0.5) * 0.08, 0.075, 0.03, 0.06, "#6c8c3a", MAT.leaf, { detail: 0 });
  return k.geometry();
}

const SHARE = { high: 1, medium: 0.85, low: 0.6 };

export function createDecor(field) {
  const group = new Group();
  const uniforms = matteUniforms();
  const material = createMatte({ instanced: true, uniforms });
  const matrix = new Matrix4();
  const position = new Vector3();
  const rotation = new Quaternion();
  const scale = new Vector3();
  const euler = new Euler();
  const rng = createRng(field.size * 13 + 5);
  const kinds = {
    reeds: { build: reeds, rows: [], radius: 0.7, reach: 62 },
    pebbles: { build: pebbles, rows: [], radius: 0.4, reach: 34 },
    fern: { build: fern, rows: [], radius: 0.5, reach: 48 },
    mushrooms: { build: mushrooms, rows: [], radius: 0.3, reach: 30 },
    lilies: { build: lilies, rows: [], floats: true, radius: 0.7, reach: 60 },
    log: { build: fallenLog, rows: [], radius: 0.8, reach: 70 },
  };

  const suits = (row) => {
    const i = field.index(Math.floor(row.x), Math.floor(row.y));
    if (field.road[i] || field.plotAt[i]) return false;
    const h = field.gridHeight(row.x, row.y);
    const t = field.terrain[i];
    if (row.kind === "reeds") return h > -0.22 && h < 0.13;
    if (row.kind === "lilies") return h < -0.22 && h > -0.95;
    if (row.kind === "pebbles") return h > 0.02 && t !== TERRAIN.FERTILE;
    return t === TERRAIN.FOREST && h > 0.2;
  };

  const add = (kind, x, y, s) => {
    const row = { kind, x, y, s, turn: rng.next() * 6.283, tint: rng.next() };
    if (suits(row)) kinds[kind].rows.push(row);
  };

  for (let ty = 0; ty < field.size; ty++) {
    for (let tx = 0; tx < field.size; tx++) {
      const t = field.terrain[field.index(tx, ty)];
      const x = tx + rng.next();
      const y = ty + rng.next();
      const patch = valueNoise(tx * 0.24 + 11, ty * 0.24 + 4);
      if (t <= TERRAIN.SAND || field.gridHeight(x, y) < 0.3) {
        for (let i = 0; i < 5; i++) if (patch > 0.46) add("reeds", tx + rng.next(), ty + rng.next(), rng.range(0.7, 1.25));
        if (patch > 0.5 && hash2(tx, ty) > 0.55) add("lilies", x, y, rng.range(0.7, 1.2));
        if (rng.chance(0.35)) add("pebbles", x, y, rng.range(0.6, 1.4));
      } else if (t === TERRAIN.FOREST) {
        if (rng.chance(0.8)) add("fern", tx + rng.next(), ty + rng.next(), rng.range(0.7, 1.35));
        if (rng.chance(0.09)) add("mushrooms", x, y, rng.range(0.7, 1.3));
        if (rng.chance(0.035)) add("log", x, y, rng.range(0.8, 1.2));
      } else if (rng.chance(t === TERRAIN.ROCK ? 0.7 : 0.05)) add("pebbles", x, y, rng.range(0.6, 1.5));
    }
  }

  const write = (kind, i) => {
    const row = kind.rows[i];
    const h = field.gridHeight(row.x, row.y);
    position.set(row.x, kind.floats ? 0.005 : Math.max(-0.2, h) - 0.01, row.y);
    rotation.setFromEuler(euler.set(0, row.turn, 0));
    scale.setScalar(suits(row) ? row.s : 0);
    matrix.compose(position, rotation, scale);
    kind.batch.write(i, matrix, row.tint, -99, 1, 1);
  };

  for (const kind of Object.values(kinds)) {
    const { radius, reach } = kind;
    kind.batch = new Instances(group, [{ geometry: kind.build(), lod: kind.build(true), material }], Math.max(1, kind.rows.length), { radius, middle: radius * 0.4, reach, casts: false });
    kind.rows.forEach((_, i) => write(kind, kind.batch.claim() ?? i));
  }

  return {
    group,
    setQuality(quality) {
      for (const kind of Object.values(kinds)) {
        kind.batch.share = SHARE[quality];
        kind.batch.dirty = true;
      }
    },
    reposition({ x0, y0, x1, y1 }) {
      for (const kind of Object.values(kinds)) {
        kind.rows.forEach((row, i) => {
          if (row.x < x0 || row.x > x1 || row.y < y0 || row.y > y1) return;
          write(kind, i);
        });
      }
    },
    cull(sight) {
      group.visible = sight.eye.y < 60;
      if (group.visible) for (const kind of Object.values(kinds)) kind.batch.cull(sight);
    },
    dispose() {
      for (const kind of Object.values(kinds)) {
        kind.batch.dispose();
      }
      material.dispose();
    },
  };
}
