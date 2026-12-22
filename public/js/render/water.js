import { BufferAttribute, BufferGeometry, Mesh, ShaderMaterial } from "three";
import { airUniforms, env, envGlsl } from "./env.js";

const vertexShader = `
#include <common>
#include <fog_pars_vertex>
${envGlsl}
uniform vec2 uFieldMap;
uniform sampler2D uHeightMap;
varying vec2 vField;
varying float vSwell;
void main() {
  vec3 transformed = position;
  vField = (position.xz + uFieldMap.x) * uFieldMap.y;
  float bed = texture2D(uHeightMap, vField).r;
  float open = smoothstep(-0.1, -1.4, bed);
  float t = uTime * (0.8 + uWind.z * 0.5);
  float swell = sin(position.x * 0.55 + t) * 0.5 + sin(position.z * 0.72 - t * 1.13 + position.x * 0.21) * 0.5;
  vSwell = swell * open;
  transformed.y += swell * (0.012 + 0.045 * open * (0.5 + uWind.z)) - 0.01;
  vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const fragmentShader = `
#include <common>
#include <fog_pars_fragment>
${envGlsl}
uniform vec2 uFieldMap;
uniform sampler2D uHeightMap;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSkyTop;
uniform vec3 uSkyLow;
varying vec2 vField;
varying float vSwell;

vec2 ripple(vec2 p, float t) {
  float e = 0.012;
  vec2 q1 = p * 0.085 + vec2(t * 0.011, t * 0.007);
  vec2 q2 = p * 0.21 - vec2(t * 0.013, -t * 0.017);
  float c = texture2D(uNoise, q1).g + texture2D(uNoise, q2).g * 0.6;
  float x = texture2D(uNoise, q1 + vec2(e, 0.0)).g + texture2D(uNoise, q2 + vec2(e, 0.0)).g * 0.6;
  float y = texture2D(uNoise, q1 + vec2(0.0, e)).g + texture2D(uNoise, q2 + vec2(0.0, e)).g * 0.6;
  return vec2(c - x, c - y);
}

void main() {
  vec2 p = vFogWorld.xz;
  vec3 toEye = cameraPosition - vFogWorld;
  float range = length(toEye);
  toEye /= range;
  float bed = texture2D(uHeightMap, vField).r;
  float depth = max(0.0, vFogWorld.y - bed);
  vec2 slope = ripple(p, uTime) * (1.15 + uWind.z * 1.6) / (1.0 + range * 0.02 + (1.0 - toEye.y) * 1.2);
  vec3 normal = normalize(vec3(slope.x, 1.0, slope.y));

  float daylight = clamp(dot(uSunColor, vec3(0.33)) * 0.36, 0.0, 1.2);
  vec3 ambient = uSkyLow * 0.55 + uSkyTop * 0.45;
  vec3 shallow = vec3(0.22, 0.62, 0.58);
  vec3 middle = vec3(0.06, 0.36, 0.45);
  vec3 deep = vec3(0.02, 0.15, 0.27);
  float d = 1.0 - exp(-depth * 1.35);
  vec3 body = mix(shallow, middle, smoothstep(0.1, 0.62, d));
  body = mix(body, deep, smoothstep(0.55, 0.98, d));
  body *= ambient * 0.75 + daylight * 0.85 * uSunColor / max(0.001, max(uSunColor.r, max(uSunColor.g, uSunColor.b)));
  body *= 0.9 + 0.22 * texture2D(uNoise, p * 0.028 + uTime * 0.002).r + vSwell * 0.12;

  float facing = max(dot(normal, toEye), 0.0);
  float fresnel = 0.03 + 0.97 * pow(1.0 - facing, 5.0);
  vec3 bounce = reflect(-toEye, normal);
  bounce.y = abs(bounce.y);
  vec3 sky = mix(uSkyLow, uSkyTop, pow(clamp(bounce.y, 0.0, 1.0), 0.6));
  float puffs = texture2D(uNoise, bounce.xz / (bounce.y + 0.25) * 0.11 + p * 0.002 + uTime * 0.0015).r;
  sky = mix(sky, mix(uSkyLow, vec3(1.0) * daylight, 0.6), smoothstep(0.45, 0.85, puffs) * 0.26);
  vec3 color = mix(body, sky, clamp(fresnel * 0.92 + 0.05, 0.0, 1.0));

  vec3 halfway = normalize(uSunDir + toEye);
  float sparkle = pow(max(dot(normal, halfway), 0.0), 420.0);
  float broad = pow(max(dot(normal, halfway), 0.0), 60.0);
  float twinkle = smoothstep(0.55, 0.85, texture2D(uNoise, p * 0.7 + uTime * 0.05).g);
  color += uSunColor * (sparkle * 2.6 + broad * 0.12 + broad * twinkle * 0.8);

  float churn = texture2D(uNoise, p * 0.16 + uTime * 0.018).g;
  float lace = texture2D(uNoise, p * 0.23 - uTime * 0.01).a;
  float wave = fract(depth * 2.7 + uTime * 0.16 + churn * 0.35);
  float bands = smoothstep(0.78, 0.97, wave) * (1.0 - smoothstep(0.05, 0.62, depth));
  float edge = 1.0 - smoothstep(0.015, 0.1 + churn * 0.1, depth);
  float foam = clamp(edge * 0.95 + bands * smoothstep(0.35, 0.6, churn + 0.12) * 0.7, 0.0, 1.0);
  float caps = smoothstep(0.7, 0.86, churn + vSwell * 0.12 + (uWind.z - 0.75) * 0.3) * smoothstep(0.6, 1.4, depth);
  foam = clamp(foam + caps * 0.42 * (1.0 - smoothstep(14.0, 60.0, range)), 0.0, 1.0) * (0.55 + 0.45 * smoothstep(0.04, 0.3, lace));
  color = mix(color, (ambient * 0.55 + daylight * 0.75) * vec3(0.95, 0.98, 0.96), foam * 0.88);

  float freeze = uSnow * (1.0 - smoothstep(0.15, mix(1.15, 5.0, smoothstep(0.55, 0.95, uSnow)), depth)) * step(0.35, uSnow);
  float crack = 1.0 - smoothstep(0.0, 0.09, texture2D(uNoise, p * 0.07).a);
  float ice = smoothstep(0.32, 0.55, freeze + (churn - 0.5) * 0.35);
  color = mix(color, (ambient * 0.7 + daylight * 0.6) * mix(vec3(0.78, 0.88, 0.94), vec3(0.98), crack), ice * 0.85);

  float drops = uWet * smoothstep(0.82, 0.95, texture2D(uNoise, p * 0.9 + floor(uTime * 9.0) * 0.37).g);
  color += ambient * drops * 0.25;

  float alpha = clamp(0.32 + d * 0.95 + fresnel, 0.0, 0.985);
  alpha = max(alpha, max(foam, ice * 0.92));
  alpha *= smoothstep(0.0, 0.03, depth);
  gl_FragColor = vec4(color, alpha);
  #include <fog_fragment>
}
`;

export function createWater(field) {
  const axis = [];
  const near = field.size + 26;
  for (let d = 700; d > 30; d *= 0.55) axis.push(-26 - d);
  for (let v = -26; v <= near; v += 1.25) axis.push(v);
  for (let d = 30; d < 720; d /= 0.55) axis.push(near + d);
  axis.sort((a, b) => a - b);
  const n = axis.length;
  const position = new Float32Array(n * n * 3);
  const index = [];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      position.set([axis[i], 0, axis[j]], (j * n + i) * 3);
      if (i < n - 1 && j < n - 1) {
        const a = j * n + i;
        index.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
      }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(position, 3));
  geometry.setIndex(index);
  const material = new ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { ...env, ...field.uniforms, ...airUniforms() },
    transparent: true,
    fog: true,
  });
  const mesh = new Mesh(geometry, material);
  mesh.renderOrder = 1;
  mesh.frustumCulled = false;
  return {
    mesh,
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
