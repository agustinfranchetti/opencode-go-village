import * as THREE from "three";
import { buildBody } from "./body.js";
import { clamp, hash, lerp } from "./builder.js";
import { CLIPS, footPath, gait } from "./clips.js";
import { actorMaterial } from "./material.js";
import { createProp } from "./props.js";
import { HUMAN_BONES, Pose, createSkeleton } from "./skeleton.js";

const DETAIL = { near: 1, mid: 0.5, far: 0.28 };
const BOUNDS = new THREE.Sphere(new THREE.Vector3(0, 0.55, 0), 1.1);
const approach = (value, target, rate, dt) => value + (target - value) * (1 - Math.exp(-rate * dt));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const local = new THREE.Vector3();

const inverse = new THREE.Matrix4();

export class HumanActor {
  constructor(spec, { material = actorMaterial(), depthMaterial = null, bones = HUMAN_BONES, PoseType = Pose, build = buildBody, stride = gait } = {}) {
    this.group = new THREE.Group();
    this.rig = createSkeleton(bones);
    this.build = build;
    this.stride = stride;
    this.bones = this.rig.bones;
    this.rest = bones.map(([, , offset]) => new THREE.Vector3(...offset));
    this.material = material;
    this.geometries = {};
    this.pose = new PoseType();
    this.from = new PoseType();
    this.evaluated = new PoseType();
    this.clip = "idle";
    this.clipTime = 0;
    this.fade = 1;
    this.fadeSpeed = 4;
    this.time = 0;
    this.phase = 0;
    this.face = { smile: 0.2, open: 0, wide: 0, browLift: 0, browAngry: 0, lids: 0, lookX: 0, lookY: 0 };
    this.blinkIn = 2;
    this.blink = 0;
    this.look = { yaw: 0, pitch: 0, eyeYaw: 0, eyePitch: 0, dartX: 0, dartY: 0, dartIn: 0 };
    this.lookTarget = null;
    this.props = new Map();
    this.sway = { x: 0, z: 0, vx: 0, vz: 0, lastYaw: 0 };
    this.ctx = { seed: 0, mood: 0.6, energy: 0.8, fear: 0, awe: 0, speed: 0, phase: 0, moving: false, carry: null, shoulder: null, lantern: false, speaking: false, tone: null, seated: false, footL: 0, footR: 0, stride };
    this.mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), material);
    this.mesh.boundingSphere = BOUNDS;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    if (depthMaterial) this.mesh.customDepthMaterial = depthMaterial;
    this.group.add(this.mesh);
    this.mesh.add(this.rig.root);
    this.mesh.bind(this.rig.skeleton);
    this.sockets = { right: this.socket("handR"), left: this.socket("handL"), carry: this.socket("chest"), root: this.group };
    this.sockets.right.rotation.x = this.sockets.left.rotation.x = Math.PI / 2;
    this.sockets.right.position.set(0, -0.037, 0.002);
    this.sockets.left.position.set(0, -0.037, 0.002);
    this.sockets.carry.position.set(0, -0.065, 0.125);
    this.setSpec(spec, "far");
  }

  socket(bone) {
    const node = new THREE.Group();
    this.bones[bone].add(node);
    return node;
  }

  setSpec(spec, level = this.level) {
    this.spec = spec;
    this.ctx.seed = hash(spec.seed) % 97;
    this.bones.head.scale.setScalar(spec.child ? 1.24 : 1);
    for (const g of Object.values(this.geometries)) g.dispose();
    this.geometries = {};
    this.level = null;
    this.setLevel(level || "far");
  }

  hasLevel(level) {
    return Boolean(this.geometries[level]);
  }

  setLevel(level) {
    if (this.level === level) return;
    this.geometries[level] ||= this.build(this.spec, DETAIL[level]);
    this.mesh.geometry = this.geometries[level];
    this.level = level;
  }

  setClip(name, { restart = false } = {}) {
    const clip = CLIPS[name] ? name : "idle";
    if (clip === this.clip && !restart) return false;
    this.from.copy(this.pose);
    this.clip = clip;
    this.clipTime = 0;
    this.fade = 0;
    this.fadeSpeed = 1 / (CLIPS[clip].fade || 0.25);
    this.cycle = 0;
    return true;
  }

  equip(slot, name, socket) {
    const current = this.props.get(slot);
    if (current?.name === name || (!current && !name)) return;
    if (current) {
      current.removeFromParent();
      this.props.delete(slot);
    }
    if (!name) return;
    const prop = createProp(name);
    if (!prop) return;
    if (this.propMaterial) prop.material = this.propMaterial;
    prop.castShadow = this.mesh.castShadow;
    socket.add(prop);
    this.props.set(slot, prop);
  }

  updateProps() {
    const clip = CLIPS[this.clip];
    const { ctx } = this;
    const busyHands = clip.tool || clip.offhand;
    const shouldered = clip.moves && !ctx.carry ? ctx.shoulder : null;
    this.equip("tool", clip.tool || shouldered || null, this.sockets.right);
    this.equip("offhand", clip.offhand || (ctx.lantern && !ctx.child && !busyHands && !ctx.carry && (this.clip === "walk" || this.clip === "idle") ? "lantern" : null), this.sockets.left);
    const showsCargo = ctx.carry && ["idle", "walk", "talk", "give"].includes(this.clip);
    this.equip("carry", showsCargo ? `cargo:${ctx.carry}` : null, this.sockets.carry);
    this.equip("furniture", clip.furniture || (this.clip === "eat" && ctx.seated ? "stump" : null), this.sockets.root);
    const lantern = this.props.get("offhand");
    if (lantern?.name === "lantern") {
      lantern.rotation.set(-Math.PI / 2, 0, 0);
      lantern.position.set(0, 0.012, 0);
    }
  }

  advance(dt, onImpact, onStep) {
    this.time += dt;
    this.clipTime += dt;
    const clip = CLIPS[this.clip];
    const { ctx } = this;
    const g = this.stride(ctx.speed);
    const before = this.phase;
    if (ctx.moving) this.phase = (this.phase + g.cadence * dt) % 1;
    ctx.phase = this.phase;
    if (onStep && ctx.moving && clip.moves) for (const [offset, side] of [[0, "L"], [0.5, "R"]]) if (footPath(before + offset, g).planted === false && footPath(this.phase + offset, g).planted) onStep(side, g.run);
    if (clip.period && onImpact) {
      const count = Math.floor(this.clipTime / clip.period - clip.hit + 1);
      if (count > (this.cycle || 0)) {
        this.cycle = count;
        onImpact(clip.impact, clip);
      }
    }
    this.blinkIn -= dt;
    if (this.blinkIn <= 0) this.blinkIn = 1.6 + ((Math.sin(this.time * 91.7 + ctx.seed) + 1) / 2) * 4.2;
    this.blink = this.blinkIn < 0.14 ? Math.sin((this.blinkIn / 0.14) * Math.PI) : 0;
  }

  animate(dt) {
    const clip = CLIPS[this.clip];
    const { evaluated } = this;
    evaluated.reset();
    clip.run(evaluated, this.clipTime, this.ctx);
    this.fade = Math.min(1, this.fade + dt * this.fadeSpeed);
    if (this.fade < 1) this.pose.mix(this.from, evaluated, this.fade * this.fade * (3 - 2 * this.fade));
    else this.pose.copy(evaluated);
    this.pose.apply(this.rig.list);
    this.aim(dt);
    this.express(dt);
    this.flutter(dt);
  }

  aim(dt) {
    const { look, pose } = this;
    let yaw = 0;
    let pitch = 0;
    let engaged = 0;
    if (this.lookTarget && pose.lookFree > 0.01) {
      this.group.updateWorldMatrix(true, false);
      local.copy(this.lookTarget).applyMatrix4(inverse.copy(this.group.matrixWorld).invert());
      local.y -= 0.84 + (pose.hips.y - 0.4);
      const flat = Math.hypot(local.x, local.z);
      const wanted = Math.atan2(local.x, local.z);
      if (flat > 0.12 && Math.abs(wanted) < 2.3) {
        yaw = clamp(wanted, -1.25, 1.25);
        pitch = clamp(-Math.atan2(local.y, flat), -0.95, 0.6);
        engaged = 1;
      }
    }
    const free = pose.lookFree * engaged;
    look.yaw = approach(look.yaw, yaw * free, 5.5, dt);
    look.pitch = approach(look.pitch, pitch * free, 5.5, dt);
    look.dartIn -= dt;
    if (look.dartIn <= 0) {
      look.dartIn = engaged ? 0.7 + Math.abs(Math.sin(this.time * 37)) * 1.6 : 0.9 + Math.abs(Math.sin(this.time * 53)) * 2.4;
      const reach = engaged ? 0.05 : 0.3;
      look.dartX = Math.sin(this.time * 71.3 + this.ctx.seed) * reach;
      look.dartY = Math.sin(this.time * 47.9 + this.ctx.seed) * reach * 0.4;
    }
    look.eyeYaw = approach(look.eyeYaw, clamp((yaw - look.yaw) * free + look.dartX * (1 - free * 0.6) + this.face.lookX * 0.4, -0.5, 0.5), 22, dt);
    look.eyePitch = approach(look.eyePitch, clamp((pitch - look.pitch) * free + look.dartY - this.face.lookY * 0.4, -0.32, 0.32), 22, dt);
    turn(this.bones.chest, look.pitch * 0.1, look.yaw * 0.16);
    turn(this.bones.neck, look.pitch * 0.35, look.yaw * 0.3);
    turn(this.bones.head, look.pitch * 0.55, look.yaw * 0.54);
    this.bones.eyeL.rotation.set(look.eyePitch, look.eyeYaw, 0);
    this.bones.eyeR.rotation.set(look.eyePitch, look.eyeYaw, 0);
  }

  express(dt) {
    const { face, bones, rest, pose, ctx } = this;
    const target = pose.face;
    const talking = this.clip === "talk" || this.clip === "speak" || this.clip === "teach" || ctx.speaking;
    for (const k in face) face[k] = approach(face[k], target[k], k === "open" || k === "wide" ? (talking ? 34 : 16) : 9, dt);
    const smile = clamp(face.smile, -1, 1);
    const open = clamp(face.open, 0, 1);
    const at = (name) => rest[INDEX[name]];
    const spread = face.wide * 0.007 + Math.abs(smile) * 0.0045 - open * 0.004;
    const curve = smile > 0 ? smile * 0.0185 : smile * 0.014;
    bones.mouthL.position.set(at("mouthL").x + spread, at("mouthL").y + curve, at("mouthL").z - Math.abs(smile) * 0.004);
    bones.mouthR.position.set(at("mouthR").x - spread, at("mouthR").y + curve, at("mouthR").z - Math.abs(smile) * 0.004);
    bones.mouthT.position.set(0, at("mouthT").y - smile * 0.006 + open * 0.007, at("mouthT").z);
    bones.mouthB.position.set(0, at("mouthB").y - smile * 0.0075 - open * 0.03, at("mouthB").z - open * 0.006);
    const closed = Math.max(clamp(face.lids, -0.4, 1) * 0.8, this.blink, target.blink);
    const lid = lerp(-0.8, 0.56, closed) + Math.max(0, this.look.eyePitch) * 0.6;
    bones.lidL.rotation.x = bones.lidR.rotation.x = lid;
    for (const [name, s] of [["browL", 1], ["browR", -1]]) {
      const base = at(name);
      bones[name].position.set(base.x - s * Math.max(0, face.browAngry) * 0.005, base.y + face.browLift * 0.012 - Math.max(0, face.browAngry) * 0.01 - Math.max(0, closed - 0.7) * 0.006, base.z);
      bones[name].rotation.z = s * (face.browAngry * 0.38 + (smile < 0 && face.browAngry < 0.2 ? smile * 0.22 : 0));
    }
  }

  flutter(dt) {
    const { sway, ctx, bones } = this;
    const yaw = this.group.rotation.y;
    const spin = dt > 0 ? wrap(yaw - sway.lastYaw) / dt : 0;
    sway.lastYaw = yaw;
    const wind = Math.sin(this.time * 2.1 + ctx.seed) * 0.05 + Math.sin(this.time * 5.3 + ctx.seed * 2) * 0.025;
    const bounce = ctx.moving ? Math.sin(this.phase * Math.PI * 4) * 0.12 : 0;
    const drag = clamp(ctx.speed * 0.16, 0, 0.75) + bounce + wind;
    const steps = Math.min(4, Math.ceil(dt / 0.02));
    for (let i = 0; i < steps; i++) {
      const h = Math.min(dt, 0.08) / steps;
      sway.vx += ((drag - sway.x) * 60 - sway.vx * 7) * h;
      sway.vz += ((clamp(spin * -0.09, -0.6, 0.6) + wind - sway.z) * 60 - sway.vz * 7) * h;
      sway.x += sway.vx * h;
      sway.z += sway.vz * h;
    }
    const lying = this.clip === "sleep" || this.clip === "die" ? 0 : 1;
    bones.scarf.rotation.set(-0.06 - Math.abs(sway.x) * 0.35 * lying, 0, sway.z * lying);
    bones.hair.rotation.set(sway.x * 0.75 * lying, 0, sway.z * 0.8 * lying);
    bones.cape.rotation.set((0.05 + Math.max(-0.05, sway.x) * 1.1) * lying, 0, sway.z * 0.5 * lying);
  }

  headPosition(out) {
    this.group.updateWorldMatrix(true, false);
    this.rig.root.updateWorldMatrix(false, true);
    return out.set(0, 0.134, 0.09).applyMatrix4(this.bones.head.matrixWorld);
  }

  handPosition(side, out) {
    this.group.updateWorldMatrix(true, false);
    this.rig.root.updateWorldMatrix(false, true);
    return out.set(0, -0.04, 0).applyMatrix4(this.bones[`hand${side}`].matrixWorld);
  }

  toolTip(out, reach = 0.2, side = "R") {
    const socket = side === "R" ? this.sockets.right : this.sockets.left;
    socket.updateWorldMatrix(true, false);
    return out.set(0, reach, 0.04).applyMatrix4(socket.matrixWorld);
  }

  dispose() {
    this.group.removeFromParent();
    for (const g of Object.values(this.geometries)) g.dispose();
    this.rig.skeleton.dispose();
  }
}

const INDEX = Object.fromEntries(HUMAN_BONES.map(([name], i) => [name, i]));
const turnQ = new THREE.Quaternion();
const turnE = new THREE.Euler();
function turn(bone, pitch, yaw) {
  bone.quaternion.premultiply(turnQ.setFromEuler(turnE.set(pitch, yaw, 0, "YXZ")));
}

export { approach, wrap };
