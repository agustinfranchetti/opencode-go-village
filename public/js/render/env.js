import { Color, ShaderChunk, ShaderLib, UniformsLib, Vector3, Vector4 } from "three";
import { createNoiseTexture } from "./noise.js";

const plain3 = () => ({ x: 0, y: 1, z: 0 });
const plain4 = () => ({ x: 0, y: 0, z: 0, w: 0 });

export const atmosphere = {
  fogSun: { value: plain3() },
  fogGlow: { value: plain3() },
  fogCloud: { value: plain4() },
  fogAir: { value: plain4() },
};

export const env = {
  uTime: { value: 0 },
  uNoise: { value: createNoiseTexture() },
  uWind: { value: new Vector4(0.8, 0.6, 0.4, 0) },
  uSnow: { value: 0 },
  uWet: { value: 0 },
  uNight: { value: 0 },
  uSunDir: { value: new Vector3(0, 1, 0) },
  uSunColor: { value: new Color(1, 1, 1) },
  uSkyTop: { value: new Color(0.2, 0.4, 0.8) },
  uSkyLow: { value: new Color(0.7, 0.8, 0.9) },
  uBrush: { value: new Vector4(0, 0, 1, 0) },
  uBrushColor: { value: new Color("#ffd27a") },
  uRing: { value: new Vector4(0, 0, 0.6, 0) },
  uRingColor: { value: new Color("#fff1c4") },
  uPlot: { value: new Vector4(0, 0, 1, 1) },
  uPlotColor: { value: new Vector4(0, 1, 0, 0) },
  uFocus: { value: new Vector3() },
  uSight: { value: new Vector3(1.1, 0, 0) },
  uPushers: { value: Array.from({ length: 8 }, () => new Vector3(0, -99, 0)) },
};

export const envGlsl = `
uniform float uTime;
uniform sampler2D uNoise;
uniform vec4 uWind;
uniform float uSnow;
uniform float uWet;
uniform float uNight;
uniform vec3 uFocus;
uniform vec3 uSight;
float standsAside(vec2 root) {
  if (uSight.y <= 0.0) return 1.0;
  vec2 line = uFocus.xz - cameraPosition.xz;
  float along = clamp(dot(root - cameraPosition.xz, line) / max(dot(line, line), 0.01), -0.1, 1.0);
  float aside = distance(root, cameraPosition.xz + line * along);
  return mix(1.0, smoothstep(0.95, 1.5, aside / max(1.0, uSight.y * 0.5)), step(along, 0.93) * min(uSight.y, 1.0)) * mix(1.0, smoothstep(1.3, 2.3, distance(root, cameraPosition.xz)), min(uSight.y, 1.0));
}
float gust(vec2 p) {
  vec2 q = p * 0.021 - uWind.xy * uTime * 0.045;
  return texture2D(uNoise, q).r * 0.75 + texture2D(uNoise, q * 3.7 + 0.3).r * 0.25;
}
`;

export const overlayGlsl = `
uniform vec4 uBrush;
uniform vec3 uBrushColor;
uniform vec4 uRing;
uniform vec3 uRingColor;
uniform vec4 uPlot;
uniform vec4 uPlotColor;
vec3 overlay(vec3 base, vec2 p) {
  if (uBrush.w > 0.001) {
    float d = distance(p, uBrush.xy) / uBrush.z;
    float angle = atan(p.y - uBrush.y, p.x - uBrush.x);
    float rim = smoothstep(0.88, 0.96, d) * (1.0 - smoothstep(0.98, 1.02, d));
    float dash = 0.55 + 0.45 * smoothstep(-0.2, 0.2, sin(angle * floor(6.0 + uBrush.z * 3.0) + uTime * 2.0));
    float fill = (1.0 - smoothstep(0.0, 1.0, d)) * 0.35 + 0.12 * step(d, 1.0);
    base = mix(base, uBrushColor, clamp(rim * dash + fill, 0.0, 1.0) * uBrush.w);
    base += uBrushColor * rim * dash * uBrush.w * 0.8;
  }
  if (uRing.w > 0.001) {
    float d = distance(p, uRing.xy);
    float ring = smoothstep(0.09, 0.03, abs(d - uRing.z - 0.04 * sin(uTime * 3.0)));
    base = mix(base, uRingColor * 1.6, ring * uRing.w);
  }
  if (uPlotColor.w > 0.001) {
    vec2 q = abs(p - uPlot.xy - uPlot.zw * 0.5) - uPlot.zw * 0.5;
    float d = max(q.x, q.y);
    float stripes = smoothstep(0.35, 0.65, fract((p.x + p.y) * 1.6 - uTime * 0.25));
    float inside = 1.0 - smoothstep(-0.02, 0.02, d);
    float edge = 1.0 - smoothstep(0.02, 0.07, abs(d));
    base = mix(base, uPlotColor.rgb, (inside * (0.35 + 0.25 * stripes) + edge * 0.7) * uPlotColor.w);
  }
  return base;
}
`;

const FOG_VERTEX_PARS = `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogWorld;
#endif
`;

const FOG_VERTEX = `
#ifdef USE_FOG
  vFogDepth = -mvPosition.z;
  vFogWorld = (mvPosition.xyz - viewMatrix[3].xyz) * mat3(viewMatrix);
#endif
`;

const FOG_FRAGMENT_PARS = `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogWorld;
  uniform float fogNear;
  uniform float fogFar;
  uniform vec3 fogSun;
  uniform vec3 fogGlow;
  uniform vec4 fogCloud;
  uniform vec4 fogAir;
  vec3 applyAir(vec3 color, vec3 world) {
    vec3 ray = world - cameraPosition;
    float len = length(ray);
    float a = fogAir.y * max(cameraPosition.y, 0.0);
    float b = fogAir.y * max(world.y, 0.0);
    float mean = abs(b - a) < 0.001 ? exp(-a) : (exp(-a) - exp(-b)) / (b - a);
    float amount = 1.0 - exp(-len * fogAir.x * (mean + 0.05));
    float glow = pow(max(dot(ray / max(len, 0.001), fogSun), 0.0), 6.0);
    vec3 air = mix(color, fogColor + fogGlow * glow, amount);
    if (fogAir.z > 0.01 && world.y < 1.3) {
      vec2 q = world.xz * 0.16 + fogAir.w * vec2(6.0, 3.5);
      float drift = 0.55 + 0.25 * sin(q.x + sin(q.y * 1.3) * 1.5) + 0.2 * sin(q.y * 2.1 + sin(q.x * 1.7 + fogAir.w * 9.0) * 1.3);
      float low = smoothstep(1.25, 0.0, world.y + 0.35 - drift * 0.45);
      float mist = (1.0 - 0.85 * smoothstep(28.0, 75.0, len)) * fogAir.z * low * drift * (1.0 - exp(-len * 0.09)) * mix(0.72, 0.22, smoothstep(4.0, 22.0, cameraPosition.y));
      air = mix(air, mix(fogColor, vec3(dot(fogColor, vec3(0.34))), 0.3) * 1.12 + fogGlow * (0.3 + glow), mist);
    }
    return air;
  }
  float cloudShade(vec3 world) {
    vec2 p = world.xz + fogCloud.xy;
    float n = sin(p.x * 0.093 + sin(p.y * 0.061) * 1.7) + sin(p.y * 0.117 + sin(p.x * 0.083 + 1.3) * 1.4);
    n += 0.6 * sin((p.x + p.y) * 0.211 + sin(p.x * 0.17) * 1.2) + 0.35 * sin(p.x * 0.43 - p.y * 0.37);
    return 1.0 - fogCloud.w * smoothstep(-0.5, 1.1, n + fogCloud.z);
  }
#endif
`;

const FOG_FRAGMENT = `
#ifdef USE_FOG
  gl_FragColor.rgb = applyAir(gl_FragColor.rgb, vFogWorld);
#endif
`;

ShaderChunk.fog_pars_vertex = FOG_VERTEX_PARS;
ShaderChunk.fog_vertex = FOG_VERTEX;
ShaderChunk.fog_pars_fragment = FOG_FRAGMENT_PARS;
ShaderChunk.fog_fragment = FOG_FRAGMENT;
ShaderChunk.lights_fragment_begin = ShaderChunk.lights_fragment_begin.replace(
  "getDirectionalLightInfo( directionalLight, directLight );",
  `getDirectionalLightInfo( directionalLight, directLight );
  #ifdef USE_FOG
    directLight.color *= cloudShade(vFogWorld);
  #endif`,
);
Object.assign(UniformsLib.fog, atmosphere);
for (const lib of Object.values(ShaderLib)) if (lib.uniforms?.fogColor) Object.assign(lib.uniforms, atmosphere);

export const airUniforms = () => ({
  fogColor: { value: new Color() },
  fogNear: { value: 40 },
  fogFar: { value: 900 },
  ...atmosphere,
});

const insert = (source, anchor, code, before = false) =>
  source.replace(anchor, before ? `${code}\n${anchor}` : `${anchor}\n${code}`);

export function enhance(material, options) {
  const { key, uniforms = {}, vertexPars = "", vertexNormal = "", vertexBegin = "", vertexProject, vertexEnd = "", fragmentPars = "", fragmentColor = "", fragmentNormal = "", fragmentEmissive = "", fragmentLight = "" } = options;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, env, uniforms);
    let vertex = insert(shader.vertexShader, "#include <common>", envGlsl + vertexPars);
    if (vertexNormal) vertex = insert(vertex, "#include <beginnormal_vertex>", vertexNormal);
    vertex = insert(vertex, "#include <begin_vertex>", vertexBegin);
    if (vertexProject) vertex = vertex.replace("#include <project_vertex>", vertexProject);
    if (vertexEnd) vertex = insert(vertex, "#include <fog_vertex>", vertexEnd);
    shader.vertexShader = vertex;
    let fragment = insert(shader.fragmentShader, "#include <clipping_planes_pars_fragment>", envGlsl + fragmentPars);
    fragment = insert(fragment, "#include <color_fragment>", fragmentColor);
    if (fragmentNormal) fragment = insert(fragment, "#include <normal_fragment_maps>", fragmentNormal);
    if (fragmentEmissive) fragment = insert(fragment, "#include <emissivemap_fragment>", fragmentEmissive);
    if (fragmentLight) fragment = insert(fragment, "#include <opaque_fragment>", fragmentLight, true);
    shader.fragmentShader = fragment;
  };
  material.customProgramCacheKey = () => key;
  return material;
}

export function enhanceDepth(material, { key, uniforms = {}, vertexPars = "", vertexBegin = "", vertexProject, fragmentPars = "", fragmentColor = "" }) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, env, uniforms);
    let vertex = insert(shader.vertexShader, "#include <common>", envGlsl + vertexPars);
    vertex = insert(vertex, "#include <begin_vertex>", vertexBegin);
    if (vertexProject) vertex = vertex.replace("#include <project_vertex>", vertexProject);
    shader.vertexShader = vertex;
    let fragment = insert(shader.fragmentShader, "#include <clipping_planes_pars_fragment>", fragmentPars);
    fragment = insert(fragment, "#include <map_fragment>", fragmentColor);
    shader.fragmentShader = fragment;
  };
  material.customProgramCacheKey = () => key;
  return material;
}

