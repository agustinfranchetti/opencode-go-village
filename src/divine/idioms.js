import { ANIMAL_KINDS } from "../shared/content.js";
import { findWords, firstWord, numberBefore, BUILDING_WORDS, ITEM_WORDS, NEED_WORDS, NODE_WORDS, PLACE_WORDS, SPECIES_WORDS } from "./lexicon.js";
import { wantsNobodyLeft } from "./intent.js";
import { buildingCentre, landmark, livingCitizens, resolveBuilding } from "./resolve.js";
import { W, CREATE, defaultWild, each, isGroup, sizeOf, takePlace, targetsOf, xy } from "./grammar.js";

const QUAKE = W("terremotos?|sismo|temblor|que tiemble (?:la tierra|todo)|earthquakes?|quake");
const TORNADO = W("tornados?|huracan(?:es)?|ciclon(?:es)?|torbellino|hurricanes?|twisters?|cyclones?");
const TSUNAMI = W("tsunamis?|maremoto|ola gigante|tidal wave");
const ERUPTION = W("erupci\\w*|erupcion\\w*|lava|que explote (?:el|la) (?:volcan|montana)|erupt\\w*|eruption");
const DOOM = W("apocalipsis|fin del mundo|armagedon|juicio final|apocalypse|armageddon|doomsday|end of the world|ragnarok");
const PLAGUE = W("plagas?|pestes?|epidemias?|pandemias?|virus|enfermedad(?:es)?|enferm(?:a|ar|en|e|os|alo|ala|alos)|se enfermen?|gripe|fiebre|plagues?|disease|epidemic|pandemic|sick|sickness|ill|fever|flu");
const FAMINE = W("hambruna|que falte (?:la )?comida|que no haya comida|famine");
const DROUGHT = W("sequias?|drought");
const PRESENT = W("arma|armas|espadas?|escudos?|lanzas?|pistolas?|fusiles|weapons?|swords?|shields?|spears?|guns?");
const MUSIC = W("musica|cancion(?:es)?|canten|cante|cantar|musiquita|cumbia|tango|rock and roll|music|songs?|sing");
const SPLIT = W("separ(?:a|ar|alos|alas|en|e|ate|ense)|se separen?|divorci\\w*|(?:deje|dejen|dejar|abandone|corte con|corten|termine con) (?:a |de querer a )?§+|corten|se peleen y no vuelvan|break up|split up|divorce\\w*|leave §+");
const PREGNANT = W("embaraz\\w*|prenad\\w*|teng(?:a|an) (?:un |una |otro |otra |mas |muchos |\\w+ )?(?:hij[oa]s?|bebes?|nenes?|nenas?|criaturas?|mellizos|gemelos)|pregnant|(?:have|has) (?:a |another |\\w+ )?(?:baby|babies|child|children|kids?|twins)");
const TITLE = /(?<![a-z])(?<title>rey|reina|princes[ao]|emperador|emperatriz|alcalde(?:sa)?|intendente|lider|jef[ea]|president[ea]|capitan[a]?|sacerdot(?:e|isa)|papa|profeta|heroe|heroina|king|queen|prince(?:ss)?|emperor|mayor|leader|boss|chief|president|captain|priest(?:ess)?|prophet|hero(?:ine)?)(?![a-z])/;
const RENAMING = W("de nombre|el nombre|se llame|llam(?:ala|alo|ale|a)|rename\\w*|call (?:him|her)");
const CROWN = W("sea|nombr\\w*|coron\\w*|proclam\\w*|hac\\w*|hag\\w*|eleg\\w*|elij\\w*|convert\\w*|convier\\w*|make|crown\\w*|name|appoint|become|be|turn");
const DREAD = W("mied[oi]\\w*|tem(?:an|a|er|erle|erme)|respet\\w*|terror|panico|fear\\w*|afraid|scared|terrified|respect");
const IDLE = W("nadie (?:mas )?(?:trabaj|labur)\\w*|no (?:trabajen|laburen)|dejen de (?:trabajar|laburar)|(?:dia|feriado) (?:libre|de descanso)|feriado|descansen|no ?(?:one|body) works?|stop working|day off|holiday|take a break|rest");
const FOLLOW = W("sig(?:a|an|ue|uelo)|segui(?:lo|la)?|persig\\w*|acompan\\w*|follow|chase|accompany");
const NEGATIVE = W("no|sin|dejen de|pierdan|don't|do not|stop|without|lose");
const WORSHIP = W("me (?:ador\\w*|am[ea]n?|quier[ae]n?|rec[eo]n?|sigan|veneren|alaben|respeten)|cre[ae]n? en mi|tengan fe|recenme|adorenme|amenme|(?:love|worship|adore|praise|pray to|believe in|follow|respect) me|have faith");
const DREAM = W("suen[ea]n?|son(?:ar|ando)|suenos?|pesadillas?|dreams?|dreamt?|nightmares?");
const ASK = W("pregunt(?:a|ale|ales|ar|arle|enle)|ask");
const SIGN = W("senal(?:es)?|sign|milagro|milagros|miracle|miracles");
const REWARD = W("premi\\w*|recompens\\w*|felicit\\w*|reward\\w*|praise|congratulat\\w*");
const TO_BED = W("dorm(?:i|ilo|ila|ilos|ilas|ir|irlos)|adormec\\w*|a dormir|acost\\w*|put (?:\\S+ )?to (?:sleep|bed)|(?:go|goes) to (?:sleep|bed)");
const WAKE = W("despert(?:a|alo|ala|alos|alas|ar)|despiert\\w*|levantalos|wake(?: up)?|awaken");
const THRIVE = W("crezca\\w*|crecer|maduren?|den frutos?|buena cosecha|cosecha (?:abundante|enorme)|grow|harvest");
const FIELDS = W("cultivos?|plantas|campos?|huertas?|granjas?|trigo|cosechas?|crops?|fields?|wheat|harvest");
const EXPAND = W("(?:pueblo|aldea|village|town) (?:mas )?(?:grande|bigger|larger)|(?:agrand|expand|ampli|mejor)\\w* (?:el |la |the )?(?:pueblo|aldea|village|town)|(?:grow|improve) the (?:village|town)|(?:bigger|better) (?:village|town)|(?:pueblo|aldea) mejor|que (?:el pueblo|la aldea) (?:crezca|prospere|progrese)|let the (?:village|town) (?:grow|prosper)");
const PEAKS = W("montanas?|colinas?|cerros?|lomas?|mountains?|hills?");
const TAKE_OFF = W("sac(?:a|ar|ame|ala|alas)|quit(?:a|ar|ame|ala|alas)|elimin\\w*|borr(?!ach)\\w*|aplan\\w*|destru\\w*|volá|vola|remove|flatten|level|delete|destroy|get rid of");
const RIVER = W("rios?|arroyos?|canal(?:es)?|rivers?|streams?|creeks?");
const BRIDGE = W("puentes?|pasarela|bridges?");
const BOATS = W("barcos?|botes?|autos?|trenes?|tren|avion(?:es)?|boats?|ships?|cars?|trains?|planes?");
const ONLY = W("(?:solo|solamente|unicamente) (?:sobreviva|quede|viva)n?|(?:sobreviva|quede|viva)n? (?:solo|solamente|unicamente)|only §+ (?:survives?|lives?|remains?)|que no quede nadie (?:mas )?(?:menos|excepto|salvo)");
const EXCEPT = /(?<![a-z])(?:menos|excepto|salvo|except(?: for)?|but not|but)(?: (?:a|en|the|la|el|las|los))*\s+(?<spared>.+)$/;
const EVERYTHING = W("todo|todos|todas|everything|all|every");
const DROWN = W("inund\\w*|flood\\w*|anega\\w*|tap\\w* (?:todo )?(?:de|con) agua");
const RAZE = W("destru\\w*|destroy\\w*|romp\\w*|derrib\\w*|demol\\w*|quem\\w*|incendi\\w*|arras\\w*|burn\\w*|wreck|tear down|borr\\w*|elimin\\w*");
const TIE = W("amig[oa]s?|amistad|enamor\\w*|se lleve bien|quiera|friends?|befriend|love|odi\\w*|hate|enemig[oa]s?");
const STOP_TIME = W("paus(?:a|alo|ar|e)|(?:deten|par|fren|congel)\\w* (?:el |the )?(?:tiempo|juego|time|game)|pause|(?:stop|freeze) (?:the )?(?:time|game)");
const PACE = W("(?:aceler|apur|adelant)\\w* (?:el |the )?(?:tiempo|juego|time|game)|mas (?:rapido|lento)|(?:speed|slow)\\w* (?:up|down)|(?:ralentiz|enlentec)\\w*|camara lenta|faster|slower");
const RESTART = W("(?:empez|arranc|comenz|volve a empez)\\w* (?:de nuevo|de cero|otra vez|otra partida)|reinici\\w*|nueva partida|otro mundo|mundo nuevo|start over|new game|restart|new world|reset");
const SAVING = W("guard(?:a|ar) (?:la )?(?:partida|el juego|todo)|save (?:the )?(?:game|village)");
const UNDO = W("deshac(?:e|elo|er|eme)|(?:volve|anda) (?:para )?atras|me arrepenti|fue sin querer|undo|revert|take (?:it|that) back");
const PENDING = W("pendientes?|programad[oa]s?|scheduled|pending|standing orders");
const FORGET = W("cancel\\w*|olvid\\w*|borr\\w*|anul\\w*|forget|clear|drop");
const FAR_PEOPLE = W("vecinos del|otro pueblo|other village");

const named = (c) => c.name.split(" ")[0];
const people = (ctx) => [...new Set(ctx.people.map((p) => p.citizen.id))];
const told = (key, extra = {}) => ({ missing: key, final: true, ...extra });

function controls(ctx) {
  const { masked, pending } = ctx;
  if (PENDING.test(masked) && FORGET.test(masked)) return { actions: [], forget: true, note: ["forgotten"] };
  if (PENDING.test(masked)) return { actions: [], quiet: true, note: [pending.length ? "pending" : "nonePending", { list: pending.map((p) => `«${p.condition}: ${p.order}»`).join("; ") }] };
  if (UNDO.test(masked)) {
    if (ctx.previous?.noted?.length) return { actions: [], forget: ctx.previous.noted, note: ["dropped"] };
    const { actions, stuck } = undoing(ctx);
    if (!actions.length) return told("undo");
    return { actions, ...(stuck && { note: ["undoPart"] }) };
  }
  if (RESTART.test(masked)) return told("restart");
  if (SAVING.test(masked)) return told("saving");
  if (PACE.test(masked) && !ctx.people.length && !isGroup(masked)) return told("pace");
  if (STOP_TIME.test(masked)) return told("pause");
  return null;
}

export function undoing({ previous }) {
  const actions = [];
  let stuck = false;
  for (const { power, params = {}, affected = [], building, law } of (previous?.results ?? []).filter((r) => r.ok)) {
    const near = { x: params.x, y: params.y };
    const reverse = {
      build: () => building && [{ power: "destroy", target: building }],
      spawn_animal: () => affected.slice(0, 40).map((target) => ({ power: "destroy", target })),
      plant: () => [{ power: "destroy", target: params.node, ...near, radius: params.radius ?? 3 }],
      kill: () => affected.map((citizen) => ({ power: "revive", citizen })),
      lightning: () => affected.length && [{ power: "heal", citizen: affected }],
      revive: () => affected.map((citizen) => ({ power: "kill", citizen })),
      weather: () => [{ power: "weather", weather: "clear", hours: 8 }],
      law: () => (law ?? params.law) && [{ power: "repeal", law: law ?? params.law }],
      stock: () => [{ power: "stock", item: params.item, amount: -params.amount }],
      give: () => [{ power: "give", citizen: params.citizen, item: params.item, amount: -params.amount }],
      need: () => [{ power: "need", citizen: params.citizen, need: params.need, amount: -params.amount }],
      bond: () => [{ power: "bond", a: params.a, b: params.b, amount: -Math.sign(params.amount) * Math.min(0.8, Math.abs(params.amount)) }],
      destroy: () => params.kind && params.count === 1 && [{ power: "build", kind: params.kind, name: params.name, ...near }],
    }[power]?.();
    if (reverse?.length) actions.push(...reverse);
    else stuck = true;
  }
  return { actions, stuck };
}

const ring = (at, count, reach) => Array.from({ length: count }, (_, i) => xy({ x: at.x + Math.cos(i * 2.4) * reach, y: at.y + Math.sin(i * 2.4) * reach }));

function disasters(ctx) {
  const { masked, sim } = ctx;
  if (/(?<![a-z])(?:que no haya|no more|sin|basta de|cure|cura\w*|contra)(?![a-z])/.test(masked)) return null;
  const place = takePlace(ctx);
  const at = place.point ?? ctx.people[0]?.citizen ?? ctx.selection.point ?? sim.world.center;
  if (DOOM.test(masked)) return { actions: [{ power: "time", hour: 22 }, { power: "weather", weather: "storm", hours: 24 }, ...ring(sim.world.center, 4, 11).map((p) => ({ power: "meteor", ...p })), { power: "spawn_animal", species: "wolf", count: 6 }], note: ["doom"] };
  if (ERUPTION.test(masked)) {
    const hill = place.point ?? landmark(sim, "hill") ?? defaultWild(sim);
    return { actions: [{ power: "terraform", mode: "raise", radius: 5, amount: 2, ...xy(hill) }, ...ring(hill, 3, 5).map((p) => ({ power: "meteor", ...p }))], note: ["like", { what: { es: "un volcán", en: "a volcano" }, did: { es: "levanté la montaña y la hice escupir fuego", en: "I raised the mountain and made it spit fire" } }] };
  }
  if (QUAKE.test(masked)) {
    const shaken = [...sim.world.buildings.values()].sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y));
    const falling = shaken.slice(1).filter((b) => b.kind !== "campfire").slice(0, 2);
    return { actions: [{ power: "terraform", mode: "lower", radius: 4, amount: 0.35, ...xy(at) }, ...falling.map((b) => ({ power: "destroy", target: b.id }))], note: ["like", { what: { es: "un terremoto", en: "an earthquake" }, did: { es: "hundí el suelo y derrumbé lo que estaba más cerca", en: "I sank the ground and brought down what stood nearest" } }] };
  }
  if (TSUNAMI.test(masked)) return { actions: [{ power: "weather", weather: "storm", hours: 12 }, { power: "terraform", mode: "water", radius: 7, ...xy(place.point ?? landmark(sim, "lake") ?? at) }], note: ["like", { what: { es: "un maremoto", en: "a tidal wave" }, did: { es: "hice crecer el agua de golpe", en: "I made the water rise at once" } }] };
  if (TORNADO.test(masked)) return { actions: [{ power: "weather", weather: "storm", hours: 10 }, ...ring(at, 3, 1.8).map((p) => ({ power: "lightning", ...p }))], note: ["like", { what: { es: "un tornado", en: "a tornado" }, did: { es: "solté la tormenta y la descargué justo ahí", en: "I loosed the storm and brought it down right there" } }] };
  if (DROUGHT.test(masked)) return [{ power: "season", season: "summer" }, { power: "weather", weather: "clear", hours: 96 }];
  if (FAMINE.test(masked)) return ["meal", "berries", "fish", "meat", "wheat"].filter((item) => sim.stock.get(item) > 0).map((item) => ({ power: "stock", item, amount: -999 }));
  if (PLAGUE.test(masked) && !firstWord(SPECIES_WORDS, masked)) {
    const target = targetsOf(ctx) ?? { ref: "all" };
    const everyone = target.ref === "all" ? livingCitizens(sim).map((c) => c.id) : target.ref;
    const outbreak = Array.isArray(everyone) && !isGroup(masked) ? everyone.filter((_, n) => n % 3 === 0) : everyone;
    return [{ power: "need", citizen: outbreak, need: "health", amount: -1 }];
  }
  return null;
}

function sparing(ctx) {
  const { masked, sim } = ctx;
  if (wantsNobodyLeft(masked) && !ctx.people.length) return [{ power: "kill", citizen: "all" }];
  if (ONLY.test(masked) && ctx.people.length) {
    const keep = people(ctx);
    return [{ power: "kill", citizen: livingCitizens(sim).map((c) => c.id).filter((id) => !keep.includes(id)) }];
  }
  const except = EXCEPT.exec(masked);
  if (!except || !EVERYTHING.test(masked.slice(0, except.index))) return null;
  const hit = findWords(BUILDING_WORDS, except.groups.spared)[0];
  if (!hit) return null;
  const owner = ctx.people[0]?.citizen;
  const all = [...sim.world.buildings.values()];
  const spared = owner ? all.filter((b) => b.id === owner.homeId) : all.filter((b) => b.kind === hit.id);
  if (!spared.length) return { missing: "absent", final: true, word: hit.word };
  if (DROWN.test(masked)) {
    const heart = buildingCentre(spared[0]);
    const points = Array.from({ length: 14 }, (_, i) => xy({ x: heart.x + Math.cos((i / 14) * Math.PI * 2) * 13, y: heart.y + Math.sin((i / 14) * Math.PI * 2) * 13 }));
    return [{ power: "terraform", mode: "water", radius: 7.5, points: [...points, points[0]] }];
  }
  if (!RAZE.test(masked)) return null;
  return [{ power: "destroy", target: "all_buildings", except: spared.map((b) => b.id) }];
}

function hearts(ctx) {
  const { masked, sim } = ctx;
  const ids = people(ctx);
  const species = findWords(SPECIES_WORDS, masked)[0];
  if (species && TIE.test(masked) && ids.length === 1) {
    const kind = species.word;
    return [{ power: "persona", citizen: ids[0], trait: ctx.language === "en" ? `friend of the ${kind}, talks to them` : `${ctx.people[0].citizen.look?.gender === "m" ? "amigo" : "amiga"} de los ${kind}, les habla` }];
  }
  if (SPLIT.test(masked) && !firstWord(BUILDING_WORDS, masked)) {
    if (ids.length >= 2) return [{ power: "bond", a: ids[0], b: ids[1], amount: ctx.stance === "spared" ? 0.8 : -1.1 }];
    const partner = ids.length === 1 && sim.citizen(ids[0])?.partnerId;
    if (partner) return [{ power: "bond", a: ids[0], b: partner, amount: -1.1 }];
  }
  if (PREGNANT.test(masked)) {
    if (!ids.length && ctx.selection.citizen) ids.push(ctx.selection.citizen.id);
    if (!ids.length && Array.isArray(ctx.memory.people)) ids.push(...ctx.memory.people);
    if (!ids.length) return { missing: "who" };
    const first = sim.citizen(ids[0]);
    const other = ids[1] ?? first?.partnerId ?? null;
    const parents = [ids[0], other].filter(Boolean);
    const word = masked.match(/hij[oa]s?|bebes?|nen[ea]s?|kids?|bab(?:y|ies)|child(?:ren)?|twins|mellizos|gemelos/);
    const count = !word ? 1 : /mellizos|gemelos|twins/.test(word[0]) ? 2 : Math.min(5, Math.max(1, Math.round(numberBefore(masked, word.index) ?? 1)));
    return { actions: [{ power: "spawn_villager", parents, count }], note: ["child"] };
  }
  return null;
}

const IN_SPANISH = { king: "rey", queen: "reina", prince: "príncipe", princess: "princesa", emperor: "emperador", mayor: "alcalde", leader: "líder", boss: "jefe", chief: "jefe", president: "presidente", captain: "capitán", priest: "sacerdote", priestess: "sacerdotisa", prophet: "profeta", hero: "héroe", heroine: "heroína", lider: "líder", heroe: "héroe", capitan: "capitán", principe: "príncipe" };

function titles(ctx) {
  const { masked, original, sim } = ctx;
  const title = TITLE.exec(masked);
  if (!title || !CROWN.test(masked) || RENAMING.test(masked)) return null;
  const target = targetsOf(ctx, { allowAll: false });
  if (!target || Array.isArray(target.ref) || target.ref === "all") return null;
  const said = original.slice(title.index, title.index + title.groups.title.length).toLowerCase();
  const word = ctx.language === "en" ? said : IN_SPANISH[said] ?? said;
  const c = sim.citizen(target.ref);
  if (!c) return null;
  const en = ctx.language === "en";
  return {
    actions: [{ power: "persona", citizen: c.id, trait: en ? `${word} of this village, used to being heard` : `${word} de este pueblo, y quiere que se note` }, { power: "bond", a: "all", b: c.id, amount: 0.35 }],
    note: ["crowned", { name: named(c), title: word }],
  };
}

function awe(ctx) {
  const { masked, sim } = ctx;
  const en = ctx.language === "en";
  const mine = /(?<![a-z])(?:me|temanme|tenganme|a mi|mi|of me|myself)(?![a-z])/.test(masked);
  if (WORSHIP.test(masked) && !ctx.people.length) return [{ power: "omen", text: en ? "I am here. I am watching over you." : "Estoy acá. Los estoy cuidando." }, { power: "need", citizen: "all", need: "mood", amount: 0.5 }, { power: "heal", citizen: "all" }];
  if (!DREAD.test(masked) || NEGATIVE.test(masked)) return null;
  if (mine && (isGroup(masked) || /(?<![a-z])(?:teman|tengan|fear)/.test(masked))) return [{ power: "weather", weather: "storm", hours: 6 }, { power: "lightning", ...xy({ x: sim.world.center.x + 6, y: sim.world.center.y - 6 }) }, { power: "omen", text: en ? "Fear me. I see everything you do." : "Témanme. Veo todo lo que hacen." }];
  if (!ctx.people.length || !isGroup(masked)) return null;
  const c = ctx.people[0].citizen;
  const respect = /respet|respect/.test(masked);
  return [{ power: "persona", citizen: c.id, trait: respect ? (en ? "respected by everyone" : "de palabra firme, y todos la escuchan") : en ? "frightening, everyone lowers their voice near them" : "de mirada temible, todos bajan la voz cerca suyo" }, { power: "bond", a: "all", b: c.id, amount: respect ? 0.4 : -0.45 }];
}

function messages(ctx) {
  const { masked, original, people: named_, sim } = ctx;
  const en = ctx.language === "en";
  const target = () => targetsOf(ctx);
  if (DREAM.test(masked) && (named_.length || isGroup(masked) || ctx.selection.citizen)) {
    const about = original.match(/(?:con|que|of|about|that)\s+(?!sue)([^]+)$/iu)?.[1]?.replace(/^.*\b(?:sue[ñn]en?|dreams?)\s+(?:con|que|of|about|that)\s+/iu, "").trim();
    if (about) return each(target().ref).map((citizen) => ({ power: "whisper", citizen, text: en ? `You dreamt of ${about}.` : `Soñaste con ${about}.` }));
  }
  if (ASK.test(masked) && named_.length) {
    const last = named_[0].end;
    const question = original.slice(last).replace(/^[\s,:]*(?:que\s+|si\s+|whether\s+|if\s+)?/iu, "").replace(/[?.!\s]+$/, "").trim();
    const plain = question.toLowerCase();
    if (question.length > 2 && !/^(?:to|que)\s/.test(plain)) return { actions: [{ power: "whisper", citizen: named_[0].citizen.id, text: en ? `The god asks you: ${question}?` : `El cielo te pregunta: ¿${question}?` }], note: ["asked", { name: named(named_[0].citizen) }] };
  }
  if (SIGN.test(masked)) {
    const words = en ? "I am here. I see you." : "Estoy acá. Te veo.";
    if (named_.length || ctx.selection.citizen) return [...each(target().ref).map((citizen) => ({ power: "whisper", citizen, text: words })), { power: "weather", weather: "clear", hours: 4 }];
    return [{ power: "omen", text: en ? "I am here. I see you all." : "Estoy acá. Los veo a todos." }, { power: "weather", weather: "clear", hours: 4 }];
  }
  if (REWARD.test(masked)) {
    const ref = target()?.ref;
    if (!ref) return { missing: "who" };
    return each(ref).flatMap((citizen) => [{ power: "give", citizen, item: "meal", amount: 3 }, { power: "need", citizen, need: "mood", amount: 0.8 }, { power: "whisper", citizen, text: en ? "I saw what you did. Well done." : "Vi lo que hiciste. Bien hecho." }]);
  }
  return null;
}

function habits(ctx) {
  const { masked, sim } = ctx;
  const someone = ctx.people.length || isGroup(masked) || ctx.selection.citizen || ctx.memory.people;
  const only = (action) => each((targetsOf(ctx) ?? { ref: "all" }).ref).map((citizen) => ({ power: "command", citizen, action }));
  if (TO_BED.test(masked) && someone && !/(?<![a-z])(?:no|dejen?|don't)(?![a-z])/.test(masked)) return only({ action: "sleep" });
  if (WAKE.test(masked) && someone) return sim.isNight && isGroup(masked) ? [{ power: "time", hour: 7 }, ...only({ action: "wander" })] : only({ action: "wander" });
  if (FOLLOW.test(masked) && ctx.people.length >= 2) return { actions: [{ power: "command", citizen: ctx.people[0].citizen.id, action: { action: "talk", to: ctx.people[1].citizen.id } }], note: ["followed", { name: named(ctx.people[1].citizen) }] };
  if (IDLE.test(masked)) return only({ action: "relax" });
  if (PRESENT.test(masked)) return { actions: [{ power: "command", citizen: targetsOf(ctx)?.ref ?? "all", action: { action: "defend" } }], note: ["weapons"] };
  if (MUSIC.test(masked) && !ctx.quotes.length) return { actions: [{ power: "command", citizen: ctx.people.length ? targetsOf(ctx).ref : "all", action: { action: "celebrate" } }], note: ["music"] };
  if (THRIVE.test(masked) && FIELDS.test(masked)) return [{ power: "weather", weather: "rain", hours: 6 }, { power: "stock", item: "wheat", amount: 20 }];
  if (EXPAND.test(masked)) return [...["house", "house", "farm"].map((kind) => ({ power: "build", kind })), { power: "spawn_villager", count: 3 }];
  return null;
}

function course(sim, from, to, radius) {
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 2);
  const side = { x: -(to.y - from.y), y: to.x - from.x };
  const long = Math.hypot(side.x, side.y) || 1;
  const walls = [...sim.world.buildings.values()].map((b) => ({ ...buildingCentre(b), reach: Math.max(b.w, b.h) / 2 + radius + 1.6 }));
  const clear = (p) => walls.every((wall) => Math.hypot(wall.x - p.x, wall.y - p.y) > wall.reach);
  const points = [];
  let drift = 0;
  for (let i = 0; i <= steps; i++) {
    const share = i / steps;
    const bend = Math.sin(share * Math.PI * 2) * 2.2;
    const at = (shift) => ({ x: from.x + (to.x - from.x) * share + (side.x / long) * (bend + shift), y: from.y + (to.y - from.y) * share + (side.y / long) * (bend + shift) });
    const shift = Array.from({ length: 40 }, (_, n) => drift + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 0.8).find((n) => clear(at(n))) ?? drift;
    drift = shift;
    points.push(xy(at(shift)));
  }
  return points.filter((p) => p.x > 0 && p.y > 0 && p.x < sim.world.size && p.y < sim.world.size);
}

const ROAD = W("caminos?|senderos?|sendas?|calles?|rutas?|roads?|paths?|trails?|streets?");
function roadEnds(ctx) {
  const { masked, sim, people } = ctx;
  const homes = people.map(({ citizen }) => sim.world.buildings.get(citizen.homeId)).filter(Boolean).map(buildingCentre);
  const works = findWords(BUILDING_WORDS, masked).filter(({ id }) => !(homes.length && id === "house")).map(({ id }) => resolveBuilding(sim, id)).filter(Boolean).map(buildingCentre);
  const marks = findWords(PLACE_WORDS, masked).map(({ id }) => landmark(sim, id)).filter(Boolean);
  const ends = [...homes, ...works, ...marks];
  return (ends.length === 1 ? [sim.world.center, ...ends] : ends).slice(0, 2).map(({ x, y }) => sim.world.nearestWalkable(x, y, 14)).filter(Boolean);
}

function terrain(ctx) {
  const { masked, sim } = ctx;
  if (ROAD.test(masked) && CREATE.test(masked)) {
    const ends = roadEnds(ctx);
    if (ends.length === 2) return [{ power: "terraform", mode: "sand", radius: 0.7, points: ends.map(xy) }];
  }
  if (PEAKS.test(masked) && TAKE_OFF.test(masked) && !firstWord(NODE_WORDS, masked) && !firstWord(BUILDING_WORDS, masked)) {
    const hill = landmark(sim, "hill") ?? defaultWild(sim);
    return [{ power: "terraform", mode: "lower", radius: 9, amount: 2.2, ...xy(hill) }];
  }
  if (BRIDGE.test(masked) && !TAKE_OFF.test(masked)) {
    const lake = landmark(sim, "lake");
    const water = lake ?? sim.world.center;
    const heart = sim.world.center;
    const long = Math.hypot(water.x - heart.x, water.y - heart.y) || 1;
    const way = { x: (water.x - heart.x) / long, y: (water.y - heart.y) / long };
    const near = sim.world.nearestWalkable(water.x - way.x * 9, water.y - way.y * 9, 12);
    const far = sim.world.nearestWalkable(water.x + way.x * 11, water.y + way.y * 11, 14);
    if (!near || !far || Math.hypot(near.x - far.x, near.y - far.y) < 3) return told("bridge");
    return { actions: [{ power: "terraform", mode: "land", radius: 1.2, points: [xy(near), xy(far)] }], note: ["causeway"] };
  }
  if (RIVER.test(masked) && !TAKE_OFF.test(masked) && !/(?<![a-z])(?:al|del|en el|por el|cerca del|junto al|lado del|the|sec\w*) (?:rio|arroyo|river|stream)/.test(masked) && !findWords(BUILDING_WORDS, takePlace(ctx).rest).length && !firstWord(SPECIES_WORDS, masked) && !firstWord(ITEM_WORDS, masked) && !ctx.people.length) {
    const lake = landmark(sim, "lake") ?? sim.world.center;
    const heart = sim.world.center;
    const long = Math.hypot(heart.x - lake.x, heart.y - lake.y) || 1;
    const reach = sim.world.size * 0.46;
    const through = W("cruce|atraviese|pase por|atravesando|cruzando|por el medio|through|across").test(masked);
    const beside = through ? 3 : 10;
    const end = { x: heart.x + ((heart.x - lake.x) / long) * reach + ((heart.y - lake.y) / long) * beside, y: heart.y + ((heart.y - lake.y) / long) * reach - ((heart.x - lake.x) / long) * beside };
    const radius = sizeOf(masked, 0.9, 1.3, 1.9, 2.6);
    return { actions: [{ power: "terraform", mode: "water", radius, points: course(sim, lake, end, radius) }], note: ["river"] };
  }
  return null;
}

function impossible(ctx) {
  if (BOATS.test(ctx.masked)) return told("machines", { word: ctx.masked.match(BOATS)[0] });
  return FAR_PEOPLE.test(ctx.masked) ? told("alone") : null;
}

export const nearestBeast = (word) => ({
  dragon: "bear", dragones: "bear", dragons: "bear", leon: "bear", leones: "bear", tigre: "wolf", tigres: "wolf", lion: "bear", lions: "bear", tiger: "wolf", tigers: "wolf", elefante: "bear", elefantes: "bear", elephant: "bear", elephants: "bear",
  perro: "wolf", perros: "wolf", dog: "wolf", dogs: "wolf", gato: "chicken", gatos: "chicken", cat: "chicken", cats: "chicken", caballo: "deer", caballos: "deer", horse: "deer", horses: "deer", unicornio: "deer", unicornios: "deer", unicorn: "deer", unicorns: "deer",
  vaca: "sheep", vacas: "sheep", cow: "sheep", cows: "sheep", cerdo: "sheep", cerdos: "sheep", chancho: "sheep", chanchos: "sheep", pig: "sheep", pigs: "sheep",
}[word] ?? "wolf");

export const suggest = (ctx) => {
  const { sim, masked, language } = ctx;
  const en = language === "en";
  const living = livingCitizens(sim);
  const [first, second] = [...ctx.people.map((p) => p.citizen), ...living].filter((c, n, all) => c.alive !== false && all.indexOf(c) === n).map(named);
  if (ctx.people.length && first) return en ? [`"give ${first} food"`, `"${first} goes to the lake"`, `"make ${first} and ${second ?? "someone"} friends"`, `"whisper to ${first}: …"`] : [`«dale comida a ${first}»`, `«que ${first} vaya al lago»`, `«que ${first} y ${second ?? "alguien"} se hagan amigos»`, `«susurrale a ${first}: …»`];
  if (firstWord(BUILDING_WORDS, masked)) return en ? ["\"build a tavern by the lake\"", "\"destroy the well\"", "\"finish the building\""] : ["«construí una taberna cerca del lago»", "«destruí el pozo»", "«terminá la obra»"];
  if (firstWord(SPECIES_WORDS, masked) || firstWord(ANIMAL_KINDS, masked)) return en ? ["\"bring 5 sheep\"", "\"remove the wolves\""] : ["«traé 5 ovejas»", "«sacá a los lobos»"];
  if (isGroup(masked) || findWords(NEED_WORDS, masked).length) return en ? ["\"everyone celebrate\"", "\"let everyone be happy\"", "\"let it be law that…\""] : ["«que todos festejen»", "«que todos estén contentos»", "«que sea ley…»"];
  return en ? ["\"make it rain\"", "\"build three houses\"", `"make ${first ?? "someone"} fall in love"`, "\"when a wolf appears, kill it\""] : ["«que llueva»", "«construí tres casas»", `«que ${first ?? "alguien"} se enamore»`, "«cuando aparezca un lobo, matalo»"];
};

export const IDIOMS = [controls, sparing, disasters, hearts, titles, messages, awe, habits, terrain, impossible];
