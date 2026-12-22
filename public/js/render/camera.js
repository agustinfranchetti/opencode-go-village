import { Quaternion, Raycaster, Vector2, Vector3, Matrix4, Euler } from "three";
import { AVATAR_FORMS } from "/shared/content.js";
import { angleDelta, clamp, damp, lerp, smoothstep } from "./noise.js";

const UP = new Vector3(0, 1, 0);
const MIN_DISTANCE = 3.2;
const MAX_DISTANCE = 105;
const PEER_DISTANCE = 22;
const MOVE_INTERVAL = 0.06;
const BODY = [[0, 0.9], [0, 0.45], [1, 0.7], [-1, 0.7]];
const ELBOWS = [[0, 0, 0], [0.35, 0, 0], [-0.35, 0, 0], [0, 0, 0.35], [0, 0, -0.35], [0, 0.3, 0], [0, -0.3, 0]];
const VANTAGES = Array.from({ length: 17 }, (_, i) => (Math.ceil(i / 2) * (i % 2 ? 1 : -1) * Math.PI) / 8.5)
  .flatMap((turn) => [0, 0.2, 0.4, 0.6].map((rise) => [turn, rise, Math.abs(turn) * 0.5 + rise * 1.1 + (Math.abs(turn) > 1.6 ? 0.5 : 0)]))
  .sort((a, b) => a[2] - b[2]);

const typing = () => {
  const el = document.activeElement;
  return el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));
};

export function createCameraRig({ camera, element, getField, obstructs, screens = () => obstructs, poseOf, avatarPose, emit, onTap, onHover, claimDrag }) {
  const god = {
    x: 36, z: 36, distance: 46, yaw: 0.55, tilt: 0,
    now: { x: 36, z: 36, distance: 62, yaw: 0.2, tilt: 0 },
    drift: { x: 0, z: 0 },
  };
  const orbit = { yaw: 0, pitch: 0.24, distance: 3.6, touched: 0, distanceNow: 3.6 };
  const look = { yaw: 0, pitch: 0 };
  const avatar = { yaw: 0, pitch: 0.22, zoom: 3.4, zoomNow: 3.4, stick: null, clear: 3.4 };
  const keys = new Set();
  const pointers = new Map();
  const ray = new Raycaster();
  const ndc = new Vector2();
  const pose = { position: new Vector3(40, 40, 70), quaternion: new Quaternion(), fov: 40 };
  const from = { position: new Vector3(), quaternion: new Quaternion(), fov: 40 };
  const goal = new Vector3();
  const pivot = new Vector3();
  const offset = new Vector3();
  const matrix = new Matrix4();
  const euler = new Euler(0, 0, 0, "YXZ");
  const focus = new Vector3(36, 0, 36);
  const subject = new Vector3();
  let reachOf = 1;
  let mode = "god";
  let blend = 1;
  let blendSpeed = 1;
  let gesture = null;
  let moveClock = 0;
  let lastMove = "0,0,false";
  let bob = 0;
  let faceYaw = 0;
  let faceReady = false;
  let shake = 0;
  let locked = false;
  let blink = 0;
  let tracked = null;
  let turnTo = null;
  let autoTurn = false;
  let portrait = null;
  let aligning = 0;
  let nextLook = 0;
  let level = 0;
  const shift = { x: 0, y: 0, goalX: 0, goalY: 0 };

  const field = () => getField();
  const ground = (x, z) => (field() ? Math.max(0, field().heightAt(x, z)) : 0);
  const kindOf = (m) => (typeof m === "string" ? m : m.eyes !== undefined ? "eyes" : "follow");

  const rayAt = (clientX, clientY) => {
    const rect = element.getBoundingClientRect();
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray;
  };

  const groundUnder = (clientX, clientY) => {
    const { origin, direction } = rayAt(clientX, clientY).ray;
    return field()?.raycast(origin, direction) ?? null;
  };

  const pitchFor = (distance, tilt) => clamp(lerp(0.3, 1.02, smoothstep(3, 70, distance)) + tilt, 0.08, 1.5);

  const clampTarget = () => {
    const size = field()?.size ?? 72;
    god.x = clamp(god.x, 0, size);
    god.z = clamp(god.z, 0, size);
    god.distance = clamp(god.distance, MIN_DISTANCE, MAX_DISTANCE);
    god.tilt = clamp(god.tilt, -0.85, 0.75);
  };

  const pan = (right, forward) => {
    if (tracked && Math.abs(right) + Math.abs(forward) > 0.0001) letGo();
    const s = Math.sin(god.yaw);
    const c = Math.cos(god.yaw);
    god.x += c * right - s * forward;
    god.z += -s * right - c * forward;
    clampTarget();
  };

  const zoom = (factor, clientX, clientY) => {
    const before = god.distance;
    god.distance = clamp(before * factor, MIN_DISTANCE, MAX_DISTANCE);
    const k = 1 - god.distance / before;
    if (clientX === undefined || Math.abs(k) < 0.0001) return;
    const hit = groundUnder(clientX, clientY);
    if (!hit || tracked) return;
    const size = field().size;
    if (hit.x < -8 || hit.y < -8 || hit.x > size + 8 || hit.y > size + 8) return;
    god.x += (hit.x - god.x) * k;
    god.z += (hit.y - god.z) * k;
    clampTarget();
  };

  const rotateView = (dx, dy) => {
    const kind = kindOf(mode);
    turnTo = null;
    autoTurn = false;
    aligning = 0;
    if (kind === "god") {
      god.yaw -= dx * 0.0058;
      god.tilt += dy * 0.0042;
      clampTarget();
    } else if (kind === "follow") {
      orbit.yaw -= dx * 0.006;
      orbit.pitch = clamp(orbit.pitch + dy * 0.0045, -0.25, 1.3);
      orbit.touched = 4;
    } else if (kind === "eyes") {
      look.yaw = clamp(look.yaw - dx * 0.0035, -1.5, 1.5);
      look.pitch = clamp(look.pitch - dy * 0.003, -0.9, 0.9);
      orbit.touched = 3;
    } else {
      avatar.yaw -= dx * 0.0032;
      avatar.pitch = clamp(avatar.pitch + dy * 0.0028, -1.1, 1.35);
    }
  };

  const wheelZoom = (factor, x, y) => {
    const kind = kindOf(mode);
    if (kind === "god") zoom(factor, x, y);
    else if (kind === "follow") orbit.distance = clamp(orbit.distance * factor, 1.5, 14);
    else if (kind === "avatar") {
      avatar.zoom = clamp(avatar.zoom * factor + (factor > 1 ? 0.12 : -0.08), 0, 14);
      if (avatar.zoom < 0.75) avatar.zoom = factor > 1 ? 1.4 : 0;
    }
  };

  const onDown = (e) => {
    if (e.button > 2) return;
    element.setPointerCapture?.(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, type: e.pointerType, button: e.button, time: performance.now() });
    god.drift.x = god.drift.z = 0;
    if (pointers.size === 1 && e.button === 0 && claimDrag?.("down", e)) {
      gesture = { kind: "claimed" };
      return;
    }
    if (pointers.size === 2) {
      gesture = { kind: "pinch", ...pinch() };
      return;
    }
    const kind = kindOf(mode);
    if (kind === "avatar" && e.pointerType === "touch" && e.clientX < element.clientWidth * 0.42 && e.clientY > element.clientHeight * 0.4) {
      avatar.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
      gesture = { kind: "stick" };
      return;
    }
    const turning = kind !== "god" || e.button !== 0 || e.shiftKey || e.altKey;
    gesture = { kind: turning ? "turn" : "pan", moved: 0, grip: turning ? null : groundUnder(e.clientX, e.clientY), speed: { x: 0, z: 0 } };
  };

  const pinch = () => {
    const [a, b] = [...pointers.values()];
    return { spread: Math.hypot(a.x - b.x, a.y - b.y), angle: Math.atan2(b.y - a.y, b.x - a.x), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
  };

  const dragGround = (dx, dy) => {
    const height = element.clientHeight || 1;
    const pitch = pitchFor(god.now.distance, god.now.tilt);
    const scale = (2 * god.now.distance * Math.tan((camera.fov * Math.PI) / 360)) / height;
    const right = -dx * scale;
    const forward = (dy * scale) / Math.max(0.35, Math.sin(pitch));
    pan(right, forward);
    return { right, forward };
  };

  const onMove = (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) {
      if (locked) rotateView(e.movementX, e.movementY);
      else onHover?.(e);
      return;
    }
    const dx = locked ? e.movementX : e.clientX - p.x;
    const dy = locked ? e.movementY : e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (!gesture) return;
    if (gesture.kind === "claimed") {
      claimDrag("move", e);
      return;
    }
    if (avatar.stick?.id === e.pointerId) {
      const reach = 56;
      avatar.stick.dx = clamp((e.clientX - avatar.stick.x) / reach, -1, 1);
      avatar.stick.dy = clamp((e.clientY - avatar.stick.y) / reach, -1, 1);
      return;
    }
    if (gesture.kind === "pinch" && pointers.size >= 2) {
      const next = pinch();
      wheelZoom(clamp(gesture.spread / Math.max(20, next.spread), 0.7, 1.4), next.cx, next.cy);
      if (kindOf(mode) === "god") {
        god.yaw += angleDelta(gesture.angle, next.angle);
        dragGround(next.cx - gesture.cx, next.cy - gesture.cy);
      } else rotateView(next.cx - gesture.cx, next.cy - gesture.cy);
      gesture = { kind: "pinch", ...next };
      return;
    }
    gesture.moved = (gesture.moved ?? 0) + Math.abs(dx) + Math.abs(dy);
    if (gesture.kind === "turn") rotateView(dx, dy);
    else if (gesture.kind === "pan" && gesture.moved > 3) {
      const step = dragGround(dx, dy);
      const s = Math.sin(god.yaw);
      const c = Math.cos(god.yaw);
      gesture.speed.x = lerp(gesture.speed.x, c * step.right - s * step.forward, 0.35);
      gesture.speed.z = lerp(gesture.speed.z, -s * step.right - c * step.forward, 0.35);
      gesture.at = performance.now();
      element.style.cursor = "grabbing";
    }
  };

  const onUp = (e) => {
    const p = pointers.get(e.pointerId);
    pointers.delete(e.pointerId);
    if (avatar.stick?.id === e.pointerId) avatar.stick = null;
    if (!p || !gesture) return;
    const done = gesture;
    if (pointers.size) {
      gesture = { kind: "turn", moved: 99 };
      return;
    }
    gesture = null;
    element.style.cursor = "";
    if (done.kind === "claimed") {
      claimDrag("up", e);
      return;
    }
    const still = Math.hypot(e.clientX - p.startX, e.clientY - p.startY) < (p.type === "touch" ? 12 : 5) && (done.moved ?? 0) < 14;
    if (done.kind === "pan" && done.speed && !still && performance.now() - (done.at ?? 0) < 60) {
      god.drift.x = done.speed.x * 45;
      god.drift.z = done.speed.z * 45;
    }
    if (!still || e.type === "pointercancel" || done.kind === "pinch") return;
    if (kindOf(mode) === "avatar" && p.type === "mouse" && !locked && p.button === 0) requestLock();
    if (p.button === 0) onTap(e, locked);
  };

  const requestLock = () => {
    if (api.pointerLock === false) return;
    try {
      element.requestPointerLock?.()?.catch?.(() => {});
    } catch {
      locked = false;
    }
  };

  const onWheel = (e) => {
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
    if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) wheelZoom(Math.exp(clamp(e.deltaY * unit, -240, 240) * (e.ctrlKey ? 0.008 : 0.00135)), e.clientX, e.clientY);
    else rotateView(e.deltaX * 0.5, 0);
  };

  const onKey = (e) => {
    const down = e.type === "keydown";
    if (down && (typing() || e.ctrlKey || e.metaKey)) return;
    if (/^(Key[WASDQERF]|Arrow(Up|Down|Left|Right)|Shift(Left|Right)|Equal|Minus|Numpad(Add|Subtract))$/.test(e.code)) {
      if (down) keys.add(e.code);
      else keys.delete(e.code);
      if (down && e.code.startsWith("Arrow")) e.preventDefault();
    }
  };

  const held = (...codes) => (codes.some((c) => keys.has(c)) ? 1 : 0);
  const clearKeys = () => {
    keys.clear();
    avatar.stick = null;
  };
  const onLock = () => {
    locked = document.pointerLockElement === element;
    emit("lock", locked);
  };
  const noMenu = (e) => e.preventDefault();

  const listeners = [
    [element, "pointerdown", onDown], [element, "pointermove", onMove], [element, "pointerup", onUp], [element, "pointercancel", onUp],
    [element, "wheel", onWheel, { passive: false }], [element, "contextmenu", noMenu],
    [window, "keydown", onKey], [window, "keyup", onKey], [window, "blur", clearKeys], [document, "pointerlockchange", onLock],
  ];
  for (const [target, type, fn, options] of listeners) target.addEventListener(type, fn, options);
  element.style.touchAction = "none";

  const aim = (position, target) => {
    matrix.lookAt(position, target, UP);
    pose.quaternion.setFromRotationMatrix(matrix);
    pose.position.copy(position);
  };

  const hiddenFrom = (eye, x, z, size, inTheWay) => {
    const base = ground(x, z);
    const away = Math.hypot(eye.x - x, eye.z - z) || 1;
    const [sx, sz] = [((eye.z - z) / away) * 0.2, (-(eye.x - x) / away) * 0.2];
    let hidden = 0;
    for (const [side, lift] of BODY) {
      const [ox, oy, oz] = [x + sx * side, base + lift * size, z + sz * side];
      const [dx, dy, dz] = [eye.x - ox, eye.y - oy, eye.z - oz];
      const length = Math.hypot(dx, dy, dz);
      for (let d = 0.3; d < length - 0.2; d += 0.14) {
        const k = d / length;
        const [px, py, pz] = [ox + dx * k, oy + dy * k, oz + dz * k];
        if (py > ground(px, pz) - 0.05 && !inTheWay(px, py, pz)) continue;
        hidden++;
        break;
      }
    }
    return hidden / BODY.length;
  };

  const eyeAt = (x, z, distance, yaw, tilt) => {
    const pitch = pitchFor(distance, tilt);
    const eye = { x: x + Math.sin(yaw) * Math.cos(pitch) * distance, y: ground(x, z) + Math.min(0.7, distance * 0.05) + Math.sin(pitch) * distance, z: z + Math.cos(yaw) * Math.cos(pitch) * distance };
    eye.y = Math.max(eye.y, ground(eye.x, eye.z) + 0.55);
    return eye;
  };

  const vantage = ({ x, z, distance, yaw, tilt, size = 1, stay = tilt, except = null }) => {
    const inTheWay = screens(x, z, distance, except);
    const judge = (turn, rise) => {
      const eye = eyeAt(x, z, distance, yaw + turn, tilt + rise);
      return hiddenFrom(eye, x, z, size, inTheWay) + (obstructs(eye.x, eye.y, eye.z) || ELBOWS.some(([ox, oy, oz]) => inTheWay(eye.x + ox, eye.y + oy, eye.z + oz)) ? 1 : 0);
    };
    if (stay !== tilt && !judge(0, stay - tilt)) return { yaw, tilt: stay, hidden: 0 };
    let best = null;
    for (const [turn, rise, cost] of VANTAGES) {
      if (best && cost >= best.score) break;
      const hidden = judge(turn, rise);
      if (!best || hidden * 4 + cost < best.score) best = { yaw: yaw + turn, tilt: tilt + rise, hidden, score: hidden * 4 + cost };
    }
    return best;
  };

  const settleOn = (quarry, wanted, except) => {
    const { yaw, tilt } = vantage({ x: quarry.x, z: quarry.y, distance: god.distance, yaw: wanted, tilt: level, size: quarry.size, stay: god.tilt, except });
    god.yaw = yaw;
    god.tilt = tilt;
  };

  const letGo = () => {
    if (autoTurn) god.tilt = level;
    autoTurn = false;
    tracked = null;
  };

  const updateGod = (dt) => {
    const fast = held("ShiftLeft", "ShiftRight") ? 2.4 : 1;
    const speed = (3 + god.distance * 0.72) * dt * fast;
    pan((held("KeyD", "ArrowRight") - held("KeyA", "ArrowLeft")) * speed, (held("KeyW", "ArrowUp") - held("KeyS", "ArrowDown")) * speed);
    const turn = held("KeyE") - held("KeyQ");
    if (turn) autoTurn = false;
    god.yaw += turn * dt * 1.7;
    const nod = held("KeyR") - held("KeyF");
    if (nod) autoTurn = false;
    god.tilt += nod * dt * 0.8;
    const push = held("Equal", "NumpadAdd") - held("Minus", "NumpadSubtract");
    if (push) god.distance *= Math.exp(-push * dt * 1.4);
    god.x += god.drift.x * dt;
    god.z += god.drift.z * dt;
    const quarry = tracked && poseOf(tracked);
    if (quarry) {
      god.x = quarry.x;
      god.z = quarry.y;
      nextLook -= dt;
      if (autoTurn && nextLook <= 0) {
        const arriving = nextLook === -Infinity;
        nextLook = 1.2;
        const front = Math.atan2(Math.cos(quarry.facing), Math.sin(quarry.facing));
        const turned = portrait === tracked && Math.abs(angleDelta(god.yaw, front)) > 1;
        const wanted = turned ? god.yaw + angleDelta(god.yaw, front + 0.3) : god.yaw;
        if (god.distance < PEER_DISTANCE) settleOn(quarry, wanted, arriving ? tracked : null);
        else god.yaw = wanted;
      }
    } else if (tracked) letGo();
    god.drift.x = damp(god.drift.x, 0, 4.2, dt);
    god.drift.z = damp(god.drift.z, 0, 4.2, dt);
    clampTarget();
    const n = god.now;
    const rate = gesture?.kind === "pan" ? 26 : 8.5;
    n.x = damp(n.x, god.x, rate, dt);
    n.z = damp(n.z, god.z, rate, dt);
    n.distance = Math.exp(damp(Math.log(n.distance), Math.log(god.distance), 7, dt));
    n.yaw = damp(n.yaw, god.yaw, tracked && autoTurn ? 2.6 : 9, dt);
    n.tilt = damp(n.tilt, god.tilt, 9, dt);
    const pitch = pitchFor(n.distance, n.tilt);
    n.y = damp(n.y ?? ground(n.x, n.z), ground(n.x, n.z), 6, dt);
    pivot.set(n.x, n.y + Math.min(0.7, n.distance * 0.05), n.z);
    goal.set(Math.sin(n.yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(n.yaw) * Math.cos(pitch)).multiplyScalar(n.distance).add(pivot);
    let floor = ground(goal.x, goal.z) + 0.55;
    for (let i = 0; i < 12 && obstructs(goal.x, Math.max(goal.y, floor), goal.z); i++) floor = Math.max(goal.y, floor) + 0.3;
    n.lift = damp(n.lift ?? 0, Math.max(0, floor - goal.y), 7, dt);
    goal.y = Math.max(goal.y + n.lift, ground(goal.x, goal.z) + 0.35);
    aim(goal, pivot);
    pose.fov = lerp(48, 34, smoothstep(5, 80, n.distance));
    focus.copy(pivot);
  };

  const smoothFacing = (facing, rate, dt) => {
    const yaw = Math.atan2(-Math.cos(facing), -Math.sin(facing));
    faceYaw = faceReady ? faceYaw + angleDelta(faceYaw, yaw) * (1 - Math.exp(-rate * dt)) : yaw;
    faceReady = true;
    return faceYaw;
  };

  const freeAlong = (origin, dx, dy, dz, length) => {
    for (let d = 0.2; d <= length; d += 0.2) {
      const y = origin.y + dy * d;
      if (y < ground(origin.x + dx * d, origin.z + dz * d) + 0.16 || obstructs(origin.x + dx * d, y, origin.z + dz * d)) return Math.max(0, d - 0.3);
    }
    return length;
  };

  const ROUTES = [[0, 0], [0, 0.28], [0.35, 0.08], [-0.35, 0.08], [0, 0.55], [0.65, 0.2], [-0.65, 0.2], [0.35, 0.5], [-0.35, 0.5], [0, 0.85], [1, 0.4], [-1, 0.4]];
  const evade = (state, origin, yaw, pitch, reach, dt, { busy = false, upright = false } = {}) => {
    state.scan = (state.scan ?? 0) - dt;
    if (state.scan <= 0) {
      state.scan = 0.12;
      let best = null;
      for (const [turn, rise] of ROUTES) {
        if (upright && turn) continue;
        const p = Math.min(1.3, pitch + rise);
        const free = freeAlong(origin, Math.sin(yaw + turn) * Math.cos(p), Math.sin(p), Math.cos(yaw + turn) * Math.cos(p), reach) / reach;
        const kept = state.route && state.route[0] === turn && state.route[1] === rise ? 0.08 : 0;
        const score = Math.min(free, 0.92) - (Math.abs(turn) * (busy ? 0.75 : 0.3) + rise * 0.24) + kept;
        if (!best || score > best.score) best = { score, route: [turn, rise] };
        if (free > 0.92) best.open = true;
        if (turn === 0 && rise === 0 && free > 0.92) break;
      }
      state.route = best.open ? best.route : ROUTES[0];
    }
    state.turn = damp(state.turn ?? 0, state.route[0], 3.2, dt);
    state.rise = damp(state.rise ?? 0, state.route[1], 3.2, dt);
    return [yaw + state.turn, Math.min(1.35, pitch + state.rise)];
  };

  const collide = (origin, target, dt, state) => {
    offset.subVectors(target, origin);
    const length = offset.length();
    if (length < 0.05) return target;
    offset.divideScalar(length);
    let free = length;
    for (let d = 0.25; d <= length; d += 0.16) {
      const x = origin.x + offset.x * d;
      const y = origin.y + offset.y * d;
      const z = origin.z + offset.z * d;
      if (y < ground(x, z) + 0.16) {
        free = Math.max(0.3, d - 0.28);
        break;
      }
    }
    state.clear = free < state.clear ? free : damp(state.clear, free, 3.5, dt);
    return target.copy(origin).addScaledVector(offset, Math.min(free, state.clear));
  };

  const updateFollow = (dt) => {
    const p = poseOf(mode.follow);
    if (!p) return false;
    orbit.touched = Math.max(0, orbit.touched - dt);
    const yaw = smoothFacing(p.facing, 1.9, dt);
    if (!orbit.touched) orbit.yaw = damp(orbit.yaw, 0.32, 0.7, dt);
    orbit.distanceNow = damp(orbit.distanceNow, orbit.distance, 7, dt);
    pivot.set(p.x, p.height + 0.82 * Math.max(0.6, p.size), p.y);
    const [a, lift] = evade(orbit, pivot, yaw + orbit.yaw, orbit.pitch, orbit.distanceNow, dt, { busy: orbit.touched > 3 });
    goal.set(Math.sin(a) * Math.cos(lift), Math.sin(lift), Math.cos(a) * Math.cos(lift)).multiplyScalar(orbit.distanceNow).add(pivot);
    const side = Math.min(0.45, orbit.distanceNow * 0.12);
    pivot.x += Math.cos(a) * side;
    pivot.z -= Math.sin(a) * side;
    collide(pivot, goal, dt, orbit);
    aim(goal, pivot);
    pose.fov = 50;
    focus.set(p.x, p.height, p.y);
    reachOf = p.size;
    return true;
  };

  const updateEyes = (dt) => {
    const p = poseOf(mode.eyes);
    if (!p) return false;
    orbit.touched = Math.max(0, orbit.touched - dt);
    if (!orbit.touched && !gesture) {
      look.yaw = damp(look.yaw, 0, 1.1, dt);
      look.pitch = damp(look.pitch, 0, 1.1, dt);
    }
    const yaw = smoothFacing(p.facing, 5, dt);
    bob += (p.speed ?? 0) * dt * 5.4;
    const stride = clamp((p.speed ?? 0) / 1.4);
    const bow = p.sleeping ? -0.62 : 0;
    goal.set(p.x - Math.sin(yaw) * 0.1 * p.size, p.height + 0.9 * p.size + bow * p.size + Math.abs(Math.sin(bob)) * 0.035 * stride, p.y - Math.cos(yaw) * 0.1 * p.size);
    goal.x += Math.cos(yaw) * Math.sin(bob) * 0.018 * stride;
    goal.z -= Math.sin(yaw) * Math.sin(bob) * 0.018 * stride;
    euler.set(look.pitch - 0.05 + (p.sleeping ? 0.9 : 0), yaw + look.yaw, Math.sin(bob) * 0.006 * stride);
    pose.quaternion.setFromEuler(euler);
    pose.position.copy(goal);
    pose.fov = 66;
    focus.set(p.x, p.height, p.y);
    return true;
  };

  const updateAvatar = (dt) => {
    const p = avatarPose();
    if (!p) return false;
    const form = AVATAR_FORMS[p.form] ?? AVATAR_FORMS.human;
    const size = form.height;
    if (aligning > 0) {
      aligning -= dt;
      avatar.yaw = Math.atan2(-Math.cos(p.facing), -Math.sin(p.facing));
    }
    const partner = turnTo && poseOf(turnTo);
    if (partner) {
      const heading = Math.atan2(p.x - partner.x, p.y - partner.y) + (size > 2 ? 0.4 : 0.72);
      avatar.yaw += angleDelta(avatar.yaw, heading) * (1 - Math.exp(-4 * dt));
      avatar.pitch = damp(avatar.pitch, size > 2 ? 0.5 : 0.14, 3, dt);
    }
    avatar.zoomNow = damp(avatar.zoomNow, avatar.zoom, 9, dt);
    const first = avatar.zoomNow < 0.6;
    const hover = p.form === "light" ? 0.35 : 0;
    const eye = p.height + size * 0.92 + hover;
    bob += (p.speed ?? 0) * dt * (4.6 / Math.sqrt(size));
    const stride = p.form === "light" ? 0 : clamp((p.speed ?? 0) / 3);
    if (first) {
      goal.set(p.x - Math.sin(avatar.yaw) * 0.08 * size, eye + Math.abs(Math.sin(bob)) * 0.035 * stride * size, p.y - Math.cos(avatar.yaw) * 0.08 * size);
      euler.set(-avatar.pitch + 0.18, avatar.yaw, Math.sin(bob) * 0.005 * stride);
      pose.quaternion.setFromEuler(euler);
      pose.position.copy(goal);
      pose.fov = 68;
    } else {
      const reach = avatar.zoomNow * Math.sqrt(size) * (size > 2 ? 1.5 : 1);
      pivot.set(p.x, p.height + size * 0.84 + hover, p.y);
      const [a, lift] = size > 2 ? [avatar.yaw, avatar.pitch] : evade(avatar, pivot, avatar.yaw, avatar.pitch, reach, dt, { upright: true });
      goal.set(Math.sin(a) * Math.cos(lift), Math.sin(lift), Math.cos(a) * Math.cos(lift)).multiplyScalar(reach).add(pivot);
      const side = 0.34 * Math.sqrt(size) * smoothstep(0.6, 2, avatar.zoomNow);
      const right = freeAlong(pivot, Math.cos(a), 0, -Math.sin(a), side + 0.3) - 0.3;
      avatar.side = damp(avatar.side ?? side, clamp(right, 0, side), 6, dt);
      pivot.x += Math.cos(a) * avatar.side;
      pivot.z -= Math.sin(a) * avatar.side;
      collide(pivot, goal, dt, avatar);
      aim(goal, pivot);
      pose.fov = 56 + clamp((p.speed ?? 0) / 10) * 6;
    }
    focus.set(p.x, p.height, p.y);
    reachOf = size;
    sendMove(dt);
    return true;
  };

  const sendMove = (dt) => {
    let right = held("KeyD", "ArrowRight") - held("KeyA", "ArrowLeft");
    let forward = held("KeyW", "ArrowUp") - held("KeyS", "ArrowDown");
    if (avatar.stick) {
      right += avatar.stick.dx;
      forward -= avatar.stick.dy;
    }
    const length = Math.hypot(right, forward);
    if (length > 0.05) aligning = 0;
    if (length > 1) {
      right /= length;
      forward /= length;
    }
    const s = Math.sin(avatar.yaw);
    const c = Math.cos(avatar.yaw);
    const move = { dx: c * right - s * forward, dy: -s * right - c * forward, run: Boolean(held("ShiftLeft", "ShiftRight")) || Boolean(avatar.stick && length > 0.95) };
    moveClock += dt;
    const key = `${move.dx.toFixed(2)},${move.dy.toFixed(2)},${move.run}`;
    const still = length < 0.05;
    if (moveClock < MOVE_INTERVAL || (still && lastMove === "still")) return;
    if (key === lastMove && moveClock < 0.25) return;
    moveClock = 0;
    lastMove = still ? "still" : key;
    emit("move", still ? { dx: 0, dy: 0, run: false } : move);
  };

  const api = {
    pointerLock: true,
    focus,
    pose,
    get mode() {
      return mode;
    },
    get kind() {
      return kindOf(mode);
    },
    get subject() {
      const kind = kindOf(mode);
      if (kind === "god" && !api.peers) return null;
      if (kind === "eyes" || api.firstPerson || blend < 0.6) return null;
      return subject.copy(focus).setY(focus.y + (kind === "god" ? 0.3 : reachOf * 0.55));
    },
    get peers() {
      return kindOf(mode) === "god" && Boolean(tracked) && god.now.distance < PEER_DISTANCE;
    },
    vantage,
    hides(id, spot = poseOf(id)) {
      return spot ? hiddenFrom(camera.position, spot.x, spot.y, spot.size ?? 1, screens(spot.x, spot.y, camera.position.distanceTo(goal.set(spot.x, ground(spot.x, spot.y), spot.y)))) : 1;
    },
    get bulk() {
      return kindOf(mode) === "god" ? 1 : reachOf;
    },
    get blend() {
      return blend;
    },
    get blink() {
      return blink;
    },
    get locked() {
      return locked;
    },
    get distance() {
      return kindOf(mode) === "god" ? god.now.distance : camera.position.distanceTo(focus);
    },
    get firstPerson() {
      return kindOf(mode) === "avatar" && avatar.zoomNow < 0.85;
    },
    get avatarYaw() {
      return avatar.yaw;
    },
    rayAt,
    groundUnder,
    centerRay() {
      ndc.set(0, 0);
      ray.setFromCamera(ndc, camera);
      return ray;
    },
    setMode(next) {
      const previous = kindOf(mode);
      const kind = kindOf(next);
      if (previous === "avatar" && kind !== "avatar") {
        emit("move", { dx: 0, dy: 0, run: false });
        lastMove = "still";
        if (locked) document.exitPointerLock?.();
      }
      if (kind === "god" && previous !== "god") {
        god.x = god.now.x = clamp(focus.x, 0, field()?.size ?? 72);
        god.z = god.now.z = clamp(focus.z, 0, field()?.size ?? 72);
        god.now.y = undefined;
        const yaw = Math.atan2(camera.position.x - focus.x, camera.position.z - focus.z);
        if (Number.isFinite(yaw)) god.yaw = god.now.yaw = yaw;
        god.distance = Math.max(god.distance, 14);
        god.now.distance = god.distance;
      }
      if (kind === "avatar") {
        const p = avatarPose();
        if (p) avatar.yaw = Math.atan2(-Math.cos(p.facing), -Math.sin(p.facing));
        aligning = 0.7;
        lastMove = "still";
      }
      from.position.copy(camera.position);
      from.quaternion.copy(camera.quaternion);
      from.fov = camera.fov;
      mode = next;
      faceReady = false;
      look.yaw = look.pitch = 0;
      orbit.touched = 0;
      orbit.clear = orbit.distance;
      avatar.clear = 20;
      blend = 0;
      blendSpeed = 1 / (kind === "eyes" ? 1.7 : 1.35);
    },
    lookAt(x, z, distance) {
      letGo();
      god.x = x;
      god.z = z;
      if (distance) god.distance = distance;
      god.drift.x = god.drift.z = 0;
      clampTarget();
    },
    track(id, distance) {
      const p = poseOf(id);
      if (!p) return;
      api.lookAt(p.x, p.y, distance);
      level = god.tilt;
      tracked = id;
      if (portrait !== id) portrait = null;
      autoTurn = true;
      nextLook = -Infinity;
    },
    faceTo(id) {
      turnTo = id;
      const p = id && poseOf(id);
      if (!p || kindOf(mode) !== "god") return;
      god.yaw += angleDelta(god.yaw, Math.atan2(Math.cos(p.facing), Math.sin(p.facing)) + 0.3);
      god.tilt = level = 0;
      portrait = id;
      nextLook = -Infinity;
    },
    frame(x, y) {
      shift.goalX = x;
      shift.goalY = y;
    },
    jump(state) {
      Object.assign(god, state);
      Object.assign(god.now, state);
      god.now.y = undefined;
      clampTarget();
    },
    look(state) {
      aligning = 0;
      Object.assign(avatar, state);
    },
    shake(amount) {
      shake = Math.min(1.2, shake + amount);
    },
    turnCursor: (cursor) => {
      if (!gesture) element.style.cursor = cursor;
    },
    update(dt, time) {
      const kind = kindOf(mode);
      const ok = kind === "god" ? (updateGod(dt), true) : kind === "follow" ? updateFollow(dt) : kind === "eyes" ? updateEyes(dt) : updateAvatar(dt);
      if (!ok && field()) {
        api.setMode("god");
        emit("mode", "god");
        updateGod(dt);
      }
      blend = Math.min(1, blend + dt * blendSpeed);
      const t = blend < 0.5 ? 4 * blend ** 3 : 1 - (-2 * blend + 2) ** 3 / 2;
      camera.position.lerpVectors(from.position, pose.position, t);
      if (blend < 1) camera.position.y += Math.sin(t * Math.PI) * Math.min(3, from.position.distanceTo(pose.position) * 0.09);
      camera.quaternion.slerpQuaternions(from.quaternion, pose.quaternion, t);
      camera.fov = lerp(from.fov, pose.fov, t);
      blink = kind === "eyes" ? Math.max(0, 1 - Math.abs(blend - 0.93) / 0.07) * (blend < 1 ? 1 : 0) : 0;
      if (shake > 0.001) {
        const power = shake * shake;
        camera.position.x += Math.sin(time * 61) * power * 0.16;
        camera.position.y += Math.sin(time * 73 + 1) * power * 0.16;
        euler.set(Math.sin(time * 57) * power * 0.012, Math.sin(time * 49 + 2) * power * 0.012, Math.sin(time * 67) * power * 0.02);
        camera.quaternion.multiply(new Quaternion().setFromEuler(euler));
        shake = damp(shake, 0, 3.4, dt);
      }
      const altitude = camera.position.y - ground(camera.position.x, camera.position.z);
      camera.near = clamp(Math.min(altitude, camera.position.distanceTo(focus)) * 0.08, 0.05, 2);
      camera.far = 820;
      const eyesOpen = kind === "eyes" ? 0 : 1;
      shift.x = damp(shift.x, shift.goalX * eyesOpen, 5, dt);
      shift.y = damp(shift.y, shift.goalY * eyesOpen, 5, dt);
      const { clientWidth: width, clientHeight: height } = element;
      if (width && height) camera.setViewOffset(width, height, -shift.x, -shift.y, width, height);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
    },
    dispose() {
      for (const [target, type, fn, options] of listeners) target.removeEventListener(type, fn, options);
      if (locked) document.exitPointerLock?.();
    },
  };
  return api;
}
