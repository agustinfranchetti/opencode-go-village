import { BufferAttribute, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshLambertMaterial, Sphere, Vector3 } from "three";
import { createRng } from "/shared/rng.js";
import { enhance, env, overlayGlsl } from "./env.js";
import { ground, groundGlsl } from "./palette.js";
import { clamp, smoothstep } from "./noise.js";

const FAR_CHUNK = 9;
const NEAR_CHUNK = 4;

const vertexPars = `
attribute vec4 aSpot;
attribute vec3 aBlade;
varying vec3 vGrass;
varying float vTip;
uniform vec2 uFieldMap;
uniform sampler2D uHeightMap;
uniform sampler2D uMaskMap;
uniform vec4 uReach;
uniform float uGrassHeight;
uniform vec3 uPushers[8];
${groundGlsl}
${overlayGlsl}
`;

const vertexBegin = `
vec2 root = (modelMatrix * vec4(aSpot.x, 0.0, aSpot.y, 1.0)).xz;
vec2 fieldUv = (root + uFieldMap.x) * uFieldMap.y;
vec4 mask = texture2D(uMaskMap, fieldUv);
float ground = texture2D(uHeightMap, fieldUv).r;
float away = distance(root, uFocus.xz);
float presence = smoothstep(uReach.x, uReach.x + uReach.y, away) * (1.0 - smoothstep(uReach.z - uReach.w, uReach.z, away));
float grow = smoothstep(aSpot.w * 0.92, aSpot.w * 0.92 + 0.12, mask.r) * smoothstep(aSpot.w, aSpot.w + 0.15, presence * 1.15) * smoothstep(0.6, 1.9, distance(vec3(root.x, ground, root.y), cameraPosition));
float patchy = texture2D(uNoise, root * 0.043 + 0.2).r;
float tall = uGrassHeight * grow * (0.5 + 0.75 * patchy + 0.4 * aSpot.z) * (1.0 + mask.b * 0.25) * (1.0 - uSnow * 0.45);
float turn = aSpot.z * 6.283 + aSpot.w * 31.0;
mat2 spin = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
vec2 across = spin * vec2(aBlade.x, aBlade.z);
#ifndef TRAMPLE
across *= 1.0 + 1.5 * smoothstep(16.0, 64.0, distance(root, cameraPosition.xz));
#endif
float tip = aBlade.y;
float wind = gust(root);
vec2 lean = uWind.xy * (wind - 0.28) * (0.35 + uWind.z * 1.5) + uWind.xy * sin(uTime * (2.4 + aSpot.z * 1.8) + root.x * 1.7 + root.y) * 0.07 * (0.4 + uWind.z);
#ifdef TRAMPLE
for (int i = 0; i < 8; i++) {
  vec2 gap = root - uPushers[i].xy;
  float press = 1.0 - smoothstep(0.1, 0.55, length(gap));
  lean += normalize(gap + 0.001) * press * 1.5 * uPushers[i].z;
  tall *= 1.0 - press * 0.45 * uPushers[i].z;
}
#endif
vec2 bend = lean * tip * tip * tall;
transformed = vec3(aSpot.x + across.x * step(0.001, grow), ground - 0.02 + tip * tall * (1.0 - 0.18 * min(1.0, dot(lean, lean))), aSpot.y + across.y * step(0.001, grow));
transformed.xz += bend;
vec3 base = meadow(root, mask.g, mask.b);
vTip = tip;
vec3 bright = base * vec3(1.34, 1.22, 1.02) + vec3(0.02, 0.018, 0.0);
vGrass = mix(base * 0.66, bright * (0.86 + 0.3 * aSpot.z), tip);
vGrass *= 0.9 + 0.35 * (wind - 0.4) * tip;
vGrass = mix(vGrass, vec3(0.9, 0.94, 1.0), uSnow * smoothstep(0.2, 1.0, tip) * 0.75);
vGrass *= mix(1.0, 0.75, uWet);
vGrass = overlay(vGrass, root);
`;

const flowerPars = vertexPars.replace("varying float vTip;", "varying float vTip;\nattribute float aPetal;\nuniform vec3 uPetals[5];\nuniform float uBloom;");

const flowerBegin = vertexBegin
  .replace("float patchy =", "float colony = texture2D(uNoise, root * 0.029 + 0.71).g;\ngrow *= smoothstep(0.42, 0.56, colony) * step(0.04, uBloom) * step(aSpot.w, uBloom);\nfloat patchy =")
  .replace(
    "vTip = tip;",
    "vTip = tip;\nint tribe = int(floor(fract(texture2D(uNoise, root * 0.013 + 0.13).r * 9.0 + aSpot.z * 0.35) * 4.999));\nvec3 petal = uPetals[tribe] * (0.85 + 0.3 * aSpot.z);",
  )
  .replace("vGrass = overlay(vGrass, root);", "vGrass = mix(vGrass, petal, step(0.5, aPetal));\nvGrass = mix(vGrass, vec3(0.95, 0.72, 0.18), step(1.5, aPetal));\nvGrass = overlay(vGrass, root);");

const fragmentPars = "varying vec3 vGrass;\nvarying float vTip;\n";
const fragmentColor = "diffuseColor.rgb = vGrass;";
const fragmentNormal = "normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz + normal * 0.18);";
const fragmentLight = `
float through = pow(max(dot(normalize(vFogWorld - cameraPosition), fogSun), 0.0), 3.0);
outgoingLight += vGrass * fogGlow * through * vTip * 1.6;
`;

function bladeGeometry(blades, segments, width) {
  const rng = createRng(blades * 100 + segments);
  const verts = [];
  const petals = [];
  const index = [];
  const coarse = [];
  for (let b = 0; b < blades; b++) {
    const angle = rng.next() * Math.PI * 2;
    const radius = b === 0 ? 0 : 0.06 + rng.next() * 0.17;
    const cx = Math.cos(b * 2.4) * radius;
    const cz = Math.sin(b * 2.4) * radius;
    const scale = 0.65 + rng.next() * 0.45;
    const start = verts.length / 3;
    const dx = Math.cos(angle) * width;
    const dz = Math.sin(angle) * width;
    const lx = Math.sin(angle) * 0.07 * (rng.next() - 0.3);
    const lz = -Math.cos(angle) * 0.07 * (rng.next() - 0.3);
    for (let s = 0; s < segments; s++) {
      const t = s / segments;
      const w = 1 - t * 0.55;
      verts.push(cx - dx * w + lx * t * t, t * scale, cz - dz * w + lz * t * t, cx + dx * w + lx * t * t, t * scale, cz + dz * w + lz * t * t);
      petals.push(0, 0);
      if (s) index.push(start + s * 2 - 2, start + s * 2 - 1, start + s * 2, start + s * 2 - 1, start + s * 2 + 1, start + s * 2);
    }
    verts.push(cx + lx, scale, cz + lz);
    petals.push(0);
    const last = start + (segments - 1) * 2;
    index.push(last, last + 1, last + 2);
    coarse.push(start, start + 1, last + 2);
  }
  return { verts, petals, index, coarse };
}

function flowerGeometry() {
  const verts = [];
  const petals = [];
  const index = [];
  const coarse = [];
  const stalks = [[0, 0, 1], [0.13, 0.05, 0.78], [-0.07, 0.12, 0.88]];
  for (const [x, z, h] of stalks) {
    let start = verts.length / 3;
    verts.push(x - 0.006, 0, z, x + 0.006, 0, z, x, h, z);
    petals.push(0, 0, 0);
    index.push(start, start + 1, start + 2);
    start = verts.length / 3;
    const r = 0.034;
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const o = verts.length / 3;
      verts.push(x, h, z, x + Math.cos(a - 0.5) * r, h + 0.09, z + Math.sin(a - 0.5) * r, x + Math.cos(a + 0.5) * r, h + 0.09, z + Math.sin(a + 0.5) * r);
      petals.push(1, 1, 1);
      index.push(o, o + 1, o + 2);
      if (k % 2 === 0) coarse.push(o, o + 1, o + 2);
    }
    start = verts.length / 3;
    verts.push(x - 0.014, h + 0.07, z - 0.012, x + 0.014, h + 0.07, z - 0.012, x, h + 0.07, z + 0.018);
    petals.push(2, 2, 2);
    index.push(start, start + 1, start + 2);
  }
  return { verts, petals, index, coarse };
}

function scatter(count, extent, seed) {
  const rng = createRng(seed);
  const side = Math.ceil(Math.sqrt(count));
  const spots = [];
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) spots.push([((i + rng.next()) / side) * extent, ((j + rng.next()) / side) * extent, rng.next(), rng.next()]);
  }
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [spots[i], spots[j]] = [spots[j], spots[i]];
  }
  return spots.slice(0, count);
}

const LEVELS = {
  high: { near: 24, far: 10, nearReach: 14, flowers: 2.4, segments: 3, blades: 5 },
  medium: { near: 15, far: 7, nearReach: 10, flowers: 1.6, segments: 2, blades: 4 },
  low: { near: 13, far: 6, nearReach: 7, flowers: 1.1, segments: 2, blades: 3 },
};

export function createGrass(field) {
  const group = new Group();
  const petals = { value: ["#f7f1e3", "#f2c531", "#d9534a", "#7f7ad6", "#e58fb8"].map((hex) => env.uRingColor.value.clone().set(hex)) };
  const bloom = { value: 1 };
  let layers = [];
  let settled = false;

  const makeMaterial = (kind, reach, height, trample) => {
    const material = new MeshLambertMaterial({ side: DoubleSide });
    if (trample) material.defines = { TRAMPLE: "" };
    const flower = kind === "flower";
    return enhance(material, {
      key: `grass-${kind}-${trample}`,
      uniforms: {
        ...ground,
        ...field.uniforms,
        uReach: { value: reach },
        uGrassHeight: { value: height },
        uPetals: petals,
        uBloom: bloom,
      },
      vertexPars: flower ? flowerPars : vertexPars,
      vertexBegin: flower ? flowerBegin : vertexBegin,
      fragmentPars,
      fragmentColor,
      fragmentNormal,
      fragmentLight,
    });
  };

  const maskAt = (x, z) => {
    const { image } = field.maskTexture;
    const { x: margin, y: scale } = field.uniforms.uFieldMap.value;
    const u = clamp((x + margin) * scale * image.width - 0.5, 0, image.width - 1);
    const v = clamp((z + margin) * scale * image.height - 0.5, 0, image.height - 1);
    let peak = 0;
    for (const j of [Math.floor(v), Math.ceil(v)]) for (const i of [Math.floor(u), Math.ceil(u)]) peak = Math.max(peak, image.data[(j * image.width + i) * 4]);
    return peak / 255;
  };

  const colonyAt = (x, z) => {
    const { image } = env.uNoise.value;
    const wrap = (v) => ((Math.round(v * image.width - 0.5) % image.width) + image.width) % image.width;
    return image.data[(wrap(z * 0.029 + 0.71) * image.width + wrap(x * 0.029 + 0.71)) * 4 + 1] / 255;
  };

  const makeLayer = ({ blades, scattered, material, extent, tiles, grows }) => {
    const position = new BufferAttribute(new Float32Array(blades.verts), 3);
    const petal = new BufferAttribute(new Float32Array(blades.petals), 1);
    const normal = new BufferAttribute(new Float32Array(blades.verts.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3);
    const fine = new BufferAttribute(new Uint16Array(blades.index), 1);
    const coarse = new BufferAttribute(new Uint16Array(blades.coarse), 1);
    const sorted = grows ? null : [...scattered].sort((p, q) => p[3] - q[3]);
    const shared = sorted && new InstancedBufferAttribute(new Float32Array(sorted.flat()), 4);
    const meshes = tiles.map(([x, z]) => {
      const geometry = new InstancedBufferGeometry();
      geometry.setIndex(fine);
      geometry.setAttribute("position", position);
      geometry.setAttribute("aBlade", position);
      geometry.setAttribute("normal", normal);
      geometry.setAttribute("aPetal", petal);
      geometry.setAttribute("aSpot", shared ?? new InstancedBufferAttribute(new Float32Array(scattered.length * 4), 4));
      geometry.instanceCount = 0;
      geometry.boundingSphere = new Sphere(new Vector3(extent / 2, 1, extent / 2), extent * 0.8 + 2.5);
      const mesh = new Mesh(geometry, material);
      mesh.position.set(x, 0, z);
      mesh.receiveShadow = true;
      mesh.userData.alive = 0;
      group.add(mesh);
      return mesh;
    });
    const sow = (mesh) => {
      const spots = mesh.geometry.attributes.aSpot;
      let alive = 0;
      for (const spot of scattered) {
        if (!grows(mesh.position.x + spot[0], mesh.position.z + spot[1], spot[3])) continue;
        spots.array.set(spot, alive * 4);
        alive++;
      }
      mesh.userData.alive = alive;
      spots.needsUpdate = true;
    };
    const choose = (mesh, near) => {
      const index = near ? fine : coarse;
      if (mesh.geometry.index !== index) mesh.geometry.setIndex(index);
    };
    return { meshes, material, extent, sow, choose, sorted, stale: new Set(grows ? meshes : []) };
  };

  const peaks = new Map();
  const peakOf = (x, z) => {
    const key = `${x},${z}`;
    if (!peaks.has(key)) {
      let peak = 0;
      for (let j = 0; j <= NEAR_CHUNK * 2; j++) for (let i = 0; i <= NEAR_CHUNK * 2; i++) peak = Math.max(peak, maskAt(x + i / 2, z + j / 2));
      peaks.set(key, Math.min(1, peak + 0.08));
    }
    return peaks.get(key);
  };

  const countBelow = (sorted, limit) => {
    let low = 0;
    let high = sorted.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (sorted[middle][3] < limit) low = middle + 1;
      else high = middle;
    }
    return low;
  };

  field.onChange(({ x0, y0, x1, y1 }) => {
    peaks.clear();
    for (const layer of layers) {
      if (layer.sorted) continue;
      for (const mesh of layer.meshes) {
        const { x, z } = mesh.position;
        if (x < x1 + 1 && x + layer.extent > x0 - 1 && z < y1 + 1 && z + layer.extent > y0 - 1) layer.stale.add(mesh);
      }
    }
  });

  const clear = () => {
    for (const layer of layers) {
      for (const mesh of layer.meshes) {
        group.remove(mesh);
        mesh.geometry.dispose();
      }
      layer.material.dispose();
    }
    layers = [];
  };

  const setQuality = (quality) => {
    clear();
    settled = false;
    const level = LEVELS[quality];
    const farTiles = [];
    for (let z = -FAR_CHUNK; z < field.size + FAR_CHUNK; z += FAR_CHUNK) for (let x = -FAR_CHUNK; x < field.size + FAR_CHUNK; x += FAR_CHUNK) farTiles.push([x, z]);
    const far = makeLayer({
      blades: bladeGeometry(level.blades, 1, quality === "low" ? 0.05 : 0.036),
      grows: (x, z, w) => maskAt(x, z) > w * 0.92,
      scattered: scatter(Math.round(level.far * FAR_CHUNK * FAR_CHUNK), FAR_CHUNK, 11),
      material: makeMaterial("far", { x: -2, y: 1, z: 900, w: 1 }, 0.27, false),
      extent: FAR_CHUNK,
      tiles: farTiles,
    });
    const flowers = makeLayer({
      blades: flowerGeometry(),
      grows: (x, z, w) => maskAt(x, z) > w * 0.92 && colonyAt(x, z) > 0.4,
      scattered: scatter(Math.round(level.flowers * FAR_CHUNK * FAR_CHUNK), FAR_CHUNK, 23),
      material: makeMaterial("flower", { x: -2, y: 1, z: 900, w: 1 }, 0.33, false),
      extent: FAR_CHUNK,
      tiles: farTiles,
    });
    layers = [far, flowers];
    if (level.near) {
      const reach = level.nearReach;
      const cells = Math.ceil(reach / NEAR_CHUNK) * 2 + 1;
      const near = makeLayer({
        blades: bladeGeometry(level.blades, level.segments, quality === "low" ? 0.026 : 0.02),
        scattered: scatter(level.near * NEAR_CHUNK * NEAR_CHUNK, NEAR_CHUNK, 37),
        material: makeMaterial("near", { x: -2, y: 1, z: reach, w: reach * 0.55 }, 0.24, true),
        extent: NEAR_CHUNK,
        tiles: Array.from({ length: cells * cells }, () => [0, 0]),
      });
      near.cells = cells;
      near.reach = reach;
      layers.push(near);
    }
  };

  return {
    group,
    setQuality,
    setBloom(value) {
      bloom.value = value;
    },
    update(focus, camera) {
      const [far, flowers, near] = layers;
      const lift = camera.position.y - field.gridHeight(focus.x, focus.z);
      let budget = settled ? 6 : Infinity;
      settled = true;
      for (const layer of [far, flowers]) {
        for (const mesh of layer?.stale ?? []) {
          if (budget-- <= 0) break;
          layer.sow(mesh);
          layer.stale.delete(mesh);
        }
      }
      const eye = camera.position;
      if (near) {
        const half = (near.cells - 1) / 2;
        const ox = Math.floor(focus.x / NEAR_CHUNK) - half;
        const oz = Math.floor(focus.z / NEAR_CHUNK) - half;
        near.meshes.forEach((mesh, i) => {
          const x = (ox + (i % near.cells)) * NEAR_CHUNK;
          const z = (oz + Math.floor(i / near.cells)) * NEAR_CHUNK;
          mesh.position.set(x, 0, z);
          const inside = lift < 24 && x > -10 && z > -10 && x < field.size + 6 && z < field.size + 6;
          const gap = Math.hypot(Math.max(0, x - focus.x, focus.x - x - NEAR_CHUNK), Math.max(0, z - focus.z, focus.z - z - NEAR_CHUNK));
          const presence = 1 - smoothstep(near.reach * 0.45, near.reach, gap);
          const count = inside && presence > 0 ? countBelow(near.sorted, Math.min(peakOf(x, z) / 0.92, presence * 1.15)) : 0;
          mesh.visible = count > 0;
          mesh.geometry.instanceCount = count;
          near.choose(mesh, Math.hypot(x + NEAR_CHUNK / 2 - eye.x, eye.y - field.gridHeight(x, z), z + NEAR_CHUNK / 2 - eye.z) < 6.5);
        });
      }
      const spread = (layer, thin, fine, shown) => {
        for (const mesh of layer?.meshes ?? []) {
          const d = Math.hypot(mesh.position.x + FAR_CHUNK / 2 - eye.x, eye.y, mesh.position.z + FAR_CHUNK / 2 - eye.z);
          const count = shown ? Math.round(mesh.userData.alive * clamp(1.15 - (d - 12) / 75, thin, 1)) : 0;
          mesh.visible = count > 0;
          mesh.geometry.instanceCount = count;
          layer.choose(mesh, d < fine);
        }
      };
      spread(far, 0.4, 0, true);
      spread(flowers, 0.6, 16, bloom.value > 0.04 && lift < 45);
    },
    dispose: clear,
  };
}
