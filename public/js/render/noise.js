import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from "three";
import { createRng } from "/shared/rng.js";

const TABLE = 256;
const table = new Float32Array(TABLE * TABLE);
const rng = createRng(90125);
for (let i = 0; i < table.length; i++) table[i] = rng.next();

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const mod = (a, n) => ((a % n) + n) % n;

export function valueNoise(x, y, period = TABLE) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = fade(x - x0);
  const fy = fade(y - y0);
  const ax = mod(x0, period);
  const bx = mod(x0 + 1, period);
  const ay = mod(y0, period) * TABLE;
  const by = mod(y0 + 1, period) * TABLE;
  const top = table[ay + ax] + (table[ay + bx] - table[ay + ax]) * fx;
  const bottom = table[by + ax] + (table[by + bx] - table[by + ax]) * fx;
  return top + (bottom - top) * fy;
}

export function fbm(x, y, octaves = 4, period = TABLE) {
  let sum = 0;
  let amplitude = 0.5;
  let total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoise(x + i * 17, y + i * 31, period) * amplitude;
    total += amplitude;
    amplitude *= 0.5;
    x *= 2;
    y *= 2;
    period = Math.min(TABLE, period * 2);
  }
  return sum / total;
}

export function ridged(x, y, octaves = 3) {
  let sum = 0;
  let amplitude = 0.5;
  let total = 0;
  for (let i = 0; i < octaves; i++) {
    sum += (1 - Math.abs(valueNoise(x, y) * 2 - 1)) * amplitude;
    total += amplitude;
    amplitude *= 0.5;
    x = x * 2.1 + 11.3;
    y = y * 2.1 + 5.7;
  }
  return sum / total;
}

export function hash2(x, y) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));
export const angleDelta = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

function voronoi(u, v, cells) {
  const cx = Math.floor(u * cells);
  const cy = Math.floor(v * cells);
  let nearest = 9;
  let second = 9;
  let owner = 0;
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const kx = mod(cx + ox, cells);
      const ky = mod(cy + oy, cells);
      const px = cx + ox + 0.15 + 0.7 * hash2(kx + 7, ky + 91);
      const py = cy + oy + 0.15 + 0.7 * hash2(kx + 191, ky + 13);
      const d = Math.hypot(u * cells - px, v * cells - py);
      if (d < nearest) {
        second = nearest;
        nearest = d;
        owner = hash2(kx * 17 + 3, ky * 29 + 11);
      } else if (d < second) second = d;
    }
  }
  return [owner, second - nearest];
}

export function createNoiseTexture(size = 256) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const i = (y * size + x) * 4;
      const [owner, edge] = voronoi(u, v, 16);
      data[i] = clamp((fbm(u * 4, v * 4, 5, 4) - 0.5) * 1.7 + 0.5) * 255;
      data[i + 1] = clamp((fbm(u * 16 + 5, v * 16 + 9, 4, 16) - 0.5) * 1.7 + 0.5) * 255;
      data[i + 2] = owner * 255;
      data[i + 3] = clamp(edge * 1.6) * 255;
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
