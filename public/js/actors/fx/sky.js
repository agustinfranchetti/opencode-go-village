import * as THREE from "three";
import { clamp } from "../rig/builder.js";

const boltVertex = `
attribute vec3 aNext; attribute vec2 aSide; attribute float aDepth; uniform float uWidth; varying float vAcross; varying float vDepth;
void main() {
  vec4 a = modelViewMatrix * vec4(position, 1.0); vec4 b = modelViewMatrix * vec4(aNext, 1.0);
  vec2 axis = normalize(b.xy - a.xy + 0.00001); vec4 p = aSide.y > 0.5 ? b : a;
  float width = uWidth * (aDepth > 0.5 ? 0.42 : 1.0) * (1.0 + length(p.xyz) * 0.012);
  p.xy += vec2(-axis.y, axis.x) * aSide.x * width; vAcross = aSide.x; vDepth = aDepth;
  gl_Position = projectionMatrix * p;
}`;
const boltFragment = `
varying float vAcross; varying float vDepth; uniform vec3 uTint; uniform float uPower;
void main() {
  float d = abs(vAcross); float core = smoothstep(0.24, 0.0, d); float halo = pow(1.0 - d, 3.0);
  gl_FragColor = vec4((vec3(1.0) * core * 5.0 + uTint * halo * 1.6) * uPower * (vDepth > 0.5 ? 0.55 : 1.0), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function boltPath(from, to, jag, depth, out) {
  const points = [from, to];
  for (let level = 0; level < 5; level++) {
    for (let i = points.length - 1; i > 0; i--) {
      const mid = points[i].clone().lerp(points[i - 1], 0.5);
      const spread = jag / 2 ** level;
      mid.x += (Math.random() - 0.5) * spread;
      mid.z += (Math.random() - 0.5) * spread;
      mid.y += (Math.random() - 0.5) * spread * 0.3;
      points.splice(i, 0, mid);
    }
  }
  for (let i = 0; i < points.length - 1; i++) out.push([points[i], points[i + 1], depth]);
  if (depth > 0) return;
  for (let k = 0; k < 5; k++) {
    const start = points[4 + Math.floor(Math.random() * (points.length * 0.72))];
    const end = start.clone().add(new THREE.Vector3((Math.random() - 0.5) * 9, -2.5 - Math.random() * 5, (Math.random() - 0.5) * 9));
    boltPath(start.clone(), end, jag * 0.4, 1, out);
  }
}

export function createBolts(scene) {
  const bolts = [];
  return {
    strike(x, y, z, { color = "#9fc4ff", height = 30, width = 0.32, seconds = 0.62, power = 1 } = {}) {
      const segments = [];
      const top = new THREE.Vector3(x + (Math.random() - 0.5) * 9, y + height, z + (Math.random() - 0.5) * 9);
      boltPath(top, new THREE.Vector3(x, y - 0.1, z), height * 0.17, 0, segments);
      const position = [];
      const next = [];
      const side = [];
      const depth = [];
      const index = [];
      for (const [a, b, d] of segments) {
        const base = position.length / 3;
        for (const [s, e] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) {
          position.push(a.x, a.y, a.z);
          next.push(b.x, b.y, b.z);
          side.push(s, e);
          depth.push(d);
        }
        index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
      geometry.setAttribute("aNext", new THREE.Float32BufferAttribute(next, 3));
      geometry.setAttribute("aSide", new THREE.Float32BufferAttribute(side, 2));
      geometry.setAttribute("aDepth", new THREE.Float32BufferAttribute(depth, 1));
      geometry.setIndex(index);
      const material = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uWidth: { value: width }, uTint: { value: new THREE.Color(color) }, uPower: { value: 1 } }, vertexShader: boltVertex, fragmentShader: boltFragment });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = 9;
      scene.add(mesh);
      bolts.push({ mesh, age: 0, seconds, power, x, y, z, color });
    },
    update(dt, onLight) {
      for (let i = bolts.length - 1; i >= 0; i--) {
        const bolt = bolts[i];
        bolt.age += dt / bolt.seconds;
        const flicker = bolt.age < 0.16 || (bolt.age > 0.28 && bolt.age < 0.42) || (bolt.age > 0.55 && bolt.age < 0.62) ? 1 : 0.18;
        const strength = flicker * (1 - bolt.age) * bolt.power;
        bolt.mesh.material.uniforms.uPower.value = Math.max(0, strength);
        if (bolt.age < 1) onLight?.(bolt, strength);
        else {
          bolt.mesh.removeFromParent();
          bolt.mesh.geometry.dispose();
          bolt.mesh.material.dispose();
          bolts.splice(i, 1);
        }
      }
    },
    dispose() {
      for (const { mesh } of bolts) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      bolts.length = 0;
    },
  };
}

function meteorRock() {
  const geometry = new THREE.IcosahedronGeometry(1, 4);
  const { position } = geometry.attributes;
  const v = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    const n = Math.sin(v.x * 5 + 1) * Math.sin(v.y * 6) * Math.sin(v.z * 5.5 + 2) * 0.24 + Math.sin(v.x * 13) * Math.sin(v.y * 11 + v.z * 12) * 0.08;
    v.multiplyScalar(1 + n);
    position.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: "varying vec3 vP; varying vec3 vN; void main() { vP = position; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec3 vP; varying vec3 vN; uniform float uTime;
      void main() {
        float n = sin(vP.x * 7.0 + sin(vP.y * 5.0) * 2.0) * sin(vP.y * 8.0 + sin(vP.z * 6.0)) * sin(vP.z * 7.0);
        float cracks = smoothstep(0.1, 0.0, abs(n)); float front = smoothstep(0.35, -0.9, vN.y);
        vec3 rock = vec3(0.05, 0.035, 0.03);
        vec3 color = rock + vec3(4.5, 1.25, 0.18) * cracks * (0.7 + 0.3 * sin(uTime * 20.0)) + vec3(3.4, 1.1, 0.2) * front;
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return new THREE.Mesh(geometry, material);
}

export function createMeteors(scene) {
  let rock = null;
  const flights = [];
  return {
    launch({ x, y, z, size = 0.75, seconds = 1.05, onTrail, onImpact }) {
      rock ||= meteorRock();
      const mesh = rock.clone();
      mesh.scale.setScalar(size);
      mesh.frustumCulled = false;
      scene.add(mesh);
      const from = new THREE.Vector3(x - 17, y + 34, z - 11);
      flights.push({ mesh, age: 0, seconds, from, to: new THREE.Vector3(x, y, z), onTrail, onImpact, size });
    },
    update(dt, time, onLight) {
      if (rock) rock.material.uniforms.uTime.value = time;
      for (let i = flights.length - 1; i >= 0; i--) {
        const f = flights[i];
        f.age += dt / f.seconds;
        const k = clamp(f.age);
        f.mesh.position.lerpVectors(f.from, f.to, k ** 1.35);
        f.mesh.rotation.set(time * 5, time * 3.4, 0);
        onLight?.(f.mesh.position);
        f.onTrail?.(f.mesh.position, dt);
        if (f.age < 1) continue;
        f.mesh.removeFromParent();
        flights.splice(i, 1);
        f.onImpact?.(f.to);
      }
    },
    dispose() {
      for (const f of flights) f.mesh.removeFromParent();
      rock?.geometry.dispose();
      rock?.material.dispose();
    },
  };
}
