import test from "node:test";
import assert from "node:assert/strict";
import { AVATAR_FORMS, REACTIONS } from "../src/shared/content.js";
import { createSim } from "../src/sim/Sim.js";

const rosterOf = (n) => Array.from({ length: n }, (_, i) => ({ id: `v${i + 1}`, modelId: "mock:a", modelName: "Mock", color: "#c96" }));
const village = (seed, n = 10, extra = {}) => {
  const sim = createSim({ seed, roster: rosterOf(n), language: "es", ...extra });
  for (const animal of [...sim.wildlife.animals]) if (["wolf", "bear"].includes(animal.kind)) sim.wildlife.remove(animal.id);
  return sim;
};
const listen = (sim) => {
  const events = [];
  sim.on((event) => events.push(event));
  return events;
};
const run = (sim, seconds, each = null) => {
  for (let t = 0; t < seconds; t += 0.1) {
    sim.step(0.1);
    if (each?.()) return true;
  }
  return false;
};
const gapOf = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const enterBeside = (sim, c, form = "human", name) => {
  sim.avatar.enter({ x: c.x + 1, y: c.y, form, name });
  return sim.avatar;
};

test("the avatar walks, runs and is stopped by walls and water only as a human", () => {
  const sim = village(1);
  const { avatar } = sim;
  avatar.enter({ x: sim.world.center.x, y: sim.world.center.y + 2, form: "human", name: "Agus" });
  for (let turn = 0; turn < 60; turn++) {
    const angle = turn * 1.3;
    avatar.input({ dx: Math.cos(angle), dy: Math.sin(angle), run: true });
    run(sim, 3, () => {
      assert.ok(sim.world.isWalkable(Math.floor(avatar.x), Math.floor(avatar.y)));
    });
  }
  avatar.enter({ x: 30, y: 36, form: "light" });
  avatar.input({ dx: 5, dy: 0 });
  const { x } = avatar;
  run(sim, 1);
  assert.ok(Math.abs(avatar.x - x - AVATAR_FORMS.light.speed) < 0.7, "input is normalised");
  assert.ok(avatar.moving);
  avatar.input({ dx: 0, dy: 0 });
  run(sim, 0.2);
  assert.equal(avatar.moving, false);
  avatar.leave();
  assert.equal(sim.tickState().avatar.active, false);
});

test("a giant is noticed: sightings, reactions and awe or terror", () => {
  const sim = village(2, 14);
  const events = listen(sim);
  sim.avatar.enter({ x: sim.world.center.x, y: sim.world.center.y, form: "giant", name: "Titán" });
  run(sim, 25);
  const sightings = events.filter((e) => e.type === "sighting");
  const reactions = events.filter((e) => e.type === "react");
  assert.ok(sightings.length >= 5 && sightings.every((e) => e.first), `${sightings.length} sightings`);
  assert.ok(reactions.length >= 5);
  assert.ok(reactions.every((e) => REACTIONS.includes(e.react)));
  assert.ok(new Set(reactions.map((e) => e.react)).size > 1, "people react differently");
  const witnesses = sim.citizens.filter((c) => c.belief.seen > 0);
  assert.ok(witnesses.every((c) => c.belief.divine && c.belief.faith + c.belief.fear > 0.15));
  assert.ok(witnesses.some((c) => c.memories.some((m) => m.text.includes("gigante"))));
});

test("people keep living around a stranger instead of staring forever", () => {
  const sim = village(3, 10);
  sim.avatar.enter({ x: sim.world.center.x, y: sim.world.center.y + 1, form: "human" });
  let blocked = 0;
  let samples = 0;
  run(sim, 240, () => {
    for (const c of sim.living()) {
      samples++;
      if (c.reaction && !c.reaction.passive) blocked++;
    }
  });
  assert.ok(blocked / samples < 0.2, `${blocked}/${samples}`);
  assert.ok(sim.citizens.filter((c) => c.belief.seen).every((c) => !c.belief.divine), "a quiet stranger is no god");
});

test("playerSay is always answered without a model, awake, asleep or from the sky", () => {
  const sim = village(4, 10);
  const events = listen(sim);
  const lines = ["Hola", "¿Cómo estás?", "¿Quién eres?", "¿Qué haces?", "Eres un inútil", "¿Soy un dios?", "Gracias", "¿Tienes hambre?", "asdf qwer", "Te voy a matar", "Hello there!", "¿Cuál es el sentido de la vida?"];
  lines.forEach((line, n) => {
    const c = sim.citizens[n % sim.citizens.length];
    if (n % 3 === 0) enterBeside(sim, c, ["human", "giant", "light"][(n / 3) % 3]);
    if (n % 3 === 1) sim.avatar.leave();
    const from = events.length;
    assert.ok(sim.playerSay(c.id, line).ok);
    assert.equal(c.conversation.with, "player");
    assert.ok(run(sim, 6, () => events.slice(from).some((e) => e.type === "say" && e.from === c.id && e.to === "player" && e.text.length > 3)), `answer to "${line}"`);
  });
  sim.avatar.leave();
  sim.climate.setHour(2);
  run(sim, 30);
  const sleeper = sim.citizens.find((c) => c.sleeping);
  assert.ok(sleeper, "someone sleeps at 2");
  const from = events.length;
  sim.playerSay(sleeper.id, "Despierta, tengo algo que decirte");
  assert.ok(run(sim, 6, () => events.slice(from).some((e) => e.type === "say" && e.from === sleeper.id && e.to === "player")));
  assert.ok(sleeper.memories.some((m) => m.text.includes("voz del cielo")));
  assert.equal(sim.playerSay("v999", "hola").ok, false);
});

test("the villager stops, faces the player and later returns to work", () => {
  const sim = village(5);
  const c = sim.citizens[0];
  run(sim, 5);
  sim.avatar.enter({ x: c.x + 1.5, y: c.y, form: "human", name: "Agus" });
  sim.playerSay(c.id, "Hola, ¿qué tal el día?");
  run(sim, 2.5);
  const facing = Math.atan2(sim.avatar.y - c.y, sim.avatar.x - c.x);
  assert.ok(Math.abs(Math.atan2(Math.sin(facing - c.facing), Math.cos(facing - c.facing))) < 0.35);
  assert.equal(sim.tickState().citizens.find((o) => o.id === c.id).talkingTo, "player");
  assert.ok(run(sim, 30, () => !c.conversation));
  assert.ok(run(sim, 10, () => c.task));
});

test("a believer obeys an order spoken in plain Spanish", () => {
  const sim = village(6);
  const c = sim.citizens[0];
  Object.assign(c.belief, { faith: 1, fear: 0.1, divine: true, seen: 5 });
  Object.assign(c.needs, { food: 0.9, energy: 0.9 });
  enterBeside(sim, c, "human", "Agus");
  sim.playerSay(c.id, "Ve a buscar madera por favor");
  assert.ok(run(sim, 20, () => c.task?.action === "gather" && c.task.params.item === "wood" && c.task.source === "mind"));
});

test("a mind may answer for the villager and a silent one is covered locally", () => {
  const sim = village(7, 6, { mind: {} });
  const events = listen(sim);
  const [a, b] = sim.citizens;
  enterBeside(sim, a, "human", "Agus");
  sim.playerSay(a.id, "¿Me ayudas?");
  a.busy = true;
  run(sim, 3);
  assert.equal(events.filter((e) => e.type === "say" && e.to === "player" && e.from === a.id && !e.greeting).length, 0);
  a.busy = false;
  sim.say(a, "player", "Depende de lo que me des a cambio.", "playful");
  assert.equal(events.at(-1).text, "Depende de lo que me des a cambio.");
  assert.ok(a.playerTalk.answered);
  sim.playerSay(b.id, "¿Y tú?");
  assert.ok(run(sim, 12, () => events.some((e) => e.type === "say" && e.from === b.id && e.to === "player" && !e.greeting)));
});

test("acts reach only what is near and change the world", () => {
  const sim = village(8);
  const events = listen(sim);
  const { avatar } = sim;
  const [a, b] = sim.citizens;
  assert.equal(avatar.act({ kind: "bless", target: a.id }).ok, false);
  sim.avatar.enter({ x: 4, y: 4, form: "light", name: "Agus" });
  assert.equal(avatar.act({ kind: "bless", target: a.id }).ok, false, "too far");
  enterBeside(sim, a, "human", "Agus");
  a.needs.food = 0.3;
  assert.ok(avatar.act({ kind: "give", target: a.id, item: "meal", amount: 1 }).ok);
  assert.ok(run(sim, 20, () => events.some((e) => e.type === "ate" && e.from === a.id)));
  const { faith } = a.belief;
  enterBeside(sim, a, "human", "Agus");
  assert.ok(avatar.act({ kind: "bless", target: a.id }).ok);
  assert.ok(a.belief.faith > faith && a.belief.divine);
  const { fear } = a.belief;
  assert.ok(avatar.act({ kind: "strike", target: a.id }).ok);
  assert.ok(a.belief.fear > fear && a.health < 1);
  assert.equal(a.reaction?.kind, "flee");
  const from = gapOf(a, avatar);
  run(sim, 3);
  assert.ok(gapOf(a, avatar) > from + 1, "runs away");
  assert.ok(events.filter((e) => e.type === "avatarAct").length >= 4);
  for (const kind of ["kneel", "dance"]) assert.ok(avatar.act({ kind }).ok);
  assert.ok(avatar.act({ kind: "shout", text: "¡Pueblo mío!" }).ok);
  assert.equal(avatar.act({ kind: "fly" }).ok, false);
  assert.ok(b);
});

test("a led villager follows until released", () => {
  const sim = village(9);
  const c = sim.citizens[0];
  Object.assign(c.needs, { food: 1, energy: 1 });
  const { avatar } = sim;
  enterBeside(sim, c, "human", "Agus");
  assert.ok(avatar.act({ kind: "lead", target: c.id }).ok);
  const goal = sim.world.landmarks.find((mark) => mark.id === "forest");
  let path = sim.world.findPath(avatar, goal);
  run(sim, 40, () => {
    while (path.length && gapOf(avatar, path[0]) < 0.4) path.shift();
    if (!path.length) return avatar.input({ dx: 0, dy: 0 });
    avatar.input({ dx: path[0].x - avatar.x, dy: path[0].y - avatar.y });
    return false;
  });
  assert.ok(gapOf(c, avatar) < 7, `gap ${gapOf(c, avatar)}`);
  assert.ok(avatar.act({ kind: "release", target: c.id }).ok || gapOf(c, avatar) > 3);
  avatar.leave();
  assert.equal(c.followingPlayer, false);
  run(sim, 5);
  assert.notEqual(c.task?.params.place, "player");
});

test("the avatar gathers wood and helps raise a building", () => {
  const sim = village(10);
  const { avatar } = sim;
  const tree = sim.world.nearestNode("tree", sim.world.center.x, sim.world.center.y);
  avatar.enter({ x: tree.x + 0.5, y: tree.y + 1.5, form: "human" });
  const before = tree.amount;
  assert.ok(avatar.act({ kind: "gather", target: tree.id }).ok);
  assert.equal(tree.amount, before - 1);
  assert.equal(avatar.carry, "wood");
  const c = sim.citizens[0];
  sim.startTask(c, { action: "build", kind: "garden" }, "god");
  assert.ok(run(sim, 120, () => [...sim.world.buildings.values()].some((b) => b.kind === "garden")));
  const site = [...sim.world.buildings.values()].find((b) => b.kind === "garden");
  avatar.inventory = { wood: 5, stone: 3 };
  avatar.enter({ x: site.x + 1, y: site.y - 0.5, form: "giant" });
  for (let n = 0; n < 3 && site.status === "site"; n++) assert.ok(avatar.act({ kind: "help", target: site.id }).ok);
  assert.equal(site.status, "done");
});

test("miracles move faith and fear among those who see them", () => {
  const sim = village(11);
  const c = sim.citizens[0];
  const { faith, fear } = { ...c.belief };
  sim.witness(c.x, c.y, { kind: "help", strength: 1, by: "player" });
  assert.ok(c.belief.faith > faith && c.belief.divine);
  sim.witness(c.x, c.y, { kind: "harm", strength: 1, by: "player" });
  assert.ok(c.belief.fear > fear);
  assert.ok(c.belief.opinion.length > 5);
});

test("a follower waits for an avatar that stands where nobody can reach", () => {
  const sim = village(12);
  const c = sim.citizens[0];
  enterBeside(sim, c, "light", "Agus");
  assert.ok(sim.avatar.act({ kind: "lead", target: c.id }).ok);
  const lake = sim.world.landmarks.find((mark) => mark.id === "lake");
  sim.avatar.enter({ x: lake.x, y: lake.y, form: "light" });
  run(sim, 60);
  for (const [x, y] of [[0.5, 0.5], [sim.world.size - 0.5, sim.world.size - 0.5]]) {
    sim.avatar.enter({ x, y, form: "light" });
    run(sim, 20);
  }
  assert.ok(c.alive);
});

test("a shouted call brings willing villagers over, for a while", () => {
  const sim = village(5, 14);
  const { avatar } = sim;
  sim.avatar.enter({ x: sim.world.center.x + 1, y: sim.world.center.y + 2, form: "light" });
  for (const c of sim.citizens) {
    Object.assign(c.needs, { food: 1, energy: 1 });
    Object.assign(c.belief, { faith: 0.8, fear: 0, divine: true, seen: 3 });
  }
  const { heard } = avatar.act({ kind: "shout", text: "¡Vengan todos conmigo!" });
  assert.ok(heard.length > 3);
  const coming = () => sim.living().filter((c) => c.followingPlayer).length;
  run(sim, 6);
  assert.ok(coming() >= Math.floor(heard.length / 2), `${coming()} of ${heard.length} came`);
  run(sim, 60);
  assert.ok(coming() < heard.length / 3, "nobody stays glued to the god forever");
});

test("looks agree with names", () => {
  const sim = village(3, 30);
  for (const { name, look } of sim.citizens) {
    if (look.gender === "f") assert.equal(look.beard, "none", name);
    else assert.notEqual(look.outfit, "dress", name);
  }
  assert.equal(new Set(sim.citizens.map((c) => c.look.gender)).size, 2);
});

test("whoever is being read to stays put while the conversation is open", () => {
  const sim = village(34, 8);
  const c = sim.living().find((o) => !o.inside && !o.sleeping && !o.cradle);
  enterBeside(sim, c);
  assert.ok(sim.attend(c.id).ok);
  const from = { x: c.x, y: c.y };
  for (let i = 0; i < 12; i++) {
    run(sim, 4);
    assert.ok(sim.attend(c.id, { keep: true }).ok, `gone after ${(i + 1) * 4} s`);
  }
  assert.ok(gapOf(c, from) < 2, `drifted ${gapOf(c, from)}`);
  assert.ok(run(sim, 15, () => !c.conversation));
  assert.equal(sim.attend(c.id, { keep: true }).ok, false);
  assert.equal(c.conversation?.with === "player", false);
});

test("a stranger is greeted as a stranger until a miracle gives the god away", () => {
  const greetings = (miracle) => {
    const sim = village(12, 8);
    const events = listen(sim);
    for (const c of sim.living()) Object.assign(c.belief, { divine: true, faith: 0.5, fear: 0, seen: 3 });
    const c = sim.living().find((o) => !o.inside && !o.sleeping && !o.cradle);
    enterBeside(sim, c);
    if (miracle) sim.avatar.act({ kind: "bless", target: c.id });
    run(sim, 150);
    return { sim, kneels: events.filter((e) => e.type === "react" && e.react === "kneel").length, said: events.filter((e) => e.greeting).map((e) => e.text) };
  };
  const quiet = greetings(false);
  const known = greetings(true);
  const divine = /bendito|cuidarnos|mi dios/i;
  assert.ok(quiet.said.length && quiet.said.every((text) => !divine.test(text)), quiet.said.join(" | "));
  assert.equal(quiet.kneels, 0);
  assert.ok(known.said.some((text) => divine.test(text)) || known.kneels > 0);
  assert.equal(quiet.sim.avatar.nameFor(quiet.sim.living()[0]) === known.sim.avatar.nameFor(known.sim.living()[0]), false);
});
