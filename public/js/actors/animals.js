import * as THREE from "three";
import { createAmbience } from "./fx/ambience.js";
import { linkEffects } from "./fx/link.js";
import { approach } from "./rig/actor.js";
import { BEASTS, BeastPose, beastGait, beastGeometry, bonesOf, poseBeast, variantsOf } from "./rig/beasts.js";
import { clamp, hash } from "./rig/builder.js";
import { actorMaterial } from "./rig/material.js";
import { createSkeleton } from "./rig/skeleton.js";
import { Track, yawOf } from "./track.js";

const KINDS = new Set(["chicken", ...Object.keys(BEASTS)]);
const BOUNDS = { sheep: 0.6, deer: 0.95, chicken: 0.3, wolf: 0.7, bear: 1 };
const DETAIL_RANGE = { high: [16, 40], medium: [10, 28], low: [6, 16] };
const point = new THREE.Vector3();
const top = new THREE.Vector3();
const nearest = new THREE.Vector3();
const sphere = new THREE.Sphere();
const frustum = new THREE.Frustum();
const matrix = new THREE.Matrix4();
const normalQ = new THREE.Quaternion();

const UP = new THREE.Vector3(0, 1, 0);

class Animal {
  constructor(data, now) {
    this.id = data.id;
    this.kind = data.kind;
    this.state = data.state || "idle";
    this.size = data.size ?? 1;
    this.track = new Track(data.x, data.y, data.facing || 0, now);
    this.seed = hash(data.id) % 50;
    this.variant = this.seed % variantsOf(data.kind);
    const bones = bonesOf(data.kind);
    this.rig = createSkeleton(bones);
    this.pose = new BeastPose(data.kind);
    this.output = new BeastPose(data.kind);
    this.mesh = new THREE.SkinnedMesh(beastGeometry(data.kind, this.variant, 0.4), actorMaterial());
    this.mesh.name = `animal:${data.id}`;
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, BOUNDS[data.kind] * 0.5, 0), BOUNDS[data.kind] * 1.3);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.add(this.rig.root);
    this.mesh.bind(this.rig.skeleton);
    this.detail = 0.4;
    this.ctx = { seed: this.seed, speed: 0, phase: 0, moving: false, lie: this.state === "sleep" ? 1 : 0, graze: 1 };
    this.time = this.seed;
    this.ground = null;
    this.presence = 0;
    this.leaving = false;
    this.debt = 0;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.rig.skeleton.dispose();
  }
}

export function createAnimals({ scene, heightAt, camera, quality = "high", actors = null, getField = null, effects = linkEffects(actors), isWater = null }) {
  const root = new THREE.Group();
  root.name = "animals";
  scene.add(root);
  const animals = new Map();
  const ambience = createAmbience({ scene: root, heightAt, camera, quality, effects, isWater: isWater ?? (getField ? (x, z) => getField()?.isWater(x, z) ?? false : null) });
  let now = 0;
  let frame = 0;
  let level = quality;

  function add(data) {
    if (!KINDS.has(data.kind) || animals.has(data.id)) return;
    const animal = new Animal(data, now);
    animals.set(data.id, animal);
    root.add(animal.mesh);
  }

  function drop(id) {
    animals.get(id)?.dispose();
    animals.delete(id);
  }

  function sync(list) {
    const seen = new Set();
    for (const data of list) {
      seen.add(data.id);
      const animal = animals.get(data.id);
      if (!animal) {
        add(data);
        continue;
      }
      animal.leaving = false;
      animal.state = data.state || animal.state;
      animal.size = data.size ?? animal.size;
      animal.track.push(data.x, data.y, data.facing ?? 0, now);
    }
    for (const [id, animal] of animals) if (!seen.has(id) && !animal.leaving) {
      animal.leaving = true;
      effects?.puff?.(point.set(animal.track.x, (animal.ground ?? 0) + 0.2, animal.track.y), "#e9e2d2", animal.kind === "chicken" ? 5 : 10);
    }
  }

  function init(snapshot) {
    for (const id of [...animals.keys()]) drop(id);
    for (const data of snapshot.animals || []) {
      add(data);
      if (animals.has(data.id)) animals.get(data.id).presence = 1;
    }
    ambience.init(snapshot);
  }

  function tick(state) {
    if (state.animals) sync(state.animals);
    ambience.tick(state);
  }

  function updateOne(animal, dt) {
    const { track, ctx, mesh } = animal;
    if (track.takeJump()) animal.ground = null;
    track.sample(now, dt);
    const ground = heightAt(track.x, track.y);
    animal.ground = animal.ground === null ? ground : approach(animal.ground, ground, 16, dt);
    animal.presence = approach(animal.presence, animal.leaving ? 0 : 1, animal.leaving ? 6 : 8, dt);
    if (animal.leaving && animal.presence < 0.05) return drop(animal.id);
    const scale = Math.max(0.35, animal.size) * animal.presence * (0.94 + (animal.seed % 7) * 0.02);
    mesh.position.set(track.x, animal.ground, track.y);
    mesh.scale.setScalar(Math.max(0.01, scale));
    const distance = camera.position.distanceTo(mesh.position) * Math.tan(((camera.fov || 45) * Math.PI) / 360) * 2;
    mesh.quaternion.setFromAxisAngle(UP, yawOf(track.facing));
    if (animal.kind !== "chicken" && distance < 45) {
      const span = BEASTS[animal.kind].length * 0.6;
      const [fx, fy] = [Math.cos(track.facing) * span, Math.sin(track.facing) * span];
      const slope = clamp((heightAt(track.x + fx, track.y + fy) - heightAt(track.x - fx, track.y - fy)) / (span * 2), -0.6, 0.6);
      animal.slope = approach(animal.slope || 0, slope, 6, dt);
      mesh.quaternion.multiply(normalQ.setFromAxisAngle(point.set(1, 0, 0), -Math.atan(animal.slope)));
    }
    ctx.speed = track.speed / Math.max(0.4, scale);
    ctx.moving = track.speed > 0.1;
    const resting = animal.state === "sleep" || animal.state === "rest";
    ctx.lie = approach(ctx.lie, resting && !ctx.moving ? 1 : 0, 2.6, dt);
    ctx.graze = approach(ctx.graze, ctx.moving ? 0 : 1, 3, dt);
    animal.time += dt;
    if (ctx.moving) ctx.phase = (ctx.phase + beastGait(animal.kind, ctx.speed).cadence * dt) % 1;
    const [near, mid] = DETAIL_RANGE[level] || DETAIL_RANGE.high;
    const detail = distance < near ? 1 : 0.4;
    if (detail !== animal.detail) {
      animal.detail = detail;
      mesh.geometry = beastGeometry(animal.kind, animal.variant, detail);
    }
    const inView = frustum.intersectsSphere(sphere.set(point.copy(mesh.position), BOUNDS[animal.kind] * 1.6));
    const stride = !inView ? 10 : distance < mid ? 1 : 3;
    animal.debt += dt;
    if ((frame + animal.seed) % stride) return;
    poseBeast(animal.pose, animal.kind, animal.state, animal.time, ctx);
    const rate = 1 - Math.exp(-(ctx.moving ? 22 : 9) * animal.debt);
    animal.debt = 0;
    animal.output.mix(animal.output, animal.pose, animal.started ? rate : 1);
    animal.started = true;
    animal.output.apply(animal.rig.list);
  }

  function update(dt, state = {}) {
    const step = Math.min(dt, 0.25);
    now += step;
    frame++;
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const animal of [...animals.values()]) updateOne(animal, step);
    ambience.update(step, state);
  }

  function pick(raycaster) {
    let best = null;
    for (const animal of animals.values()) {
      if (animal.leaving) continue;
      const size = BOUNDS[animal.kind] * Math.max(0.35, animal.size);
      point.set(animal.track.x, (animal.ground ?? 0) + size * 0.15, animal.track.y);
      top.copy(point).setY(point.y + size * 0.55);
      const gap = Math.sqrt(raycaster.ray.distanceSqToSegment(point, top, nearest));
      const distance = raycaster.ray.origin.distanceTo(nearest);
      if (gap > size * 0.42 + distance * 0.005) continue;
      if (!best || distance + gap < best.score) best = { animal: animal.id, kind: "animal", species: animal.kind, id: animal.id, distance, score: distance + gap, point: nearest.clone() };
    }
    return best;
  }

  return {
    init,
    tick,
    patch: (change) => ambience.patch(change),
    event: (e) => ambience.event(e),
    update,
    pick,
    has: (id) => animals.has(id),
    positionOf(id, out = new THREE.Vector3()) {
      const animal = animals.get(id);
      return animal ? out.set(animal.track.x, animal.ground ?? heightAt(animal.track.x, animal.track.y), animal.track.y) : null;
    },
    heightOf: (id) => (animals.has(id) ? BOUNDS[animals.get(id).kind] * animals.get(id).size : 0),
    setQuality(next) {
      level = next;
      ambience.setQuality(next);
    },
    dispose() {
      for (const id of [...animals.keys()]) drop(id);
      ambience.dispose();
      root.removeFromParent();
    },
  };
}
