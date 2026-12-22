import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import * as THREE from "three";
import { chooseClip, emotionOf, POSE_CLIPS } from "../public/js/actors/behaviour.js";
import { createEffects } from "../public/js/actors/effects.js";
import { blocked, settle, splitSpeech } from "../public/js/actors/fx/speech.js";
import { createAnimals } from "../public/js/actors/animals.js";
import { createAvatarActor } from "../public/js/actors/avatar.js";
import { createBubbles } from "../public/js/actors/bubbles.js";
import { createVillagers } from "../public/js/actors/villagers.js";
import { HumanActor } from "../public/js/actors/rig/actor.js";
import { buildBody, describeVillager, HAIR_STYLES, OUTFITS } from "../public/js/actors/rig/body.js";
import { CLIPS, footPath, gait } from "../public/js/actors/rig/clips.js";
import { Track, yawOf } from "../public/js/actors/track.js";
import { AVATAR_ACTS, POWER_IDS, SEASONS } from "../src/shared/content.js";
import { createSim } from "../src/sim/Sim.js";
import { makeSnapshot, makeTickState } from "./fixtures/snapshot.js";

class FakeNode {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.dataset = {};
    this.style = { setProperty() {} };
    this.classList = { toggle() {} };
    this.textContent = "";
    this.markup = "";
    this.offsetWidth = 120;
    this.offsetHeight = 40;
  }
  set innerHTML(value) {
    this.markup = value;
  }
  append(...nodes) {
    this.children.push(...nodes);
  }
  setAttribute() {}
  remove() {}
  walk(visit) {
    visit(this);
    for (const child of this.children) child.walk?.(visit);
  }
}

const canvasContext = new Proxy({}, { get: (_, key) => (key.startsWith?.("create") ? () => ({ addColorStop() {} }) : () => {}), set: () => true });

before(() => {
  globalThis.document = {
    head: new FakeNode("head"),
    getElementById: () => null,
    createElement: (tag) => (tag === "canvas" ? { getContext: () => canvasContext } : new FakeNode(tag)),
  };
});
after(() => delete globalThis.document);

const camera = () => {
  const c = new THREE.PerspectiveCamera(45, 1.6, 0.1, 400);
  c.position.set(36, 14, 52);
  c.lookAt(36, 0, 38);
  c.updateMatrixWorld();
  return c;
};
const flat = () => 0;
const rayTo = (target, height = 0.4) => {
  const from = target.clone().add(new THREE.Vector3(0.5, 6, 3));
  return new THREE.Raycaster(from, target.clone().setY(height).sub(from).normalize());
};
const finite = (object) => {
  object.traverse((node) => {
    for (const v of [...node.position.toArray(), ...node.quaternion.toArray().slice(0, 4), ...node.scale.toArray()]) assert.ok(Number.isFinite(v), `${node.name} has a broken transform`);
  });
};

test("every look, trade and level of detail builds a sound body", () => {
  const trades = [null, "farming", "fishing", "building", "cooking", "mining", "healing", "teaching", "faith", "guarding", "hunting", "art"];
  for (const [i, hairStyle] of HAIR_STYLES.entries()) {
    const outfit = OUTFITS[i % OUTFITS.length];
    const spec = describeVillager({ id: `v${i}`, name: `N${i}`, age: 20 + i * 5, color: "#ff8800", look: { hairStyle, outfit, skin: "#c68a5e", hair: "#2b1d14" } }, trades[i % trades.length]);
    for (const detail of [0.5, 0.28]) {
      const geometry = buildBody(spec, detail);
      assert.ok(geometry.attributes.position.array.every(Number.isFinite));
      assert.ok(geometry.attributes.normal.array.every(Number.isFinite));
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox;
      assert.ok(min.y > -0.05 && max.y > 0.8 && max.y < 1.45, `${hairStyle} stands ${min.y} to ${max.y}`);
    }
  }
});

test("a villager whose look is missing or unknown still gets a body", () => {
  for (const citizen of [{ id: "a" }, { id: "b", look: { hairStyle: "mohawk", outfit: "spacesuit", skin: "nope" }, color: null }]) assert.ok(buildBody(describeVillager(citizen, null), 0.28).attributes.position.count > 100);
});

test("every clip animates to finite bones with feet on the ground", () => {
  const actor = new HumanActor(describeVillager({ id: "v1", name: "Ana", color: "#e4572e" }, null));
  actor.setLevel("far");
  const toe = new THREE.Vector3();
  for (const name of Object.keys(CLIPS)) {
    actor.setClip(name);
    actor.ctx.moving = Boolean(CLIPS[name].moves);
    actor.ctx.speed = actor.ctx.moving ? 1.4 : 0;
    actor.updateProps();
    for (let i = 0; i < 40; i++) {
      actor.advance(0.07, null, null);
      actor.animate(0.07);
    }
    finite(actor.group);
    actor.group.updateMatrixWorld(true);
    if (["float", "dangle", "sleep", "die"].includes(name)) continue;
    for (const side of ["footL", "footR"]) assert.ok(actor.bones[side].getWorldPosition(toe).y > -0.03, `${name} pushes ${side} to ${toe.y}`);
  }
});

test("a planted foot slides back exactly as fast as the villager advances", () => {
  for (const speed of [0.6, 1.2, 2, 3.2]) {
    const g = gait(speed);
    const dt = 0.0005;
    const slip = [];
    for (let phase = 0.01; phase + g.cadence * dt < g.duty; phase += 0.02) {
      const a = footPath(phase, g);
      const b = footPath(phase + g.cadence * dt, g);
      if (a.planted && b.planted) slip.push(Math.abs((a.z - b.z) / dt - speed) / speed);
    }
    assert.ok(slip.length > 3);
    assert.ok(Math.max(...slip) < 0.02, `slips ${(Math.max(...slip) * 100).toFixed(1)}% at ${speed}`);
  }
});

test("tracks glide between ticks and jump on teleports", () => {
  const track = new Track(0, 0, 0, 0);
  let previous = 0;
  let fastest = 0;
  for (let f = 1; f < 240; f++) {
    const now = f / 60;
    if (f % 6 === 0) track.push(now * 1.5, 0, 0, now);
    track.sample(now, 1 / 60);
    fastest = Math.max(fastest, track.x - previous);
    assert.ok(track.x >= previous - 1e-9);
    previous = track.x;
  }
  assert.ok(fastest < (1.5 / 60) * 1.6, `stutters ${fastest}`);
  assert.ok(Math.abs(track.speed - 1.5) < 0.1);
  track.push(30, 20, 0, 4.1);
  assert.equal(track.takeJump(), true);
  assert.deepEqual([track.x, track.y], [30, 20]);
});

test("facing maps the model onto the direction of travel", () => {
  for (const facing of [0, 1, -2.5, Math.PI]) {
    const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), yawOf(facing));
    assert.ok(Math.abs(forward.x - Math.cos(facing)) < 1e-9 && Math.abs(forward.z - Math.sin(facing)) < 1e-9);
  }
});

test("a living simulation never asks for a gesture the villagers do not know", () => {
  const sim = createSim({ seed: 11, roster: Array.from({ length: 10 }, (_, i) => ({ id: `v${i + 1}`, modelId: "mock:mock", modelName: "Mock", color: "#e4572e" })), language: "es" });
  const unknown = new Set();
  const clips = new Set();
  for (let i = 0; i < 6000; i++) {
    sim.step(0.1);
    if (i % 5) continue;
    for (const c of sim.tickState().citizens) {
      if (c.pose && !POSE_CLIPS[c.pose]) unknown.add(c.pose);
      const clip = chooseClip(c);
      clips.add(clip);
      assert.ok(CLIPS[clip], `${clip} has no animation`);
    }
  }
  assert.deepEqual([...unknown], []);
  assert.ok(clips.size >= 6, [...clips].join());
});

test("needs become emotions only when they are urgent", () => {
  assert.equal(emotionOf({ needs: { food: 0.1, energy: 0.8 } }), "hungry");
  assert.equal(emotionOf({ needs: { food: 0.6, energy: 0.8 } }), null);
  assert.equal(emotionOf({ alive: false, needs: { food: 0 } }), null);
  assert.equal(emotionOf({ action: "flee", needs: {} }), "fear");
});

function village(citizens = 12) {
  const scene = new THREE.Scene();
  const actors = {};
  const lens = camera();
  const options = { scene, heightAt: flat, camera: lens, quality: "medium", actors, view: { mode: "god", state: { focus: new THREE.Vector3(36, 0, 38) }, shake() {} } };
  const container = Object.assign(new FakeNode("div"), { clientWidth: 1200, clientHeight: 700 });
  Object.assign(actors, { villagers: createVillagers(options), animals: createAnimals(options), avatar: createAvatarActor(options), effects: createEffects(options), bubbles: createBubbles({ ...options, container }) });
  const snapshot = makeSnapshot({ citizens });
  for (const actor of Object.values(actors)) actor.init(snapshot);
  let elapsed = 0;
  const run = (seconds, alter = () => {}, state = {}) => {
    for (let i = 0; i < seconds * 20; i++) {
      elapsed += 0.05;
      if (i % 2 === 0) {
        const tick = makeTickState(snapshot, elapsed);
        alter(tick);
        for (const actor of Object.values(actors)) actor.tick(tick);
      }
      for (const actor of Object.values(actors)) actor.update(0.05, { mode: "god", light: 1, season: "summer", weather: "clear", focus: options.view.state.focus, camera: lens, ...state });
    }
  };
  const send = (event) => {
    for (const actor of Object.values(actors)) actor.event(event);
  };
  return { scene, actors, snapshot, run, send, container };
}

const forced = (id, change) => (tick) => Object.assign(tick.citizens.find((c) => c.id === id), change);

test("villagers die, leave a grave and come back", () => {
  const { scene, actors, run } = village();
  run(1);
  run(9, forced("v3", { alive: false, action: "dead", moving: false }));
  assert.equal(actors.villagers.infoOf("v3").clip, "die");
  assert.equal(actors.villagers.infoOf("v3").visible, false);
  assert.ok(actors.villagers.pick(rayTo(actors.villagers.positionOf("v3"), 0.2)));
  run(1, forced("v3", { alive: true, action: "idle", step: "idle" }));
  assert.equal(actors.villagers.infoOf("v3").clip, "cheer");
  finite(scene);
});

test("indoors, hidden and held villagers are drawn accordingly", () => {
  const { actors, run } = village();
  run(1.5, forced("v2", { inside: "b8" }));
  assert.equal(actors.villagers.infoOf("v2").visible, false);
  actors.villagers.setHidden("v1");
  actors.villagers.setHeld("v4", { x: 30, y: 30, lift: 1.3, swingX: 0.2, swingZ: 0 });
  run(1.5);
  assert.equal(actors.villagers.infoOf("v1").visible, false);
  assert.equal(actors.villagers.infoOf("v4").clip, "dangle");
  assert.ok(actors.villagers.positionOf("v4").distanceTo(new THREE.Vector3(30, 0, 30)) < 1.2);
});

test("children are small, bare-chinned and grow without being rebuilt", () => {
  const { actors, snapshot, run } = village();
  const child = { ...snapshot.citizens[3], age: 6, look: { ...snapshot.citizens[3].look, beard: "full" } };
  const spec = describeVillager(child);
  assert.equal(spec.child, true);
  assert.equal(spec.beard, "none");
  assert.deepEqual(describeVillager({ ...child, age: 7 }), spec);
  actors.villagers.patch({ citizens: [child] });
  run(3, forced(child.id, { size: 0.59 }));
  const small = actors.villagers.headOf(child.id).y;
  run(3, forced(child.id, { size: 1 }));
  assert.ok(small < actors.villagers.headOf(child.id).y * 0.7);
});

test("illness shows on the skin and in the mood, and unknown poses are tolerated", () => {
  const { scene, actors, snapshot, run, send } = village();
  const patient = snapshot.citizens[2];
  assert.notEqual(describeVillager({ ...patient, illness: { severity: 0.5 } }).skin, describeVillager(patient).skin);
  assert.equal(emotionOf({ ill: true, needs: { food: 0.9 } }), "ill");
  assert.equal(chooseClip({ pose: "throw", action: "help_build", step: "work" }), "toss");
  assert.equal(chooseClip({ pose: "throw", action: "gather", step: "work" }), "hurl");
  run(1, forced(patient.id, { ill: true, pose: "levitate", action: "exorcise", step: "work" }));
  for (const type of ["tale", "birth", "fire", "funeral", "never-heard-of"]) send({ type, kind: type, from: patient.id, building: "b1", text: "x" });
  run(1);
  finite(scene);
});

test("a ray through a villager picks exactly that villager", () => {
  const { actors, run } = village();
  run(1);
  for (const id of actors.villagers.ids()) {
    const target = actors.villagers.positionOf(id);
    const lonely = actors.villagers.ids().every((other) => other === id || actors.villagers.positionOf(other).distanceTo(target) > 1.2);
    if (!lonely) continue;
    const hit = actors.villagers.pick(rayTo(target));
    assert.equal(hit?.citizen, id);
  }
  assert.equal(actors.villagers.pick(new THREE.Raycaster(new THREE.Vector3(2, 6, 2), new THREE.Vector3(0, -1, 0))), null);
});

test("each divine power and event is survivable, from either god", () => {
  const { scene, actors, snapshot, run, send } = village();
  run(0.5);
  const params = { x: 36.5, y: 40.5, radius: 2, amount: 1, citizen: "v1", a: "v1", b: "v2", building: "b8", target: "b8", mode: "raise", need: "food", weather: "storm", season: "winter", hour: 22, item: "wood", text: "hola" };
  for (const by of ["player", "rival"]) for (const power of POWER_IDS) {
    const spent = actors.effects.counts;
    send({ type: "power", by, power, params, ok: true, affected: ["v1", "sheep1", "b8", "n1", "ghost"] });
    actors.effects.update(0.05, {});
    const now = actors.effects.counts;
    if (!["lightning", "meteor"].includes(power)) assert.ok(now.solid + now.shine > 0 || spent.solid + spent.shine > 0, power);
    run(1);
  }
  for (const power of POWER_IDS) send({ type: "power", by: "player", power, ok: true });
  send({ type: "power", by: "player", power: "meteor", params: {}, ok: false });
  const base = { from: "v1", to: "v2", a: "v1", b: "v2", building: "b1", by: "v1", target: "v1", animal: "wolf1", text: "hola", kind: "love" };
  for (const type of ["say", "thought", "goal", "task", "ate", "gathered", "site", "built", "destroyed", "trade", "proposal", "vote", "law", "rejected", "repealed", "prayer", "rival", "attack", "killed", "revived", "arrived", "bond", "weather", "season", "day", "gift", "mind", "avatar", "sighting", "react", "playerSay", "avatarAct", "died", "future_event"]) {
    send({ type, ...base });
    send({ type, from: "nobody", to: null });
  }
  for (const season of SEASONS) run(0.5, () => {}, { season, light: season === "summer" ? 0 : 1 });
  for (const actor of Object.values(actors)) actor.patch({ removedCitizens: ["v5"], removedBuildings: ["b8"], removedNodes: snapshot.world.nodes.slice(0, 9).map((n) => n.id), citizens: [{ ...snapshot.citizens[0], id: "v99", name: "Nueva" }] });
  run(12);
  assert.equal(actors.villagers.has("v5"), false);
  assert.equal(actors.villagers.has("v99"), true);
  finite(scene);
  const { solid, shine } = actors.effects.counts;
  assert.ok(solid < 400 && shine < 400, `particles leak ${solid} ${shine}`);
});

test("the avatar appears in every form, performs every act and vanishes", () => {
  const { scene, actors, run, send } = village();
  for (const form of ["human", "giant", "light"]) {
    const avatar = { active: true, form, x: 36, y: 40, facing: 1, moving: false, act: null, carry: null };
    run(0.8, (tick) => (tick.avatar = avatar));
    assert.equal(actors.avatar.form, form);
    for (const kind of AVATAR_ACTS) {
      send({ type: "avatarAct", kind, ok: true, target: "v1", text: "oid" });
      run(0.3, (tick) => (tick.avatar = avatar));
    }
    actors.avatar.setHidden(true);
    run(0.2, (tick) => (tick.avatar = avatar));
    let shown = 0;
    scene.getObjectByName("avatar").traverse((node) => {
      if (node.isMesh && node.visible && node.parent.visible) shown++;
    });
    assert.equal(shown, 0, `${form} blocks the first person view`);
    actors.avatar.setHidden(false);
  }
  finite(scene);
  run(2, (tick) => (tick.avatar = { active: false, form: "light" }));
  assert.equal(scene.getObjectByName("avatar").visible, false);
});

test("the avatar body stays glued to the point the camera follows", () => {
  const { actors, run } = village();
  const focus = new THREE.Vector3(36, 0, 40);
  const avatar = { active: true, form: "human", x: 36, y: 40, facing: 0, moving: true };
  run(0.5, (tick) => (tick.avatar = avatar));
  for (let i = 0; i < 30; i++) {
    focus.x += 0.07;
    actors.avatar.update(0.05, { mode: "avatar", focus, avatar, light: 1 });
    assert.ok(actors.avatar.positionOf().setY(0).distanceTo(focus) < 1e-6);
  }
  assert.ok(actors.avatar.speedOf() > 1);
});

test("speech reaches the page as text, never as markup", () => {
  const { actors, run, send, container } = village();
  run(0.3);
  const attack = `<img src=x onerror="alert(1)"> hola`;
  send({ type: "say", from: "v1", to: "player", text: attack, tone: `warm" onload="x` });
  actors.bubbles.patch({ citizens: [{ id: "v1", name: "<script>x</script>", color: "red;background:url(x)" }] });
  run(0.2);
  assert.equal(actors.bubbles.voice("v1").words.textContent, attack);
  assert.equal(actors.bubbles.voice("v1").root.dataset.tone, "neutral");
  let markup = "";
  container.walk((node) => (markup += node.markup));
  assert.ok(!markup.includes("onerror") && !markup.includes("<script"));
});

test("the crowd never fills the sky with bubbles", () => {
  const { actors, snapshot, run, send } = village(30);
  run(0.3);
  for (const c of snapshot.citizens) send({ type: "say", from: c.id, text: "Una frase para todos los que pasan por la plaza." });
  run(0.5);
  const lines = snapshot.citizens.filter((c) => actors.bubbles.voice(c.id).shown.line && actors.bubbles.voice(c.id).goal > 0);
  assert.ok(lines.length >= 1 && lines.length <= 6, `${lines.length} bubbles`);
  run(12);
  assert.ok(snapshot.citizens.every((c) => !actors.bubbles.voice(c.id).current));
});

test("long speeches break at sentences without losing a word", () => {
  const text = "Ayer junté diez troncos en el bosque. Después, con Bruno, levantamos la pared del norte; quedó torcida pero aguanta. ¿Mañana seguimos? Creo que sí, si no llueve otra vez como el martes pasado, que nos arruinó todo.";
  const parts = splitSpeech(text, 90);
  assert.ok(parts.length > 2 && parts.every((p) => p.length <= 91));
  assert.equal(parts.join(" "), text);
  assert.deepEqual(splitSpeech("   "), []);
  assert.deepEqual(splitSpeech(null), []);
  assert.equal(splitSpeech("a".repeat(250), 100).join(""), "a".repeat(250));
});

test("bubbles on the same spot move apart", () => {
  const boxes = Array.from({ length: 5 }, (_, i) => ({ x: 400 + i * 4, y: 400, w: 160, h: 42 }));
  const laid = settle(boxes, { width: 1200 });
  const placed = boxes.map((b, i) => ({ ...b, x: b.x + laid[i].dx, y: b.y - laid[i].shift, fits: laid[i].fits })).filter((b) => b.fits);
  assert.ok(placed.length >= 4);
  for (const a of placed) for (const b of placed) if (a !== b) assert.ok(Math.abs(a.x - b.x) >= 160 || Math.abs(a.y - b.y) >= 42);
});

test("bubbles leave other people's faces in sight", () => {
  const faces = [{ owner: "b", x: 400, y: 330, r: 30 }];
  const [other] = settle([{ x: 400, y: 380, w: 160, h: 60, owner: "a" }], { width: 1200, faces });
  const box = { left: 400 + other.dx - 80, right: 400 + other.dx + 80, top: 380 - other.shift - 60, bottom: 380 - other.shift };
  assert.ok(other.fits && (box.right <= 370 || box.left >= 430 || box.bottom <= 300 || box.top >= 360));
  const [own] = settle([{ x: 400, y: 380, w: 160, h: 60, owner: "b" }], { width: 1200, faces });
  assert.deepEqual([own.dx, own.shift], [0, 0]);
});

test("walls between the eye and a head are noticed", () => {
  const wall = [{ x: 4, y: -2, w: 2, h: 4, floor: 0, rise: 2 }];
  assert.equal(blocked({ x: 0, y: 1, z: 0 }, { x: 10, y: 1, z: 0 }, wall), true);
  assert.equal(blocked({ x: 0, y: 6, z: 0 }, { x: 10, y: 5, z: 0 }, wall), false);
  assert.equal(blocked({ x: 0, y: 1, z: 0 }, { x: 3, y: 1, z: 0 }, wall), false);
});

test("bubbles keep clear of the panels and bars laid over the village", () => {
  const bar = { left: 0, right: 1200, top: 0, bottom: 73 };
  const [under] = settle([{ x: 400, y: 90, w: 160, h: 60 }], { width: 1200, walls: [bar] });
  assert.ok(under.fits && 90 - under.shift - 60 >= bar.bottom);
  const panel = { left: 320, right: 480, top: 200, bottom: 280 };
  const [beside] = settle([{ x: 400, y: 290, w: 160, h: 60 }], { width: 1200, walls: [panel] });
  const box = { left: 400 + beside.dx - 80, right: 400 + beside.dx + 80, top: 290 - beside.shift - 60, bottom: 290 - beside.shift };
  assert.ok(beside.fits && (box.right <= panel.left || box.left >= panel.right || box.bottom <= panel.top || box.top >= panel.bottom));
});

test("nobody's bubble covers the face of whoever you are looking at", () => {
  const faces = [{ owner: "b", x: 400, y: 330, r: 400, firm: true }];
  assert.equal(settle([{ x: 400, y: 380, w: 160, h: 60, owner: "a" }], { width: 1200, faces })[0].fits, false);
  assert.equal(settle([{ x: 400, y: 380, w: 160, h: 60, owner: "a" }], { width: 1200, faces: [{ ...faces[0], firm: false }] })[0].fits, true);
});
