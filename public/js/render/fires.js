import { AdditiveBlending, Color, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, PointLight, ShaderMaterial } from "three";
import { airUniforms, env, envGlsl } from "./env.js";
import { hash2 } from "./noise.js";

const billboard = `
#include <common>
#include <fog_pars_vertex>
${envGlsl}
attribute vec4 aOrigin;
attribute vec4 aNature;
varying vec2 vUv;
varying vec4 vNature;
varying float vAge;
`;

const flameVertex = `
${billboard}
void main() {
  vUv = uv;
  vNature = aNature;
  vAge = 0.0;
  float s = aOrigin.w;
  vec4 mvPosition = viewMatrix * vec4(aOrigin.xyz + vec3(0.0, s * 0.42, 0.0), 1.0);
  float lean = (gust(aOrigin.xz) - 0.4) * uWind.z * 0.35;
  mvPosition.xy += vec2(position.x * s * 0.8 + lean * uv.y * uv.y * s, position.y * s * 1.05);
  mvPosition.z += 0.1 * s;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const flameFragment = `
#include <common>
#include <fog_pars_fragment>
${envGlsl}
varying vec2 vUv;
varying vec4 vNature;
void main() {
  vec2 p = vec2(vUv.x * 2.0 - 1.0, vUv.y);
  float t = uTime * 1.1 + vNature.x * 9.0;
  float n = texture2D(uNoise, vec2(p.x * 0.16 + vNature.x, p.y * 0.17 - t * 0.33)).g;
  float m = texture2D(uNoise, vec2(p.x * 0.31 - vNature.x, p.y * 0.29 - t * 0.62)).g;
  p.x += (n - 0.5) * 0.85 * p.y;
  float body = 1.0 - abs(p.x) / max(0.02, 0.62 * pow(1.0 - p.y, 0.72) * smoothstep(-0.12, 0.2, p.y));
  float heat = body * 1.15 + (m - 0.62) * 1.5 - p.y * 0.55 + 0.1;
  float alpha = smoothstep(0.02, 0.32, heat);
  vec3 color = mix(vec3(1.5, 0.22, 0.02), vec3(3.2, 1.25, 0.2), smoothstep(0.1, 0.55, heat));
  color = mix(color, vec3(4.2, 3.1, 1.3), smoothstep(0.55, 1.05, heat));
  gl_FragColor = vec4(color, alpha * 0.7);
}
`;

const smokeVertex = `
${billboard}
void main() {
  float life = 5.5 + aNature.y * 2.0;
  float age = fract(uTime / life + aNature.x);
  float seed = aNature.y * 6.283 + floor(uTime / life + aNature.x) * 1.7;
  float s = aOrigin.w * (0.12 + age * 0.62);
  vec3 p = aOrigin.xyz;
  p.y += age * (1.9 + aNature.y * 0.6) * (1.15 - uWind.z * 0.35) * (0.5 + 0.5 * aOrigin.w);
  p.xz += uWind.xy * age * age * (0.7 + uWind.z * 3.4);
  p.x += sin(seed + age * 4.0) * 0.12 * age;
  p.z += cos(seed * 1.3 + age * 3.4) * 0.12 * age;
  vAge = age;
  vNature = aNature;
  float a = seed + age * 1.1;
  vUv = uv;
  vec4 mvPosition = viewMatrix * vec4(p, 1.0);
  mvPosition.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * s;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const smokeFragment = `
#include <common>
#include <fog_pars_fragment>
${envGlsl}
uniform vec3 uSunColor;
uniform vec3 uSkyLow;
varying vec2 vUv;
varying vec4 vNature;
varying float vAge;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float n = texture2D(uNoise, vUv * 0.11 + vNature.xy).g;
  float shape = smoothstep(1.0, 0.1, length(p) + (n - 0.5) * 0.9);
  float soot = step(1.0, vNature.w - 0.1);
  float alpha = shape * smoothstep(0.0, 0.12, vAge) * pow(1.0 - vAge, 1.6) * min(0.4 * vNature.z, 0.72);
  vec3 light = uSkyLow * 0.62 + uSunColor * 0.13 * (0.6 + 0.4 * p.y);
  vec3 color = light * mix(0.55, 1.0, n) * vec3(0.98, 0.96, 0.95);
  color *= mix(1.0, 0.24 + vAge * 0.35, soot);
  color += vec3(1.0, 0.42, 0.12) * max(uNight, soot * 0.5) * (1.0 - vAge) * (1.0 - vAge) * vNature.w * 0.5;
  gl_FragColor = vec4(color, alpha);
  #include <fog_fragment>
}
`;

const haloVertex = `
${billboard}
void main() {
  vUv = uv;
  vNature = aNature;
  vec4 mvPosition = viewMatrix * vec4(aOrigin.xyz, 1.0);
  float s = aOrigin.w * (0.9 + 0.1 * sin(uTime * 6.0 + aNature.x * 40.0));
  mvPosition.xy += position.xy * s;
  mvPosition.z += 0.16;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const haloFragment = `
#include <common>
#include <fog_pars_fragment>
${envGlsl}
varying vec2 vUv;
varying vec4 vNature;
void main() {
  float d = length(vUv * 2.0 - 1.0);
  float glow = pow(max(0.0, 1.0 - d), 2.6);
  gl_FragColor = vec4(vec3(1.0, 0.52, 0.17) * glow * vNature.z * max(uNight, vNature.w), 1.0);
}
`;

function layer(vertexShader, fragmentShader, options) {
  const plane = new PlaneGeometry(1, 1);
  const material = new ShaderMaterial({ vertexShader, fragmentShader, uniforms: { ...env, ...airUniforms() }, transparent: true, depthWrite: false, fog: true, ...options });
  const mesh = new Mesh(new InstancedBufferGeometry(), material);
  mesh.frustumCulled = false;
  return {
    mesh,
    set(rows) {
      mesh.geometry.dispose();
      const geometry = new InstancedBufferGeometry();
      geometry.setIndex(plane.index);
      geometry.setAttribute("position", plane.attributes.position);
      geometry.setAttribute("uv", plane.attributes.uv);
      geometry.setAttribute("aOrigin", new InstancedBufferAttribute(new Float32Array(rows.flatMap((r) => r.origin)), 4));
      geometry.setAttribute("aNature", new InstancedBufferAttribute(new Float32Array(rows.flatMap((r) => r.nature)), 4));
      geometry.instanceCount = rows.length;
      mesh.geometry = geometry;
      mesh.visible = rows.length > 0;
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
      plane.dispose();
    },
  };
}

const POOL = { high: 6, medium: 4, low: 2 };

export function createFires(scene) {
  const group = new Group();
  const flames = layer(flameVertex, flameFragment, { blending: AdditiveBlending });
  const smoke = layer(smokeVertex, smokeFragment, {});
  const halos = layer(haloVertex, haloFragment, { blending: AdditiveBlending });
  flames.mesh.renderOrder = 4;
  smoke.mesh.renderOrder = 5;
  halos.mesh.renderOrder = 6;
  group.add(flames.mesh, smoke.mesh, halos.mesh);
  scene.add(group);
  let sources = [];
  let lights = [];
  const warm = new Color("#ff8a3c");
  const amber = new Color("#ffb25e");

  return {
    get sources() {
      return sources;
    },
    setQuality(quality) {
      for (const light of lights) scene.remove(light);
      lights = Array.from({ length: POOL[quality] }, () => {
        const light = new PointLight("#ff9a4a", 0, 8, 1.6);
        scene.add(light);
        return light;
      });
    },
    setEmitters({ fires, chimneys, lamps }) {
      flames.set(
        fires.flatMap((f, i) =>
          [0, 1].map((k) => ({ origin: [f.x + (k ? 0.05 : 0) * f.power, f.y, f.z + (k ? 0.06 : 0) * f.power, f.power * (k ? 0.62 : 0.85)], nature: [hash2(i * 7 + k, 3), k, 0, 0] })),
        ),
      );
      smoke.set(
        chimneys.flatMap((c, i) =>
          Array.from({ length: 9 }, (_, k) => ({ origin: [c.x, c.y, c.z, c.power], nature: [k / 9 + hash2(i, 5), hash2(i * 13, k), c.power, c.glow ?? 0] })),
        ),
      );
      halos.set([
        ...fires.map((f, i) => ({ origin: [f.x, f.y + 0.3 * f.power, f.z, 2.6 * f.power], nature: [hash2(i, 9), 0, 0.42, 0.25] })),
        ...lamps.map((l, i) => ({ origin: [l.x, l.y, l.z, 1.25], nature: [hash2(i, 11), 0, 0.62, 0] })),
      ]);
      sources = [
        ...fires.map((f) => ({ x: f.x, y: f.y + 0.55 * f.power, z: f.z, power: 9 * f.power, reach: 9 * Math.sqrt(f.power) + 1, color: warm, always: 0.35 })),
        ...lamps.filter((l) => l.primary).map((l) => ({ x: l.x, y: l.y, z: l.z, power: 2.6, reach: 5, color: amber, always: 0 })),
      ];
    },
    update(focus, night, time) {
      const ranked = sources
        .map((s) => ({ s, score: (s.power + 2) / (4 + (s.x - focus.x) ** 2 + (s.z - focus.z) ** 2) }))
        .sort((a, b) => b.score - a.score);
      lights.forEach((light, i) => {
        const entry = ranked[i];
        const goal = entry ? entry.s.power * Math.max(night, entry.s.always) : 0;
        if (!entry || goal < 0.02) {
          light.intensity = 0;
          return;
        }
        const { s } = entry;
        light.position.set(s.x, s.y, s.z);
        const flicker = 0.86 + 0.09 * Math.sin(time * 11 + i * 3) + 0.05 * Math.sin(time * 23.7 + i);
        light.color.copy(s.color);
        light.distance = s.reach;
        light.intensity = goal * flicker;
      });
    },
    dispose() {
      for (const l of [flames, smoke, halos]) l.dispose();
      for (const light of lights) scene.remove(light);
      scene.remove(group);
    },
  };
}
