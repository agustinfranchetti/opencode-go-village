import * as THREE from "three";

const scratchColor = new THREE.Color();

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const color = (value) => new THREE.Color(value);
export const shade = (value, amount) => {
  const c = new THREE.Color(value);
  return amount < 0 ? c.multiplyScalar(1 + amount) : c.lerp(new THREE.Color("#ffffff"), amount);
};
export const blend = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);

export class MeshBuilder {
  constructor(boneIndex = {}, detail = 1) {
    this.boneIndex = boneIndex;
    this.detail = detail;
    this.positions = [];
    this.normals = [];
    this.colors = [];
    this.surface = [];
    this.skinIndex = [];
    this.skinWeight = [];
    this.indices = [];
    this.uvs = null;
  }

  segments(n, min = 3) {
    return Math.max(min, Math.round(n * this.detail));
  }

  surfaceGrid(nu, nv, point, { closed = false, flip = false, flat = false, ...paint } = {}) {
    const columns = closed ? nu : nu + 1;
    const verts = [];
    const uvs = [];
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i < columns; i++) {
        const p = new THREE.Vector3();
        point(i / nu, j / nv, p);
        verts.push(p);
        uvs.push([i / nu, j / nv]);
      }
    }
    const tris = [];
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = j * columns + i;
        const b = j * columns + ((i + 1) % columns);
        const c = a + columns;
        const d = b + columns;
        if (flip) tris.push(a, b, c, b, d, c);
        else tris.push(a, c, b, b, c, d);
      }
    }
    if (closed && signedVolume(verts, tris) < 0) for (let i = 0; i < tris.length; i += 3) [tris[i + 1], tris[i + 2]] = [tris[i + 2], tris[i + 1]];
    this.commit(verts, tris, uvs, { flat, ...paint });
    return this;
  }

  commit(verts, tris, uvs, { color: tint = "#ffffff", bone = null, skin = null, rough = 0.85, glow = 0, matrix = null, flat = false, shadeBy = null, sheet = 0 } = {}) {
    if (matrix) {
      for (const v of verts) v.applyMatrix4(matrix);
      if (matrix.determinant() < 0) for (let i = 0; i < tris.length; i += 3) [tris[i + 1], tris[i + 2]] = [tris[i + 2], tris[i + 1]];
    }
    if (flat) {
      const flatVerts = [];
      const flatUvs = [];
      tris.forEach((index) => {
        flatVerts.push(verts[index].clone());
        flatUvs.push(uvs[index]);
      });
      verts = flatVerts;
      uvs = flatUvs;
      tris = tris.map((_, i) => i);
    }
    const base = this.positions.length / 3;
    const accumulated = new Map();
    const keyOf = (v, i) => (flat ? i : `${Math.round(v.x * 2e4)},${Math.round(v.y * 2e4)},${Math.round(v.z * 2e4)}`);
    const keys = verts.map(keyOf);
    const e1 = new THREE.Vector3();
    const e2 = new THREE.Vector3();
    const kept = [];
    for (let i = 0; i < tris.length; i += 3) {
      const [a, b, c] = [tris[i], tris[i + 1], tris[i + 2]];
      e1.subVectors(verts[b], verts[a]);
      e2.subVectors(verts[c], verts[a]);
      const n = new THREE.Vector3().crossVectors(e1, e2);
      if (n.lengthSq() < 1e-16) continue;
      kept.push(a, b, c);
      for (const v of [a, b, c]) {
        const slot = accumulated.get(keys[v]);
        if (slot) slot.add(n);
        else accumulated.set(keys[v], n.clone());
      }
    }
    const isFn = typeof tint === "function";
    const constant = isFn ? null : tint instanceof THREE.Color ? tint : new THREE.Color(tint);
    verts.forEach((v, i) => {
      const n = (accumulated.get(keys[i]) || new THREE.Vector3(0, 1, 0)).clone().normalize();
      this.positions.push(v.x, v.y, v.z);
      this.normals.push(n.x, n.y, n.z);
      const c = isFn ? tint(v, uvs[i][0], uvs[i][1], n) : constant;
      scratchColor.copy(c instanceof THREE.Color ? c : new THREE.Color(c));
      if (shadeBy) scratchColor.multiplyScalar(shadeBy(v, uvs[i][0], uvs[i][1], n));
      this.colors.push(scratchColor.r, scratchColor.g, scratchColor.b);
      this.surface.push(rough, glow);
      this.uvs?.push(uvs[i][0] + sheet, uvs[i][1]);
      this.pushSkin(skin ? skin(v, uvs[i][0], uvs[i][1]) : bone);
    });
    for (const index of kept) this.indices.push(base + index);
  }

  pushSkin(spec) {
    const pairs = !spec ? [[0, 1]] : typeof spec === "string" ? [[this.boneIndex[spec], 1]] : spec.map(([name, w]) => [this.boneIndex[name], w]);
    const used = pairs.filter(([, w]) => w > 1e-4).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = used.reduce((sum, [, w]) => sum + w, 0) || 1;
    for (let i = 0; i < 4; i++) {
      this.skinIndex.push(used[i] ? used[i][0] : 0);
      this.skinWeight.push(used[i] ? used[i][1] / total : i === 0 && !used.length ? 1 : 0);
    }
  }

  ball(center, radii, options = {}) {
    const [rx, ry, rz] = Array.isArray(radii) ? radii : [radii, radii, radii];
    const [cx, cy, cz] = center;
    const nu = this.segments(options.seg || 14, 5);
    const nv = this.segments((options.seg || 14) * 0.65, 3);
    return this.surfaceGrid(nu, nv, (u, v, out) => {
      const a = u * Math.PI * 2;
      const b = v * Math.PI;
      out.set(cx + Math.sin(b) * Math.sin(a) * rx, cy + Math.cos(b) * ry, cz + Math.sin(b) * Math.cos(a) * rz);
      if (options.shape) options.shape(out);
    }, { closed: true, ...options });
  }

  box(center, size, radius, options = {}) {
    const [cx, cy, cz] = center;
    const half = size.map((s) => Math.max(0, s / 2 - radius));
    const n = this.detail < 0.5 ? 4 : Math.max(8, this.segments(options.seg || 12) & ~3);
    const spread = (d) => Math.sign(d) * Math.min(1, Math.abs(d) * 1.6);
    return this.surfaceGrid(n, Math.max(4, n >> 1), (u, v, out) => {
      const a = (u + 0.5 / n) * Math.PI * 2;
      const b = v * Math.PI;
      const dx = Math.sin(b) * Math.sin(a);
      const dy = Math.cos(b);
      const dz = Math.sin(b) * Math.cos(a);
      const pole = v === 0 || v === 1;
      out.set(
        cx + (pole ? 0 : spread(dx) * half[0]) + dx * radius,
        cy + spread(dy) * half[1] + dy * radius,
        cz + (pole ? 0 : spread(dz) * half[2]) + dz * radius,
      );
      if (options.shape) options.shape(out);
    }, { closed: true, ...options });
  }

  loft(rings, options = {}) {
    const nu = this.segments(options.seg || 14, 5);
    const steps = options.smooth === false ? rings.length - 1 : Math.max(rings.length - 1, this.segments((rings.length - 1) * (options.steps || 2.5), rings.length - 1));
    const at = (v, key, fallback) => sampleRing(rings, v, key, fallback, options.smooth !== false);
    return this.surfaceGrid(nu, steps, (u, v, out) => {
      const a = u * Math.PI * 2;
      const rx = at(v, "rx", 0);
      const rz = at(v, "rz", rx);
      const wave = options.wave ? options.wave(a, v) : 0;
      out.set(at(v, "x", 0) + Math.sin(a) * (rx + wave), at(v, "y", 0), at(v, "z", 0) + Math.cos(a) * (rz + wave));
      if (options.shape) options.shape(out, a, v);
    }, { closed: true, ...options });
  }

  tube(points, radii, options = {}) {
    const curve = points.length > 2 ? new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))) : new THREE.LineCurve3(new THREE.Vector3(...points[0]), new THREE.Vector3(...points[1]));
    const nu = this.segments(options.seg || 8, 4);
    const along = options.along || Math.max(2, this.segments(points.length > 2 ? points.length * 3 : 2, 2));
    const cap = options.cap === false ? 0 : 2;
    const nv = along + cap * 2;
    const radiusAt = (t) => {
      if (!Array.isArray(radii)) return radii;
      const f = t * (radii.length - 1);
      const i = Math.min(radii.length - 2, Math.floor(f));
      return Math.max(0, hermite(radii[Math.max(0, i - 1)], radii[i], radii[i + 1], radii[Math.min(radii.length - 1, i + 2)], f - i));
    };
    const flatten = options.flatten || 1;
    const span = points.at(-1).map((value, axis) => Math.abs(value - points[0][axis]));
    const reference = new THREE.Vector3(...(options.up || (span[2] > Math.hypot(span[0], span[1]) ? [0, 1, 0] : [0, 0, 1])));
    const tangent = new THREE.Vector3();
    const side = new THREE.Vector3();
    const up = new THREE.Vector3();
    const centre = new THREE.Vector3();
    return this.surfaceGrid(nu, nv, (u, v, out) => {
      const row = Math.round(v * nv);
      const t = clamp((row - cap) / along);
      let radius = radiusAt(t);
      let push = 0;
      if (cap && row < cap) {
        const k = row / cap;
        push = -radius * (1 - k) * (options.blunt ? 0.25 : 0.9);
        radius *= Math.sqrt(1 - (1 - k) ** 2);
      } else if (cap && row > nv - cap) {
        const k = (nv - row) / cap;
        push = radius * (1 - k) * (options.blunt ? 0.25 : 0.9);
        radius *= Math.sqrt(1 - (1 - k) ** 2);
      }
      curve.getPoint(t, centre);
      curve.getTangent(t, tangent);
      side.crossVectors(tangent, reference);
      if (side.lengthSq() < 1e-5) side.crossVectors(tangent, up.set(1, 0, 0.01));
      side.normalize();
      up.crossVectors(side, tangent).normalize();
      const a = -u * Math.PI * 2;
      out.copy(centre).addScaledVector(tangent, push).addScaledVector(side, Math.cos(a) * radius).addScaledVector(up, Math.sin(a) * radius * flatten);
      if (options.shape) options.shape(out, t);
    }, { closed: true, ...options });
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.normals, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    g.setAttribute("surface", new THREE.Float32BufferAttribute(this.surface, 2));
    if (this.uvs) g.setAttribute("drape", new THREE.Float32BufferAttribute(this.uvs, 2));
    if (Object.keys(this.boneIndex).length) {
      g.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(this.skinIndex, 4));
      g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(this.skinWeight, 4));
    }
    g.setIndex(this.indices);
    g.computeBoundingSphere();
    return g;
  }
}

function signedVolume(verts, tris) {
  const centre = new THREE.Vector3();
  for (const v of verts) centre.add(v);
  centre.divideScalar(verts.length);
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let volume = 0;
  for (let i = 0; i < tris.length; i += 3) {
    a.subVectors(verts[tris[i]], centre);
    b.subVectors(verts[tris[i + 1]], centre);
    c.subVectors(verts[tris[i + 2]], centre);
    volume += a.dot(b.cross(c));
  }
  return volume;
}

function sampleRing(rings, v, key, fallback, curved) {
  const f = v * (rings.length - 1);
  const i = Math.min(rings.length - 2, Math.floor(f));
  const get = (k) => rings[clamp(k, 0, rings.length - 1)][key] ?? (fallback === undefined ? 0 : key === "rz" ? rings[clamp(k, 0, rings.length - 1)].rx : fallback);
  const t = f - i;
  if (!curved) return lerp(get(i), get(i + 1), t);
  return hermite(get(i - 1), get(i), get(i + 1), get(i + 2), t);
}

function hermite(p0, p1, p2, p3, t) {
  const m1 = (p2 - p0) * 0.35;
  const m2 = (p3 - p1) * 0.35;
  const t2 = t * t;
  const t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p1 + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2 + (t3 - t2) * m2;
}

export function hash(input) {
  const s = String(input);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  return (h ^ (h >>> 13)) >>> 0;
}

export function randomFrom(seed) {
  let a = hash(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
