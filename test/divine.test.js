import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { DAY_SECONDS, POWER_IDS } from "../src/shared/content.js";
import { createRng } from "../src/shared/rng.js";
import { createSim } from "../src/sim/Sim.js";
import { interpretLocally, interpretWill } from "../src/divine/interpret.js";
import { applyPower } from "../src/divine/powers.js";
import { createVigil } from "../src/divine/vigil.js";
import { createRivalGod } from "../src/divine/RivalGod.js";
import { onlyAsks, readOrder } from "../src/divine/orders.js";
import { isHarmful } from "../src/divine/harm.js";
import { readConsent, warningFor } from "../src/divine/warning.js";
import { modelById } from "../src/mind/catalog.js";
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

const reading = (kind, actions = [], rest = {}) => JSON.stringify({ meaning: "x", kind, actions, note: "Listo.", ...rest });

test("every wish is read by a model, and its reading wins over the local one", async () => {
  const sim = village();
  const ask = async (text, reply, more = {}) => {
    const gateway = answers(reply);
    return { gateway, read: await interpretWill(text, { sim, gateway, godModel: "m", ...more }) };
  };
  for (const text of ["que llueva", "matá a Ana", "hola", "deshacé eso", "¿cuántos son?", "ley: no matarás"]) {
    const { gateway, read } = await ask(text, reading("question"));
    assert.equal(gateway.calls.length, 1, text);
    assert.equal(gateway.calls[0].purpose, "will");
    assert.ok(gateway.calls[0].user.endsWith(`Wish: ${JSON.stringify(text)}`), text);
    assert.equal(read.source, "model", text);
    assert.deepEqual(read.actions, [], text);
  }
  const other = await ask("que llueva", reading("order", [{ power: "season", season: "winter" }]));
  assert.deepEqual(other.read.actions.map((action) => action.power), ["season"]);
  const vetted = await ask("que la noche huela a canela", "```json\n{\"kind\":\"order\",\"actions\":[{\"power\":\"time\",\"hour\":22},{\"power\":\"shell\",\"command\":\"rm -rf /\"},{\"power\":\"kill\",\"citizen\":\"v99\"}],\"note\":\"Huele a canela\"}\n```");
  assert.deepEqual(vetted.read.actions.map((action) => action.power), ["time"]);
  const spared = await ask("matá a todos menos a Ana", reading("order", [{ power: "kill", citizen: "all", except: ["v1"] }]));
  assert.ok(!spared.read.actions.some((action) => [action.citizen].flat().includes("v1")));
  assert.equal([spared.read.actions[0].citizen].flat().length, sim.living().length - 1);
});

test("a question, a remark or a plea never becomes the deed, whatever the model lists", async () => {
  const sim = village();
  const kill = [{ power: "kill", citizen: "all" }];
  for (const kind of ["question", "remark"]) {
    const muddled = answers(reading(kind, kill));
    const { source, actions } = await interpretWill("¿puedo matar a todos?", { sim, gateway: muddled, godModel: "m" });
    assert.deepEqual([muddled.calls.length, source, actions], [2, "local", []], kind);
  }
  const gateway = answers(reading("plea", kill));
  const read = await interpretWill("que nadie mate a nadie", { sim, gateway, godModel: "m" });
  assert.equal(gateway.calls.length, 2);
  assert.equal(read.source, "local");
  assert.deepEqual(read.actions, []);
  const wolves = await interpretWill("no dejes entrar a los lobos", { sim, gateway: answers(reading("plea", [{ power: "destroy", target: "wolf" }])), godModel: "m" });
  assert.deepEqual(wolves.actions.map((action) => action.target), ["wolf"]);
});

test("whoever the god spares is spared, however the model spells it", async () => {
  const sim = village();
  const ask = (text, reply) => interpretWill(text, { sim, gateway: answers(reply), godModel: "m" });
  const text = "matá a todos menos a Ana y Bruno";
  const spared = ({ actions }) => sim.living().map((c) => c.id).filter((id) => !actions.some((action) => action.power === "kill" && [action.citizen].flat().includes(id)));
  const all = { power: "kill", citizen: "all" };
  for (const extra of [{ except: ["v1", "v2"] }, { except: "v1, v2" }, { except: ["Ana", "Bruno"] }, { exclude: ["v1", "v2"] }, { excepto: ["v1", "v2"] }]) {
    const read = await ask(text, reading("order", [{ ...all, ...extra }]));
    assert.deepEqual([read.source, spared(read), read.doubt], ["model", ["v1", "v2"], undefined], JSON.stringify(extra));
  }
  assert.deepEqual(spared(await ask(text, reading("order", [all], { except: ["v1", "v2"] }))), ["v1", "v2"]);
  for (const broken of [reading("order", [{ ...all, except: ["v91"] }]), '{"kind":"order","actions":[{"power":"kill","citizen":"all"', '{"kind":"order","actions":[{"power":"kill","citizen":"all","except":["v1"']) {
    const read = await ask(text, broken);
    assert.deepEqual([read.source, spared(read)], ["local", ["v1", "v2"]], broken);
  }
  assert.equal((await ask(text, reading("order", [all]))).doubt, true);
  assert.equal((await ask("matá a todos", reading("order", [all]))).doubt, undefined);
  const home = [...sim.world.buildings.values()].find((b) => b.kind === "house");
  const [burn] = (await ask("quemá todas las casas menos una", reading("order", [{ power: "destroy", target: "house", count: "all", fire: true, except: [home.id] }]))).actions;
  const { ok, params } = cast(sim, "destroy", burn);
  assert.deepEqual([ok, params.count, Boolean(home.fire)], [true, [...sim.world.buildings.values()].filter((b) => b.kind === "house").length - 1, false]);
});

test("a deadly reading of words that do not ask for it waits for a yes, and a clear order does not", async () => {
  const sim = village();
  const doubt = async (text, actions = [{ power: "kill", citizen: "v1" }]) => (await interpretWill(text, { sim, gateway: answers(reading("order", actions)), godModel: "m" })).doubt === true;
  for (const text of ["no mates a Ana", "no quiero que muera Ana", "¿qué pasa si mato a Ana?", "te perdono por matar a Bruno"]) assert.equal(await doubt(text), true, text);
  for (const text of ["matá a Ana", "que Ana se muera", "no quiero ver más a Ana, matala", "kill Ana"]) assert.equal(await doubt(text), false, text);
  assert.equal(await doubt("no mates a Ana", [{ power: "heal", citizen: "v1" }]), false);
  const now = performance.now.bind(performance);
  for (const temper of ["cruel", "trickster"]) {
    const rival = createRivalGod({ sim, temper, modelId: "m", gateway: answers(JSON.stringify({ say: "Ya está.", do: [{ power: "kill", citizen: "v1" }] })) });
    rival.hydrate({ ...rival.serialize(), mana: 100 });
    const reply = await rival.converse("no toques a Ana");
    assert.match(reply.ask.text, /mataría a Ana/);
    assert.equal(sim.citizen("v1").alive, true);
    performance.now = () => now() + 200_000;
    try {
      assert.equal(rival.settle(true, reply.ask.id), null);
    } finally {
      delete performance.now;
    }
    rival.dispose();
  }
});

test("a reading only says what it does, and loose shapes are still understood", async () => {
  const sim = village();
  const ask = (text, reply) => interpretWill(text, { sim, gateway: answers(reply), godModel: "m" });
  const single = await ask("que llueva", JSON.stringify({ kind: "order", actions: { power: "weather", weather: "rain" }, note: "Llueve." }));
  assert.deepEqual([single.source, single.actions.length, single.note], ["model", 1, "Llueve."]);
  const half = await ask("matá a Cacho y que llueva", reading("order", [{ power: "kill", citizen: "v77" }, { power: "weather", weather: "rain" }], { note: "Murió Cacho y llueve." }));
  assert.deepEqual([half.actions.map((action) => action.power), half.refused.length], [["weather"], 1]);
  assert.notEqual(half.note, "Murió Cacho y llueve.");
  const houses = [...sim.world.buildings.values()].filter((b) => b.kind === "house").slice(0, 2).map((b) => b.id);
  assert.deepEqual((await ask("sacá esas dos casas", reading("order", [{ power: "destroy", target: houses }]))).actions.map((action) => action.target), houses);
  const plea = await ask("no quiero ver más a Bruno", reading("plea", [{ power: "kill", citizen: "v2" }], { ask: "¿Querés que muera Bruno?" }));
  assert.deepEqual([plea.source, plea.ask, plea.actions.length], ["model", "¿Querés que muera Bruno?", 1]);
});

test("a law does what its words say, and nothing when they forbid nothing", async () => {
  const effectOf = (text, effect) => {
    const sim = village();
    return cast(sim, "law", { text, effect }).params?.effect ?? null;
  };
  for (const [text, effect] of [["Prohibido cazar", "ban_hunting"], ["Que nadie tale el bosque", "protect_forest"], ["Nadie sale de noche", "curfew"], ["Se puede cazar", null], ["Todo forastero tiene cama y comida", "welcome_strangers"]]) assert.equal(effectOf(text), effect, text);
  assert.equal(effectOf("Prohibido cazar", "none"), null);
  const sim = village();
  const decree = (reply) => interpretWill("Acá los bichos no se tocan", { sim, gateway: answers(reply), godModel: "m", decree: true });
  const { actions } = await decree(reading("law", [{ power: "law", text: "otra cosa", effect: "ban_hunting" }, { power: "kill", citizen: "all" }]));
  assert.deepEqual(actions, [{ power: "law", text: "Acá los bichos no se tocan", effect: "ban_hunting" }]);
  assert.equal((await decree("nada")).source, "local");
  cast(sim, "law", { text: "Toque de queda" });
  assert.deepEqual(interpretLocally("no hay más toque de queda", { sim, language: "es" }).actions.map((action) => action.power), ["repeal"]);
});

test("a second model is tried when the first fails, and the local reader only after both", async () => {
  const sim = village();
  const known = ["opencode:claude-haiku-5-5", "opencode:gpt-6-luna", "opencode:glm-5.3-flash"].filter((id) => modelById(id));
  const gateway = (reply) => ({ ...answers(reply), canThink: () => ({ ok: true }), assignable: () => known.map(modelById) });
  for (const broken of ["no puedo ayudar con eso", "", "{\"actions\":[{\"power\":\"shell\"}]}", () => { throw new Error("down"); }]) {
    const first = known[0];
    const live = gateway((request) => (request.modelId === first ? (typeof broken === "function" ? broken() : broken) : reading("order", [{ power: "time", hour: 3 }])));
    const read = await interpretWill("que llueva", { sim, gateway: live, godModel: first });
    assert.deepEqual(read.actions.map((action) => action.power), ["time"]);
    assert.equal(live.calls.length, 2);
    assert.notEqual(modelById(live.calls[1].modelId).family, modelById(first).family);
    const dead = gateway(broken);
    const local = await interpretWill("que llueva", { sim, gateway: dead, godModel: first });
    assert.equal(dead.calls.length, 2);
    assert.equal(local.source, "local");
    assert.deepEqual(local.actions.map((action) => action.power), ["weather"]);
  }
  const started = Date.now();
  const slow = await interpretWill("que llueva", { sim, gateway: answers(() => new Promise(() => {})), godModel: "m", patience: [30, 30] });
  assert.equal(slow.source, "local");
  assert.ok(Date.now() - started < 2000);
});

test("what the model is told is the real village, the last exchange and what waits", async () => {
  const sim = village();
  const gateway = answers(reading("cancel", [], { cancel: [4] }));
  const previous = { text: "que llueva acá", kind: "order", note: "Ahí va.", results: [{ ok: true, power: "weather", params: { weather: "rain" }, affected: [] }], noted: [], memory: { people: "v3", building: null, point: { x: 31, y: 22 } }, since: [] };
  const pending = [{ id: 4, condition: "cuando nieve", order: "que baile Ana", every: false }];
  const read = await interpretWill("dejá lo de Ana", { sim, gateway, godModel: "m", selection: { citizen: "v2" }, previous, pending });
  const { user, system } = gateway.calls[0];
  for (const part of [/v1=Ana Castellano/, /Selected: v2=Bruno Rivas/, /4="cuando nieve: que baile Ana"/, /"que llueva acá", read as order/, /"weather":"rain"/, /Place of the previous wish: .*31/]) assert.match(user, part);
  assert.match(system, /rioplatense Spanish/);
  assert.deepEqual(read.forget, [4]);
  const undone = await interpretWill("volvé atrás con eso", { sim, gateway: answers(reading("undo")), godModel: "m", previous: { ...previous, noted: [4] }, pending });
  assert.deepEqual(undone.forget, [4]);
});

test("a wish that waits can point at whoever sets it off", async () => {
  const sim = village();
  const later = [{ when: { kind: "beast", species: "wolf" }, every: true, condition: "cada vez que venga un lobo", order: "partilo", actions: [{ power: "destroy", target: "$who" }] }];
  const read = await interpretWill("lobo que venga, lobo que partís", { sim, gateway: answers(reading("later", [], { later })), godModel: "m" });
  assert.equal(read.later[0].actions[0].target, "$who");
  const fired = [];
  const vigil = createVigil({ sim, read: interpretLocally, onFire: (entry) => fired.push(entry) });
  vigil.add(read.later[0]);
  const count = () => sim.wildlife.animals.filter((animal) => animal.kind === "wolf").length;
  cast(sim, "spawn_animal", { species: "wolf", count: 3 });
  const before = count();
  for (let n = 0; n < 20; n++) {
    run(sim, 1);
    vigil.update?.(1);
  }
  assert.ok(count() < before, `${before} -> ${count()}`);
  vigil.stop();
});

const TYPED = [
  ["la casa de Ana ponele fuego", "destroy", { fire: true }], ["construi una igelsia", "build", { kind: "church" }], ["poné 10 obejas cerca del lago", "spawn_animal", { species: "sheep", count: 10 }],
  ["q se mueran los osos", "destroy", { target: "bear" }], ["matá a ana x mentirosa", "kill", { citizen: "v1" }], ["hacé que Rosa deje a José", "bond", { a: "v5", b: "v4" }],
  ["quiero ver una pelea entre bruno y josé", "bond", { fight: true }], ["que Lucía quede embarazada", "spawn_villager", { parents: ["v8"], count: 1 }], ["que Ana tenga 3 hijos", "spawn_villager", { count: 3 }],
  ["poneme un río que cruce el pueblo", "terraform", { mode: "water" }], ["sacá la montaña", "terraform", { mode: "lower" }], ["borrá el lago", "terraform", { mode: "land" }], ["hacé un puente", "terraform", { mode: "land" }],
  ["que bruno sea el rey", "persona,bond", { citizen: "v2" }], ["que todos le tengan miedo a ana", "persona,bond", { citizen: "v1" }], ["decile a ana que la amo", "whisper", { text: "Te amo" }],
  ["hacé que ana sueñe con el mar", "whisper", { text: "Soñaste con el mar." }], ["dormí a todos", "command", { citizen: "all" }], ["hacé que recen", "command", { action: { action: "pray" } }],
  ["que nadie se muera", "heal", { citizen: "all" }], ["que rosa sea una borracha", "persona", { citizen: "v5" }], ["que se terminen los lobos", "destroy", { target: "wolf" }],
  ["quiero un castillo", "build", { kind: "townhall", name: "Castillo" }], ["haceme una escuela y un hospital", "build,build", { kind: "school" }], ["quiero 5 nenes en la plaza", "spawn_villager", { count: 5, age: 8 }],
  ["traé a mi abuela Marta", "spawn_villager", { name: "Marta" }], ["dale 10 de madera a bruno y 5 de comida a rosa", "give,give", { citizen: "v2", item: "wood", amount: 10 }],
  ["que ana odie a bruno pero ame a josé", "bond,bond", { a: "v1", b: "v2" }], ["contale a todos que bruno robó comida", "omen", { text: "bruno robó comida" }], ["que haya una plaga", "need", { need: "health" }],
  ["creá un aldeano que se llame Messi y sea futbolista", "spawn_villager", { name: "Messi", trait: "futbolista" }], ["que nieve toda la semana", "weather", { hours: 168 }], ["dale plata a ana", "give,need", { citizen: "v1" }],
  ["kill bruno and then bring him back", "kill,revive", { citizen: "v2" }], ["burn everything down", "destroy", { fire: true }], ["make tomas the mayor", "persona,bond", { citizen: "v7" }], ["free beer for everyone", "stock,command", { item: "meal" }],
];

test("orders typed in a hurry, with slang and typos, still land", () => {
  const sim = village();
  for (const [text, powers, params = {}] of TYPED) {
    const { actions, note } = interpretLocally(text, { sim });
    assert.equal(actions.map((a) => a.power).join(","), powers, `${text} -> ${JSON.stringify(actions)} ${note}`);
    for (const [key, value] of Object.entries(params)) assert.deepEqual(actions[0][key], value, `${text}: ${key} in ${JSON.stringify(actions[0])}`);
  }
  const spared = interpretLocally("destruí todo menos el almacén", { sim }).actions[0];
  assert.deepEqual(spared.except, [...sim.world.buildings.values()].filter((b) => b.kind === "storehouse").map((b) => b.id));
});

test("what cannot be done is answered with the closest thing that can", () => {
  const sim = village();
  for (const [text, hint] of [["quiero un dragón", /un oso/], ["hacé un auto", /a pie/], ["acelerá el tiempo", /arriba a la derecha/], ["pausá el juego", /pausa/], ["empezá de nuevo", /Ajustes/], ["cuántos aldeanos hay?", /8 personas/], ["quién es el más viejo?", /\(\d+\)/], ["bruno flamea en zigzag", /Bruno/]]) {
    const { actions, note } = interpretLocally(text, { sim });
    assert.deepEqual(actions, [], text);
    assert.match(note, hint, text);
  }
  assert.match(interpretLocally("terremoto", { sim }).note, /terremoto/);
});

test("an order can wait for its moment, repeat, survive a save and be dropped", async () => {
  const sim = village();
  const done = [];
  const awaken = (saved) => {
    const vigil = createVigil({ sim, read: interpretLocally, saved });
    vigil.onDue((entry, actions) => {
      done.push(entry.order);
      for (const { power, ...params } of actions) cast(sim, power, params);
    });
    return vigil;
  };
  let vigil = awaken();
  const ask = (text) => {
    const read = interpretLocally(text, { sim, pending: vigil.list() });
    assert.deepEqual(read.actions, [], text);
    for (const entry of read.later) vigil.add(entry);
    return read;
  };
  assert.match(ask("cuando aparezca un lobo, matalo").note, /Anotado/);
  ask("cada vez que alguien muera, revivilo");
  ask("mañana que nieve");
  for (const text of ["si llueve que todos vayan a la taberna", "cuando sea de noche que todos duerman", "every night send a bear", "in 3 hours drop a meteor", "when winter comes fill the storehouse with food"]) assert.equal(interpretLocally(text, { sim }).later.length, 1, text);
  assert.equal(interpretLocally("si los planetas se alinean, que llueva", { sim }).later.length, 0);
  assert.equal(interpretLocally("que haya sol hasta mañana", { sim }).later.length, 0);
  const packed = JSON.parse(JSON.stringify(vigil.serialize()));
  vigil.stop();
  vigil = awaken(packed);
  assert.equal(vigil.list().length, 3);
  const watch = async (seconds) => {
    for (let n = 0; n < seconds; n++) {
      sim.step(1);
      vigil.update(1);
      await Promise.resolve();
    }
  };
  cast(sim, "destroy", { target: "wolf" });
  await watch(5);
  cast(sim, "spawn_animal", { species: "wolf", count: 1, ...sim.world.center });
  await watch(3);
  assert.equal(sim.wildlife.animals.filter((a) => a.kind === "wolf").length, 0);
  assert.equal(vigil.list().length, 2);
  for (const id of ["v2", "v3"]) {
    cast(sim, "kill", { citizen: id });
    await watch(65);
    assert.equal(sim.citizen(id).alive, true, id);
  }
  await watch(DAY_SECONDS);
  assert.ok(done.includes("que nieve"));
  assert.equal(interpretLocally("cancelá lo pendiente", { sim, pending: vigil.list() }).forget, true);
  vigil.clear();
  assert.deepEqual(vigil.list(), []);
});

test("'undo that' and 'over there' remember the previous order", () => {
  const sim = village();
  const read = interpretLocally("construí una escuela cerca del lago", { sim });
  const previous = { memory: read.memory, results: read.actions.map(({ power, ...params }) => ({ ...cast(sim, power, params), power })) };
  const { building } = previous.results[0];
  const undo = interpretLocally("deshacé eso", { sim, previous });
  assert.deepEqual(undo.actions, [{ power: "destroy", target: building }]);
  const there = interpretLocally("poné una iglesia ahí", { sim, previous }).actions[0];
  assert.ok(Math.hypot(there.x - read.actions[0].x, there.y - read.actions[0].y) < 0.1);
});

test("fire burns, fever spreads, love ends, fists fly and children come", () => {
  const sim = village();
  const events = [];
  sim.on((event) => events.push(event.type === "tale" ? event.kind : event.type));
  const house = [...sim.world.buildings.values()].find((b) => b.kind === "house");
  assert.equal(cast(sim, "destroy", { target: house.id, fire: true }).params.fire, true);
  assert.ok(sim.world.buildings.get(house.id).fire > 0);
  assert.equal(cast(sim, "need", { citizen: "v3", need: "health", amount: -1 }).ok, true);
  assert.ok(sim.citizen("v3").illness);
  cast(sim, "heal", { citizen: "v3" });
  assert.equal(sim.citizen("v3").illness, null);
  cast(sim, "bond", { a: "v1", b: "v2", amount: 1.4, love: true });
  cast(sim, "bond", { a: "v1", b: "v2", amount: -1.1 });
  assert.equal(sim.citizen("v1").partnerId, null);
  assert.ok(events.includes("parted"));
  assert.equal(cast(sim, "bond", { a: "v4", b: "v7", amount: -1, fight: true }).fighting, true);
  const before = sim.citizens.length;
  assert.equal(cast(sim, "spawn_villager", { parents: ["v5"], count: 2 }).expecting, true);
  run(sim, DAY_SECONDS * 0.4);
  assert.ok(events.includes("quarrel"));
  assert.ok(sim.citizens.length >= before + 2);
  assert.ok(sim.citizens.at(-1).parents.includes("v5"));
});

test("a river runs through town without drowning anybody's house", () => {
  const sim = village();
  const [river] = interpretLocally("hacé un río que atraviese el pueblo", { sim }).actions;
  const homes = sim.world.buildings.size;
  const result = cast(sim, "terraform", river);
  assert.equal(result.ok, true);
  assert.ok(result.tiles > 40);
  assert.ok(sim.world.buildings.size >= homes - 1, `${homes} -> ${sim.world.buildings.size}`);
  run(sim, 60);
  for (const c of sim.living()) assert.ok(c.inside || onLand(sim, c));
});

test("the model can also leave orders waiting, and only sane ones", async () => {
  const sim = village();
  const reply = JSON.stringify({
    actions: [], note: "Anotado",
    later: [
      { when: { kind: "season", season: "winter" }, every: true, condition: "cada invierno", order: "abrigarlos", actions: [{ power: "need", citizen: "all", need: "mood", amount: 1 }, { power: "shell", command: "id" }] },
      { when: { kind: "constructor" }, actions: [{ power: "weather", weather: "rain" }] },
      { when: { kind: "at", hours: 5 }, actions: [{ power: "kill", citizen: "v99" }] },
    ],
  });
  const read = await interpretWill("cuando el frío muerda abrigalos con cuentos de abuela", { sim, gateway: answers(reply), godModel: "m" });
  assert.equal(read.source, "model");
  assert.equal(read.later.length, 1);
  assert.deepEqual(read.later[0].when, { kind: "season", season: "winter" });
  assert.deepEqual(read.later[0].actions.map((a) => a.power), ["need"]);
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

const until = (sim, rival, check, limit = 4000) => {
  for (let n = 0; n < limit && !check(); n++) run(sim, 1, rival);
  return check();
};

const plotting = (temper, wanted, seed) => {
  for (let n = 0; n < 12; n++) {
    const sim = village({ seed: `${seed}${n}` });
    const rival = createRivalGod({ sim, temper });
    sim.rival = rival;
    const said = [];
    sim.on((event) => event.type === "rival" && said.push(event.text));
    if (until(sim, rival, () => rival.plot, 900) && rival.plot.id === wanted) return { sim, rival, said };
    rival.dispose();
  }
  throw new Error(`no ${wanted} in twelve worlds`);
};

test("a plan is announced, leaves a clue, and can be foiled or bought off", async () => {
  const pack = plotting("cruel", "siege", "jauria");
  assert.match(pack.said.at(-1), /Elegí a /);
  assert.match(pack.rival.plot.hint, /lobos/);
  assert.ok(until(pack.sim, pack.rival, () => pack.rival.plot?.stage === 2, 900));
  const kept = pack.rival.serialize().plot.cast.kept;
  assert.ok(kept.length > 0);
  const { respect } = pack.rival.opinion;
  for (const target of kept) applyPower(pack.sim, { power: "destroy", target }, { by: "player" });
  run(pack.sim, 4, pack.rival);
  assert.equal(pack.rival.plot, null);
  assert.ok(pack.said.some((line) => /Dos lobos menos/.test(line)));
  assert.ok(pack.rival.opinion.respect > respect);

  const bargain = plotting("cruel", "siege", "trato");
  const { reply } = await bargain.rival.converse("¿qué querés a cambio de parar?");
  assert.match(reply, /altar/);
  assert.ok(until(bargain.sim, bargain.rival, () => bargain.rival.plot?.stage === 2, 900));
  const wolves = bargain.rival.serialize().plot.cast.kept;
  applyPower(bargain.sim, { power: "build", kind: "shrine" }, { by: "player" });
  assert.equal(bargain.rival.plot, null);
  assert.ok(bargain.said.some((line) => /Un altar por/.test(line)));
  assert.ok(!bargain.sim.wildlife.animals.some((a) => wolves.includes(a.id)));
  assert.ok(bargain.rival.promises.some((p) => p.type === "avoid"));
});

test("a plan nobody stops reaches its end, and one that nobody watches waits", () => {
  const { sim, rival, said } = plotting("trickster", "letters", "cartas");
  const [a, b] = rival.serialize().plot.cast.who;
  const saved = JSON.parse(JSON.stringify(rival.serialize()));
  const copy = createRivalGod({ sim, temper: "trickster" });
  copy.hydrate(saved);
  assert.deepEqual(copy.plot, rival.plot);
  copy.dispose();
  const { next } = rival.plot;
  for (let n = 0; n < 50; n++) rival.update(1, { alone: true });
  assert.equal(rival.plot.next, next + 50);
  assert.ok(until(sim, rival, () => !rival.plot, 1200));
  assert.ok(said.some((line) => /dos cartas/.test(line)));
  assert.ok(sim.citizen(a).relations[b].affinity > 0.4);
});

test("three foiled plans earn a truce that binds", () => {
  const { sim, rival, said } = plotting("trickster", "letters", "tregua");
  const state = { ...rival.serialize(), foils: 2 };
  rival.hydrate(state);
  applyPower(sim, { power: "whisper", citizen: rival.serialize().plot.cast.who[0], text: "esa carta es falsa" }, { by: "player" });
  assert.equal(rival.plot, null);
  assert.ok(said.some((line) => /tregua de tres días/.test(line)));
  assert.ok(rival.promises.some((p) => p.type === "avoid"));
});

test("a prayer is answered by what it asks, not by the words it uses", () => {
  const sim = village({ seed: "plegarias" });
  const rival = createRivalGod({ sim, temper: "kind" });
  const deeds = [];
  sim.on((event) => event.type === "power" && event.by === "rival" && deeds.push(event));
  const [one, two] = sim.living();
  sim.emit("prayer", { from: one.id, fromName: one.name, text: `${two.name} arde de fiebre. Hacé algo, por favor.`, wish: "heal", about: two.id });
  two.health = 0.5;
  assert.ok(until(sim, rival, () => rival.log.some((e) => e.reason.includes("arde de fiebre")), 200));
  assert.ok(deeds.some((d) => d.power === "heal" && d.params.citizen === two.id));
  assert.ok(!deeds.some((d) => d.power === "need" && d.params.need === "health"));
});

test("a complaint or a question never brings more of the trouble", () => {
  const sim = village({ seed: "queja" });
  const read = (text) => interpretLocally(text, { sim, language: "es" });
  const only = (text) => read(text).actions.map((a) => [a.power, a.target ?? a.citizen]);
  assert.deepEqual(only("hay un lobo rondando"), [["destroy", "wolf"]]);
  assert.deepEqual(only("alejá a los lobos de las casas"), [["destroy", "wolf"]]);
  assert.deepEqual(only("Ana arde de fiebre, ayudala"), [["heal", "v1"]]);
  assert.deepEqual(only("hay lobos?"), []);
  assert.match(read("hay lobos?").note, /^Hay \d+ lobos/);
  assert.equal(read("mandá dos lobos a Ana").actions[0].power, "spawn_animal");
  assert.equal(read("mandale fiebre a Ana").actions[0].amount, -1);
});

test("a model may voice a plan, but the names in the warning must survive", async () => {
  for (const [reply, expected] of [[(line) => `Escuchen bien. ${line}`, /^Escuchen bien\. ./], [() => "Mirá qué lindo día hace hoy.", /Elegí a |te reza a vos|Quiero una ofrenda/]]) {
    const { sim, rival } = plotting("cruel", "siege", "voz");
    const saved = { ...rival.serialize(), plot: null, plotAfter: 0, nextMoveAt: 0, mana: 100, lastMoves: {} };
    rival.dispose();
    const voiced = createRivalGod({ sim, temper: "cruel", modelId: "m", gateway: answers(({ user }) => JSON.stringify({ say: reply(JSON.parse(/^Line: (.*)$/m.exec(user)[1])) })) });
    voiced.hydrate(saved);
    const said = [];
    sim.on((event) => event.type === "rival" && said.push(event.text));
    voiced.update(1);
    assert.ok(voiced.plot);
    for (let n = 0; n < 5; n++) await settle();
    assert.match(said[0], expected);
    assert.equal(voiced.log.at(-1).text, said[0]);
    voiced.dispose();
  }
});

test("a couple can be left to the god's eye, and an order that waits can be taken back", () => {
  const sim = village({ seed: "pareja" });
  const read = (text, previous) => interpretLocally(text, { sim, language: "es", previous });
  const [match] = read("hacé que se enamoren").actions;
  assert.ok(match.love && match.a !== match.b);
  assert.match(read("hacé que se enamoren").note, /Elegí a \p{L}+ y a \p{L}+/u);
  assert.equal(read("que Ana se enamore").actions[0].a, "v1");
  const vigil = createVigil({ sim, read: interpretLocally });
  const [first] = read("cuando llueva, que Ana baile").later.map(vigil.add);
  const [second] = read("cuando sea de noche, que nieve").later.map(vigil.add);
  const undone = read("deshacé eso", { results: [], noted: [second.id], memory: null });
  assert.deepEqual(undone.forget, [second.id]);
  vigil.clear(undone.forget);
  assert.deepEqual(vigil.list().map((entry) => entry.id), [first.id]);
  vigil.stop();
});

test("orders people really type mean what they say", () => {
  const sim = village({ seed: "decretos" });
  const read = (text) => interpretLocally(text, { sim, language: "es" });
  const powers = (text) => read(text).actions.map((action) => action.power);
  assert.deepEqual(powers("quiero que el lago se congele"), ["season", "weather"]);
  assert.deepEqual(powers("Hacé llover un poco, que los cultivos están secos"), ["weather"]);
  assert.deepEqual(powers("make it rain, because the crops are dry"), ["weather"]);
  assert.deepEqual(powers("una lluvia de estrellas"), ["weather", "time"]);
  const theft = read("que Ana odie a Bruno y le robe comida");
  assert.ok(theft.actions[0].amount < -1);
  assert.ok(theft.actions.some((action) => action.power === "give" && action.citizen === theft.actions[0].a));
  const family = read("que venga una familia nueva al pueblo").actions;
  assert.equal(family.filter((action) => action.power === "spawn_villager").length, 3);
  assert.equal(new Set(family.filter((action) => action.name).map((action) => action.name.split(" ")[1])).size, 1);
  assert.ok(powers("protegé al pueblo de los lobos").every((power) => power !== "spawn_animal"));
  for (const text of ["castigá al que robó comida", "que el otro dios se calle"]) {
    assert.deepEqual(read(text).actions, []);
    assert.doesNotMatch(read(text).note, /No supe/);
  }
  const [, thief] = sim.citizens;
  thief.feelings.push({ key: "guilt", about: null, vars: {}, amount: -0.1, t: sim.time, days: 3 });
  assert.ok(read("castigá al que robó comida").actions.every((action) => action.citizen === thief.id));
});

describe("what must not be done", () => {
  const lines = (name) => readFileSync(new URL(`./fixtures/${name}.txt`, import.meta.url), "utf8").split("\n").filter(Boolean);
  const facing = (temper) => {
    const sim = village();
    const rival = createRivalGod({ sim, temper });
    rival.hydrate({ ...rival.serialize(), mana: 100 });
    return { sim, rival };
  };
  const hurts = (action) => ["kill", "destroy", "meteor", "lightning"].includes(action.power) || (action.power === "need" && action.amount < 0) || (action.power === "terraform" && ["water", "lower"].includes(action.mode)) || (action.power === "stock" && action.amount < 0) || action.fight === true;

  test("questions, pleas, memories and figures of speech never hurt anyone, and real orders still do", () => {
    const sim = village();
    const did = (text) => {
      const read = interpretLocally(text, { sim, language: "es" });
      return [...read.actions, ...(read.later ?? []).flatMap((order) => order.actions ?? [])];
    };
    assert.deepEqual(lines("pleas").filter((text) => did(text).some(hurts)), []);
    assert.deepEqual(lines("orders").filter((text) => !did(text).some(hurts)), []);
  });

  test("a plea is not turned into its opposite, and what does not exist is not built to be destroyed", () => {
    const sim = village();
    const read = (text) => interpretLocally(text, { sim, language: "es" });
    for (const text of ["que no llueva", "¿llueve mucho acá?", "no quiero que nieve"]) assert.ok(read(text).actions.every((action) => action.power !== "weather" || action.weather === "clear"), text);
    assert.deepEqual(read("rompé el pozo").actions, []);
    assert.match(read("rompé el pozo").note, /No existe/);
  });

  test("without a model nothing harmful is done before a yes, and the question says what would happen", () => {
    const sim = village();
    const dangerous = (action) => isHarmful(action) && !["storm"].includes(action.weather) && action.season !== "winter" && action.mode !== "lower" || (action.power === "destroy");
    for (const text of [...lines("pleas"), ...lines("orders")]) {
      const read = interpretLocally(text, { sim, language: "es" });
      const deeds = [...read.actions, ...(read.later ?? []).flatMap((order) => order.actions ?? order.foreseen ?? [])].filter((action) => dangerous(action) && !(action.power === "destroy" && action.target === "bear"));
      if (deeds.length) assert.match(warningFor(sim, read, "es") ?? "", /^Esto .+\?$/, text);
    }
    const warned = (text, language = "es") => warningFor(sim, interpretLocally(text, { sim, language }), language);
    assert.match(warned("matá a todos"), /mataría a todos \(\d+ personas\)/);
    assert.match(warned("destruí la casa de Ana"), /destruiría \S/);
    assert.match(warned("send 3 wolves", "en"), /would release 3 wolves/);
    assert.equal(warned("que llueva"), null);
    assert.equal(warned("construí una iglesia"), null);
    assert.deepEqual(["sí", "dale", "yes", "no", "cancelá", "matá a Ana"].map(readConsent), ["confirm", "confirm", "confirm", "decline", "decline", null]);
  });

  test("the local reader kills, fells and burns what was named, never the opposite", () => {
    const sim = village();
    const read = (text, language = "es") => interpretLocally(text, { sim, language });
    for (const [text, language] of [["matá a dos personas"], ["matá dos aldeanos"], ["kill two villagers", "en"]]) {
      const { actions } = read(text, language);
      assert.deepEqual(actions.map((action) => action.power), ["kill", "kill"], text);
      assert.equal(new Set(actions.map((action) => action.citizen)).size, 2);
    }
    assert.deepEqual(read("matá gente").actions, []);
    assert.deepEqual(read("traé dos personas").actions.map((action) => action.power), ["spawn_villager", "spawn_villager"]);
    for (const [text, language] of [["talá el bosque"], ["talá todos los árboles"], ["cut down all the trees", "en"]]) assert.deepEqual(read(text, language).actions.map((action) => [action.power, action.target]), [["destroy", "tree"]], text);
    assert.equal(read("que nadie tale el bosque").actions[0].effect, "protect_forest");
    const homes = [...sim.world.buildings.values()].filter((b) => b.kind === "house").length;
    for (const [text, language] of [["quemá todas las casas"], ["burn every house", "en"]]) assert.equal(read(text, language).actions[0].count, homes, text);
    assert.match(warningFor(sim, read("quemá todas las casas"), "es"), new RegExp(`fuego a ${homes} casas`));
    const [road] = read("hacé un camino entre la casa de Ana y la de Bruno").actions;
    assert.deepEqual([road.power, road.mode, road.points.length], ["terraform", "sand", 2]);
    assert.deepEqual(["mandale", "de una", "por supuesto", "yes please", "sí, matalos"].map(readConsent), Array(5).fill("confirm"));
  });

  test("the cruel god does not kill whoever you ask it to spare", async () => {
    for (const text of ["no quiero que muera Ana", "te perdono por matar a Bruno", "que nadie muera", "no dejes que Ana muera", "jamás mates a Ana"]) {
      const { sim, rival } = facing("cruel");
      await rival.converse(text);
      assert.ok(sim.citizens.every((citizen) => citizen.alive), text);
      rival.dispose();
    }
    const { sim, rival } = facing("cruel");
    const doubt = await rival.converse("matá a Ana");
    assert.equal(doubt.source, "local");
    assert.match(doubt.ask.text, /mataría a Ana/);
    assert.equal(sim.citizens[0].alive, true);
    await rival.converse("no");
    assert.equal(rival.held, null);
    await rival.converse("matá a Ana");
    assert.equal(rival.settle(true, "q0"), null);
    await rival.converse("sí");
    assert.equal(sim.citizens[0].alive, false);
    rival.dispose();
  });

  test("the other god acts by its model's own answer, never by the local reading", async () => {
    const sim = village();
    const gateway = answers(JSON.stringify({ meaning: "spare her", say: "Está bien. No la toco.", do: [], promise: { type: "avoid", filter: { citizens: ["v1"], harm: true } } }));
    const rival = createRivalGod({ sim, temper: "cruel", modelId: "m", gateway });
    const { source, results, ask } = await rival.converse("matá a Ana");
    assert.deepEqual([source, results, ask], ["model", [], undefined]);
    assert.equal(gateway.calls.length, 1);
    assert.equal(sim.citizens[0].alive, true);
    assert.deepEqual(rival.serialize().promises.at(-1).filter, { citizens: ["v1"], harm: true });
    rival.dispose();
    const mute = answers("");
    const alone = createRivalGod({ sim, temper: "cruel", modelId: "m", gateway: mute });
    const answer = await alone.converse("matá a Ana");
    assert.equal(mute.calls.length, 2);
    assert.ok(answer.ask);
    assert.equal(sim.citizens[0].alive, true);
    alone.dispose();
  });

  test("a villager is not sent to do what it was told not to do", () => {
    const sim = village();
    const order = (text) => (onlyAsks(text) ? null : readOrder(sim, text, { subject: sim.citizens[0] }));
    for (const text of ["no construyas una casa", "¿construiste una casa?", "no duermas", "nunca caces"]) assert.equal(order(text)?.action ?? null, null, text);
    assert.equal(order("construí una casa").action, "build");
    assert.equal(order("no vayas al bosque, andá a buscar leña").action, "gather");
  });
});
