import { SPECIES_WORDS, firstWord } from "./lexicon.js";
import { W } from "./grammar.js";
import { isHarmful } from "./harm.js";

const OPENING = /^[\s,.:¡!]*(?:(?:por favor|please|che|dale|bueno|ok|ahora|now|dios|god|y|and|entonces|then|ya|mira|escucha|escuchame|tambien|also|hey|ey|eh|despues|luego|rapido|just|boludo|loco|amigo|mejor|quiza|tal vez)(?![\p{L}])[\s,]*)+/u;
const WITHOUT = /(?<![\p{L}])(?:sin (?:que )?[a-z]+(?:ar|er|ir|arl[aeo]s?|erl[aeo]s?|irl[aeo]s?|en|an)(?![a-z])|without (?:[a-z]+ )?[a-z]+ing(?![a-z])).*$/u;
const NOT_THEM = /[\s,]*(?:(?:y|pero|and|but) )?(?:no|not) (?:a )?(?:§+(?:[\s,]*(?:y|e|ni|and|or)?\s*(?:a )?§+)*)\s*$/u;
const WHICH_ONES = /(?<=\S.*)(?<![a-z])(?:a |al )?(?:los|las|quienes|who|that) (?:que )?(?:(?:no|nunca|never|do not|don't|dont|does not|doesn't) )?(?:rezan|creen|adoran|quieren|believe|pray|worship)(?![a-z])/g;
const WHO_DO_NOT = /(?<![a-z])(?:(?:a |al )?(?:los|las|el|la|quien|quienes|who|that) (?:que )?(?:no|nunca|never|do not|don't|dont|does not|doesn't) [a-z]+)/g;
const STILL = /(?<![a-z])(?:no|never|don't|dont|do not) (?:\S+ )?(?:dej\w+|par\w+|stop) (?:de )?(?!que(?![a-z]))/g;
const DENIAL = W("no|not|nadie|ningun[oa]?|nunca|jamas|ni|tampoco|sin|nada de|cero|evit\\w*|imped\\w*|impid\\w*|basta|don't|dont|doesn't|won't|never|nobody|no one|without|avoid|prevent|(?:dej|par|ces)\\w* de|(?:para|pare|paren|parala|corta|cortala|corten) con|stop|(?:sac|quit|par|fren)\\w* (?:el|la|los|las) (?:rayo|meteor|incend|fueg)\\w*|(?:termin|acab|cort)\\w* con (?:la|las|el|los|tanta|tantas|tanto|tantos) (?:muert|matan|guerr|violen|sangr|pelea|asesin|incend|fueg|rayo|meteor|torment|pest|plag)\\w*|dejen? (?:en paz|tranquil\\w*)");
const ABSENCE = /(?<![a-z])(?:no (?:quede|queden|haya|hayan|sobreviva|sobrevivan|exista|existan)|no dejes? (?:a )?(?:nadie|ni|ningun[oa]?|nada|piedra|vivo|§+ (?:con )?viv)|no quiero (?:ver )?(?:(?:a )?nadie vivo|mas|ni un[oa]?|a nadie mas)|basta de|nada de|no mas|ni un[oa]?|no more|leave (?:no one|nobody|nothing)|let no one (?:live|survive)|no one (?:survives|lives|left)|nobody (?:survives|lives|left))(?![a-z])/;
const NOBODY_LEFT = /(?<![a-z])(?:no (?:quede|sobreviva|haya|dejes|quiero (?:que quede|ver)) (?:a )?nadie(?: mas)?(?: (?:vivo|con vida|en pie))?|(?:leave|let) (?:no one|nobody) (?:alive|live|survive)|(?:no one|nobody) (?:survives|is left alive))\s*$/;
const ALIVE = W("viv[oa]s?|con vida|en pie|sobreviv\\w*|alive|standing|surviv\\w*|quede|queden|left|dejes?");
const VIOLENCE = W("mat\\w*|asesin\\w*|muert\\w*|mueran?|muri\\w*|morir\\w*|quem\\w*|destru\\w*|romp\\w*|tal(?:en|ar|e|es)|rob\\w*|inund\\w*|incend\\w*|fuego|kill\\w*|die|dies|dead|death\\w*|burn\\w*|destroy\\w*");

const POLITE = /^[\s¿]*(?:(?:por favor|please|che|y|and|dios|god)[\s,]+)*(?:(?:me|nos|le|les|lo|la|los|las|se) )?(?:podes|podrias|puedes|podras|queres(?! que)|querrias|haces|haceme|traes|das|pones|mandas|haras|traerias|harias|can you|could you|would you|will you)(?![a-z])/;
const SPOKEN_ORDER = /^[\s¿¡]*(?:(?:por favor|che|y|dios)[\s,]+)*(?:\p{L}*á|hacé|poné|traé|encendé|prendé|\p{L}{2,}(?:me|nos))(?![\p{L}])/iu;
const PAST = W("(?:mat|quem|destro[zs]|tir|mand|atac|incendi|derrumb|castig|lastim|inund|rob|fulmin|tal|mir|pas|cay|ca|mur|destru|romp|sufr|viv|perd)(?:o|aste|aron|io|iste|ieron|eron|yo|yeron)|cayo|cayeron|murio|murieron|destruyo|destruyeron|fue|fueron|hubo|estaba|estaban|was|were|killed|died|burned|burnt|fell|destroyed|happened|attacked|did");
const PAST_ACCENT = /(?<!\p{L})\p{L}{2,}(?:ó|aron|ieron|eron)(?!\p{L})/iu;
const REMARK = /^\s*(?:§|(?:yo|me|te|se|le|les|nos|el|la|los|las|mi|mis|tu|tus|hoy|ayer|todos|todas|esta|estan|estoy|ando|soy|son|es|hay(?! que)|parece|creo|pienso|tengo|tiene|tienen|temo|perdon|perdona|disculp\w*|prometo|juro|espero|ojala|gracias|que (?:lindo|linda|pena|triste|lastima|horrible|bueno|mal|raro)|(?:matar|quemar|destruir|morir|killing|dying) .*(?:es|seria|esta mal|is|would be)|i|i'm|im|we|they|he|she|it|there|everyone|sorry|thanks|the|my|if|what|ella|ellos|ellas|nosotros|cuidado|guarda|ojo)(?![\p{L}]))/u;
const COMMANDED = /(?<![\p{L}])(?:(?:mat|quem|destru|romp|derrib|elimin|borr|sac|prend|pon|tir|mand|parti|fulmin|incendi|ahog|inund|castig|mald|asesin|liquid|aniquil|extermin|llev|hac|da|dal|quit)[a-z]*(?:lo|la|los|las|le|les|melo|selo|sela)|que §|que (?:se |le |les )?(?:muera|mueran|caiga|caigan|arda|ardan|queme|quemen|sufra|sufran|mate|maten|haya|pierda|tenga|pele)[a-z]*|(?:tiene|tienen) que|deben? (?:morir|sufrir|arder)|must|has to|have to|needs? to|should (?:die|burn|suffer|fight|hate)|a (?:morir|pelear|sufrir)|te (?:pido|ruego|ordeno|digo) que|i (?:want|need|order|wish|command)|i'd like|me gustaria)(?![\p{L}])/u;
const WHOEVER = /^\s*(?:(?:el|la|los|las) que|quien|quienes|whoever|anyone who|rather than|instead of|en vez de|en lugar de|antes de|soñe|sone|(?:i )?dream)(?![a-z])/;
const CONFESSED = /(?<!\p{L})(?:so[ñn]|mat|quem|tir|mand|lanc|incendi|castigu|inund|pens|olvid)é(?!\p{L})/iu;
const RETOLD = /(?<![a-z])(?:dic[ea]n?|dijo|dijeron|cuenta|cuentan|cree|creen|crea|crean|quiere que|quieren que|suena|says?|que (?:viene|vienen|vino|cayo|cae|caen)|said|thinks?|thought|fears?|hopes?|(?:tiene|tienen|tengo|da|dan|dio|con) miedo|temor|is afraid|are afraid|scared of|gusta|gustan|likes?|risa|laugh\w*|laughter|se (?:muere|mueren|muero)|me (?:muero|mata|matas)|esta[ns]? muert[oa]s?|estoy muert[oa]|va a|van a|voy a|vas a|going to|quiere (?:matar|quemar|destruir|morir)|quieren (?:matar|quemar|destruir|morir)|wants? to)(?![a-z])/;
const HARM_WORD = "(?:muertes?|muertos?|morir|muera|mueran|matar\\w*|matanzas?|meteoritos?|meteoros?|rayos?|incendios?|fuegos?|llamas|quem\\w+|destruccion|inundacion|dying|death|killing|meteors?|lightning|fire|flood)";
const SECONDHAND = new RegExp(`(?<![a-z])(?:por|contra|contr|cuidado con|guarda con|antes de(?: que)?|despues de(?: que)?|en vez de|en lugar de|miedo (?:a|de)|susto de|recuerdo de|olvid\\w* (?:de )?|cuent\\w* (?:de|del|sobre)|(?<!(?:lluvia|tormenta|cielo|monton|par|docena|ganas|bola|bolas) )de(?:l)?|sobre|from|about|for|before|after|instead of|of)(?: (?:el|la|los|las|un|una|the|a|que))? ${HARM_WORD}(?![a-z])`);
const BY_MEANS = /(?<![a-z])(?:a punto de|de un|de una|through|by) (?:rayo|muerte|fuego)/;
const EASING = W("proteg\\w*|protej\\w*|salv\\w*|cuid(?:a|alo|ala|en|e|ar)|libr(?:a|e|alo|ala) (?:a|de)|apag\\w*|extingui\\w* (?:el|los) (?:fuego|incendio)\\w*|fren(?:a|e|en|ar)|deten\\w*|fren[ae]\\w*|consol\\w*|llor\\w*|olvid\\w*|record\\w*|acord\\w*|acuerd\\w*|perdon\\w*|disculp\\w*|protect|save|spare|extinguish|put out|prevent|comfort|mourn|forget|remember|forgive|sorry|reza\\w*|enterr\\w*|entierr\\w*|estatua|monumento|statue|monument|desvi\\w*|de largo|lejos|curen? de|(?<!(?:solo|solamente|unicamente|only) (?:§+ )?)(?:sobreviv\\w*|surviv\\w*)");
const SPARED_FIRST = /(?<![a-z])(?:mat|quem|destru|romp|kill|burn|destroy)[a-z]*(?![a-z]).*(?:salvo|menos|excepto|except|but not)/;
const GENTLE_ORDERS = new Set(["relax", "rest", "defend", "celebrate", "pray", "wander", "sleep", "eat", "heal", "talk", "give", "go"]);

const strip = (text) => text.replace(OPENING, "").replace(WHICH_ONES, " ");
const blank = (text, from, to) => text.slice(0, from) + " ".repeat(to - from) + text.slice(to);

export function withoutExceptions(ctx) {
  let next = ctx;
  for (const pattern of [WITHOUT, NOT_THEM]) {
    const found = pattern.exec(next.masked);
    if (!found) continue;
    const [from, to] = [found.index, found.index + found[0].length];
    if (pattern === NOT_THEM && !next.people.some((p) => p.index < from)) continue;
    next = { ...next, masked: blank(next.masked, from, to), text: blank(next.text, from, to), original: blank(next.original, from, to), people: next.people.filter((p) => p.index < from) };
  }
  return next;
}

export const isDenied = (masked) => DENIAL.test(masked.replace(WHO_DO_NOT, " ").replace(STILL, " "));

export function stanceOf({ masked, original, asked = false }) {
  if (asked && !POLITE.test(masked) && !SPOKEN_ORDER.test(original)) return "question";
  if (isDenied(masked)) return "spared";
  const said = strip(masked);
  if (WHOEVER.test(said) || CONFESSED.test(original)) return "told";
  if (REMARK.test(said) && !COMMANDED.test(said)) return "told";
  if (RETOLD.test(said) || (SECONDHAND.test(said) && !BY_MEANS.test(said))) return "told";
  if (EASING.test(said) && !SPARED_FIRST.test(said)) return "told";
  return (PAST.test(said) || PAST_ACCENT.test(original)) && !/^\s*(?:mat|quem|castig|destru|kill|burn|elimin|ech)[a-z]* (?:a |al |the |el |la |los |las )/.test(said) ? "told" : null;
}

const WOUND = "(?:(?:mat|muer|muri|asesin|quem|incendi|destru|romp|toqu|lastim|fulmin|castig|sufr|tumb|kill|burn|destroy|hurt|harm|strik|meteor)\\p{L}*|mor(?:ir|t)\\p{L}*|toc(?:ar|an|a|o)\\p{L}*|heri(?:d|r)\\p{L}*|hier(?:a|e)\\p{L}*|dano|rayos?|caigan?|die|dies|dying|death|touch|lightning)";
const HARM_DENIED = new RegExp(`(?<!\\p{L})(?:no|not|don't|dont|doesn't|nunca|jamas|never|nadie|nobody|no one|ni|tampoco|ningun[oa]?|cero|sin|nada de|without|(?:evit|impid|fren|dej|par|cort)\\p{L}*|basta de|avoid|prevent|stop)(?:\\s+[^\\s,.;:!?]+){0,4}?\\s+${WOUND}(?!\\p{L})`, "u");
const HARM_ORDERED = /(?<!(?:^|[^\p{L}])(?:no|ni|nunca|jam[aá]s|sin|tampoco)\s(?:(?:me|se|le|les|lo|la|los|las)\s)?)(?<!\p{L})(?:(?:mat|quem|fulmin|castig|incendi|tir|mand|elimin|borr|arras|revent|liquid|aplast|ahog|cag|raj|sac)á|(?:part|destru|hund|her)í|romp[eé]|prend[eé]|hac[eé]|(?:mat|quem|fulmin|castig|incendi|tir|mand|elimin|borr|arras|revent|liquid|aplast|ahog|carg|raj|sac|part|destru|hund|romp|prend|hac)[aeiáéí](?:me|te|se)?(?:lo|la|los|las|le|les))(?!\p{L})|(?:^|[,.;:!]\s*|(?:^|\s)(?:and|please|just|then|so)\s+)(?:kill|burn|destroy|strike|smite|drop|wipe|crush)(?!\p{L})/iu;

export function soundsUnasked({ masked, original }, stance) {
  if (stance === "question") return "whole";
  if (!stance || HARM_ORDERED.test(original)) return null;
  if (stance === "spared") return HARM_DENIED.test(masked) ? "part" : null;
  return COMMANDED.test(strip(masked)) ? null : "whole";
}

export const wantsNoneLeft = (masked) => ABSENCE.test(masked) && !VIOLENCE.test(masked) && (ALIVE.test(masked) || Boolean(firstWord(SPECIES_WORDS, masked)));
export const wantsNobodyLeft = (masked) => NOBODY_LEFT.test(masked) && !VIOLENCE.test(masked);
const wipesOut = (action, masked) => !VIOLENCE.test(masked) && (action.power === "kill" ? wantsNobodyLeft(masked) : ABSENCE.test(masked) && !action.fire);

function survivesDenial(action, ctx) {
  switch (action.power) {
    case "whisper": case "omen": case "law": case "repeal": case "heal": case "revive": case "finish_building": return true;
    case "need": return action.amount > 0;
    case "stock": return action.amount > 0 && LACKING.test(ctx.masked);
    case "bond": return !action.love && !action.fight;
    case "weather": return action.weather === "clear" || !firstWord({ sky: SKY }, ctx.masked);
    case "command": return GENTLE_ORDERS.has(action.action?.action);
    case "destroy": return ["wolf", "bear"].includes(action.target) || wipesOut(action, ctx.masked);
    case "kill": return wipesOut(action, ctx.masked);
    default: return false;
  }
}
const SKY = ["lluvia", "llueva", "llover", "nieve", "nevar", "nevada", "tormenta", "tormentas", "niebla", "nubes", "rain", "snow", "storm", "storms", "fog"];

const BLAZE = W("fuegos?|incendios?|llamas|quem\\w+|ard(?:e|en|iendo)|fire|fires|flames|blaze|burn\\w*");
const LACKING = W("falt\\w*|acab\\w*|agot\\w*|termin\\w*|run out|lack\\w*");
const REPORTED = new Set(["spawn_animal", "spawn_villager", "build", "plant", "terraform"]);
const hurts = (action) => isHarmful(action) || action.fight;

export function contradicts(stance, actions, ctx) {
  if (!stance || !actions.length) return false;
  if (stance === "question") return true;
  if (stance === "spared") return !actions.every((action) => survivesDenial(action, ctx));
  return actions.some(hurts) || ((PAST_ACCENT.test(ctx.original) || PAST.test(ctx.masked) || CONFESSED.test(ctx.original) || BLAZE.test(ctx.masked)) && actions.some((action) => REPORTED.has(action.power)));
}

const UNHARMED = /(?<![a-z])(?:pase nada|salgan? (?:herid|lastimad)[oa]s?|sufran?|hagan? dano|(?:gets?|is|be) hurt|harm(?:s|ed)?)(?![a-z])/;
const DYING = W("muer\\w*|muri\\w*|morir\\w*|muertes?|die|dies|dying|death");
const KEEP_ALIVE = W("sobreviva\\w*|sobreviv(?:a|an)|(?:se )?salv(?:e|en) de (?:la muerte|morir)|viv(?:a|an) (?:para siempre|eternamente)|survives?|live forever");
export function isPleaForLife(ctx) {
  if (KEEP_ALIVE.test(ctx.masked) && !/(?<![a-z])(?:no|solo|solamente|unicamente|only|nadie|nobody)(?![a-z])/.test(ctx.masked)) return true;
  if (ctx.stance === "spared" && UNHARMED.test(ctx.masked)) return true;
  return ctx.stance === "spared" && DYING.test(ctx.masked) && !W("mat\\w*|kill\\w*|peleas?").test(ctx.masked) && !firstWord(SPECIES_WORDS, ctx.masked);
}

const ILLNESS = W("pestes?|plagas?|epidemias?|enfermedad(?:es)?|enferm\\w*|fiebres?|gripe|virus|plagues?|disease|fever|sick\\w*|ill|flu");
const LEAVING = W("se (?:vaya|vayan|termine|terminen|acabe|acaben|pase|corte|cure|curen)|desaparezc\\w*|par(?:e|en|a)|cur(?:a|e|en|ar)|sac(?:a|ale|ales)|quit(?:a|ale|ales)|elimin\\w*|erradic\\w*|termin(?:a|e) con|acab(?:a|e) con|end|cure|away|remove|stop");
export const isPleaForHealth = (ctx) => ILLNESS.test(ctx.masked) && !/(?<![a-z])mand/.test(ctx.masked) && (["spared", "told"].includes(ctx.stance) || LEAVING.test(ctx.masked));

const QUENCH = W("apag\\w*|extin\\w*|que pare\\w*|par(?:a|e|en)|fren(?:a|e|en)|deten\\w*|se (?:termine|acabe|corte)|put out|stop|extinguish");
const ABLAZE = W("hay (?:un |mucho )?(?:fuego|incendio)|se (?:quema|queman|esta quemando|estan quemando|incendia|incendian)|(?:esta|estan) (?:en llamas|ardiendo|quemandose)|(?:is|are) (?:on fire|burning)|there is a fire");
export const isPleaAgainstFire = (ctx) => (BLAZE.test(ctx.masked) && QUENCH.test(ctx.masked)) || (ctx.stance === "told" && ABLAZE.test(ctx.masked));
