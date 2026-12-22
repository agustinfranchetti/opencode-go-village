import { BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, LinearMipmapLinearFilter, MeshDepthMaterial, MeshLambertMaterial, NoColorSpace } from "three";
import { createRng } from "/shared/rng.js";
import { enhance, enhanceDepth } from "./env.js";
import { FOLIAGE } from "./palette.js";

const TILE = { broad: 0, round: 1, blossom: 2, needle: 3 };

function leaf(ctx, x, y, length, width, angle, shade) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
  ctx.beginPath();
  ctx.moveTo(-length / 2, 0);
  ctx.quadraticCurveTo(0, -width, length / 2, 0);
  ctx.quadraticCurveTo(0, width, -length / 2, 0);
  ctx.fill();
  ctx.restore();
}

function createLeafAtlas() {
  const size = 512;
  const half = size / 2;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  const rng = createRng(4242);
  const cell = (tile, paint) => {
    ctx.save();
    ctx.translate((tile % 2) * half + half / 2, Math.floor(tile / 2) * half + half / 2);
    ctx.beginPath();
    ctx.rect(-half / 2 + 3, -half / 2 + 3, half - 6, half - 6);
    ctx.clip();
    paint();
    ctx.restore();
  };
  const cluster = (count, spread, draw) => {
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const angle = i * 2.39996 + rng.next() * 0.6;
      const radius = Math.sqrt(1 - t) * spread;
      draw(Math.cos(angle) * radius, Math.sin(angle) * radius, angle, 135 + t * 105 + rng.next() * 15);
    }
  };
  cell(TILE.broad, () => cluster(74, 98, (x, y, a, shade) => leaf(ctx, x, y, 50, 21, a + rng.range(-0.8, 0.8), shade)));
  cell(TILE.round, () => cluster(92, 100, (x, y, a, shade) => leaf(ctx, x, y, 30, 17, a + rng.range(-1.4, 1.4), shade)));
  cell(TILE.blossom, () =>
    cluster(58, 100, (x, y, a, shade) => {
      for (let k = 0; k < 5; k++) {
        const b = a + (k / 5) * Math.PI * 2;
        leaf(ctx, x + Math.cos(b) * 8, y + Math.sin(b) * 8, 18, 11, b, shade);
      }
    }),
  );
  cell(TILE.needle, () =>
    cluster(150, 104, (x, y, a, shade) => {
      ctx.strokeStyle = `rgb(${shade},${shade},${shade})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(x * 0.55, y * 0.55);
      ctx.lineTo(x + Math.cos(a) * 16, y + Math.sin(a) * 16);
      ctx.stroke();
    }),
  );
  const image = ctx.getImageData(0, 0, size, size);
  const { data } = image;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] < 8) data[i] = data[i + 1] = data[i + 2] = 170;
  ctx.putImageData(image, 0, 0);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = NoColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  return texture;
}

let atlas;
const leafAtlas = () => (atlas ??= createLeafAtlas());

const vertexPars = `
attribute vec4 aCard;
attribute vec4 aLeaf;
attribute vec4 aLife;
uniform float uLeafAmount;
uniform float uLeafTile;
uniform float uSwayScale;
varying vec2 vLeafUv;
varying vec4 vLeaf;
`;

const vertexBegin = `
vLeafUv = (vec2(mod(uLeafTile, 2.0), 1.0 - floor(uLeafTile * 0.5)) + aCard.xy * 0.5 + 0.5) * 0.5;
vLeaf = vec4(aLeaf.x, aLeaf.y, aLife.x, position.y);
`;

const vertexProject = `
vec4 worldLeaf = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
vec3 rootWorld = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
float treeScale = length(instanceMatrix[1].xyz);
float keep = step(aLeaf.z, uLeafAmount * mix(0.35, 1.0, aLife.z)) * smoothstep(0.02, 0.12, aLife.w);
float blow = gust(rootWorld.xz) - 0.25;
float flutter = sin(uTime * (2.6 + aLeaf.x * 2.2) + aLeaf.x * 40.0 + worldLeaf.x);
float since = uTime - aLife.y;
float shake = since < 1.2 ? sin(since * 34.0) * exp(-since * 4.0) * 0.12 : 0.0;
float up = position.y * treeScale;
worldLeaf.xz += uWind.xy * (blow * (0.05 + uWind.z * 0.2) * up * up * 0.11 + flutter * 0.03 * (0.4 + uWind.z)) * uSwayScale;
worldLeaf.x += shake * up * 0.5;
worldLeaf.y += flutter * 0.015;
#ifdef CLEARING
float range = distance(worldLeaf.xyz, cameraPosition);
keep *= smoothstep(uSight.x, uSight.x * 2.6, range) * smoothstep(uSight.z, uSight.z * 1.35 + 0.01, distance(rootWorld.xz, cameraPosition.xz)) * standsAside(rootWorld.xz);
if (uSight.y > 0.0) {
  vec3 sightLine = uFocus + vec3(0.0, 0.8 * max(1.0, uSight.y * 0.7), 0.0) - cameraPosition;
  float along = clamp(dot(worldLeaf.xyz - cameraPosition, sightLine) / dot(sightLine, sightLine), 0.0, 1.0);
  float aside = distance(worldLeaf.xyz, cameraPosition + sightLine * along);
  keep *= mix(1.0, smoothstep(0.9, 2.4, aside / max(1.0, uSight.y * 0.55)), step(along, 0.97) * min(uSight.y, 1.0));
}
#endif
vec4 mvPosition = viewMatrix * worldLeaf;
float roll = aCard.w + flutter * 0.07 * (0.6 + uWind.z);
vec2 corner = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * aCard.xy;
mvPosition.xy += corner * aCard.z * treeScale * keep;
gl_Position = projectionMatrix * mvPosition;
`;

const fragmentPars = `
uniform sampler2D uLeafMap;
uniform vec3 uLeafLow;
uniform vec3 uLeafHigh;
varying vec2 vLeafUv;
varying vec4 vLeaf;
`;

const alphaTest = `
vec4 leafTexel = texture2D(uLeafMap, vLeafUv);
if (leafTexel.a < 0.42) discard;
`;

const fragmentColor = `
${alphaTest}
vec3 leafUp = vNormal * mat3(viewMatrix);
float light = clamp(vLeaf.y * 0.75 + leafUp.y * 0.28 + (vLeaf.x - 0.5) * 0.35 + (vLeaf.z - 0.5) * 0.25, 0.0, 1.0);
vec3 leafColor = mix(uLeafLow, uLeafHigh, light) * (0.72 + 0.42 * leafTexel.r);
leafColor *= mix(vec3(1.0), mix(vec3(1.12, 0.9, 0.8), vec3(0.88, 1.06, 0.95), vLeaf.z), 0.55);
leafColor *= mix(1.0, 0.72, uWet);
float laden = smoothstep(0.25, 0.7, leafUp.y + (leafTexel.r - 0.7)) * smoothstep(0.1, 0.6, uSnow);
leafColor = mix(leafColor, vec3(0.93, 0.95, 1.0), laden * 0.92);
diffuseColor.rgb = leafColor;
`;

const fragmentLight = `
float through = pow(max(dot(normalize(vFogWorld - cameraPosition), fogSun), 0.0), 4.0);
outgoingLight += leafColor * fogGlow * through * 1.4;
outgoingLight *= 0.62 + 0.38 * vLeaf.y;
`;

export function createFoliageMaterials(species, tile, sway = 1) {
  const uniforms = {
    uLeafMap: { value: leafAtlas() },
    uLeafTile: { value: TILE[tile] },
    uLeafAmount: { value: 1 },
    uSwayScale: { value: sway },
    uLeafLow: { value: new Color() },
    uLeafHigh: { value: new Color() },
  };
  const surface = new MeshLambertMaterial({ side: DoubleSide });
  surface.defines = { CLEARING: "" };
  const material = enhance(surface, {
    key: "foliage",
    uniforms,
    vertexPars,
    vertexBegin,
    vertexProject: `${vertexProject}\ntransformed += objectNormal * 0.35;`,
    fragmentPars,
    fragmentColor,
    fragmentNormal: "normal = normalize(vNormal);",
    fragmentLight,
  });
  const depth = enhanceDepth(new MeshDepthMaterial({ side: DoubleSide }), {
    key: "foliage-depth",
    uniforms,
    vertexPars,
    vertexBegin,
    vertexProject,
    fragmentPars,
    fragmentColor: alphaTest,
  });
  const low = new Color();
  const high = new Color();
  const setSeason = (season, blend) => {
    const [a, b, amount] = FOLIAGE[species][season];
    uniforms.uLeafLow.value.lerp(low.set(a), blend);
    uniforms.uLeafHigh.value.lerp(high.set(b), blend);
    uniforms.uLeafAmount.value += (amount - uniforms.uLeafAmount.value) * blend;
    if (species === "cherry") uniforms.uLeafTile.value = season === "spring" ? TILE.blossom : TILE.broad;
  };
  return { material, depth, setSeason };
}

export function crownGeometry(blobs, { density = 16, size = 0.62, seed = 1, flatten = 1 } = {}) {
  const rng = createRng(seed);
  const top = Math.max(...blobs.map((b) => b[1] + b[3]));
  const bottom = Math.min(...blobs.map((b) => b[1] - b[3]));
  const middle = blobs.reduce((s, b) => [s[0] + b[0] / blobs.length, s[1] + b[1] / blobs.length, s[2] + b[2] / blobs.length], [0, 0, 0]);
  const cards = [];
  for (const [bx, by, bz, r, weight = 1] of blobs) {
    const count = Math.max(5, Math.round(density * weight * r * r * 1.6));
    for (let i = 0; i < count; i++) {
      const y = 1 - (2 * (i + 0.5)) / count;
      const ring = Math.sqrt(1 - y * y);
      const a = i * 2.39996 + rng.next() * 0.5;
      const depth = r * rng.range(0.66, 0.92);
      const n = [Math.cos(a) * ring, y * flatten, Math.sin(a) * ring];
      const p = [bx + n[0] * depth, by + n[1] * depth, bz + n[2] * depth];
      const o = [p[0] - middle[0], p[1] - middle[1] + 0.25, p[2] - middle[2]];
      const len = Math.hypot(...o) || 1;
      const normal = n.map((v, k) => v * 0.55 + (o[k] / len) * 0.65);
      const nl = Math.hypot(...normal) || 1;
      cards.push({ p, n: normal.map((v) => v / nl), size: size * rng.range(0.75, 1.2) * (0.6 + r * 0.45), roll: rng.next() * 6.28, rnd: rng.next(), lift: (p[1] - bottom) / (top - bottom), order: rng.next() });
    }
  }
  return cardGeometry(cards);
}

export function pineCrown({ height = 3.4, base = 0.75, radius = 1.05, layers = 8, seed = 3, size = 0.6 } = {}) {
  const rng = createRng(seed);
  const cards = [];
  for (let l = 0; l < layers; l++) {
    const t = l / (layers - 1);
    const y = base + (height - base) * t;
    const r = radius * (1 - t) ** 0.85 * (l % 2 ? 0.9 : 1.04) + 0.05;
    const count = Math.max(3, Math.round(15 * (1 - t) + 2));
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + l * 1.3 + rng.next() * 0.25;
      const spread = r * rng.range(0.72, 1);
      const n = [Math.cos(a) * 0.8, 0.58, Math.sin(a) * 0.8];
      cards.push({ p: [Math.cos(a) * spread, y - spread * 0.32 + rng.range(-0.06, 0.06), Math.sin(a) * spread], n, size: size * (0.5 + 0.62 * (1 - t)) * rng.range(0.85, 1.15), roll: rng.next() * 6.28, rnd: rng.next(), lift: 0.25 + t * 0.6 + (spread / radius) * 0.15, order: rng.next() * 0.9 });
    }
    if (t < 0.8) cards.push({ p: [0, y, 0], n: [0, 1, 0], size: r * 1.15, roll: rng.next() * 6, rnd: 0.2, lift: 0.05, order: 0 });
  }
  cards.push({ p: [0, height + 0.12, 0], n: [0, 1, 0], size: 0.2, roll: 0, rnd: 0.8, lift: 1, order: 0 });
  return cardGeometry(cards);
}

function cardGeometry(cards) {
  const count = cards.length * 4;
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const card = new Float32Array(count * 4);
  const leafData = new Float32Array(count * 4);
  const index = [];
  cards.forEach((c, i) => {
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y], k) => {
      const v = i * 4 + k;
      position.set(c.p, v * 3);
      normal.set(c.n, v * 3);
      card.set([x, y, c.size * 0.72, c.roll], v * 4);
      leafData.set([c.rnd, c.lift, c.order, 0], v * 4);
    });
    const o = i * 4;
    index.push(o, o + 1, o + 2, o, o + 2, o + 3);
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(position, 3));
  geometry.setAttribute("normal", new BufferAttribute(normal, 3));
  geometry.setAttribute("aCard", new BufferAttribute(card, 4));
  geometry.setAttribute("aLeaf", new BufferAttribute(leafData, 4));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}
