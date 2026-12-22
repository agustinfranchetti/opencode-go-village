import { ANIMAL_KINDS } from "../shared/content.js";
import { NAMES } from "../sim/text.js";

const PLURALS = {
  es: { sheep: "ovejas", deer: "ciervos", chicken: "gallinas", wolf: "lobos", bear: "osos", fish: "peces" },
  en: { sheep: "sheep", deer: "deer", chicken: "chickens", wolf: "wolves", bear: "bears", fish: "fish" },
};
const FEMININE = new Set(["campfire", "house", "farm", "kitchen", "tavern", "school", "church", "watchtower", "statue"]);
const NODES = { es: { tree: ["un árbol", "árboles"], berry: ["un arbusto de bayas", "arbustos de bayas"], rock: ["una roca", "rocas"] }, en: { tree: ["a tree", "trees"], berry: ["a berry bush", "berry bushes"], rock: ["a rock", "rocks"] } };
const TERRAFORM = {
  es: { raise: "levanté la tierra", lower: "hundí la tierra", water: "abrí las aguas", land: "saqué tierra del agua", sand: "volví arena el suelo", fertile: "volví fértil la tierra", rock: "volví piedra el suelo" },
  en: { raise: "raised the earth", lower: "sank the earth", water: "opened the waters", land: "drew land from the water", sand: "turned the ground to sand", fertile: "made the earth fertile", rock: "turned the ground to stone" },
};
const NEED_LINES = {
  es: { food: ["llené la panza", "hice pasar hambre"], energy: ["devolví las fuerzas", "quité las fuerzas"], social: ["di compañía", "hice sentir soledad"], purpose: ["di propósito", "quité el propósito"], mood: ["alegré el corazón", "entristecí el corazón"], health: ["devolví la salud", "mandé la fiebre"], all: ["colmé de todo", "maldije el cuerpo"] },
  en: { food: ["filled the belly", "brought hunger"], energy: ["gave back strength", "took away strength"], social: ["gave company", "brought loneliness"], purpose: ["gave purpose", "took away purpose"], mood: ["gladdened the heart", "saddened the heart"], health: ["restored the health", "cursed with fever the body"], all: ["filled every need", "cursed the body"] },
};

const lang = (language) => (language === "en" ? "en" : "es");

function joinNames(names, language) {
  if (names.length <= 1) return names[0] ?? "";
  const last = names[names.length - 1];
  return `${names.slice(0, -1).join(", ")} ${lang(language) === "en" ? "and" : /^h?i/i.test(last) ? "e" : "y"} ${last}`;
}

export function whoIs(sim, ref, language) {
  const en = lang(language) === "en";
  if (ref === "all") return en ? "everyone" : "todos";
  if (Array.isArray(ref)) return ref.length > 4 ? (en ? `${ref.length} villagers` : `${ref.length} aldeanos`) : joinNames(ref.map((id) => whoIs(sim, id, language)), language);
  return sim.citizens.find((c) => c.id === ref)?.name.split(" ")[0] ?? (en ? "someone" : "alguien");
}

export function buildingLabel(kind, language, name) {
  const l = lang(language);
  if (name) return name;
  const word = NAMES[l].buildings[kind] ?? kind;
  if (l === "en") return `${/^[aeiou]/.test(word) ? "an" : "a"} ${word}`;
  return `${FEMININE.has(kind) ? "una" : "un"} ${word}`;
}

const pluralOf = {
  es: (word) => word.replace(/^\S+/, (noun) => (/[aeo]$/.test(noun) ? `${noun}s` : `${noun.replace(/[íéóá](?=\p{L}$)/u, (vowel) => ({ í: "i", é: "e", ó: "o", á: "a" })[vowel])}es`)),
  en: (word) => `${word}${/ch$/.test(word) ? "es" : "s"}`,
};

export function buildingsLabel(kind, count, language) {
  const l = lang(language);
  return count === 1 ? buildingLabel(kind, l) : `${count} ${pluralOf[l](NAMES[l].buildings[kind] ?? kind)}`;
}

export const nodesLabel = (kind, count, language) => (count === 1 ? NODES[lang(language)][kind][0] : `${count > 1 ? `${count} ` : ""}${NODES[lang(language)][kind][1]}`);

export function animalLabel(kind, count, language) {
  const l = lang(language);
  if (count === 1 && ANIMAL_KINDS[kind]) return l === "en" ? `a ${kind}` : `${kind === "sheep" || kind === "chicken" ? "una" : "un"} ${NAMES.es.animals[kind]}`;
  return `${count} ${PLURALS[l][kind] ?? kind}`;
}

const LINES = {
  es: {
    spawn_animal: (p) => `mandé ${animalLabel(p.species, p.count, "es")}`,
    spawn_villager: (p) => (p.parents ? `les di ${p.count > 1 ? `${p.count} hijos` : "un hijo"} a ${joinNames(p.parents.map((n) => n.split(" ")[0]), "es")}` : `traje al mundo a ${joinNames(p.names ?? [p.name], "es")}`),
    plant: (p) => `hice brotar ${p.count === 1 ? NODES.es[p.node][0] : `${p.count} ${NODES.es[p.node][1]}`}`,
    terraform: (p) => TERRAFORM.es[p.mode],
    build: (p) => `levanté ${buildingLabel(p.kind, "es", p.name)}`,
    finish_building: (p) => (p.building === "all" ? "terminé todas las obras" : `terminé ${buildingLabel(p.kind, "es", p.name)}`),
    destroy: (p, r) => (r.names ? `maté a ${joinNames(r.names, "es")}` : p.kind ? `${p.fire ? "prendí fuego a" : "destruí"} ${p.count > 1 ? `${p.count} edificios` : buildingLabel(p.kind, "es", p.name)}` : PLURALS.es[p.target] ? `${ANIMAL_KINDS[p.target]?.predator ? "eché a" : "borré"} ${animalLabel(p.target, p.count, "es")}` : `borré ${p.count} ${NODES.es[p.target]?.[1] ?? "cosas"}`),
    lightning: (p, r, s) => (r.hitCitizens?.length ? `descargué un rayo sobre ${whoIs(s, r.hitCitizens, "es")}` : r.burned ? `descargué un rayo y ardieron ${r.burned} plantas` : "descargué un rayo"),
    meteor: (p, r) => `arrojé un meteorito${r.killed?.length ? ` y murieron ${r.killed.length}` : ""}`,
    weather: (p) => ({ clear: "despejé el cielo", cloudy: "cubrí el cielo de nubes", rain: "traje lluvia", storm: "desaté una tormenta", snow: "hice nevar", fog: "bajé la niebla" })[p.weather],
    time: (p) => `moví el sol hasta las ${Math.floor(p.hour)}`,
    season: (p) => `traje ${{ spring: "la primavera", summer: "el verano", autumn: "el otoño", winter: "el invierno" }[p.season]}`,
    stock: (p) => (p.amount > 0 ? `puse ${p.amount} de ${NAMES.es.items[p.item]} en el almacén` : `saqué ${-p.amount} de ${NAMES.es.items[p.item]} del almacén`),
    give: (p, r, s) => (p.amount > 0 ? `le di ${p.amount} de ${NAMES.es.items[p.item]} a ${whoIs(s, p.citizen, "es")}` : `le quité ${NAMES.es.items[p.item]} a ${whoIs(s, p.citizen, "es")}`),
    need: (p, r, s) => `le ${NEED_LINES.es[p.need][p.amount > 0 ? 0 : 1]} a ${whoIs(s, p.citizen, "es")}`,
    heal: (p, r, s) => `curé a ${whoIs(s, p.citizen, "es")}`,
    kill: (p) => `maté a ${joinNames(p.names ?? [], "es")}`,
    revive: (p) => `traje de la muerte a ${joinNames(p.names ?? [], "es")}`,
    move: (p, r, s) => `moví a ${whoIs(s, p.citizen, "es")}`,
    whisper: (p, r, s) => `le susurré a ${whoIs(s, p.citizen, "es")}`,
    command: (p, r, s) => `le di una orden a ${whoIs(s, r.affected?.length > 1 ? r.affected : r.affected?.[0] ?? p.citizen, "es")}`,
    bond: (p, r, s) => (p.a === "all" || p.b === "all" ? (p.amount > 0 ? "acerqué los corazones del pueblo" : "sembré rencor en el pueblo") : `${p.amount > 0 ? "acerqué" : "enfrenté"} a ${whoIs(s, p.a, "es")} con ${whoIs(s, p.b, "es")}`),
    persona: (p, r, s) => `reescribí a ${whoIs(s, p.citizen, "es")}`,
    law: (p) => `dicté una ley: «${p.text}»`,
    repeal: (p) => (p.law === "all" ? "derogué todas las leyes" : `derogué una ley: «${p.text}»`),
    omen: () => "hablé desde el cielo",
  },
  en: {
    spawn_animal: (p) => `sent ${animalLabel(p.species, p.count, "en")}`,
    spawn_villager: (p) => (p.parents ? `gave ${p.count > 1 ? `${p.count} children` : "a child"} to ${joinNames(p.parents.map((n) => n.split(" ")[0]), "en")}` : `brought ${joinNames(p.names ?? [p.name], "en")} into the world`),
    plant: (p) => `made ${p.count === 1 ? NODES.en[p.node][0] : `${p.count} ${NODES.en[p.node][1]}`} grow`,
    terraform: (p) => TERRAFORM.en[p.mode],
    build: (p) => `raised ${buildingLabel(p.kind, "en", p.name)}`,
    finish_building: (p) => (p.building === "all" ? "finished every building site" : `finished ${buildingLabel(p.kind, "en", p.name)}`),
    destroy: (p, r) => (r.names ? `killed ${joinNames(r.names, "en")}` : p.kind ? `${p.fire ? "set fire to" : "destroyed"} ${p.count > 1 ? `${p.count} buildings` : buildingLabel(p.kind, "en", p.name)}` : PLURALS.en[p.target] ? `${ANIMAL_KINDS[p.target]?.predator ? "drove away" : "erased"} ${animalLabel(p.target, p.count, "en")}` : `erased ${p.count} ${NODES.en[p.target]?.[1] ?? "things"}`),
    lightning: (p, r, s) => (r.hitCitizens?.length ? `struck ${whoIs(s, r.hitCitizens, "en")} with lightning` : r.burned ? `hurled lightning and burned ${r.burned} plants` : "hurled lightning"),
    meteor: (p, r) => `hurled a meteor${r.killed?.length ? ` and ${r.killed.length} died` : ""}`,
    weather: (p) => ({ clear: "cleared the sky", cloudy: "covered the sky with clouds", rain: "brought rain", storm: "unleashed a storm", snow: "made it snow", fog: "lowered the fog" })[p.weather],
    time: (p) => `moved the sun to ${Math.floor(p.hour)}:00`,
    season: (p) => `brought ${p.season}`,
    stock: (p) => (p.amount > 0 ? `put ${p.amount} ${NAMES.en.items[p.item]} in the storehouse` : `took ${-p.amount} ${NAMES.en.items[p.item]} from the storehouse`),
    give: (p, r, s) => (p.amount > 0 ? `gave ${p.amount} ${NAMES.en.items[p.item]} to ${whoIs(s, p.citizen, "en")}` : `took ${NAMES.en.items[p.item]} from ${whoIs(s, p.citizen, "en")}`),
    need: (p, r, s) => `${NEED_LINES.en[p.need][p.amount > 0 ? 0 : 1]} ${/hunger|loneliness/.test(NEED_LINES.en[p.need][p.amount > 0 ? 0 : 1]) || (p.amount > 0 && ["energy", "social", "purpose"].includes(p.need)) ? "to" : /strength|purpose/.test(NEED_LINES.en[p.need][1]) && p.amount < 0 ? "from" : "of"} ${whoIs(s, p.citizen, "en")}`,
    heal: (p, r, s) => `healed ${whoIs(s, p.citizen, "en")}`,
    kill: (p) => `killed ${joinNames(p.names ?? [], "en")}`,
    revive: (p) => `brought ${joinNames(p.names ?? [], "en")} back from the dead`,
    move: (p, r, s) => `moved ${whoIs(s, p.citizen, "en")}`,
    whisper: (p, r, s) => `whispered to ${whoIs(s, p.citizen, "en")}`,
    command: (p, r, s) => `gave an order to ${whoIs(s, r.affected?.length > 1 ? r.affected : r.affected?.[0] ?? p.citizen, "en")}`,
    bond: (p, r, s) => (p.a === "all" || p.b === "all" ? (p.amount > 0 ? "drew the hearts of the village together" : "sowed bitterness in the village") : `${p.amount > 0 ? "drew together" : "set at odds"} ${whoIs(s, p.a, "en")} and ${whoIs(s, p.b, "en")}`),
    persona: (p, r, s) => `rewrote ${whoIs(s, p.citizen, "en")}`,
    law: (p) => `decreed a law: "${p.text}"`,
    repeal: (p) => (p.law === "all" ? "repealed every law" : `repealed a law: "${p.text}"`),
    omen: () => "spoke from the sky",
  },
};

const REASONS = {
  es: {
    unknown_citizen: "no conozco a esa persona", dead: "ya está entre los muertos", already_alive: "sigue con vida", no_dead: "no hay muertos que traer", missing_citizen: "no sé a quién",
    unknown_target: "no encuentro eso", nothing_there: "ahí no queda nada", no_site: "no hay lugar para eso", no_room: "no hay lugar", water: "ahí hay agua", no_sites: "no hay obras sin terminar",
    already_done: "ya estaba terminado", already_full: "ya no le falta nada", already_empty: "ya no le queda nada", already_healthy: "ya tiene buena salud", already_season: "ya es esa estación", already_law: "eso ya es ley",
    nothing_changed: "todo quedó igual", nothing_to_take: "no había nada que sacar", waters_full: "las aguas ya están llenas", no_laws: "no hay leyes", unknown_law: "esa ley no existe", same_citizen: "hacen falta dos personas",
    unknown_species: "ese animal no existe en este mundo", unknown_item: "eso no existe en este mundo", impossible: "su cuerpo no puede hacerlo ahora", unknown_action: "no entiendo esa orden", missing_text: "faltan las palabras",
    no_mana: "no me alcanza el poder", promised: "di mi palabra de no hacerlo", silenced: "me pusiste en silencio",
  },
  en: {
    unknown_citizen: "I do not know that person", dead: "they are already among the dead", already_alive: "they are still alive", no_dead: "there are no dead to bring back", missing_citizen: "I do not know who",
    unknown_target: "I cannot find that", nothing_there: "nothing is left there", no_site: "there is no place for it", no_room: "there is no room", water: "there is water there", no_sites: "no building site is waiting",
    already_done: "it was already finished", already_full: "they lack nothing", already_empty: "they have nothing left", already_healthy: "they are already in good health", already_season: "it is already that season", already_law: "that is already law",
    nothing_changed: "nothing changed", nothing_to_take: "there was nothing to take", waters_full: "the waters are already full", no_laws: "there are no laws", unknown_law: "that law does not exist", same_citizen: "it takes two people",
    unknown_species: "that animal does not exist in this world", unknown_item: "that does not exist in this world", impossible: "their body cannot do it now", unknown_action: "I do not understand that order", missing_text: "the words are missing",
    no_mana: "I lack the power", promised: "I gave my word not to", silenced: "you silenced me",
  },
};

export function describeDeed(sim, result, language) {
  const line = LINES[lang(language)][result.power];
  return result.ok && line ? line(result.params, result, sim) : null;
}

export function describeFailure(result, language) {
  return REASONS[lang(language)][result.error] ?? (lang(language) === "en" ? "it did not come to pass" : "no pudo ser");
}

export function sentence(parts, language) {
  const text = joinNames(parts.filter(Boolean), language);
  return text ? `${text.charAt(0).toUpperCase()}${text.slice(1)}.` : "";
}
