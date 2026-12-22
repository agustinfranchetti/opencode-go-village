import { DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial } from "three";
import { createRng } from "/shared/rng.js";
import { env, envGlsl } from "./env.js";
import { damp } from "./noise.js";

const vertexShader = `
${envGlsl}
attribute vec4 aDrop;
uniform vec4 uKind;
uniform vec3 uCenter;
varying vec2 vUv;
varying float vFade;
void main() {
  float extent = uKind.z;
  float fall = mix(15.0, 1.7, uKind.y) * (0.85 + aDrop.w * 0.3);
  vec3 p = aDrop.xyz * extent;
  p.y -= uTime * fall;
  p.xz += uWind.xy * uTime * (0.6 + uWind.z * 2.6) * mix(1.6, 1.0, uKind.y);
  p.x += uKind.y * sin(uTime * 1.3 + aDrop.w * 40.0) * 0.4;
  p.z += uKind.y * cos(uTime * 1.1 + aDrop.w * 70.0) * 0.4;
  p = mod(p - uCenter + extent * 0.5, extent) - extent * 0.5;
  vec3 world = p + uCenter;
  vec3 velocity = normalize(vec3(uWind.x * uWind.z * 3.5, -fall, uWind.y * uWind.z * 3.5));
  vec3 toEye = normalize(cameraPosition - world);
  vec3 side = normalize(cross(velocity, toEye));
  float scale = extent / 26.0;
  vec3 rain = side * position.x * 0.026 * scale - velocity * position.y * 0.62 * scale;
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 flake = (right * position.x + up * position.y) * (0.05 + aDrop.w * 0.05) * scale;
  world += mix(rain, flake, uKind.y);
  float near = distance(world, cameraPosition);
  vFade = step(aDrop.w * 0.999, uKind.x) * smoothstep(0.4, 1.6, near) * (1.0 - smoothstep(extent * 0.36, extent * 0.5, length(p)));
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const fragmentShader = `
${envGlsl}
uniform vec4 uKind;
uniform vec3 uSkyLow;
varying vec2 vUv;
varying float vFade;
void main() {
  float d = length(vUv * 2.0 - 1.0);
  float streak = (1.0 - abs(vUv.x * 2.0 - 1.0)) * smoothstep(0.0, 0.5, vUv.y) * (1.0 - vUv.y) * 1.5;
  float flake = smoothstep(1.0, 0.25, d);
  float alpha = mix(streak * 0.62, flake * 0.95, uKind.y) * vFade;
  if (alpha < 0.004) discard;
  vec3 color = mix(uSkyLow * 1.7 + 0.22, uSkyLow * 0.8 + 0.55, uKind.y);
  gl_FragColor = vec4(color, alpha);
}
`;

const COUNT = { high: 9000, medium: 5000, low: 2200 };

export function createWeather(scene) {
  const plane = new PlaneGeometry(1, 1);
  const geometry = new InstancedBufferGeometry();
  geometry.setIndex(plane.index);
  geometry.setAttribute("position", plane.attributes.position);
  geometry.setAttribute("uv", plane.attributes.uv);
  const rng = createRng(77);
  geometry.setAttribute("aDrop", new InstancedBufferAttribute(Float32Array.from({ length: COUNT.high * 4 }, () => rng.next()), 4));
  const uniforms = { ...env, uKind: { value: { x: 0, y: 0, z: 26, w: 0 } }, uCenter: { value: { x: 0, y: 0, z: 0 } } };
  const mesh = new Mesh(geometry, new ShaderMaterial({ vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false, side: DoubleSide }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 9;
  scene.add(mesh);
  let shown = 0;
  return {
    setQuality(quality) {
      geometry.instanceCount = COUNT[quality];
    },
    update(dt, { weather, camera, focus }) {
      const goal = { rain: 0.75, storm: 1, snow: 1 }[weather] ?? 0;
      const kind = uniforms.uKind.value;
      const snowing = weather === "snow" ? 1 : 0;
      if (goal > 0 && kind.y !== snowing && shown > 0.05) shown = damp(shown, 0, 5, dt);
      else {
        if (goal > 0) kind.y = snowing;
        shown = damp(shown, goal, 1.1, dt);
      }
      kind.x = shown;
      const away = camera.position.distanceTo(focus);
      kind.z = 24 + Math.min(60, away * 0.75);
      const reach = Math.min(kind.z * 0.32, away * 0.6);
      const c = uniforms.uCenter.value;
      const direction = { x: focus.x - camera.position.x, y: focus.y - camera.position.y, z: focus.z - camera.position.z };
      c.x = camera.position.x + (direction.x / (away || 1)) * reach;
      c.y = camera.position.y + (direction.y / (away || 1)) * reach;
      c.z = camera.position.z + (direction.z / (away || 1)) * reach;
      mesh.visible = shown > 0.01;
    },
    dispose() {
      scene.remove(mesh);
      geometry.dispose();
      plane.dispose();
      mesh.material.dispose();
    },
  };
}
