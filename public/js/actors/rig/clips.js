import { clamp, hash, lerp, smooth } from "./builder.js";

const TAU = Math.PI * 2;
const sin = Math.sin;
const cos = Math.cos;
const bump = (t, a, b, c) => smooth(a, b, t) * smooth(c, b, t);
const strike = (t) => t * t * t;

export function keys(t, frames) {
  if (t <= frames[0].at) return frames[0].v;
  for (let i = 1; i < frames.length; i++) {
    const next = frames[i];
    if (t > next.at) continue;
    const previous = frames[i - 1];
    let k = (t - previous.at) / (next.at - previous.at);
    k = next.ease === "strike" ? strike(k) : k * k * (3 - 2 * k);
    return previous.v.map((value, n) => lerp(value, next.v[n], k));
  }
  return frames.at(-1).v;
}
const key = (at, v, ease) => ({ at, v, ease });

function both(p, right, dir, blade, gap) {
  p.hand("R", ...right).grip("R", dir, blade);
  p.hand("L", right[0] + dir[0] * gap, right[1] + dir[1] * gap, right[2] + dir[2] * gap).grip("L", dir, blade);
}

function relaxedArms(p, t, amount = 1) {
  const breath = sin(t * 1.7) * 0.02 * amount;
  p.rot("armL", 0.02 + breath, 0, 0.15);
  p.rot("armR", 0.04 - breath, 0, -0.15);
  p.rot("foreL", -0.24, 0.12, 0);
  p.rot("foreR", -0.26, -0.12, 0);
}

function breathe(p, t, c) {
  const breath = sin(t * 1.7 + c.seed);
  const slump = clamp(smooth(0.55, 0.12, c.mood) * 0.26 + (c.ill || 0) * 0.16 + (c.grief || 0) * 0.22, 0, 0.36);
  const proud = smooth(0.62, 0.9, c.mood) * (1 - (c.ill || 0)) * 0.07;
  p.rot("spine", 0.015 + slump * 0.6, 0, 0);
  p.rot("chest", -breath * 0.018 + slump * 0.5 - proud, 0, 0);
  p.rot("neck", slump * 0.4, 0, 0);
  p.rot("head", breath * 0.012 + slump * 0.35 - proud * 0.4, 0, 0);
  mien(p, c);
}

function mien(p, c) {
  p.face.smile = (c.mood - 0.38) * 1.9;
  p.face.lids = smooth(0.35, 0.05, c.energy) * 0.45;
  p.face.browLift = smooth(0.45, 0.1, c.mood) * -0.3;
  if (c.ill) Object.assign(p.face, { smile: -0.35, lids: 0.5, browAngry: -0.6 });
  if (c.grief) Object.assign(p.face, { smile: -0.75, lids: 0.45, browAngry: -0.8, browLift: 0.3 });
}

function cough(p, t, c) {
  const beat = (t + c.seed * 1.3) % 6.4;
  const w = smooth(0, 0.3, beat) * smooth(1.9, 1.5, beat);
  gesture(p, w, () => {
    const jolt = Math.max(0, sin(beat * 13)) ** 3;
    p.hand("R", -0.01, 0.12, 0.115, { out: 0.9, down: 0.7 });
    p.hand("L", 0.05, -0.02, 0.1, { out: 0.8, down: 0.8 });
    p.add("spine", 0.1 + jolt * 0.1);
    p.add("head", 0.04 + jolt * 0.12);
    Object.assign(p.face, { open: 0.2 + jolt * 0.6, lids: 0.9 });
  });
}

function sway(p, t, c, amount = 1) {
  const s = sin(t * 0.55 + c.seed);
  p.body(s * 0.012 * amount, -0.006 - Math.abs(s) * 0.003 + sin(t * 1.7 + c.seed) * 0.0012, 0);
  p.rot("hips", 0, s * 0.05, -s * 0.03 * amount);
  return s;
}

function idle(p, t, c) {
  const s = sway(p, t, c);
  breathe(p, t, c);
  p.add("spine", 0, -s * 0.04, s * 0.03);
  p.stand(0.056, 0.008);
  relaxedArms(p, t + c.seed);
  const cycle = 6.5 + (c.seed % 3);
  const slot = Math.floor((t + c.seed) / cycle);
  const local = ((t + c.seed) % cycle) / cycle;
  const w = smooth(0.05, 0.16, local) * smooth(0.95, 0.82, local);
  if (c.ill) return cough(p, t, c);
  if (c.grief) return gesture(p, 1, () => {
    p.hand("L", 0.012, -0.06, 0.1, { out: 0.9, down: 0.8 });
    p.hand("R", -0.012, -0.05, 0.108, { out: 0.9, down: 0.8 });
  });
  const variant = hash(slot + c.seed * 31) % (c.child ? 9 : 7);
  if (variant === 0) {
    gesture(p, w, () => {
      p.hand("L", 0.075, -0.1, 0.05, { out: 1, down: 0.1, back: 0.6 });
      p.hand("R", -0.075, -0.1, 0.05, { out: 1, down: 0.1, back: 0.6 });
      p.add("chest", -0.06);
    });
  } else if (variant === 1) {
    gesture(p, w, () => {
      p.hand("R", -0.05 + sin(t * 14) * 0.008, 0.245, 0.02, { out: 1, down: 0.1, back: 0.2 });
      p.add("head", 0.08, 0.2, -0.16);
    });
  } else if (variant === 2) {
    gesture(p, w, () => {
      p.hand("L", 0.02, -0.075, -0.1, { out: 1, down: 0.4, back: 0.2 });
      p.hand("R", -0.02, -0.085, -0.1, { out: 1, down: 0.4, back: 0.2 });
      p.add("head", -0.12, sin(t * 0.8) * 0.4, 0);
    });
  } else if (variant === 3) {
    gesture(p, w, () => {
      p.hand("L", 0.085, 0.25, 0.0, { out: 1, down: -0.2 });
      p.hand("R", -0.085, 0.25, 0.0, { out: 1, down: -0.2 });
      p.add("spine", -0.14);
      p.add("head", -0.2);
      p.face.open = 0.75;
      p.face.lids = 0.8;
    });
  } else if (variant === 4) {
    gesture(p, w, () => {
      p.hand("L", -0.055, 0.0, 0.08, { out: 0.8, down: 0.7, back: 0 });
      p.hand("R", 0.05, -0.015, 0.095, { out: 0.8, down: 0.7, back: 0 });
    });
  } else if (variant > 6) {
    gesture(p, w, () => {
      const hop = Math.abs(sin(t * 7));
      p.body(0, hop * 0.05 - 0.01, 0);
      p.hand("L", 0.13, 0.16 + hop * 0.08, 0.05, { out: 1, down: 0.3 });
      p.hand("R", -0.13, 0.16 + hop * 0.08, 0.05, { out: 1, down: 0.3 });
      Object.assign(p.face, { smile: 1, open: 0.5, browLift: 0.6 });
    });
  }
}

const saved = [];
function gesture(p, w, fn) {
  if (w <= 0.001) return;
  for (let i = 0; i < p.q.length; i++) (saved[i] ||= p.q[i].clone()).copy(p.q[i]);
  const face = { ...p.face };
  const lookFree = p.lookFree;
  fn();
  for (let i = 0; i < p.q.length; i++) p.q[i].slerpQuaternions(saved[i], p.q[i], w);
  for (const k in face) p.face[k] = lerp(face[k], p.face[k], w);
  p.lookFree = lerp(lookFree, p.lookFree, w);
}

export function gait(speed) {
  const cadence = clamp(1.25 + speed * 0.42, 1.2, 3.5);
  const stride = Math.max(speed, 0.05) / cadence;
  const amplitude = Math.min(stride * 0.31, 0.155);
  const duty = clamp((2 * amplitude) / stride, 0.16, 0.62);
  return { cadence, stride, amplitude, duty, run: smooth(1.7, 3.4, speed) };
}

export function footPath(phase, g) {
  const ph = ((phase % 1) + 1) % 1;
  if (ph < g.duty) {
    const k = ph / g.duty;
    const late = smooth(0.62, 1, k);
    return { z: lerp(g.amplitude, -g.amplitude, k), y: late * 0.022, pitch: lerp(-0.32, 0, smooth(0, 0.22, k)) + late * 0.62, planted: true };
  }
  const k = (ph - g.duty) / (1 - g.duty);
  const forward = k * k * (3 - 2 * k);
  const lift = lerp(0.045, 0.12, g.run);
  return { z: lerp(-g.amplitude, g.amplitude, forward) - sin(k * Math.PI) * 0.03 * g.run, y: lerp(0.022, 0, k) + sin(k * Math.PI) ** 1.1 * lift, pitch: lerp(0.62, -0.32, smooth(0.1, 0.85, k)) + sin(k * Math.PI) * 0.35 * g.run, planted: false };
}

function locomotion(p, t, c, { armSwing = 1, lean = 1 } = {}) {
  const g = (c.stride ?? gait)(c.speed);
  const ph = c.phase;
  const a = ph * TAU;
  const L = footPath(ph, g);
  const R = footPath(ph + 0.5, g);
  const tired = Math.max(smooth(0.4, 0.1, Math.min(c.energy, c.mood)), (c.ill || 0) * 0.9, (c.grief || 0) * 0.7);
  const skip = c.child && !c.carry ? smooth(0.55, 0.8, c.mood) * (1 - tired) : 0;
  const bob = cos((ph - g.duty * 0.5) * TAU * 2);
  p.body(sin(a - g.duty * Math.PI) * -0.011 * (1 - g.run), -0.022 - g.run * 0.012 + bob * lerp(0.009, -0.02, g.run) + skip * Math.abs(sin(a)) * 0.03, 0);
  const twist = cos(a - g.duty * 0.4) * lerp(0.12, 0.22, g.run);
  p.rot("hips", 0.04 * g.run, -twist, sin(a) * 0.035);
  p.rot("spine", (0.04 + g.run * 0.13) * lean + tired * 0.16, twist * 0.9, -sin(a) * 0.03);
  p.rot("chest", (0.02 + g.run * 0.08) * lean + tired * 0.12, twist * 0.8, 0);
  p.rot("neck", -g.run * 0.08, -twist * 0.35, 0);
  p.rot("head", -g.run * 0.1 + tired * 0.14 + sin(a * 2) * 0.012, -twist * 0.35, sin(a) * 0.02);
  const width = lerp(0.043, 0.03, g.run);
  p.foot("L", width, Math.max(0, L.y) + c.footL, L.z, { pitch: L.pitch, yaw: 0.06 });
  p.foot("R", -width, Math.max(0, R.y) + c.footR, R.z, { pitch: R.pitch, yaw: -0.06 });
  const swing = cos(a - 0.35) * lerp(0.42, 0.85, g.run) * armSwing * (1 - tired * 0.5) * (1 + skip * 0.5);
  const bend = lerp(0.35, 1.45, g.run);
  p.rot("armL", swing, 0, lerp(0.13, 0.2, g.run));
  p.rot("armR", -swing, 0, -lerp(0.13, 0.2, g.run));
  p.rot("foreL", -bend + Math.min(0, swing) * 0.4, 0.15, 0);
  p.rot("foreR", -bend - Math.max(0, swing) * 0.4, -0.15, 0);
  mien(p, c);
}

function hold(p, t, c) {
  const jog = sin(c.phase * TAU * 2) * 0.006 * (c.moving ? 1 : 0);
  p.hand("L", 0.066, -0.095 + jog, 0.1, { out: 0.9, down: 0.6, back: 0.5 }).grip("L", [-1, 0.1, 0.3], [0, 0.2, 1]);
  p.hand("R", -0.066, -0.095 + jog, 0.1, { out: 0.9, down: 0.6, back: 0.5 }).grip("R", [1, 0.1, 0.3], [0, 0.2, 1]);
  p.add("chest", -0.07);
}

function shoulderTool(p) {
  p.hand("R", -0.088, -0.02, 0.095, { out: 0.7, down: 0.9 }).grip("R", [-0.08, 0.75, -0.62], [0.2, 0.5, 0.8]);
}

function walk(p, t, c) {
  locomotion(p, t, c);
  if (c.carry) hold(p, t, c);
  else if (c.shoulder) shoulderTool(p);
  else if (c.lantern) lanternArm(p, c);
}

function lanternArm(p, c) {
  p.hand("L", 0.12, -0.045 + sin(c.phase * TAU * 2) * 0.005, 0.12, { out: 0.7, down: 0.8 }).grip("L", [0, 0, 1], [0, -0.3, 1]);
}

function stand(p, t, c) {
  idle(p, t, c);
  if (c.carry) hold(p, t, c);
  else if (c.lantern) lanternArm(p, c);
}

function panic(p, t, c) {
  locomotion(p, t, { ...c, speed: Math.max(c.speed, 1.2) }, { lean: 0.6 });
  const w = sin(t * 19);
  p.hand("L", 0.11 + w * 0.03, 0.27, 0.03 + cos(t * 17) * 0.03, { out: 1, down: 0.1 });
  p.hand("R", -0.11 + w * 0.03, 0.27, 0.03 - cos(t * 17) * 0.03, { out: 1, down: 0.1 });
  Object.assign(p.face, { smile: -0.9, open: 0.9, wide: 0.2, browLift: 0.9, browAngry: -0.7, lids: -0.4 });
}

function chop(p, t, c) {
  const k = (t % 1.25) / 1.25;
  const [yaw, bend, rx, ry, rz, dx, dy, dz, drop] = keys(k, [
    key(0, [0.32, 0.12, 0.03, -0.03, 0.19, 0.35, 0.12, 0.93, 0.02]), key(0.12, [0.26, 0.1, 0.03, -0.02, 0.185, 0.35, 0.16, 0.93, 0.018]),
    key(0.58, [-0.85, -0.06, -0.12, 0.14, 0.09, -0.62, 0.72, 0.1, 0]), key(0.7, [-0.95, -0.08, -0.12, 0.15, 0.08, -0.7, 0.7, 0.0, 0]),
    key(0.86, [0.42, 0.15, 0.045, -0.04, 0.19, 0.45, 0.06, 0.88, 0.028], "strike"), key(1, [0.32, 0.12, 0.03, -0.03, 0.19, 0.35, 0.12, 0.93, 0.02]),
  ]);
  p.body(0, -0.022 - drop, 0);
  p.rot("hips", 0, yaw * 0.25, 0);
  p.rot("spine", bend, yaw * 0.4, 0);
  p.rot("chest", bend * 0.7, yaw * 0.35, 0);
  p.rot("head", -bend * 0.6, -yaw * 0.75, 0);
  p.foot("L", 0.075, 0, 0.055, { yaw: 0.3 });
  p.foot("R", -0.075, 0, -0.05, { yaw: -0.4 });
  both(p, [rx, ry, rz], [dx, dy, dz], [0.95, -0.1, 0.35], -0.085);
  Object.assign(p.face, { smile: 0.1, browAngry: 0.45, open: bump(k, 0.7, 0.86, 1) * 0.35 });
  p.lookFree = 0.25;
}

function mine(p, t) {
  const k = (t % 1.35) / 1.35;
  const [bend, ry, rz, dy, dz, drop] = keys(k, [
    key(0, [0.5, -0.03, 0.17, 0.12, 0.99, 0.05]), key(0.1, [0.46, -0.02, 0.17, 0.2, 0.97, 0.05]), key(0.56, [-0.2, 0.24, 0.05, 0.75, -0.66, 0.006]), key(0.68, [-0.24, 0.26, 0.04, 0.6, -0.8, 0.004]),
    key(0.85, [0.56, -0.05, 0.17, 0.02, 1, 0.062], "strike"), key(1, [0.5, -0.03, 0.17, 0.12, 0.99, 0.05]),
  ]);
  p.body(0, -0.015 - drop, -0.02);
  p.rot("hips", bend * 0.3);
  p.rot("spine", bend * 0.5, 0.06, 0);
  p.rot("chest", bend * 0.35, 0.05, 0);
  p.rot("head", -bend * 0.4);
  p.foot("L", 0.08, 0, 0.07, { yaw: 0.25 });
  p.foot("R", -0.08, 0, -0.06, { yaw: -0.35 });
  both(p, [-0.02, ry, rz], [0.06, dy, dz], [0, -dz, dy], -0.085);
  Object.assign(p.face, { smile: -0.05, browAngry: 0.6, open: bump(k, 0.68, 0.85, 1) * 0.4 });
  p.lookFree = 0.2;
}

function hoe(p, t) {
  const k = (t % 1.5) / 1.5;
  const [bend, ry, rz, dy, dz] = keys(k, [
    key(0, [0.42, 0.0, 0.13, -0.42, 0.9]), key(0.45, [0.05, 0.12, 0.13, 0.35, 0.93]), key(0.55, [0.02, 0.13, 0.13, 0.42, 0.9]), key(0.72, [0.45, -0.01, 0.16, -0.5, 0.87], "strike"), key(1, [0.42, 0.0, 0.1, -0.42, 0.9]),
  ]);
  p.body(0, -0.03 - bend * 0.04, -0.015);
  p.rot("hips", bend * 0.35, -0.15, 0);
  p.rot("spine", bend * 0.5, 0.05, 0);
  p.rot("chest", bend * 0.25);
  p.rot("head", -bend * 0.15);
  p.foot("L", 0.07, 0, 0.08, { yaw: 0.2 });
  p.foot("R", -0.07, 0, -0.07, { yaw: -0.35 });
  both(p, [-0.01, ry, rz], [0.08, dy, dz], [0, -dz, dy], -0.11);
  p.face.smile = 0.2;
  p.lookFree = 0.25;
}

function squat(p, depth, lean, forward = 0) {
  p.body(0, -depth, -depth * 0.25 + forward);
  p.rot("hips", lean * 0.5);
  p.rot("spine", lean * 0.35);
  p.rot("chest", lean * 0.25);
  p.rot("head", -lean * 0.45);
  p.foot("L", 0.075, 0, 0.045, { yaw: 0.35, knee: 0.4 });
  p.foot("R", -0.075, depth > 0.1 ? 0.012 : 0, -0.035, { yaw: -0.35, knee: 0.4, pitch: depth > 0.1 ? 0.3 : 0 });
}

function pick(p, t, c) {
  const k = (t % 1.7) / 1.7;
  const left = Math.floor(t / 1.7 + c.seed) % 2 === 0;
  const reach = bump(k, 0.05, 0.35, 0.6);
  const store = bump(k, 0.55, 0.78, 1);
  squat(p, 0.05 + 0.02 * sin(t * 0.8), 0.32 + reach * 0.14);
  const s = left ? 1 : -1;
  const wiggle = sin(t * 26) * 0.006 * bump(k, 0.28, 0.4, 0.52);
  p.hand(left ? "L" : "R", s * lerp(0.05, 0.03, store) + wiggle, lerp(-0.03, 0.02, reach) - store * 0.07, lerp(0.1, 0.205, reach) - store * 0.02);
  p.hand(left ? "R" : "L", s * -0.045, -0.085, 0.12, { out: 0.9 }).grip(left ? "R" : "L", [s, 0.1, 0.2], [0, 0.1, 1]);
  p.add("head", 0.12, s * 0.1 * reach, 0);
  p.face.smile = 0.35;
  p.lookFree = 0.3;
}

function harvest(p, t) {
  const k = (t % 1.3) / 1.3;
  const sweep = keys(k, [key(0, [-1]), key(0.3, [-1.1]), key(0.55, [1], "strike"), key(0.7, [0.9]), key(1, [-1])])[0];
  squat(p, 0.075, 0.6);
  p.add("spine", 0, sweep * 0.22, 0);
  p.hand("R", -0.04 + sweep * 0.06, -0.09, 0.17).grip("R", [sweep * 0.6, -0.1, 0.8], [1, -0.2, 0]);
  p.hand("L", 0.055, -0.05, 0.185);
  p.face.smile = 0.25;
  p.lookFree = 0.3;
}

function sow(p, t) {
  const k = (t % 1.6) / 1.6;
  const fling = keys(k, [key(0, [0]), key(0.35, [0]), key(0.6, [1], "strike"), key(0.75, [1]), key(1, [0])])[0];
  sway(p, t, { seed: 0 }, 0.7);
  p.rot("spine", 0.12, lerp(0.25, -0.35, fling), 0);
  p.rot("chest", 0.08, lerp(0.15, -0.2, fling), 0);
  p.rot("head", 0.12, lerp(-0.2, 0.3, fling), 0);
  p.stand(0.06, 0.03);
  p.hand("L", 0.05, -0.1, 0.11, { out: 0.9 }).grip("L", [-1, 0.1, 0.2], [0, 0.1, 1]);
  p.hand("R", lerp(0.02, -0.19, fling), lerp(-0.07, 0.0, fling), lerp(0.12, 0.13, fling));
  p.face.smile = 0.45;
  p.lookFree = 0.5;
}

function water(p, t) {
  sway(p, t, { seed: 1 }, 0.6);
  p.rot("spine", 0.2, sin(t * 0.9) * 0.25, 0);
  p.rot("chest", 0.1);
  p.rot("head", 0.15);
  p.stand(0.065, 0.03);
  p.hand("R", -0.045, -0.05, 0.16).grip("R", [0.1, -0.32 + sin(t * 2) * 0.05, 1], [0, -1, 0]);
  p.hand("L", 0.05, -0.06, 0.16);
  p.face.smile = 0.4;
}

function hammer(p, t) {
  const k = (t % 0.78) / 0.78;
  const [ry, rz, dy, dz] = keys(k, [key(0, [-0.02, 0.19, 0.25, 0.97]), key(0.5, [0.15, 0.09, 0.95, -0.3]), key(0.62, [0.16, 0.08, 0.9, -0.42]), key(0.82, [-0.03, 0.195, 0.12, 0.99], "strike"), key(1, [-0.02, 0.19, 0.25, 0.97])]);
  const effort = smooth(0.62, 0.82, k) * smooth(1, 0.85, k);
  const crouch = 0.02 + (Math.floor(t / 4.7) % 2) * 0.075;
  squat(p, crouch, 0.24 + effort * 0.1);
  p.add("spine", 0, lerp(-0.18, 0.1, effort), 0);
  p.hand("R", -0.05, ry, rz).grip("R", [0.12, dy, dz], [0.1, -dz, dy]);
  p.hand("L", 0.04, -0.05, 0.175);
  Object.assign(p.face, { smile: 0.15, browAngry: 0.25, lids: effort * 0.4 });
  p.lookFree = 0.3;
}

function fish(p, t) {
  const k = (t % 7) / 7;
  const pull = bump(k, 0.78, 0.86, 1);
  const cast = bump(k, 0.0, 0.06, 0.14);
  const nibble = bump(k, 0.62, 0.7, 0.8) * sin(t * 22) * 0.05;
  sway(p, t, { seed: 2 }, 0.8);
  p.rot("spine", -pull * 0.22 - cast * 0.12 + 0.03, 0.1, 0);
  p.rot("chest", -pull * 0.12 - cast * 0.1);
  p.rot("head", 0.06 - pull * 0.05);
  p.stand(0.07, 0.035);
  const up = 0.42 + pull * 0.7 + cast * 0.9 + nibble;
  both(p, [-0.02, -0.045 + pull * 0.05 + cast * 0.12, 0.13 - cast * 0.05], [0.05, up, 1 - cast * 0.8], [0, -1, up], -0.09);
  Object.assign(p.face, { smile: 0.25 + pull * 0.7, open: pull * 0.6, browLift: pull * 0.6 });
  p.lookFree = 0.35;
}

function cook(p, t) {
  const a = t * 3.1;
  const taste = bump((t % 9) / 9, 0.8, 0.88, 0.98);
  sway(p, t, { seed: 3 }, 0.8);
  p.rot("spine", 0.13 * (1 - taste), 0.05, 0);
  p.rot("chest", 0.08);
  p.rot("head", 0.16 - taste * 0.22, 0, 0);
  p.stand(0.06, 0.012);
  p.hand("R", -0.02 + sin(a) * 0.03 * (1 - taste), lerp(0.0, 0.135, taste), 0.16 + cos(a) * 0.028 * (1 - taste)).grip("R", [lerp(0, 0.75, taste), lerp(-1, 0.4, taste), lerp(0.25, 0.1, taste)], [0.1, lerp(0, 0.6, taste), lerp(1, -0.5, taste)]);
  p.hand("L", 0.09, -0.09, 0.06, { out: 1, down: 0.2 });
  Object.assign(p.face, { smile: 0.3 + taste * 0.5, lids: taste * 0.9, open: taste * 0.25 });
  p.lookFree = 0.4;
}

function eat(p, t, c) {
  const k = (t % 1.5) / 1.5;
  const lift = smooth(0.1, 0.4, k) * smooth(0.8, 0.58, k);
  if (c.seated) seat(p, t);
  else {
    sway(p, t, c, 0.7);
    p.stand();
    p.rot("spine", 0.05);
  }
  p.rot("chest", 0.05);
  p.rot("head", 0.12 - lift * 0.06);
  p.hand("L", 0.03, -0.01, 0.115, { out: 0.9 }).grip("L", [-0.35, 0, 1], [0, 0, 1]);
  p.grip("L", [-0.1, 0.05, 1], [0, -1, 0]);
  p.hand("R", lerp(-0.02, -0.012, lift), lerp(0.03, 0.145, lift), lerp(0.13, 0.155, lift), { out: 1, down: 0.4 });
  const chew = k > 0.55 || k < 0.1 ? Math.abs(sin(t * 11)) * 0.18 : 0;
  Object.assign(p.face, { smile: 0.55, open: lift * 0.65 + chew, lids: lift * 0.25, wide: chew * 0.4 });
  p.lookFree = 0.4;
}

function drink(p, t, c) {
  const sip = bump((t % 5) / 5, 0.2, 0.34, 0.52);
  seat(p, t);
  p.rot("head", -sip * 0.3, sin(t * 0.4) * 0.25 * (1 - sip), 0);
  p.hand("R", lerp(-0.08, -0.01, sip), lerp(-0.03, 0.13, sip), lerp(0.15, 0.135, sip), { out: 0.9 }).grip("R", [0.2, sip * 0.7, 1], [0, -1, sip]);
  p.hand("L", 0.075, 0.33, 0.12, { root: true, out: 0.9 });
  Object.assign(p.face, { smile: 0.6 + (c.mood - 0.5) * 0.5, lids: sip * 0.6 });
}

function seat(p, t) {
  p.body(0, -0.165 + sin(t * 1.5) * 0.0012, -0.02);
  p.rot("hips", -0.04);
  p.rot("spine", 0.05);
  p.rot("chest", 0.03 - sin(t * 1.5) * 0.015);
  p.foot("L", 0.062, 0, 0.15, { yaw: 0.2 });
  p.foot("R", -0.062, 0, 0.165, { yaw: -0.22 });
}

function sit(p, t, c) {
  seat(p, t);
  p.rot("head", 0.03, sin(t * 0.33 + c.seed) * 0.3, sin(t * 0.5) * 0.04);
  p.hand("L", 0.068, 0.335, 0.12, { root: true, out: 0.9 });
  p.hand("R", -0.068, 0.335, 0.125, { root: true, out: 0.9 });
  p.face.smile = 0.3 + (c.mood - 0.4);
}

function sleep(p, t, c) {
  const breath = sin(t * 1.15 + c.seed);
  p.body(0, -0.305, 0.12);
  p.rot("hips", -Math.PI / 2 + 0.03);
  p.rot("spine", 0.04 + breath * 0.012);
  p.rot("chest", 0.06 - breath * 0.03);
  p.rot("neck", 0.12);
  p.rot("head", 0.16, 0.3, 0);
  p.rot("thighL", -0.12, 0, 0.09);
  p.rot("thighR", -0.06, 0, -0.09);
  p.rot("shinL", 0.2);
  p.rot("shinR", 0.1);
  p.rot("footL", 0.3);
  p.rot("footR", 0.3);
  p.hand("L", -0.015, -0.055 + breath * 0.004, 0.09, { out: 1, down: 0.2 });
  p.hand("R", 0.02, -0.075 + breath * 0.004, 0.092, { out: 1, down: 0.2 });
  Object.assign(p.face, { smile: 0.25, lids: 1, blink: 1, open: 0.12 + Math.max(0, breath) * 0.16 });
  p.lookFree = 0;
}

function speechGestures(p, t, c, strength = 1) {
  const beat = t * 2.3 + c.seed;
  const which = hash(Math.floor(t / 2.4) + c.seed * 7) % 5;
  const w = smooth(0, 0.25, (t % 2.4) / 2.4) * smooth(1, 0.78, (t % 2.4) / 2.4) * strength;
  gesture(p, w, () => {
    if (which === 0) {
      p.hand("R", -0.13 - sin(beat) * 0.02, -0.02 + sin(beat * 2) * 0.03, 0.13).grip("R", [0.3, 0.2, 0.6], [-0.5, 0.2, 1]);
      p.hand("L", 0.13 + sin(beat) * 0.02, -0.02 + sin(beat * 2) * 0.03, 0.13).grip("L", [-0.3, 0.2, 0.6], [0.5, 0.2, 1]);
    } else if (which === 1) {
      p.hand("R", -0.06, 0.05 + sin(beat * 3) * 0.02, 0.17).grip("R", [0.3, 1, 0.1], [0, 0.3, 1]);
    } else if (which === 2) {
      p.hand("L", 0.03, 0.02, 0.1);
      p.add("head", 0.06, 0, 0.12);
    } else if (which === 3) {
      p.hand("R", -0.17, 0.06, 0.09 + sin(beat * 1.5) * 0.02);
      p.add("chest", 0, -0.16, 0);
    } else {
      p.hand("R", -0.12, 0.03, 0.1, { out: 1, down: 0.5 }).grip("R", [0.2, 1, 0.2], [-1, 0.2, 0.6]);
      p.hand("L", 0.12, 0.03, 0.1, { out: 1, down: 0.5 }).grip("L", [-0.2, 1, 0.2], [1, 0.2, 0.6]);
      p.add("chest", -0.05);
      p.add("head", 0, 0, 0.1);
    }
  });
  speechFace(p, t + c.seed);
  p.face.browLift += sin(t * 1.9) * 0.3;
  p.add("head", sin(beat * 2) * 0.035, sin(beat * 0.7) * 0.06, sin(beat) * 0.03);
}

const VOICES = {
  warm: { smile: 0.8, browLift: 0.35, lean: 0.05 },
  playful: { smile: 1, browLift: 0.6, lean: 0.02, tilt: 0.12 },
  neutral: { smile: 0.25, browLift: 0.1, lean: 0 },
  cold: { smile: -0.3, lids: 0.28, browAngry: 0.25, browLift: 0, lean: -0.07 },
  hostile: { smile: -0.8, browAngry: 1, browLift: -0.2, lean: 0.13 },
};
const HEARD = {
  warm: { smile: 0.75, browLift: 0.3, lean: 0.03 },
  playful: { smile: 1, open: 0.25, browLift: 0.4, lean: -0.03, laugh: 1 },
  cold: { smile: -0.25, browAngry: 0.15, lean: -0.05 },
  hostile: { smile: -0.6, browAngry: 0.5, browLift: 0.4, lean: -0.13, guard: 1 },
};

function talk(p, t, c) {
  sway(p, t, c, 0.8);
  breathe(p, t, c);
  p.stand(0.058, 0.01);
  relaxedArms(p, t);
  if (c.carry) hold(p, t, c);
  const manner = (c.speaking ? VOICES : HEARD)[c.tone];
  if (c.speaking && c.tone === "hostile" && !c.carry) scold(p, t);
  if (c.speaking) speechGestures(p, t, c, c.carry ? 0 : c.tone === "hostile" ? 0.35 : c.tone === "cold" ? 0.45 : 1);
  else attend(p, t, c, manner);
  if (manner) {
    const { lean = 0, tilt = 0, laugh, guard, open, ...face } = manner;
    p.add("spine", lean);
    p.add("head", -lean * 0.6, 0, tilt * sin(t * 1.3));
    for (const k in face) p.face[k] = lerp(p.face[k], face[k], 0.85);
    if (open) p.face.open = Math.max(p.face.open, open * Math.max(0, sin(t * 1.1)));
  }
  if (c.ill) p.face.lids = 0.45;
  p.lookFree = 1;
}

function scold(p, t) {
  const jab = Math.max(0, sin(t * 7.5));
  p.hand("R", -0.05, 0.03 + jab * 0.02, 0.14 + jab * 0.045, { out: 0.8, down: 0.6 }).grip("R", [0.1, 0.3, 1], [0, 1, -0.2]);
  p.hand("L", 0.085, -0.1, 0.05, { out: 1, down: 0.1, back: 0.6 });
}

function attend(p, t, c, manner) {
  const slot = Math.floor(t / 4.2);
  const local = (t % 4.2) / 4.2;
  const w = smooth(0.04, 0.2, local) * smooth(0.98, 0.8, local);
  const which = hash(slot + c.seed * 13) % 5;
  if (!c.carry && manner?.guard) gesture(p, 1, () => {
    p.hand("L", -0.055, 0.0, 0.085, { out: 0.8, down: 0.7, back: 0 });
    p.hand("R", 0.05, -0.015, 0.1, { out: 0.8, down: 0.7, back: 0 });
  });
  else if (!c.carry && which === 0) gesture(p, w, () => {
    p.hand("R", -0.02, 0.095, 0.115, { out: 0.7, down: 0.9 });
    p.hand("L", -0.02, -0.03, 0.09, { out: 0.9, down: 0.7 });
    p.add("head", 0.03, 0, 0.1);
  });
  else if (!c.carry && which === 1) gesture(p, w, () => {
    p.hand("L", 0.075, -0.1, 0.05, { out: 1, down: 0.1, back: 0.6 });
    p.add("hips", 0, 0.12, 0.03);
  });
  else if (!c.carry && which === 2) gesture(p, w, () => {
    p.hand("L", 0.012, -0.07, 0.1, { out: 0.9, down: 0.8 });
    p.hand("R", -0.012, -0.062, 0.106, { out: 0.9, down: 0.8 });
  });
  const nod = bump((t % 3.1) / 3.1, 0.3, 0.42, 0.62);
  const shakes = manner?.lean < -0.04 && !manner.laugh;
  p.add("head", shakes ? 0 : sin(t * 9) * 0.09 * nod, shakes ? sin(t * 8) * 0.12 * nod : 0, sin(t * 0.7 + c.seed) * 0.07);
  if (manner?.laugh) p.add("chest", Math.abs(sin(t * 11)) * 0.05 * Math.max(0, sin(t * 1.1)));
  p.face.browLift += nod * 0.35;
}

function stare(p, t, c) {
  sway(p, t, c, 0.4);
  p.rot("spine", -0.05 - c.fear * 0.08);
  p.rot("chest", -0.03);
  p.stand(0.055, 0.02);
  if (c.awe > 0.35 || c.fear > 0.5) {
    p.hand("L", 0.05, 0.03, 0.1, { out: 0.8 });
    p.hand("R", -0.045, 0.045, 0.1, { out: 0.8 });
  } else relaxedArms(p, t);
  Object.assign(p.face, { smile: 0.1 - c.fear * 0.7, open: 0.28 + c.awe * 0.2, browLift: 0.9, browAngry: -c.fear * 0.6, lids: -0.4 });
}

function wave(p, t, c) {
  sway(p, t, c);
  breathe(p, t, c);
  p.stand();
  relaxedArms(p, t);
  p.hand("R", -0.16 + sin(t * 9) * 0.035, 0.24, 0.05, { out: 1, down: 0.5, back: 0 }).grip("R", [0.3, 0.1, 1], [-0.1 + sin(t * 9) * 0.4, 1, 0.1]);
  p.add("head", -0.05, 0, 0.09);
  p.add("chest", 0, 0.08, 0.05);
  Object.assign(p.face, { smile: 1, open: 0.35, browLift: 0.5 });
}

function kneelBase(p, lean) {
  p.body(0, -0.2, -0.01);
  p.rot("hips", lean * 0.5);
  p.rot("spine", lean * 0.4);
  p.rot("chest", lean * 0.3);
  p.foot("L", 0.05, 0.02, -0.19, { pitch: 1.35 });
  p.foot("R", -0.05, 0.02, -0.19, { pitch: 1.35 });
}

function kneel(p, t, c) {
  const bow = 0.5 + 0.5 * sin(t * 0.8 + c.seed);
  kneelBase(p, 0.22 + bow * 0.45);
  p.rot("head", 0.22 + bow * 0.25);
  p.hand("L", 0.015, 0.015, 0.12, { out: 1, down: 0.7, back: 0 }).grip("L", [-0.2, 0.3, 1], [0, 1, 0.3]);
  p.hand("R", -0.015, 0.015, 0.12, { out: 1, down: 0.7, back: 0 }).grip("R", [0.2, 0.3, 1], [0, 1, 0.3]);
  Object.assign(p.face, c.grief ? { smile: -0.7, lids: 0.8, browLift: 0.4, browAngry: -0.8 } : { smile: 0.2, lids: 0.85, browLift: 0.5 });
  p.lookFree = 0.25;
}

function pray(p, t, c) {
  const rise = smooth(-0.2, 0.7, sin(t * 0.7 + c.seed));
  kneelBase(p, lerp(0.25, -0.1, rise));
  p.rot("head", lerp(0.4, -0.35, rise));
  p.hand("L", lerp(0.014, 0.14, rise), lerp(0.02, 0.2, rise), lerp(0.12, 0.11, rise), { out: 1, down: 0.7, back: 0 }).grip("L", [lerp(-0.2, -1, rise), 0.3, 0.6], [0, 1, 0.2]);
  p.hand("R", lerp(-0.014, -0.14, rise), lerp(0.02, 0.2, rise), lerp(0.12, 0.11, rise), { out: 1, down: 0.7, back: 0 }).grip("R", [lerp(0.2, 1, rise), 0.3, 0.6], [0, 1, 0.2]);
  Object.assign(p.face, { smile: 0.3, lids: lerp(1, 0.1, rise), browLift: 0.7, open: rise * 0.2 });
  p.lookFree = 0.1;
}

function cower(p, t) {
  const shake = sin(t * 31) * 0.006;
  p.body(shake, -0.17, -0.03);
  p.rot("hips", 0.45);
  p.rot("spine", 0.42);
  p.rot("chest", 0.35);
  p.rot("head", 0.3, shake * 4, 0);
  p.foot("L", 0.06, 0, 0.03, { yaw: 0.2 });
  p.foot("R", -0.06, 0, -0.02, { yaw: -0.2 });
  p.hand("L", 0.07 + shake, 0.21, 0.09, { out: 1, down: 0.4, back: -0.4 });
  p.hand("R", -0.07 + shake, 0.21, 0.09, { out: 1, down: 0.4, back: -0.4 });
  Object.assign(p.face, { smile: -0.9, open: 0.4, wide: 0.5, browLift: 0.9, browAngry: -0.9, lids: 0.3 });
  p.lookFree = 0.3;
}

function cheer(p, t, c) {
  const hop = Math.abs(sin(t * 5.2 + c.seed));
  const air = Math.max(0, hop - 0.35) * 0.13;
  p.body(0, -0.05 * (1 - hop) + air, 0);
  p.rot("spine", -0.05);
  p.rot("chest", -0.08, sin(t * 2.6) * 0.15, 0);
  p.rot("head", -0.16);
  p.foot("L", 0.06, air, 0.01, { pitch: air * 5, yaw: 0.2 });
  p.foot("R", -0.06, air, -0.01, { pitch: air * 5, yaw: -0.2 });
  const pump = sin(t * 10.4 + c.seed) * 0.03;
  p.hand("L", 0.13, 0.26 + pump, 0.02, { out: 1, down: 0.2 });
  p.hand("R", -0.13, 0.26 - pump, 0.02, { out: 1, down: 0.2 });
  Object.assign(p.face, { smile: 1, open: 0.8, browLift: 0.7, lids: 0.15 });
}

function dance(p, t, c) {
  const beat = t * 4.6;
  const s = sin(beat);
  const bounce = Math.abs(s);
  const style = Math.floor(c.seed) % 3;
  p.body(s * 0.035, -0.045 + bounce * 0.03, 0);
  p.rot("hips", 0, s * 0.35, -s * 0.12);
  p.rot("spine", -0.02, -s * 0.2, s * 0.14);
  p.rot("chest", 0, -s * 0.2, s * 0.08);
  p.rot("head", sin(beat * 2) * 0.08, s * 0.15, s * 0.14);
  const liftL = Math.max(0, s) * 0.075;
  const liftR = Math.max(0, -s) * 0.075;
  p.foot("L", 0.07, liftL, 0.02 + liftL * 0.9, { pitch: liftL * 4, yaw: 0.35 });
  p.foot("R", -0.07, liftR, 0.02 + liftR * 0.9, { pitch: liftR * 4, yaw: -0.35 });
  if (style === 0) {
    p.hand("L", 0.15, 0.17 + s * 0.09, 0.05, { out: 1, down: 0.4 });
    p.hand("R", -0.15, 0.17 - s * 0.09, 0.05, { out: 1, down: 0.4 });
  } else if (style === 1) {
    p.hand("L", 0.08, -0.1, 0.05, { out: 1, down: 0.1, back: 0.6 });
    p.hand("R", -0.1 + s * 0.05, 0.25, 0.04, { out: 1, down: 0.2 });
  } else {
    p.hand("L", 0.03 + s * 0.09, 0.06 + cos(beat) * 0.05, 0.16);
    p.hand("R", -0.03 + s * 0.09, 0.06 - cos(beat) * 0.05, 0.16);
  }
  Object.assign(p.face, { smile: 1, open: 0.35 + bounce * 0.35, browLift: 0.5, lids: 0.1 });
}

function give(p, t, c) {
  const offer = smooth(0, 0.5, t % 2.6) * smooth(2.6, 2.1, t % 2.6);
  sway(p, t, c, 0.5);
  p.rot("spine", offer * 0.16);
  p.rot("chest", offer * 0.1);
  p.rot("head", -offer * 0.05);
  p.stand(0.06, 0.03);
  p.hand("L", 0.045, lerp(-0.09, -0.01, offer), lerp(0.1, 0.19, offer)).grip("L", [-1, 0.1, 0.3], [0, 0.25, 1]);
  p.hand("R", -0.045, lerp(-0.09, -0.01, offer), lerp(0.1, 0.19, offer)).grip("R", [1, 0.1, 0.3], [0, 0.25, 1]);
  Object.assign(p.face, { smile: 0.9, open: 0.15, browLift: 0.4 });
}

function heal(p, t) {
  squat(p, 0.09, 0.4);
  p.hand("L", 0.05 + sin(t * 2.2) * 0.03, -0.02 + cos(t * 2.2) * 0.025, 0.185).grip("L", [-1, 0, 0.3], [0, -0.2, 1]);
  p.hand("R", -0.05 - sin(t * 2.2) * 0.03, -0.02 - cos(t * 2.2) * 0.025, 0.185).grip("R", [1, 0, 0.3], [0, -0.2, 1]);
  Object.assign(p.face, { smile: 0.35, browLift: 0.4, lids: 0.2 });
}

function teach(p, t, c) {
  talk(p, t, { ...c, speaking: false });
  p.hand("L", 0.055, -0.03, 0.12, { out: 0.9 }).grip("L", [-0.15, 0.75, 0.5], [0, -0.3, 1]);
  const point = 0.5 + 0.5 * sin(t * 1.4);
  p.hand("R", lerp(-0.01, -0.13, point), lerp(-0.02, 0.17, point), lerp(0.15, 0.1, point)).grip("R", [0.2, 1, 0.3], [0, lerp(-0.2, 1, point), 1]);
  p.rot("head", lerp(0.18, -0.03, point), 0, 0);
  speechFace(p, t);
}

function speechFace(p, t) {
  const at = t * 7.2;
  const slot = Math.floor(at);
  const k = at - slot;
  const word = hash(Math.floor(at / 5) * 3 + 1) % 5;
  const rest = Math.floor(at) % 5 === word && word > 1 ? 0.12 : 1;
  const shape = hash(slot * 17 + 5);
  p.face.open = (0.05 + Math.sin(k * Math.PI) * (0.3 + (shape % 10) * 0.055)) * rest;
  p.face.wide = (((shape >> 4) % 10) / 5 - 1) * 0.6 * rest;
}

function speak(p, t, c) {
  sway(p, t, c, 0.6);
  p.rot("chest", -0.08, sin(t * 0.9) * 0.2, 0);
  p.rot("head", -0.04, sin(t * 0.7) * 0.3, 0);
  p.stand(0.07, 0.02);
  const beat = sin(t * 3.4);
  p.hand("R", -0.1, 0.17 + beat * 0.04, 0.12, { out: 1, down: 0.5 }).grip("R", [0.3, 0.6, 0.6], [0, 1, 0.3]);
  p.hand("L", 0.14, -0.01 - beat * 0.03, 0.12, { out: 1, down: 0.6 }).grip("L", [-0.3, 0.2, 0.8], [0.4, 0.3, 1]);
  speechFace(p, t);
  Object.assign(p.face, { smile: 0.35, browAngry: 0.2, browLift: 0.4 });
}

function vote(p, t, c) {
  sway(p, t, c, 0.5);
  p.rot("chest", -0.05, 0, 0.07);
  p.rot("head", -0.05);
  p.stand();
  relaxedArms(p, t);
  p.hand("R", -0.115, 0.29 + sin(t * 3) * 0.004, 0.02, { out: 1, down: 0.1, back: -0.2 }).grip("R", [0.2, 0.1, 1], [0, 1, 0.1]);
  Object.assign(p.face, { smile: 0.45, browLift: 0.4 });
}

function fight(p, t) {
  const k = (t % 1.05) / 1.05;
  const thrust = keys(k, [key(0, [0]), key(0.45, [-0.35]), key(0.62, [1], "strike"), key(0.75, [0.9]), key(1, [0])])[0];
  p.body(0, -0.055, thrust * 0.035);
  p.rot("hips", 0.05, -0.45, 0);
  p.rot("spine", 0.12 + thrust * 0.12, 0.1 + thrust * 0.2, 0);
  p.rot("chest", 0.05, 0.1 + thrust * 0.15, 0);
  p.rot("head", -0.05, 0.2 - thrust * 0.2, 0);
  p.foot("L", 0.065, 0, 0.12, { yaw: 0.1 });
  p.foot("R", -0.08, 0, -0.11, { yaw: -0.8 });
  both(p, [-0.05, -0.02, 0.07 + thrust * 0.09], [0.14, 0.02, 1], [0, -1, 0], 0.09);
  Object.assign(p.face, { smile: -0.5, open: 0.25 + Math.max(0, thrust) * 0.5, browAngry: 1 });
  p.lookFree = 0.6;
}

function guard(p, t, c) {
  sway(p, t, c, 0.5);
  p.rot("chest", -0.06);
  p.rot("head", -0.02, sin(t * 0.45 + c.seed) * 0.6, 0);
  p.stand(0.065, 0);
  relaxedArms(p, t);
  p.hand("R", -0.155, 0.02, 0.07, { out: 1, down: 0.7 }).grip("R", [0, 1, 0.02], [0, 0, 1]);
  p.face.browAngry = 0.2;
}

function stoop(p, t) {
  const w = bump(t % 1.2, 0, 0.42, 1.15);
  squat(p, 0.02 + w * 0.11, 0.1 + w * 0.6);
  p.hand("L", 0.065, -0.09 - w * 0.03, 0.12 + w * 0.055, { out: 0.9 }).grip("L", [-1, 0, 0.3], [0, -0.2, 1]);
  p.hand("R", -0.065, -0.09 - w * 0.03, 0.12 + w * 0.055, { out: 0.9 }).grip("R", [1, 0, 0.3], [0, -0.2, 1]);
  p.face.smile = 0.2;
}

function hurl(p, t) {
  const k = (t % 1.6) / 1.6;
  const [yaw, bend, rx, ry, rz, up] = keys(k, [key(0, [-0.5, 0, -0.13, 0.13, 0.0, 0.1]), key(0.45, [-0.85, -0.14, -0.13, 0.17, -0.07, 0.22]), key(0.62, [0.45, 0.24, -0.04, 0.13, 0.19, -0.1], "strike"), key(0.75, [0.4, 0.22, -0.02, 0.05, 0.19, -0.3]), key(1, [-0.5, 0, -0.13, 0.13, 0.0, 0.1])]);
  p.body(0, -0.045, bend * 0.12);
  p.rot("hips", 0, yaw * 0.3, 0);
  p.rot("spine", bend * 0.7, yaw * 0.4, 0);
  p.rot("chest", bend * 0.5, yaw * 0.3, 0);
  p.rot("head", -bend * 0.4, -yaw * 0.8, 0);
  p.foot("L", 0.06, 0, 0.12, { yaw: 0.1 });
  p.foot("R", -0.07, 0, -0.1, { yaw: -0.7 });
  p.hand("R", rx, ry, rz, { out: 0.8, down: 0.7 }).grip("R", [sin(-yaw) * 0.9, up, cos(yaw)], [0, -1, up]);
  p.hand("L", 0.09, 0.08 - bend * 0.3, 0.17 - Math.max(0, bend) * 0.35);
  Object.assign(p.face, { browAngry: 0.7, open: 0.2 + Math.max(0, bend), smile: -0.1 });
  p.lookFree = 0.5;
}

function toss(p, t) {
  const k = (t % 0.95) / 0.95;
  const [yaw, bend, y, z, tip] = keys(k, [key(0, [-0.5, 0.2, -0.09, 0.04, 0.2]), key(0.4, [-0.75, 0.25, -0.08, 0, 0.1]), key(0.62, [0.5, -0.02, 0.06, 0.2, -0.75], "strike"), key(1, [-0.5, 0.2, -0.09, 0.04, 0.2])]);
  p.body(0, -0.05, bend * 0.1);
  p.rot("hips", 0, yaw * 0.3, 0);
  p.rot("spine", bend, yaw * 0.4, 0);
  p.rot("chest", bend * 0.4, yaw * 0.3, 0);
  p.foot("L", 0.07, 0, 0.1, { yaw: 0.1 });
  p.foot("R", -0.07, 0, -0.09, { yaw: -0.6 });
  p.hand("R", -0.05, y, z + 0.05, { out: 0.9, down: 0.7 }).grip("R", [0, tip * 0.4 + 0.5, 1 - tip], [0, 1, -tip]);
  p.hand("L", 0.04, y + 0.01, z + 0.06, { out: 0.9, down: 0.7 });
  Object.assign(p.face, { browAngry: 0.5, browLift: 0.4, open: 0.35, smile: -0.3, lids: -0.2 });
  p.lookFree = 0.5;
}

function survey(p, t, c) {
  stand(p, 0.5, { ...c, carry: null });
  p.rot("spine", -0.04, sin(t * 1.3) * 0.4, 0);
  p.hand("R", -0.045, 0.2, 0.12, { out: 1, down: 0.5 }).grip("R", [0.2, 0, 1], [1, 0.1, 0.2]);
  p.hand("L", 0.085, -0.1, 0.05, { out: 1, down: 0.1, back: 0.6 });
  p.face.smile = 0.3;
  p.lookFree = 0.3;
}

function craft(p, t, c) {
  hammer(p, t, c);
}

function think(p, t, c) {
  sway(p, t, c, 0.7);
  breathe(p, t, c);
  p.stand();
  p.hand("R", -0.02, 0.095, 0.12, { out: 0.6, down: 1, back: 0 });
  p.hand("L", -0.05, -0.05, 0.1, { out: 0.8, down: 0.6, back: 0 });
  p.add("head", -0.08, 0.18, 0.1);
  p.face.browLift = 0.4;
  p.face.lookY = 0.5;
  p.face.lookX = 0.4;
  p.lookFree = 0.3;
}

function paint(p, t, c) {
  sway(p, t, c, 0.8);
  p.stand(0.06, 0.02);
  p.rot("head", 0.02, 0, sin(t * 0.6) * 0.14);
  p.hand("R", -0.03 + sin(t * 1.7) * 0.05, 0.08 + cos(t * 2.3) * 0.05, 0.18);
  p.hand("L", 0.07, -0.03, 0.11);
  p.face.smile = 0.5;
}

function die(p, t) {
  const fall = smooth(0, 0.85, t) ** 1.6;
  const bounce = bump(t, 0.75, 0.88, 1.05) * 0.018;
  p.body(0, lerp(0, -0.325, fall) + bounce, lerp(0, 0.1, fall));
  p.rot("hips", lerp(0, -Math.PI / 2, fall));
  p.rot("spine", lerp(0.3, 0.02, fall));
  p.rot("head", lerp(0.2, 0.06, fall), 0.25 * fall, 0);
  p.rot("thighL", -0.5 * bump(t, 0, 0.4, 0.9), 0, 0.1);
  p.rot("thighR", -0.2 * bump(t, 0, 0.4, 0.9), 0, -0.12);
  p.rot("shinL", 0.7 * bump(t, 0, 0.45, 1) + 0.08);
  p.rot("shinR", 0.5 * bump(t, 0, 0.45, 1) + 0.05);
  p.rot("armL", lerp(-0.6, 0.02, fall), 0, lerp(0.4, 0.95, fall));
  p.rot("armR", lerp(-0.4, 0.02, fall), 0, lerp(-0.4, -0.7, fall));
  p.rot("foreL", lerp(-0.8, -0.1, fall));
  p.rot("foreR", lerp(-0.8, -0.3, fall));
  Object.assign(p.face, { smile: -0.2, blink: smooth(0.5, 0.9, t), lids: smooth(0.5, 0.9, t), open: 0.3 * (1 - fall), browLift: 0.4 });
  p.lookFree = 0;
}

function dangle(p, t) {
  const s = sin(t * 5);
  p.body(0, 0.04, 0);
  p.rot("hips", 0.1 + s * 0.05, 0, sin(t * 3.1) * 0.14);
  p.rot("spine", 0.12);
  p.rot("head", -0.15, sin(t * 2) * 0.3, 0);
  p.rot("thighL", -0.35 + sin(t * 9) * 0.45, 0, 0.12);
  p.rot("thighR", -0.35 - sin(t * 9) * 0.45, 0, -0.12);
  p.rot("shinL", 0.6 - sin(t * 9) * 0.35);
  p.rot("shinR", 0.6 + sin(t * 9) * 0.35);
  p.rot("armL", sin(t * 11) * 0.5, 0, 1.6);
  p.rot("armR", -sin(t * 11) * 0.5, 0, -1.6);
  p.rot("foreL", -0.7);
  p.rot("foreR", -0.7);
  Object.assign(p.face, { smile: -0.4, open: 0.75, browLift: 1, lids: -0.5 });
}

function blessPose(p, t, c) {
  sway(p, t, c, 0.4);
  p.rot("chest", -0.1);
  p.rot("head", 0.05);
  p.stand(0.06, 0.01);
  const w = smooth(0, 0.35, t);
  p.hand("L", lerp(0.09, 0.12, w), lerp(-0.1, 0.17, w), lerp(0.06, 0.14, w), { out: 1, down: 0.4 }).grip("L", [-0.4, 0.5, 0.4], [0.1, 0.7, 1]);
  p.hand("R", lerp(-0.09, -0.12, w), lerp(-0.1, 0.17, w), lerp(0.06, 0.14, w), { out: 1, down: 0.4 }).grip("R", [0.4, 0.5, 0.4], [-0.1, 0.7, 1]);
  p.face.smile = 0.6;
  p.face.lids = 0.3;
}

function smite(p, t) {
  const [ry, rz, bend, drop] = keys(clamp(t / 0.95), [key(0, [-0.05, 0.1, 0.05, 0]), key(0.42, [0.28, -0.03, -0.3, 0]), key(0.52, [0.29, -0.04, -0.33, 0]), key(0.68, [-0.02, 0.2, 0.55, 0.06], "strike"), key(0.85, [-0.02, 0.2, 0.5, 0.055]), key(1, [-0.05, 0.1, 0.1, 0])]);
  p.body(0, -0.015 - drop, 0);
  p.rot("hips", bend * 0.3);
  p.rot("spine", bend * 0.45);
  p.rot("chest", bend * 0.35);
  p.rot("head", -bend * 0.5);
  p.foot("L", 0.075, 0, 0.09, { yaw: 0.15 });
  p.foot("R", -0.075, 0, -0.07, { yaw: -0.4 });
  p.hand("R", -0.03, ry, rz).hand("L", 0.03, ry - 0.01, rz);
  Object.assign(p.face, { smile: -0.6, browAngry: 1, open: 0.5 });
}

function shout(p, t, c) {
  sway(p, t, c, 0.3);
  p.rot("spine", -0.08);
  p.rot("chest", -0.1);
  p.rot("head", -0.12);
  p.stand(0.07, 0.03);
  p.hand("L", 0.045, 0.125, 0.15, { out: 1, down: 0.3 }).grip("L", [-0.2, 0.2, 1], [0.1, 1, 0.3]);
  p.hand("R", -0.045, 0.125, 0.15, { out: 1, down: 0.3 }).grip("R", [0.2, 0.2, 1], [-0.1, 1, 0.3]);
  Object.assign(p.face, { open: 0.95, browLift: 0.4, lids: 0.3 });
}

function comfort(p, t, c) {
  sway(p, t, c, 0.4);
  p.rot("spine", 0.14);
  p.rot("head", 0.12, 0, 0.12);
  p.stand(0.06, 0.03);
  relaxedArms(p, t);
  p.hand("R", -0.03, 0.05 + sin(t * 3) * 0.012, 0.2);
  Object.assign(p.face, { smile: 0.7, lids: 0.2, browLift: 0.3 });
}

function beckon(p, t, c) {
  sway(p, t, c, 0.5);
  p.rot("chest", 0, -0.2, 0);
  p.stand(0.06, 0.03);
  relaxedArms(p, t);
  const pull = 0.5 + 0.5 * sin(t * 6);
  p.hand("R", -0.12, lerp(0.06, 0.12, pull), lerp(0.2, 0.09, pull)).grip("R", [0.3, 0.8, 0.2], [0, lerp(0.2, 1, pull), lerp(1, -0.2, pull)]);
  Object.assign(p.face, { smile: 0.6 });
}

function float(p, t, c) {
  const s = sin(t * 1.3);
  p.body(0, 0.02 + s * 0.012, 0);
  p.rot("hips", 0.05 + clamp(c.speed * 0.05, 0, 0.35));
  p.rot("spine", -0.02);
  p.rot("chest", -0.06 + s * 0.015);
  p.rot("head", -clamp(c.speed * 0.045, 0, 0.3));
  p.rot("thighL", 0.05 + s * 0.04, 0, 0.03);
  p.rot("thighR", 0.18 - s * 0.04, 0, -0.03);
  p.rot("shinL", 0.15);
  p.rot("shinR", 0.4);
  p.rot("footL", 0.7);
  p.rot("footR", 0.8);
  p.hand("L", 0.17, -0.05 + s * 0.012, 0.07).grip("L", [0, 0.3, 1], [0.6, -0.4, 0.6]);
  p.hand("R", -0.17, -0.05 - s * 0.012, 0.07).grip("R", [0, 0.3, 1], [-0.6, -0.4, 0.6]);
  p.face.smile = 0.4;
}

function loom(p, t) {
  const breath = sin(t * 0.85);
  p.body(sin(t * 0.3) * 0.008, -0.006 + breath * 0.002, 0);
  p.rot("hips", 0, sin(t * 0.3) * 0.03, 0);
  p.rot("spine", -0.02 - breath * 0.012);
  p.rot("chest", -0.03 - breath * 0.022);
  p.rot("neck", 0.1);
  p.rot("head", 0.1 + sin(t * 0.37) * 0.03, sin(t * 0.23) * 0.3, 0);
  p.stand(0.062, 0.012);
  p.rot("armL", 0.02 + breath * 0.02, 0, 0.4 + breath * 0.02);
  p.rot("armR", 0.02 - breath * 0.02, 0, -0.4 - breath * 0.02);
  p.rot("foreL", -0.32, 0.25, -0.12);
  p.rot("foreR", -0.32, -0.25, 0.12);
  p.rot("handL", -0.18, 0.5, 0);
  p.rot("handR", -0.18, -0.5, 0);
  p.lookFree = 0.9;
}

function colossalWalk(p, t, c) {
  locomotion(p, t, c, { armSwing: 0.62, lean: 0.7 });
  p.add("armL", 0, 0, 0.27);
  p.add("armR", 0, 0, -0.27);
  p.add("head", 0.12, 0, 0);
  p.rot("handL", -0.15, 0.3, 0);
  p.rot("handR", -0.15, -0.3, 0);
}

export const CLIPS = {
  loom: { run: loom, fade: 0.6 },
  march: { run: colossalWalk, fade: 0.35, moves: true },
  idle: { run: stand, fade: 0.3 },
  walk: { run: walk, fade: 0.18, moves: true },
  panic: { run: panic, fade: 0.12, moves: true },
  chop: { run: chop, tool: "axe", period: 1.25, hit: 0.85, impact: "wood" },
  mine: { run: mine, tool: "pick", period: 1.35, hit: 0.84, impact: "stone" },
  hoe: { run: hoe, tool: "hoe", period: 1.5, hit: 0.71, impact: "soil" },
  pick: { run: pick, period: 1.7, hit: 0.4, impact: "leaf" },
  harvest: { run: harvest, tool: "sickle", period: 1.3, hit: 0.5, impact: "straw" },
  sow: { run: sow, period: 1.6, hit: 0.58, impact: "seed" },
  water: { run: water, tool: "can", period: 0.35, hit: 0.5, impact: "drops" },
  hammer: { run: hammer, tool: "hammer", period: 0.78, hit: 0.81, impact: "nail" },
  craft: { run: craft, tool: "hammer", period: 0.78, hit: 0.81, impact: "spark" },
  fish: { run: fish, tool: "rod", line: true, period: 7, hit: 0.84, impact: "splash" },
  cook: { run: cook, tool: "ladle", period: 0.6, hit: 0.5, impact: "steam" },
  eat: { run: eat, offhand: "bowl" },
  drink: { run: drink, tool: "mug", furniture: "stump" },
  sit: { run: sit, furniture: "stump", fade: 0.45 },
  sleep: { run: sleep, furniture: "bedroll", fade: 0.6 },
  talk: { run: talk, fade: 0.3 },
  stare: { run: stare, fade: 0.22 },
  wave: { run: wave, fade: 0.25 },
  kneel: { run: kneel, fade: 0.45 },
  pray: { run: pray, fade: 0.5 },
  cower: { run: cower, fade: 0.2 },
  cheer: { run: cheer, fade: 0.2 },
  dance: { run: dance, fade: 0.3, period: 0.68, hit: 0.5, impact: "note" },
  give: { run: give, fade: 0.25 },
  heal: { run: heal, fade: 0.35, period: 0.3, hit: 0.5, impact: "heal" },
  teach: { run: teach, offhand: "book" },
  speak: { run: speak },
  vote: { run: vote },
  fight: { run: fight, tool: "spear", fade: 0.18, period: 1.05, hit: 0.62, impact: "hit" },
  guard: { run: guard, tool: "spear" },
  stoop: { run: stoop, fade: 0.2 },
  hurl: { run: hurl, tool: "spear", fade: 0.2, period: 1.6, hit: 0.62, impact: "hit" },
  toss: { run: toss, tool: "can", fade: 0.15, period: 0.95, hit: 0.62, impact: "douse" },
  survey: { run: survey, fade: 0.35 },
  think: { run: think, fade: 0.4 },
  paint: { run: paint },
  die: { run: die, fade: 0.1 },
  dangle: { run: dangle, fade: 0.15 },
  bless: { run: blessPose, fade: 0.2 },
  smite: { run: smite, fade: 0.1 },
  shout: { run: shout, fade: 0.2 },
  comfort: { run: comfort, fade: 0.25 },
  beckon: { run: beckon, fade: 0.2 },
  float: { run: float, fade: 0.35, moves: true },
};
