import * as THREE from "three";
import { chooseClip, emotionOf, toolWhileWalking } from "./behaviour.js";
import { createGlow } from "./fx/glow.js";
import { lightsFor } from "./fx/lights.js";
import { linkEffects } from "./fx/link.js";
import { HumanActor, approach } from "./rig/actor.js";
import { describeVillager } from "./rig/body.js";
import { clamp, hash, smooth } from "./rig/builder.js";
import { createProp } from "./rig/props.js";
import { Track, yawOf } from "./track.js";

const GRAVE_DELAY = 6;
const LEVELS = { high: [7, 26], medium: [5, 18], low: [3, 11] };
const ANIMATION_RANGE = { high: [34, 70], medium: [24, 50], low: [14, 32] };
const NODE_ITEMS = { tree: "wood", rock: "stone", berry: "berries" };
const HEAD_HEIGHT = { sleep: 0.2, sit: 0.68, drink: 0.68, kneel: 0.6, pray: 0.65, die: 0.15, cower: 0.6 };
const GRIEVING = new Set(["funeral", "visit"]);
const SEAT_KINDS = new Set(["tavern", "campfire", "market", "townhall"]);

const point = new THREE.Vector3();
const tip = new THREE.Vector3();
const segment = new THREE.Vector3();
const sphere = new THREE.Sphere();
const frustum = new THREE.Frustum();
const matrix = new THREE.Matrix4();

const sizeOf = (villager) => clamp(villager.tick.size ?? villager.citizen.size ?? (villager.citizen.age < 18 ? 0.38 + 0.62 * (villager.citizen.age / 18) : 1), 0.4, 1);

function tradeWork(trades, citizen) {
  return trades.find((trade) => trade.id === citizen.tradeId)?.work || null;
}

function ringMesh(color) {
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(0.3, 0.36, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
  );
  mesh.visible = false;
  mesh.renderOrder = 4;
  return mesh;
}

class Villager {
  constructor(citizen, now, work) {
    this.id = citizen.id;
    this.citizen = citizen;
    this.tick = { ...citizen, moving: false, action: citizen.task?.action || "idle", step: citizen.task?.step || "idle", pose: citizen.task?.pose };
    this.spec = describeVillager(citizen, work);
    this.actor = new HumanActor(this.spec);
    this.actor.group.name = `villager:${citizen.id}`;
    this.track = new Track(citizen.x, citizen.y, citizen.facing || 0, now);
    this.ground = null;
    this.presence = citizen.inside ? 0 : 1;
    this.deadFor = citizen.alive === false ? 99 : 0;
    this.speech = { until: 0, tone: null };
    this.skyUntil = 0;
    this.seenAlive = citizen.alive !== false;
    this.frame = hash(citizen.id) % 8;
    this.pending = 0;
    this.distance = 50;
    this.glance = { until: 0, id: null };
  }

  head(out) {
    const lift = HEAD_HEIGHT[this.actor.clip] ?? 0.87;
    return out.set(this.track.x, (this.ground ?? 0) + (this.lift || 0) + lift * this.actor.group.scale.y, this.track.y);
  }
}

export function createVillagers({ scene, heightAt, camera, quality = "high", actors = null, view = null, effects = linkEffects(actors), onStep = null }) {
  const root = new THREE.Group();
  root.name = "villagers";
  scene.add(root);
  const halos = createGlow(scene);
  const lights = lightsFor("villagers", { scene, camera, quality });
  const villagers = new Map();
  const nodes = new Map();
  const buildings = new Map();
  const selected = ringMesh("#ffd77a");
  const hovered = ringMesh("#ffffff");
  hovered.material.opacity = 0.45;
  root.add(selected, hovered);
  let trades = [];
  let now = 0;
  let light = 1;
  let avatar = null;
  let hiddenId = null;
  let selectedId = null;
  let hoveredId = null;
  let held = null;
  let followed = null;
  let elbow = 0.34;
  let speakers = 0;
  let level = quality;
  let frame = 0;
  let listener = null;

  const groundAt = (x, y) => heightAt(x, y);

  function add(citizen) {
    remove(citizen.id);
    const villager = new Villager(citizen, now, tradeWork(trades, citizen));
    villagers.set(citizen.id, villager);
    root.add(villager.actor.group);
    return villager;
  }

  function remove(id) {
    const villager = villagers.get(id);
    if (!villager) return;
    villager.actor.dispose();
    villager.grave?.removeFromParent();
    villager.line?.removeFromParent();
    villager.line?.geometry.dispose();
    villagers.delete(id);
  }

  function refresh(citizen) {
    const villager = villagers.get(citizen.id);
    if (!villager) return add(citizen);
    villager.citizen = { ...villager.citizen, ...citizen };
    const spec = describeVillager(villager.citizen, tradeWork(trades, villager.citizen));
    if (JSON.stringify(spec) !== JSON.stringify(villager.spec)) {
      villager.spec = spec;
      villager.actor.setSpec(spec);
    }
    return villager;
  }

  function init(snapshot) {
    for (const id of [...villagers.keys()]) remove(id);
    nodes.clear();
    buildings.clear();
    trades = snapshot.society?.trades || [];
    for (const node of snapshot.world?.nodes || []) nodes.set(node.id, node);
    for (const building of snapshot.world?.buildings || []) buildings.set(building.id, building);
    avatar = snapshot.avatar || null;
    for (const citizen of snapshot.citizens || []) add(citizen);
  }

  function tick(state) {
    if (typeof state.light === "number") light = state.light;
    else if (typeof state.hour === "number") light = smooth(5, 7.5, state.hour) * smooth(20.5, 18.5, state.hour);
    if (state.avatar) avatar = state.avatar;
    for (const next of state.citizens || []) {
      const villager = villagers.get(next.id);
      if (!villager) continue;
      villager.tick = { ...villager.tick, ...next };
      if (held?.id !== next.id) villager.track.push(next.x, next.y, next.facing ?? 0, now);
    }
  }

  function patch(change) {
    if (change.society?.trades) {
      trades = change.society.trades;
      for (const villager of villagers.values()) refresh(villager.citizen);
    }
    for (const node of change.nodes || []) nodes.set(node.id, node);
    for (const id of change.removedNodes || []) nodes.delete(id);
    for (const building of change.buildings || []) buildings.set(building.id, building);
    for (const id of change.removedBuildings || []) buildings.delete(id);
    for (const citizen of change.citizens || []) refresh(citizen);
    for (const id of change.removedCitizens || []) remove(id);
  }

  function event(e) {
    const from = villagers.get(e.from);
    if (e.type === "say" && from) {
      from.speech = { until: now + clamp(1.4 + (e.text || "").length * 0.055, 1.8, 9), since: now, tone: e.tone || null, to: e.to ?? null };
      const to = villagers.get(e.to);
      if (to) to.heard = { until: now + 9, tone: e.tone || null };
    }
    if (e.type === "playerSay") {
      const to = villagers.get(e.to);
      if (to && !avatar?.active) to.skyUntil = now + 5;
    }
    if (e.type === "power" && !avatar?.active) for (const id of [e.params?.citizen].filter(Boolean)) if (villagers.get(id) && ["whisper", "heal", "give", "revive", "command"].includes(e.power)) villagers.get(id).skyUntil = now + 4;
  }

  function inferItem(villager) {
    const task = villager.citizen.task;
    if (task?.action === villager.tick.action && task.params?.item) return task.params.item;
    if (villager.tick.action !== "gather") return null;
    let best = null;
    let bestDistance = 2.4;
    for (const node of nodes.values()) {
      const d = Math.hypot(node.x + 0.5 - villager.track.x, node.y + 0.5 - villager.track.y);
      if (d < bestDistance) [best, bestDistance] = [node, d];
    }
    if (best) return NODE_ITEMS[best.kind];
    return villager.tick.carry || (groundAt(villager.track.x, villager.track.y) < 0.35 ? "fish" : null);
  }

  function nearSeating(villager) {
    for (const b of buildings.values()) {
      if (b.status === "site" || !SEAT_KINDS.has(b.kind)) continue;
      if (villager.track.x > b.x - 3.5 && villager.track.x < b.x + b.w + 3.5 && villager.track.y > b.y - 3.5 && villager.track.y < b.y + b.h + 3.5) return true;
    }
    return false;
  }

  function avatarHead(out) {
    const height = { human: 0.92, giant: 3.7, light: 1.4 }[avatar.form] ?? 0.92;
    return out.set(avatar.x, groundAt(avatar.x, avatar.y) + height, avatar.y);
  }

  function lookFor(villager) {
    const { tick: t } = villager;
    const target = (villager.gaze ||= new THREE.Vector3());
    if (villager.skyUntil > now) return target.copy(camera.position);
    const wanted = t.lookAt;
    if (wanted && typeof wanted === "object" && Number.isFinite(wanted.x)) return target.set(wanted.x, groundAt(wanted.x, wanted.y) + 0.8, wanted.y);
    const focus = (typeof wanted === "string" && wanted) || t.talkingTo;
    if ((focus === "player" || focus === "avatar" || (t.react && t.react !== "ignore")) && avatar?.active) return avatarHead(target);
    if (focus && villagers.has(focus)) {
      const away = villager.speech.until > now ? Math.sin(now * 0.9 + villager.frame * 2.1) > 0.82 : Math.sin(now * 0.53 + villager.frame * 1.7) > 0.93;
      if (!away) return villagers.get(focus).head(target);
      const side = villager.frame % 2 ? 0.9 : -0.9;
      return target.set(villager.track.x + Math.cos(villager.track.facing + side) * 2, (villager.ground ?? 0) + (villager.frame % 3 ? 0.5 : 1.3), villager.track.y + Math.sin(villager.track.facing + side) * 2);
    }
    if (avatar?.active && t.react !== "ignore" && Math.hypot(avatar.x - villager.track.x, avatar.y - villager.track.y) < 7 && Math.sin(now * 0.7 + villager.frame) > -0.2) return avatarHead(target);
    if (villager.distance > 26) return null;
    if (now > villager.glance.until) {
      villager.glance = { until: now + 2.2 + (hash(`${villager.id}${Math.floor(now)}`) % 40) / 10, id: null };
      if (hash(`${Math.floor(now)}${villager.id}`) % 3 || speakers) {
        let best = 4.5;
        for (const other of villagers.values()) {
          if (other === villager || other.presence < 0.5) continue;
          const d = Math.hypot(other.track.x - villager.track.x, other.track.y - villager.track.y) * (other.speech.until > now ? 0.4 : 1);
          if (d < best) [best, villager.glance.id] = [d, other.id];
        }
      }
    }
    const seen = villagers.get(villager.glance.id);
    return seen ? seen.head(target) : null;
  }

  function plantFeet(villager) {
    const { actor, track } = villager;
    const ctx = actor.ctx;
    if (villager.distance > 16 || !["walk", "panic"].includes(actor.clip)) {
      ctx.footL = ctx.footR = 0;
      return;
    }
    const yaw = actor.group.rotation.y;
    const [sx, sz] = [Math.cos(yaw) * 0.05, -Math.sin(yaw) * 0.05];
    ctx.footL = clamp(groundAt(track.x + sx, track.y + sz) - villager.ground, -0.05, 0.08);
    ctx.footR = clamp(groundAt(track.x - sx, track.y - sz) - villager.ground, -0.05, 0.08);
  }

  function impact(villager, kind) {
    if (!effects?.impact || villager.distance > 45 || !kind) return;
    const { actor } = villager;
    if (kind === "hit") actor.toolTip(point, 0.45);
    else if (["wood", "stone", "soil", "nail", "spark", "straw"].includes(kind)) actor.toolTip(point, 0.2);
    else if (kind === "splash" && villager.line) point.copy(villager.bobber);
    else if (kind === "note") villager.head(point).y += 0.35;
    else actor.handPosition("R", point);
    if (kind === "soil") point.y = groundAt(point.x, point.z) + 0.02;
    effects.impact(kind, point, villager);
    listener?.({ type: "impact", kind, id: villager.id, position: point });
  }

  function fishingLine(villager) {
    const fishing = villager.actor.clip === "fish" && villager.distance < 60 && villager.presence > 0.5;
    if (!fishing) {
      if (villager.line) villager.line.visible = false;
      return;
    }
    if (!villager.line) {
      villager.line = new THREE.Line(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(3 * 9), 3)), new THREE.LineBasicMaterial({ color: "#f2f5f7", transparent: true, opacity: 0.55 }));
      villager.line.frustumCulled = false;
      villager.bobber = new THREE.Vector3();
      villager.float = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), new THREE.MeshStandardMaterial({ color: "#d8402f", roughness: 0.35 }));
      villager.line.add(villager.float);
      root.add(villager.line);
    }
    villager.line.visible = true;
    const { actor, track } = villager;
    actor.toolTip(tip, 0.72);
    const yaw = actor.group.rotation.y;
    const cycle = (actor.clipTime % 7) / 7;
    const reel = smooth(0.78, 0.86, cycle) * smooth(1, 0.86, cycle);
    const out = 1.45 - reel * 0.5;
    const [bx, bz] = [track.x + Math.sin(yaw) * out, track.y + Math.cos(yaw) * out];
    villager.bobber.set(bx, Math.max(groundAt(bx, bz), 0) + 0.01 + Math.sin(now * 2.2) * 0.008 + reel * 0.35, bz);
    const array = villager.line.geometry.attributes.position.array;
    for (let i = 0; i < 9; i++) {
      const k = i / 8;
      array[i * 3] = tip.x + (bx - tip.x) * k;
      array[i * 3 + 1] = tip.y + (villager.bobber.y - tip.y) * k - Math.sin(k * Math.PI) * 0.09 * (1 - reel);
      array[i * 3 + 2] = tip.z + (bz - tip.z) * k;
    }
    villager.line.geometry.attributes.position.needsUpdate = true;
    villager.float.position.copy(villager.bobber);
  }

  function updateDeath(villager, dt) {
    const dead = villager.tick.alive === false || villager.tick.action === "dead";
    if (!dead) {
      if (villager.grave) {
        villager.grave.removeFromParent();
        villager.grave = null;
        villager.actor.setClip("cheer");
        villager.reviveFor = 2.4;
      }
      villager.deadFor = 0;
      return false;
    }
    if (!villager.deadFor) effects?.death?.(villager.head(point), villager);
    villager.deadFor += dt;
    if (villager.deadFor > GRAVE_DELAY && !villager.grave) {
      villager.grave = createProp("grave");
      villager.grave.position.set(villager.track.x, groundAt(villager.track.x, villager.track.y), villager.track.y);
      villager.grave.rotation.y = yawOf(villager.track.facing);
      villager.grave.scale.setScalar(0.01);
      root.add(villager.grave);
    }
    if (villager.grave) villager.grave.scale.setScalar(approach(villager.grave.scale.x, 1, 5, dt));
    return true;
  }

  function lantern(villager) {
    const prop = villager.actor.props.get("offhand");
    if (prop?.name !== "lantern" || villager.presence < 0.5) return;
    villager.actor.handPosition("L", point);
    point.y -= 0.05;
    const flicker = 1 + Math.sin(now * 13 + villager.frame) * 0.05 + Math.sin(now * 29 + villager.frame * 3) * 0.03;
    halos.halo(point.x, point.y, point.z, 0.85 * flicker, "#ffb054", 0.55);
    halos.pool(point.x, (villager.ground ?? 0) + 0.06, point.z, 3.6 * flicker, "#ff9a3c", 0.2);
    lights.request(point.x, point.y + 0.12, point.z, "#ffae5c", 1.5 * flicker, 5.5, 1);
  }

  function updateOne(villager, dt) {
    const { actor, tick: t, track } = villager;
    const { group, ctx } = actor;
    const isHeld = held?.id === villager.id;
    if (track.takeJump()) {
      villager.ground = null;
      effects?.appear?.(point.set(track.x, groundAt(track.x, track.y), track.y), villager);
    }
    if (isHeld) {
      track.x += (held.x - track.x) * (1 - Math.exp(-14 * dt));
      track.y += (held.y - track.y) * (1 - Math.exp(-14 * dt));
      track.speed = 0;
    } else {
      track.sample(now, dt);
      if (followed?.id === villager.id) Object.assign(track, { x: followed.x, y: followed.y });
    }
    const ground = groundAt(track.x, track.y);
    villager.ground = villager.ground === null ? ground : approach(villager.ground, ground, 18, dt);
    const lift = isHeld ? held.lift ?? 1.1 : 0;
    villager.lift = approach(villager.lift || 0, lift, isHeld ? 10 : 7, dt);
    group.position.set(track.x, villager.ground + villager.lift, track.y);
    const dead = updateDeath(villager, dt);

    villager.distance = camera.position.distanceTo(group.position) * Math.tan(((camera.fov || 45) * Math.PI) / 360) * 2;
    const wantedPresence = t.inside || villager.grave || hiddenId === villager.id ? 0 : 1;
    villager.presence = hiddenId === villager.id ? 0 : approach(villager.presence, wantedPresence, 9, dt);
    const inFace = camera.position.distanceTo(point.copy(group.position).setY(group.position.y + 0.82)) < elbow;
    group.visible = villager.presence > 0.04 && !inFace;
    if (!group.visible) {
      if (villager.line) villager.line.visible = false;
      return;
    }
    const readable = 1 + 0.42 * smooth(24, 75, villager.distance);
    villager.size = approach(villager.size ?? sizeOf(villager), sizeOf(villager), 1.5, dt);
    group.scale.setScalar(villager.spec.height * villager.size * readable * Math.min(1, villager.presence));
    const yaw = yawOf(track.facing);
    group.rotation.set(isHeld ? (held.swingZ ?? 0) * 0.5 : 0, yaw, isHeld ? -(held.swingX ?? 0) * 0.5 : 0, "XZY");

    const talking = villager.speech.until > now;
    ctx.mood = approach(ctx.mood, t.mood ?? 0.6, 2, dt);
    ctx.energy = t.needs?.energy ?? 0.8;
    ctx.fear = villager.citizen.belief?.fear ?? 0;
    ctx.awe = villager.citizen.belief?.faith ?? 0.3;
    ctx.moving = track.speed > 0.12;
    ctx.speed = track.speed / group.scale.y;
    ctx.speaking = talking;
    ctx.tone = talking ? villager.speech.tone : villager.heard?.until > now ? villager.heard.tone : null;
    ctx.ill = t.ill || villager.citizen.illness ? 1 : 0;
    ctx.grief = GRIEVING.has(villager.citizen.task?.action) ? 1 : 0;
    ctx.child = villager.spec.child;
    ctx.carry = t.carry || null;
    ctx.lantern = light < 0.32;
    if (villager.pending-- <= 0) {
      villager.item = inferItem(villager);
      villager.seated = nearSeating(villager);
      villager.pending = 20;
    }
    ctx.seated = villager.seated;
    ctx.shoulder = toolWhileWalking(t, villager.item);
    let clip = chooseClip({ ...t, moving: ctx.moving, speaking: talking && !ctx.moving }, { item: villager.item, seated: villager.seated });
    if (dead) clip = "die";
    else if (isHeld || villager.lift > 0.25) clip = "dangle";
    else if (villager.reviveFor > 0) {
      villager.reviveFor -= dt;
      clip = "cheer";
    }
    const started = actor.setClip(clip);
    if (started && clip === "die" && villager.deadFor > 3) {
      actor.clipTime = 5;
      actor.fade = 1;
    }
    actor.updateProps();

    actor.advance(dt, (kind) => impact(villager, kind), (side, run) => {
      if (villager.distance > 30) return;
      effects?.footstep?.(track.x, villager.ground, track.y, run);
      onStep?.({ id: villager.id, side, run, x: track.x, y: track.y });
    });

    const inView = frustum.intersectsSphere(sphere.set(point.copy(group.position).setY(group.position.y + 0.5), 1.4));
    const [close, medium] = ANIMATION_RANGE[level] || ANIMATION_RANGE.high;
    const stride = !inView ? 8 : villager.distance < close ? 1 : villager.distance < medium ? 2 : 4;
    villager.debt = (villager.debt || 0) + dt;
    if ((frame + villager.frame) % stride === 0) {
      actor.lookTarget = lookFor(villager);
      plantFeet(villager);
      actor.animate(villager.debt);
      villager.debt = 0;
    }
    if (inView) {
      fishingLine(villager);
      lantern(villager);
    }
  }

  function chooseLevels() {
    const [near, mid] = LEVELS[level] || LEVELS.high;
    let budget = 1;
    const ordered = [...villagers.values()].filter((v) => v.presence > 0.04).sort((a, b) => a.distance - b.distance);
    ordered.forEach((villager, rank) => {
      const { actor, distance } = villager;
      const slack = actor.level === "near" ? 1.15 : 0.95;
      const wanted = distance < near * slack && rank < 10 ? "near" : distance < mid * slack ? "mid" : "far";
      if (wanted === actor.level) return;
      if (!actor.hasLevel(wanted)) {
        if (budget <= 0) return;
        budget--;
      }
      actor.setLevel(wanted);
      actor.mesh.castShadow = level !== "low" || wanted !== "far";
    });
  }

  function markers() {
    for (const [mesh, id, pulse] of [[selected, selectedId, true], [hovered, hoveredId === selectedId ? null : hoveredId, false]]) {
      const villager = villagers.get(id);
      mesh.visible = Boolean(villager && villager.actor.group.visible);
      if (!mesh.visible) continue;
      const scale = villager.actor.group.scale.y * (pulse ? 1 + Math.sin(now * 3.2) * 0.05 : 1) * (1 + smooth(20, 80, villager.distance) * 0.8);
      mesh.position.set(villager.track.x, villager.ground + 0.045, villager.track.y);
      mesh.scale.set(scale, 1, scale);
      if (pulse) halos.pool(villager.track.x, villager.ground + 0.05, villager.track.y, 1.7 * scale, "#ffb94a", 0.12);
    }
  }

  function update(dt, state = {}) {
    const step = Math.min(dt, 0.25);
    now += step;
    frame++;
    if (state.avatar) avatar = state.avatar;
    if (typeof state.light === "number") light = state.light;
    const target = view?.mode?.follow;
    elbow = state.mode === "avatar" && !state.firstPerson ? 1 : 0.34;
    followed = target && state.mode === "follow" && state.focus ? { id: target, x: state.focus.x, y: state.focus.z } : null;
    halos.begin();
    lights.begin();
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    speakers = 0;
    for (const villager of villagers.values()) if (villager.speech.until > now) speakers++;
    for (const villager of villagers.values()) updateOne(villager, step);
    chooseLevels();
    markers();
    halos.end();
    lights.end();
  }

  function pick(raycaster) {
    const { ray } = raycaster;
    let best = null;
    for (const villager of villagers.values()) {
      if (!villager.actor.group.visible && !villager.grave) continue;
      const scale = villager.grave ? 0.5 : villager.actor.group.scale.y;
      const base = point.set(villager.track.x, villager.ground ?? 0, villager.track.y);
      const top = tip.copy(base).setY(base.y + 0.95 * scale);
      const gap = Math.sqrt(ray.distanceSqToSegment(base, top, segment));
      const distance = ray.origin.distanceTo(segment);
      if (gap > 0.24 * scale + distance * 0.006) continue;
      if (!best || distance + gap * 2 < best.score) best = { citizen: villager.id, kind: "citizen", id: villager.id, distance, score: distance + gap * 2, point: segment.clone() };
    }
    return best;
  }

  return {
    init,
    tick,
    patch,
    event,
    update,
    pick,
    has: (id) => villagers.has(id),
    ids: () => [...villagers.keys()],
    positionOf(id, out = new THREE.Vector3()) {
      const villager = villagers.get(id);
      return villager ? out.set(villager.track.x, villager.ground ?? groundAt(villager.track.x, villager.track.y), villager.track.y) : null;
    },
    headOf(id, out = new THREE.Vector3()) {
      const villager = villagers.get(id);
      if (!villager) return null;
      if (villager.ground === null) villager.ground = groundAt(villager.track.x, villager.track.y);
      return villager.head(out);
    },
    facingOf: (id) => villagers.get(id)?.track.facing ?? 0,
    speedOf: (id) => villagers.get(id)?.track.speed ?? 0,
    eyesOf(id, out = { position: new THREE.Vector3(), facing: 0, bob: 0 }) {
      const villager = villagers.get(id);
      if (!villager) return null;
      villager.head(out.position);
      out.position.y += 0.02;
      out.facing = villager.track.facing;
      out.bob = villager.actor.ctx.moving ? Math.abs(Math.sin(villager.actor.phase * Math.PI * 2)) : 0;
      return out;
    },
    infoOf(id) {
      const villager = villagers.get(id);
      return villager ? { ...villager.citizen, ...villager.tick, clip: villager.actor.clip, distance: villager.distance, visible: villager.actor.group.visible, inside: Boolean(villager.tick.inside), emotion: emotionOf(villager.tick), speaking: villager.speech.until > now } : null;
    },
    setHidden(id) {
      hiddenId = id;
    },
    setSelected(id) {
      selectedId = id;
    },
    setHovered(id) {
      hoveredId = id;
    },
    setHeld(id, target = null) {
      const previous = held && villagers.get(held.id);
      if (previous && (!id || held.id !== id)) previous.track = new Track(previous.track.x, previous.track.y, previous.track.facing, now);
      held = id ? { id, x: 0, y: 0, ...target } : null;
    },
    setQuality(next) {
      level = next;
    },
    onImpact(fn) {
      listener = fn;
    },
    dispose() {
      for (const id of [...villagers.keys()]) remove(id);
      halos.dispose();
      lights.dispose();
      root.removeFromParent();
    },
  };
}
