import { SPECIES_WORDS, BUILDING_WORDS, ITEM_WORDS, NEED_WORDS, findWords, fold, isPlural, numberBefore } from "./lexicon.js";
import { DECIR, LAW, OMEN, SUPERLATIVES, SUSURRO, W, LAKE, NAMING, defaultWild, isGroup, takePlace, targetsOf, xy } from "./grammar.js";
import { isPleaForLife } from "./intent.js";
import { compassPoint, landmark, livingCitizens } from "./resolve.js";
import { suited } from "../sim/fate/bonds.js";

const ASKING = /^[\s¿]*(?:cuant[oa]s?|quien(?:es)?|que (?:hora|dia|puedo|podes|hay|pasa|paso|esta pasando|estan|hace|onda)|donde|como (?:esta|estan|anda|andan|va|se llama)|por que|cual(?:es)?|how (?:many|much|is|are)|who|what(?:'?s)?|where|why|which)(?![a-z])/;
const UNDYING = W("(?:nadie|ningun[oa]?|no one|nobody) (?:mas )?(?:se )?(?:muer\\w*|muri\\w*|dies?)|no (?:se )?(?:muer\\w*|mueran?)(?: (?:nadie|mas))?|(?:sean?|hac\\w*|make) (?:\\S+ ){0,2}(?:inmortal(?:es)?|invencibles?|immortal|invincible)|inmortal(?:es|idad)?|immortality");
const PLEA = W("ayud(?:a|alo|ala|alos|alas|ame)|salv(?:a|alo|ala|alos|alas)|cuid(?:a|alo|ala|alos|alas)|mim(?:a|alo|ala|alos|alas)|help (?:them|him|her|everyone|us)|save (?:them|him|her|everyone|us)|take care of");
const PEACE = W("paz|armonia|se amiguen|tregua|peace|harmony|truce");
const WAR = W("guerra|batalla|rebelion|revolucion|guerra civil|war|battle|riot|revolution");
const PRAYER = W("rec(?:en|e|ar|enle)|rez(?:ar|a|ame)|or(?:en|ar)|pray\\w*");
const NOT = W("no|dejen? de|deje de|sin|basta de|nadie|stop|don't|dont|never|nobody|no one");
const WEDDING = W("(?:se )?cas(?:en|ar|arse|alos|amientos?)|parejas?|se enamoren|marry|couples?|fall in love");
const CHEAT = W("engan(?:e|a|ar)|(?:meta|ponga|pone|mete)(?:le)? los cuernos|cuernos|cheats? on|cheat|be unfaithful");
const LIVE_TOGETHER = W("viv(?:an|ir) juntos|misma casa|convivan|live together|same house|move in together");
const HARM = W("(?:se )?(?:lastim\\w*|tropiec\\w*|golpe[ea]\\w*|caig\\w*)|get(?:s)? hurt|hurt|injure\\w*|trip");
const SCARE = W("asust(?:a|alo|ala|alos|alas|ar)|aterroriz\\w*|meteles? miedo|scare (?:them|him|her|everyone)|terrify\\w*");
const PLEASURE = W("asado|cerveza|birras?|vino|fernet|mate|tortas?|helados?|chocolate|pizzas?|empanadas?|beer|wine|cake|ice cream|barbecue|bbq");
const RICHES = W("plata|dinero|guita|oro|monedas?|diamantes?|joyas?|regalos?|money|gold|coins?|gifts?|presents?|jewels?");
const GRANTS = W("d(?:a|ale|ales|ame|ar|arle)|regal\\w*|quiero|haya|mand\\w*|tra\\w*|pon\\w*|give|bring|send|get|free|for");
const LEAVING = W("se (?:vaya|vayan|vaia|marche|marchen|mude|muden) (?:del pueblo|lejos|para siempre)|se (?:vaya|vayan|marche|marchen)$|leave (?:the )?(?:village|town|forever)|go away");
const CHILDREN = W("nen[ea]s?|nenit[oa]s?|chic[oa]s|chiquilin(?:es)?|pib[ea]s?|gurises|nin[oa]s?|kids?|children");
const ELDERS = W("ancian[oa]s?|viejit[oa]s?|abuel[oa]s?|elders?|old (?:men|women|people)|grandparents?");
const BRING = W("cre\\w*|hac\\w*|pon\\w*|tra\\w*|mand\\w*|quiero|haya|agreg\\w*|necesito|make|create|bring|send|add|want|spawn");
const REMOVE = W("sac(?:a|ar|ame|alo|ala)|quit(?:a|ar|ame|alo|ala)|elimin\\w*|borr(?!ach)\\w*|desaparec\\w*|desaparezc\\w*|remove|delete|get rid of|erase");
const PROWLING = W("rondando|merodea\\w*|acechando|al acecho|se acercan?|nos ataca\\w*|nos comen?|atacando|prowling|lurking|attacking|coming for us");
const COMING = W("vengan?|vuelvan?|atac\\w*|ataq\\w*|maten?|coman?|entren?|se acerquen?|lastimen?|come|attack|kill|eat|hurt");
const DRIVE_OFF = W("alej\\w*|ahuyent\\w*|espant\\w*|ech\\w* a|cuidanos de|protegenos de|drive\\w*|scare\\w* (?:off|away)|chase\\w*|keep \\w+ (?:\\w+ )?away|protect us from");
const FEVERISH = W("(?:arde|ardiendo|vuela|volando) (?:de|en) fiebre|(?:tiene|tienen|esta con|estan con) (?:mucha )?fiebre|(?:esta|estan) (?:muy )?enferm[oa]s?|burning up|(?:has|have) a fever|(?:is|are) (?:very )?(?:sick|ill)");
const SUMMON = W("mand\\w*|tra(?:e|e|iga|eme)\\w*|solt\\w*|send|bring|release|summon|que (?:tenga|se enferme)\\w*|si|cuando|if|when");
const REPAIR = W("repar\\w*|arregl\\w*|reconstru\\w*|restaur\\w*|repair\\w*|fix\\w*|rebuild\\w*|restore\\w*");
const SPEAK = /(?<![a-z])(?:diga|digan|grite|griten|say|says|shout|yell)(?![a-z])\s*(?:que\s+|that\s+)?/;
const PRESENCE = W("(?:sepan|sepa|se enteren) (?:que )?(?:existo|estoy|soy)\\w*|know (?:that )?i (?:exist|am)");
const EXTINCT = W("(?:que )?(?:se )?(?:termin|acab|extin)\\w* (?:con )?(?:los|las|the)");
const HELP_THEM = W("(?:l[oa]s?|le) ayud(?:e|en)|ayud(?:e|en) a|help (?:him|her|them)");

const first = (c) => c.name.split(" ")[0];
const en = (ctx) => ctx.language === "en";
const say = (es, english) => ({ actions: [], quiet: true, note: ["plain", { es, en: english }] });

const WANTED = [
  [/mas (?:viej|ancian)|oldest/, (c) => ` (${c.age})`], [/mas (?:joven|chic)|youngest/, (c) => ` (${c.age})`],
];
const IS_THERE = /^\W*(?:hay|quedan?|(?:are|is) there|there (?:are|is))(?![a-z])/;
const SPECIES_NAMES = { sheep: ["ovejas", "sheep"], deer: ["ciervos", "deer"], chicken: ["gallinas", "chickens"], wolf: ["lobos", "wolves"], bear: ["osos", "bears"], fish: ["peces", "fish"] };

function questions(ctx) {
  const { masked, sim, people } = ctx;
  const there = IS_THERE.test(masked) && !PROWLING.test(masked) && (findWords(SPECIES_WORDS, masked).length || findWords(BUILDING_WORDS, masked).length);
  if (!ASKING.test(masked) && !there) return null;
  const living = livingCitizens(sim);
  if (there || /cuant|how (?:many|much)/.test(masked)) {
    const species = findWords(SPECIES_WORDS, masked)[0]?.id;
    if (species) {
      const n = species === "fish" ? Math.round(sim.wildlife.fish) : sim.wildlife.animals.filter((a) => a.kind === species).length;
      return say(`Hay ${n} ${SPECIES_NAMES[species][0]}.`, `There are ${n} ${SPECIES_NAMES[species][1]}.`);
    }
    const building = findWords(BUILDING_WORDS, masked)[0];
    if (building) {
      const n = [...sim.world.buildings.values()].filter((b) => b.kind === building.id && b.status === "done").length;
      return say(`Hay ${n} («${building.word}»).`, `There are ${n} ("${building.word}").`);
    }
    const item = findWords(ITEM_WORDS, masked)[0];
    if (item) return say(`En el almacén hay ${Math.round(sim.stock.get(item.id))} («${item.word}»), y comida para ${Math.floor(sim.economy.foodDays)} días.`, `The storehouse holds ${Math.round(sim.stock.get(item.id))} ("${item.word}"), and food for ${Math.floor(sim.economy.foodDays)} days.`);
    return say(`Viven ${living.length} personas acá, y ya enterraron a ${sim.citizens.length - living.length}.`, `${living.length} people live here, and ${sim.citizens.length - living.length} have been buried.`);
  }
  for (const [pattern, score] of SUPERLATIVES) {
    if (!pattern.test(masked) || !living.length) continue;
    const best = [...living].sort((a, b) => score(a) - score(b))[0];
    const extra = WANTED.find(([wanted]) => wanted.test(masked))?.[1](best) ?? "";
    return say(`${best.name}${extra}.`, `${best.name}${extra}.`);
  }
  const who = people[0]?.citizen ?? null;
  if (who) {
    const doing = who.alive === false ? null : who.sleeping ? ["durmiendo", "sleeping"] : who.task?.label ? [who.task.label, who.task.label] : null;
    if (who.alive === false) return say(`${first(who)} murió. Podés pedirme «reviví a ${first(who)}».`, `${first(who)} is dead. You can ask "revive ${first(who)}".`);
    const mood = who.mood > 0.65 ? ["de buen ánimo", "in good spirits"] : who.mood > 0.4 ? ["más o menos", "so-so"] : ["muy mal de ánimo", "very low"];
    return say(`${first(who)} está ${mood[0]}${who.needs.food < 0.3 ? ", con hambre" : ""}${who.illness ? ", con fiebre" : ""}${doing ? ` (${doing[0]})` : ""}. Tocá su nombre en el pueblo para verlo de cerca y hablarle.`, `${first(who)} is ${mood[1]}${who.needs.food < 0.3 ? ", hungry" : ""}${who.illness ? ", feverish" : ""}${doing ? ` (${doing[1]})` : ""}. Select them in the village to look closer and talk.`);
  }
  if (/puedo|podes|can i|can you|help/.test(masked)) return { actions: [], quiet: true, note: ["abilities"] };
  if (/pasa|paso|onda|going on|happening|up(?![a-z])/.test(masked)) {
    const fires = [...sim.world.buildings.values()].filter((b) => b.fire > 0).length;
    const hungry = living.filter((c) => c.needs.food < 0.25).length;
    const ill = living.filter((c) => c.illness).length;
    return say(
      `Es el día ${sim.day}. ${living.length} vivos, comida para ${Math.floor(sim.economy.foodDays)} días${hungry ? `, ${hungry} con hambre` : ""}${ill ? `, ${ill} con fiebre` : ""}${fires ? `, ${fires} incendio${fires > 1 ? "s" : ""}` : ""}. La crónica cuenta el resto.`,
      `It is day ${sim.day}. ${living.length} alive, food for ${Math.floor(sim.economy.foodDays)} days${hungry ? `, ${hungry} hungry` : ""}${ill ? `, ${ill} feverish` : ""}${fires ? `, ${fires} on fire` : ""}. The chronicle tells the rest.`,
    );
  }
  return null;
}

function mercies(ctx) {
  const { masked, sim } = ctx;
  const target = () => targetsOf(ctx) ?? { ref: "all" };
  const beast = findWords(SPECIES_WORDS, masked).find(({ id }) => id === "wolf" || id === "bear");
  if (beast && (ctx.stance === "spared" ? COMING.test(masked) : (PROWLING.test(masked) || DRIVE_OFF.test(masked)) && !SUMMON.test(masked))) return [{ power: "destroy", target: beast.id }];
  if (FEVERISH.test(masked) && !SUMMON.test(masked)) return [{ power: "heal", citizen: target().ref }];
  if (isPleaForLife(ctx) || (ctx.stance !== "question" && UNDYING.test(masked) && !findWords(SPECIES_WORDS, masked).length)) {
    const ref = ctx.people.length ? target().ref : "all";
    return { actions: [{ power: "heal", citizen: ref }], note: ["mortal"], later: [{ when: { kind: "death", ...(typeof ref === "string" && ref !== "all" && { who: ref }) }, every: true, order: en(ctx) ? "revive them" : "revivilo", condition: en(ctx) ? "whenever someone dies" : "cada vez que alguien muera" }] };
  }
  if (REPAIR.test(masked) && !ctx.people.length) return [{ power: "finish_building", building: findWords(BUILDING_WORDS, masked).length && !isPlural(findWords(BUILDING_WORDS, masked)[0].word) ? findWords(BUILDING_WORDS, masked)[0].id : "all" }];
  if (PLEA.test(masked) && !HELP_THEM.test(masked) && !findWords(BUILDING_WORDS, masked).length) {
    const ref = target().ref;
    return [{ power: "heal", citizen: ref }, ...(ref === "all" && sim.economy.foodDays < 3 ? [{ power: "stock", item: "meal", amount: 25 }] : [])];
  }
  if (PEACE.test(masked) && !ctx.people.length) return [{ power: "bond", a: "all", b: "all", amount: 0.5 }, { power: "need", citizen: "all", need: "mood", amount: 0.3 }];
  if (/(?<![a-z])(?:no haya|basta de|se (?:termine|acabe)n?(?: con)?|end|no more)(?![a-z])/.test(masked) && !ctx.people.length) {
    const need = findWords(NEED_WORDS, masked)[0];
    if (need) return [{ power: "need", citizen: "all", need: need.id, amount: 1 }];
  }
  return null;
}

function strife(ctx) {
  const { masked, sim, memory } = ctx;
  const ids = [...new Set(ctx.people.map((p) => p.citizen.id))];
  if (WAR.test(masked) && !NOT.test(masked)) {
    if (ids.length >= 2) return [{ power: "bond", a: ids[0], b: ids[1], amount: -1.4, fight: true }];
    const [one, two] = [...livingCitizens(sim)].sort((a, b) => b.temper.brave - a.temper.brave);
    if (!two) return null;
    return { actions: [{ power: "bond", a: "all", b: "all", amount: -0.7 }, { power: "bond", a: one.id, b: two.id, amount: -1, fight: true }], note: ["war", { a: first(one), b: first(two) }] };
  }
  if (CHEAT.test(masked) && ids.length) {
    const cheater = sim.citizen(ids[0]);
    const betrayed = sim.citizen(ids[1] ?? cheater.partnerId);
    const lover = livingCitizens(sim).filter((c) => c !== cheater && c !== betrayed && suited(cheater, c)).sort((a, b) => (cheater.relations[b.id]?.affinity ?? 0) - (cheater.relations[a.id]?.affinity ?? 0))[0];
    if (lover) return { actions: [{ power: "bond", a: cheater.id, b: lover.id, amount: 1.4, love: true }, ...(betrayed ? [{ power: "bond", a: betrayed.id, b: cheater.id, amount: -0.9 }] : [])], note: ["affair", { a: first(cheater), b: first(lover) }] };
  }
  if (SCARE.test(masked)) {
    if (ids.length === 1 || ctx.selection.citizen && !isGroup(masked) && !/(?:los|las|them)(?![a-z])/.test(masked)) return [{ power: "whisper", citizen: ids[0] ?? ctx.selection.citizen.id, text: en(ctx) ? "Behind you." : "Atrás tuyo." }, { power: "need", citizen: ids[0] ?? ctx.selection.citizen.id, need: "mood", amount: -0.4 }];
    return [{ power: "weather", weather: "storm", hours: 5 }, { power: "lightning", ...xy({ x: sim.world.center.x + 7, y: sim.world.center.y + 5 }) }, { power: "omen", text: en(ctx) ? "Run." : "Corran." }];
  }
  if (HARM.test(masked) && (ids.length || ctx.selection.citizen || typeof memory.people === "string") && !findWords(BUILDING_WORDS, masked).length) return [{ power: "need", citizen: ids[0] ?? ctx.selection.citizen?.id ?? memory.people, need: "all", amount: -0.5 }];
  return null;
}

function unions(ctx) {
  const { masked, sim } = ctx;
  const ids = [...new Set(ctx.people.map((p) => p.citizen.id))];
  if (LIVE_TOGETHER.test(masked) && ids.length >= 2) {
    const home = sim.world.buildings.get(sim.citizen(ids[0]).homeId);
    return [{ power: "bond", a: ids[0], b: ids[1], amount: 1.4, love: true }, ...(home ? [{ power: "move", citizen: ids[1], ...xy(home.door ?? home) }] : [])];
  }
  if (WEDDING.test(masked) && !ids.length && isGroup(masked) && !NOT.test(masked)) {
    const single = livingCitizens(sim).filter((c) => !c.partnerId && !c.cradle);
    const pairs = [];
    while (single.length > 1) {
      const a = single.shift();
      const score = (b) => (suited(a, b) ? 1 : 0) * 2 + (a.look.gender !== b.look.gender ? 1 : 0) + (a.relations[b.id]?.affinity ?? 0);
      const b = single.filter((c) => suited(a, c)).sort((p, q) => score(q) - score(p))[0];
      if (!b) continue;
      single.splice(single.indexOf(b), 1);
      pairs.push({ power: "bond", a: a.id, b: b.id, amount: 1.4, love: true });
    }
    if (pairs.length) return pairs;
  }
  if (LEAVING.test(masked) && (ids.length || ctx.memory.people)) {
    const far = compassPoint(sim, "north");
    return [targetsOf(ctx).ref].flat().map((citizen) => ({ power: "move", citizen, ...xy(far) }));
  }
  return null;
}

function devotions(ctx) {
  const { masked, original } = ctx;
  if (PRAYER.test(masked) && !W("ley|law|castig\\w*|punish\\w*|que no|a los|who").test(masked)) return each(ctx, NOT.test(masked) ? "relax" : "pray");
  if (PRESENCE.test(masked)) return [{ power: "omen", text: en(ctx) ? "I exist, and I am watching you." : "Existo, y los estoy mirando." }];
  const speaking = ctx.people.length && SPEAK.exec(masked);
  if (speaking) {
    const words = (ctx.quotes[0] ?? original.slice(speaking.index + speaking[0].length)).replace(/^["'«“\s]+|["'»”\s]+$/g, "");
    const speaker = ctx.people.find((p) => p.end <= speaking.index)?.citizen;
    const listener = speaker && (ctx.people.find((p) => p.citizen !== speaker)?.citizen.id);
    if (speaker && words) return [{ power: "command", citizen: speaker.id, action: { action: "talk", text: words.charAt(0).toUpperCase() + words.slice(1), ...(listener && { to: listener }) } }];
  }
  if (HELP_THEM.test(masked) && ctx.people.length === 1 && ctx.memory.people) return [{ power: "command", citizen: ctx.people[0].citizen.id, action: { action: "gather", item: "wood" } }];
  return null;
}
const each = (ctx, action) => {
  const ref = ctx.people.length || ctx.selection.citizen && !isGroup(ctx.masked) && !/en(?![a-z])/.test(ctx.masked) ? targetsOf(ctx).ref : "all";
  return [{ power: "command", citizen: ref, action: { action } }];
};

function gifts(ctx) {
  const { masked } = ctx;
  if (findWords(ITEM_WORDS, masked).length || !GRANTS.test(masked)) return null;
  const who = ctx.people.length || isGroup(masked) || ctx.selection.citizen ? targetsOf(ctx)?.ref ?? "all" : "all";
  if (PLEASURE.test(masked)) return { actions: [{ power: "stock", item: "meal", amount: 20 }, { power: "command", citizen: who, action: { action: "celebrate" } }], note: ["feast", { word: masked.match(PLEASURE)[0] }] };
  if (RICHES.test(masked)) return { actions: [{ power: "give", citizen: who, item: "meal", amount: 3 }, { power: "need", citizen: who, need: "mood", amount: 0.5 }], note: ["riches", { word: masked.match(RICHES)[0] }] };
  return null;
}

function ages(ctx) {
  const { masked, sim, original } = ctx;
  const guest = original.match(/^(?:.*\s)?(?:tra[eé](?:me)?|invit[aá]|bring(?: me)?|invite)\s+(?:a\s+)?(?:(?:mi|la|el|un|una|my|the|a)\s+)?(?:\p{Ll}+\s+)?(\p{Lu}\p{L}+)\s*$/u)?.[1];
  if (guest && !ctx.people.length && !findWords(SPECIES_WORDS, fold(guest)).length) return [{ power: "spawn_villager", name: guest }];
  const young = CHILDREN.exec(masked);
  const old = ELDERS.exec(masked);
  const found = young ?? old;
  if (!found || !BRING.test(masked) || NAMING.test(masked) || ctx.people.length || /(?<![a-z])(?:a los|a las|los|las|the|al|a) $/.test(masked.slice(0, found.index))) return null;
  const n = numberBefore(masked, found.index);
  const count = Math.min(12, Math.max(1, Math.round(n ?? (isPlural(found[0]) ? 3 : 1))));
  return [{ power: "spawn_villager", count, age: young ? 8 : 68, ...xy(takePlace(ctx).point) }];
}

function removals(ctx) {
  const { masked, sim } = ctx;
  if (LAKE.test(masked) && REMOVE.test(masked) && !findWords(SPECIES_WORDS, masked).length && !findWords(BUILDING_WORDS, masked).length) return [{ power: "terraform", mode: "land", radius: 10, ...xy(landmark(sim, "lake") ?? defaultWild(sim)) }];
  const species = findWords(SPECIES_WORDS, masked)[0];
  if (species && EXTINCT.test(masked.slice(0, species.index))) return [{ power: "destroy", target: species.id }];
  return null;
}

const quietly = (reader) => (ctx) => ([SUSURRO, DECIR, OMEN, LAW].some((r) => r.test(ctx.masked)) ? null : reader(ctx));

export const WISHES = [questions, ...[mercies, strife, unions, devotions, gifts, ages, removals].map(quietly)];

const WONDERS = [
  ["townhall", "castillos?|palacios?|fortalezas?|bancos?|comisaria|carcel|prision|embajada|castles?|palaces?|fortress|bank|prison|jail"],
  ["school", "bibliotecas?|museos?|teatros?|academia|laboratorio|librar(?:y|ies)|museums?|theat(?:er|re)|academy|lab"],
  ["tavern", "pizzerias?|restaurantes?|restoranes?|cafes?|cafeterias?|hoteles?|hotel|discotecas?|boliches?|casinos?|parrillas?|heladeria|cerveceria|cine|pizza place|pizzeria|restaurants?|coffee shop|night ?club|cinema"],
  ["market", "shoppings?|supermercados?|tiendas?|kioscos?|farmacias?|negocios?|mall|supermarket|shops?|stores?|pharmacy"],
  ["house", "hospital(?:es)?|clinicas?|mansion(?:es)?|edificios?|departamentos?|rascacielos|hospitals?|clinic|mansions?|apartments?|skyscrapers?"],
  ["garden", "estadios?|canchas?|zoologico|cementerio|piscinas?|piletas?|playground|stadiums?|zoo|cemetery|pool"],
  ["watchtower", "faros?|rascacielo|lighthouses?"],
  ["statue", "piramides?|obelisco|coliseo|arco del triunfo|pyramids?|obelisk|colosseum"],
  ["church", "mezquitas?|sinagogas?|monasterios?|conventos?|mosques?|synagogues?|monastery"],
  ["workshop", "fabricas?|garages?|astillero|factory|factories|garage"],
].map(([kind, body]) => [kind, W(`(?:${body})(?: de (?!la |el |las |los |emilia)[a-z]+)?`)]);

export function wonders(ctx, rest) {
  return WONDERS.flatMap(([kind, pattern]) => {
    const hit = pattern.exec(rest);
    if (!hit || findWords(BUILDING_WORDS, hit[0]).length) return [];
    const word = ctx.original.slice(hit.index, hit.index + hit[0].length);
    return [{ kind, name: word.charAt(0).toUpperCase() + word.slice(1), word }];
  });
}
