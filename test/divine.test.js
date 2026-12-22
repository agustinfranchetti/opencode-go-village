import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { DAY_SECONDS, POWER_IDS } from "../src/shared/content.js";
import { createRng } from "../src/shared/rng.js";
import { createSim } from "../src/sim/Sim.js";
import { interpretLocally, interpretWill } from "../src/divine/interpret.js";
import { applyPower } from "../src/divine/powers.js";
import { createRivalGod } from "../src/divine/RivalGod.js";
import { honestSpeech } from "../src/divine/parley.js";

const CAST = ["Ana Castellano", "Bruno Rivas", "Sebastián Luna", "José Cordero", "Rosa Montes", "Alba Robles", "Tomás Fuentes", "Lucía Rey"];

function village({ seed = 5, language = "es" } = {}) {
  const sim = createSim({ seed, language });
  sim.citizens.forEach((c, n) => (c.name = CAST[n]));
  sim.step(2);
  return sim;
}

const cast = (sim, power, params = {}, by = "player") => applyPower(sim, { power, ...params }, { by });
const run = (sim, seconds, rival) => {
  for (let n = 0; n < seconds; n++) {
    sim.step(1);
    rival?.update(1);
  }
};
const onLand = (sim, c) => sim.world.isWalkable(Math.floor(c.x), Math.floor(c.y));
const answers = (reply) => ({ calls: [], async chat(request) { this.calls.push(request); return { text: typeof reply === "function" ? await reply(request) : reply }; } });
const settle = () => new Promise((resolve) => setImmediate(resolve));

test("every power does something real and says so", () => {
  const recipes = {
    spawn_animal: { species: "sheep", count: 3 }, spawn_villager: { name: "Pedro" }, plant: { node: "tree", radius: 3 }, terraform: { mode: "fertile", radius: 3 }, build: { kind: "house" },
    finish_building: {}, destroy: { target: "storehouse" }, lightning: { citizen: "v1" }, meteor: {}, weather: { weather: "rain" }, time: { hour: 22 }, season: { season: "winter" },
    stock: { item: "wood", amount: 20 }, give: { citizen: "v2", item: "meal", amount: 2 }, need: { citizen: "v2", need: "mood", amount: -0.4 }, heal: { citizen: "v2" }, kill: { citizen: "v2" },
    revive: { citizen: "v2" }, move: { citizen: "v3", x: 30, y: 30 }, whisper: { citizen: "v3", text: "hola" }, command: { citizen: "v3", action: "sleep" }, bond: { a: "v3", b: "v4", amount: 0.8 },
    persona: { citizen: "v3", trait: "valiente" }, law: { text: "Prohibido cazar" }, repeal: {}, omen: { text: "Miren arriba" },
  };
  assert.deepEqual(Object.keys(recipes).sort(), [...POWER_IDS].sort());
  for (const [power, params] of Object.entries(recipes)) {
    const sim = village();
    const events = [];
    if (power === "heal") sim.citizen("v2").health = 0.4;
    if (power === "revive") cast(sim, "kill", { citizen: "v2" });
    if (power === "repeal") cast(sim, "law", { text: "Prohibido cazar" });
    if (power === "finish_building") cast(sim, "lightning", { ...[...sim.world.buildings.values()].find((b) => b.kind === "house"), citizen: undefined });
    sim.on((event) => events.push(event));
    const result = cast(sim, power, params);
    assert.equal(result.ok, true, `${power}: ${result.error} ${result.reason ?? ""}`);
    assert.ok(events.some((e) => e.type === "power" && e.power === power && e.by === "player"), power);
    run(sim, 20);
    for (const c of sim.living()) assert.ok(c.inside || onLand(sim, c), `${c.name} is in the water after ${power}`);
  }
});

test("nonsense never crashes and never claims success", () => {
  const sim = village();
  const junk = [undefined, null, {}, [], "x", -1, NaN, Infinity, { a: 1 }, "__proto__"];
  for (const power of [...POWER_IDS, "shell", "__proto__", "constructor", undefined]) {
    for (const value of junk) {
      const result = applyPower(sim, { power, citizen: value, species: value, kind: value, x: value, y: value, target: value, amount: value, item: value, text: value, a: value, b: value, action: value, weather: value, hour: value, season: value, mode: value, node: value, need: value, building: value, law: value, effect: value, radius: value }, { by: "player" });
      assert.equal(typeof result.ok, "boolean");
      assert.notEqual(result.error, "internal", `${power} ${String(JSON.stringify(value))}: ${result.reason}`);
      assert.ok(Array.isArray(result.affected));
    }
  }
  assert.equal(applyPower(sim, null).ok, false);
  assert.equal(cast(sim, "spawn_animal", { species: "dragon" }).error, "unknown_species");
  assert.equal(cast(sim, "kill", { citizen: "Nadie" }).error, "unknown_citizen");
});

test("water under people carries them to the shore and drowns buildings", () => {
  const sim = village();
  const { center } = sim.world;
  const before = sim.world.buildings.size;
  const result = cast(sim, "terraform", { mode: "water", ...center, radius: 9 });
  assert.equal(result.ok, true);
  assert.ok(result.lostBuildings.length > 0);
  assert.equal(sim.world.buildings.size, before - result.lostBuildings.length);
  for (const c of sim.living()) assert.ok(c.inside || onLand(sim, c));
  for (const c of sim.living()) assert.ok(!c.homeId || sim.world.buildings.has(c.homeId));
  run(sim, 60);
});

test("raising the land lifts a building once, not once per tile", () => {
  const sim = village();
  const house = [...sim.world.buildings.values()].find((b) => b.kind === "house");
  const height = () => sim.world.heightAt(house.x + 0.5, house.y + 0.5);
  const before = height();
  assert.equal(cast(sim, "terraform", { mode: "raise", x: house.x + 1, y: house.y + 1, radius: 3 }).ok, true);
  assert.ok(height() - before < 1.6, `rose ${height() - before}`);
  assert.ok(sim.world.buildings.has(house.id));
});

test("a building on an occupied spot goes to the nearest free one, reachable and usable", () => {
  const sim = village();
  const house = [...sim.world.buildings.values()].find((b) => b.kind === "house");
  const result = cast(sim, "build", { kind: "iglesia", name: "Santa Ana", x: house.x, y: house.y });
  assert.equal(result.ok, true);
  assert.equal(result.relocated, true);
  const church = sim.world.buildings.get(result.building);
  assert.equal(church.kind, "church");
  assert.equal(church.name, "Santa Ana");
  assert.equal(church.status, "done");
  assert.ok(Math.hypot(church.x - house.x, church.y - house.y) < 14);
  assert.ok(sim.world.findPath(sim.living()[0], church.door));
});

test("death and return are whole", () => {
  const sim = village();
  assert.equal(cast(sim, "kill", { citizen: "bruno" }).ok, true);
  const bruno = sim.citizen("v2");
  assert.equal(bruno.alive, false);
  assert.equal(sim.graves.length, 1);
  assert.equal(cast(sim, "kill", { citizen: "bruno" }).error, "dead");
  assert.equal(cast(sim, "revive", { citizen: "Bruno Rivas" }).ok, true);
  assert.equal(bruno.alive, true);
  assert.equal(sim.graves.length, 0);
  assert.ok(bruno.health > 0.9);
  run(sim, 30);
  assert.equal(bruno.alive, true);
  assert.equal(cast(sim, "revive", { citizen: "v2" }).ok, false);
});

test("orders from the god start a real task or say why not", () => {
  const sim = village();
  const c = sim.citizen("v1");
  assert.equal(cast(sim, "command", { citizen: "v1", action: { action: "go", place: "lake" } }).ok, true);
  assert.equal(c.task.source, "god");
  assert.equal(c.conversation, null);
  const [x, y] = [c.x, c.y];
  run(sim, 10);
  assert.ok(Math.hypot(c.x - x, c.y - y) > 1);
  assert.equal(cast(sim, "command", { citizen: "v1", action: "volar" }).ok, false);
  const spoke = cast(sim, "command", { citizen: "all", action: { action: "sleep" } });
  assert.equal(spoke.affected.length, 8);
  assert.equal(cast(sim, "command", { citizen: "v1", action: { action: "talk", to: "v2" } }).ok, true);
});

test("bonds change hearts on both sides", () => {
  const sim = village();
  cast(sim, "bond", { a: "v1", b: "v2", amount: 1.4, love: true });
  assert.equal(sim.citizen("v1").partnerId, "v2");
  assert.equal(sim.citizen("v2").partnerId, "v1");
  cast(sim, "bond", { a: "v1", b: "v2", amount: -2 });
  assert.equal(sim.citizen("v1").partnerId, null);
  assert.equal(sim.citizen("v1").relations.v2.bond, "rival");
});

test("those who see a miracle believe differently", () => {
  const sim = village();
  const c = sim.citizen("v1");
  if (c.inside) sim.rouse(c);
  const { fear } = c.belief;
  cast(sim, "lightning", { x: c.x + 3, y: c.y });
  assert.ok(c.belief.fear > fear);
});

test("the village survives a day of divine abuse", () => {
  const sim = village({ seed: 11 });
  const rng = createRng(4);
  const kinds = [["terraform", () => ({ mode: rng.pick(["water", "raise", "lower", "land", "sand"]), radius: 4 })], ["build", () => ({ kind: rng.pick(["house", "well", "farm", "tavern"]) })], ["meteor", () => ({})], ["lightning", () => ({})], ["destroy", () => ({ target: rng.pick(["house", "tree", "wolf"]) })], ["spawn_animal", () => ({ species: rng.pick(["wolf", "sheep", "bear"]), count: 3 })], ["move", () => ({ citizen: "all" })], ["revive", () => ({ citizen: "all" })], ["command", () => ({ citizen: "all", action: "celebrate" })]];
  for (let n = 0; n < 60; n++) {
    const [power, params] = rng.pick(kinds);
    const result = cast(sim, power, { x: rng.range(4, 68), y: rng.range(4, 68), ...params() });
    assert.notEqual(result.error, "internal", `${power}: ${result.reason}`);
    run(sim, 10);
    for (const c of sim.living()) {
      assert.ok(Number.isFinite(c.x) && Number.isFinite(c.y));
      assert.ok(!c.inside || sim.world.buildings.has(c.inside));
      assert.ok(!c.homeId || sim.world.buildings.has(c.homeId));
    }
  }
  assert.equal(createSim({ saved: sim.serialize() }).citizens.length, sim.citizens.length);
});

const PHRASES = [
  ["que llueva", "weather", { weather: "rain" }], ["que pare de llover", "weather", { weather: "clear" }], ["que nieve", "weather", { weather: "snow" }], ["que haga sol", "weather", { weather: "clear" }], ["make it rain", "weather", { weather: "rain" }],
  ["que sea invierno", "season", { season: "winter" }], ["trae la primavera", "season", { season: "spring" }], ["hacé que amanezca", "time"], ["poné las 8 de la noche", "time", { hour: 20 }], ["set the time to 9 pm", "time", { hour: 21 }], ["hágase la luz", "time", { hour: 12 }],
  ["haceme una iglesia al lado del lago", "build", { kind: "church" }], ["construí tres casas y un pozo", "build,build,build,build", { kind: "house" }], ["una torre al sur", "build", { kind: "watchtower" }], ["una casa al norte y otra al sur", "build,build", { kind: "house" }], ["build a church near the lake called \"Saint Ana\"", "build", { kind: "church", name: "Saint Ana" }], ["terminá la obra", "finish_building"],
  ["llená el bosque de lobos", "spawn_animal", { species: "wolf" }], ["traé veinte ovejas y tres ciervos", "spawn_animal,spawn_animal", { species: "sheep", count: 20 }], ["media docena de gallinas", "spawn_animal", { species: "chicken", count: 6 }], ["send 5 wolves to the forest", "spawn_animal", { species: "wolf", count: 5 }], ["add 20 fish to the lake", "spawn_animal", { species: "fish", count: 20 }], ["mandale 3 lobos a Bruno", "spawn_animal", { species: "wolf", count: 3 }],
  ["matá a Seba", "kill", { citizen: "v3" }], ["kill Bruno", "kill", { citizen: "v2" }], ["que Bruno lo mate a José", "kill", { citizen: "v4" }], ["que se mueran todos", "kill", { citizen: "all" }], ["matá a todos los lobos", "destroy", { target: "wolf" }], ["que no haya más osos", "destroy", { target: "bear" }], ["revivi a ana", "revive", { citizen: "v1" }], ["bring back Ana", "revive", { citizen: "v1" }],
  ["matá a ana y dale 5 de madera a bruno", "kill,give", { citizen: "v1" }], ["give everyone bread", "give", { citizen: "all", item: "meal" }], ["Give Ana 5 wood", "give", { citizen: "v1", item: "wood", amount: 5 }], ["dame 50 de madera", "stock", { item: "wood", amount: 50 }], ["robale 10 de madera al pueblo", "stock", { item: "wood", amount: -10 }],
  ["curá a todos", "heal", { citizen: "all" }], ["cura a alba", "heal", { citizen: "v6" }], ["podés curar a José?", "heal", { citizen: "v4" }], ["que nadie tenga hambre", "need", { citizen: "all", need: "food", amount: 1 }], ["que José tenga hambre", "need", { citizen: "v4", need: "food" }], ["make everyone happy", "need", { citizen: "all", need: "mood" }], ["que Rosa esté triste", "need", { citizen: "v5", need: "mood" }],
  ["que Ana y Bruno se enamoren", "bond", { a: "v1", b: "v2" }], ["que ana odie a bruno", "bond", { a: "v1", b: "v2" }], ["make Bruno hate Ana", "bond", { a: "v2", b: "v1" }],
  ["tirale un rayo a Bruno", "lightning", { citizen: "v2" }], ["que caiga un meteorito en el pueblo", "meteor"], ["lightning on the church", "lightning"], ["quemá las casas", "destroy"],
  ["susurrale a José que el lago esconde un tesoro", "whisper", { citizen: "v4", text: "el lago esconde un tesoro" }], ["anunciá que se acerca el fin de los tiempos", "omen"], ["decile a todos que los amo", "omen"],
  ["decile a Rosa que corte leña", "command", { citizen: "v5" }], ["que todos recen", "command", { citizen: "all" }], ["mandá a Tomás a dormir", "command", { citizen: "v7" }], ["José andá a pescar", "command", { citizen: "v4" }], ["tell Rosa to chop wood", "command", { citizen: "v5" }], ["que Alba cocine", "command", { citizen: "v6" }],
  ["teletransportá a Lucía al bosque", "move", { citizen: "v8" }], ["llevá a todos a la playa", "move", { citizen: "all" }],
  ["prohibí cazar", "law", { effect: "ban_hunting" }], ["que nadie salga de noche", "law", { effect: "curfew" }], ["decree that nobody may hunt", "law", { effect: "ban_hunting" }],
  ["renombrá a Ana como Reina Ana", "persona", { citizen: "v1", name: "Reina Ana" }], ["que Bruno sea cruel y desconfiado", "persona", { citizen: "v2" }], ["turn Ana into a brave warrior", "persona", { citizen: "v1" }],
  ["creá tres aldeanos llamados Juan, Pedro y Marta", "spawn_villager,spawn_villager,spawn_villager", { name: "Juan" }], ["inundá el pueblo", "terraform", { mode: "water" }], ["haceme una montaña enorme al este", "terraform", { mode: "raise" }], ["secá el lago", "terraform", { mode: "land" }], ["plantá 10 árboles en la playa", "plant", { node: "tree", count: 10 }],
];

test(`${PHRASES.length} everyday phrases mean what they say`, () => {
  assert.ok(PHRASES.length >= 60);
  const sim = village();
  for (const [text, powers, params = {}] of PHRASES) {
    const { actions, note } = interpretLocally(text, { sim });
    assert.equal(actions.map((a) => a.power).join(","), powers, `${text} -> ${JSON.stringify(actions)} ${note}`);
    for (const [key, value] of Object.entries(params)) assert.deepEqual(actions[0][key], value, `${text}: ${key} in ${JSON.stringify(actions[0])}`);
  }
});

test("refusals, questions and the impossible get words, not deeds", () => {
  const sim = village();
  for (const text of ["no mates a Ana", "hola", "¿cómo está Ana?", "quiero un dragón", "", "asdf qwer", "si Ana tiene hambre dale pan"]) {
    const { actions, note } = interpretLocally(text, { sim });
    assert.deepEqual(actions, [], text);
    assert.ok(note, text);
  }
  assert.equal(interpretLocally("matalo", { sim, selection: { citizen: "v5" } }).actions[0].citizen, "v5");
});

test("the model is asked only when needed and its answer obeys the same rules", async () => {
  const sim = village();
  const wish = "que la noche huela a canela y los chicos sueñen con ballenas";
  const good = answers("```json\n{\"actions\":[{\"power\":\"time\",\"hour\":22},{\"power\":\"shell\",\"command\":\"rm -rf /\"},{\"power\":\"kill\",\"citizen\":\"v99\"}],\"note\":\"Huele a canela\"}\n```");
  const simple = await interpretWill("que llueva", { sim, gateway: good, godModel: "m" });
  assert.equal(simple.source, "local");
  assert.equal(good.calls.length, 0);
  const rich = await interpretWill(wish, { sim, gateway: good, godModel: "m" });
  assert.equal(rich.source, "model");
  assert.deepEqual(rich.actions.map((a) => a.power), ["time"]);
  assert.equal(good.calls[0].purpose, "will");
  for (const reply of ["no puedo ayudar con eso", "{\"actions\":[{\"power\":\"shell\"}]}", "", () => { throw new Error("down"); }]) {
    const answer = await interpretWill(wish, { sim, gateway: answers(reply), godModel: "m" });
    assert.equal(answer.source, "local");
    assert.ok(answer.note);
  }
  const started = Date.now();
  const slow = await interpretWill(wish, { sim, gateway: answers(() => new Promise(() => {})), godModel: "m", timeoutMs: 40 });
  assert.equal(slow.source, "local");
  assert.ok(Date.now() - started < 2000);
});

const TEMPERS = ["kind", "trickster", "cruel"];

test("the rival acts with reasons, pays for it, and its words match its deeds", () => {
  const styles = new Set();
  for (const temper of TEMPERS) {
    const sim = village();
    const rival = createRivalGod({ sim, temper });
    const deeds = [];
    const words = [];
    sim.on((event) => {
      if (event.type === "power" && event.by === "rival") deeds.push(event.power);
      if (event.type === "rival") words.push(event.text);
    });
    let lowest = 100;
    for (let n = 0; n < DAY_SECONDS * 2; n++) {
      run(sim, 1, rival);
      lowest = Math.min(lowest, rival.mana);
      assert.ok(rival.mana >= 0 && rival.mana <= 100);
    }
    assert.ok(deeds.length >= 4 && deeds.length <= 40, `${temper}: ${deeds.length}`);
    assert.ok(new Set(words).size >= words.length * 0.6, "it repeats itself");
    assert.ok(rival.log.every((entry) => entry.reason && entry.actions.length));
    assert.ok(rival.agenda.es && lowest < 95);
    assert.ok(sim.living().length >= 5, `${temper} left ${sim.living().length}`);
    styles.add([...new Set(deeds)].sort().join());
    rival.dispose();
  }
  assert.equal(styles.size, 3);
});

test("silence is instant and temper changes at once", async () => {
  const sim = village();
  let release;
  const rival = createRivalGod({ sim, temper: "cruel", modelId: "m", gateway: answers(() => new Promise((resolve) => (release = resolve))) });
  const deeds = [];
  sim.on((event) => event.type === "power" && event.by === "rival" && deeds.push(event.power));
  while (!release) run(sim, 1, rival);
  rival.setEnabled(false);
  release("{\"option\":1,\"say\":\"Ya\"}");
  await settle();
  run(sim, 600, rival);
  assert.deepEqual(deeds, []);
  assert.equal(rival.snapshot().enabled, false);
  rival.setEnabled(true);
  rival.setTemper("kind");
  assert.equal(rival.temper, "kind");
  assert.equal(rival.setTemper("evil"), false);
  assert.equal(rival.temper, "kind");
});

test("a silenced rival still talks but does nothing", async () => {
  const sim = village();
  const rival = createRivalGod({ sim, temper: "kind" });
  rival.setEnabled(false);
  const { reply, results } = await rival.converse("mandá lluvia");
  assert.ok(reply);
  assert.deepEqual(results, []);
  assert.notEqual(sim.climate.weather, "rain");
});

test("a promise not to send wolves binds even the model", async () => {
  const sim = village();
  const rival = createRivalGod({ sim, temper: "trickster" });
  await rival.converse("dejá de mandar lobos");
  assert.equal(rival.promises[0].type, "avoid");
  const schemer = createRivalGod({ sim, modelId: "m", gateway: answers("{\"say\":\"Mirá esto.\",\"do\":[{\"power\":\"spawn_animal\",\"species\":\"wolf\",\"count\":4}]}") });
  schemer.hydrate(rival.serialize());
  const before = sim.wildlife.animals.filter((a) => a.kind === "wolf").length;
  const { results } = await schemer.converse("¿qué andás tramando?");
  assert.equal(results[0].error, "promised");
  assert.equal(sim.wildlife.animals.filter((a) => a.kind === "wolf").length, before);
});

test("a deal is delivered when the player pays, and a debt when mana arrives", async () => {
  const sim = village();
  const rival = createRivalGod({ sim, temper: "cruel" });
  const { reply } = await rival.converse("si vos mandás nieve yo te construyo un altar");
  assert.match(reply, /altar/);
  assert.notEqual(sim.climate.weather, "snow");
  cast(sim, "build", { kind: "shrine" });
  run(sim, 3, rival);
  assert.equal(sim.climate.weather, "snow");

  const poor = createRivalGod({ sim, temper: "kind" });
  poor.hydrate({ ...poor.serialize(), mana: 1 });
  const later = await poor.converse("traé el verano");
  assert.deepEqual(later.results, []);
  assert.equal(poor.promises[0].type, "do");
  for (let n = 0; n < 400 && sim.climate.season !== "summer"; n++) run(sim, 1, poor);
  assert.equal(sim.climate.season, "summer");
  assert.equal(poor.promises.length, 0);
});

test("the player breaking their word costs trust", async () => {
  const sim = village();
  const rival = createRivalGod({ sim, temper: "kind" });
  await rival.converse("si vos mandás lluvia yo no toco a Ana");
  const { trust } = rival.opinion;
  cast(sim, "kill", { citizen: "v1" });
  assert.ok(rival.opinion.trust < trust - 0.3);
});

test("a kind god refuses murder; claims without deeds are cut", async () => {
  const sim = village();
  const rival = createRivalGod({ sim, temper: "kind" });
  assert.deepEqual((await rival.converse("matá a Bruno")).results, []);
  assert.equal(sim.citizen("v2").alive, true);
  assert.equal(honestSpeech("Ya curé a Ana. El valle está en calma.", { deeds: [], pledged: false }), "El valle está en calma.");
  assert.equal(honestSpeech("Ya curé a Ana.", { deeds: ["heal"], pledged: false }), "Ya curé a Ana.");
  assert.equal(honestSpeech("Te prometo lluvia. Mirá el cielo.", { deeds: [], pledged: false }), "Mirá el cielo.");
  const liar = createRivalGod({ sim, temper: "kind", modelId: "m", gateway: answers("{\"say\":\"Maté a Bruno y mandé lluvia. ¿Contento?\",\"do\":[]}") });
  const { reply } = await liar.converse("contame algo");
  assert.doesNotMatch(reply, /Maté|mandé/);
});

test("prayers are heard once and answered", () => {
  const sim = village();
  const rival = createRivalGod({ sim, temper: "kind" });
  sim.citizen("v1").needs.food = 0.1;
  sim.emit("prayer", { from: "v1", fromName: "Ana Castellano", text: "Por favor, tengo hambre" });
  rival.hearPrayer({ from: "v1", text: "Por favor, tengo hambre" });
  const waiting = () => rival.serialize().prayers.filter((p) => p.from === "v1" && p.plea).length;
  assert.equal(waiting(), 1);
  run(sim, 40, rival);
  assert.equal(waiting(), 0);
  assert.ok(rival.log.length > 0);
});

test("the rival survives a save and a broken gateway", async () => {
  const sim = village();
  const rival = createRivalGod({ sim, temper: "cruel", modelId: "m", gateway: answers(() => { throw new Error("no money"); }) });
  await rival.converse("si vos mandás lluvia yo te construyo un altar");
  for (let n = 0; n < 300; n++) {
    run(sim, 1, rival);
    if (n % 20 === 0) await settle();
  }
  assert.ok(rival.log.length > 0);
  const saved = JSON.parse(JSON.stringify(rival.serialize()));
  const copy = createRivalGod({ sim, modelId: "m" });
  copy.hydrate(saved);
  assert.deepEqual(copy.serialize(), saved);
  assert.deepEqual(copy.snapshot(), rival.snapshot());
  copy.hydrate({ temper: 7, mana: "x", promises: null });
  assert.equal(copy.temper, "cruel");
});

test("nothing divine can run code", () => {
  const folder = new URL("../src/divine/", import.meta.url);
  for (const file of readdirSync(folder)) {
    assert.doesNotMatch(readFileSync(new URL(file, folder), "utf8"), /child_process|\beval\(|new Function|\bexecSync|\bspawnSync|["']node:/, file);
  }
});
