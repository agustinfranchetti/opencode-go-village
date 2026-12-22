import { register } from "node:module";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const shared = new URL("../src/shared/", import.meta.url).href;
register(`data:text/javascript,${encodeURIComponent(`export const resolve = (name, context, next) => next(name.startsWith("/shared/") ? ${JSON.stringify(shared)} + name.slice(8) : name, context);`)}`);

const ui = new URL("../public/js/ui/", import.meta.url);
const { DICTIONARIES, setLanguage } = await import("../public/js/i18n.js");
const { createSaga, SAGA_TYPES } = await import(new URL("saga.js", ui));
const { placeOf, weightOf } = await import(new URL("herald.js", ui));
const { troubleOf } = await import(new URL("trouble.js", ui));
const { describeTrouble, mindsVerdict } = await import(new URL("minds.js", ui));
const { createDescriber, thing } = await import(new URL("describe.js", ui));
const { createConversations } = await import(new URL("dialogue.js", ui));
const { POWERS } = await import("../src/shared/content.js");

const people = { v1: "Mara", v2: "Oskar", v3: "Lía" };
const nameOf = (id) => people[id] ?? null;
const saga = createSaga({ person: (id, name) => nameOf(id) ?? name ?? "alguien", nameOf, rivalName: () => "Vorn", living: () => 12 });
const tell = (events, options = { today: 3 }) => saga.chapters(events, options);
const prose = (chapter) => chapter.paragraphs.map((words) => words.flat(Infinity).join("")).join("\n");
const at = (type, day, hour, fields = {}) => ({ type, day, hour, t: day * 1000 + hour + 0.37, ...fields });

describe("the village story", () => {
  test("each day becomes a chapter with its deaths, bonds, laws and miracles", () => {
    setLanguage("es");
    const chapters = tell([
      at("arrived", 1, 7, { from: "v3", fromName: "Lía" }),
      at("built", 2, 9, { building: "b1", kind: "kitchen", name: "La cocina" }),
      at("bond", 2, 15, { a: "v1", b: "v2", aName: "Mara", bName: "Oskar", kind: "love" }),
      at("law", 2, 16, { text: "Nadie pasa hambre", by: "player" }),
      at("power", 2, 17, { power: "weather", by: "player", ok: true, params: { weather: "rain" } }),
      at("died", 2, 22, { from: "v2", fromName: "Oskar", cause: "wolf" }),
    ]);
    assert.deepEqual(chapters.map((c) => c.day), [3, 2, 1]);
    assert.equal(chapters[1].title, "El día que murió Oskar");
    const text = prose(chapters[1]);
    for (const piece of ["la cocina", "Mara y Oskar", "dictaste una ley: «Nadie pasa hambre»", "hiciste llover", "Fue un lobo"]) assert.ok(text.toLowerCase().includes(piece.toLowerCase()), `${piece} is missing in: ${text}`);
    assert.ok(!/undefined|\{\w+\}|\[object/.test(chapters.map(prose).join("\n")));
  });

  test("whoever comes back is not mourned, and miracles are not told twice", () => {
    const [today] = tell([
      at("died", 3, 9, { from: "v2", fromName: "Oskar", cause: "god" }), at("revived", 3, 10, { from: "v2", fromName: "Oskar" }),
      at("power", 3, 11, { power: "build", by: "player", ok: true, params: { kind: "tavern", name: "Taberna" } }), at("built", 3, 11, { building: "b9", kind: "tavern", name: "Taberna" }),
      at("prayer", 3, 12, { from: "v1", text: "Que pare esta tormenta." }),
    ]);
    const text = prose(today);
    assert.equal(today.title, "El regreso de Oskar");
    assert.equal(text.match(/la taberna/g).length, 1);
    assert.match(text, /«Que pare esta tormenta»\./);
    assert.ok(!DICTIONARIES.es["saga.mourning"].split("|").some((line) => text.includes(line)));
  });

  test("every power by either god can be told in both languages", () => {
    for (const language of ["es", "en"]) {
      setLanguage(language);
      for (const power of Object.keys(POWERS)) {
        for (const by of ["player", "rival"]) {
          const params = { citizen: "v1", a: "v1", b: "v2", item: "meal", kind: "house", species: "wolf", count: 2, node: "tree", weather: "fog", season: "winter", text: "Escuchen", amount: 1, need: "food" };
          const text = prose(tell([at("power", 3, 9, { power, by, byName: "Vorn", ok: true, affected: ["v1"], params }), at("arrived", 3, 9, { from: "v2" })])[0]);
          assert.ok(!/undefined|\{\w+\}|saga\./.test(text), `${power} by ${by}: ${text}`);
          if (!["law", "repeal", "revive"].includes(power)) assert.ok(`saga.${by === "player" ? "you" : "rival"}.${power === "weather" ? "weather.fog" : power}` in DICTIONARIES[language], power);
        }
      }
    }
    setLanguage("es");
  });

  test("events it does not know are told with their own words", () => {
    const text = prose(tell([at("eclipse", 3, 12, { text: "El sol se apagó un rato." }), at("tale", 3, 13, { kind: "whatever", text: "Hubo pan.", texts: { es: "Hubo pan.", en: "There was bread." } })])[0]);
    assert.match(text, /El sol se apagó un rato\./);
    assert.match(text, /Hubo pan\./);
    assert.ok(SAGA_TYPES.includes("tale"));
  });

  test("a quiet day and an empty village still read well", () => {
    const [today, before] = tell([at("season", 2, 6, { season: "winter" })]);
    assert.ok(prose(before).startsWith(DICTIONARIES.es["saga.open.winter"]));
    assert.ok(prose(today).includes(DICTIONARIES.es["saga.nothingYet"]));
    assert.equal(tell([], { today: 1 }).length, 1);
  });

  test("names of places keep their article once", () => {
    assert.equal(thing("kitchen", "La cocina"), "la cocina");
    assert.equal(thing("kitchen", "Cocina"), "la cocina");
    assert.equal(thing("tavern", "El Sapo Alegre"), "el Sapo Alegre");
    assert.equal(thing("house", "Casa de Mara"), "la casa de Mara");
  });
});

describe("what deserves attention", () => {
  test("news is weighed and has a place to look at", () => {
    assert.ok(weightOf({ type: "died" }) > weightOf({ type: "trade", founded: true }));
    assert.equal(weightOf({ type: "say", text: "hola" }), 0);
    assert.equal(weightOf({ type: "power", by: "player", ok: true }), 0);
    assert.ok(weightOf({ type: "eclipse", text: "El sol se apagó." }) > 0);
    const state = { citizens: new Map([["v1", {}]]), buildings: new Map([["b1", {}]]) };
    assert.deepEqual(placeOf({ type: "built", building: "b1", by: "v1" }, state), { building: "b1" });
    assert.deepEqual(placeOf({ type: "prayer", from: "v1" }, state), { citizen: "v1" });
    assert.equal(placeOf({ type: "law", text: "x" }, state), null);
  });

  test("people in trouble come with a remedy", () => {
    const fine = { alive: true, health: 1, mood: 0.6, needs: { food: 0.8, energy: 0.8, social: 0.8, purpose: 0.8 } };
    assert.equal(troubleOf(fine), null);
    assert.equal(troubleOf({ ...fine, alive: false, health: 0 }), null);
    assert.equal(troubleOf({ ...fine, needs: { ...fine.needs, food: 0.05 } }).remedy.power, "need");
    assert.equal(troubleOf({ ...fine, health: 0.2 }).urgency, 3);
    assert.equal(troubleOf({ ...fine, ill: true }).id, "sick");
  });

  test("model failures are explained in plain words", () => {
    setLanguage("es");
    const says = { auth: "key", credit: "credit", limit: "limit", rate_limit: "busy", missing: "missing", forbidden: "denied", timeout: "slow", network: "network", server: "server", garbage: "other" };
    for (const [kind, key] of Object.entries(says)) assert.equal(describeTrouble(kind), DICTIONARIES.es[`minds.trouble.${key}`], kind);
    assert.equal(mindsVerdict({ mode: "mock" }), "offline");
    assert.equal(mindsVerdict({ mode: "live", demo: true, models: [{ state: "ok" }] }), "offline");
    assert.equal(mindsVerdict({ mode: "live", models: [{ state: "paused" }, { state: "missing" }] }), "failing");
    assert.equal(mindsVerdict({ mode: "live", models: [{ state: "ok" }, { state: "missing" }] }), "live");
  });

  test("the log shows new kinds of events that carry text", () => {
    const state = { citizens: new Map(), nameOf, living: () => [], rival: null };
    const describer = createDescriber({ state, onPerson() {} });
    assert.equal(describer.inFeed({ type: "eclipse", text: "El sol se apagó." }), true);
    assert.equal(describer.inFeed({ type: "eclipse" }), false);
    assert.equal(describer.inFeed({ type: "task", label: "Comer", text: "x" }), false);
    assert.deepEqual(describer.parts({ type: "tale", texts: { es: "Nació Lía.", en: "Lía was born." } }), ["Nació Lía."]);
  });
});

test("every fixed text key used by the interface exists", () => {
  const files = readdirSync(ui).filter((name) => name.endsWith(".js"));
  const missing = [];
  for (const name of files) {
    const source = readFileSync(fileURLToPath(new URL(name, ui)), "utf8");
    for (const [, key] of source.matchAll(/\bt(?:List|Parts)?\((?:[^()"`]*\? )?"([\w.]+)"/g)) if (!(key in DICTIONARIES.es)) missing.push(`${name}: ${key}`);
  }
  assert.deepEqual(missing, []);
});

describe("how deeds are told", () => {
  const describer = () => createDescriber({ state: { citizens: new Map(), nameOf, living: () => [], rival: null }, onPerson() {} });

  test("arrivals, animals and losses read as sentences in both languages", () => {
    setLanguage("es");
    const { deed, deeds } = describer();
    assert.equal(deed("spawn_villager", { names: ["Amparo Arrieta"] }), "llegó Amparo Arrieta");
    assert.equal(deed("spawn_animal", { species: "chicken", count: 2 }), "llegaron 2 gallinas al valle");
    assert.equal(deed("spawn_animal", { species: "bear", count: 1 }), "llegó un oso al valle");
    assert.equal(deed("destroy", { target: "bear", count: 1 }), "del mundo se borró un oso");
    assert.equal(deed("plant", { node: "tree", count: 3 }), "aparecieron 3 árboles");
    const house = () => ({ ok: true, power: "build", params: { kind: "house" } });
    assert.deepEqual(deeds([house(), house(), house(), { ok: false, power: "build", params: { kind: "house" } }]), ["aparecieron 3 casas"]);
    setLanguage("en");
    assert.equal(deed("spawn_animal", { species: "wolf", count: 2 }), "2 wolves came to the valley");
    setLanguage("es");
  });

  test("the end of a whole village is told in the singular", () => {
    setLanguage("es");
    const { deed } = createDescriber({ state: { citizens: new Map(), nameOf: (id) => `N${id}`, living: () => ["v1"], rival: null }, onPerson() {} });
    const six = ["v2", "v3", "v4", "v5", "v6", "v7"];
    assert.equal(deed("kill", { citizen: "all" }, { affected: six }), "murió todo el pueblo");
    assert.equal(deed("kill", { citizen: six }, { affected: six }), "murieron Nv2, Nv3, Nv4 y 3 más");
  });

  test("setting something on fire is told as fire, by either god", () => {
    setLanguage("es");
    const { deed } = describer();
    const fire = { kind: "tavern", name: "Taberna de Simón", fire: true, count: 1 };
    assert.equal(deed("destroy", fire), "prendiste fuego la taberna de Simón");
    assert.equal(deed("destroy", fire, { by: "rival" }), "prendió fuego la taberna de Simón");
    const text = prose(tell([at("power", 3, 9, { power: "destroy", by: "player", ok: true, params: fire, affected: ["b1"] })])[0]);
    assert.match(text, /prendiste fuego la taberna de Simón/);
    assert.doesNotMatch(text, /del mundo/);
  });

  test("names are joined to what they name", () => {
    setLanguage("es");
    assert.equal(thing("farm", "Campo de Nicanor"), "el campo de Nicanor");
    assert.equal(thing("statue", "Senquer, el favorito"), "la estatua «Senquer, el favorito»");
  });

  test("a building lost to a meteor is told once, and each season of the day is kept", () => {
    setLanguage("es");
    const [chapter] = tell([
      at("power", 3, 8, { power: "season", by: "player", ok: true, params: { season: "winter" } }), at("power", 3, 9, { power: "season", by: "player", ok: true, params: { season: "summer" } }),
      at("tale", 3, 10, { kind: "meteor", texts: { es: "Una roca de fuego cayó del cielo. No quedó nada en pie: la taberna de Simón.", en: "" } }), at("destroyed", 3, 10, { building: "b1", kind: "tavern", name: "Taberna de Simón" }),
    ]);
    const text = prose(chapter);
    assert.equal(text.match(/taberna de Simón/g).length, 1);
    assert.match(text, /trajiste el invierno y trajiste el verano/);
  });
});

test("greetings in passing stay out of the conversation", async () => {
  const past = [{ type: "say", from: "v1", to: "player", text: "¡Buenas!", greeting: true }, { type: "say", from: "v1", to: "player", text: "Te esperaba." }];
  const conversations = createConversations({ state: { citizens: new Map(), nameOf }, net: { history: async () => ({ events: past.map((data) => ({ data })) }) }, explain: String });
  conversations.event({ type: "say", from: "v1", to: "player", text: "¡Ey! ¿Todo bien?", greeting: true });
  assert.equal(conversations.threadOf("v1").lines.length, 0);
  await conversations.recall("v1");
  assert.deepEqual(conversations.threadOf("v1").lines.map((line) => line.text), ["Te esperaba."]);
});
