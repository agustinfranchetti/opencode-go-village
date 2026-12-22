import { BufferAttribute, BufferGeometry, Mesh, MeshLambertMaterial } from "three";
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
float swirl = texture2D(uNoise, p * 0.011).r * 6.28;
vec2 along = mat2(cos(swirl), sin(swirl), -sin(swirl), cos(swirl)) * p;
float stroke = texture2D(uNoise, along * vec2(0.13, 0.75)).g;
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

float strata = 0.5 + 0.5 * sin(height * 9.0 + broad.r * 7.0);
vec3 rock = mix(vec3(0.33, 0.31, 0.32), vec3(0.62, 0.57, 0.50), smoothstep(0.25, 0.8, fine.g * 0.65 + strata * 0.35));
rock = mix(rock, vec3(0.42, 0.45, 0.27), smoothstep(0.55, 0.75, broad.g) * vUp.y * 0.6);

vec3 dirt = mix(uSoil * 1.15, vec3(0.60, 0.44, 0.28), 0.45 + 0.4 * broad.r) * (0.76 + 0.24 * fine.g + 0.24 * grit);
float pebble = texture2D(uNoise, p * 0.62 + 0.3).a;
dirt = mix(dirt, vec3(0.68, 0.60, 0.50), smoothstep(0.42, 0.6, pebble) * step(0.72, texture2D(uNoise, p * 0.62 + 0.3).b) * 0.8);

float sandMask = smoothstep(0.35, 0.62, vSplatA.x + (fine.r - 0.5) * 0.45);
sandMask = max(sandMask, 1.0 - smoothstep(0.14, 0.27, height + (fine.r - 0.5) * 0.14));
float rockMask = smoothstep(0.38, 0.62, vSplatA.w + (broad.g - 0.5) * 0.7 + slope * 0.5);
rockMask = max(rockMask, smoothstep(0.3, 0.45, slope + (fine.g - 0.5) * 0.2) * smoothstep(0.1, 0.4, height));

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
gBump *= mix(1.5 + rockMask * 2.4, 0.6, pathMask);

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
outgoingLight = mix(outgoingLight, fogColor * 0.72, gSheen * (0.1 + 0.5 * grazing));
`;

export function createTerrain(field) {
  const n = field.count;
  const geometry = new BufferGeometry();
  const position = new Float32Array(n * n * 3);
  for (let iy = 0; iy < n; iy++) {
    for (let ix = 0; ix < n; ix++) {
      const o = (iy * n + ix) * 3;
      position[o] = field.axis[ix];
      position[o + 1] = field.heights[iy * n + ix];
      position[o + 2] = field.axis[iy];
    }
  }
  geometry.setAttribute("position", new BufferAttribute(position, 3));
  geometry.setAttribute("normal", new BufferAttribute(field.normals, 3));
  geometry.setAttribute("aSplatA", new BufferAttribute(field.splatA, 4, true));
  geometry.setAttribute("aSplatB", new BufferAttribute(field.splatB, 4, true));

  const setDetail = (stride) => {
    const index = [];
    for (let iy = 0; iy + stride < n; iy += stride) {
      for (let ix = 0; ix + stride < n; ix += stride) {
        const a = iy * n + ix;
        const b = a + stride;
        const c = a + stride * n;
        const d = c + stride;
        if ((ix / stride + iy / stride) % 2) index.push(a, c, b, b, c, d);
        else index.push(a, c, d, a, d, b);
      }
    }
    geometry.setIndex(new BufferAttribute(new Uint32Array(index), 1));
  };
  setDetail(1);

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
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;

  field.onChange(() => {
    for (let i = 0; i < field.heights.length; i++) position[i * 3 + 1] = field.heights[i];
    for (const name of ["position", "normal", "aSplatA", "aSplatB"]) geometry.attributes[name].needsUpdate = true;
  });

  return {
    mesh,
    setDetail,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
