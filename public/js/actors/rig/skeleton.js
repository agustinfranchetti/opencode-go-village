import * as THREE from "three";

export const HUMAN_BONES = [
  ["hips", null, [0, 0.4, 0]],
  ["spine", "hips", [0, 0.065, 0]],
  ["chest", "spine", [0, 0.09, 0]],
  ["neck", "chest", [0, 0.11, -0.004]],
  ["head", "neck", [0, 0.028, 0.006]],
  ["armL", "chest", [0.09, 0.08, -0.004]],
  ["foreL", "armL", [0, -0.122, 0]],
  ["handL", "foreL", [0, -0.112, 0]],
  ["armR", "chest", [-0.09, 0.08, -0.004]],
  ["foreR", "armR", [0, -0.122, 0]],
  ["handR", "foreR", [0, -0.112, 0]],
  ["thighL", "hips", [0.05, -0.01, 0]],
  ["shinL", "thighL", [0, -0.182, 0]],
  ["footL", "shinL", [0, -0.168, 0]],
  ["thighR", "hips", [-0.05, -0.01, 0]],
  ["shinR", "thighR", [0, -0.182, 0]],
  ["footR", "shinR", [0, -0.168, 0]],
  ["eyeL", "head", [0.057, 0.134, 0.105]],
  ["eyeR", "head", [-0.057, 0.134, 0.105]],
  ["lidL", "head", [0.057, 0.134, 0.105]],
  ["lidR", "head", [-0.057, 0.134, 0.105]],
  ["browL", "head", [0.056, 0.19, 0.13]],
  ["browR", "head", [-0.056, 0.19, 0.13]],
  ["mouthL", "head", [0.03, 0.062, 0.13]],
  ["mouthR", "head", [-0.03, 0.062, 0.13]],
  ["mouthT", "head", [0, 0.062, 0.14]],
  ["mouthB", "head", [0, 0.062, 0.14]],
  ["scarf", "chest", [0.03, 0.1, 0.075]],
  ["hair", "head", [0, 0.17, -0.13]],
  ["cape", "chest", [0, 0.07, -0.07]],
];

export function indexBones(bones) {
  return Object.fromEntries(bones.map(([name], i) => [name, i]));
}

export const HUMAN_INDEX = indexBones(HUMAN_BONES);

export function restPositions(bones) {
  const world = {};
  for (const [name, parent, offset] of bones) {
    world[name] = new THREE.Vector3(...offset);
    if (parent) world[name].add(world[parent]);
  }
  return world;
}

export const HUMAN_REST = restPositions(HUMAN_BONES);

export function createSkeleton(bones) {
  const byName = {};
  const list = bones.map(([name, parent, offset]) => {
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.set(...offset);
    byName[name] = bone;
    if (parent) byName[parent].add(bone);
    return bone;
  });
  list[0].updateMatrixWorld(true);
  return { skeleton: new THREE.Skeleton(list), bones: byName, list, root: list[0] };
}

const V = () => new THREE.Vector3();
const [t1, t2, t3, t4, t5, t6] = [V(), V(), V(), V(), V(), V()];
const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const qc = new THREE.Quaternion();
const euler = new THREE.Euler();
const basis = new THREE.Matrix4();

export class Pose {
  constructor(bones = HUMAN_BONES) {
    this.bones = bones;
    this.index = indexBones(bones);
    this.offsets = bones.map(([, , offset]) => new THREE.Vector3(...offset));
    this.q = bones.map(() => new THREE.Quaternion());
    this.hips = new THREE.Vector3();
    this.face = { smile: 0, open: 0, wide: 0, browLift: 0, browAngry: 0, lids: 0, blink: 0, lookX: 0, lookY: 0 };
    this.tool = null;
    this.reset();
  }

  reset() {
    for (const q of this.q) q.identity();
    this.hips.copy(this.offsets[0]);
    Object.assign(this.face, { smile: 0, open: 0, wide: 0, browLift: 0, browAngry: 0, lids: 0, blink: 0, lookX: 0, lookY: 0 });
    this.lookFree = 1;
    return this;
  }

  copy(other) {
    for (let i = 0; i < this.q.length; i++) this.q[i].copy(other.q[i]);
    this.hips.copy(other.hips);
    Object.assign(this.face, other.face);
    this.lookFree = other.lookFree;
    return this;
  }

  mix(from, to, t) {
    for (let i = 0; i < this.q.length; i++) this.q[i].slerpQuaternions(from.q[i], to.q[i], t);
    this.hips.lerpVectors(from.hips, to.hips, t);
    for (const key in this.face) this.face[key] = from.face[key] + (to.face[key] - from.face[key]) * t;
    this.lookFree = from.lookFree + (to.lookFree - from.lookFree) * t;
    return this;
  }

  rot(name, x = 0, y = 0, z = 0) {
    this.q[this.index[name]].setFromEuler(euler.set(x, y, z, "YXZ"));
    return this;
  }

  add(name, x = 0, y = 0, z = 0) {
    this.q[this.index[name]].multiply(qa.setFromEuler(euler.set(x, y, z, "YXZ")));
    return this;
  }

  body(x, y, z) {
    this.hips.set(x, this.offsets[0].y + y, z);
    return this;
  }

  chain(names, out) {
    out.identity();
    for (const name of names) out.multiply(this.q[this.index[name]]);
    return out;
  }

  toChest(x, y, z, out) {
    const spine = this.index.spine;
    const chest = this.index.chest;
    out.set(x, y, z).sub(this.hips).applyQuaternion(qa.copy(this.q[0]).invert());
    out.sub(this.offsets[spine]).applyQuaternion(qa.copy(this.q[spine]).invert());
    out.sub(this.offsets[chest]).applyQuaternion(qa.copy(this.q[chest]).invert());
    return out;
  }

  solve(upperName, lowerName, target, pole, sign) {
    const upper = this.index[upperName];
    const lower = this.index[lowerName];
    const a = this.offsets[lower].length();
    const b = this.offsets[lower + 1].length();
    const reach = t1.subVectors(target, this.offsets[upper]);
    const d = THREE.MathUtils.clamp(reach.length(), Math.abs(a - b) + 0.012, a + b - 0.0015);
    const n = reach.normalize();
    const u = t2.copy(pole).addScaledVector(n, -pole.dot(n));
    if (u.lengthSq() < 1e-6) u.set(0.01, 0, -1).addScaledVector(n, -u.dot(n));
    u.normalize();
    const cosA = (a * a + d * d - b * b) / (2 * a * d);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const e = t3.copy(n).multiplyScalar(cosA).addScaledVector(u, sinA);
    const fold = t4.copy(n).multiplyScalar(sinA).addScaledVector(u, -cosA).multiplyScalar(sign).normalize();
    const y = e.negate();
    const x = t5.crossVectors(y, fold).normalize();
    const z = t6.crossVectors(x, y).normalize();
    this.q[upper].setFromRotationMatrix(basis.makeBasis(x, y, z));
    const cosInner = THREE.MathUtils.clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1);
    this.q[lower].setFromEuler(euler.set(-sign * (Math.PI - Math.acos(cosInner)), 0, 0, "YXZ"));
  }

  hand(side, x, y, z, { root = false, out = 0.8, down = 0.55, back = 0.35 } = {}) {
    const s = side === "L" ? 1 : -1;
    const target = this._target || (this._target = V());
    if (root) this.toChest(x, y, z, target);
    else target.set(x, y, z);
    const pole = this._pole || (this._pole = V());
    pole.set(s * out, -down, -back);
    this.solve(`arm${side}`, `fore${side}`, target, pole, 1);
    return this;
  }

  grip(side, shaft, blade = [0, -1, 0]) {
    const z = t1.set(...shaft).normalize();
    const y = t2.set(-blade[0], -blade[1], -blade[2]);
    y.addScaledVector(z, -y.dot(z));
    if (y.lengthSq() < 1e-5) y.set(0.2, 1, 0.3).addScaledVector(z, -(0.2 * z.x + z.y + 0.3 * z.z));
    y.normalize();
    const x = t3.crossVectors(y, z);
    qb.setFromRotationMatrix(basis.makeBasis(x, y, z));
    this.chain([`arm${side}`, `fore${side}`], qc).invert();
    this.q[this.index[`hand${side}`]].copy(qc.multiply(qb));
    return this;
  }

  foot(side, x, y, z, { pitch = 0, yaw = 0, knee = 0 } = {}) {
    const s = side === "L" ? 1 : -1;
    const target = this._target || (this._target = V());
    const ankle = 0.04;
    target.set(x, y + ankle, z).sub(this.hips);
    const inverse = qa.copy(this.q[0]).invert();
    target.applyQuaternion(inverse);
    const pole = this._pole || (this._pole = V());
    pole.set(s * (0.12 + knee) + yaw, 0.1, 1).applyQuaternion(inverse);
    this.solve(`thigh${side}`, `shin${side}`, target, pole, -1);
    qb.setFromEuler(euler.set(pitch, yaw, 0, "YXZ"));
    this.chain(["hips", `thigh${side}`, `shin${side}`], qc).invert();
    this.q[this.index[`foot${side}`]].copy(qc.multiply(qb));
    return this;
  }

  stand(spread = 0.055, stagger = 0) {
    this.foot("L", spread, 0, stagger, { yaw: 0.18 });
    this.foot("R", -spread, 0, -stagger, { yaw: -0.18 });
    return this;
  }

  apply(bones) {
    for (let i = 0; i < this.q.length; i++) bones[i].quaternion.copy(this.q[i]);
    bones[0].position.copy(this.hips);
  }
}
