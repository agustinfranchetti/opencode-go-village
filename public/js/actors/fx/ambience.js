import * as THREE from "three";
import { MeshBuilder, clamp, randomFrom, smooth } from "../rig/builder.js";
import { actorMaterial } from "../rig/material.js";
import { fishShape } from "../rig/props.js";

const COUNTS = { high: { birds: 22, butterflies: 26 }, medium: { birds: 14, butterflies: 14 }, low: { birds: 7, butterflies: 0 } };
const WATER_LEVELS = new Set([0, 1]);
const dummy = new THREE.Object3D();
const focus = new THREE.Vector3();
const direction = new THREE.Vector3();
const before = new THREE.Vector3();

function wingMaterial(options) {
  const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9, vertexColors: true, ...options });
  const uniforms = { uWingTime: { value: 0 } };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWingTime = uniforms.uWingTime;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float wing;\nattribute vec3 flight;\nuniform float uWingTime;")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        float flapAngle = flight.z + sin(uWingTime * flight.y + flight.x) * (0.9 - flight.z * 0.8);
        float reach = abs(transformed.x);
        transformed.y += sin(flapAngle) * reach * abs(wing);
        transformed.x = mix(transformed.x, sign(transformed.x) * cos(flapAngle) * reach, abs(wing));`);
  };
  material.customProgramCacheKey = () => "wings";
  return { material, uniforms };
}

function triangles(list) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(list.flatMap((t) => t.p.flat()), 3));
  geometry.setAttribute("wing", new THREE.Float32BufferAttribute(list.flatMap((t) => t.p.map(() => t.wing)), 1));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(list.flatMap((t) => t.p.flatMap(() => new THREE.Color(t.color).toArray())), 3));
  geometry.computeVertexNormals();
  return geometry;
}

const birdGeometry = () => triangles([
  { p: [[0, 0.02, 0.2], [-0.035, 0, 0.02], [0.035, 0, 0.02]], wing: 0, color: "#f4f1ea" },
  { p: [[-0.035, 0, 0.02], [0, 0.01, -0.2], [0.035, 0, 0.02]], wing: 0, color: "#d8d4cb" },
  { p: [[0, 0.01, -0.12], [-0.06, 0.005, -0.26], [0.06, 0.005, -0.26]], wing: 0, color: "#6c6f78" },
  ...[1, -1].flatMap((s) => [
    { p: [[s * 0.02, 0.012, 0.09], [s * 0.22, 0.012, 0.06], [s * 0.02, 0.012, -0.06]], wing: 1, color: "#e9e5dc" },
    { p: [[s * 0.22, 0.012, 0.06], [s * 0.2, 0.012, -0.05], [s * 0.02, 0.012, -0.06]], wing: 1, color: "#c9c6c0" },
    { p: [[s * 0.22, 0.012, 0.06], [s * 0.45, 0.012, -0.06], [s * 0.2, 0.012, -0.05]], wing: 1, color: "#4b4e57" },
  ]),
]);

const butterflyGeometry = () => triangles([
  { p: [[0, 0, 0.05], [-0.006, 0, -0.04], [0.006, 0, -0.04]], wing: 0, color: "#2a221d" },
  ...[1, -1].flatMap((s) => [
    { p: [[0, 0, 0.022], [s * 0.075, 0, 0.066], [s * 0.066, 0, 0.002]], wing: 1, color: "#ffffff" },
    { p: [[0, 0, 0.02], [s * 0.066, 0, 0.002], [0, 0, -0.012]], wing: 1, color: "#ffffff" },
    { p: [[0, 0, -0.004], [s * 0.052, 0, -0.008], [s * 0.038, 0, -0.058]], wing: 1, color: "#e9e9e9" },
  ]),
]);

function swarm(root, geometry, count, options) {
  const { material, uniforms } = wingMaterial(options);
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, count));
  mesh.count = count;
  mesh.frustumCulled = false;
  const flight = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, count) * 3), 3);
  geometry.setAttribute("flight", flight);
  root.add(mesh);
  return { mesh, uniforms, flight };
}

export function createAmbience({ scene, heightAt, camera, quality, effects, isWater }) {
  const root = new THREE.Group();
  root.name = "ambience";
  scene.add(root);
  const random = randomFrom("ambience");
  let level = quality;
  let time = 0;
  let light = 1;
  let weather = "clear";
  let season = "summer";
  let size = 72;
  let terrain = null;
  let nextJump = 3;
  let water = [];

  const birds = swarm(root, birdGeometry(), COUNTS.high.birds, {});
  const butterflies = swarm(root, butterflyGeometry(), COUNTS.high.butterflies, { emissiveIntensity: 0.15 });
  birds.mesh.castShadow = true;
  const flocks = [0, 1, 2].map((i) => ({ angle: i * 2.1, radius: 13 + i * 7, height: 8 + i * 3.4, speed: (i % 2 ? -1 : 1) * (0.13 + i * 0.015), drift: i * 40 }));
  const flyers = Array.from({ length: COUNTS.high.birds }, (_, i) => ({ flock: i % 3, side: (random() - 0.5) * 5, back: random() * 5, up: (random() - 0.5) * 1.6, phase: random() * 7 }));
  const wings = ["#f7b538", "#f2f0e6", "#7fb7e8", "#e8663d", "#c98be0", "#f7e16b"];
  const flutterers = Array.from({ length: COUNTS.high.butterflies }, (_, i) => {
    butterflies.mesh.setColorAt(i, new THREE.Color(wings[i % wings.length]));
    return { x: 0, z: 0, y: 0.5, heading: random() * 6, phase: random() * 20, alive: false, rest: 0 };
  });

  const fish = Array.from({ length: 4 }, () => {
    const b = new MeshBuilder({}, 1);
    fishShape(b, new THREE.Matrix4(), 1.7, ["#6f95ad", "#f0ece0"]);
    const mesh = new THREE.Mesh(b.build(), actorMaterial());
    mesh.visible = false;
    mesh.castShadow = true;
    root.add(mesh);
    return { mesh, t: -1, x: 0, z: 0, heading: 0 };
  });

  const wet = (x, z) => (isWater ? isWater(x, z) : terrain ? WATER_LEVELS.has(terrain[Math.floor(z) * size + Math.floor(x)]) : false);

  function indexWater() {
    water = [];
    if (!terrain) return;
    for (let i = 0; i < terrain.length; i++) if (terrain[i] === 0) water.push(i);
  }

  function init(snapshot) {
    size = snapshot.world?.size || size;
    terrain = snapshot.world?.terrain ? Array.from(snapshot.world.terrain) : null;
    weather = snapshot.climate?.weather || weather;
    season = snapshot.climate?.season || season;
    indexWater();
  }

  function patch(change) {
    if (change.climate?.season) season = change.climate.season;
    if (change.tiles && terrain) {
      for (const [index, value] of change.tiles) terrain[index] = value;
      indexWater();
    }
  }

  function updateBirds(dt) {
    const day = smooth(0.25, 0.5, light) * (weather === "storm" ? 0 : 1);
    const count = day > 0.02 ? COUNTS[level]?.birds ?? 14 : 0;
    birds.mesh.count = count;
    birds.mesh.visible = count > 0;
    if (!count) return;
    birds.uniforms.uWingTime.value = time;
    for (const flock of flocks) flock.angle += flock.speed * dt;
    for (let i = 0; i < count; i++) {
      const bird = flyers[i];
      const flock = flocks[bird.flock];
      const lag = flock.angle - (Math.sign(flock.speed) * bird.back) / flock.radius;
      const wander = Math.sin(time * 0.05 + flock.drift) * 9;
      const radius = flock.radius + bird.side + Math.sin(time * 0.6 + bird.phase) * 0.4;
      const x = size / 2 + wander + Math.cos(lag) * radius;
      const z = size / 2 - wander * 0.6 + Math.sin(lag) * radius;
      const y = flock.height + bird.up + Math.sin(time * 0.4 + bird.phase) * 0.7 + (1 - day) * 20;
      const heading = lag + (Math.sign(flock.speed) * Math.PI) / 2;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, Math.PI / 2 - heading, Math.sign(flock.speed) * 0.35, "YXZ");
      dummy.scale.setScalar(1.15);
      dummy.updateMatrix();
      birds.mesh.setMatrixAt(i, dummy.matrix);
      const gliding = Math.sin(time * 0.35 + bird.phase) > 0.35 ? 1 : 0.12;
      birds.flight.setXYZ(i, bird.phase * 3, 13, gliding === 1 ? 0.22 : 0.1);
    }
    birds.mesh.instanceMatrix.needsUpdate = true;
    birds.flight.needsUpdate = true;
  }

  function updateButterflies(dt) {
    const warm = season === "spring" || season === "summer";
    const fine = warm && light > 0.45 && ["clear", "cloudy"].includes(weather) && camera.position.y - heightAt(clampWorld(focus.x), clampWorld(focus.z)) < 16;
    const count = fine ? COUNTS[level]?.butterflies ?? 10 : 0;
    butterflies.mesh.count = count;
    butterflies.mesh.visible = count > 0;
    if (!count) return;
    butterflies.uniforms.uWingTime.value = time;
    for (let i = 0; i < count; i++) {
      const b = flutterers[i];
      const far = Math.hypot(b.x - focus.x, b.z - focus.z) > 11;
      if (!b.alive || far) {
        const a = random() * Math.PI * 2;
        const r = 2 + random() * 8;
        [b.x, b.z] = [focus.x + Math.cos(a) * r, focus.z + Math.sin(a) * r];
        b.alive = b.x > 1 && b.z > 1 && b.x < size - 1 && b.z < size - 1 && !wet(b.x, b.z);
        b.y = 0.5;
      }
      const jitter = Math.sin(time * 1.3 + b.phase) + Math.sin(time * 3.1 + b.phase * 2);
      b.heading += jitter * dt * 1.6;
      if (b.rest > 0) b.rest -= dt;
      else {
        b.x += Math.cos(b.heading) * dt * 0.75;
        b.z += Math.sin(b.heading) * dt * 0.75;
        if (random() < dt * 0.06) b.rest = 1.5 + random() * 3;
        if (wet(b.x, b.z)) b.heading += Math.PI;
      }
      const wanted = b.rest > 0 ? 0.24 : 0.5 + Math.sin(time * 0.9 + b.phase) * 0.28 + Math.sin(time * 9 + b.phase) * 0.035;
      b.y += (wanted - b.y) * Math.min(1, dt * 4);
      dummy.position.set(b.x, heightAt(clampWorld(b.x), clampWorld(b.z)) + b.y, b.z);
      dummy.rotation.set(b.rest > 0 ? 0 : -0.35, Math.PI / 2 - b.heading, 0, "YXZ");
      dummy.scale.setScalar(b.alive ? 1.05 : 0.001);
      dummy.updateMatrix();
      butterflies.mesh.setMatrixAt(i, dummy.matrix);
      butterflies.flight.setXYZ(i, b.phase * 5, b.rest > 0 ? 3 : 24, b.rest > 0 ? 0.75 : 0.25);
    }
    butterflies.mesh.instanceMatrix.needsUpdate = true;
    butterflies.flight.needsUpdate = true;
  }

  const clampWorld = (v) => clamp(v, 0.5, size - 0.5);

  function updateFish(dt) {
    nextJump -= dt;
    if (nextJump <= 0) {
      nextJump = 2.2 + random() * 5;
      const candidates = water.length ? Array.from({ length: 14 }, () => water[Math.floor(random() * water.length)]) : [];
      const spot = candidates.map((i) => ({ x: (i % size) + 0.5, z: Math.floor(i / size) + 0.5 })).sort((a, b) => Math.hypot(a.x - focus.x, a.z - focus.z) - Math.hypot(b.x - focus.x, b.z - focus.z))[0];
      const idle = fish.find((f) => f.t < 0);
      if (spot && idle && Math.hypot(spot.x - camera.position.x, spot.z - camera.position.z) < 60) {
        Object.assign(idle, { t: 0, ...spot, heading: random() * Math.PI * 2 });
        effects?.splash?.(spot.x, 0.02, spot.z, 0.7);
      }
    }
    for (const f of fish) {
      if (f.t < 0) continue;
      f.t += dt / 0.95;
      if (f.t >= 1) {
        f.t = -1;
        f.mesh.visible = false;
        effects?.splash?.(f.x + Math.cos(f.heading) * 0.85, 0.02, f.z + Math.sin(f.heading) * 0.85, 1);
        continue;
      }
      const arc = Math.sin(f.t * Math.PI);
      f.mesh.visible = true;
      f.mesh.position.set(f.x + Math.cos(f.heading) * 0.85 * f.t, arc * 0.62 - 0.05, f.z + Math.sin(f.heading) * 0.85 * f.t);
      const pitch = Math.cos(f.t * Math.PI) * 1.1;
      direction.set(Math.cos(f.heading) * Math.cos(pitch), Math.sin(pitch), Math.sin(f.heading) * Math.cos(pitch));
      f.mesh.quaternion.setFromUnitVectors(before.set(0, 1, 0), direction);
      f.mesh.rotateY(Math.sin(f.t * 22) * 0.25);
    }
  }

  function update(dt) {
    time += dt;
    camera.getWorldDirection(direction);
    const reach = direction.y < -0.05 ? clamp((camera.position.y - 0.8) / -direction.y, 2, 30) : 7;
    focus.copy(camera.position).addScaledVector(direction, reach);
    updateBirds(dt);
    updateButterflies(dt);
    updateFish(dt);
  }

  return {
    init,
    patch,
    tick(state) {
      if (typeof state.light === "number") light = state.light;
      if (state.weather) weather = state.weather;
    },
    event(e) {
      if (e.type === "season") season = e.season;
      if (e.type === "weather") weather = e.weather;
    },
    update,
    setQuality(next) {
      level = next;
    },
    dispose() {
      root.removeFromParent();
      for (const s of [birds, butterflies]) {
        s.mesh.geometry.dispose();
        s.mesh.material.dispose();
      }
      for (const f of fish) f.mesh.geometry.dispose();
    },
  };
}
