import { Box3, BufferAttribute, BufferGeometry, Group, Mesh, MeshLambertMaterial, Sphere, Vector3 } from "three";
import { enhance, overlayGlsl } from "./env.js";
import { ground, groundGlsl } from "./palette.js";

const vertexPars = `
attribute vec4 aSplatA;
attribute vec4 aSplatB;
varying vec4 vSplatA;
varying vec4 vSplatB;
varying vec3 vUp;
`;

const vertexBegin = `
vSplatA = aSplatA;
vSplatB = aSplatB;
vUp = normal;
`;

const fragmentPars = `
varying vec4 vSplatA;
varying vec4 vSplatB;
varying vec3 vUp;
${groundGlsl}
${overlayGlsl}
float gSheen;
vec2 gBump;
`;

const fragmentColor = `
vec3 world = vFogWorld;
vec2 p = world.xz;
vec4 broad = texture2D(uNoise, p * 0.06);
vec4 fine = texture2D(uNoise, p * 0.31);
float stroke = mix(texture2D(uNoise, vec2(p.x * 0.8 + p.y * 0.6, p.y * 0.8 - p.x * 0.6) * vec2(0.13, 0.62)).g, texture2D(uNoise, vec2(p.x * 0.5 - p.y * 0.86, p.y * 0.5 + p.x * 0.86) * vec2(0.13, 0.62)).g, smoothstep(0.35, 0.65, texture2D(uNoise, p * 0.021).r));
float slope = 1.0 - vUp.y;
float height = world.y;
gSheen = 0.0;

vec3 grass = meadow(p, vSplatA.z, vSplatA.y);
float grit = texture2D(uNoise, p * 1.37).g;
grass *= 0.7 + 0.34 * stroke + 0.12 * fine.g + 0.1 * grit;
float litter = vSplatA.z * smoothstep(0.5, 0.72, fine.r);
grass = mix(grass, uSoil * 0.95, litter * 0.5);
grass = mix(grass, uSoil * 1.05, vSplatA.y * smoothstep(0.52, 0.7, broad.g) * 0.55);

vec3 sand = mix(vec3(0.78, 0.62, 0.38), vec3(0.93, 0.80, 0.56), broad.r);
sand *= 0.9 + 0.18 * texture2D(uNoise, p * vec2(0.25, 0.9)).g;
sand = mix(sand * 0.62, sand, smoothstep(0.0, 0.15, height + (fine.r - 0.5) * 0.05));

vec3 facing = abs(vUp) + 0.0001;
facing *= facing * facing;
facing /= facing.x + facing.y + facing.z;
vec4 grain = fine * facing.y;
vec4 crag = texture2D(uNoise, p * 0.055) * facing.y;
if (slope > 0.02) {
  grain += texture2D(uNoise, world.zy * 0.31) * facing.x + texture2D(uNoise, world.xy * 0.31) * facing.z;
  crag += texture2D(uNoise, world.zy * vec2(0.05, 0.085)) * facing.x + texture2D(uNoise, world.xy * vec2(0.05, 0.085)) * facing.z;
} else {
  grain /= facing.y;
  crag /= facing.y;
}
float strata = 0.5 + 0.5 * sin(height * 7.0 + broad.r * 7.0 + grain.r * 2.0);
vec3 rock = mix(vec3(0.27, 0.25, 0.26), vec3(0.58, 0.52, 0.45), smoothstep(0.2, 0.8, grain.g * 0.6 + strata * (0.2 + 0.25 * slope) + crag.b * 0.2));
rock *= (0.74 + 0.42 * crag.b) * mix(0.5, 1.0, smoothstep(0.06, 0.3, crag.a)) * (0.86 + 0.26 * grain.r);
rock = mix(rock, vec3(0.42, 0.45, 0.27), smoothstep(0.5, 0.75, broad.g) * smoothstep(0.75, 0.97, vUp.y) * 0.6);

vec3 dirt = mix(uSoil * 1.15, vec3(0.60, 0.44, 0.28), 0.45 + 0.4 * broad.r) * (0.76 + 0.24 * fine.g + 0.24 * grit);
float pebble = texture2D(uNoise, p * 0.62 + 0.3).a;
dirt = mix(dirt, vec3(0.68, 0.60, 0.50), smoothstep(0.42, 0.6, pebble) * step(0.72, texture2D(uNoise, p * 0.62 + 0.3).b) * 0.8);

float sandMask = smoothstep(0.35, 0.62, vSplatA.x + (fine.r - 0.5) * 0.45);
sandMask = max(sandMask, 1.0 - smoothstep(0.14, 0.27, height + (fine.r - 0.5) * 0.14));
float rockMask = smoothstep(0.38, 0.62, vSplatA.w + (broad.g - 0.5) * 0.7 + slope * 0.5);
rockMask = max(rockMask, smoothstep(0.3, 0.45, slope + (grain.g - 0.5) * 0.24) * smoothstep(0.1, 0.4, height));

vec3 color = mix(grass, rock, rockMask);
color = mix(color, sand, sandMask * (1.0 - rockMask * 0.7));
float worn = smoothstep(0.35, 0.8, vSplatB.y + (fine.r - 0.5) * 0.5);
color = mix(color, dirt, worn * 0.75);
float yard = smoothstep(0.45, 0.8, vSplatB.z + (fine.r - 0.5) * 0.45);
color = mix(color, dirt * 0.96, yard * 0.9);

float path = vSplatB.x + (fine.r - 0.5) * 0.22 + (broad.g - 0.5) * 0.12;
float pathMask = smoothstep(0.2, 0.42, path);
vec3 trail = dirt * (0.92 + 0.2 * stroke);
vec4 cobble = texture2D(uNoise, p * 0.2);
float stoneCore = smoothstep(0.12, 0.34, cobble.a);
vec3 stone = mix(vec3(0.46, 0.41, 0.36), vec3(0.74, 0.67, 0.56), cobble.b);
float paved = smoothstep(0.62, 0.8, path) * smoothstep(0.3, 0.5, texture2D(uNoise, p * 0.045 + 0.6).g + 0.12);
trail = mix(trail, mix(dirt * 0.62, stone, stoneCore), paved);
color = mix(color, trail, pathMask);

gBump = vec2(texture2D(uNoise, (p + vec2(0.08, 0.0)) * 0.31).g - fine.g, texture2D(uNoise, (p + vec2(0.0, 0.08)) * 0.31).g - fine.g);
gBump *= mix(1.5 - rockMask * 1.1, 0.6, pathMask);

if (height < 0.0) {
  float web = min(texture2D(uNoise, p * 0.09 + uTime * 0.012).a, texture2D(uNoise, p * 0.11 - uTime * 0.015 + 0.4).a);
  float caustic = pow(1.0 - smoothstep(0.0, 0.32, web), 2.0) * 0.22;
  color = mix(color, vec3(0.42, 0.47, 0.33), smoothstep(0.0, -1.1, height) * 0.75);
  color += vec3(0.9, 1.0, 0.8) * caustic * 1.6 * smoothstep(-1.4, -0.12, height) * (1.0 - uNight);
}

float puddle = uWet * smoothstep(0.6, 0.68, fine.r * 0.45 + broad.r * 0.55 + pathMask * 0.06) * smoothstep(0.12, 0.04, slope) * step(0.05, height);
color *= mix(1.0, 0.66, uWet * smoothstep(0.0, 0.1, height));
color = mix(color, color * 0.55, puddle);
gSheen = puddle;

float cover = uSnow * 1.5 - (1.0 - broad.r) * 0.55 - fine.g * 0.2 - slope * 1.6 - pathMask * 0.35;
float snow = smoothstep(0.02, 0.3, cover) * smoothstep(0.02, 0.14, height);
color = mix(color, mix(vec3(0.82, 0.88, 0.98), vec3(0.97, 0.97, 0.99), broad.g), snow);
gBump *= 1.0 - snow * 0.7;
color = overlay(color, p);
diffuseColor.rgb = color;
`;

const fragmentNormal = `
normal = normalize(normal - (viewMatrix * vec4(gBump.x, 0.0, gBump.y, 0.0)).xyz * (1.0 - gSheen));
`;

const fragmentLight = `
vec3 sight = normalize(vViewPosition);
float grazing = pow(1.0 - max(dot(normal, sight), 0.0), 3.0);
outgoingLight = mix(outgoingLight, fogColor * 0.85, gSheen * (0.16 + 0.68 * grazing) + uWet * 0.22 * grazing);
`;

const CHUNK = 48;

export function chunkIndex(count, cx, cy, stride, sides) {
  const x0 = cx * CHUNK;
  const y0 = cy * CHUNK;
  const x1 = Math.min(count - 1, x0 + CHUNK);
  const y1 = Math.min(count - 1, y0 + CHUNK);
  const snap = (v, from, to, step) => (v === to ? v : from + Math.floor((v - from) / step) * step);
  const at = (x, y) => {
    if (y === y0 && sides[0] > stride) x = snap(x, x0, x1, sides[0]);
    else if (y === y1 && sides[1] > stride) x = snap(x, x0, x1, sides[1]);
    if (x === x0 && sides[2] > stride) y = snap(y, y0, y1, sides[2]);
    else if (x === x1 && sides[3] > stride) y = snap(y, y0, y1, sides[3]);
    return y * count + x;
  };
  const index = [];
  const add = (a, b, c) => a !== b && b !== c && a !== c && index.push(a, b, c);
  for (let y = y0; y < y1; y += stride) {
    for (let x = x0; x < x1; x += stride) {
      const right = Math.min(x1, x + stride);
      const below = Math.min(y1, y + stride);
      const [a, b, c, d] = [at(x, y), at(right, y), at(x, below), at(right, below)];
      if (((x - x0) / stride + (y - y0) / stride) % 2) {
        add(a, c, b);
        add(b, c, d);
      } else {
        add(a, c, d);
        add(a, d, b);
      }
    }
  }
  return new Uint32Array(index);
}

export function createTerrain(field) {
  const n = field.count;
  const attributes = {};
  const position = new Float32Array(n * n * 3);
  for (let iy = 0; iy < n; iy++) {
    for (let ix = 0; ix < n; ix++) {
      const o = (iy * n + ix) * 3;
      position[o] = field.axis[ix];
      position[o + 1] = field.heights[iy * n + ix];
      position[o + 2] = field.axis[iy];
    }
  }
  attributes.position = new BufferAttribute(position, 3);
  attributes.normal = new BufferAttribute(field.normals, 3);
  attributes.aSplatA = new BufferAttribute(field.splatA, 4, true);
  attributes.aSplatB = new BufferAttribute(field.splatB, 4, true);

  const material = enhance(new MeshLambertMaterial(), {
    key: "terrain",
    uniforms: ground,
    vertexPars,
    vertexBegin,
    fragmentPars,
    fragmentColor,
    fragmentNormal,
    fragmentLight,
  });
  const mesh = new Group();
  const cells = Math.ceil((n - 1) / CHUNK);
  const chunks = [];
  for (let cy = 0; cy < cells; cy++) {
    for (let cx = 0; cx < cells; cx++) {
      const geometry = new BufferGeometry();
      for (const [name, attribute] of Object.entries(attributes)) geometry.setAttribute(name, attribute);
      const piece = new Mesh(geometry, material);
      piece.receiveShadow = true;
      piece.matrixAutoUpdate = false;
      const box = new Box3();
      const chunk = { cx, cy, piece, box, stride: 0, key: "", cache: new Map() };
      chunk.measure = () => {
        const [x0, y0] = [cx * CHUNK, cy * CHUNK];
        const [x1, y1] = [Math.min(n - 1, x0 + CHUNK), Math.min(n - 1, y0 + CHUNK)];
        let low = Infinity;
        let high = -Infinity;
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            low = Math.min(low, field.heights[y * n + x]);
            high = Math.max(high, field.heights[y * n + x]);
          }
        }
        box.min.set(field.axis[x0], low, field.axis[y0]);
        box.max.set(field.axis[x1], high, field.axis[y1]);
        geometry.boundingSphere = box.getBoundingSphere(new Sphere());
      };
      chunk.measure();
      chunks.push(chunk);
      mesh.add(piece);
    }
  }

  let spans = [26, 62];
  const update = (camera) => {
    for (const chunk of chunks) {
      const gap = chunk.box.distanceToPoint(camera.position);
      chunk.stride = gap < spans[0] ? 1 : gap < spans[1] ? 2 : 4;
    }
    const strideAt = (cx, cy) => (cx < 0 || cy < 0 || cx >= cells || cy >= cells ? 1 : chunks[cy * cells + cx].stride);
    for (const chunk of chunks) {
      const { cx, cy, stride, cache, piece } = chunk;
      const sides = [strideAt(cx, cy - 1), strideAt(cx, cy + 1), strideAt(cx - 1, cy), strideAt(cx + 1, cy)].map((s) => Math.max(s, stride));
      const key = `${stride}/${sides}`;
      if (chunk.key === key) continue;
      chunk.key = key;
      if (!cache.has(key)) cache.set(key, new BufferAttribute(chunkIndex(n, cx, cy, stride, sides), 1));
      piece.geometry.setIndex(cache.get(key));
    }
  };
  update({ position: new Vector3(field.size / 2, 20, field.size / 2) });

  field.onChange(({ x0, y0, x1, y1 }) => {
    for (let i = 0; i < field.heights.length; i++) position[i * 3 + 1] = field.heights[i];
    for (const attribute of Object.values(attributes)) attribute.needsUpdate = true;
    for (const chunk of chunks) if (chunk.box.min.x <= x1 && chunk.box.max.x >= x0 && chunk.box.min.z <= y1 && chunk.box.max.z >= y0) chunk.measure();
  });

  return {
    mesh,
    update,
    setDetail(near, middle) {
      spans = [near, middle];
    },
    dispose() {
      for (const { piece } of chunks) piece.geometry.dispose();
      material.dispose();
    },
  };
}
