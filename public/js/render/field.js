import { DataTexture, DataUtils, HalfFloatType, LinearFilter, RedFormat, RGBAFormat } from "three";
import { TERRAIN } from "/shared/content.js";
import { clamp, fbm, lerp, ridged, smoothstep, valueNoise } from "./noise.js";

const STEP = 0.25;
const APRON_POINTS = 30;
const TEXTURE_MARGIN = 20;
const CHANNELS = 8;
const [SAND, FERTILE, FOREST, ROCK, ROAD, WEAR, WATER, HEIGHT] = [0, 1, 2, 3, 4, 5, 6, 7];
const SHALLOW_BED = -0.62;
const DEEP_BED = -1.75;

const apronDistance = (i) => i * STEP + i * i * 0.024;
const apronIndex = (d) => (-STEP + Math.sqrt(STEP * STEP + 4 * 0.024 * d)) / (2 * 0.024);

export class Field {
  constructor(world) {
    this.size = world.size;
    const tiles = world.size * world.size;
    this.terrain = Uint8Array.from(world.terrain);
    this.target = Float32Array.from(world.height);
    this.tileHeight = Float32Array.from(world.height);
    this.road = Uint8Array.from(world.road ?? new Uint8Array(tiles));
    this.wear = Float32Array.from(world.wear ?? new Float32Array(tiles));
    this.channels = new Float32Array(tiles * CHANNELS);
    this.plots = new Map();
    this.plotAt = new Array(tiles).fill(null);
    this.decks = new Map();
    this.moving = new Set();
    this.listeners = [];

    const inner = this.size / STEP;
    this.count = inner + 1 + APRON_POINTS * 2;
    this.inner = inner;
    this.axis = new Float32Array(this.count);
    for (let i = 0; i < this.count; i++) {
      const k = i - APRON_POINTS;
      this.axis[i] = k < 0 ? -apronDistance(-k) : k > inner ? this.size + apronDistance(k - inner) : k * STEP;
    }
    const total = this.count * this.count;
    this.heights = new Float32Array(total);
    this.splatA = new Uint8Array(total * 4);
    this.splatB = new Uint8Array(total * 4);
    this.normals = new Float32Array(total * 3);
    this.reach = this.axis[this.count - 1] - this.size;

    this.texSize = (this.size + TEXTURE_MARGIN * 2) / STEP + 1;
    this.heightTexture = new DataTexture(new Uint16Array(this.texSize ** 2), this.texSize, this.texSize, RedFormat, HalfFloatType);
    this.maskTexture = new DataTexture(new Uint8Array(this.texSize ** 2 * 4), this.texSize, this.texSize, RGBAFormat);
    for (const texture of [this.heightTexture, this.maskTexture]) {
      texture.minFilter = texture.magFilter = LinearFilter;
      texture.generateMipmaps = false;
      texture.unpackAlignment = 1;
    }
    this.uniforms = {
      uFieldMap: { value: { x: TEXTURE_MARGIN + STEP / 2, y: 1 / (this.texSize * STEP) } },
      uHeightMap: { value: this.heightTexture },
      uMaskMap: { value: this.maskTexture },
    };
    this.scratch = new Float32Array(CHANNELS);
  }

  build(buildings) {
    for (const b of buildings) this.registerPlot(b);
    for (let i = 0; i < this.terrain.length; i++) this.writeTile(i);
    this.recompute(0, 0, this.count - 1, this.count - 1);
  }

  onChange(fn) {
    this.listeners.push(fn);
  }

  index(tx, ty) {
    return clamp(ty, 0, this.size - 1) * this.size + clamp(tx, 0, this.size - 1);
  }

  inBounds(tx, ty) {
    return tx >= 0 && ty >= 0 && tx < this.size && ty < this.size;
  }

  isWater(x, y) {
    return this.terrain[this.index(Math.floor(x), Math.floor(y))] <= TERRAIN.SHALLOW;
  }

  registerPlot(b) {
    this.unregisterPlot(b.id);
    this.plots.set(b.id, { x: b.x, y: b.y, w: b.w, h: b.h });
    for (let ty = b.y; ty < b.y + b.h; ty++) {
      for (let tx = b.x; tx < b.x + b.w; tx++) if (this.inBounds(tx, ty)) this.plotAt[this.index(tx, ty)] = b.id;
    }
  }

  unregisterPlot(id) {
    const plot = this.plots.get(id);
    if (!plot) return null;
    this.plots.delete(id);
    for (let i = 0; i < this.plotAt.length; i++) if (this.plotAt[i] === id) this.plotAt[i] = null;
    return plot;
  }

  writeTile(i) {
    const t = this.terrain[i];
    const o = i * CHANNELS;
    const c = this.channels;
    const water = t <= TERRAIN.SHALLOW;
    c[o + SAND] = t === TERRAIN.SAND ? 1 : 0;
    c[o + FERTILE] = t === TERRAIN.FERTILE ? 1 : 0;
    c[o + FOREST] = t === TERRAIN.FOREST ? 1 : 0;
    c[o + ROCK] = t === TERRAIN.ROCK ? 1 : 0;
    c[o + ROAD] = water ? 0 : this.road[i] === 2 ? 1 : this.road[i] === 1 ? 0.55 : 0;
    c[o + WEAR] = clamp(this.wear[i]);
    c[o + WATER] = water ? 1 : 0;
    c[o + HEIGHT] = water ? (t === TERRAIN.DEEP ? DEEP_BED : SHALLOW_BED) + Math.min(0, this.tileHeight[i]) * 0.3 : Math.max(0.2, this.tileHeight[i]);
  }

  sample(x, y, out) {
    const u = clamp(x, 0, this.size) - 0.5;
    const v = clamp(y, 0, this.size) - 0.5;
    const cx = Math.round(u);
    const cy = Math.round(v);
    const fx = u - cx;
    const fy = v - cy;
    const wx0 = 0.5 * (0.5 - fx) ** 2;
    const wx1 = 0.75 - fx * fx;
    const wx2 = 0.5 * (0.5 + fx) ** 2;
    const wy = [0.5 * (0.5 - fy) ** 2, 0.75 - fy * fy, 0.5 * (0.5 + fy) ** 2];
    out.fill(0);
    for (let oy = 0; oy < 3; oy++) {
      for (let ox = 0; ox < 3; ox++) {
        const w = (ox === 0 ? wx0 : ox === 1 ? wx1 : wx2) * wy[oy];
        const o = this.index(cx + ox - 1, cy + oy - 1) * CHANNELS;
        for (let k = 0; k < CHANNELS; k++) out[k] += this.channels[o + k] * w;
      }
    }
    return out;
  }

  plotInfluence(x, y) {
    let weight = 0;
    let height = 0;
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        if (!this.inBounds(tx + ox, ty + oy)) continue;
        const id = this.plotAt[(ty + oy) * this.size + tx + ox];
        if (!id) continue;
        const p = this.plots.get(id);
        const d = Math.hypot(Math.max(p.x - x, 0, x - p.x - p.w), Math.max(p.y - y, 0, y - p.y - p.h));
        const w = 1 - smoothstep(0.02, 0.85, d);
        if (w > weight) {
          weight = w;
          height = this.plotHeight(p);
        }
      }
    }
    return [weight, height];
  }

  plotHeight(p) {
    let sum = 0;
    for (let ty = p.y; ty < p.y + p.h; ty++) for (let tx = p.x; tx < p.x + p.w; tx++) sum += Math.max(0.2, this.tileHeight[this.index(tx, ty)]);
    return sum / (p.w * p.h);
  }

  vertex(ix, iy) {
    const x = this.axis[ix];
    const y = this.axis[iy];
    const i = iy * this.count + ix;
    const s = this.sample(x, y, this.scratch);
    const [plot, plotHeight] = this.plotInfluence(x, y);
    const outside = Math.hypot(Math.max(-x, x - this.size, 0), Math.max(-y, y - this.size, 0));
    const calm = Math.max(plot, clamp(s[ROAD] * 1.6), clamp(s[WATER] * 1.5));
    let h = s[HEIGHT];
    h += (fbm(x * 0.33, y * 0.33, 3) - 0.5) * 0.24 * (1 - calm);
    if (s[ROCK] > 0.05) h += (ridged(x * 0.23, y * 0.23) - 0.55) * 0.95 * smoothstep(0.2, 1, s[ROCK]) * (1 - calm);
    if (outside > 0) {
      const reach = 3.5 + 19 * smoothstep(0.22, 0.78, valueNoise(x * 0.085 + 60, y * 0.085 + 60) * 0.75 + fbm(x * 0.19, y * 0.19, 2) * 0.25);
      const swell = (fbm(x * 0.12 + 9, y * 0.12, 3) - 0.35) * 2.2 * smoothstep(0, 4, outside) * (1 - s[WATER]);
      h = lerp(h + swell, -2.4, smoothstep(reach * 0.35, reach, outside));
    } else {
      const tx = Math.floor(clamp(x, 0, this.size - 0.001));
      const ty = Math.floor(clamp(y, 0, this.size - 0.001));
      const dry = this.terrain[ty * this.size + tx] > TERRAIN.SHALLOW;
      if (dry ? h < 0.1 : h > -0.14) {
        const inside = 1 - smoothstep(0.2, 0.5, Math.max(Math.abs(x - tx - 0.5), Math.abs(y - ty - 0.5)));
        h = lerp(h, dry ? 0.1 : -0.14, inside);
      }
    }
    h = lerp(h, plotHeight, plot);
    this.heights[i] = h;

    const a = i * 4;
    const byte = (v) => clamp(v) * 255;
    this.splatA[a] = byte(s[SAND]);
    this.splatA[a + 1] = byte(s[FERTILE]);
    this.splatA[a + 2] = byte(s[FOREST]);
    this.splatA[a + 3] = byte(s[ROCK]);
    this.splatB[a] = byte(s[ROAD]);
    this.splatB[a + 1] = byte(s[WEAR]);
    this.splatB[a + 2] = byte(plot);
    this.splatB[a + 3] = byte(this.grassDensity(x, y, h, s, plot));
  }

  grassDensity(x, y, h, s, plot) {
    const ragged = (valueNoise(x * 1.7, y * 1.7) - 0.5) * 0.35;
    const bare = Math.max(s[SAND] * 1.25, s[ROCK] * 0.95, s[ROAD] * 2.3 - 0.15, s[WEAR] * 0.7, plot * 1.5 - 0.25, s[WATER] * 1.1);
    const shore = smoothstep(0.14, 0.32, h);
    return clamp((1 - bare + ragged) * 1.35 - 0.15) * shore * (1 - s[FOREST] * 0.35);
  }

  recompute(x0, y0, x1, y1) {
    x0 = Math.max(0, x0);
    y0 = Math.max(0, y0);
    x1 = Math.min(this.count - 1, x1);
    y1 = Math.min(this.count - 1, y1);
    for (let iy = y0; iy <= y1; iy++) for (let ix = x0; ix <= x1; ix++) this.vertex(ix, iy);
    const n = this.count;
    for (let iy = Math.max(0, y0 - 1); iy <= Math.min(n - 1, y1 + 1); iy++) {
      for (let ix = Math.max(0, x0 - 1); ix <= Math.min(n - 1, x1 + 1); ix++) {
        const l = Math.max(0, ix - 1);
        const r = Math.min(n - 1, ix + 1);
        const t = Math.max(0, iy - 1);
        const b = Math.min(n - 1, iy + 1);
        const dx = (this.heights[iy * n + r] - this.heights[iy * n + l]) / (this.axis[r] - this.axis[l]);
        const dz = (this.heights[b * n + ix] - this.heights[t * n + ix]) / (this.axis[b] - this.axis[t]);
        const inv = 1 / Math.hypot(dx, 1, dz);
        const o = (iy * n + ix) * 3;
        this.normals[o] = -dx * inv;
        this.normals[o + 1] = inv;
        this.normals[o + 2] = -dz * inv;
      }
    }
    this.writeTextures(this.axis[x0], this.axis[y0], this.axis[x1], this.axis[y1]);
    for (const fn of this.listeners) fn({ x0: this.axis[x0], y0: this.axis[y0], x1: this.axis[x1], y1: this.axis[y1] });
  }

  writeTextures(x0, y0, x1, y1) {
    const n = this.texSize;
    const from = (v) => clamp(Math.floor((v + TEXTURE_MARGIN) / STEP) - 1, 0, n - 1);
    const to = (v) => clamp(Math.ceil((v + TEXTURE_MARGIN) / STEP) + 1, 0, n - 1);
    const heightData = this.heightTexture.image.data;
    const maskData = this.maskTexture.image.data;
    const c = this.count;
    for (let j = from(y0); j <= to(y1); j++) {
      const gy = clamp(Math.round(this.gridCoord(j * STEP - TEXTURE_MARGIN)), 0, c - 1);
      for (let i = from(x0); i <= to(x1); i++) {
        const gx = clamp(Math.round(this.gridCoord(i * STEP - TEXTURE_MARGIN)), 0, c - 1);
        const g = gy * c + gx;
        const o = j * n + i;
        heightData[o] = DataUtils.toHalfFloat(this.gridHeight(i * STEP - TEXTURE_MARGIN, j * STEP - TEXTURE_MARGIN));
        maskData[o * 4] = this.splatB[g * 4 + 3] * (1 - smoothstep(0.2, 0.38, 1 - this.normals[g * 3 + 1]));
        maskData[o * 4 + 1] = this.splatA[g * 4 + 2];
        maskData[o * 4 + 2] = this.splatA[g * 4 + 1];
        maskData[o * 4 + 3] = clamp(this.splatB[g * 4] + this.splatB[g * 4 + 2], 0, 255);
      }
    }
    this.heightTexture.needsUpdate = true;
    this.maskTexture.needsUpdate = true;
  }

  gridCoord(v) {
    if (v < 0) return APRON_POINTS - apronIndex(Math.min(-v, this.reach));
    if (v > this.size) return APRON_POINTS + this.inner + apronIndex(Math.min(v - this.size, this.reach));
    return APRON_POINTS + v / STEP;
  }

  gridHeight(x, y) {
    const gx = clamp(this.gridCoord(x), 0, this.count - 1.001);
    const gy = clamp(this.gridCoord(y), 0, this.count - 1.001);
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const fx = gx - ix;
    const fy = gy - iy;
    const n = this.count;
    const h = this.heights;
    const o = iy * n + ix;
    return (h[o] * (1 - fx) + h[o + 1] * fx) * (1 - fy) + (h[o + n] * (1 - fx) + h[o + n + 1] * fx) * fy;
  }

  heightAt(x, y) {
    const ground = this.gridHeight(x, y);
    if (!this.decks.size) return ground;
    const deck = this.decks.get(Math.floor(y) * this.size + Math.floor(x));
    return deck ? Math.max(ground, deck(x, y)) : ground;
  }

  normalAt(x, y) {
    const e = 0.3;
    const dx = (this.gridHeight(x + e, y) - this.gridHeight(x - e, y)) / (2 * e);
    const dz = (this.gridHeight(x, y + e) - this.gridHeight(x, y - e)) / (2 * e);
    const inv = 1 / Math.hypot(dx, 1, dz);
    return { x: -dx * inv, y: inv, z: -dz * inv };
  }

  densityAt(x, y) {
    const gx = Math.round(this.gridCoord(x));
    const gy = Math.round(this.gridCoord(y));
    return this.splatB[(gy * this.count + gx) * 4 + 3] / 255;
  }

  patchTiles(tiles) {
    const touched = [];
    for (const [i, terrain, height, road] of tiles) {
      this.terrain[i] = terrain;
      this.target[i] = height;
      this.road[i] = road ?? this.road[i];
      if (Math.abs(this.tileHeight[i] - height) > 0.002) this.moving.add(i);
      this.writeTile(i);
      touched.push(i);
    }
    this.refreshTiles(touched);
  }

  refreshTiles(indices) {
    if (!indices.length) return;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const i of indices) {
      const tx = i % this.size;
      const ty = (i / this.size) | 0;
      x0 = Math.min(x0, tx);
      y0 = Math.min(y0, ty);
      x1 = Math.max(x1, tx);
      y1 = Math.max(y1, ty);
    }
    this.refreshRect(x0, y0, x1 + 1, y1 + 1);
  }

  refreshRect(x0, y0, x1, y1) {
    const low = (v) => (v <= 2 ? 0 : Math.floor(this.gridCoord(v - 1.6)));
    const high = (v) => (v >= this.size - 2 ? this.count - 1 : Math.ceil(this.gridCoord(v + 1.6)));
    this.recompute(low(x0), low(y0), high(x1), high(y1));
  }

  update(dt) {
    if (!this.moving.size) return;
    const blend = 1 - Math.exp(-7 * dt);
    const changed = [...this.moving];
    for (const i of changed) {
      const gap = this.target[i] - this.tileHeight[i];
      if (Math.abs(gap) < 0.004) {
        this.tileHeight[i] = this.target[i];
        this.moving.delete(i);
      } else this.tileHeight[i] += gap * blend;
      this.writeTile(i);
    }
    this.refreshTiles(changed);
  }

  raycast(origin, direction, maxDistance = 400) {
    let t = 0;
    if (origin.y > 7) {
      if (direction.y >= -0.001) return null;
      t = (7 - origin.y) / direction.y;
    }
    let previous = t;
    const surface = (d) => origin.y + direction.y * d - Math.max(0, this.gridHeight(origin.x + direction.x * d, origin.z + direction.z * d));
    while (t < maxDistance) {
      const gap = surface(t);
      if (gap < 0.005) {
        let lo = previous;
        let hi = t;
        for (let i = 0; i < 12; i++) {
          const mid = (lo + hi) / 2;
          if (surface(mid) < 0) hi = mid;
          else lo = mid;
        }
        return { x: origin.x + direction.x * hi, y: origin.z + direction.z * hi, height: origin.y + direction.y * hi, distance: hi };
      }
      previous = t;
      t += Math.max(0.05, gap * 0.45);
      if (origin.y + direction.y * t > 12 && direction.y > 0) return null;
    }
    return null;
  }
}
