import { BufferAttribute, BufferGeometry, Color, Euler, IcosahedronGeometry, Matrix4, OctahedronGeometry, Quaternion, Vector3 } from "three";
import { createRng } from "/shared/rng.js";
import { hash2 } from "./noise.js";

export const MAT = {
  plain: 0,
  wood: 1,
  plaster: 2,
  stone: 3,
  thatch: 4,
  tile: 5,
  glass: 6,
  cloth: 7,
  soil: 8,
  leaf: 9,
  ember: 10,
  bark: 11,
  metal: 12,
  berry: 13,
  stained: 14,
};

const OPEN_FACES = [[3, 2, 6, 7], [7, 6, 5, 4]];
const ALL_FACES = [...OPEN_FACES, [1, 0, 4, 5], [2, 1, 5, 6], [0, 3, 7, 4], [0, 1, 2, 3]];
const AXIS_Y = new Vector3(0, 1, 0);
const a3 = new Vector3();
const b3 = new Vector3();
const c3 = new Vector3();
const n3 = new Vector3();
const tint = new Color();

const spheres = new Map();
function sphereTemplate(detail) {
  if (!spheres.has(detail)) spheres.set(detail, (detail < 0 ? new OctahedronGeometry(1, 0) : new IcosahedronGeometry(1, detail)).attributes.position.array);
  return spheres.get(detail);
}

export class Kit {
  constructor(seed = 1, coarse = false) {
    this.coarse = coarse;
    this.rng = createRng(seed);
    this.position = [];
    this.normal = [];
    this.color = [];
    this.part = [];
    this.grain = [];
    this.matrix = new Matrix4();
    this.stack = [];
    this.stage = 0;
    this.serial = 0;
    this.stages = new Map();
    this.order = [];
    this.sway = 0;
    this.extra = 0;
    this.varied = 0.07;
    this.anchors = { smoke: [], lamps: [], fires: [] };
  }

  anchor(kind, [x, y, z, power = 1]) {
    a3.set(x, y, z).applyMatrix4(this.matrix);
    this.anchors[kind].push([a3.x, a3.y, a3.z, power]);
  }

  vec(x, y, z) {
    return new Vector3(x, y, z);
  }

  phase(stage) {
    this.stage = stage;
    return this;
  }

  push(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1) {
    this.stack.push(this.matrix.clone());
    const local = new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz, "YXZ")), new Vector3(s, s, s));
    this.matrix.multiply(local);
    return this;
  }

  pop() {
    this.matrix = this.stack.pop();
    return this;
  }

  begin(color, mat) {
    tint.set(color);
    const k = 1 + (this.rng.next() - 0.5) * 2 * this.varied;
    this.ink = [Math.min(1, tint.r * k), Math.min(1, tint.g * k), Math.min(1, tint.b * k)];
    this.mat = mat;
    const count = this.stages.get(this.stage) ?? 0;
    this.stages.set(this.stage, count + 1);
    this.slot = [this.stage, count];
    this.seed = this.rng.next();
  }

  vertex(p, n, along, across) {
    a3.copy(p).applyMatrix4(this.matrix);
    n3.copy(n).transformDirection(this.matrix);
    this.position.push(a3.x, a3.y, a3.z);
    this.normal.push(n3.x, n3.y, n3.z);
    this.color.push(...this.ink);
    this.part.push(this.mat, 0, this.sway, this.extra);
    this.order.push(this.slot);
    this.grain.push(along + this.seed * 7, across + this.seed * 3);
  }

  face(points, normals, coords) {
    const flat = normals ? null : b3.subVectors(points[1], points[0]).cross(c3.subVectors(points[2], points[0])).normalize().clone();
    for (let i = 1; i < points.length - 1; i++) {
      for (const k of [0, i, i + 1]) {
        const uv = coords ? coords[k] : [points[k].x + points[k].z, points[k].y];
        this.vertex(points[k], normals ? normals[k] : flat, uv[0], uv[1]);
      }
    }
  }

  strand(points) {
    const root = new Vector3(this.leafRoot[0], 0, this.leafRoot[1]).applyMatrix4(this.matrix);
    const up = new Vector3(0, 1, 0);
    for (const [x, y, z, sway] of points) {
      this.sway = sway;
      this.vertex(new Vector3(x, y, z), up, 0, 0);
      this.grain.splice(-2, 2, root.x, root.z);
    }
    this.sway = 0;
  }

  quad(a, b, c, d, color, mat = MAT.plain, coords) {
    this.begin(color, mat);
    this.face([a, b, c, d].map((p) => new Vector3(...p)), null, coords);
    return this;
  }

  tri(a, b, c, color, mat = MAT.plain) {
    this.begin(color, mat);
    this.face([a, b, c].map((p) => new Vector3(...p)));
    return this;
  }

  box(x, y, z, w, h, d, color, mat = MAT.wood, { ry = 0, rx = 0, rz = 0, taper = 0, wonky = 0, skew = 0, open = false } = {}) {
    this.begin(color, mat);
    this.push(x, y, z, ry, rx, rz);
    const j = () => (this.rng.next() - 0.5) * wonky;
    const tw = (w / 2) * (1 - taper);
    const td = (d / 2) * (1 - taper);
    const p = [
      [-w / 2, 0, -d / 2],
      [w / 2, 0, -d / 2],
      [w / 2, 0, d / 2],
      [-w / 2, 0, d / 2],
      [-tw + skew, h, -td],
      [tw + skew, h, -td],
      [tw + skew, h, td],
      [-tw + skew, h, td],
    ].map(([px, py, pz]) => new Vector3(px + j(), py + j(), pz + j()));
    const longest = w >= h && w >= d ? "x" : h >= d ? "y" : "z";
    const others = { x: ["y", "z"], y: ["x", "z"], z: ["x", "y"] }[longest];
    for (const ids of open ? OPEN_FACES : ALL_FACES) {
      const pts = ids.map((i) => p[i]);
      this.face(pts, null, pts.map((v) => [v[longest], v[others[0]] + v[others[1]]]));
    }
    this.pop();
    return this;
  }

  beam(a, b, thick, color, mat = MAT.wood, depth = thick) {
    const from = new Vector3(...a);
    const to = new Vector3(...b);
    const direction = to.clone().sub(from);
    const length = direction.length();
    const q = new Quaternion().setFromUnitVectors(AXIS_Y, direction.normalize());
    this.stack.push(this.matrix.clone());
    this.matrix.multiply(new Matrix4().compose(from, q, new Vector3(1, 1, 1)));
    this.box(0, 0, 0, thick, length, depth, color, mat);
    this.pop();
    return this;
  }

  tube(x, y, z, bottom, top, h, sides, color, mat = MAT.plain, { rx = 0, ry = 0, rz = 0, cap = true, flat = false } = {}) {
    this.begin(color, mat);
    if (this.coarse) sides = Math.max(3, Math.ceil(sides * 0.5));
    this.push(x, y, z, ry, rx, rz);
    const ring = (r, py) =>
      Array.from({ length: sides + 1 }, (_, i) => {
        const a = (i / sides) * Math.PI * 2;
        return new Vector3(Math.cos(a) * r, py, Math.sin(a) * r);
      });
    const low = ring(bottom, 0);
    const high = ring(top, h);
    const slope = (bottom - top) / h;
    for (let i = 0; i < sides; i++) {
      const pts = [low[i + 1], low[i], high[i], high[i + 1]];
      const nrm = flat
        ? null
        : [i + 1, i, i, i + 1].map((k) => {
            const a = (k / sides) * Math.PI * 2;
            return new Vector3(Math.cos(a), slope, Math.sin(a)).normalize();
          });
      const coords = [[0, ((i + 1) / sides) * 6 * bottom], [0, (i / sides) * 6 * bottom], [h, (i / sides) * 6 * bottom], [h, ((i + 1) / sides) * 6 * bottom]];
      this.face(pts, nrm, coords);
      if (cap && top > 0.001) this.face([new Vector3(0, h, 0), high[i + 1], high[i]]);
    }
    this.pop();
    return this;
  }

  tubeBetween(a, b, bottom, top, sides, color, mat = MAT.bark, cap = false) {
    const from = new Vector3(...a);
    const direction = new Vector3(...b).sub(from);
    const length = direction.length();
    const q = new Quaternion().setFromUnitVectors(AXIS_Y, direction.normalize());
    this.stack.push(this.matrix.clone());
    this.matrix.multiply(new Matrix4().compose(from, q, new Vector3(1, 1, 1)));
    this.tube(0, 0, 0, bottom, top, length, sides, color, mat, { cap });
    this.pop();
    return this;
  }

  blob(x, y, z, rx, ry, rz, color, mat = MAT.plain, { detail = 1, rough = 0, flat = false, seed = 1 } = {}) {
    this.begin(color, mat);
    const source = sphereTemplate(this.coarse ? Math.max(-1, detail - 1) : detail);
    const points = [];
    for (let i = 0; i < source.length; i += 3) {
      const v = new Vector3(source[i], source[i + 1], source[i + 2]);
      const k = 1 + (hash2(Math.round(v.x * 50) + seed * 131, Math.round(v.y * 50) * 57 + Math.round(v.z * 50)) - 0.5) * 2 * rough;
      points.push(new Vector3(x + v.x * rx * k, y + v.y * ry * k, z + v.z * rz * k));
      points[points.length - 1].smooth = v;
    }
    for (let i = 0; i < points.length; i += 3) {
      const tri = points.slice(i, i + 3);
      this.face(tri, flat ? null : tri.map((p) => new Vector3(p.smooth.x / rx, p.smooth.y / ry, p.smooth.z / rz).normalize()));
    }
    return this;
  }

  gable(x, y, z, w, h, d, color, mat = MAT.plaster) {
    this.begin(color, mat);
    this.push(x, y, z);
    const v = (px, py, pz) => new Vector3(px, py, pz);
    const f = d / 2;
    this.face([v(-w / 2, 0, f), v(w / 2, 0, f), v(0, h, f)]);
    this.face([v(w / 2, 0, -f), v(-w / 2, 0, -f), v(0, h, -f)]);
    this.pop();
    return this;
  }

  geometry() {
    const stages = [...this.stages.keys()].sort((a, b) => a - b);
    const next = new Map(stages.map((s, i) => [s, stages[i + 1] ?? 1]));
    for (let i = 0; i < this.order.length; i++) {
      const [stage, slot] = this.order[i];
      this.part[i * 4 + 1] = stage + ((next.get(stage) - stage) * 0.96 * slot) / this.stages.get(stage);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(this.position), 3));
    geometry.setAttribute("normal", new BufferAttribute(new Float32Array(this.normal), 3));
    geometry.setAttribute("color", new BufferAttribute(new Float32Array(this.color), 3));
    geometry.setAttribute("aPart", new BufferAttribute(new Float32Array(this.part), 4));
    geometry.setAttribute("aGrain", new BufferAttribute(new Float32Array(this.grain), 2));
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    return geometry;
  }
}
