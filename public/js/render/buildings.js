import { DoubleSide, FrontSide, Group, Mesh } from "three";
import { BUILDINGS, TERRAIN } from "/shared/content.js";
import { hashSeed } from "/shared/rng.js";
import { Kit, MAT } from "./kit.js";
import { createMatte, createMatteDepth, matteUniforms } from "./matte.js";
import { buildModel, facingOf } from "./models.js";
import { clamp, damp, hash2, lerp } from "./noise.js";
import { TONES } from "./props.js";

const NEEDS_SCAFFOLD = new Set(["house", "storehouse", "kitchen", "tavern", "townhall", "workshop", "school", "church"]);
const SMOKE_POWER = { house: 0.55, kitchen: 1.25, tavern: 0.8, workshop: 1.15, campfire: 0.75 };

export function progressOf(b) {
  if (b.status === "done") return 1;
  return clamp((b.laborDone ?? 0) / Math.max(1, b.labor ?? 1)) * 0.985;
}

function siteGeometry(b, height) {
  const k = new Kit(hashSeed(`${b.id}:site`));
  const ex = b.w / 2 - 0.05;
  const ez = b.h / 2 - 0.05;
  const progress = progressOf(b);
  const corners = [[-ex, ez], [ex, ez], [ex, -ez], [-ex, -ez]];
  corners.forEach(([x, z], i) => {
    k.box(x, -0.2, z, 0.06, 0.62, 0.06, "#c79b62", MAT.wood, { rz: k.rng.range(-0.05, 0.05) });
    k.box(x, 0.34, z, 0.07, 0.06, 0.07, "#c8413a", MAT.cloth);
    const next = corners[(i + 1) % 4];
    const bits = 5;
    for (let s = 0; s < bits; s++) {
      const at = (t) => [x + (next[0] - x) * t, 0.33 - Math.sin(t * Math.PI) * 0.06, z + (next[1] - z) * t];
      k.beam(at(s / bits), at((s + 1) / bits), 0.018, "#efe2c0", MAT.cloth);
    }
  });
  const wood = Math.round((b.delivered?.wood ?? 0) * (1 - progress * 0.85));
  const stone = Math.round((b.delivered?.stone ?? 0) * (1 - progress * 0.85));
  for (let i = 0; i < Math.min(wood, 15); i++) {
    const layer = i < 5 ? 0 : i < 9 ? 1 : i < 12 ? 2 : 3;
    const slot = i - [0, 5, 9, 12][layer];
    const width = [5, 4, 3, 3][layer];
    k.tube(-ex + 0.2 + (slot - (width - 1) / 2) * 0.12 + 0.16, 0.05 + layer * 0.1, ez + 0.02, 0.057, 0.052, 0.62, 7, "#7d5a3c", MAT.bark, { rx: Math.PI / 2 });
  }
  for (let i = 0; i < Math.min(stone, 14); i++) {
    const a = i * 2.4;
    const r = 0.055 * Math.sqrt(i) * 1.2;
    k.blob(ex - 0.2 + Math.cos(a) * r, 0.06 + (i > 7 ? 0.1 : 0), ez + 0.1 + Math.sin(a) * r, 0.1, 0.075, 0.085, k.rng.pick(TONES.stone), MAT.stone, { detail: 1, rough: 0.12, flat: true, seed: i });
  }
  if (NEEDS_SCAFFOLD.has(b.kind) && progress > 0.14) {
    const levels = progress > 0.55 ? 2 : 1;
    const top = Math.min(levels * 0.85, height - 0.5);
    for (const side of [-1, 1]) {
      const z = side * (ez + 0.08);
      const posts = Math.max(2, b.w);
      for (let i = 0; i <= posts; i++) k.box(-ex + (i / posts) * ex * 2, -0.1, z, 0.045, top + 0.45, 0.045, "#b58c58");
      for (let l = 1; l <= levels; l++) {
        const y = (top / levels) * l;
        for (const n of [0, 1]) k.box(0, y, z - side * (0.05 + n * 0.12), ex * 2 + 0.2, 0.03, 0.11, k.rng.pick(TONES.plank));
      }
      k.beam([-ex, 0.05, z], [ex * 0.1, top + 0.2, z], 0.03, "#b58c58");
    }
  }
  return k.geometry();
}

function bridgeModel(bridge, field) {
  const k = new Kit(hashSeed(bridge.id));
  const along = bridge.axis === "x";
  const length = (along ? bridge.w : bridge.h) + 0.7;
  const width = (along ? bridge.h : bridge.w) * 0.9;
  const cx = bridge.x + bridge.w / 2;
  const cz = bridge.y + bridge.h / 2;
  const h0 = field.gridHeight(bridge.from.x, bridge.from.y);
  const h1 = field.gridHeight(bridge.to.x, bridge.to.y);
  const rise = 0.16 + length * 0.055;
  const deck = (t) => lerp(h0, h1, t) + Math.sin(clamp(t) * Math.PI) * rise + 0.03;
  const at = (s) => deck(s / length + 0.5);
  k.push(0, 0, 0, along ? 0 : -Math.PI / 2);
  const planks = Math.round(length / 0.17);
  for (let i = 0; i < planks; i++) {
    const s = -length / 2 + ((i + 0.5) / planks) * length;
    const tilt = Math.atan2(at(s + 0.1) - at(s - 0.1), 0.2);
    k.box(s, at(s) - 0.05, 0, (length / planks) * 0.92, 0.055, width + k.rng.range(-0.03, 0.05), k.rng.pick(TONES.plank), MAT.wood, { rz: tilt, wonky: 0.012 });
  }
  const segments = Math.round(length / 0.6);
  for (const side of [-1, 1]) {
    const z = (side * width) / 2 - side * 0.04;
    for (let i = 0; i < segments; i++) {
      const a = -length / 2 + (i / segments) * length;
      const b = -length / 2 + ((i + 1) / segments) * length;
      k.beam([a, at(a) - 0.14, z], [b, at(b) - 0.14, z], 0.1, TONES.timber[0]);
      k.beam([a, at(a) + 0.42, z], [b, at(b) + 0.42, z], 0.055, TONES.timber[1]);
      k.beam([a, at(a) + 0.22, z], [b, at(b) + 0.22, z], 0.035, TONES.timber[1]);
    }
    for (let i = 0; i <= segments; i++) {
      const s = -length / 2 + (i / segments) * length;
      k.box(s, at(s) - 0.12, z, 0.07, 0.6, 0.07, TONES.timber[1], MAT.wood, { taper: 0.1 });
    }
    for (const e of [-1, 1]) {
      const s = e * (length / 2 - 0.02);
      k.box(s, at(s) - 0.7, z + side * 0.05, 0.24, 1.2, 0.24, TONES.stone[1], MAT.stone, { taper: 0.1, wonky: 0.02 });
      k.box(s, at(s) + 0.5, z + side * 0.05, 0.28, 0.07, 0.28, TONES.stone[0], MAT.stone);
      if (side * e > 0) {
        k.box(s, at(s) + 0.57, z + side * 0.05, 0.1, 0.14, 0.1, "#ffcf7a", MAT.glass);
        k.box(s, at(s) + 0.71, z + side * 0.05, 0.14, 0.05, 0.14, TONES.iron, MAT.metal, { taper: 0.5 });
        k.anchor("lamps", [s, at(s) + 0.64, z + side * 0.05]);
      }
    }
  }
  const piers = Math.max(1, Math.round(length / 2.4) - 1);
  for (let i = 1; i <= piers; i++) {
    const s = -length / 2 + (i / (piers + 1)) * length;
    for (const side of [-1, 1]) k.tube(s, -1.9, side * width * 0.36, 0.1, 0.085, at(s) + 1.78, 8, "#6b4c34", MAT.bark);
    k.box(s, at(s) - 0.24, 0, 0.12, 0.1, width, TONES.timber[0]);
  }
  k.pop();
  const height = (x, y) => (along ? at(x - cx) : at(y - cz)) + 0.005;
  return { geometry: k.geometry(), lamps: k.anchors.lamps, cx, cz, height };
}

const OPEN = new Set(["farm", "garden", "campfire"]);
const GRAIN = 0.18;
const cellOf = (x, y, z) => ((Math.round(x / GRAIN) + 256) * 512 + Math.round(y / GRAIN) + 64) * 512 + Math.round(z / GRAIN) + 256;

export function shellOf(geometry) {
  const { array } = geometry.attributes.position;
  const { index } = geometry;
  const shell = new Map();
  const order = geometry.attributes.aPart;
  const total = index ? index.count : array.length / 3;
  const corner = (i) => {
    const o = (index ? index.array[i] : i) * 3;
    return [array[o], array[o + 1], array[o + 2]];
  };
  for (let i = 0; i < total; i += 3) {
    const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)];
    const turn = order ? order.getY(index ? index.array[i] : i) : 0;
    const steps = Math.ceil(Math.max(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]), Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2])) / GRAIN) || 1;
    for (let u = 0; u <= steps; u++) {
      for (let v = 0; v <= steps - u; v++) {
        const [p, q] = [u / steps, v / steps];
        const cell = cellOf(a[0] + (b[0] - a[0]) * p + (c[0] - a[0]) * q, a[1] + (b[1] - a[1]) * p + (c[1] - a[1]) * q, a[2] + (b[2] - a[2]) * p + (c[2] - a[2]) * q);
        if (!(shell.get(cell) <= turn)) shell.set(cell, turn);
      }
    }
  }
  return shell;
}

export function createBuildings(field, { onEmitters }) {
  const group = new Group();
  const records = new Map();
  const dying = new Set();
  const bridges = [];
  const bridgeUniforms = matteUniforms();
  const bridgeMaterial = createMatte({ uniforms: bridgeUniforms });
  let ghost = null;
  let emittersDirty = true;

  const baseHeight = (b) => field.plotHeight(b);

  const attach = (r) => {
    const b = r.b;
    r.model = buildModel(b);
    r.uniforms = matteUniforms();
    r.uniforms.uCrop.value.x = b.kind === "farm" ? (b.crop?.stage ?? 0) : -1;
    r.material = createMatte({ uniforms: r.uniforms, side: b.kind === "farm" || b.kind === "market" ? DoubleSide : FrontSide });
    r.depth = createMatteDepth({ uniforms: r.uniforms });
    r.mesh = new Mesh(r.model.geometry, r.material);
    r.mesh.customDepthMaterial = r.depth;
    r.mesh.castShadow = r.mesh.receiveShadow = true;
    r.root = new Group();
    r.root.position.set(b.x + b.w / 2, baseHeight(b), b.y + b.h / 2);
    r.root.add(r.mesh);
    group.add(r.root);
  };

  const detach = (r) => {
    group.remove(r.root);
    r.model.geometry.dispose();
    r.material.dispose();
    r.depth.dispose();
    dropSite(r);
  };

  const dropSite = (r) => {
    if (!r.site) return;
    r.root.remove(r.site);
    r.site.geometry.dispose();
    r.site = null;
    r.siteKey = null;
  };

  const refreshSite = (r) => {
    const b = r.b;
    if (b.status === "done") return;
    const p = progressOf(b);
    const key = `${JSON.stringify(b.delivered)}:${Math.floor(p * 6)}`;
    if (key === r.siteKey) return;
    dropSite(r);
    r.site = new Mesh(siteGeometry(b, r.model.height), bridgeMaterial);
    r.site.castShadow = r.site.receiveShadow = true;
    r.root.add(r.site);
    r.siteKey = key;
  };

  const shapeKey = (b) => `${b.kind}:${b.x}:${b.y}:${b.w}:${b.h}:${facingOf(b)}`;

  const upsert = (b, instant) => {
    let r = records.get(b.id);
    if (r && r.key !== shapeKey(b)) {
      detach(r);
      records.delete(b.id);
      r = null;
    }
    const wasDone = r?.b.status === "done";
    if (!r) {
      r = { b, key: shapeKey(b), progress: instant ? progressOf(b) : 0, lit: 0, crop: b.crop?.stage ?? 0, hop: 0, seed: hash2(hashSeed(b.id), 3) };
      records.set(b.id, r);
      attach(r);
    }
    r.b = b;
    if (!instant && b.status === "done" && !wasDone) r.hop = 1;
    const heat = b.status === "done" ? Math.ceil(clamp(b.fire ?? 0) * 6) : 0;
    if (wasDone !== (b.status === "done") || heat !== (r.heat ?? 0)) emittersDirty = true;
    r.heat = heat;
    refreshSite(r);
  };

  const blaze = (r, o, fires, chimneys) => {
    const { w, h } = r.b;
    const heat = clamp(r.b.fire);
    const tongues = Math.round(2 + heat * 7);
    for (let i = 0; i < tongues; i++) {
      const across = hash2(i * 3 + 1, r.seed * 91) - 0.5;
      const along = hash2(i * 5 + 2, r.seed * 57) - 0.5;
      const ridge = 1 - Math.abs(along) * 1.5;
      const low = i % 3 === 1;
      const y = r.model.height * (low ? 0.28 : 0.38 + 0.4 * ridge);
      const push = low ? 1.12 : 0.85;
      fires.push({ x: o.x + across * w * push, y: o.y + y, z: o.z + along * h * push, power: (0.7 + hash2(i, 7) * 0.7) * (0.55 + heat * 0.9), id: r.b.id, wild: true });
    }
    for (let i = 0; i < 1 + Math.round(heat * 2); i++) chimneys.push({ x: o.x + (hash2(i, 21) - 0.5) * w * 0.6, y: o.y + r.model.height * 0.8, z: o.z + (hash2(i, 22) - 0.5) * h * 0.6, power: 1.5 + heat * 1.9, glow: 1.2, soot: 1, id: r.b.id });
  };

  const collectEmitters = () => {
    const fires = [];
    const chimneys = [];
    const lamps = [];
    for (const r of records.values()) {
      if (r.b.status !== "done") continue;
      const o = r.root.position;
      const place = ([x, y, z, power = 1]) => ({ x: o.x + x, y: o.y + y, z: o.z + z, power, id: r.b.id });
      fires.push(...r.model.fires.map(place));
      chimneys.push(...r.model.smoke.map((p) => ({ ...place(p), power: SMOKE_POWER[r.b.kind] ?? 0.5, glow: r.b.kind === "campfire" ? 1 : 0 })));
      lamps.push(...r.model.lamps.map((p, i) => ({ ...place(p), primary: i === 0 })));
      if (r.b.fire > 0) blaze(r, o, fires, chimneys);
    }
    for (const bridge of bridges) lamps.push(...bridge.lamps.map(([x, y, z], i) => ({ x: bridge.cx + x, y, z: bridge.cz + z, primary: i === 0 })));
    return { fires, chimneys, lamps };
  };

  const setBridges = (list) => {
    for (const bridge of bridges) {
      group.remove(bridge.mesh);
      bridge.mesh.geometry.dispose();
    }
    bridges.length = 0;
    field.decks.clear();
    for (const spec of list ?? []) {
      const model = bridgeModel(spec, field);
      const mesh = new Mesh(model.geometry, bridgeMaterial);
      mesh.position.set(model.cx, 0, model.cz);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
      bridges.push({ ...model, mesh, spec });
      for (const t of [...spec.tiles, { x: Math.floor(spec.from.x), y: Math.floor(spec.from.y) }, { x: Math.floor(spec.to.x), y: Math.floor(spec.to.y) }]) field.decks.set(t.y * field.size + t.x, model.height);
    }
    emittersDirty = true;
  };

  const bedtime = (r, hour) => {
    if (r.b.kind === "campfire") return 1;
    const late = r.b.kind === "tavern" ? 25.5 : r.b.kind === "house" ? 21.6 + r.seed * 2.6 : 21 + r.seed * 1.5;
    const h = hour < 12 ? hour + 24 : hour;
    if (h > 17.4 + r.seed * 0.8 && h < late) return 1;
    return r.b.kind === "house" && hour > 5 + r.seed * 0.8 && hour < 7.4 ? 1 : 0.04;
  };

  const encloses = (r, x, y, z, room) => {
    const { b } = r;
    if (OPEN.has(b.kind)) return false;
    const rise = (y - r.root.position.y) / (r.model.height * Math.max(0.3, r.progress));
    if (rise > 1 + room) return false;
    const margin = (rise > 0.42 ? 0.36 : -0.02) + room;
    const inner = Math.min(x - b.x, b.x + b.w - x, z - b.y, b.y + b.h - z) + margin;
    if (inner < 0) return false;
    return rise < 0.52 + room + 0.48 * Math.min(1, inner / (Math.min(b.w, b.h) * 0.5));
  };

  const covers = (r, x, y, z) => {
    const { x: ox, y: oy, z: oz } = r.root.position;
    if (y - oy > r.model.height + 0.4) return false;
    r.shell ??= shellOf(r.model.geometry);
    const cell = cellOf(x - ox, y - oy, z - oz);
    if (r.shell.get(cell) <= r.progress) return true;
    if (!r.site) return false;
    return (r.site.userData.shell ??= shellOf(r.site.geometry)).has(cell);
  };

  return {
    group,
    records,
    setBridges,
    get bridges() {
      return bridges.map((b) => b.spec);
    },
    init(list) {
      for (const b of list) upsert(b, true);
    },
    upsert: (b) => upsert(b, false),
    remove(id) {
      const r = records.get(id);
      if (!r) return;
      records.delete(id);
      dropSite(r);
      r.dying = 1;
      dying.add(r);
      emittersDirty = true;
    },
    reposition({ x0, y0, x1, y1 }) {
      for (const r of records.values()) {
        const { b } = r;
        if (b.x + b.w < x0 || b.x > x1 || b.y + b.h < y0 || b.y > y1) continue;
        const y = baseHeight(b);
        if (Math.abs(y - r.root.position.y) < 0.001) continue;
        r.root.position.y = y;
        emittersDirty = true;
      }
    },
    update(dt, { hour, night }) {
      for (const r of records.values()) {
        const goal = progressOf(r.b);
        const speed = r.b.status === "done" ? 0.62 : 0.3;
        r.progress = goal > r.progress ? Math.min(goal, r.progress + dt * speed) : goal;
        r.lit = damp(r.lit, r.b.status === "done" ? night * bedtime(r, hour) : 0, 2.5, dt);
        r.crop = damp(r.crop, r.b.crop?.stage ?? 0, 1.2, dt);
        const build = r.uniforms.uBuild.value;
        build.x = r.progress;
        build.y = r.lit;
        build.z = r.b.status === "done" ? 1 : 0;
        const harm = r.uniforms.uHarm.value;
        const scorched = r.b.fire > 0 ? 0.1 + clamp(r.b.char ?? 0) * 0.85 : r.b.damaged ? 0.62 * (1 - r.progress * 0.8) : 0;
        harm.x = r.harmed === undefined ? scorched : damp(harm.x, scorched, 0.9, dt);
        if (harm.x < 0.003) harm.x = 0;
        r.harmed = true;
        harm.y = damp(harm.y, r.veiled ?? 0, 7, dt);
        harm.z = damp(harm.z, r.heat ? 0.4 + r.heat * 0.1 : 0, 1.5, dt);
        if (r.b.kind === "farm") r.uniforms.uCrop.value.x = r.crop;
        if (r.site && r.b.status === "done" && r.progress >= 1) dropSite(r);
        if (r.hop > 0 && r.progress >= 1) {
          r.hop = Math.max(0, r.hop - dt * 1.7);
          const s = Math.sin(r.hop * Math.PI * 3) * r.hop * 0.05;
          r.root.scale.set(1 - s * 0.5, 1 + s, 1 - s * 0.5);
        }
      }
      for (const r of dying) {
        r.dying -= dt * 1.15;
        const t = clamp(1 - r.dying);
        r.root.scale.y = Math.max(0.02, 1 - t * t);
        r.root.rotation.z = (r.seed - 0.5) * t * 0.5;
        r.root.position.x += Math.sin(t * 60) * 0.012;
        if (r.dying <= 0) {
          dying.delete(r);
          detach(r);
        }
      }
      bridgeUniforms.uBuild.value.y = night;
      if (emittersDirty) {
        emittersDirty = false;
        onEmitters(collectEmitters());
      }
    },
    raycast(origin, direction, limit) {
      let best = null;
      for (const r of records.values()) {
        const { b } = r;
        const base = r.root.position.y;
        const flat = BUILDINGS[b.kind]?.walkable ? 0.35 : Math.max(0.5, r.model.height * (b.status === "done" ? 0.8 : 0.45));
        const t = hitBox(origin, direction, b.x + 0.1, base - 0.2, b.y + 0.1, b.x + b.w - 0.1, base + flat, b.y + b.h - 0.1);
        if (t !== null && t < limit && (!best || t < best.distance)) best = { building: b, distance: t };
      }
      return best;
    },
    obstructs(x, y, z) {
      for (const r of records.values()) if (encloses(r, x, y, z, 0)) return true;
      return false;
    },
    screens(x, z, reach) {
      const near = [...records.values()].filter(({ b }) => b.kind !== "farm" && Math.max(b.x - x, x - b.x - b.w, b.y - z, z - b.y - b.h) < reach + 0.7);
      return (px, py, pz) => near.some((r) => px > r.b.x - 0.7 && px < r.b.x + r.b.w + 0.7 && pz > r.b.y - 0.7 && pz < r.b.y + r.b.h + 0.7 && covers(r, px, py, pz));
    },
    veil(eye, target, thin = 1.02) {
      for (const r of records.values()) {
        r.veiled = 0;
        if (!target || r.b.kind === "farm") continue;
        const reach = eye.distanceTo(target);
        for (let d = 0; d < reach - 0.25; d += 0.12) {
          const k = d / reach;
          const [x, y, z] = [eye.x + (target.x - eye.x) * k, eye.y + (target.y - eye.y) * k, eye.z + (target.z - eye.z) * k];
          if (!encloses(r, x, y, z, 0.18) && !covers(r, x, y, z)) continue;
          r.veiled = thin;
          break;
        }
      }
    },
    canPlace(kind, x, y) {
      const spec = BUILDINGS[kind];
      if (!spec) return false;
      let low = Infinity;
      let high = -Infinity;
      for (let ty = y; ty < y + spec.h; ty++) {
        for (let tx = x; tx < x + spec.w; tx++) {
          if (tx < 1 || ty < 1 || tx >= field.size - 1 || ty >= field.size - 1) return false;
          const i = ty * field.size + tx;
          if (field.terrain[i] <= TERRAIN.SHALLOW || field.road[i] === 2) return false;
          low = Math.min(low, field.target[i]);
          high = Math.max(high, field.target[i]);
        }
      }
      if (high - low > 1.2) return false;
      for (const { b } of records.values()) if (x < b.x + b.w + 1 && x + spec.w + 1 > b.x && y < b.y + b.h + 1 && y + spec.h + 1 > b.y) return false;
      return true;
    },
    showGhost(kind, x, y, ok) {
      const spec = BUILDINGS[kind];
      if (!spec) return;
      if (ghost?.kind !== kind) {
        this.hideGhost();
        const model = buildModel({ id: "ghost", kind, x: 0, y: 0, w: spec.w, h: spec.h });
        const uniforms = matteUniforms();
        const material = createMatte({ uniforms, transparent: true, opacity: 0.62 });
        ghost = { kind, model, uniforms, material, mesh: new Mesh(model.geometry, material) };
        ghost.mesh.renderOrder = 3;
        group.add(ghost.mesh);
      }
      let sum = 0;
      for (let ty = y; ty < y + spec.h; ty++) for (let tx = x; tx < x + spec.w; tx++) sum += Math.max(0.05, field.gridHeight(tx + 0.5, ty + 0.5));
      ghost.mesh.position.set(x + spec.w / 2, sum / (spec.w * spec.h) + 0.04, y + spec.h / 2);
      Object.assign(ghost.uniforms.uTintMix.value, ok ? { x: 0.25, y: 0.95, z: 0.4, w: 0.45 } : { x: 1, y: 0.12, z: 0.06, w: 0.62 });
    },
    hideGhost() {
      if (!ghost) return;
      group.remove(ghost.mesh);
      ghost.model.geometry.dispose();
      ghost.material.dispose();
      ghost = null;
    },
    dispose() {
      for (const r of [...records.values(), ...dying]) detach(r);
      setBridges([]);
      this.hideGhost();
      bridgeMaterial.dispose();
    },
  };
}

function hitBox(o, d, x0, y0, z0, x1, y1, z1) {
  let near = 0;
  let far = Infinity;
  for (const [p, v, a, b] of [[o.x, d.x, x0, x1], [o.y, d.y, y0, y1], [o.z, d.z, z0, z1]]) {
    if (Math.abs(v) < 1e-7) {
      if (p < a || p > b) return null;
      continue;
    }
    const t0 = (a - p) / v;
    const t1 = (b - p) / v;
    near = Math.max(near, Math.min(t0, t1));
    far = Math.min(far, Math.max(t0, t1));
  }
  return near <= far ? near : null;
}
