import { DoubleSide, MeshDepthMaterial, MeshLambertMaterial } from "three";
import { enhance, enhanceDepth } from "./env.js";

const vertexPars = `
attribute vec4 aPart;
attribute vec2 aGrain;
varying vec4 vPart;
varying vec2 vGrain;
varying vec3 vLocal;
varying vec3 vWorldUp;
uniform vec4 uBuild;
uniform vec4 uCrop;
#ifdef INSTANCED_LIFE
attribute vec4 aLife;
varying float vLifeTint;
#endif
`;

const shape = `
#ifdef INSTANCED_LIFE
if (aPart.w > 0.0 && aPart.w > aLife.z) transformed = vec3(0.0, 0.2, 0.0);
float since = uTime - aLife.y;
float shake = since < 1.2 ? sin(since * 34.0) * exp(-since * 4.0) * 0.07 : 0.0;
transformed.x += shake * position.y * 0.6;
vec3 rootWorld = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#ifdef CLEARING
transformed *= smoothstep(uSight.z, uSight.z * 1.35 + 0.01, distance(rootWorld.xz, cameraPosition.xz)) * standsAside(rootWorld.xz);
#endif
transformed.xz += uWind.xy * (gust(rootWorld.xz) - 0.3) * uWind.z * aPart.z * position.y * position.y * 0.03;
#else
float mat0 = aPart.x;
if (mat0 > 8.5 && mat0 < 9.5 && uCrop.x >= 0.0) {
  float sprout = clamp(uCrop.x * 1.25 - aPart.w * 0.25, 0.0, 1.0);
  vec3 soil = vec3(aGrain.x, 0.0, aGrain.y);
  float ripe = 0.12 + 0.88 * sprout;
  transformed = vec3(mix(soil.x, transformed.x, 0.35 + 0.65 * ripe), transformed.y * ripe * step(0.02, uCrop.x), mix(soil.z, transformed.z, 0.35 + 0.65 * ripe));
}
if (uBuild.x < 1.0) {
  float settled = clamp((uBuild.x - aPart.y) / 0.035, 0.0, 1.0);
  transformed.y += (1.0 - settled) * (1.0 - settled) * 0.7;
  if (settled <= 0.0) transformed = vec3(0.0, -3.0, 0.0);
}
if (aPart.z > 0.0) {
  vec3 swayWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
  float wave = sin(uTime * 3.1 + swayWorld.x * 3.0 + swayWorld.z * 2.3) * 0.5 + gust(swayWorld.xz) - 0.4;
  transformed.xz += (vec4(uWind.x, 0.0, uWind.y, 0.0) * modelMatrix).xz * wave * aPart.z * (0.25 + uWind.z);
}
#endif
`;

const vertexBegin = `
${shape}
vPart = aPart;
vGrain = aGrain;
vLocal = position;
#ifdef INSTANCED_LIFE
vLifeTint = aLife.x;
#endif
`;

const vertexEnd = "vWorldUp = transformedNormal * mat3(viewMatrix);";

const fragmentPars = `
varying vec4 vPart;
varying vec2 vGrain;
varying vec3 vLocal;
varying vec3 vWorldUp;
uniform vec4 uBuild;
uniform vec4 uCrop;
uniform vec4 uTintMix;
uniform vec4 uHarm;
#ifdef INSTANCED_LIFE
varying float vLifeTint;
#endif
float gGlow;
float gEmber = 0.0;
`;

const fragmentColor = `
#ifndef INSTANCED_LIFE
if (uHarm.y > 0.004 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) < uHarm.y) discard;
#endif
int kind = int(vPart.x + 0.5);
vec3 paint = diffuseColor.rgb;
vec4 fleck = texture2D(uNoise, vGrain * 0.33);
vec4 coarse = texture2D(uNoise, vFogWorld.xz * 0.21 + vFogWorld.y * 0.17);
float up = vWorldUp.y;
gGlow = 0.0;
if (kind == 1) {
  float grain = texture2D(uNoise, vec2(vGrain.x * 0.16, vGrain.y * 1.9)).g;
  paint *= 0.66 + 0.62 * grain;
  paint = mix(paint, vec3(dot(paint, vec3(0.33))) * vec3(1.05, 1.0, 0.95), 0.22 * coarse.g);
} else if (kind == 2) {
  paint *= 0.88 + 0.2 * fleck.r + 0.06 * fleck.g;
  paint = mix(paint, paint * vec3(0.72, 0.66, 0.56), smoothstep(0.45, 0.05, vLocal.y + (coarse.g - 0.5) * 0.35) * 0.7);
} else if (kind == 3) {
  vec4 block = texture2D(uNoise, vGrain * vec2(0.24, 0.34));
  float seam = smoothstep(0.03, 0.17, block.a);
  paint *= mix(0.5, 0.78 + 0.46 * block.b, seam) * (0.86 + 0.24 * fleck.g);
  paint = mix(paint, vec3(0.30, 0.36, 0.16), smoothstep(0.6, 0.8, coarse.g + max(up, 0.0) * 0.12) * 0.45);
} else if (kind == 4) {
  float straw = texture2D(uNoise, vec2(vGrain.x * 0.22, vGrain.y * 4.3)).g;
  float bundle = texture2D(uNoise, vec2(vGrain.x * 0.09, vGrain.y * 1.1)).g;
  paint *= 0.5 + 0.62 * straw + 0.38 * bundle;
  paint = mix(paint, vec3(dot(paint, vec3(0.34))) * vec3(1.0, 0.96, 0.84), 0.3 + 0.35 * coarse.r);
} else if (kind == 5) {
  paint *= 0.82 + 0.34 * fleck.r;
  paint = mix(paint, vec3(0.33, 0.36, 0.18), smoothstep(0.62, 0.8, coarse.r) * 0.35);
} else if (kind == 7) {
  paint *= 0.9 + 0.16 * texture2D(uNoise, vGrain * 2.2).g;
} else if (kind == 8) {
  paint *= 0.72 + 0.5 * texture2D(uNoise, vFogWorld.xz * 0.6).g;
} else if (kind == 9) {
  if (uCrop.x >= 0.0) {
    vec3 young = vec3(0.24, 0.46, 0.11);
    vec3 ripe = vec3(0.93, 0.66, 0.20);
    paint = mix(young, ripe, smoothstep(0.55, 0.98, uCrop.x + (coarse.r - 0.5) * 0.2)) * (0.5 + 0.75 * smoothstep(0.0, 0.42, vLocal.y)) * (0.85 + 0.3 * vPart.w);
  } else paint *= 0.75 + 0.5 * fleck.g;
} else if (kind == 11) {
  float ridge = texture2D(uNoise, vec2(vGrain.x * 0.28, vGrain.y * 0.9)).g;
  paint *= 0.55 + 0.85 * ridge;
} else if (kind == 6) {
  gGlow = uBuild.y;
  paint *= 0.8 + 0.4 * coarse.r;
} else if (kind == 14) {
  float pane = texture2D(uNoise, vec2(vLocal.x + vLocal.z, vLocal.y) * 0.62).b;
  paint = mix(paint, 0.5 + 0.5 * cos(6.28 * (pane * 1.7 + vec3(0.0, 0.33, 0.67))), 0.65);
  gGlow = uBuild.y * 0.8;
} else if (kind == 10) gGlow = 2.0;
#ifdef INSTANCED_LIFE
paint *= 0.86 + 0.28 * vLifeTint;
#endif
if (kind != 6 && kind != 10 && kind != 14) {
  paint *= mix(1.0, 0.68, uWet * (0.5 + 0.5 * max(up, 0.0)));
  float cover = smoothstep(0.22, 0.6, up + (coarse.g - 0.5) * 0.35) * smoothstep(0.15, 0.55, uSnow * (0.7 + 0.6 * coarse.r));
  paint = mix(paint, vec3(0.93, 0.95, 1.0), cover * 0.96);
}
#ifndef INSTANCED_LIFE
if (uHarm.x > 0.0) {
  float front = coarse.r * 0.5 + fleck.r * 0.3 + (1.0 - clamp(vLocal.y * 0.4, 0.0, 1.0)) * 0.3;
  float edge = uHarm.x * 1.35 - front;
  float soot = smoothstep(-0.12, 0.16, edge);
  paint = mix(paint, vec3(0.035, 0.03, 0.028) * (0.6 + fleck.g), soot * 0.93);
  if (kind == 6 || kind == 14) gGlow *= 1.0 - soot;
  gEmber = uHarm.z * (smoothstep(0.1, 0.0, abs(edge - 0.02)) * 0.9 + 0.55 * smoothstep(0.66, 0.84, texture2D(uNoise, vGrain * 0.9 + uTime * 0.03).g) * soot);
}
#endif
paint = mix(paint, uTintMix.rgb, uTintMix.w);
diffuseColor.rgb = paint;
`;

const fragmentEmissive = `
if (gEmber > 0.0) totalEmissiveRadiance += vec3(2.6, 0.62, 0.09) * gEmber * (0.75 + 0.25 * sin(uTime * 9.0 + vLocal.x * 7.0 + vLocal.y * 5.0));
if (gGlow > 0.0) {
  float flicker = 0.9 + 0.1 * sin(uTime * 7.0 + vLocal.x * 5.0 + vLocal.z * 3.0);
  if (kind == 10) totalEmissiveRadiance += mix(vec3(0.5, 0.08, 0.01), vec3(3.0, 1.0, 0.2), texture2D(uNoise, vLocal.xz * 0.9 + uTime * 0.05).g) * uBuild.z;
  else if (kind == 14) totalEmissiveRadiance += diffuseColor.rgb * gGlow * 1.6;
  else totalEmissiveRadiance += vec3(2.3, 1.12, 0.36) * gGlow * flicker * (0.65 + 0.5 * coarse.g);
}
`;

const fragmentLight = `
if (kind == 6 || kind == 12) {
  vec3 sight = normalize(vViewPosition);
  float shine = pow(1.0 - max(dot(normal, sight), 0.0), 2.0);
  outgoingLight += fogColor * (0.12 + 0.5 * shine) * (1.0 - min(gGlow, 1.0) * 0.8);
}
if (kind == 9 && uCrop.x >= 0.0) {
  float through = pow(max(dot(normalize(vFogWorld - cameraPosition), fogSun), 0.0), 3.0);
  outgoingLight += diffuseColor.rgb * fogGlow * through;
}
`;

export function matteUniforms() {
  return {
    uBuild: { value: { x: 1, y: 0, z: 1, w: 0 } },
    uCrop: { value: { x: -1, y: 0, z: 0, w: 0 } },
    uTintMix: { value: { x: 0, y: 0, z: 0, w: 0 } },
    uHarm: { value: { x: 0, y: 0, z: 0, w: 0 } },
  };
}

export function createMatte({ uniforms = matteUniforms(), instanced = false, side, transparent = false, opacity = 1 } = {}) {
  const material = new MeshLambertMaterial({ vertexColors: true, transparent, opacity });
  if (side) material.side = side;
  if (instanced) material.defines = { INSTANCED_LIFE: "", CLEARING: "" };
  material.userData.uniforms = uniforms;
  return enhance(material, {
    key: `matte-${instanced}`,
    uniforms,
    vertexPars,
    vertexBegin,
    vertexEnd,
    fragmentPars,
    fragmentColor,
    fragmentNormal: "if (kind == 9 && uCrop.x >= 0.0) normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);",
    fragmentEmissive,
    fragmentLight,
  });
}

export function createMatteDepth({ uniforms, instanced = false }) {
  const material = new MeshDepthMaterial({ side: DoubleSide });
  if (instanced) material.defines = { INSTANCED_LIFE: "" };
  return enhanceDepth(material, {
    key: `matte-depth-${instanced}`,
    uniforms,
    vertexPars: vertexPars.replace(/varying [^;]+;\n/g, ""),
    vertexBegin: shape,
  });
}
