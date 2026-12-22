import { createRng } from "../../shared/rng.js";

export const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export function smoothstep(from, to, v) {
  const t = clamp((v - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
}

export function hash2(seed, x, y) {
  let h = (seed ^ Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

const GRADIENTS = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7071, 0.7071], [-0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, -0.7071]];
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

export function createNoise(seed) {
  const rng = createRng(seed);
  const perm = new Uint8Array(512);
  for (let i = 0; i < 256; i++) perm[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = rng.int(0, i);
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];

  const corner = (ix, iy, dx, dy) => {
    const g = GRADIENTS[perm[perm[ix & 255] + (iy & 255)] & 7];
    return g[0] * dx + g[1] * dy;
  };
  const noise = (x, y) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const u = fade(fx);
    const top = lerp(corner(ix, iy, fx, fy), corner(ix + 1, iy, fx - 1, fy), u);
    const bottom = lerp(corner(ix, iy + 1, fx, fy - 1), corner(ix + 1, iy + 1, fx - 1, fy - 1), u);
    return clamp(lerp(top, bottom, fade(fy)) * 1.5, -1, 1);
  };
  const fbm = (x, y, octaves = 3) => {
    let sum = 0;
    let amp = 1;
    let total = 0;
    for (let o = 0; o < octaves; o++) {
      sum += noise(x * 2 ** o + o * 17.3, y * 2 ** o - o * 9.1) * amp;
      total += amp;
      amp *= 0.5;
    }
    return sum / total;
  };
  return { noise, fbm };
}

export function distanceField(size, isSource) {
  const dist = new Float32Array(size * size);
  for (let i = 0; i < dist.length; i++) dist[i] = isSource(i) ? 0 : 1e6;
  const relax = (i, x, y, dx, dy, step) => {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= size || ny >= size) return;
    const d = dist[ny * size + nx] + step;
    if (d < dist[i]) dist[i] = d;
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      relax(i, x, y, -1, 0, 1);
      relax(i, x, y, 0, -1, 1);
      relax(i, x, y, -1, -1, Math.SQRT2);
      relax(i, x, y, 1, -1, Math.SQRT2);
    }
  }
  for (let y = size - 1; y >= 0; y--) {
    for (let x = size - 1; x >= 0; x--) {
      const i = y * size + x;
      relax(i, x, y, 1, 0, 1);
      relax(i, x, y, 0, 1, 1);
      relax(i, x, y, 1, 1, Math.SQRT2);
      relax(i, x, y, -1, 1, Math.SQRT2);
    }
  }
  return dist;
}
