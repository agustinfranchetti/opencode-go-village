import { hashSeed } from "../shared/rng.js";
import {
  fold, findNumbers, findWords, firstWord, hasWord, isPlural, numberBefore, ANIMAL_UNKNOWN, BUILDING_WORDS, COMPASS_WORDS, HOUR_WORDS, ITEM_WORDS, NODE_WORDS,
  PLACE_WORDS, SEASON_WORDS, SPECIES_WORDS, WEATHER_WORDS,
} from "./lexicon.js";
import { buildingCentre, compassPoint, landmark, livingCitizens, resolveBuilding } from "./resolve.js";

export const W = (body) => new RegExp(`(?<![\\p{L}\\p{N}_])(?:${body})(?![\\p{L}\\p{N}_])`, "u");

export const CREATE = W("cre[ae]\\w*|hace|hacer|haceme|hacenos|haz|hazme|haga\\w*|pone|poneme|ponele|poner|pon|pongas?|agreg\\w*|anad\\w*|suma|sumale|sumar|trae|traeme|traenos|traigan?|traer|traigas|manda|mandale|mandales|mandame|mandanos|mandar|envi\\w*|solta|soltar|soltame|suelta|invoc\\w*|aparece\\w*|aparezc\\w*|llen\\w*|gener\\w*|dame|danos|dale|dales|darle|quiero|queremos|necesito|haya|hay|constru\\w*|levant\\w*|erig\\w*|edific\\w*|plant\\w*|sembr\\w*|spawne\\w*|tira|tirame|tirale|regala\\w*|make|create|spawn|add|send|bring|summon|fill|give|want|need|let there be|build|raise|erect|plant|put|place|drop|conjure|release|grow|generate");
export const KILL = W("mat(?:a|ar|alo|ala|alos|alas|ame|ame a|en|es|emos)|mate|asesin\\w*|liquid\\w*|elimin\\w*|aniquil\\w*|extermin\\w*|extingu\\w*|muer\\w*|morir|murio|carg(?:ate|atelo|atela)|kill\\w*|murder\\w*|slay|die|dies|dead|exterminate|eliminate|wipe out");
export const DESTROY = W("destru\\w*|destroy\\w*|romp\\w*|derrib\\w*|derrumb\\w*|demol\\w*|tir\\w* abajo|quem\\w*|incendi\\w*|(?:prend|pon|met|d)\\w* fuego|en llamas|set (?:\\S+ )*?(?:on fire|fire to|alight)|burn\\w*|remove|delete|tear down|wreck|sac(?:a|ar|ame|alo|ala|alos|alas|anos)|quit(?:a|ar|ame|alo|ala|alos|alas)|borr(?!ach)\\w*|desaparezc\\w*|desaparec\\w*|arras\\w*|tal(?:a|ar|en)|vol(?:a|ar) en pedazos|get rid of");
export const NO_MORE = W("no haya(?: mas)?|no quede\\w*|ni un\\w*|sin(?: mas)?|no more|basta de");
export const STOP = W("acabe\\w*|termine\\w*|pare|paren|para|parar|deje|dejen|dejar|basta|stop|stops|termine|corta|cortala|cese|cesa|no more|no|fuera|chau|sac\\w*|quit\\w*");
export const REVIVE = W("reviv\\w*|resucit\\w*|(?:vuelv\\w*|volv\\w*|tra\\w*) (?:de vuelta |de nuevo )?(?:a |de )?(?:la )?(?:vida|muerte)|vuelv\\w* §+ a la vida|volv\\w* a vivir|tra\\w* de vuelta|revive|resurrect\\w*|bring back|back to life|raise the dead|bring (?:\\S+ )?back|devolv\\w* la vida");
export const LIGHTNING = W("rayos?|relampagos?|truenos?|centella|fulmin\\w*|electrocut\\w*|lightning|thunderbolts?|bolts?|smite\\w*|thunder");
export const METEOR = W("meteoritos?|meteoros?|asteroides?|cometas?|bolas? de fuego|meteors?|meteorites?|asteroids?|comets?|fireballs?");
export const HEAL = W("cur(?:a|ar|alo|ala|alos|alas|ame|en|e|es)|san(?:a|ar|alo|ala|alos|e|en)|salv(?:a|ar|alo|ala|alos)|heal\\w*|cure[sd]?");
export const FINISH = W("termin\\w*|complet\\w*|acab(?:a|ar|en|ala|alo)|finaliz\\w*|finish\\w*|complete\\w*");
export const FEED = W("aliment\\w*|dale\\w* de comer|den\\w* de comer|darles? de comer|feed\\w*|llen\\w* la panza");
export const BLESS = W("bendec\\w*|bendig\\w*|bendici\\w*|proteg(?:e|elo|ela|elos)|bless\\w*|ayud(?:a|ar|alo|ala|alos|ame a) a");
export const CURSE = W("maldec\\w*|maldig\\w*|maldici\\w*|castig\\w*|tortur\\w*|curse\\w*|punish\\w*|torment\\w*");
export const LOVE = W("enamor\\w*|ame|amen|adore|adoren|quiera a|se amen|se aman|se quieran|amarse|casen|casar\\w*|casal\\w*|se besen|besarse|se bes\\w*|kiss|novi[oa]s?|parejas?|enamorad\\w*|love|lovers?|marry|married|couple|in love");
export const FRIEND = W("amig[oa]s?|amistad|reconcil\\w*|hagan las paces|hacer las paces|lleven bien|llevarse bien|se perdonen|friends?|friendship|make peace|get along|reconcile|forgive");
export const HATE = W("odi\\w*|enemig\\w*|pele\\w*|lleven mal|se detesten|rivales?|enemies|enemy|hates?|fight\\w*|despise|rivals");
export const SUSURRO = W("susurr\\w*|al oido|metele\\w* (?:la idea|en la cabeza)|hacele\\w* creer|inspir\\w*|whisper\\w*|make \\S+ believe|make \\S+ think");
export const DECIR = W("deci(?:le|les|lo)|dile|diles|decirles?|avis(?:a|ale|ales)|conta(?:le|les)|pedi(?:le|les)|ordena(?:le|les)|ordenar|orden(?:a|o)|oblig\\w*|tell|ask|order|force|command");
export const OMEN = W("anunci\\w*|proclam\\w*|presagi\\w*|profet\\w*|profec\\w*|omen|omens|announce\\w*|proclaim\\w*|prophec\\w*|senal(?:es)? (?:en|del) (?:el )?cielo|sign in the sky|sign from above|voz del cielo|que (?:todos|el cielo) (?:escuch|dig)\\w*|que el cielo diga|habl(?:a|ale|ales) (?:al pueblo|a todos|desde el cielo)");
export const LAW = W("ley|leyes|decret\\w*|prohib\\w*|legaliz\\w*|obligatori\\w*|laws?|ban|bans|banned|forbid\\w*|forbidden|outlaw\\w*|decree\\w*|toque de queda|curfew|festival|carnaval|racion\\w*|ration\\w*|no one may|nobody may|nobody can");
export const NOBODY_MAY = W("(?:nadie|no one|nobody) (?:puede\\w*|pueda|debe|salga|sale|cace|caza|tale|tala|coma|trabaj\\w*|habl\\w*|entr\\w*|may|can|must|hunts?|cuts?|leaves?|works?|talks?|enters?)");
export const REPEAL = W("derog\\w*|anul\\w*|abol\\w*|repeal\\w*|revoke\\w*|abolish\\w*|(?:sac|quit|elimin|borr|cancel|termin|levant)\\w* (?:el|la|las|todas las|esa|ese|the|all|all the) (?:ley|leyes|prohibicion|toque de queda|racion\\w*|festival|laws?|curfew|ban)|(?:cancel|remove|lift|end) (?:the |all |all the )?(?:laws?|curfew|ban|rationing|festival)");
export const RENAME = W("renombr\\w*|(?:cambi|pon)\\w* (?:el |de )?nombre|se llame|se llamara|llam(?:ala|alo|emos|a|ale)|de nombre|rename\\w*|name (?:him|her|it)|change \\S+(?: \\S+)? name|call (?:him|her)");
export const MOVE = W("teletransport\\w*|telepor\\w*|mov(?:e|elo|ela|elos|er|eme|eles)|muev\\w*|llev(?:a|alo|ala|alos|alas|ar|ame|ate|atelo)|tra(?:e|elo|ela|elos|elas|er|eme|igas)|pon(?:e|elo|ela|elos|er)|juntalos|junta|reuni\\w*|bring|take|put|carry|transport|move|gather|drag");
export const SEND = W("mand(?:a|alo|ala|alos|ar|ame)|envi(?:a|alo|ala|alos|ar)|send|make|let|have|hace|haz|hacer|haga\\w*|que|get|pon(?:e|elo|ela|elos) a|quiero|want");
export const PEOPLE = W("aldean[oa]s?|personas?|vecin[oa]s?|habitantes?|poblador(?:es)?|humanos?|gente|nin[oa]s?|bebes?|villagers?|people|persons?|settlers?|humans?|newcomers?|child|children");
export const NAMING = /(?:llamad[oa]s?|que se llamen?|de nombre|con el nombre|named|called|bautizad[oa])\s+/u;
const FILL = W("llen\\w*|fill\\w*|cubr\\w*|cover");
export const DRY = W("sec(?:a|ar|alo|ala|ame)|desec\\w*|dren\\w*|rellen\\w*|dry|drain\\w*");
export const FLOOD = W("inund\\w*|flood\\w*|anega\\w*|hundi bajo el agua");
export const UP = W("elev\\w*|sub(?:i|ir|a|ime)|levant\\w*|alz\\w*|raise|lift");
export const DOWN = W("hund\\w*|baj(?:a|ar|ame)|excav\\w*|cav(?:a|ar)|lower|sink|dig|flatten|aplan\\w*");
export const GROUND = W("terreno|suelo|tierra|piso|ground|land|terrain|earth");
export const PEAK = W("montanas?|colinas?|cerros?|volcan\\w*|sierra|mountains?|hills?|volcano");
export const LAKE = W("lagos?|lagunas?|rios?|estanques?|charco|lakes?|ponds?|rivers?");
export const HERE = W("aca|aqui|ahi|alli|alla|por aca|en este lugar|here|there|right here|over here|this spot");
const BIG = W("enorme|enormes|gigante|gigantesc[oa]|inmens[oa]|huge|giant|massive|enormous");
const LARGE = W("grande|grandes|gran|big|large");
const SMALL = W("chico|chica|chiquit[oa]|pequen[oa]|small|tiny|little");
export const COMPLEX = W("si|cuando|porque|para que|hasta que|como si|a menos que|mientras|en vez de|if|when|because|so that|until|unless|instead|while|depending");
export const EVERY = /(?<![a-z])(?:todos los|todas las|a los|a las|los|las|all the|all|every|the)(?![a-z])/;
export const NEGATED = W("no|dej\\w* de|sin|nadie|quit\\w*|sac\\w*|elimin\\w*|basta|never|no one|nobody|remove|take away|without|stop|nunca|menos|baj\\w*|calm\\w*|don't|dont|do not");
export const GOOD_STATE = W("feliz|felices|felicidad|content[oa]s?|alegr\\w*|anim(?:o|a|alo|ala|alos|ales)|energia|fuerzas?|compania|proposito|motiv\\w*|descans\\w*|llenos?|happy|happier|happiness|joy|cheer\\w*|energy|rested|company|purpose|motivated|fed");
export const BAD_STATE = W("hambre|hambrient[oa]s?|cansanci\\w*|cansad[oa]s?|agotad[oa]s?|sueno|soledad|sol[oa]s?|aburri\\w*|triste\\w*|tristeza|deprim\\w*|miserable|hunger|hungry|starv\\w*|tired|exhausted|sleepy|lonely|loneliness|bored|sad|sadness|depressed");
const STATE_ASIDE = W("feliz|felices|content[oa]s?|alegres?|trist[oe]s?|deprimid[oa]s?|cansad[oa]s?|agotad[oa]s?|hambrient[oa]s?|aburrid[oa]s?|happy|sad|tired|hungry|bored|lonely|miserable|depressed");
export const SURPRISE = W("sorprende\\w*|algo (?:copado|divertido|groso|zarpado|loco|bueno|interesante|raro|piola)|something (?:cool|fun|crazy|interesting)|lo que quieras|lo que se te ocurra|algo increible|algo epico|algo lindo|surprise me|whatever you want|something epic|something amazing|something nice");
export const GREETING = /^(?:hola|buenas|buen dia|gracias|chau|hello|hi|hey|thanks|thank you|bye|ok|dale|jaja\w*|que tal)[\s!.,?]*$/;

const STRONG = [KILL, DESTROY, REVIVE, LIGHTNING, METEOR, HEAL, FINISH, FEED, BLESS, CURSE, LOVE, FRIEND, HATE, SUSURRO, DECIR, OMEN, LAW, NOBODY_MAY, REPEAL, RENAME, FLOOD, DRY];
export const VERBISH = W("que|vay\\w*|and(?:a|ate|en)|ir|cort\\w*|busc\\w*|busqu\\w*|dorm\\w*|duerm\\w*|bail\\w*|recen?|rez\\w*|cocin(?:e|en|ar)|pesqu\\w*|pesc(?:a|ar)|cac\\w*|caz(?:a|ar)|constr\\w*|trabaj\\w*|descans\\w*|sea|sean|este|esten|siembr\\w*|cultiv\\w*|celebr\\w*|festej\\w*|go|goes|sleep|dance|pray|cook|fish for|hunt|work|chop|gather|build|be");

const NUMERIC_UNIT = /(?<n>\d+(?:[.,]\d+)?|[\p{L}_]+)\s+(?<unit>horas?|hs?|dias?|hours?|days?)(?![\p{L}])/gu;
export const dayTime = { noche: 12, night: 12, pm: 12, tarde: 12, afternoon: 12, evening: 12 };

const SEPARATOR = /\s*(?:,|(?<![\p{L}_])(?:y|e|and|then|luego|despues|ademas|tambien|pero|but|also)(?![\p{L}_]))\s*/gu;

export function splitSentences(text) {
  const parts = [];
  let start = 0;
  for (const m of text.matchAll(/(?<!\d)[.](?!\d)|[;!?¡¿\n]+|[.](?=\s|$)/g)) {
    if (m.index > start) parts.push([start, m.index]);
    start = m.index + m[0].length;
  }
  if (start < text.length) parts.push([start, text.length]);
  return parts;
}

export const AGAIN = /^\s*(?:y |and )?(?:otr[oa]s?|another(?: one)?|one more) (?:en|al?|cerca|junto|frente|sobre|aca|aqui|alla|ahi|near|in|on|at|to|by|here|there|next)(?![a-z])/;
export const hasNoun = (text) => [SPECIES_WORDS, BUILDING_WORDS, ITEM_WORDS, NODE_WORDS].some((table) => firstWord(table, text)) || PEOPLE.test(text) || LAKE.test(text) || PEAK.test(text) || hasWord(ANIMAL_UNKNOWN, text);
export const isSky = (text) => W("oscurec\\w*|hagase la luz|haga la luz|let there be light").test(text) || Boolean(firstWord(WEATHER_WORDS, text) || firstWord(SEASON_WORDS, text) || findWords(HOUR_WORDS, text).length);
export const isSpeech = (text) => SUSURRO.test(text) || DECIR.test(text) || OMEN.test(text) || LAW.test(text) || NOBODY_MAY.test(text);

export function splitClauses(text, masked, sentences = splitSentences(text)) {
  const clauses = [];
  for (const [from, to] of sentences) {
    const pieces = [];
    let start = from;
    for (const m of text.slice(from, to).matchAll(SEPARATOR)) {
      const at = from + m.index;
      if (at > start) pieces.push([start, at]);
      start = at + m[0].length;
    }
    if (start < to) pieces.push([start, to]);
    let current = null;
    for (const [a, b] of pieces) {
      const piece = masked.slice(a, b);
      const starts = STRONG.some((r) => r.test(piece)) || CREATE.test(piece) || MOVE.test(piece) || SEND.test(piece) || isSky(piece) || (VERBISH.test(piece) && /§/.test(piece));
      if (!current) current = { from: a, to: b };
      else {
        const so = masked.slice(current.from, current.to);
        const speech = isSpeech(so) && !(LAW.test(so) && !SUSURRO.test(so) && !DECIR.test(so) && !OMEN.test(so) && starts && !/^(?:que|no|nadie)/.test(piece.trim()));
        const pairing = /(?<![a-z])(?:que|make|let)\s*(?:§+\s*)+$/.test(so.trim()) || (/^(?:§+[\s,]*(?:y|and)?\s*)+$/.test(so.trim()));
        const complete = !pairing && (STRONG.some((r) => r.test(so)) || isSky(so) || hasNoun(so) || MOVE.test(so) || /§.*\S/.test(so.replace(/§+\s*$/, "§")));
        const bareState = STATE_ASIDE.test(piece) && !/§/.test(piece) && !W("todos|everyone|que").test(piece);
        const placed = W("en|al|cerca|junto|near|in|at|to");
        const separate = complete && hasNoun(piece) && hasNoun(so) && placed.test(piece) && placed.test(so) && !KILL.test(so) && !DESTROY.test(so) && !/§/.test(so);
        const shares = /§/.test(so) && /§/.test(piece) && firstWord(ITEM_WORDS, so) && firstWord(ITEM_WORDS, piece) && !starts;
        const again = complete && AGAIN.test(piece);
        if ((separate || again || shares) && !speech) {
          clauses.push(current);
          current = { from: a, to: b };
        } else if (speech || !complete || !starts || bareState && /§/.test(so)) current.to = b;
        else {
          clauses.push(current);
          current = { from: a, to: b };
        }
      }
    }
    if (current) clauses.push(current);
  }
  return clauses;
}

export function readSelection(sim, selection) {
  const found = { citizen: null, building: null, node: null, animal: null, point: null };
  if (selection === null || selection === undefined) return found;
  const values = typeof selection === "object" ? selection : { id: selection };
  const idOf = (v) => (v && typeof v === "object" ? v.id : v);
  const ids = [values.citizen, values.building, values.node, values.animal, values.id, values.target].map(idOf).filter((v) => typeof v === "string");
  for (const id of ids) {
    found.citizen ??= sim.citizens.find((c) => c.id === id) ?? null;
    found.building ??= sim.world.buildings.get(id) ?? null;
    found.node ??= sim.world.nodes.get(id) ?? null;
    found.animal ??= sim.wildlife?.animals.find((a) => a.id === id) ?? null;
  }
  if (Number.isFinite(values.x) && Number.isFinite(values.y)) found.point = { x: values.x, y: values.y };
  return found;
}

export const selectionPoint = (sel) => sel.point ?? (sel.citizen && { x: sel.citizen.x, y: sel.citizen.y }) ?? (sel.building && buildingCentre(sel.building)) ?? (sel.node && { x: sel.node.x + 0.5, y: sel.node.y + 0.5 }) ?? (sel.animal && { x: sel.animal.x, y: sel.animal.y }) ?? null;
export const xy = (p) => (p ? { x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 } : {});

const DET = "(?:(?:el|la|los|las|del|al|un|una|the|my|mi|su|nuestro|nuestra|a|an|todo el|toda la) )?";
const NEAR_WORDS = "al lado de|cerca de|junto a|frente a|detras de|atras de|alrededor de|encima de|arriba de|donde esta|next to|close to|near|beside|around|behind|above|where";
const AT_WORDS = "en|sobre|por|hacia|hasta|a (?:la|el|los|las|mi|tu|su)|in|on|at|to|by|over|into|onto|from|desde|de";

export function takePlace(ctx) {
  const { sim, masked } = ctx;
  let rest = masked;
  const blank = (index, length) => (rest = rest.slice(0, index) + " ".repeat(length) + rest.slice(index + length));
  if (HERE.test(masked)) {
    const m = masked.match(HERE);
    blank(m.index, m[0].length);
    const said = ctx.memory.point && /^(?:ahi|alli|alla|there)$/.test(m[0]) ? ctx.memory.point : null;
    const here = said ?? selectionPoint(ctx.selection) ?? (sim.avatar?.active ? { x: sim.avatar.x, y: sim.avatar.y } : null) ?? sim.world.center;
    return { point: { x: here.x, y: here.y }, rest, explicit: true };
  }
  const person = new RegExp(`(?<![a-z])(?:${NEAR_WORDS}|sobre|on|over)l? (§+)`, "u").exec(masked);
  if (person) {
    const at = person.index + person[0].length - person[1].length;
    const who = ctx.people.find((p) => p.index === at)?.citizen;
    if (who) {
      blank(person.index, person[0].length);
      return { point: { x: who.x, y: who.y }, rest, explicit: true, person: who };
    }
  }
  for (const c of findWords(COMPASS_WORDS, masked)) {
    if (!/(?<![a-z])(?:al|el|en el|hacia el|to the|in the|the) $/.test(masked.slice(0, c.index)) && !/^(?:al|el) /.test(c.word)) continue;
    blank(c.index, c.end - c.index);
    return { point: compassPoint(sim, c.id), rest, explicit: true };
  }
  const prep = new RegExp(`(?<![a-z])(?:${NEAR_WORDS}|${AT_WORDS})l?\\s+${DET}$`, "u");
  const candidates = [
    ...findWords(BUILDING_WORDS, masked).map((h) => ({ ...h, building: true })),
    ...findWords(PLACE_WORDS, masked),
  ].sort((a, b) => a.index - b.index);
  for (const hit of candidates) {
    const before = masked.slice(0, hit.index);
    const m = before.match(prep) ?? before.match(/(?<![a-z])(?:al|del) $/);
    const filling = FILL.test(before) && new RegExp(`(?<![a-z])(?:el|la|los|las|the|todo el|toda la) $`).test(before) && /^\s*(?:de|con|with)(?![a-z])/.test(masked.slice(hit.end));
    if (!m && !filling) continue;
    if (/(?<![a-z])de $/.test(before) && !/(?:cerca|lado|frente|detras|atras|alrededor|encima|arriba|adentro|dentro) de $/.test(before)) continue;
    if (hit.building && hit.word === "cocina" && /(?<![a-z])a $/.test(before)) continue;
    let point = null;
    if (hit.building) {
      const owner = ctx.people.find((p) => p.index >= hit.end && p.index - hit.end <= 5);
      const own = owner && sim.world.buildings.get(owner.citizen.homeId);
      const b = own ?? resolveBuilding(sim, hit.id);
      if (!b) continue;
      point = buildingCentre(b);
      const from = filling ? hit.index : m.index;
      blank(from, hit.end - from);
      return { point, rest, explicit: true, building: b, place: b.id };
    }
    point = landmark(sim, hit.id) ?? sim.world.center;
    const from = filling ? hit.index : m.index;
    blank(from, hit.end - from);
    return { point: { ...point }, rest, explicit: true, place: hit.id };
  }
  return { point: null, rest: masked, explicit: false };
}

const GROUP = /(?<![a-z])(?:(?:todos|todas)(?: (?:los|las) (?:aldeanos|aldeanas|vecinos|habitantes|pobladores|del pueblo))?(?! (?:los|las) )|todo el mundo|todo el pueblo|el pueblo entero|la gente|(?:a )?los aldeanos|los vecinos|cada uno|everyone|everybody|all (?:of )?(?:the )?villagers|all of them|them all|the villagers|the whole village|nadie|no one|nobody)(?![a-z])/;
const TOWNSFOLK = /(?<![a-z])(?:al pueblo|to the village|the whole town|del pueblo)(?![a-z])/;
const ADDRESSING = [DECIR, SUSURRO, OMEN, HEAL, FEED, BLESS, CURSE, KILL];
const HALF = /(?<![a-z])(?:la mitad|half)(?![a-z])/;
export const isGroup = (masked) => GROUP.test(masked) || HALF.test(masked) || (TOWNSFOLK.test(masked) && ADDRESSING.some((r) => r.test(masked)));
export const groupMatch = (masked) => masked.match(GROUP) ?? (isGroup(masked) ? masked.match(TOWNSFOLK) : null);

export const SUPERLATIVES = [
  [/mas (?:hambrient|flac)\w*|hungriest/, (c) => c.needs.food], [/mas triste|mas deprimid\w*|saddest/, (c) => c.mood], [/mas feliz|mas content\w*|happiest/, (c) => -c.mood],
  [/mas cansad\w*|most tired/, (c) => c.needs.energy], [/mas (?:viej|ancian)\w*|oldest/, (c) => -(c.age ?? 0)], [/mas (?:joven|chic\w*)|youngest/, (c) => c.age ?? 0],
  [/mas trabaja\w*|hard(?:est)? work\w*|works? (?:the )?(?:hardest|most)/, (c) => -(c.temper?.diligent ?? 0) - Math.max(0, ...Object.values(c.skills ?? {}))], [/mas (?:vag|perezos|fiac)\w*|laziest/, (c) => c.temper?.diligent ?? 0],
  [/mas (?:devot|creyent|religios|fiel)\w*|most (?:devout|faithful|pious)/, (c) => -(c.belief?.faith ?? 0)], [/mas (?:querid|popular)\w*|most (?:loved|popular)/, (c) => -Object.values(c.relations ?? {}).reduce((sum, r) => sum + r.affinity, 0)],
  [/mas (?:odiad|mal[oa]|solitari)\w*|most hated|meanest/, (c) => c.temper?.warm ?? 0], [/mas valiente|bravest/, (c) => -(c.temper?.brave ?? 0)], [/mas (?:cobard|miedos)\w*|most afraid|cowardliest/, (c) => c.temper?.brave ?? 0],
  [/mas (?:herid|enferm|debil)\w*|weakest|sickest/, (c) => c.health], [/mas sol[oa]|loneliest/, (c) => c.needs.social],
];

const FILTERS = [
  [/(?:los|las|a quienes?|quienes) (?:que )?no (?:rez|cre|me ador|me quier|teng?an? fe)\w*|(?:who|that) (?:do not|don't|dont) (?:pray|believe|worship)|ateos|nonbelievers|unbelievers|infieles/, (c) => (c.belief?.faith ?? 0) < 0.35],
  [/(?:los|las|quienes) (?:que )?(?:rez|cre|me ador|me quier)\w*|creyentes|fieles|devotos|(?:who|that) (?:pray|believe|worship)|believers|the faithful/, (c) => (c.belief?.faith ?? 0) >= 0.35],
  [/(?:los|las) (?:que )?(?:tienen hambre|pasan hambre|hambrient[oa]s)|the (?:hungry|starving)/, (c) => c.needs.food < 0.45],
  [/(?:los|las) (?:que )?(?:esten |estan )?(?:herid[oa]s|enferm[oa]s|lastimad[oa]s|mal de salud)|the (?:sick|wounded|injured|ill)/, (c) => c.health < 0.9 || Boolean(c.illness)],
  [/(?:los|las) (?:que )?(?:esten |estan )?(?:trist[e]s|deprimid[oa]s|bajonead[oa]s)|the (?:sad|depressed)/, (c) => c.mood < 0.5],
  [/(?:los|las) (?:que )?(?:esten |estan )?(?:sol[oa]s|solter[oa]s)|the (?:lonely|single)/, (c) => !c.partnerId],
  [/(?:los|las) (?:viej|ancian|abuel)[oa]?i?t?[oa]?s|the (?:old|elderly)/, (c) => (c.age ?? 0) >= 55],
  [/(?:los|las) (?:jovenes|chic[oa]s|pib[ea]s|nin[oa]s)|the (?:young|kids|children)/, (c) => (c.age ?? 99) < 28],
  [/(?:los|las) (?:que )?(?:duermen|esten durmiendo|estan durmiendo|dormid[oa]s)|the sleeping|(?:who|that) (?:are asleep|sleep)/, (c) => Boolean(c.sleeping)],
  [/(?:los|las) (?:vag|perezos)[oa]s|(?:los|las) que no (?:trabajan|laburan|hacen nada)|the lazy/, (c) => (c.temper?.diligent ?? 0.5) < 0.45],
  [/las (?:mujeres|minas|chicas)|the (?:women|girls)|all women/, (c) => c.look?.gender === "f"],
  [/los (?:hombres|varones|tipos)|the (?:men|boys|guys)|all men/, (c) => c.look?.gender === "m"],
];

export function targetsOf(ctx, { dead = false, allowAll = true } = {}) {
  const { sim, masked, people, memory, selection } = ctx;
  const except = masked.match(/(?<![a-z])(?:menos|excepto|salvo|except|but not)(?: a)? §/);
  if (HALF.test(masked)) {
    const pool = [...livingCitizens(sim)].sort((a, b) => hashSeed(a.id) - hashSeed(b.id));
    return { ref: pool.slice(0, Math.ceil(pool.length / 2)).map((c) => c.id), group: true };
  }
  const matching = !people.length && FILTERS.find(([pattern]) => pattern.test(masked));
  if (matching) {
    const ids = livingCitizens(sim).filter(matching[1]).map((c) => c.id);
    return ids.length ? { ref: ids.length > 1 ? ids : ids[0], group: ids.length > 1 } : null;
  }
  if (isGroup(masked)) {
    if (except) {
      const skip = people.filter((p) => p.index > except.index).map((p) => p.citizen.id);
      return { ref: livingCitizens(sim).map((c) => c.id).filter((id) => !skip.includes(id)), group: true };
    }
    return { ref: "all", group: true };
  }
  for (const [pattern, score] of SUPERLATIVES) {
    if (!pattern.test(masked)) continue;
    const best = [...livingCitizens(sim)].sort((a, b) => score(a) - score(b))[0];
    if (best) return { ref: best.id };
  }
  if (people.length) {
    let ids = [...new Set(people.map((p) => p.citizen.id))];
    if (dead) ids = ids.map((id) => {
      const c = sim.citizens.find((x) => x.id === id);
      return c.alive === false ? id : sim.citizens.find((x) => x.alive === false && fold(x.name).split(" ")[0] === fold(c.name).split(" ")[0])?.id ?? id;
    });
    return { ref: ids.length > 1 ? ids : ids[0] };
  }
  if (W("alguien|cualquiera|a uno|someone|somebody|anyone|a random villager").test(masked)) {
    const pool = livingCitizens(sim);
    if (pool.length) return { ref: pool[Math.floor(sim.time) % pool.length].id };
  }
  const plural = /[a-z]{2,}(?:les|los|las)(?![a-z])|(?<![a-z])(?:les|ellos|ellas|them|estos|esos)(?![a-z])/.test(masked);
  if (W("este|esta|ese|esa|this one|that one|this|that").test(masked) && selection.citizen) return { ref: selection.citizen.id };
  if (memory.people && (!plural || Array.isArray(memory.people) || memory.people === "all")) return { ref: memory.people };
  if (selection.citizen && !plural) return { ref: selection.citizen.id };
  if (plural && allowAll) return { ref: "all", group: true };
  return null;
}

export const each = (ref) => (Array.isArray(ref) && ref.length <= 6 ? ref : [ref]);

const SPANS = [[W("tod[ao] (?:la |una )?semana|una semana|all week|a week"), 168], [W("para siempre|forever|sin parar|non ?stop"), 240], [W("todo el dia|un dia entero|all day|hasta manana|until tomorrow"), 24], [W("toda la noche|all night"), 10], [W("un rat(?:o|ito)|a while|a bit"), 3]];

export function durationOf(text) {
  for (const m of text.matchAll(NUMERIC_UNIT)) {
    const n = findNumbers(m.groups.n)[0]?.value;
    if (n === undefined) continue;
    return { hours: Math.min(240, n * (/^d/.test(m.groups.unit) ? 24 : 1)), index: m.index, length: m[0].length };
  }
  for (const [span, hours] of SPANS) {
    const m = span.exec(text);
    if (m) return { hours, index: m.index, length: m[0].length };
  }
  return null;
}

export function countFor(text, hit, { plural = 5, one = 1 } = {}) {
  const n = numberBefore(text, hit.index);
  const crowd = text.match(/(?<![a-z])(?:(ejercito|horda|army|horde|plaga|swarm)|(jauria|manada|rebano|pack|flock|herd))(?![a-z])/);
  if (crowd && (n === null || n <= 1)) return crowd[1] ? 12 : 6;
  if (n !== null && n > 0) return Math.round(n);
  if (W("muchos|muchas|un monton|lots|many").test(text)) return 12;
  if (FILL.test(text)) return 14;
  return isPlural(hit.word) && !/(?<![a-z])(?:un|una|a|an|el|la) $/.test(text.slice(0, hit.index)) ? plural : one;
}

export const sizeOf = (text, small, normal, large, huge) => (BIG.test(text) ? huge : LARGE.test(text) ? large : SMALL.test(text) ? small : normal);

export function defaultWild(sim) {
  const c = sim.world.center;
  for (const [dx, dy] of [[14, -8], [-14, -8], [12, 12], [-13, 11], [0, -17], [17, 0], [0, 17], [-17, 0]]) {
    const p = { x: c.x + dx, y: c.y + dy };
    if (sim.world.isWalkable(Math.floor(p.x), Math.floor(p.y))) return p;
  }
  return { ...c };
}
