import * as THREE from "three";
import { createGlow } from "./fx/glow.js";
import { lightsFor } from "./fx/lights.js";
import { linkEffects, shakerOf } from "./fx/link.js";
import { HumanActor, approach, wrap } from "./rig/actor.js";
import { COLOSSUS_BONES, ColossusPose, buildColossus, buildFirmament, colossalStride, firmamentMaterial } from "./rig/colossus.js";
import { clamp, lerp, smooth } from "./rig/builder.js";
import { createActorMaterial } from "./rig/material.js";
import { createProp } from "./rig/props.js";
import { yawOf } from "./track.js";

const ACT_CLIPS = {
  talk: "talk", shout: "shout", give: "give", bless: "bless", strike: "smite", comfort: "comfort", help: "hammer", gather: "pick",
  lead: "beckon", release: "wave", kneel: "kneel", dance: "dance",
};
const ACT_SECONDS = { talk: 2.4, shout: 1.9, give: 2.3, bless: 2.2, strike: 1, comfort: 2.4, help: 2.4, gather: 2, lead: 1.5, release: 1.6, kneel: 4, dance: 5 };
const SCALE = { human: 1.04, giant: 4.1, light: 1.45 };
const TALL = { human: 1, giant: 4, light: 1.6 };
const point = new THREE.Vector3();
const spot = new THREE.Vector3();
const tilt = new THREE.Quaternion();
const lean = new THREE.Euler();

const TRAVELLER = {
  seed: "the-stranger", skin: "#d9a37a", hair: "#efe9dc", hairStyle: "short", beard: "short", outfit: "tunic", main: "#33568c", second: "#c9a961", pants: "#4a3a30", accent: "#c4392f", cloth: "#efe4cb",
  eye: "#e0a92c", hat: null, traveller: true, work: null, age: 48, lashes: false, build: 1, height: 1, jaw: 0.95, nose: 0, browThick: 0.008, freckles: false, ear: 1,
};
const RADIANT = { ...TRAVELLER, seed: "the-light", outfit: "robe", traveller: false, age: 30, main: "#f3e6cf", accent: "#ffcf70", hair: "#e8c583", skin: "#f6dcc4", eye: "#4b8fd0", hat: null, hairStyle: "long", beard: "none", lashes: true, build: 0.92 };

const NOISE = `
  #ifndef saturate
  #define saturate(a) clamp(a, 0.0, 1.0)
  #endif
  float cellHash(vec3 p) { p = fract(p * vec3(443.897, 441.423, 437.195)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
  float softNoise(vec3 p) { vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(cellHash(i), cellHash(i + vec3(1,0,0)), f.x), mix(cellHash(i + vec3(0,1,0)), cellHash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(cellHash(i + vec3(0,0,1)), cellHash(i + vec3(1,0,1)), f.x), mix(cellHash(i + vec3(0,1,1)), cellHash(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;

function spiritMaterial(fragment, uniforms, options = {}) {
  return new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { uTime: { value: 0 }, uPresence: { value: 1 }, uPulse: { value: 0 }, ...uniforms },
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      attribute vec3 color;
      attribute vec2 surface;
      varying vec3 vNormalView; varying vec3 vView; varying vec3 vRest; varying vec3 vWorld; varying vec3 vTone; varying vec2 vSurface;
      void main() {
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 world = modelMatrix * vec4(transformed, 1.0);
        vec4 mv = modelViewMatrix * vec4(transformed, 1.0);
        vNormalView = normalize(transformedNormal); vView = -mv.xyz; vRest = position; vWorld = world.xyz; vTone = color; vSurface = surface;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec3 vNormalView; varying vec3 vView; varying vec3 vRest; varying vec3 vWorld; varying vec3 vTone; varying vec2 vSurface;
      uniform float uTime; uniform float uPresence; uniform float uPulse;
      ${NOISE}
      ${fragment}`,
    ...options,
  });
}

const radiantMaterial = () => spiritMaterial(`
  void main() {
    vec3 n = normalize(vNormalView); vec3 v = normalize(vView);
    float facing = saturate(dot(n, v));
    float rim = pow(1.0 - facing, 1.7);
    float flow = softNoise(vec3(vRest.xz * 14.0, vRest.y * 9.0 - uTime * 1.1));
    float veins = smoothstep(0.5, 0.85, flow);
    float tone = dot(vTone, vec3(0.3, 0.5, 0.2));
    vec3 core = mix(vec3(0.95, 0.52, 0.2), vec3(1.0, 0.8, 0.52), saturate(n.y * 0.5 + 0.5)) * mix(0.45, 1.1, smoothstep(0.0, 0.45, tone));
    float form = 0.3 + 0.62 * saturate(n.y * 0.55 + n.x * 0.35 + 0.45);
    vec3 color = core * form * (1.75 + uPulse * 0.7) + rim * vec3(1.9, 1.15, 0.42) + veins * vec3(0.3, 0.19, 0.06);
    float eye = step(vSurface.x, 0.15) * step(0.03, vSurface.y);
    color = mix(color, mix(vec3(0.08, 0.2, 0.55), vec3(1.6, 1.5, 1.3), smoothstep(0.05, 0.8, vTone.r)), eye);
    float hem = smoothstep(0.03, 0.3, vRest.y);
    gl_FragColor = vec4(color, saturate(hem * (0.86 + rim * 0.2)) * uPresence);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`, {});

function depthPrimer() {
  return new THREE.MeshBasicMaterial({ colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });
}

function veil(vertex, fragment, uniforms) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uPresence: { value: 0 }, uPulse: { value: 0 }, ...uniforms },
    vertexShader: vertex, fragmentShader: fragment,
  });
}

function wingMesh(side) {
  const rows = 26;
  const columns = 40;
  const positions = [];
  const uvs = [];
  const index = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= columns; i++) {
    const u = i / columns;
    const v = j / rows;
    const span = u * 0.95;
    const arch = Math.sin(u * Math.PI * 0.62) * 0.42;
    const drop = (0.18 + 0.62 * Math.sin(u * Math.PI * 0.9 + 0.35)) * v;
    positions.push(side * (0.05 + span * (1 - v * 0.16)), arch - drop, -0.09 - u * 0.16 - v * 0.09);
    uvs.push(u, v);
    if (i < columns && j < rows) {
      const a = j * (columns + 1) + i;
      index.push(a, a + columns + 1, a + 1, a + 1, a + columns + 1, a + columns + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  const material = veil(`
    varying vec2 vUv; uniform float uTime; uniform float uPulse;
    void main() {
      vUv = uv; vec3 p = position;
      float beat = sin(uTime * 1.6 - uv.x * 1.4) * (0.10 + uPulse * 0.16);
      p.y += beat * uv.x * uv.x; p.z += cos(uTime * 1.6 - uv.x * 1.2) * 0.12 * uv.x;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }`, `
    varying vec2 vUv; uniform float uTime; uniform float uPresence; uniform float uPulse;
    void main() {
      float slant = vUv.x * 15.0 + vUv.y * 2.4;
      float cell = fract(slant);
      float feather = smoothstep(0.0, 0.16, cell) * smoothstep(1.0, 0.45, cell);
      float tipCut = smoothstep(1.0, 0.72, vUv.y + 0.16 * abs(cell - 0.5) + 0.1 * sin(floor(slant) * 2.7));
      float covert = smoothstep(0.42, 0.0, vUv.y);
      float shimmer = 0.75 + 0.25 * sin(uTime * 2.4 - vUv.x * 9.0 + vUv.y * 5.0);
      float edge = smoothstep(0.045, 0.0, vUv.y) * 1.3;
      float a = (feather * (0.55 - vUv.y * 0.3) + covert * 0.4 + edge) * tipCut * smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.93, vUv.x) * shimmer;
      vec3 tint = mix(vec3(1.0, 0.82, 0.48), vec3(1.0, 0.55, 0.2), vUv.y);
      gl_FragColor = vec4(tint * a * (0.8 + uPulse) * uPresence, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  return mesh;
}

function haloMesh(radius, thickness, teeth) {
  const mesh = new THREE.Mesh(new THREE.RingGeometry(radius - thickness, radius + thickness * 3.4, 96, 3), veil(`
    varying vec2 vPlane; void main() { vPlane = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`, `
    varying vec2 vPlane; uniform float uTime; uniform float uPresence; uniform float uPulse;
    void main() {
      float r = length(vPlane); float a = atan(vPlane.y, vPlane.x);
      float core = smoothstep(${(thickness * 0.9).toFixed(4)}, 0.0, abs(r - ${radius.toFixed(4)}));
      float rays = pow(0.5 + 0.5 * cos(a * ${teeth.toFixed(1)} + uTime * 0.4), 14.0) * smoothstep(${(radius + thickness * 3.2).toFixed(4)}, ${radius.toFixed(4)}, r) * step(${radius.toFixed(4)}, r);
      vec3 color = vec3(1.0, 0.8, 0.42) * (core * 1.7 + rays * 1.1) * (1.0 + uPulse);
      gl_FragColor = vec4(color * uPresence, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`));
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  return mesh;
}

function twinMesh(actor) {
  const primer = new THREE.SkinnedMesh(actor.mesh.geometry, depthPrimer());
  primer.boundingSphere = actor.mesh.boundingSphere;
  primer.bind(actor.rig.skeleton, actor.mesh.bindMatrix);
  primer.renderOrder = 5;
  actor.mesh.renderOrder = 6;
  actor.mesh.material.depthFunc = THREE.LessEqualDepth;
  actor.group.add(primer);
  return primer;
}

function buildForm(form) {
  if (form === "human") {
    const material = createActorMaterial({ rim: 1.5 });
    const actor = new HumanActor(TRAVELLER, { material });
    actor.setLevel("near");
    actor.staff = true;
    return { actor, extras: [], materials: [] };
  }
  if (form === "giant") return buildGiant();
  const material = radiantMaterial();
  const actor = new HumanActor(RADIANT, { material });
  actor.propMaterial = material;
  actor.setLevel("near");
  actor.mesh.castShadow = false;
  actor.mesh.receiveShadow = false;
  const primer = twinMesh(actor);
  const wings = [wingMesh(1), wingMesh(-1)];
  for (const wing of wings) actor.bones.chest.add(wing);
  const halo = haloMesh(0.22, 0.012, 24);
  halo.position.set(0, 0.16, -0.13);
  actor.bones.head.add(halo);
  const extras = [...wings, halo];
  return { actor, primer, extras, materials: [material, ...extras.map((mesh) => mesh.material)] };
}

function buildGiant() {
  const material = createActorMaterial({ rim: 1.9 });
  const actor = new HumanActor({ seed: "the-colossus" }, { material, bones: COLOSSUS_BONES, PoseType: ColossusPose, build: buildColossus, stride: colossalStride });
  actor.setLevel("near");
  actor.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.6, 0), 1.5);
  const cloak = new THREE.SkinnedMesh(buildFirmament(), firmamentMaterial());
  cloak.boundingSphere = actor.mesh.boundingSphere;
  cloak.bind(actor.rig.skeleton, actor.mesh.bindMatrix);
  cloak.castShadow = cloak.receiveShadow = true;
  actor.group.add(cloak);
  const crown = haloMesh(0.19, 0.006, 24);
  crown.position.set(0, 0.12, -0.12);
  actor.bones.head.add(crown);
  return { actor, extras: [cloak, crown], materials: [cloak.material, crown.material], glow: material.userData.glow, cloak: cloak.material.uniforms };
}

export function createAvatarActor({ scene, heightAt, camera, quality = "high", actors = null, view: stage = null, effects = linkEffects(actors), onShake = shakerOf(stage), onStep = null }) {
  const root = new THREE.Group();
  root.name = "avatar";
  scene.add(root);
  const halos = createGlow(scene, 64);
  const lights = lightsFor("avatar", { scene, camera, quality });
  const forms = {};
  const place = { x: 0, y: 0, facing: 0, vx: 0, vy: 0, speed: 0, ground: 0, ready: false };
  const wanted = { x: 0, y: 0, facing: 0, at: 0, vx: 0, vy: 0 };
  let state = { active: false, form: "human", moving: false, act: null, carry: null };
  let now = 0;
  let presence = 0;
  let firstPerson = false;
  let actUntil = 0;
  let actName = null;
  let pulse = 0;
  let light = 1;
  let sparkle = 0;
  let predicted = null;
  let shown = null;
  let guided = false;

  function current() {
    const form = SCALE[state.form] ? state.form : "human";
    forms[form] ||= buildForm(form);
    if (shown !== form) {
      for (const [name, entry] of Object.entries(forms)) entry.actor.group.visible = name === form;
      if (!forms[form].actor.group.parent) root.add(forms[form].actor.group);
      shown = form;
    }
    return forms[form];
  }

  function receive(avatar) {
    if (!avatar) return;
    const appearing = avatar.active && !state.active;
    const changed = avatar.active && avatar.form && avatar.form !== state.form;
    const act = typeof avatar.act === "string" ? avatar.act : avatar.act?.kind;
    if (act && act !== state.act) perform(act);
    state = { ...state, ...avatar, act: act || null };
    if (!avatar.active || !Number.isFinite(avatar.x)) return;
    const gap = Math.max(0.03, now - wanted.at);
    if (!appearing) {
      wanted.vx = clamp((avatar.x - wanted.x) / gap, -14, 14);
      wanted.vy = clamp((avatar.y - wanted.y) / gap, -14, 14);
    }
    Object.assign(wanted, { x: avatar.x, y: avatar.y, facing: avatar.facing ?? wanted.facing, at: now });
    if (!avatar.moving) wanted.vx = wanted.vy = 0;
    if (appearing || changed || Math.hypot(place.x - wanted.x, place.y - wanted.y) > 6) {
      Object.assign(place, { x: wanted.x, y: wanted.y, facing: wanted.facing, vx: 0, vy: 0, ground: heightAt(wanted.x, wanted.y), ready: true });
      if (appearing) presence = 0;
      if (appearing || changed) effects?.manifest?.(spot.set(place.x, place.ground, place.y), state.form, true);
    }
  }

  function perform(kind) {
    if (!ACT_CLIPS[kind]) return;
    actName = kind;
    actUntil = now + (ACT_SECONDS[kind] || 1.5);
    pulse = 1;
    if (state.active) current().actor.setClip(ACT_CLIPS[kind], { restart: true });
  }

  function strikeEffects(entry, kind) {
    entry.actor.handPosition("R", point);
    if (kind === "strike") {
      onShake?.(state.form === "giant" ? 0.9 : 0.35);
      effects?.divine?.(point, "player", state.form === "giant" ? 2.4 : 1);
    } else if (kind === "bless" || kind === "comfort") effects?.heal?.(point, 1);
    else if (kind === "shout") effects?.shockring?.(spot.set(place.x, place.ground + 0.1, place.y), "#ffd77a", 14, 1.3);
  }

  function event(e) {
    if (e.type === "avatarAct" && e.ok !== false) {
      if (actName !== e.kind || actUntil < now) perform(e.kind);
      if (state.active) strikeEffects(current(), e.kind);
    }
    if (e.type === "avatar" && e.state === "leave") effects?.manifest?.(spot.set(place.x, place.ground, place.y), state.form, false);
    if (e.type === "playerSay" && state.active) perform("talk");
  }

  function follow(view, dt) {
    if (view.mode !== "avatar" || !view.focus || !state.active) {
      if (guided) predicted = null;
      guided = false;
      return;
    }
    const { x, z } = view.focus;
    const previous = guided && predicted ? predicted : { x, y: z, vx: 0, vy: 0 };
    const k = 1 - Math.exp(-14 * dt);
    const [vx, vy] = [(x - previous.x) / Math.max(dt, 1e-3), (z - previous.y) / Math.max(dt, 1e-3)];
    predicted = { x, y: z, vx: previous.vx + (vx - previous.vx) * k, vy: previous.vy + (vy - previous.vy) * k, facing: state.facing };
    guided = true;
  }

  function move(dt) {
    if (predicted) {
      Object.assign(place, { x: predicted.x, y: predicted.y });
      place.vx = predicted.vx || 0;
      place.vy = predicted.vy || 0;
      place.facing = wrap(place.facing + wrap((predicted.facing ?? place.facing) - place.facing) * (1 - Math.exp(-14 * dt)));
    } else {
      const ahead = Math.min(0.16, now - wanted.at);
      const [tx, ty] = [wanted.x + wanted.vx * ahead, wanted.y + wanted.vy * ahead];
      const k = 1 - Math.exp(-13 * dt);
      const [px, py] = [place.x, place.y];
      place.x += (tx - place.x) * k;
      place.y += (ty - place.y) * k;
      const smoothing = 1 - Math.exp(-10 * dt);
      place.vx += ((place.x - px) / Math.max(dt, 1e-3) - place.vx) * smoothing;
      place.vy += ((place.y - py) / Math.max(dt, 1e-3) - place.vy) * smoothing;
      const heading = Math.hypot(wanted.vx, wanted.vy) > 0.4 ? Math.atan2(wanted.vy, wanted.vx) : wanted.facing;
      place.facing = wrap(place.facing + wrap(heading - place.facing) * (1 - Math.exp(-12 * dt)));
    }
    place.speed = Math.hypot(place.vx, place.vy);
    const floor = heightAt(place.x, place.y);
    const surface = state.form === "light" ? Math.max(floor, 0) + 0.12 : state.form === "human" ? Math.max(floor, -0.15) : floor;
    place.ground = approach(place.ground, surface, 14, dt);
  }

  function auras(entry, dt) {
    const { form } = state;
    const height = TALL[form];
    const breathe = 1 + Math.sin(now * 1.7) * 0.06;
    const visible = presence * (firstPerson ? 0 : 1);
    const night = 1 - light;
    if (form === "human") {
      if (visible > 0.1) {
        halos.halo(place.x, place.ground + 0.62, place.y, 2 * breathe, "#ffcf80", (0.05 + night * 0.1 + pulse * 0.15) * visible);
        halos.pool(place.x, place.ground + 0.05, place.y, 2.6 * breathe, "#ffc56b", (0.015 + night * 0.16 + pulse * 0.2) * visible);
        if (entry.actor.props.get("tool")?.name === "staff") {
          entry.beacon.updateWorldMatrix(true, false);
          point.set(0, -0.086, 0).applyMatrix4(entry.beacon.matrixWorld);
          halos.halo(point.x, point.y, point.z, 0.75 * breathe, "#ffd68a", (0.2 + night * 0.2 + pulse * 0.5) * visible);
          lights.request(point.x + Math.cos(place.facing) * 0.35, point.y + 0.1, point.z + Math.sin(place.facing) * 0.35, "#ffd08a", 0.4 + night * 1.2 + pulse * 2.5, 7.5, 3);
        }
      } else if (firstPerson && night > 0.3) lights.request(place.x, place.ground + 1.1, place.y, "#ffd08a", night * 1.6, 7, 3);
      return;
    }
    if (form === "giant") {
      halos.pool(place.x, place.ground + 0.07, place.y, 9 * breathe, "#6f8dff", (0.05 + night * 0.18 + pulse * 0.2) * presence);
      if (visible > 0.1) halos.halo(place.x, place.ground + 2.6, place.y, 8.5 * breathe, "#7f8dff", (0.05 + night * 0.08 + pulse * 0.12) * visible);
      lights.request(place.x, place.ground + 3, place.y, "#8fa2ff", 2 + night * 6, 14, 6);
    } else {
      halos.pool(place.x, place.ground + 0.05, place.y, 6.5 * breathe, "#ffbf5e", (0.06 + night * 0.32 + pulse * 0.25) * presence);
      if (visible > 0.1) halos.halo(place.x, place.ground + 1, place.y, 4.6 * breathe, "#ffc873", (0.03 + night * 0.05 + pulse * 0.12) * visible);
      lights.request(place.x, place.ground + 1.3, place.y, "#ffd28a", 3 + night * 7 + pulse * 5, 12, 6);
    }
    sparkle += dt * visible * (form === "light" ? 26 : 16);
    while (sparkle > 1) {
      sparkle--;
      const a = Math.random() * Math.PI * 2;
      const r = (form === "light" ? 0.55 : 1.2) * (0.4 + Math.random() * 0.8);
      effects?.mote?.(place.x + Math.cos(a) * r, place.ground + Math.random() * height * 0.95, place.y + Math.sin(a) * r, form === "light" ? "#ffdf9a" : "#a8bcff", form === "light" ? 1 : 1.7);
    }
  }

  function update(dt, view = {}) {
    const step = Math.min(dt, 0.2);
    now += step;
    halos.begin();
    lights.begin();
    if (view.avatar) receive(view.avatar);
    if (typeof view.light === "number") light = view.light;
    follow(view, step);
    presence = approach(presence, state.active ? 1 : 0, state.active ? 3.2 : 5, step);
    pulse = approach(pulse, 0, 2.2, step);
    root.visible = presence > 0.02 && place.ready;
    if (root.visible) {
      const entry = current();
      const { actor } = entry;
      if (state.active) move(step);
      const { ctx, group } = actor;
      const scale = SCALE[state.form] ?? 1;
      const emerge = smooth(0, 1, presence);
      group.position.set(place.x, place.ground, place.y);
      group.scale.set(scale * lerp(0.6, 1, emerge), scale * emerge, scale * lerp(0.6, 1, emerge));
      group.rotation.y = yawOf(place.facing);
      ctx.moving = state.active && place.speed > 0.15;
      ctx.speed = place.speed / scale;
      ctx.carry = state.carry || null;
      ctx.mood = 0.75;
      ctx.speaking = actName === "talk";
      ctx.tone = "warm";
      const acting = actUntil > now && !(ctx.moving && actUntil - now < (ACT_SECONDS[actName] || 1) - 0.35);
      const floating = state.form === "light";
      const giant = state.form === "giant";
      const clip = acting ? ACT_CLIPS[actName] : floating ? "float" : ctx.moving ? (giant ? "march" : "walk") : giant ? "loom" : "idle";
      actor.setClip(clip);
      actor.updateProps();
      if (actor.staff && !ctx.carry && ["idle", "walk", "talk", "beckon", "shout"].includes(clip)) {
        actor.equip("tool", "staff", actor.sockets.right);
        actor.gripStaff = true;
        entry.beacon ||= createProp("beacon");
        const staff = actor.props.get("tool");
        if (entry.beacon.parent !== staff) staff.add(entry.beacon);
        entry.beacon.castShadow = false;
      } else actor.gripStaff = false;
      actor.lookTarget = view.gaze || null;
      actor.advance(step, null, (side, run) => {
        onStep?.({ avatar: true, form: state.form, side, run, x: place.x, y: place.y });
        if (state.form === "giant") {
          const s = side === "L" ? 1 : -1;
          spot.set(place.x + Math.cos(group.rotation.y) * 0.2 * s, place.ground, place.y - Math.sin(group.rotation.y) * 0.2 * s);
          const near = clamp(1 - camera.position.distanceTo(spot) / 45);
          onShake?.(0.16 + 0.3 * near);
          effects?.stomp?.(spot);
        } else effects?.footstep?.(place.x, place.ground, place.y, run);
      });
      actor.animate(step);
      if (actor.gripStaff) {
        holdStaff(actor, clip);
        hang(entry.beacon, group, actor);
      }
      const crowding = camera.position.distanceTo(spot.set(place.x, place.ground + 0.7 * scale, place.y)) < (state.form === "giant" ? 0.6 : 0.95) * scale;
      const bodily = !firstPerson && !crowding;
      actor.mesh.visible = bodily;
      if (entry.primer) entry.primer.visible = bodily;
      for (const mesh of entry.extras) mesh.visible = bodily;
      for (const prop of actor.props.values()) prop.visible = bodily;
      for (const material of entry.materials) {
        material.uniforms.uTime.value = now;
        if (material.uniforms.uPresence) material.uniforms.uPresence.value = emerge;
        material.uniforms.uPulse.value = pulse;
      }
      if (entry.cloak) {
        entry.cloak.uGust.value = approach(entry.cloak.uGust.value, clamp(place.speed * 0.14), 3, step);
        entry.glow.value = 0.62 + light * 0.38 + pulse * 0.8;
      }
      auras(entry, step);
    }
    halos.end();
    lights.end();
  }

  const level = new THREE.Quaternion();
  function hang(beacon, group, actor) {
    beacon.position.set(0, 0.538, 0.092);
    beacon.parent.updateWorldMatrix(true, false);
    beacon.parent.getWorldQuaternion(level).invert();
    const stride = Math.min(1, place.speed * 0.4);
    const swing = Math.sin(actor.phase * Math.PI * 4 + 0.6) * 0.28 * stride + Math.sin(now * 1.9) * 0.05;
    beacon.quaternion.copy(level).multiply(group.quaternion).multiply(tilt.setFromEuler(lean.set(swing, 0, Math.sin(now * 1.3) * 0.06)));
  }

  const staffTarget = new THREE.Vector3();
  function holdStaff(actor, clip) {
    const { pose } = actor;
    const plant = clip === "walk" ? Math.sin(actor.phase * Math.PI * 2) : 0;
    staffTarget.set(-0.165, -0.015 + Math.max(0, plant) * 0.03, 0.07 + plant * 0.045);
    pose.hand("R", staffTarget.x, staffTarget.y, staffTarget.z, { out: 1, down: 0.7 });
    pose.grip("R", [0.02, 1, -plant * 0.16 + 0.03], [0, 0, 1]);
    for (const name of ["armR", "foreR", "handR"]) actor.bones[name].quaternion.copy(pose.q[pose.index[name]]);
  }

  return {
    init(snapshot) {
      if (snapshot.avatar) receive(snapshot.avatar);
      else state.active = false;
    },
    tick(tickState) {
      if (typeof tickState.light === "number") light = tickState.light;
      if (tickState.avatar) receive(tickState.avatar);
    },
    patch(change) {
      if (change.avatar) receive(change.avatar);
    },
    event,
    update,
    perform,
    pick: () => null,
    predict(next) {
      predicted = next;
    },
    setFirstPerson(value) {
      firstPerson = Boolean(value);
    },
    setHidden(value) {
      firstPerson = Boolean(value);
    },
    get active() {
      return state.active;
    },
    get form() {
      return state.form;
    },
    positionOf(out = new THREE.Vector3()) {
      return place.ready ? out.set(place.x, place.ground, place.y) : null;
    },
    headOf(out = new THREE.Vector3()) {
      return place.ready ? out.set(place.x, place.ground + 0.89 * (SCALE[state.form] ?? 1), place.y) : null;
    },
    facingOf: () => place.facing,
    speedOf: () => place.speed,
    setQuality() {},
    dispose() {
      for (const entry of Object.values(forms)) {
        entry.actor.dispose();
        for (const mesh of entry.extras) mesh.geometry.dispose();
        for (const material of entry.materials) material.dispose();
      }
      halos.dispose();
      lights.dispose();
      root.removeFromParent();
    },
  };
}

export { createAvatarActor as createAvatar };
