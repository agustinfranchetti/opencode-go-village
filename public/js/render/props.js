import { MAT } from "./kit.js";

export const PHASE = { base: 0, frame: 0.16, walls: 0.4, roof: 0.66, trim: 0.9 };

export const TONES = {
  timber: ["#5a3b27", "#67452d", "#4d3526", "#73502f"],
  plank: ["#9a7148", "#a87d50", "#8b6540", "#b58a5a"],
  plaster: ["#f0dfbf", "#e9cfa4", "#f3e8d2", "#e3b98c", "#dfc7a8", "#cfd6c4", "#e8c4b0"],
  stone: ["#a59c8e", "#98928a", "#b1a591"],
  thatch: ["#c7a566", "#b39257", "#d6b878"],
  tile: ["#b5532f", "#a8452b", "#c2653a", "#8f4630"],
  slate: ["#56616f", "#4c5866", "#646d78"],
  shutter: ["#3f6f73", "#7a3b32", "#4f6a3b", "#c08a3a", "#39557c", "#8a5a7a"],
  door: ["#6d4326", "#2f5d62", "#7c2f27", "#41593a", "#5b4a7a"],
  iron: "#3a3a40",
  glass: "#5f7f92",
  brass: "#d2a344",
};

const FLOWERS = ["#e2483d", "#f4c430", "#e88ab5", "#f6efe2", "#8a6fd1", "#f08a3c"];

export function footing(k, w, d, h = 0.16, tone = TONES.stone[0]) {
  k.phase(PHASE.base);
  k.box(0, -0.5, 0, w, 0.5 + h * 0.8, d, tone, MAT.stone);
  const size = 0.27;
  for (const [length, along, depth] of [[w, "x", d], [d, "z", w]]) {
    const count = Math.max(2, Math.round(length / size));
    for (const side of [-1, 1]) {
      for (let i = 0; i < count; i++) {
        const t = -length / 2 + ((i + 0.5) / count) * length;
        const o = (side * depth) / 2;
        const lift = h + k.rng.range(-0.02, 0.05);
        k.box(along === "x" ? t : o, -0.12, along === "x" ? o : t, (length / count) * 0.94, 0.12 + lift, 0.15, tone, MAT.stone, { ry: along === "x" ? 0 : Math.PI / 2, wonky: 0.035 });
      }
    }
  }
  return h;
}

export function frame(k, w, d, y, h, timber, { braces = true, mid = true } = {}) {
  k.phase(PHASE.frame);
  const t = 0.11;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box((sx * w) / 2, y - 0.05, (sz * d) / 2, t * 1.25, h + 0.05, t * 1.25, timber);
  for (const sz of [-1, 1]) {
    k.box(0, y, (sz * d) / 2, w, t, t, timber);
    k.box(0, y + h - t, (sz * d) / 2, w + 0.16, t * 1.1, t * 1.1, timber);
    if (mid && w > 1.4) for (const x of [-w / 6, w / 6]) k.box(x * 1.1, y, (sz * d) / 2, t * 0.8, h, t * 0.9, timber);
    if (braces) for (const sx of [-1, 1]) k.beam([(sx * w) / 2, y + h * 0.45, (sz * d) / 2], [sx * (w / 2 - h * 0.42), y + h - t, (sz * d) / 2], t * 0.75, timber);
  }
  for (const sx of [-1, 1]) {
    k.box((sx * w) / 2, y, 0, t, t, d, timber);
    k.box((sx * w) / 2, y + h - t, 0, t * 1.1, t * 1.1, d + 0.16, timber);
    if (mid && d > 1.4) k.box((sx * w) / 2, y, 0, t * 0.9, h, t * 0.8, timber);
    if (braces) for (const sz of [-1, 1]) k.beam([(sx * w) / 2, y + h * 0.45, (sz * d) / 2], [(sx * w) / 2, y + h - t, sz * (d / 2 - h * 0.4)], t * 0.75, timber);
  }
}

export function infill(k, w, d, y, h, color, mat = MAT.plaster) {
  k.phase(PHASE.walls);
  const t = 0.07;
  k.box(0, y, d / 2 - t / 2, w - 0.02, h, t, color, mat);
  k.box(0, y, -d / 2 + t / 2, w - 0.02, h, t, color, mat);
  k.box(w / 2 - t / 2, y, 0, t, h, d - 0.02, color, mat);
  k.box(-w / 2 + t / 2, y, 0, t, h, d - 0.02, color, mat);
}

export function planking(k, w, d, y, h, tones, { vertical = true, gap = 0.17 } = {}) {
  k.phase(PHASE.walls);
  const run = (length, place) => {
    if (vertical) {
      const n = Math.round(length / gap);
      for (let i = 0; i < n; i++) place(-length / 2 + ((i + 0.5) / n) * length, 0, (length / n) * 0.95, h + k.rng.range(-0.02, 0.02));
    } else {
      const n = Math.round(h / gap);
      for (let i = 0; i < n; i++) place(0, (i / n) * h, length, (h / n) * 0.93);
    }
  };
  for (const side of [-1, 1]) {
    run(w, (t, dy, bw, bh) => k.box(t, y + dy, (side * d) / 2, bw, bh, 0.06, k.rng.pick(tones)));
    run(d, (t, dy, bw, bh) => k.box((side * w) / 2, y + dy, t, 0.06, bh, bw, k.rng.pick(tones)));
  }
}

function slope(k, w, d, y, rise, over, side, draw) {
  const eaveZ = d / 2 + over;
  const drop = (rise / (d / 2)) * over;
  const length = Math.hypot(eaveZ, rise + drop);
  k.push(0, y - drop, 0, side > 0 ? 0 : Math.PI);
  k.push(0, 0, eaveZ, 0, Math.atan2(rise + drop, eaveZ));
  draw(length);
  k.pop().pop();
}

export function rafters(k, w, d, y, rise, over, timber) {
  k.phase(PHASE.frame + 0.12);
  const n = Math.max(3, Math.round(w / 0.55));
  for (const side of [-1, 1]) {
    slope(k, w, d, y, rise, over, side, (length) => {
      for (let i = 0; i < n; i++) k.box(-w / 2 + (i / (n - 1)) * w, -0.09, -length / 2, 0.07, 0.07, length, timber);
    });
  }
  k.box(0, y + rise - 0.1, 0, w + over, 0.09, 0.09, timber);
}

export function gables(k, w, d, y, rise, color, mat, timber) {
  k.phase(PHASE.walls);
  k.push(0, y, 0, Math.PI / 2);
  k.gable(0, 0, 0, d, rise, w - 0.04, color, mat);
  if (timber) {
    for (const s of [-1, 1]) {
      const f = (s * w) / 2;
      k.box(0, 0, f, 0.08, rise * 0.94, 0.06, timber);
      k.beam([-d / 2, 0.02, f], [0, rise, f], 0.07, timber);
      k.beam([d / 2, 0.02, f], [0, rise, f], 0.07, timber);
      k.box(0, rise * 0.36, f, d * 0.62, 0.07, 0.06, timber);
    }
  }
  k.pop();
}

export function thatch(k, w, d, y, rise, { over = 0.26, tone = TONES.thatch[0] } = {}) {
  k.phase(PHASE.roof);
  const span = w + over * 2;
  const columns = Math.round(span / 0.075);
  for (const side of [-1, 1]) {
    slope(k, w, d, y, rise, over, side, (length) => {
      const rows = Math.max(4, Math.round(length / 0.3));
      const depth = length / rows;
      k.box(0, -0.04, -length / 2, span * 0.97, 0.09, length, tone, MAT.thatch);
      for (let r = 0; r < rows; r++) {
        k.begin(tone, MAT.thatch);
        const hem = Array.from({ length: columns + 1 }, () => k.rng.range(-0.055, 0.05) + (r ? 0 : 0.05));
        const puff = Array.from({ length: columns + 1 }, (_, i) => k.rng.range(-0.012, 0.012) + 0.012 * Math.sin(i * 0.7 + r));
        const profile = [[0.03, 0.02, -0.6, 0.8], [-0.01, 0.1, 0.45, 0.9], [-depth * 0.5, 0.125, 0.12, 1], [-depth * 1.25, 0.06, 0.05, 1]];
        const at = (i, p) => {
          const [z, lift, nz, ny] = profile[p];
          const x = -span / 2 + (i / columns) * span;
          return { point: k.vec(x, lift + (p === 1 || p === 2 ? puff[i] : 0), -r * depth + z + (p < 2 ? hem[i] : 0)), normal: k.vec(puff[i] * 14, ny, nz).normalize(), uv: [(-r * depth + z) * 1.0, x] };
        };
        for (let i = 0; i < columns; i++) {
          for (let p = 0; p < profile.length - 1; p++) {
            const quad = [at(i, p), at(i + 1, p), at(i + 1, p + 1), at(i, p + 1)];
            k.face(quad.map((q) => q.point), quad.map((q) => q.normal), quad.map((q) => q.uv));
          }
        }
        for (const e of [0, columns]) {
          const edge = profile.map((_, p) => at(e, p).point);
          k.face(e ? edge : edge.reverse());
        }
      }
    });
  }
  k.box(0, y + rise + 0.05, 0, span * 1.01, 0.13, 0.36, tone, MAT.thatch, { wonky: 0.05, taper: 0.35 });
  for (let i = 0; i < 6; i++) {
    const x = -span / 2 + 0.16 + (i / 5) * (span - 0.32);
    for (const s of [-1, 1]) for (const z of [-0.23, 0.23]) k.beam([x - 0.11 * s, y + rise + 0.02, z], [x + 0.11 * s, y + rise + 0.2, 0], 0.024, "#7b5a34");
  }
}

export function tiles(k, w, d, y, rise, { over = 0.22, tones = TONES.tile, size = 0.19, timber = TONES.timber[0], ridge = true } = {}) {
  k.phase(PHASE.roof);
  const span = w + over * 2;
  const columns = Math.round(span / size);
  k.varied = 0.16;
  for (const side of [-1, 1]) {
    slope(k, w, d, y, rise, over, side, (length) => {
      const rows = Math.round(length / 0.22);
      const depth = length / rows;
      k.box(0, -0.05, -length / 2, span, 0.06, length, timber);
      for (let r = 0; r < rows; r++) {
        for (let i = 0; i < columns + (r % 2); i++) {
          const x = -span / 2 + ((i + (r % 2 ? 0 : 0.5)) / columns) * span;
          if (Math.abs(x) > span / 2 + 0.01) continue;
          k.box(x, 0.012 + k.rng.range(0, 0.012), -r * depth - depth * 0.5, (span / columns) * 0.93, 0.035, depth * 1.22, k.rng.pick(tones), MAT.tile, { rx: -0.1, wonky: 0.012, open: true });
        }
      }
    });
  }
  if (ridge) {
    const caps = Math.round(span / 0.24);
    for (let i = 0; i < caps; i++) k.box(-span / 2 + ((i + 0.5) / caps) * span, y + rise - 0.015, 0, (span / caps) * 0.94, 0.085, 0.2, k.rng.pick(tones), MAT.tile, { taper: 0.35, wonky: 0.015 });
  }
  k.varied = 0.07;
  k.phase(PHASE.trim);
  for (const sx of [-1, 1]) {
    k.push((sx * span) / 2, 0, 0, Math.PI / 2);
    const eave = d / 2 + over;
    const drop = (rise / (d / 2)) * over;
    k.beam([-eave, y - drop - 0.04, 0], [0, y + rise - 0.02, 0], 0.045, timber, MAT.wood, 0.13);
    k.beam([eave, y - drop - 0.04, 0], [0, y + rise - 0.02, 0], 0.045, timber, MAT.wood, 0.13);
    k.pop();
  }
}

export function pyramid(k, x, z, w, y, rise, tones, over = 0.12) {
  k.phase(PHASE.roof);
  const rows = Math.max(4, Math.round((rise + w / 2) / 0.17));
  k.varied = 0.14;
  for (let r = 0; r < rows; r++) {
    const t = r / rows;
    const half = (w / 2 + over) * (1 - t);
    const next = (w / 2 + over) * (1 - (r + 1.15) / rows);
    k.push(x, y + rise * t, z);
    const taper = Math.min(1, 1 - Math.max(0, next) / half);
    k.box(0, 0, 0, half * 2, (rise / rows) * 1.08, half * 2, k.rng.pick(tones), MAT.tile, { taper, wonky: 0.01 });
    k.pop();
  }
  k.varied = 0.07;
}

export function window(k, x, y, z, ry, { w = 0.34, h = 0.4, shutter, flowers = false, mat = MAT.glass, timber = TONES.timber[1], arch = false } = {}) {
  k.phase(PHASE.trim);
  k.push(x, y, z, ry);
  k.box(0, 0, 0.015, w, h, 0.03, TONES.glass, mat);
  if (arch) k.tube(0, h, 0, w / 2, w / 2, 0.03, 12, TONES.glass, mat, { rx: Math.PI / 2, cap: true });
  const f = 0.045;
  k.box(-w / 2, -0.02, 0.03, f, h + 0.04, 0.06, timber);
  k.box(w / 2, -0.02, 0.03, f, h + 0.04, 0.06, timber);
  if (!arch) k.box(0, h, 0.03, w + 0.1, f, 0.07, timber);
  k.box(0, -0.045, 0.05, w + 0.14, 0.045, 0.12, timber);
  k.box(0, 0, 0.032, 0.022, h, 0.02, timber);
  k.box(0, h * 0.5, 0.032, w, 0.022, 0.02, timber);
  if (shutter) {
    for (const s of [-1, 1]) {
      k.push(s * (w / 2 + 0.035), 0, 0.035, -s * 0.32);
      k.box(s * w * 0.24, 0, 0, w * 0.48, h, 0.028, shutter);
      k.box(s * w * 0.24, h * 0.22, 0.02, w * 0.44, 0.035, 0.015, timber);
      k.box(s * w * 0.24, h * 0.72, 0.02, w * 0.44, 0.035, 0.015, timber);
      k.pop();
    }
  }
  if (flowers) {
    k.box(0, -0.15, 0.1, w + 0.08, 0.1, 0.11, TONES.plank[2]);
    for (let i = 0; i < 9; i++) {
      const fx = (i / 8 - 0.5) * w;
      k.blob(fx, -0.03 + k.rng.range(-0.01, 0.03), 0.1 + k.rng.range(-0.03, 0.05), 0.045, 0.045, 0.045, i % 2 ? "#55852f" : k.rng.pick(FLOWERS), MAT.plain, { detail: 0 });
    }
  }
  k.pop();
}

export function door(k, x, y, z, ry, { w = 0.46, h = 0.86, color = TONES.door[0], timber = TONES.timber[1], double = false, step = true } = {}) {
  k.phase(PHASE.trim);
  k.push(x, y, z, ry);
  const boards = double ? 6 : 4;
  for (let i = 0; i < boards; i++) k.box(-w / 2 + ((i + 0.5) / boards) * w, 0, 0.03, (w / boards) * 0.94, h, 0.05, color);
  k.box(-w / 2 - 0.045, -0.02, 0.03, 0.085, h + 0.06, 0.11, timber);
  k.box(w / 2 + 0.045, -0.02, 0.03, 0.085, h + 0.06, 0.11, timber);
  k.box(0, h, 0.03, w + 0.24, 0.1, 0.13, timber);
  for (const hy of [0.2, 0.68]) for (const s of double ? [-1, 1] : [-1]) k.box(s * w * 0.25, h * hy, 0.062, w * (double ? 0.42 : 0.7), 0.035, 0.014, TONES.iron, MAT.metal);
  k.blob(double ? 0.05 : w * 0.34, h * 0.47, 0.075, 0.026, 0.026, 0.026, TONES.brass, MAT.metal, { detail: 1 });
  if (step) {
    k.box(0, -y - 0.1, 0.19, w + 0.24, y + 0.06, 0.26, TONES.stone[0], MAT.stone, { wonky: 0.02 });
    k.box(0, -y - 0.1, 0.36, w + 0.4, y * 0.5 + 0.06, 0.2, TONES.stone[1], MAT.stone, { wonky: 0.02 });
  }
  k.pop();
}

export function chimney(k, x, z, from, to, w = 0.32, tone = TONES.stone[1]) {
  k.phase(PHASE.walls + 0.14);
  const courses = Math.round((to - from) / 0.17);
  for (let i = 0; i < courses; i++) k.box(x, from + ((to - from) * i) / courses, z, w * (1 - (i / courses) * 0.14), (to - from) / courses - 0.008, w * (1 - (i / courses) * 0.14), tone, MAT.stone, { wonky: 0.022 });
  k.box(x, to, z, w * 1.08, 0.07, w * 1.08, tone, MAT.stone, { wonky: 0.02 });
  k.tube(x, to + 0.06, z, 0.085, 0.07, 0.14, 7, "#a5583a", MAT.tile, { cap: false });
  k.anchor("smoke", [x, to + 0.24, z]);
}

export function barrel(k, x, z, y = 0, s = 1) {
  k.push(x, y, z, k.rng.next() * 3, 0, 0, s);
  k.tube(0, 0, 0, 0.105, 0.135, 0.17, 10, "#8a5f38", MAT.wood, { cap: false });
  k.tube(0, 0.17, 0, 0.135, 0.105, 0.17, 10, "#8a5f38", MAT.wood);
  for (const by of [0.045, 0.27]) k.tube(0, by, 0, 0.128, 0.128, 0.026, 10, TONES.iron, MAT.metal, { cap: false });
  k.pop();
}

export function crate(k, x, z, y = 0, s = 0.28, goods = null) {
  k.push(x, y, z, k.rng.range(-0.3, 0.3));
  k.box(0, 0, 0, s, s * 0.8, s, "#a97f4e");
  for (const e of [-1, 1]) {
    k.box((e * s) / 2, 0, s / 2, 0.035, s * 0.84, 0.035, "#7d5a35");
    k.box((e * s) / 2, 0, -s / 2, 0.035, s * 0.84, 0.035, "#7d5a35");
  }
  if (goods) for (let i = 0; i < 11; i++) k.blob(k.rng.range(-0.36, 0.36) * s, s * 0.82 + k.rng.range(0, 0.03), k.rng.range(-0.36, 0.36) * s, 0.05, 0.05, 0.05, k.rng.pick(goods), MAT.plain, { detail: 1 });
  k.pop();
}

export function sack(k, x, z, y = 0, s = 1) {
  k.push(x, y, z, k.rng.next() * 6, 0, 0, s);
  k.blob(0, 0.12, 0, 0.13, 0.14, 0.11, "#cdb083", MAT.cloth, { detail: 1, rough: 0.05, seed: Math.round(x * 90 + z * 40) });
  k.tube(0, 0.23, 0, 0.035, 0.065, 0.07, 7, "#bfa176", MAT.cloth);
  k.pop();
}

export function lantern(k, x, y, z, hang = 0.12) {
  k.box(x, y, z, 0.014, hang, 0.014, TONES.iron, MAT.metal);
  k.box(x, y - 0.03, z, 0.11, 0.03, 0.11, TONES.iron, MAT.metal, { taper: 0.4 });
  k.box(x, y - 0.14, z, 0.075, 0.11, 0.075, "#ffcf7a", MAT.glass);
  k.box(x, y - 0.165, z, 0.1, 0.025, 0.1, TONES.iron, MAT.metal);
  k.anchor("lamps", [x, y - 0.1, z]);
}

export function bench(k, x, z, ry, length = 0.8, tone = TONES.plank[0]) {
  k.push(x, 0, z, ry);
  k.box(0, 0.22, 0, length, 0.045, 0.2, tone);
  for (const s of [-1, 1]) k.box(s * length * 0.38, 0, 0, 0.06, 0.22, 0.16, TONES.timber[1]);
  k.pop();
}

export function logPile(k, x, z, ry, rows = 3, length = 0.55) {
  k.push(x, 0, z, ry);
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i < rows - r + 1; i++) {
      const px = (i - (rows - r) / 2) * 0.135;
      k.tube(px, 0.065 + r * 0.115, -length / 2, 0.064, 0.06, length + k.rng.range(-0.05, 0.05), 7, "#7d5a3c", MAT.bark, { rx: Math.PI / 2, cap: false });
      k.tube(px, 0.065 + r * 0.115, length / 2 - 0.02, 0.058, 0.058, 0.03, 7, "#dcb780", MAT.wood, { rx: Math.PI / 2 });
    }
  }
  k.pop();
}

export function planter(k, x, z, s = 1) {
  k.push(x, 0, z, 0, 0, 0, s);
  k.tube(0, 0, 0, 0.09, 0.13, 0.18, 9, "#b8653f", MAT.tile, { cap: false });
  k.blob(0, 0.23, 0, 0.14, 0.12, 0.14, "#4f8233", MAT.leaf, { detail: 1, rough: 0.12 });
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    k.blob(Math.cos(a) * 0.1, 0.28 + (i % 3) * 0.03, Math.sin(a) * 0.1, 0.032, 0.032, 0.032, k.rng.pick(FLOWERS), MAT.plain, { detail: 0 });
  }
  k.pop();
}

export function banner(k, x, y, z, ry, w, h, color, accent) {
  k.push(x, y, z, ry);
  k.box(0, 0, 0.02, w + 0.12, 0.035, 0.035, TONES.timber[0]);
  const rows = 5;
  for (let i = 0; i < rows; i++) {
    const y0 = -(i / rows) * h;
    const y1 = -((i + 1) / rows) * h;
    k.sway = ((i + 1) / rows) * 0.05;
    const p = (px, py) => [px, py, 0.03];
    k.quad(p(-w / 2, y1), p(w / 2, y1), p(w / 2, y0), p(-w / 2, y0), i === 2 ? accent : color, MAT.cloth);
    k.quad(p(w / 2, y1), p(-w / 2, y1), p(-w / 2, y0), p(w / 2, y0), i === 2 ? accent : color, MAT.cloth);
  }
  k.tri([-w / 2, -h, 0.03], [0, -h, 0.03], [-w / 4, -h - w * 0.35, 0.03], color, MAT.cloth);
  k.tri([0, -h, 0.03], [w / 2, -h, 0.03], [w / 4, -h - w * 0.35, 0.03], color, MAT.cloth);
  k.sway = 0;
  k.pop();
}

export function pennant(k, x, y, z, h, color) {
  k.box(x, y, z, 0.035, h, 0.035, TONES.timber[1]);
  k.blob(x, y + h, z, 0.035, 0.035, 0.035, TONES.brass, MAT.metal, { detail: 1 });
  const segments = 4;
  for (let i = 0; i < segments; i++) {
    const x0 = (i / segments) * 0.62;
    const x1 = ((i + 1) / segments) * 0.62;
    const s0 = 0.15 * (1 - (i / segments) * 0.85);
    const s1 = 0.15 * (1 - ((i + 1) / segments) * 0.85);
    k.sway = 0.03 + i * 0.045;
    const top = y + h - 0.2;
    k.quad([x + x0, top - s0, z], [x + x1, top - s1, z], [x + x1, top + s1, z], [x + x0, top + s0, z], color, MAT.cloth);
    k.quad([x + x1, top - s1, z], [x + x0, top - s0, z], [x + x0, top + s0, z], [x + x1, top + s1, z], color, MAT.cloth);
  }
  k.sway = 0;
}

export { FLOWERS };
