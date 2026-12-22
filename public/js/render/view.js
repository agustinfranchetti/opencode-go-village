import { Color, PerspectiveCamera, Scene, SRGBColorSpace, Vector3, WebGLRenderer } from "three";
import { BUILDINGS, DAY_SECONDS } from "/shared/content.js";
import { createBuildings } from "./buildings.js";
import { createCameraRig } from "./camera.js";
import { createDecor } from "./decor.js";
import { env } from "./env.js";
import { Field } from "./field.js";
import { createFires } from "./fires.js";
import { createTimer, Pace, tierFor } from "./gauge.js";
import { createGrass } from "./grass.js";
import { Sight } from "./instances.js";
import { createNodes } from "./nodes.js";
import { angleDelta, clamp, damp, lerp } from "./noise.js";
import { blendGround } from "./palette.js";
import { createPost } from "./post.js";
import { createSky } from "./sky.js";
import { createTerrain } from "./terrain.js";
import { createWater } from "./water.js";
import { createWeather } from "./weather.js";

const TIERS = {
  high: { pixelRatio: 1.75, pixels: 4.2e6, shadow: 2048, terrain: [26, 62], shadowEvery: 1, detail: 15 },
  medium: { pixelRatio: 1.25, pixels: 2.4e6, shadow: 1536, terrain: [20, 52], shadowEvery: 2, detail: 11 },
  low: { pixelRatio: 1, pixels: 1.5e6, shadow: 1536, terrain: [11, 36], shadowEvery: 3, detail: 6 },
};
const METEOR_FLIGHT = 0.65;
const BLOOM = { spring: 1, summer: 0.7, autumn: 0.16, winter: 0 };

const ACTORS = [
  ["villagers", "createVillagers"],
  ["animals", "createAnimals"],
  ["avatar", "createAvatarActor"],
  ["effects", "createEffects"],
  ["bubbles", "createBubbles"],
];

class Tracks {
  constructor() {
    this.map = new Map();
    this.interval = 0.1;
    this.stamp = 0;
  }

  push(list, now) {
    if (this.stamp) this.interval = lerp(this.interval, clamp(now - this.stamp, 0.04, 0.5), 0.15);
    this.stamp = now;
    const seen = new Set();
    for (const item of list) {
      seen.add(item.id);
      const track = this.map.get(item.id);
      if (!track) {
        this.map.set(item.id, { data: item, x: item.x, y: item.y, facing: item.facing ?? 0, px: item.x, py: item.y, pf: item.facing ?? 0, speed: 0 });
        continue;
      }
      const jumped = Math.hypot(item.x - track.x, item.y - track.y) > 4;
      if (jumped) Object.assign(track, { x: item.x, y: item.y, facing: item.facing ?? 0 });
      track.px = track.x;
      track.py = track.y;
      track.pf = track.facing;
      track.data = item;
    }
    for (const id of this.map.keys()) if (!seen.has(id)) this.map.delete(id);
  }

  update(now, dt) {
    const t = clamp((now - this.stamp) / (this.interval * 1.05), 0, 1);
    for (const track of this.map.values()) {
      const x = lerp(track.px, track.data.x, t);
      const y = lerp(track.py, track.data.y, t);
      const speed = dt > 0 ? Math.hypot(x - track.x, y - track.y) / dt : 0;
      track.speed = damp(track.speed, Math.min(speed, 14), 8, dt);
      track.x = x;
      track.y = y;
      track.facing = track.pf + angleDelta(track.pf, track.data.facing ?? track.pf) * t;
    }
  }
}

function likelyTier(renderer) {
  const gl = renderer.getContext();
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  return tierFor(String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)));
}

export function createView(container, options = {}) {
  const canvas = document.createElement("canvas");
  Object.assign(canvas.style, { display: "block", width: "100%", height: "100%", outline: "none" });
  canvas.tabIndex = -1;
  container.appendChild(canvas);
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", stencil: false });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.info.autoReset = false;

  const scene = new Scene();
  const camera = new PerspectiveCamera(40, 1, 0.1, 820);
  const sky = createSky(scene);
  const fires = createFires(scene);
  const weather = createWeather(scene);
  const post = createPost(renderer);
  const listeners = new Map();
  const actors = {};
  const citizens = new Tracks();
  const beasts = new Tracks();
  const avatars = new Tracks();
  const people = new Map();
  const culling = new Sight();
  const failures = new Map();
  const state = {
    time: 0, hour: 9, day: 1, light: 1, night: 0, weather: "clear", season: "summer", snow: 0, wet: 0, wind: 0.3,
    mode: "god", selectedId: null, hoveredId: null, hiddenId: null, grabbed: null, avatar: null, paused: false, speed: 1,
    focus: new Vector3(), camera, citizens: [], emitters: { fires: [], chimneys: [], lamps: [] }, firstPerson: false, insets: { left: 0, right: 0, top: 0, bottom: 0 },
  };

  let quality = options.quality && options.quality !== "auto" ? options.quality : likelyTier(renderer);
  let automatic = !options.quality || options.quality === "auto";
  let world = null;
  let tool = { kind: "select" };
  let snapshot = null;
  let lastTick = null;
  let hourShown = null;
  let cursor = null;
  let grab = null;
  let clock = performance.now() / 1000;
  let elapsed = 0;
  let frame = 0;
  let disposed = false;
  let ready = false;
  let seasonBlend = 1;
  let warm = 3;
  const pace = new Pace(quality);
  const timer = createTimer(renderer);
  let nextBolt = 0;
  let impactAt = 0;
  const held = [];

  const emit = (name, payload) => {
    for (const fn of listeners.get(name) ?? []) {
      try {
        fn(payload);
      } catch (error) {
        console.error(`view listener ${name}`, error);
      }
    }
  };

  const heightAt = (x, y) => (world ? world.field.heightAt(x, y) : 0);

  const poseOf = (id) => {
    const track = citizens.map.get(id);
    if (!track || track.data.alive === false) return null;
    return { x: track.x, y: track.y, facing: track.facing, speed: track.speed, sleeping: Boolean(track.data.sleeping), size: track.data.size ?? 1, height: heightAt(track.x, track.y) };
  };

  const avatarPose = () => {
    const track = avatars.map.get("avatar");
    if (!track?.data.active) return null;
    return { x: track.x, y: track.y, facing: track.facing, speed: track.speed, form: track.data.form, height: heightAt(track.x, track.y) };
  };

  const obstructs = (x, y, z) => world?.buildings.obstructs(x, y, z) ?? false;

  const screens = (x, z, reach, except = null) => {
    if (!world) return () => false;
    const crowd = except ? state.citizens.filter((c) => c.id !== except && !c.inside && c.alive !== false).map((c) => poseOf(c.id)).filter((p) => p && Math.hypot(p.x - x, p.y - z) < Math.min(reach, 4)).map((p) => ({ x: p.x, y: p.y, base: p.height, size: p.size ?? 1 })) : [];
    const people = (px, py, pz) => crowd.some((p) => py < p.base + 1.15 * p.size && Math.hypot(px - p.x, pz - p.y) < 0.27 * p.size);
    const [walls, trees] = [world.buildings.screens(x, z, reach), world.nodes.screens(x, z, reach)];
    return (px, py, pz) => people(px, py, pz) || walls(px, py, pz) || trees(px, py, pz);
  };

  const rig = createCameraRig({
    camera,
    element: canvas,
    getField: () => world?.field,
    obstructs,
    screens,
    poseOf,
    avatarPose,
    emit: (name, payload) => (name === "mode" ? setMode(payload) : emit(name, payload)),
    onTap: (event, locked) => tap(event, locked),
    onHover: (event) => {
      cursor = { x: event.clientX, y: event.clientY, type: event.pointerType };
    },
    claimDrag: (phase, event) => dragVillager(phase, event),
  });

  const guard = (name, method, ...args) => {
    const actor = actors[name];
    if (!actor || typeof actor[method] !== "function") return undefined;
    try {
      return actor[method](...args);
    } catch (error) {
      const count = (failures.get(name) ?? 0) + 1;
      failures.set(name, count);
      if (count <= 3) console.error(`actor ${name}.${method}`, error);
      if (count > 40) delete actors[name];
      return undefined;
    }
  };
  const broadcast = (method, ...args) => {
    for (const name of Object.keys(actors)) guard(name, method, ...args);
  };

  const loadActors = async () => {
    for (const [name, factory] of ACTORS) {
      if (options.actors === false) return;
      try {
        const module = await import(`../actors/${name}.js`);
        if (disposed) return;
        if (typeof module[factory] !== "function") throw new Error(`missing ${factory}`);
        actors[name] = module[factory]({ scene, heightAt, camera, quality, container, actors, view, renderer, getField: () => world?.field });
        if (snapshot) guard(name, "init", snapshot);
        if (lastTick) guard(name, "tick", lastTick);
        guard(name, "setQuality", quality);
        guard(name, "setSelected", state.selectedId);
      } catch (error) {
        console.warn(`actor module ${name} unavailable`, error);
      }
    }
    emit("actors", Object.keys(actors));
  };

  const castRay = (ray) => {
    const { origin, direction } = ray.ray;
    const ground = world?.field.raycast(origin, direction) ?? null;
    const limit = ground ? ground.distance + 0.35 : 900;
    const hit = { citizen: null, building: null, node: null, animal: null, avatar: false, x: ground?.x ?? null, y: ground?.y ?? null };
    let best = limit;
    const consider = (candidate, apply, bias = 0) => {
      if (!candidate) return;
      const distance = candidate.distance ?? 0;
      if (distance - bias > best) return;
      best = distance - bias;
      hit.citizen = hit.building = hit.node = hit.animal = null;
      apply(candidate);
      hit.distance = distance;
    };
    if (world) {
      consider(world.buildings.raycast(origin, direction, limit), (c) => (hit.building = c.building.id));
      consider(world.nodes.raycast(origin, direction, limit), (c) => (hit.node = c.node.id));
    }
    const bias = 1.2 + rig.distance * 0.02;
    consider(guard("animals", "pick", ray), (c) => (hit.animal = c.animal?.id ?? c.animal ?? c.id), bias);
    consider(guard("villagers", "pick", ray) ?? pickFallback(origin, direction), (c) => (hit.citizen = c.citizen?.id ?? c.citizen ?? c.id), bias);
    if (rig.kind === "eyes" && hit.citizen === rig.mode.eyes) hit.citizen = null;
    const anchor = hit.citizen ? citizens.map.get(hit.citizen) : hit.animal ? beasts.map.get(hit.animal) : null;
    if (anchor && hit.x === null) Object.assign(hit, { x: anchor.x, y: anchor.y });
    return hit;
  };

  const point = new Vector3();
  const pickFallback = (origin, direction) => {
    if (actors.villagers) return null;
    let best = null;
    for (const [id, track] of citizens.map) {
      point.set(track.x, heightAt(track.x, track.y) + 0.5, track.y).sub(origin);
      const along = point.dot(direction);
      const miss = Math.sqrt(Math.max(0, point.lengthSq() - along * along));
      if (along > 0 && miss < 0.42 + along * 0.004 && (!best || along < best.distance)) best = { citizen: id, distance: along };
    }
    return best;
  };

  const tap = (event, locked) => {
    if (!world) return;
    const rect = canvas.getBoundingClientRect();
    const hit = castRay(locked ? rig.centerRay() : rig.rayAt(event.clientX, event.clientY));
    const screen = locked ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : { x: event.clientX, y: event.clientY };
    if (tool.kind === "ghost" && ghostAt) Object.assign(hit, { x: ghostAt.x, y: ghostAt.y, valid: ghostAt.ok });
    if (hit.x === null && !hit.citizen && !hit.building && !hit.animal && !hit.node) return;
    emit("pick", { ...hit, screen });
  };

  const dragVillager = (phase, event) => {
    if (tool.kind !== "grab" || !world) return false;
    if (phase === "down") {
      const hit = castRay(rig.rayAt(event.clientX, event.clientY));
      if (!hit.citizen) return false;
      const track = citizens.map.get(hit.citizen);
      grab = { id: hit.citizen, x: track.x, y: track.y, tx: track.x, ty: track.y, lift: 0, swingX: 0, swingZ: 0, vx: 0, vz: 0, held: true, release: 0 };
      state.grabbed = grab;
      emit("grab", { citizen: hit.citizen });
      return true;
    }
    if (!grab?.held) return false;
    const spot = rig.groundUnder(event.clientX, event.clientY);
    if (spot) {
      grab.tx = clamp(spot.x, 0.5, world.field.size - 0.5);
      grab.ty = clamp(spot.y, 0.5, world.field.size - 0.5);
    }
    if (phase === "up") {
      grab.held = false;
      grab.release = 0.9;
      emit("drop", { citizen: grab.id, x: grab.tx, y: grab.ty });
    }
    return true;
  };

  const updateGrab = (raw) => {
    if (!grab) return;
    const dt = Math.min(raw, 0.04);
    const pull = 1 - Math.exp(-13 * dt);
    const ox = grab.x;
    const oy = grab.y;
    grab.x += (grab.tx - grab.x) * pull;
    grab.y += (grab.ty - grab.y) * pull;
    grab.vx += (-(grab.x - ox) / Math.max(dt, 0.001) * 0.09 - grab.swingX) * 60 * dt;
    grab.vz += (-(grab.y - oy) / Math.max(dt, 0.001) * 0.09 - grab.swingZ) * 60 * dt;
    grab.vx *= Math.exp(-3.2 * dt);
    grab.vz *= Math.exp(-3.2 * dt);
    grab.swingX = clamp(grab.swingX + grab.vx * dt, -1, 1);
    grab.swingZ = clamp(grab.swingZ + grab.vz * dt, -1, 1);
    grab.lift = damp(grab.lift, grab.held ? 1.35 : 0, grab.held ? 9 : 13, dt);
    grab.z = heightAt(grab.x, grab.y) + grab.lift;
    if (!grab.held) {
      grab.release -= raw;
      const track = citizens.map.get(grab.id);
      const arrived = track && Math.hypot(track.data.x - grab.tx, track.data.y - grab.ty) < 1.2;
      if (grab.release <= 0 || (arrived && grab.lift < 0.05)) {
        if (track && arrived) Object.assign(track, { x: grab.x, y: grab.y, px: grab.x, py: grab.y });
        grab = null;
        state.grabbed = null;
        guard("villagers", "setHeld", null);
        return;
      }
    }
    guard("villagers", "setHeld", grab.id, { x: grab.x, y: grab.y, lift: grab.lift, swingX: grab.swingX, swingZ: grab.swingZ });
  };

  let ghostAt = null;
  let hovered = null;
  const updateCursor = () => {
    if (!world) return;
    env.uPlotColor.value.w = 0;
    const brushing = tool.kind === "brush";
    env.uBrush.value.w = damp(env.uBrush.value.w, brushing && cursor ? 1 : 0, 12, 0.016);
    if (grab?.held) {
      env.uBrush.value.set(grab.x, grab.y, 0.55, 1);
      env.uBrushColor.value.set("#ffe2a0");
      return;
    }
    if (!cursor) {
      if (tool.kind !== "ghost") world.buildings.hideGhost();
      return;
    }
    if (brushing || tool.kind === "ghost") {
      const spot = rig.groundUnder(cursor.x, cursor.y);
      if (!spot) return;
      if (brushing) {
        env.uBrush.value.x = spot.x;
        env.uBrush.value.y = spot.y;
        env.uBrush.value.z = tool.radius ?? 2;
        env.uBrushColor.value.set(tool.color ?? "#ffd27a");
        return;
      }
      const kind = typeof tool.building === "string" ? tool.building : tool.building?.kind;
      const spec = BUILDINGS[kind];
      if (!spec) return;
      const x = clamp(Math.round(spot.x - spec.w / 2), 0, world.field.size - spec.w);
      const y = clamp(Math.round(spot.y - spec.h / 2), 0, world.field.size - spec.h);
      const ok = tool.canPlace ? tool.canPlace(kind, x, y) : world.buildings.canPlace(kind, x, y);
      ghostAt = { x, y, ok, kind };
      world.buildings.showGhost(kind, x, y, ok);
      env.uPlot.value.set(x, y, spec.w, spec.h);
      env.uPlotColor.value.set(ok ? 0.25 : 1, ok ? 0.95 : 0.14, ok ? 0.35 : 0.08, 1);
      return;
    }
    if (frame % 4 || cursor.type === "touch" || rig.kind === "eyes") return;
    const hit = castRay(rig.rayAt(cursor.x, cursor.y));
    const id = hit.citizen ?? hit.animal ?? hit.building ?? hit.node;
    rig.turnCursor(id ? (tool.kind === "grab" && hit.citizen ? "grab" : "pointer") : "");
    if (id === hovered) return;
    hovered = id;
    state.hoveredId = hit.citizen ?? null;
    guard("villagers", "setHovered", state.hoveredId);
    emit("hover", { ...hit, screen: { x: cursor.x, y: cursor.y } });
  };

  const updateRing = (dt) => {
    const ring = env.uRing.value;
    const id = state.selectedId;
    const b = id && world?.buildings.records.get(id)?.b;
    const n = id && world?.nodes.records.get(id);
    const animal = id && beasts.map.get(id);
    const spot = b ? { x: b.x + b.w / 2, y: b.y + b.h / 2, r: Math.hypot(b.w, b.h) / 2 + 0.25 } : n ? { x: n.x, y: n.y, r: 0.75 } : animal ? { x: animal.x, y: animal.y, r: 0.55 } : null;
    if (spot) {
      ring.x = spot.x;
      ring.y = spot.y;
      ring.z = damp(ring.z, spot.r, 9, dt);
    }
    ring.w = damp(ring.w, spot ? 1 : 0, 9, dt);
  };

  const updatePushers = () => {
    const near = [];
    const own = avatarPose();
    if (own) near.push([own.x, own.y, own.form === "light" ? 0.3 : 1, -1]);
    for (const track of citizens.map.values()) {
      const d = Math.hypot(track.x - state.focus.x, track.y - state.focus.z);
      if (d < 16) near.push([track.x, track.y, 1, d]);
    }
    near.sort((a, b) => a[3] - b[3]);
    env.uPushers.value.forEach((v, i) => (near[i] ? v.set(near[i][0], near[i][1], near[i][2]) : v.set(0, -99, 0)));
  };

  const applySeason = (blend) => {
    blendGround(state.season, blend);
    world?.nodes.setSeason(state.season, blend);
  };

  const teardown = () => {
    if (!world) return;
    scene.remove(world.terrain.mesh, world.water.mesh, world.grass.group, world.nodes.group, world.buildings.group, world.decor.group);
    for (const part of [world.terrain, world.water, world.grass, world.nodes, world.buildings, world.decor]) part.dispose();
    world = null;
  };

  const setup = (data) => {
    teardown();
    const field = new Field(data.world);
    field.build(data.world.buildings);
    const terrain = createTerrain(field);
    const water = createWater(field);
    const grass = createGrass(field);
    const nodes = createNodes(field);
    const decor = createDecor(field);
    const buildings = createBuildings(field, {
      onEmitters: (emitters) => {
        state.emitters = emitters;
        fires.setEmitters(emitters);
        guard("effects", "setEmitters", emitters);
      },
    });
    nodes.init(data.world.nodes);
    nodes.decorate();
    buildings.init(data.world.buildings);
    buildings.setBridges(data.world.bridges);
    field.onChange((area) => {
      nodes.reposition(area);
      buildings.reposition(area);
      decor.reposition(area);
    });
    scene.add(terrain.mesh, water.mesh, grass.group, nodes.group, buildings.group, decor.group);
    world = { field, terrain, water, grass, nodes, buildings, decor };
    applySeason(1);
    applyQuality();
  };

  const resize = () => {
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const device = window.devicePixelRatio || 1;
    const native = Math.min(device, 2, Math.sqrt(6e6 / Math.max(1, width * height)));
    const ratio = Math.min(device, TIERS[quality].pixelRatio, Math.sqrt(TIERS[quality].pixels / Math.max(1, width * height))) * pace.scale;
    renderer.setPixelRatio(native);
    renderer.setSize(width, height, false);
    camera.aspect = width / Math.max(1, height);
    post.setSize(width * ratio, height * ratio, width * native);
  };

  const applyQuality = () => {
    const tier = TIERS[quality];
    sky.setShadow(tier.shadow);
    fires.setQuality(quality);
    weather.setQuality(quality);
    post.setQuality(quality);
    if (world) {
      world.terrain.setDetail(...tier.terrain);
      world.grass.setQuality(quality);
      world.decor.setQuality(quality);
    }
    broadcast("setQuality", quality);
    resize();
    pace.tier = quality;
    pace.rest(2.5);
    timer.reset();
    warm = 2.5;
  };

  const adapt = (raw) => {
    if (document.hidden) return;
    warm = Math.max(0, warm - raw);
    const next = pace.observe(raw, timer.milliseconds);
    if (!next || !automatic) return;
    quality = next.tier;
    if (next.rebuilt) {
      applyQuality();
      emit("quality", quality);
    } else resize();
  };

  const advanceClock = (dt) => {
    const goal = state.hour;
    if (hourShown === null) hourShown = goal;
    let gap = goal - hourShown;
    if (gap > 12) gap -= 24;
    if (gap < -12) gap += 24;
    hourShown += gap * (1 - Math.exp(-(Math.abs(gap) > 0.6 ? 1.6 : 6) * dt));
    hourShown = (hourShown + 24) % 24;
  };

  const step = (dt) => {
    elapsed += dt;
    const now = clock;
    env.uTime.value = elapsed;
    if (held.length && now >= impactAt) for (const data of held.splice(0)) applyPatch(data);
    citizens.update(now, dt);
    beasts.update(now, dt);
    avatars.update(now, dt);
    advanceClock(dt);
    if (seasonBlend < 1) {
      seasonBlend = Math.min(1, seasonBlend + dt * 0.35);
      applySeason(seasonBlend >= 1 ? 1 : 1 - Math.exp(-dt * 1.8));
    }
    rig.update(dt, elapsed);
    updateGrab(dt);

    const focus = rig.focus;
    if (world) world.buildings.veil(camera.position, rig.subject, rig.kind === "god" ? 0.8 : 1.02);
    state.focus.copy(focus);
    env.uFocus.value.copy(focus);
    const close = rig.kind === "god" ? clamp(rig.distance * 0.1, 0.7, 2.4) : 1.15;
    const sight = env.uSight.value;
    sight.x = damp(sight.x, close, 5, dt);
    sight.y = damp(sight.y, rig.peers || rig.kind === "follow" || (rig.kind === "avatar" && !rig.firstPerson) ? Math.max(1, rig.bulk) : 0, 4, dt);
    sight.z = damp(sight.z, rig.kind === "god" ? 3 : 0, 5, dt);
    const span = clamp(rig.distance * 0.85 + 7, 13, 58);
    sky.update(dt, { hour: hourShown, season: state.season, weather: state.weather, focus, span });
    Object.assign(state, {
      time: elapsed,
      hourShown,
      light: lerp(sky.state.light, state.tickLight ?? sky.state.light, 0.3),
      night: sky.state.night,
      snow: sky.state.snow,
      wet: sky.state.wet,
      wind: sky.state.wind,
      mode: rig.kind,
      firstPerson: rig.firstPerson,
    });

    if (world) {
      world.field.update(dt);
      world.nodes.update(dt);
      world.buildings.update(dt, { hour: hourShown, night: Math.max(sky.state.night, sky.state.gloom * 0.55) });
      world.grass.setBloom(BLOOM[state.season] ?? 0.5);
      world.terrain.update(camera);
      world.grass.update(focus, camera);
      culling.aim(camera, sky.state.shadow, TIERS[quality].detail);
      world.nodes.cull(culling);
      world.decor.cull(culling);
    }
    fires.update(focus, Math.max(sky.state.night, sky.state.gloom * 0.3), elapsed);
    if (state.weather === "storm" && elapsed > nextBolt) {
      if (nextBolt) sky.flash();
      nextBolt = elapsed + 5 + Math.random() * 11;
    }
    weather.update(dt, { weather: state.weather, camera, focus, elapsed });
    updatePushers();
    updateCursor();
    updateRing(dt);

    const hidden = rig.kind === "eyes" && rig.blend > 0.72 ? rig.mode.eyes : null;
    if (hidden !== state.hiddenId) {
      state.hiddenId = hidden;
      guard("villagers", "setHidden", hidden);
    }
    guard("avatar", "setHidden", rig.kind === "avatar" && rig.firstPerson);
    broadcast("update", dt, state);
  };

  const draw = () => {
    const far = clamp((rig.distance - 14) / 40);
    const lens = post.lens;
    lens.x = rig.kind === "god" ? camera.position.distanceTo(rig.focus) : 6;
    lens.y = rig.kind === "god" ? 5 + rig.distance * 0.24 : 22;
    lens.z = rig.kind === "god" ? 12 + rig.distance * 0.75 : 90;
    lens.w = rig.kind === "god" ? 0.55 + 0.35 * far : 0.55;
    post.grade.x = lerp(1.42, 1.75, sky.state.night) * (1 + sky.state.gloom * 0.12);
    post.grade.y = 0.36 + sky.state.night * 0.3;
    post.grade.z = 1.16 - sky.state.gloom * 0.1;
    post.grade.w = Math.max(rig.blink, rig.kind === "eyes" && citizens.map.get(rig.mode.eyes)?.data.sleeping ? 0.45 * rig.blend : 0);
    renderer.shadowMap.needsUpdate = warm > 0 || frame % TIERS[quality].shadowEvery === 0;
    renderer.info.reset();
    timer.begin();
    post.render(scene, camera, {
      sunDirection: env.uSunDir.value,
      sunTint: sky.sun.color,
      shafts: sky.state.night > 0.5 ? 0 : (0.42 + sky.state.golden * 0.3) * (1 - sky.state.gloom),
      seed: elapsed,
    });
    timer.end();
  };

  const loop = () => {
    if (disposed) return;
    requestAnimationFrame(loop);
    const now = performance.now() / 1000;
    const raw = now - clock;
    clock = now;
    frame++;
    try {
      step(Math.min(raw, 0.25));
      draw();
    } catch (error) {
      if ((failures.get("frame") ?? 0) < 5) console.error("frame", error);
      failures.set("frame", (failures.get("frame") ?? 0) + 1);
    }
    adapt(raw);
    if (!ready && world) {
      ready = true;
      emit("ready", true);
    }
  };

  const setMode = (next) => {
    const id = next?.follow ?? next?.eyes;
    if (id !== undefined && !citizens.map.has(id)) {
      emit("mode", rig.mode);
      return false;
    }
    if (next === "avatar" && !avatarPose()) {
      pendingAvatar = true;
      return false;
    }
    pendingAvatar = false;
    rig.setMode(next);
    emit("mode", next);
    return true;
  };
  let pendingAvatar = false;

  const locate = (target) => {
    if (target && typeof target === "object") return target;
    const track = citizens.map.get(target) ?? beasts.map.get(target);
    if (track) return { x: track.x, y: track.y };
    const b = world?.buildings.records.get(target)?.b;
    if (b) return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    const n = world?.nodes.records.get(target);
    return n ? { x: n.x, y: n.y } : null;
  };

  const absorbAvatar = (avatar) => {
    if (!avatar) return;
    if (avatar.active && !state.avatar?.active) avatars.map.clear();
    state.avatar = avatar;
    avatars.push([{ id: "avatar", ...avatar }], clock);
    if (avatar.active && pendingAvatar) setMode("avatar");
    if (!avatar.active && rig.kind === "avatar") setMode("god");
  };

  const applyPatch = (data) => {
    if (world) {
      if (data.tiles?.length) world.field.patchTiles(data.tiles);
      for (const id of data.removedNodes ?? []) world.nodes.remove(id);
      for (const node of data.nodes ?? []) world.nodes.upsert(node);
      const touched = [];
      for (const id of data.removedBuildings ?? []) {
        world.buildings.remove(id);
        const plot = world.field.unregisterPlot(id);
        if (plot) touched.push(plot);
      }
      for (const b of data.buildings ?? []) {
        const plot = world.field.plots.get(b.id);
        if (!plot || plot.x !== b.x || plot.y !== b.y) {
          world.field.registerPlot(b);
          touched.push(b);
        }
        world.buildings.upsert(b);
      }
      for (const p of touched) world.field.refreshRect(p.x, p.y, p.x + p.w, p.y + p.h);
      if (data.bridges) world.buildings.setBridges(data.bridges);
    }
    for (const c of data.citizens ?? []) people.set(c.id, c);
    for (const id of data.removedCitizens ?? []) people.delete(id);
    if (data.climate) {
      if (data.climate.season && data.climate.season !== state.season) {
        state.season = data.climate.season;
        seasonBlend = 0;
      }
      if (data.climate.weather) state.weather = data.climate.weather;
    }
    if (data.sim) Object.assign(state, { paused: Boolean(data.sim.paused), speed: data.sim.speed ?? state.speed });
    broadcast("patch", data);
  };

  const view = {
    scene,
    camera,
    renderer,
    state,
    canvas,
    get mode() {
      return rig.mode;
    },
    get quality() {
      return quality;
    },
    get frameTime() {
      return pace.frame;
    },
    get stats() {
      return { ...renderer.info.render, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, frameMs: pace.frame * 1000, gpuMs: timer.milliseconds, quality, scale: pace.scale };
    },
    get actors() {
      return actors;
    },
    get rig() {
      return rig;
    },
    heightAt,
    init(data) {
      snapshot = data;
      held.length = 0;
      lastTick = null;
      state.season = data.climate?.season ?? "summer";
      state.weather = data.climate?.weather ?? "clear";
      state.hour = data.hour ?? 9;
      state.day = data.day ?? 1;
      state.simTime = data.time ?? 0;
      state.paused = Boolean(data.paused);
      state.speed = data.speed ?? 1;
      hourShown = null;
      seasonBlend = 1;
      people.clear();
      for (const c of data.citizens) people.set(c.id, c);
      setup(data);
      citizens.push(data.citizens, clock);
      beasts.push(data.animals ?? [], clock);
      absorbAvatar(data.avatar);
      const center = data.world.center ?? { x: data.world.size / 2, y: data.world.size / 2 };
      rig.jump({ x: center.x, z: center.y, distance: 58, yaw: 0.2 });
      rig.lookAt(center.x, center.y, 34);
      broadcast("init", data);
    },
    tick(data) {
      lastTick = data;
      state.hour = data.hour;
      state.day = data.day;
      state.simTime = data.time;
      state.tickLight = data.light;
      state.weather = data.weather ?? state.weather;
      state.citizens = data.citizens;
      citizens.push(data.citizens, clock);
      beasts.push(data.animals ?? [], clock);
      absorbAvatar(data.avatar);
      broadcast("tick", data);
    },
    patch(data) {
      if (clock < impactAt || held.length) held.push(data);
      else applyPatch(data);
    },
    event(data) {
      const strike = data.type === "power" && data.ok !== false && ["lightning", "meteor"].includes(data.power);
      if (strike) {
        const spot = data.params ?? {};
        const near = 1 - clamp(Math.hypot((spot.x ?? 0) - rig.focus.x, (spot.y ?? 0) - rig.focus.z) / 60);
        if (!actors.effects) rig.shake((data.power === "meteor" ? 1.1 : 0.55) * near);
        if (data.power === "lightning") sky.flash();
        else impactAt = clock + METEOR_FLIGHT;
      }
      if (data.type === "thunder") sky.flash();
      broadcast("event", data);
    },
    setMode,
    setTool(next) {
      tool = next ?? { kind: "select" };
      if (tool.kind !== "ghost") {
        ghostAt = null;
        world?.buildings.hideGhost();
      }
      if (tool.kind !== "grab" && grab?.held) {
        grab.held = false;
        grab.release = 0.2;
      }
    },
    get tool() {
      return tool;
    },
    on(name, fn) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(fn);
      return () => listeners.get(name)?.delete(fn);
    },
    focus(target, distance) {
      const spot = locate(target);
      if (!spot) return false;
      if (rig.kind !== "god") setMode("god");
      const reach = distance ?? Math.min(rig.distance, 15);
      if (citizens.map.has(target)) rig.track(target, reach);
      else rig.lookAt(spot.x, spot.y, reach);
      return true;
    },
    face: (id) => rig.faceTo(id),
    hides: (id) => rig.hides(id) > 0.6,
    vantage: ({ x, z, distance, yaw, tilt }) => (world ? rig.vantage({ x, z, distance, yaw, tilt }) : { yaw, tilt }),
    keepClear(find) {
      state.walls = find;
    },
    frame({ left = 0, right = 0, top = 0, bottom = 0, headroom = 0 }) {
      state.insets = { left, right, top, bottom };
      rig.frame((left - right) / 2, (top + headroom - bottom) / 2);
    },
    select(id) {
      state.selectedId = id ?? null;
      guard("villagers", "setSelected", state.selectedId);
      if (id && locate(id)) env.uRing.value.z = 0.2;
    },
    setQuality(next) {
      if (next === "auto") {
        automatic = true;
        return;
      }
      if (!TIERS[next]) return;
      automatic = false;
      quality = next;
      pace.scale = 1;
      applyQuality();
      emit("quality", quality);
    },
    nearestTarget(range = 4) {
      const own = avatarPose();
      if (!own || !world) return null;
      const scale = own.form === "giant" ? 1.8 : 1;
      const ahead = rig.kind === "avatar" ? rig.avatarYaw : Math.atan2(-Math.cos(own.facing), -Math.sin(own.facing));
      const fx = -Math.sin(ahead);
      const fy = -Math.cos(ahead);
      let best = null;
      const weigh = (key, id, x, y, radius, bonus) => {
        const dx = x - own.x;
        const dy = y - own.y;
        const distance = Math.max(0, Math.hypot(dx, dy) - radius);
        if (distance > range * scale) return;
        const length = Math.hypot(dx, dy) || 1;
        const align = (dx * fx + dy * fy) / length;
        if (align < -0.2 && distance > 0.9) return;
        const score = distance - align * 1.4 - bonus;
        if (!best || score < best.score) best = { [key]: id, distance, score };
      };
      for (const [id, t] of citizens.map) if (t.data.alive !== false && !t.data.inside) weigh("citizen", id, t.x, t.y, 0.3, 1.1);
      for (const [id, r] of world.buildings.records) weigh("building", id, r.b.x + r.b.w / 2, r.b.y + r.b.h / 2, Math.min(r.b.w, r.b.h) / 2 + 0.2, r.b.status === "site" || r.b.kind === "farm" ? 0.4 : -3);
      for (const [id, r] of world.nodes.records) weigh("node", id, r.x, r.y, 0.4, 0);
      if (!best) for (const [id, t] of beasts.map) weigh("animal", id, t.x, t.y, 0.3, 0);
      if (!best) return null;
      delete best.score;
      return best;
    },
    project(x, y, lift = 1) {
      point.set(x, heightAt(x, y) + lift, y).project(camera);
      const rect = canvas.getBoundingClientRect();
      return { x: rect.left + (point.x * 0.5 + 0.5) * rect.width, y: rect.top + (0.5 - point.y * 0.5) * rect.height, visible: point.z < 1 && Math.abs(point.x) < 1.1 && Math.abs(point.y) < 1.1 };
    },
    shake: (amount) => rig.shake(amount),
    flash: () => sky.flash(),
    snapshotImage() {
      draw();
      return canvas.toDataURL("image/jpeg", 0.92);
    },
    dispose() {
      disposed = true;
      observer.disconnect();
      canvas.removeEventListener("pointerleave", leave);
      document.removeEventListener("visibilitychange", refocus);
      broadcast("dispose");
      teardown();
      rig.dispose();
      sky.dispose();
      fires.dispose();
      weather.dispose();
      post.dispose();
      renderer.dispose();
      canvas.remove();
      listeners.clear();
    },
  };

  const leave = () => {
    cursor = null;
    if (hovered) {
      hovered = null;
      emit("hover", { citizen: null, building: null, node: null, animal: null, x: null, y: null, screen: null });
    }
  };
  const refocus = () => {
    pace.rest(1);
  };
  document.addEventListener("visibilitychange", refocus);
  canvas.addEventListener("pointerleave", leave);
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  scene.background = new Color("#9fb8c4");
  applyQuality();
  loadActors();
  requestAnimationFrame(loop);
  view.dayLength = DAY_SECONDS;
  return view;
}
