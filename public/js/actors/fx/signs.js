import * as THREE from "three";
import { clamp } from "../rig/builder.js";

const MODES = { player: 0, rival: 1, ring: 2, scorch: 3, circle: 4 };
const STEPS = 26;

const signVertex = `varying vec2 vPlane; void main() { vPlane = uv * 2.0 - 1.0; vec4 mv = modelViewMatrix * vec4(position, 1.0); mv.xyz *= 0.992; gl_Position = projectionMatrix * mv; }`;

const signFragment = `
varying vec2 vPlane; uniform float uAge; uniform float uMode; uniform vec3 uTint; uniform float uPower; uniform float uSeed;
float band(float r, float at, float w) { return smoothstep(w, 0.0, abs(r - at)); }
float hash1(float n) { return fract(sin(n * 91.345) * 47453.5453); }
void main() {
  float r = length(vPlane); float a = atan(vPlane.y, vPlane.x); float k = uAge;
  if (r > 1.0) discard;
  float fadeOut = 1.0 - smoothstep(0.55, 1.0, k);
  float glow = 0.0;
  if (uMode < 0.5) {
    float open = smoothstep(0.0, 0.28, k);
    float R = 0.66 * open; float t = a + k * 1.2;
    glow += band(r, R, 0.022) * 1.6 + band(r, R * 0.9, 0.01) + band(r, R * 0.42, 0.014);
    float rays = pow(abs(cos(t * 6.0)), 26.0);
    glow += rays * smoothstep(R, R * 1.03, r) * smoothstep(R * 1.45, R * 1.05, r) * 1.5;
    glow += pow(abs(cos(a * 3.0 - k * 2.0)), 40.0) * step(r, R * 0.9) * step(R * 0.42, r) * 0.7;
    float ticks = step(0.86, fract(t * 24.0 / 6.28318)) * band(r, R * 0.95, 0.03);
    glow += ticks + exp(-r * r * 9.0) * (1.0 - k) * 0.8;
  } else if (uMode < 1.5) {
    float open = smoothstep(0.0, 0.25, k); float R = 0.68 * open; float t = a - k * 1.6;
    float thorn = R * (1.0 + 0.16 * pow(abs(sin(t * 3.5)), 6.0) - 0.05 * sin(t * 14.0));
    glow += band(r, thorn, 0.026) * 1.7;
    float slit = band(abs(vPlane.y) + pow(abs(vPlane.x) / max(R, 0.01), 2.0) * R * 0.42, R * 0.42, 0.022) * step(abs(vPlane.x), R);
    glow += slit * 1.3 + exp(-pow(vPlane.x / 0.05, 2.0) - pow(vPlane.y / max(0.001, R * 0.36), 2.0)) * 1.4;
    float crack = smoothstep(0.09, 0.0, abs(sin(a * 5.0 + sin(r * 17.0 + uSeed) * 0.7))) * smoothstep(R * 1.4, R * 0.9, r) * step(R, r);
    glow += crack * 1.1;
  } else if (uMode < 2.5) {
    float front = 1.0 - pow(1.0 - k, 2.2);
    glow = smoothstep(0.16, 0.0, front - r) * step(r, front) * 1.4 + band(r, front, 0.015) + exp(-pow((front - r) * 5.0, 2.0)) * 0.2 * step(r, front);
    fadeOut = pow(1.0 - k, 1.4);
  } else if (uMode < 3.5) {
    float edge = 0.62 + 0.2 * sin(a * 5.0 + uSeed) * sin(a * 3.0 - uSeed) + 0.1 * sin(a * 13.0 + uSeed * 2.0);
    float dark = smoothstep(edge, edge * 0.35, r) * (1.0 - smoothstep(0.7, 1.0, k));
    float ember = smoothstep(0.55, 0.0, r) * smoothstep(0.16, 0.0, k);
    gl_FragColor = vec4(mix(vec3(0.02, 0.016, 0.014), vec3(3.0, 0.9, 0.15), ember), dark * 0.82);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  } else {
    glow = band(r, 0.8, 0.05) * (0.7 + 0.3 * sin(a * 10.0 + k * 20.0)) + (1.0 - r) * 0.25;
  }
  gl_FragColor = vec4(uTint * glow * fadeOut * uPower, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const beamVertex = `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
const beamFragment = `
varying vec2 vUv; varying vec3 vN; varying vec3 vV; uniform float uAge; uniform vec3 uTint; uniform float uPower; uniform float uSeed;
void main() {
  float facing = abs(dot(normalize(vN), normalize(vV)));
  float core = pow(facing, 2.4);
  float stream = 0.6 + 0.4 * sin(vUv.x * 44.0 + sin(vUv.y * 9.0 - uAge * 12.0) * 2.0 + uSeed) * sin(vUv.x * 19.0 - uAge * 7.0);
  float vertical = smoothstep(0.0, 0.03, vUv.y) * pow(1.0 - vUv.y, 1.5);
  float life = smoothstep(0.0, 0.1, uAge) * pow(1.0 - uAge, 1.6);
  gl_FragColor = vec4(uTint * core * stream * vertical * life * uPower, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createSigns(scene, heightAt) {
  const root = new THREE.Group();
  scene.add(root);
  const signs = [];
  const beams = [];

  function material(vertexShader, fragmentShader, options) {
    return new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, vertexShader, fragmentShader,
      uniforms: { uAge: { value: 0 }, uMode: { value: 0 }, uTint: { value: new THREE.Color() }, uPower: { value: 1 }, uSeed: { value: 0 } },
      ...options,
    });
  }

  function lease(list, limit, create) {
    const idle = list.find((entry) => entry.age >= 1);
    if (idle) return idle;
    if (list.length >= limit) return list.reduce((a, b) => (a.age > b.age ? a : b));
    const entry = create();
    list.push(entry);
    root.add(entry.mesh);
    return entry;
  }

  function place(mode, x, z, { radius = 2, seconds = 1.6, color = "#ffd36b", power = 1 } = {}) {
    const dark = mode === "scorch";
    const entry = lease(signs, 18, () => {
      const geometry = new THREE.PlaneGeometry(2, 2, STEPS, STEPS).rotateX(-Math.PI / 2);
      geometry.userData.flat = Float32Array.from(geometry.attributes.position.array);
      const mesh = new THREE.Mesh(geometry, material(signVertex, signFragment, { side: THREE.DoubleSide }));
      mesh.frustumCulled = false;
      return { mesh, age: 1 };
    });
    const { mesh } = entry;
    mesh.material.blending = dark ? THREE.NormalBlending : THREE.AdditiveBlending;
    mesh.renderOrder = dark ? 2 : 5;
    const { array } = mesh.geometry.attributes.position;
    const { flat } = mesh.geometry.userData;
    for (let i = 0; i < array.length; i += 3) {
      const [px, pz] = [x + flat[i] * radius, z + flat[i + 2] * radius];
      array[i] = px;
      array[i + 2] = pz;
      array[i + 1] = Math.max(0, heightAt(px, pz)) + 0.045;
    }
    mesh.geometry.attributes.position.needsUpdate = true;
    const { uniforms } = mesh.material;
    uniforms.uMode.value = MODES[mode] ?? 2;
    uniforms.uTint.value.set(color);
    uniforms.uPower.value = power;
    uniforms.uSeed.value = Math.random() * 9;
    Object.assign(entry, { age: 0, seconds });
  }

  function beam(x, z, { radius = 0.7, height = 22, seconds = 1.5, color = "#ffd36b", power = 1.4 } = {}) {
    const entry = lease(beams, 8, () => {
      const geometry = new THREE.CylinderGeometry(0.75, 1, 1, 32, 1, true).translate(0, 0.5, 0);
      const mesh = new THREE.Mesh(geometry, material(beamVertex, beamFragment, { side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      mesh.frustumCulled = false;
      mesh.renderOrder = 7;
      return { mesh, age: 1 };
    });
    entry.mesh.position.set(x, Math.max(0, heightAt(x, z)) - 0.1, z);
    entry.mesh.scale.set(radius, height, radius);
    const { uniforms } = entry.mesh.material;
    uniforms.uTint.value.set(color);
    uniforms.uPower.value = power;
    uniforms.uSeed.value = Math.random() * 9;
    Object.assign(entry, { age: 0, seconds, radius });
  }

  return {
    place,
    beam,
    update(dt) {
      for (const list of [signs, beams]) for (const entry of list) {
        entry.age = clamp(entry.age + dt / (entry.seconds || 1));
        entry.mesh.visible = entry.age < 1;
        entry.mesh.material.uniforms.uAge.value = entry.age;
        if (entry.radius) entry.mesh.scale.x = entry.mesh.scale.z = entry.radius * (1 + entry.age * 0.25);
      }
    },
    dispose() {
      for (const { mesh } of [...signs, ...beams]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      root.removeFromParent();
    },
  };
}
