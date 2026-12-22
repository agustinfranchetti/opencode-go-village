import { hashSeed } from "/shared/rng.js";
import { Kit, MAT } from "./kit.js";
import {
  banner, barrel, bench, chimney, crate, door, FLOWERS, footing, frame, gables, infill, lantern, logPile, pennant, PHASE, planking, planter, pyramid, rafters, sack, thatch, tiles, TONES, window,
} from "./props.js";

const HALF = Math.PI / 2;

function house(k, W, D) {
  const { rng } = k;
  const w = W - 0.42;
  const d = D - 0.46;
  const timber = rng.pick(TONES.timber);
  const plaster = rng.pick(TONES.plaster);
  const shutter = rng.pick(TONES.shutter);
  const h = rng.range(1.02, 1.16);
  const rise = rng.range(0.86, 1.06);
  const style = rng.int(0, 2);
  const turned = rng.chance(0.45);
  const y = footing(k, w + 0.1, d + 0.1, 0.17, rng.pick(TONES.stone));
  frame(k, w, d, y, h, timber);
  if (style === 2) planking(k, w - 0.05, d - 0.05, y, h, TONES.plank);
  else infill(k, w, d, y, h, plaster);
  if (style === 1) {
    k.phase(PHASE.walls);
    for (const s of [-1, 1]) k.box(0, y, (s * d) / 2, w, h * 0.36, 0.1, TONES.stone[0], MAT.stone);
    for (const s of [-1, 1]) k.box((s * w) / 2, y, 0, 0.1, h * 0.36, d, TONES.stone[0], MAT.stone);
  }
  const top = y + h;
  k.push(0, 0, 0, turned ? HALF : 0);
  const [rw, rd] = turned ? [d, w] : [w, d];
  gables(k, rw, rd, top, rise, style === 2 ? TONES.plank[1] : plaster, style === 2 ? MAT.wood : MAT.plaster, timber);
  rafters(k, rw, rd, top, rise, 0.2, timber);
  if (rng.chance(0.58)) thatch(k, rw, rd, top, rise, { tone: rng.pick(TONES.thatch) });
  else tiles(k, rw, rd, top, rise, { tones: rng.chance(0.75) ? TONES.tile : TONES.slate, timber });
  k.pop();
  if (turned) window(k, 0, top + rise * 0.3, d / 2 + 0.04, 0, { w: 0.24, h: 0.26, timber });
  const side = k.doorX < 0 ? -1 : 1;
  door(k, side * w * 0.2, y, d / 2 + 0.02, 0, { color: rng.pick(TONES.door), timber });
  window(k, -side * w * 0.25, y + 0.42, d / 2 + 0.02, 0, { shutter, flowers: rng.chance(0.7), timber });
  window(k, w / 2 + 0.02, y + 0.42, 0, HALF, { shutter, timber });
  window(k, -w / 2 - 0.02, y + 0.42, -0.1, -HALF, { shutter, flowers: rng.chance(0.4), timber });
  window(k, 0.1, y + 0.42, -d / 2 - 0.02, Math.PI, { timber });
  chimney(k, -side * w * 0.3, turned ? -0.12 : -d * 0.26, top - 0.1, top + rise + 0.28, 0.27);
  k.phase(PHASE.trim + 0.02);
  lantern(k, side * w * 0.2 + 0.36, y + 0.95, d / 2 + 0.13);
  const extra = rng.int(0, 3);
  if (extra === 0) logPile(k, side * (w / 2 + 0.16), -0.28, HALF, 3, 0.3);
  if (extra === 1) barrel(k, side * (w / 2 + 0.02), d / 2 + 0.17);
  if (extra === 2) bench(k, -side * w * 0.26, d / 2 + 0.19, 0, 0.55);
  if (extra === 3) planter(k, -side * w * 0.02 - side * 0.12, d / 2 + 0.15, 0.85);
  return top + rise;
}

function storehouse(k, W, D) {
  const w = W - 0.4;
  const d = D - 0.44;
  const timber = TONES.timber[2];
  const y = footing(k, w + 0.08, d + 0.08, 0.24);
  const h = 1.18;
  const top = y + h;
  frame(k, w, d, y, h, timber);
  planking(k, w - 0.04, d - 0.04, y, h, ["#9c4a34", "#a8523a", "#8f4431", "#a35036"]);
  const rise = 1.02;
  gables(k, w, d, top, rise, "#9c4a34", MAT.wood, timber);
  rafters(k, w, d, top, rise, 0.24, timber);
  tiles(k, w, d, top, rise, { over: 0.24, tones: ["#7b6a58", "#6b5b4b", "#8a7763", "#75634f"], timber });
  door(k, 0, y, d / 2 + 0.03, 0, { w: 0.92, h: 0.98, double: true, color: "#c9a36d", timber: "#e9dcc0" });
  k.phase(PHASE.trim);
  for (const s of [-1, 1]) {
    k.beam([s * 0.44, y + 0.06, d / 2 + 0.09], [s * 0.04, y + 0.9, d / 2 + 0.09], 0.05, "#e9dcc0");
    window(k, s * w * 0.36, y + 0.52, d / 2 + 0.03, 0, { w: 0.26, h: 0.28, timber: "#e9dcc0" });
  }
  k.box(0, top + 0.32, d / 2 + 0.24, 0.07, 0.07, 0.6, timber);
  k.box(0, top - 0.12, d / 2 + 0.48, 0.015, 0.44, 0.015, "#c7b48a");
  sack(k, 0, d / 2 + 0.48, top - 0.36, 0.8);
  window(k, w / 2 + 0.03, top + 0.18, 0, HALF, { w: 0.3, h: 0.3, timber: "#e9dcc0" });
  window(k, -w / 2 - 0.03, top + 0.18, 0, -HALF, { w: 0.3, h: 0.3, timber: "#e9dcc0" });
  crate(k, -w * 0.36, d / 2 + 0.24, 0, 0.3, ["#c8412f", "#d95b3a"]);
  crate(k, -w * 0.36, d / 2 + 0.25, 0.25, 0.24);
  barrel(k, w * 0.33, d / 2 + 0.22);
  barrel(k, w * 0.43, d / 2 + 0.24, 0, 0.9);
  sack(k, w * 0.23, d / 2 + 0.25);
  sack(k, w * 0.25, d / 2 + 0.12, 0.05);
  lantern(k, -0.66, y + 0.98, d / 2 + 0.15);
  lantern(k, 0.66, y + 0.98, d / 2 + 0.15);
  return top + rise;
}

function kitchen(k, W, D) {
  const w = W - 0.44;
  const d = D - 0.66;
  k.push(0, 0, -0.12);
  const y = footing(k, w + 0.08, d + 0.08, 0.18);
  const h = 1.05;
  const top = y + h;
  const timber = TONES.timber[1];
  frame(k, w, d, y, h, timber, { braces: false });
  infill(k, w, d, y, h, "#c7bba7", MAT.stone);
  gables(k, w, d, top, 0.88, "#ecd9b6", MAT.plaster, timber);
  rafters(k, w, d, top, 0.88, 0.2, timber);
  tiles(k, w, d, top, 0.88, { tones: ["#c96a3a", "#bd5d33", "#d37a45"], timber });
  chimney(k, w * 0.27, -d * 0.18, 0, top + 1.28, 0.46, "#b3a797");
  door(k, -w * 0.22, y, d / 2 + 0.02, 0, { color: TONES.door[2], timber });
  window(k, w * 0.2, y + 0.4, d / 2 + 0.02, 0, { w: 0.46, h: 0.36, shutter: "#4f6a3b", timber });
  window(k, -w / 2 - 0.02, y + 0.42, 0, -HALF, { shutter: "#4f6a3b", timber });
  k.phase(PHASE.trim);
  k.tube(w / 2 + 0.02, 0, d / 2 + 0.24, 0.28, 0.26, 0.24, 10, TONES.stone[1], MAT.stone);
  k.blob(w / 2 + 0.02, 0.24, d / 2 + 0.24, 0.25, 0.24, 0.25, "#d49b6a", MAT.plaster, { detail: 2 });
  k.tube(w / 2 - 0.1, 0.25, d / 2 + 0.42, 0.1, 0.1, 0.07, 10, "#ff8a30", MAT.ember, { rx: HALF });
  k.anchor("fires", [w / 2 - 0.1, 0.32, d / 2 + 0.52, 0.45]);
  k.box(-w * 0.02, 0.36, d / 2 + 0.34, 0.6, 0.05, 0.28, TONES.plank[1]);
  for (const s of [-1, 1]) k.box(-w * 0.02 + s * 0.25, 0, d / 2 + 0.34, 0.05, 0.36, 0.22, timber);
  for (let i = 0; i < 4; i++) k.blob(-0.2 + i * 0.12, 0.45, d / 2 + 0.34, 0.05, 0.045, 0.06, ["#e0a04a", "#c98436", "#d94b35", "#7aa043"][i], MAT.plain, { detail: 1 });
  for (let i = 0; i < 3; i++) {
    k.box(w * 0.05 + i * 0.16, y + 0.86, d / 2 + 0.1, 0.012, 0.09, 0.012, TONES.iron, MAT.metal);
    k.tube(w * 0.05 + i * 0.16, y + 0.77, d / 2 + 0.1, 0.045, 0.055, 0.08, 8, i === 1 ? "#b8733a" : TONES.iron, MAT.metal);
  }
  lantern(k, -w * 0.22 + 0.36, y + 0.94, d / 2 + 0.13);
  k.pop();
  return top + 1.3;
}

function tavern(k, W, D) {
  const w = W - 0.5;
  const d = D - 0.56;
  const timber = TONES.timber[2];
  const y = footing(k, w + 0.06, d + 0.06, 0.2);
  const low = 1.0;
  frame(k, w - 0.06, d - 0.06, y, low, timber, { braces: false });
  infill(k, w - 0.06, d - 0.06, y, low, "#b0a493", MAT.stone);
  const second = y + low;
  k.phase(PHASE.frame + 0.06);
  k.box(0, second - 0.03, 0, w + 0.18, 0.1, d + 0.18, timber);
  for (let i = 0; i < 9; i++) k.box(-w / 2 + (i / 8) * w, second - 0.12, 0, 0.07, 0.1, d + 0.24, timber);
  const h = 0.86;
  frame(k, w + 0.12, d + 0.12, second + 0.05, h, timber);
  infill(k, w + 0.12, d + 0.12, second + 0.05, h, "#f1dcae");
  const top = second + 0.05 + h;
  gables(k, w + 0.12, d + 0.12, top, 0.94, "#f1dcae", MAT.plaster, timber);
  rafters(k, w + 0.12, d + 0.12, top, 0.94, 0.22, timber);
  tiles(k, w + 0.12, d + 0.12, top, 0.94, { timber });
  chimney(k, -w * 0.32, -0.16, top, top + 1.24, 0.32);
  chimney(k, w * 0.35, 0.12, top + 0.2, top + 1.12, 0.26);
  const slot = Math.round(k.doorX);
  door(k, slot * w * 0.31, y, d / 2, 0, { w: 0.56, h: 0.84, color: TONES.door[1], timber });
  for (const s of [-1, 0, 1]) if (s !== slot) window(k, s * w * 0.31, y + 0.34, d / 2, 0, { w: 0.52, h: 0.42, timber, flowers: true });
  for (const x of [-0.34, 0, 0.34]) window(k, x * w, second + 0.33, d / 2 + 0.08, 0, { w: 0.32, h: 0.38, shutter: "#7a3b32", timber });
  for (const s of [-1, 1]) window(k, s * (w / 2 + 0.08), second + 0.33, 0, s * HALF, { shutter: "#7a3b32", timber });
  k.phase(PHASE.trim + 0.03);
  k.beam([0.52, second - 0.02, d / 2 + 0.08], [0.52, second + 0.02, d / 2 + 0.62], 0.05, timber);
  k.box(0.52, second - 0.42, d / 2 + 0.4, 0.04, 0.34, 0.36, "#d9b06a", MAT.wood);
  k.tube(0.55, second - 0.35, d / 2 + 0.38, 0.075, 0.075, 0.18, 9, "#8a4b24", MAT.wood);
  k.blob(0.55, second - 0.16, d / 2 + 0.38, 0.085, 0.045, 0.085, "#fff4d8", MAT.plain, { detail: 1 });
  lantern(k, -0.42, y + 0.92, d / 2 + 0.16);
  lantern(k, 0.38, y + 0.92, d / 2 + 0.16);
  for (const s of [-1, 1]) lantern(k, s * w * 0.48, y + 0.92, d / 2 + 0.16);
  barrel(k, -w * 0.5, d / 2 + 0.22);
  barrel(k, -w * 0.4, d / 2 + 0.2, 0, 0.92);
  barrel(k, -w * 0.45, d / 2 + 0.2, 0.33, 0.85);
  bench(k, w * 0.3, d / 2 + 0.26, 0, 0.7);
  return top + 1.2;
}

function townhall(k, W, D) {
  const w = W - 0.62;
  const d = D - 0.86;
  const timber = TONES.timber[0];
  k.push(0, 0, -0.16);
  const y = footing(k, w + 0.12, d + 0.12, 0.3);
  const low = 1.06;
  frame(k, w, d, y, low, timber, { braces: false });
  infill(k, w, d, y, low, "#d6c8ae", MAT.stone);
  const second = y + low;
  k.phase(PHASE.frame + 0.06);
  k.box(0, second - 0.02, 0, w + 0.16, 0.1, d + 0.16, timber);
  const h = 0.92;
  frame(k, w + 0.08, d + 0.08, second + 0.06, h, timber);
  infill(k, w + 0.08, d + 0.08, second + 0.06, h, "#f5e6c4");
  const top = second + 0.06 + h;
  gables(k, w + 0.08, d + 0.08, top, 1.18, "#f5e6c4", MAT.plaster, timber);
  rafters(k, w + 0.08, d + 0.08, top, 1.18, 0.24, timber);
  tiles(k, w + 0.08, d + 0.08, top, 1.18, { over: 0.24, tones: ["#3f6b72", "#4a7a80", "#376068", "#528489"], timber });
  const towerBase = top + 0.62;
  k.phase(PHASE.frame + 0.1);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(sx * 0.32, top + 0.4, sz * 0.32, 0.1, 1.5, 0.1, timber);
  k.phase(PHASE.walls + 0.1);
  k.box(0, top + 0.4, 0, 0.64, 0.96, 0.64, "#f5e6c4", MAT.plaster);
  k.box(0, towerBase + 0.72, 0, 0.82, 0.07, 0.82, timber);
  k.box(0, top + 1.86, 0, 0.82, 0.07, 0.82, timber);
  pyramid(k, 0, 0, 0.72, top + 1.93, 0.86, ["#3f6b72", "#4a7a80", "#376068"], 0.14);
  k.phase(PHASE.trim);
  k.blob(0, top + 2.84, 0, 0.055, 0.055, 0.055, TONES.brass, MAT.metal, { detail: 1 });
  k.tube(0, top + 1.5, 0, 0.15, 0.06, 0.2, 10, TONES.brass, MAT.metal);
  for (const a of [0, HALF, Math.PI, -HALF]) {
    k.push(0, 0, 0, a);
    k.tube(0, towerBase + 0.4, 0.33, 0.21, 0.21, 0.03, 18, "#fdf3da", MAT.plain, { rx: HALF });
    k.box(0, towerBase + 0.4, 0.37, 0.025, 0.15, 0.015, "#352a22", MAT.plain);
    k.box(0.05, towerBase + 0.39, 0.37, 0.11, 0.025, 0.015, "#352a22", MAT.plain);
    k.pop();
  }
  door(k, 0, y, d / 2 + 0.02, 0, { w: 0.76, h: 0.92, double: true, color: TONES.door[4], timber, step: false });
  k.phase(PHASE.base + 0.1);
  for (let i = 0; i < 4; i++) k.box(0, -0.1, d / 2 + 0.14 + i * 0.15, 1.5 - i * 0.02 + i * 0.12, 0.1 + y * (1 - i / 4), 0.17, TONES.stone[2], MAT.stone, { wonky: 0.012 });
  k.phase(PHASE.trim);
  for (const s of [-1, 1]) {
    k.tube(s * 0.62, y * 0.7, d / 2 + 0.36, 0.075, 0.065, low - 0.02, 9, "#ddd0b6", MAT.stone);
    window(k, s * w * 0.35, y + 0.34, d / 2 + 0.02, 0, { w: 0.36, h: 0.46, timber, shutter: "#39557c" });
    banner(k, s * w * 0.42, second + 0.84, d / 2 + 0.1, 0, 0.26, 0.62, "#a8323a", "#e8c25a");
    window(k, s * (w / 2 + 0.03), y + 0.34, 0.3, s * HALF, { w: 0.34, h: 0.46, timber });
    window(k, s * (w / 2 + 0.03), y + 0.34, -0.4, s * HALF, { w: 0.34, h: 0.46, timber });
    window(k, s * (w / 2 + 0.06), second + 0.36, 0, s * HALF, { w: 0.4, h: 0.4, timber });
    lantern(k, s * 0.62, y + 0.86, d / 2 + 0.46);
    planter(k, s * 1.0, d / 2 + 0.36, 1);
  }
  k.box(0, second - 0.06, d / 2 + 0.3, 1.5, 0.08, 0.5, timber);
  for (let i = 0; i < 7; i++) k.box(-0.68 + i * 0.227, second + 0.02, d / 2 + 0.52, 0.04, 0.26, 0.04, timber);
  k.box(0, second + 0.26, d / 2 + 0.52, 1.5, 0.05, 0.06, timber);
  window(k, 0, second + 0.22, d / 2 + 0.07, 0, { w: 0.5, h: 0.52, timber });
  k.pop();
  return top + 2.9;
}

function market(k, W, D) {
  k.phase(PHASE.base);
  const along = W >= D;
  if (!along) k.push(0, 0, 0, HALF);
  const [w, d] = along ? [W, D] : [D, W];
  k.box(0, -0.4, 0, w - 0.2, 0.44, d - 0.2, "#b9a98c", MAT.stone);
  const colors = [["#c8413a", "#f4e8d0"], ["#2f7f86", "#f4e8d0"], ["#d99a2b", "#f4e8d0"]];
  const goods = [["#d8412f", "#e2662f", "#c9342b"], ["#7fae3a", "#e6c33a", "#5e8d2f"], ["#e7a13d", "#c97b2d", "#8a5bb0"]];
  const stalls = 3;
  const pitch = (w - 0.3) / stalls;
  for (let i = 0; i < stalls; i++) {
    const x = -w / 2 + 0.15 + pitch * (i + 0.5);
    const back = i % 2 ? 0.12 : -0.08;
    k.push(x, 0.04, back - 0.12);
    const half = pitch / 2 - 0.09;
    k.phase(PHASE.frame);
    for (const sx of [-1, 1]) {
      k.box(sx * half, 0, -0.42, 0.06, 1.45, 0.06, TONES.timber[1]);
      k.box(sx * half, 0, 0.42, 0.06, 1.12, 0.06, TONES.timber[1]);
      k.beam([sx * half, 1.43, -0.48], [sx * half, 1.07, 0.55], 0.05, TONES.timber[1]);
    }
    k.phase(PHASE.walls);
    k.box(0, 0.42, 0.24, half * 2, 0.05, 0.42, TONES.plank[1]);
    k.box(0, 0, 0.42, half * 2 - 0.06, 0.42, 0.03, TONES.plank[2]);
    k.box(0, 0.32, -0.38, half * 2, 0.04, 0.24, TONES.plank[0]);
    k.box(0, 0.68, -0.38, half * 2, 0.04, 0.2, TONES.plank[0]);
    k.phase(PHASE.roof);
    const stripes = 6;
    for (let s = 0; s < stripes; s++) {
      const x0 = -half - 0.06 + (s / stripes) * (half * 2 + 0.12);
      const x1 = -half - 0.06 + ((s + 1) / stripes) * (half * 2 + 0.12);
      const color = colors[i][s % 2];
      const a = [x0, 1.49, -0.52];
      const b = [x1, 1.49, -0.52];
      const c = [x1, 1.12, 0.6];
      const e = [x0, 1.12, 0.6];
      k.quad(e, c, b, a, color, MAT.cloth);
      k.quad(a, b, c, e, color, MAT.cloth);
      k.sway = 0.03;
      k.tri([x0, 1.12, 0.605], [(x0 + x1) / 2, 0.98, 0.61], [x1, 1.12, 0.605], color, MAT.cloth);
      k.tri([x1, 1.12, 0.605], [(x0 + x1) / 2, 0.98, 0.61], [x0, 1.12, 0.605], color, MAT.cloth);
      k.sway = 0;
    }
    k.phase(PHASE.trim);
    for (const sx of [-0.5, 0.5]) crate(k, sx * half, 0.25, 0.46, 0.24, goods[(i + (sx > 0 ? 1 : 0)) % 3]);
    if (i === 1) for (let n = 0; n < 4; n++) k.tube(-half + 0.12 + n * 0.14, 0.72, -0.38, 0.05, 0.04, 0.13, 8, ["#b8653f", "#3d6f86", "#d8c49a", "#7b4b6b"][n], MAT.tile);
    else for (let n = 0; n < 4; n++) k.box(-half + 0.13 + n * 0.14, 0.72, -0.38, 0.11, 0.08, 0.16, FLOWERS[n], MAT.cloth);
    lantern(k, half - 0.04, 1.02, 0.44);
    k.pop();
  }
  k.phase(PHASE.trim + 0.04);
  barrel(k, -w / 2 + 0.16, d / 2 - 0.2);
  sack(k, w / 2 - 0.2, d / 2 - 0.18, 0.02);
  sack(k, w / 2 - 0.36, d / 2 - 0.14, 0.02);
  for (let i = 0; i < 13; i++) {
    const t = i / 12;
    const x = -w / 2 + 0.2 + t * (w - 0.4);
    const y = 1.62 - Math.sin(t * Math.PI) * 0.2;
    k.tri([x - 0.07, y, -0.55], [x, y - 0.15, -0.55], [x + 0.07, y, -0.55], FLOWERS[i % 6], MAT.cloth);
    k.tri([x + 0.07, y, -0.55], [x, y - 0.15, -0.55], [x - 0.07, y, -0.55], FLOWERS[i % 6], MAT.cloth);
  }
  if (!along) k.pop();
  return 1.7;
}

function workshop(k, W, D) {
  const w = W - 0.36;
  const d = D - 0.4;
  const timber = TONES.timber[2];
  const y = footing(k, w, d, 0.1);
  const h = 1.12;
  const back = -d * 0.18;
  k.phase(PHASE.base + 0.1);
  k.box(0, 0, 0, w, y + 0.01, d, "#8d8272", MAT.stone);
  k.push(0, 0, 0);
  frame(k, w, d, y, h, timber, { braces: true, mid: false });
  k.phase(PHASE.walls);
  const plank = (x, z, len, ry) => {
    const n = Math.round(len / 0.17);
    for (let i = 0; i < n; i++) k.box(x + Math.cos(ry) * (-len / 2 + ((i + 0.5) / n) * len), y, z - Math.sin(ry) * (-len / 2 + ((i + 0.5) / n) * len), (len / n) * 0.94, h, 0.05, k.rng.pick(TONES.plank), MAT.wood, { ry });
  };
  plank(0, -d / 2, w, 0);
  plank(-w / 2, back, d * 0.62, HALF);
  plank(w / 2, back, d * 0.62, HALF);
  k.pop();
  const top = y + h;
  gables(k, w, d, top, 0.8, TONES.plank[0], MAT.wood, timber);
  rafters(k, w, d, top, 0.8, 0.22, timber);
  tiles(k, w, d, top, 0.8, { tones: ["#8b7a5c", "#7c6b4f", "#98865f", "#6f6048"], timber, size: 0.24 });
  chimney(k, -w * 0.28, -d * 0.24, 0, top + 1.1, 0.42);
  k.phase(PHASE.trim);
  k.tube(-w * 0.28, 0.32, -d * 0.24 + 0.2, 0.14, 0.14, 0.06, 10, "#ff7a22", MAT.ember, { rx: HALF });
  k.anchor("fires", [-w * 0.28, 0.42, -d * 0.24 + 0.36, 0.55]);
  k.tube(0.1, y, 0.24, 0.13, 0.11, 0.28, 8, "#6b4c34", MAT.bark);
  k.box(0.1, y + 0.28, 0.24, 0.12, 0.08, 0.1, TONES.iron, MAT.metal);
  k.box(0.1, y + 0.35, 0.24, 0.34, 0.07, 0.13, "#4a4a52", MAT.metal, { taper: 0.08 });
  k.box(w * 0.3, y + 0.4, -d * 0.22, 0.42, 0.05, 0.8, TONES.plank[1]);
  for (const z of [-1, 1]) k.box(w * 0.3, y, -d * 0.22 + z * 0.32, 0.36, 0.4, 0.06, timber);
  for (let i = 0; i < 4; i++) k.box(-0.18 + i * 0.16, y + 0.62, -d / 2 + 0.05, 0.03, 0.26, 0.02, i % 2 ? TONES.iron : "#9b6f42", i % 2 ? MAT.metal : MAT.wood);
  k.push(w / 2 + 0.06, 0.34, d / 2 - 0.08, HALF);
  k.tube(0, 0, 0, 0.3, 0.3, 0.05, 14, TONES.plank[2], MAT.wood, { rx: HALF });
  k.tube(0, 0, 0.03, 0.07, 0.07, 0.05, 8, timber, MAT.wood, { rx: HALF });
  k.pop();
  logPile(k, -w * 0.24, d / 2 + 0.04, 0, 3, 0.4);
  for (let i = 0; i < 4; i++) k.box(w * 0.12, 0.04 + i * 0.05, d / 2 + 0.02, 0.6, 0.04, 0.16, TONES.plank[i % 4], MAT.wood, { ry: k.rng.range(-0.06, 0.06) });
  lantern(k, w * 0.42, y + 1.0, d / 2 + 0.06);
  return top + 1.2;
}

function school(k, W, D) {
  const w = W - 0.5;
  const d = D - 0.56;
  const timber = "#eee3cd";
  const trim = "#2f5f7d";
  const y = footing(k, w + 0.08, d + 0.08, 0.22);
  const h = 1.12;
  const top = y + h;
  frame(k, w, d, y, h, timber, { braces: false });
  infill(k, w, d, y, h, "#f7efdc");
  gables(k, w, d, top, 0.92, "#f7efdc", MAT.plaster, trim);
  rafters(k, w, d, top, 0.92, 0.22, TONES.timber[1]);
  tiles(k, w, d, top, 0.92, { tones: TONES.slate, timber: trim });
  const slot = Math.round(k.doorX);
  door(k, slot * w * 0.31, y, d / 2 + 0.02, 0, { w: 0.5, color: trim, timber });
  for (const x of [-0.39, -0.23, -0.08, 0.08, 0.23, 0.39].filter((v) => Math.abs(v - slot * 0.31) > 0.12)) window(k, x * w, y + 0.34, d / 2 + 0.02, 0, { w: 0.27, h: 0.5, timber: trim });
  for (const s of [-1, 1]) window(k, s * (w / 2 + 0.02), y + 0.34, 0, s * HALF, { w: 0.46, h: 0.5, timber: trim });
  k.phase(PHASE.walls + 0.12);
  k.box(0, top + 0.6, 0, 0.44, 0.38, 0.44, "#f7efdc", MAT.plaster);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(sx * 0.18, top + 0.98, sz * 0.18, 0.055, 0.34, 0.055, trim);
  pyramid(k, 0, 0, 0.44, top + 1.32, 0.5, TONES.slate, 0.1);
  k.phase(PHASE.trim);
  k.tube(0, top + 1.05, 0, 0.12, 0.05, 0.17, 10, TONES.brass, MAT.metal);
  k.blob(0, top + 1.86, 0, 0.04, 0.04, 0.04, TONES.brass, MAT.metal, { detail: 1 });
  k.push(-w * 0.36, 0, d / 2 + 0.26, 0.25);
  for (const s of [-1, 1]) k.beam([s * 0.24, 0, 0.05], [s * 0.18, 0.62, -0.04], 0.04, TONES.timber[1]);
  k.box(0, 0.26, 0.02, 0.54, 0.34, 0.03, "#2f4a40", MAT.plain, { rx: -0.12 });
  for (let i = 0; i < 3; i++) k.box(-0.05 + i * 0.03, 0.34 + i * 0.07, 0.035 - i * 0.008, 0.3 - i * 0.05, 0.015, 0.008, "#e9efe6", MAT.plain, { rx: -0.12 });
  k.pop();
  bench(k, w * 0.34, d / 2 + 0.28, 0, 0.6);
  lantern(k, 0.38, y + 0.98, d / 2 + 0.12);
  return top + 1.9;
}

function church(k, W, D) {
  const w = W - 1.05;
  const d = D - 0.62;
  const stone = "#c3b8a4";
  const tower = 0.86;
  k.push(0, 0, 0);
  const y = footing(k, w + 0.1, d + 0.08, 0.26, "#a89d8b");
  const h = 1.42;
  const top = y + h;
  frame(k, w - 0.1, d - 0.1, y, h, TONES.timber[1], { braces: false, mid: false });
  infill(k, w, d, y, h, stone, MAT.stone);
  k.push(0, 0, 0, HALF);
  gables(k, d, w, top, 1.36, stone, MAT.stone, null);
  rafters(k, d, w, top, 1.36, 0.16, TONES.timber[1]);
  tiles(k, d, w, top, 1.36, { over: 0.14, tones: TONES.slate, timber: TONES.timber[2] });
  k.pop();
  k.phase(PHASE.walls);
  for (const s of [-1, 1]) {
    for (const z of [-0.42, 0, 0.42]) {
      k.box(s * (w / 2 + 0.09), -0.1, z * d, 0.2, h * 0.78 + y, 0.2, "#b0a591", MAT.stone, { taper: 0.12 });
      k.box(s * (w / 2 + 0.05), h * 0.68 + y, z * d, 0.14, 0.24, 0.17, "#b0a591", MAT.stone, { taper: 0.45 });
    }
    for (const z of [-0.21, 0.21]) window(k, s * (w / 2 + 0.01), y + 0.42, z * d, s * HALF, { w: 0.26, h: 0.52, arch: true, mat: MAT.stained, timber: "#8d8372" });
  }
  k.phase(PHASE.walls + 0.06);
  const tz = d / 2 - tower / 2 + 0.12;
  const th = 2.9;
  const courses = 15;
  for (let i = 0; i < courses; i++) k.box(0, y + (th * i) / courses, tz, tower * (1 - i * 0.004), th / courses - 0.004, tower * (1 - i * 0.004), stone, MAT.stone);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box((sx * tower) / 2, -0.1, tz + (sz * tower) / 2, 0.16, th * 0.86 + y, 0.16, "#b0a591", MAT.stone, { taper: 0.1 });
  k.box(0, y + th, tz, tower + 0.16, 0.1, tower + 0.16, "#b0a591", MAT.stone);
  k.phase(PHASE.frame + 0.12);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(sx * 0.34, y + th + 0.1, tz + sz * 0.34, 0.13, 0.56, 0.13, stone, MAT.stone);
  k.phase(PHASE.trim);
  k.tube(0, y + th + 0.2, tz, 0.19, 0.08, 0.3, 12, TONES.brass, MAT.metal);
  k.box(0, y + th + 0.52, tz, 0.72, 0.06, 0.08, TONES.timber[0]);
  k.box(0, y + th + 0.64, tz, 0.92, 0.09, 0.92, "#b0a591", MAT.stone);
  pyramid(k, 0, tz, 0.78, y + th + 0.73, 1.55, TONES.slate, 0.1);
  k.phase(PHASE.trim + 0.04);
  const peak = y + th + 2.24;
  k.box(0, peak, tz, 0.045, 0.42, 0.045, TONES.brass, MAT.metal);
  k.box(0, peak + 0.24, tz, 0.24, 0.045, 0.045, TONES.brass, MAT.metal);
  door(k, 0, y, tz + tower / 2, 0, { w: 0.5, h: 0.9, double: true, color: TONES.door[0], timber: "#8d8372" });
  k.tube(0, y + 1.5, tz + tower / 2 - 0.01, 0.23, 0.23, 0.04, 20, "#c77fb0", MAT.stained, { rx: HALF });
  for (let i = 0; i < 8; i++) k.box(Math.sin((i / 8) * 6.283) * 0.12, y + 1.49 + Math.cos((i / 8) * 6.283) * 0.12, tz + tower / 2 + 0.035, 0.018, 0.02, 0.02, "#8d8372", MAT.stone, { rz: -(i / 8) * 6.283 });
  for (const s of [-1, 1]) lantern(k, s * 0.42, y + 0.98, tz + tower / 2 + 0.1);
  k.pop();
  return peak + 0.5;
}

function well(k) {
  k.phase(PHASE.base);
  k.tube(0, -0.3, 0, 0.42, 0.42, 0.32, 14, "#a89c8a", MAT.stone);
  k.phase(PHASE.walls);
  for (let r = 0; r < 3; r++) {
    for (let i = 0; i < 11; i++) {
      const a = ((i + r * 0.5) / 11) * Math.PI * 2;
      k.box(Math.cos(a) * 0.31, 0.02 + r * 0.14, Math.sin(a) * 0.31, 0.19, 0.135, 0.13, k.rng.pick(TONES.stone), MAT.stone, { ry: -a + HALF, wonky: 0.025 });
    }
  }
  k.tube(0, 0.3, 0, 0.25, 0.25, 0.01, 12, "#1f4a5c", MAT.metal);
  k.phase(PHASE.frame);
  for (const s of [-1, 1]) {
    k.box(s * 0.36, 0.1, 0, 0.075, 1.12, 0.075, TONES.timber[1]);
    k.beam([s * 0.36, 0.86, 0], [s * 0.12, 1.2, 0], 0.05, TONES.timber[1]);
  }
  tiles(k, 0.78, 0.6, 1.16, 0.34, { over: 0.1, tones: TONES.tile, size: 0.15 });
  k.phase(PHASE.trim);
  k.tube(-0.4, 0.88, 0, 0.055, 0.055, 0.8, 9, TONES.plank[2], MAT.wood, { rz: -HALF });
  k.box(0.05, 0.62, 0, 0.018, 0.3, 0.018, "#c7b48a");
  k.tube(0.05, 0.48, 0, 0.065, 0.085, 0.15, 9, TONES.plank[0], MAT.wood);
  k.beam([0.42, 0.89, 0], [0.42, 0.72, 0.13], 0.03, TONES.iron, MAT.metal);
  planter(k, -0.36, 0.34, 0.65);
  return 1.55;
}

function campfire(k) {
  k.phase(PHASE.base);
  k.tube(0, -0.12, 0, 0.36, 0.34, 0.15, 14, "#4b4038", MAT.soil);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2;
    k.blob(Math.cos(a) * 0.34, 0.05, Math.sin(a) * 0.34, 0.1, 0.09, 0.085, k.rng.pick(TONES.stone), MAT.stone, { detail: 1, rough: 0.14, flat: true, seed: i });
  }
  k.phase(PHASE.frame);
  k.tube(0, 0.03, 0, 0.23, 0.2, 0.03, 12, "#ff7a1c", MAT.ember);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    k.tubeBetween([Math.cos(a) * 0.27, 0.03, Math.sin(a) * 0.27], [Math.cos(a) * 0.03, 0.42, Math.sin(a) * 0.03], 0.045, 0.035, 6, "#4a3426");
  }
  k.phase(PHASE.trim);
  for (const a of [0.7, 2.3, 4.1, 5.5]) {
    k.push(Math.cos(a) * 0.78, 0, Math.sin(a) * 0.78, -a + HALF);
    k.tube(-0.3, 0.1, 0, 0.1, 0.095, 0.6, 8, "#76563a", MAT.bark, { rz: -HALF });
    k.tube(0.3, 0.1, 0, 0.092, 0.092, 0.01, 8, "#dcb780", MAT.wood, { rz: -HALF });
    k.pop();
  }
  k.anchor("fires", [0, 0.08, 0, 1]);
  k.anchor("smoke", [0, 0.8, 0]);
  return 0.8;
}

function farm(k, W, D) {
  k.phase(PHASE.base);
  k.box(0, -0.42, 0, W - 0.16, 0.45, D - 0.16, "#6b472e", MAT.soil);
  const rows = Math.round((W - 0.5) / 0.3);
  for (let i = 0; i < rows; i++) {
    const x = -W / 2 + 0.32 + (i / (rows - 1)) * (W - 0.64);
    const bits = 7;
    for (let s = 0; s < bits; s++) {
      const z = -D / 2 + 0.24 + ((s + 0.5) / bits) * (D - 0.48);
      k.box(x, -0.02, z, 0.2, 0.11, ((D - 0.48) / bits) * 1.02, "#7a5234", MAT.soil, { taper: 0.4, wonky: 0.025 });
    }
  }
  k.phase(PHASE.frame);
  const post = (x, z) => k.box(x, -0.1, z, 0.06, 0.48 + k.rng.range(-0.04, 0.05), 0.06, TONES.timber[1], MAT.wood, { rz: k.rng.range(-0.06, 0.06) });
  const rail = (a, b) => {
    for (const y of [0.16, 0.31]) k.beam([a[0], y + k.rng.range(-0.02, 0.02), a[1]], [b[0], y + k.rng.range(-0.02, 0.02), b[1]], 0.035, TONES.plank[0]);
  };
  const ex = W / 2 - 0.06;
  const ez = D / 2 - 0.06;
  const corners = [[-ex, ez], [-ex, -ez], [ex, -ez], [ex, ez]];
  for (let side = 0; side < 4; side++) {
    const a = corners[side];
    const b = corners[(side + 1) % 4];
    const n = 4;
    for (let i = 0; i < n; i++) {
      const p = [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n];
      const q = [a[0] + ((b[0] - a[0]) * (i + 1)) / n, a[1] + ((b[1] - a[1]) * (i + 1)) / n];
      post(...p);
      if (side !== 3 || i === 0 || i === 3) rail(p, q);
    }
  }
  k.phase(PHASE.walls);
  k.varied = 0.12;
  const stalks = 13;
  for (let i = 0; i < rows; i++) {
    const x = -W / 2 + 0.32 + (i / (rows - 1)) * (W - 0.64);
    for (let s = 0; s < stalks; s++) {
      const z = -D / 2 + 0.3 + (s / (stalks - 1)) * (D - 0.6);
      for (let b = 0; b < 5; b++) {
        const a = b * 1.256 + k.rng.next() * 0.6;
        const rootX = x + Math.cos(a) * 0.045;
        const rootZ = z + Math.sin(a) * 0.045;
        const tall = k.rng.range(0.42, 0.58);
        const lx = Math.cos(a) * 0.1;
        const lz = Math.sin(a) * 0.1;
        k.extra = k.rng.next();
        k.sway = 0.0;
        const nx = -Math.sin(a) * 0.014;
        const nz = Math.cos(a) * 0.014;
        const root = [rootX, rootZ];
        const blade = (points) => {
          k.begin("#ffffff", MAT.leaf);
          k.seed = 0;
          k.leafRoot = root;
          k.strand(points);
        };
        blade([[rootX - nx, 0.05, rootZ - nz, 0], [rootX + nx, 0.05, rootZ + nz, 0], [rootX + lx * 0.6, tall * 0.8, rootZ + lz * 0.6, 0.06]]);
        const ex2 = rootX + lx * 0.62;
        const ez2 = rootZ + lz * 0.62;
        blade([[ex2 - nx * 2.2, tall * 0.74, ez2 - nz * 2.2, 0.07], [ex2 + nx * 2.2, tall * 0.74, ez2 + nz * 2.2, 0.07], [ex2 + lx * 0.45, tall * 1.14, ez2 + lz * 0.45, 0.12]]);
        blade([[ex2 - nz * 2.2, tall * 0.74, ez2 + nx * 2.2, 0.07], [ex2 + nz * 2.2, tall * 0.74, ez2 - nx * 2.2, 0.07], [ex2 + lx * 0.45, tall * 1.14, ez2 + lz * 0.45, 0.12]]);
      }
    }
  }
  k.extra = 0;
  k.sway = 0;
  k.varied = 0.07;
  k.phase(PHASE.trim);
  k.push(k.rng.range(-0.4, 0.4), 0, k.rng.range(-0.4, 0.4), k.rng.range(-0.5, 0.5));
  k.box(0, 0, 0, 0.05, 1.05, 0.05, TONES.timber[1]);
  k.box(0, 0.72, 0, 0.7, 0.045, 0.045, TONES.timber[1]);
  k.box(0, 0.42, 0, 0.26, 0.38, 0.14, "#a8493a", MAT.cloth, { taper: -0.15 });
  for (const s of [-1, 1]) k.box(s * 0.24, 0.66, 0, 0.24, 0.13, 0.12, "#a8493a", MAT.cloth);
  k.blob(0, 0.95, 0, 0.115, 0.12, 0.11, "#e2c88f", MAT.cloth, { detail: 1 });
  k.tube(0, 1.02, 0, 0.22, 0.2, 0.025, 12, "#c9a050", MAT.thatch);
  k.tube(0, 1.04, 0, 0.12, 0.05, 0.16, 10, "#c9a050", MAT.thatch);
  k.pop();
  return 1.1;
}

function garden(k, W, D) {
  k.phase(PHASE.base);
  k.box(0, -0.4, 0, W - 0.12, 0.42, D - 0.12, "#c4b391", MAT.stone);
  const bed = (x, z, w, d, seed) => {
    k.phase(PHASE.base + 0.08);
    k.box(x, 0, z, w, 0.09, d, "#5f412b", MAT.soil);
    k.phase(PHASE.walls);
    const n = Math.round(w * d * 95);
    for (let i = 0; i < n; i++) {
      const px = x + (k.rng.next() - 0.5) * (w - 0.08);
      const pz = z + (k.rng.next() - 0.5) * (d - 0.08);
      const tall = k.rng.range(0.13, 0.26);
      k.blob(px, 0.1, pz, 0.055, 0.07, 0.055, "#588a37", MAT.leaf, { detail: 0 });
      k.box(px, 0.09, pz, 0.012, tall, 0.012, "#5f8f3a", MAT.plain);
      k.blob(px, 0.1 + tall, pz, 0.042, 0.034, 0.042, FLOWERS[(i + seed) % 3 === 0 ? (seed + 1) % 6 : seed % 6], MAT.plain, { detail: 0 });
    }
  };
  const q = W / 4;
  const r = D / 4;
  bed(-q - 0.05, -r - 0.05, W / 2 - 0.42, D / 2 - 0.42, 0);
  bed(q + 0.05, -r - 0.05, W / 2 - 0.42, D / 2 - 0.42, 2);
  bed(-q - 0.05, r + 0.05, W / 2 - 0.42, D / 2 - 0.42, 4);
  bed(q + 0.05, r + 0.05, W / 2 - 0.42, D / 2 - 0.42, 1);
  k.phase(PHASE.walls);
  const hedge = (x, z, w, d) => {
    const n = Math.max(2, Math.round(Math.max(w, d) / 0.17));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n - 0.5;
      k.blob(x + (w > d ? t * w : 0), 0.15, z + (d > w ? t * d : 0), 0.14, 0.19, 0.14, "#46752c", MAT.leaf, { detail: 1, rough: 0.12, seed: i });
    }
  };
  const ex = W / 2 - 0.14;
  const ez = D / 2 - 0.14;
  hedge(0, -ez, W - 0.2, 0.1);
  hedge(-ex, 0, 0.1, D - 0.2);
  hedge(ex, 0, 0.1, D - 0.2);
  hedge(-W * 0.31, ez, W * 0.34, 0.1);
  hedge(W * 0.31, ez, W * 0.34, 0.1);
  k.phase(PHASE.frame);
  for (const s of [-1, 1]) {
    k.box(s * 0.27, 0, ez, 0.055, 0.98, 0.055, "#efe5d0");
    k.box(s * 0.27, 0, ez - 0.2, 0.055, 0.98, 0.055, "#efe5d0");
  }
  k.phase(PHASE.trim);
  for (let i = 0; i <= 10; i++) {
    const a = (i / 10) * Math.PI;
    const x = Math.cos(a) * 0.28;
    const y = 0.96 + Math.sin(a) * 0.24;
    k.box(x, y, ez - 0.1, 0.05, 0.04, 0.3, "#efe5d0", MAT.wood, { rz: a });
    k.blob(x, y + 0.04, ez - 0.1 + k.rng.range(-0.1, 0.1), 0.09, 0.075, 0.1, "#4f8233", MAT.leaf, { detail: 1, rough: 0.14, seed: i });
    k.blob(x + 0.03, y + 0.09, ez + k.rng.range(-0.1, 0.06), 0.038, 0.038, 0.038, i % 2 ? "#e88ab5" : "#f6efe2", MAT.plain, { detail: 0 });
  }
  k.tube(0, 0, 0, 0.2, 0.17, 0.1, 12, TONES.stone[2], MAT.stone);
  k.tube(0, 0.1, 0, 0.055, 0.05, 0.24, 8, TONES.stone[2], MAT.stone);
  k.tube(0, 0.33, 0, 0.09, 0.2, 0.07, 14, TONES.stone[2], MAT.stone, { cap: false });
  k.tube(0, 0.375, 0, 0.18, 0.18, 0.01, 14, "#3f8ea0", MAT.metal);
  return 1.2;
}

function shrine(k) {
  k.phase(PHASE.base);
  k.box(0, -0.3, 0, 0.92, 0.38, 0.92, "#a59b8b", MAT.stone, { wonky: 0.03 });
  k.box(0, 0.06, 0, 0.7, 0.12, 0.7, "#b4aa98", MAT.stone, { wonky: 0.02 });
  k.phase(PHASE.walls);
  k.box(0, 0.18, -0.12, 0.5, 0.78, 0.26, "#bdb3a2", MAT.stone, { taper: 0.12, wonky: 0.02 });
  k.box(0, 0.18, 0.18, 0.4, 0.2, 0.22, "#a99f8f", MAT.stone, { wonky: 0.02 });
  k.phase(PHASE.frame);
  for (const s of [-1, 1]) k.box(s * 0.31, 0.18, 0.02, 0.075, 0.98, 0.075, "#a8382e");
  k.box(0, 1.02, 0.02, 0.98, 0.08, 0.1, "#a8382e");
  tiles(k, 0.8, 0.62, 1.12, 0.32, { over: 0.13, tones: ["#4b6b63", "#567a70", "#42605a"], size: 0.14 });
  k.phase(PHASE.trim);
  k.tube(0, 0.62, 0.02, 0.13, 0.13, 0.02, 16, TONES.brass, MAT.metal, { rx: HALF });
  k.blob(0, 0.62, 0.05, 0.055, 0.055, 0.03, "#ffcf7a", MAT.glass, { detail: 1 });
  for (const [x, h] of [[-0.14, 0.1], [-0.05, 0.14], [0.13, 0.08]]) {
    k.tube(x, 0.38, 0.2, 0.024, 0.022, h, 7, "#f3ead6", MAT.plain);
    k.blob(x, 0.4 + h, 0.2, 0.016, 0.034, 0.016, "#ffb347", MAT.glass, { detail: 0 });
  }
  k.tube(0.04, 0.38, 0.24, 0.035, 0.06, 0.035, 9, "#7b4b34", MAT.tile);
  k.anchor("fires", [0, 0.6, 0.3, 0.28]);
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    k.box(-0.3 + t * 0.6, 0.95 - Math.sin(t * Math.PI) * 0.09, 0.08, 0.035, 0.05, 0.01, i % 2 ? "#f6efe2" : "#d9534a", MAT.cloth);
  }
  planter(k, -0.36, 0.36, 0.6);
  planter(k, 0.36, 0.36, 0.6);
  return 1.6;
}

function watchtower(k) {
  const timber = TONES.timber[1];
  const h = 2.75;
  k.phase(PHASE.base);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(sx * 0.37, -0.3, sz * 0.37, 0.24, 0.44, 0.24, TONES.stone[0], MAT.stone, { wonky: 0.03, taper: 0.15 });
  k.phase(PHASE.frame);
  const at = (t) => 0.38 - t * 0.09;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.beam([sx * at(0), 0.1, sz * at(0)], [sx * at(1), h, sz * at(1)], 0.095, timber);
  for (let level = 0; level < 3; level++) {
    const y0 = 0.25 + level * 0.82;
    const y1 = y0 + 0.78;
    const a = at(y0 / h);
    const b = at(y1 / h);
    for (const r of [0, HALF, Math.PI, -HALF]) {
      k.push(0, 0, 0, r);
      k.beam([-a, y0, a], [b, y1, b], 0.05, TONES.plank[2]);
      k.beam([a, y0, a], [-b, y1, b], 0.05, TONES.plank[2]);
      k.box(0, y1, b, b * 2.1, 0.06, 0.06, timber);
      k.pop();
    }
  }
  k.phase(PHASE.walls);
  for (let i = 0; i < 6; i++) k.box(-0.42 + i * 0.168, h, 0, 0.155, 0.06, 1.0, k.rng.pick(TONES.plank));
  for (const r of [0, HALF, Math.PI, -HALF]) {
    k.push(0, 0, 0, r);
    for (let i = 0; i < 6; i++) k.box(-0.42 + i * 0.168, h + 0.06, 0.47, 0.14, 0.34, 0.035, k.rng.pick(TONES.plank));
    k.box(0, h + 0.4, 0.47, 1.0, 0.05, 0.07, timber);
    k.pop();
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(sx * 0.42, h, sz * 0.42, 0.07, 1.06, 0.07, timber);
  pyramid(k, 0, 0, 0.92, h + 1.04, 0.62, ["#8b5a34", "#7c4f2e", "#9a663c"], 0.16);
  k.phase(PHASE.trim);
  for (const s of [-1, 1]) k.beam([s * 0.12, 0, 0.62], [s * 0.1, h + 0.1, 0.36], 0.035, TONES.plank[0]);
  for (let i = 0; i < 12; i++) k.box(0, 0.16 + i * 0.22, 0.605 - i * 0.0205, 0.26, 0.028, 0.03, TONES.plank[1]);
  pennant(k, 0, h + 1.6, 0, 0.6, "#c8413a");
  lantern(k, 0.3, h + 0.96, 0.3);
  k.tube(-0.2, h + 0.06, -0.2, 0.08, 0.11, 0.16, 8, TONES.iron, MAT.metal);
  k.tube(-0.2, h + 0.2, -0.2, 0.09, 0.09, 0.02, 8, "#ff7a22", MAT.ember);
  k.anchor("fires", [-0.2, h + 0.24, -0.2, 0.5]);
  return h + 2.2;
}

function statue(k) {
  const stone = "#d8d1c2";
  k.phase(PHASE.base);
  k.box(0, -0.3, 0, 0.9, 0.4, 0.9, "#a89e8d", MAT.stone, { wonky: 0.015 });
  k.box(0, 0.1, 0, 0.7, 0.12, 0.7, "#b7ad9b", MAT.stone);
  k.phase(PHASE.frame);
  k.box(0, 0.22, 0, 0.48, 0.52, 0.48, "#c4baa8", MAT.stone, { taper: 0.1 });
  k.box(0, 0.74, 0, 0.56, 0.08, 0.56, "#b7ad9b", MAT.stone);
  k.box(0, 0.36, 0.236, 0.28, 0.16, 0.02, TONES.brass, MAT.metal);
  k.phase(PHASE.walls);
  k.tube(0, 0.82, 0, 0.21, 0.125, 0.56, 12, stone, MAT.plain);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    k.beam([Math.cos(a) * 0.205, 0.82, Math.sin(a) * 0.205], [Math.cos(a) * 0.12, 1.34, Math.sin(a) * 0.12], 0.045, stone, MAT.plain);
  }
  k.blob(0, 1.4, 0, 0.17, 0.13, 0.12, stone, MAT.plain, { detail: 2 });
  k.phase(PHASE.trim);
  k.tubeBetween([0.13, 1.44, 0], [0.27, 1.62, 0.07], 0.05, 0.043, 8, stone, MAT.plain);
  k.tubeBetween([0.27, 1.62, 0.07], [0.25, 1.86, 0.1], 0.043, 0.034, 8, stone, MAT.plain);
  k.blob(0.25, 1.96, 0.1, 0.09, 0.09, 0.09, "#ffd98a", MAT.glass, { detail: 2 });
  k.tubeBetween([-0.14, 1.44, 0.01], [-0.2, 1.22, 0.11], 0.05, 0.042, 8, stone, MAT.plain);
  k.tubeBetween([-0.2, 1.22, 0.11], [-0.05, 1.16, 0.19], 0.042, 0.032, 8, stone, MAT.plain);
  k.blob(0, 1.62, 0.015, 0.085, 0.105, 0.09, stone, MAT.plain, { detail: 2 });
  k.blob(0, 1.64, -0.02, 0.115, 0.125, 0.1, stone, MAT.plain, { detail: 2 });
  for (let i = 0; i < 7; i++) {
    const a = -0.6 + (i / 6) * (Math.PI + 1.2);
    k.box(Math.cos(a) * 0.15, 1.64 + Math.sin(a) * 0.15, -0.05, 0.018, 0.12, 0.018, TONES.brass, MAT.metal, { rz: a - HALF });
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    k.blob(Math.cos(a) * 0.4, 0.13, Math.sin(a) * 0.4, 0.05, 0.05, 0.05, i % 3 ? "#588a37" : FLOWERS[i % 6], MAT.plain, { detail: 0 });
  }
  k.anchor("lamps", [0.25, 1.96, 0.1]);
  return 2.1;
}

export const MODELS = { house, storehouse, kitchen, tavern, townhall, market, workshop, school, church, well, campfire, farm, garden, shrine, watchtower, statue };

const FACING = { south: 0, east: HALF, north: Math.PI, west: -HALF };

export function facingOf(b) {
  const door = b.door;
  if (!door) return "south";
  const x = Math.floor(door.x);
  const y = Math.floor(door.y);
  if (y >= b.y + b.h) return "south";
  if (y < b.y) return "north";
  if (x >= b.x + b.w) return "east";
  if (x < b.x) return "west";
  return "south";
}

function doorOffset(b, facing) {
  if (!b.door) return 0;
  const ox = Math.floor(b.door.x) + 0.5 - (b.x + b.w / 2);
  const oz = Math.floor(b.door.y) + 0.5 - (b.y + b.h / 2);
  return { south: ox, north: -ox, east: -oz, west: oz }[facing];
}

export function buildModel(b) {
  const facing = facingOf(b);
  const sideways = facing === "east" || facing === "west";
  const k = new Kit(hashSeed(`${b.id}:${b.kind}`));
  k.push(0, 0, 0, FACING[facing]);
  k.doorX = doorOffset(b, facing);
  const height = (MODELS[b.kind] ?? house)(k, sideways ? b.h : b.w, sideways ? b.w : b.h);
  k.pop();
  return {
    geometry: k.geometry(),
    height,
    smoke: k.anchors.smoke,
    lamps: k.anchors.lamps,
    fires: k.anchors.fires,
  };
}
