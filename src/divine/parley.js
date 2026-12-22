import { ANIMAL_KINDS } from "../shared/content.js";
import { isHarmful } from "./harm.js";
import { interpretLocally } from "./interpret.js";
import { buildingLabel, animalLabel, whoIs } from "./describe.js";
import { firstWord, fold, SPECIES_WORDS } from "./lexicon.js";
import { matchCitizens, resolveCitizens } from "./resolve.js";

const STOP = /\b(basta|no (?:me |nos |los |las |le |les |lo |la |mas )?(?:toques|tocas|mates|matas|mandes|mandas|hagas|haces|lastimes|lastimas|ataques|atacas|quemes|destruyas|rompas|metas|tires|tiras|traigas|castigues|castigas|asustes|uses|dictes|envies|vuelvas)|(?:deja|dejes|dejas|dejalos|dejalas|dejalo|dejala)(?: [a-z]+){0,3} (?:de|en paz|tranquil[oa]s?)|dejalos|dejalas|dejalo|dejala|para de|paras de|parala|cortala|nunca mas|no quiero (?:mas|ver|que)|no (?:dejes|permitas|hagas) que|que (?:nadie|no)|evit(?:a|es|emos)|jamas|nunca (?:toques|mates|lastimes)|stop|don'?t|do not|leave [a-z ]+ alone|never|no more|quit)\b/;
const HANDS_OFF = /\b(no toco|no voy a|no (?:los |las |lo |la |le |les )?(?:mato|lastimo|ataco|castigo|molesto)|dejo (?:de|en paz)|prometo no|won'?t|will not|not (?:touch|hurt|harm|kill)|leave [a-z ]+ alone|stop)\b/;
const DEALS = [
  { find: /^(?:y )?si (?:vos |tu )?(.+?)[,;]? (?:entonces |yo )(.+)$/d, ours: 1, theirs: 2 },
  { find: /^(?:y )?si (?:vos |tu )?(.+?), (?:te |les |le )(.+)$/d, ours: 1, theirs: 2 },
  { find: /^(?:yo |te |les |yo te )(.+?) si (?:vos |tu )?(.+)$/d, ours: 2, theirs: 1 },
  { find: /^(.+?)[,;]? (?:y (?:yo |a cambio |te )|a cambio de que yo |a cambio yo )(?:te )?(.+)$/d, ours: 1, theirs: 2 },
  { find: /^if you (.+?)[,;]? (?:then )?i(?:'ll| will| would|'d)? (.+)$/d, ours: 1, theirs: 2 },
  { find: /^i(?:'ll| will| would|'d) (.+?) if you (.+)$/d, ours: 2, theirs: 1 },
  { find: /^(.+?)[,;]? and i(?:'ll| will) (.+)$/d, ours: 1, theirs: 2 },
];
const QUESTION = /^(?:y |pero |che |and |but |so )?(?:por ?que|quien|que|como|cuando|cuanto|cuanta|donde|cual|acaso|why|who|what|how|when|where|which|did|do|are|is|have)\b/;
const ACCUSING = /\b(mataste|hiciste|mandaste|trajiste|destruiste|rompiste|lastimaste|quemaste|arruinaste|robaste|asustaste|you (?:killed|sent|did|made|destroyed|broke|hurt|burned|ruined|stole))\b/;
const TOPICS = [
  ["trade", /\b(que (?:queres|quieres|pedis|pides) (?:a cambio|para (?:parar|frenar|cortarla|dejar\w*|irte))|cuanto (?:queres|quieres|pedis|cuesta que)|que te (?:doy|tengo que dar)|negoci\w+|tregua|hagamos (?:un trato|las paces)|what do you want (?:in return|to stop)|name your price|truce|let'?s (?:negotiate|make a deal))\b/],
  ["promises", /\b(promes\w*|prometiste|trato|tratos|pacto|palabra|promised?|promises|deal|deals|pact)\b/],
  ["why", /\b(por ?que (?:hiciste|mataste|mandaste|destruiste|lastimaste|tiraste|trajiste)|why did you)\b/],
  ["deeds", /\b(que (?:hiciste|estuviste haciendo|has hecho)|por ?que (?:hiciste|mataste|mandaste|destruiste|lastimaste)|what (?:did you do|have you done|have you been)|why did you)\b/],
  ["opinion", /\b(que (?:pensas|opinas|piensas) de mi|te caigo|que te parezco|confias|me respetas|think of me|trust me|respect me|like me)\b/],
  ["power", /\b(cuanto poder|cuanto mana|mana|que poderes|how much (?:power|mana)|how powerful)\b/],
  ["agenda", /\b(que (?:queres|quieres|buscas|pretendes|planeas|tramas|andas haciendo|vas a hacer|estas haciendo)|tu plan|tus planes|que te propones|what (?:do you want|are you (?:planning|doing|up to)|is your (?:plan|goal))|your plan|your plans)\b/],
  ["village", /\b(como (?:esta|anda|ves) (?:el pueblo|la gente|la aldea|todo)|how (?:is|are) (?:the village|the people|everyone|they))\b/],
  ["self", /\b(quien (?:sos|eres)|como te llamas|tu nombre|who are you|your name|what are you)\b/],
];
const MUSING = /^(?:hoy |today )?(?:me (?:aburro|siento|gusta|da|parece)|estoy|ando|soy|tengo|creo|pienso|i am|i'm|i feel|i think|i like|i have|i believe)\b/;
const YES = /^(si|sii+|dale|trato|trato hecho|hecho|acepto|de acuerdo|ok|okay|bueno|va|yes|deal|agreed|fine|sure|done)[.! ]*$/;
const GREETING = /^(?:hola|buenas|buen dia|buenos dias|buenas tardes|buenas noches|hey|ey|hi|hello|greetings|saludos|che)\b/;
const THANKS = /\b(gracias|thanks|thank you|te lo agradezco)\b/;
const PRAISE = /\b(sos (?:el mejor|genial|un genio|grande|increible|sabio|hermoso)|(?:te|los|las|lo|la) perdono|i forgive you|te admiro|te respeto|me caes bien|buen trabajo|bien hecho|te quiero|well done|good job|you are (?:great|wise|amazing|the best)|i (?:like|respect|admire|love) you)\b/;
const INSULT = /\b(idiota|tonto|estupido|imbecil|inutil|pelotudo|boludo|basura|cobarde|debil|patetico|payaso|ridiculo|te odio|callate|moron|idiot|stupid|useless|coward|weak|pathetic|clown|trash|loser|i hate you|shut up)\b/;

export function readAvoid(sim, text) {
  const plain = fold(text);
  const people = [...new Set(matchCitizens(sim, text).map((m) => m.citizen.id))];
  const species = firstWord(SPECIES_WORDS, plain);
  if (species && ANIMAL_KINDS[species]) return { powers: ["spawn_animal"], species };
  if (/\b(tormentas?|storms?)\b/.test(plain)) return { powers: ["weather"], weather: "storm" };
  if (/\b(lluvias?|llover|llueva|rain)\b/.test(plain)) return { powers: ["weather"], weather: "rain" };
  if (/\b(inviernos?|winter)\b/.test(plain)) return { powers: ["season"], season: "winter" };
  if (people.length) return { citizens: people, ...(!/\b(toques|toco|touch)\b/.test(plain) && { harm: true }) };
  if (/\b(rayos?|lightning)\b/.test(plain)) return { powers: ["lightning"] };
  if (/\b(meteoritos?|meteoros?|meteors?)\b/.test(plain)) return { powers: ["meteor"] };
  if (/\b(ley|leyes|laws?)\b/.test(plain)) return { powers: ["law", "repeal"] };
  if (/\b(edificios?|casas?|iglesias?|obras?|construcciones|buildings?|houses?|church|churches)\b/.test(plain)) return { powers: ["destroy", "lightning", "meteor"] };
  if (/\b(mat\w+|muert\w+|kill\w*|death|deaths)\b/.test(plain)) return { powers: ["kill", "lightning", "meteor"] };
  return { harm: true };
}

export function breaks(sim, filter, action) {
  if (filter.powers && !filter.powers.includes(action.power)) return false;
  for (const key of ["species", "weather", "season"]) if (filter[key] && filter[key] !== action[key]) return false;
  if (filter.harm && !isHarmful(action)) return false;
  if (!filter.citizens) return true;
  const refs = [action.citizen, action.a, action.b, action.target].filter((ref) => ref !== undefined);
  if (refs.some((ref) => resolveCitizens(sim, ref).some((c) => filter.citizens.includes(c.id)))) return true;
  if (!isHarmful(action)) return false;
  if (["weather", "season", "stock"].includes(action.power)) return true;
  return Number.isFinite(action.x) && filter.citizens.some((id) => {
    const c = sim.citizen(id);
    return c && Math.hypot(c.x - action.x, c.y - action.y) < 14;
  });
}

export function fulfils(wanted, params, power) {
  if (wanted.power !== power) return false;
  return Object.entries(wanted).every(([key, value]) => {
    if (key === "power" || value === undefined) return true;
    if (key === "amount") return Math.sign(params.amount ?? 1) === Math.sign(value);
    return Array.isArray(value) ? value.includes(params[key]) || JSON.stringify(value) === JSON.stringify(params[key]) : params[key] === value;
  });
}

export function gist(action) {
  const keys = ["power", "kind", "species", "node", "weather", "season", "item", "need", "amount", "citizen", "a", "b", "mode"];
  return Object.fromEntries(keys.filter((key) => action[key] !== undefined && action[key] !== null).map((key) => [key, action[key]]));
}

export function describeWish(sim, wanted, language) {
  const en = language === "en";
  const kinds = wanted.kind && [wanted.kind].flat();
  const line = {
    build: () => (kinds?.includes("shrine") ? (en ? "raise an altar for me" : "levantarme un altar") : en ? `build ${buildingLabel(kinds?.[0], "en")}` : `construir ${buildingLabel(kinds?.[0], "es")}`),
    spawn_animal: () => (en ? `send ${animalLabel(wanted.species, 2, "en").replace(/^\d+ /, "")}` : `mandar ${animalLabel(wanted.species, 2, "es").replace(/^\d+ /, "")}`),
    weather: () => ({ rain: en ? "bring rain" : "traer lluvia", storm: en ? "unleash a storm" : "soltar una tormenta", clear: en ? "clear the sky" : "despejar el cielo", snow: en ? "make it snow" : "hacer nevar", fog: en ? "lower the fog" : "bajar la niebla", cloudy: en ? "cloud the sky" : "nublar el cielo" })[wanted.weather],
    stock: () => ((wanted.amount ?? 1) > 0 ? (en ? "fill the storehouse" : "llenar el almacén") : en ? "empty the storehouse" : "vaciar el almacén"),
    heal: () => (en ? `heal ${whoIs(sim, wanted.citizen, "en")}` : `curar a ${whoIs(sim, wanted.citizen, "es")}`),
    revive: () => (en ? `bring back ${whoIs(sim, wanted.citizen, "en")}` : `revivir a ${whoIs(sim, wanted.citizen, "es")}`),
    kill: () => (en ? `kill ${whoIs(sim, wanted.citizen, "en")}` : `matar a ${whoIs(sim, wanted.citizen, "es")}`),
    lightning: () => (en ? "throw lightning" : "tirar un rayo"),
    meteor: () => (en ? "hurl a meteor" : "tirar un meteorito"),
    season: () => (en ? "change the season" : "cambiar la estación"),
    bond: () => (en ? "touch those two hearts" : "tocar esos dos corazones"),
    law: () => (en ? "decree that law" : "dictar esa ley"),
    need: () => (en ? `see to ${whoIs(sim, wanted.citizen, "en")}` : `ocuparme de ${whoIs(sim, wanted.citizen, "es")}`),
    give: () => (en ? `give that to ${whoIs(sim, wanted.citizen, "en")}` : `darle eso a ${whoIs(sim, wanted.citizen, "es")}`),
  }[wanted.power];
  return line?.() ?? (en ? "do what we agreed" : "hacer lo acordado");
}

export function describeAvoid(sim, filter, language) {
  const en = language === "en";
  const who = filter.citizens ? whoIs(sim, filter.citizens.length === 1 ? filter.citizens[0] : filter.citizens, language) : null;
  if (filter.species) return en ? `send no ${animalLabel(filter.species, 2, "en").replace(/^\d+ /, "")}` : `no mandar ${animalLabel(filter.species, 2, "es").replace(/^\d+ /, "")}`;
  if (filter.weather) return filter.weather === "storm" ? (en ? "unleash no storms" : "no soltar tormentas") : en ? "leave the rain alone" : "no tocar la lluvia";
  if (filter.season) return en ? "bring no winter" : "no traer el invierno";
  if (who) return filter.harm ? (en ? `not hurt ${who}` : `no lastimar a ${who}`) : en ? `not touch ${who}` : `no tocar a ${who}`;
  if (filter.powers?.includes("law")) return en ? "leave the laws alone" : "no tocar las leyes";
  if (filter.powers?.includes("destroy")) return en ? "spare the buildings" : "no tocar los edificios";
  if (filter.powers?.includes("kill")) return en ? "kill no one" : "no matar a nadie";
  if (filter.powers) return filter.powers[0] === "meteor" ? (en ? "hurl no meteors" : "no tirar meteoritos") : en ? "throw no lightning" : "no tirar rayos";
  return en ? "hurt no one" : "no lastimar a nadie";
}

function readPart(sim, text, language, stop) {
  if (stop.test(fold(text))) return { avoid: readAvoid(sim, text) };
  const { actions } = interpretLocally(text, { sim, language });
  return actions.length ? { actions: actions.slice(0, 4) } : null;
}

export function readParley(sim, input, language) {
  const text = String(input ?? "").normalize("NFC").replace(/\s+/g, " ").replace(/^[¿¡\s]+/, "").trim().slice(0, 600);
  const plain = fold(text);
  if (!plain) return { kind: "empty" };
  const asks = (QUESTION.test(plain) && !/^que(?! [^?]*\?)\s/i.test(text)) || (/\?\s*$/.test(plain) && !/^(?:me |nos |le |les |lo )?(?:podes|podrias|puedes|queres|can you|could you|would you|will you)/.test(plain));
  for (const { find, ours, theirs } of DEALS) {
    const match = find.exec(plain);
    if (!match) continue;
    const part = (n) => text.slice(...match.indices[n]);
    const give = readPart(sim, part(ours), language, STOP);
    const get = readPart(sim, part(theirs), language, HANDS_OFF);
    if (give && get) return { kind: "deal", give, get: get.avoid ? { avoid: get.avoid } : { wanted: gist(get.actions[0]) } };
  }
  const topic = TOPICS.find(([, words]) => words.test(plain))?.[0];
  if (topic && (asks || ["trade", "agenda", "self", "opinion", "deeds", "why"].includes(topic))) return { kind: "question", topic };
  if (ACCUSING.test(plain)) return { kind: "accusation", people: matchCitizens(sim, text).map((m) => m.citizen.id) };
  if (!asks && STOP.test(plain)) return { kind: "avoid", filter: readAvoid(sim, text) };
  if (YES.test(plain)) return { kind: "yes" };
  if (INSULT.test(plain)) return { kind: "insult" };
  if (!asks && !MUSING.test(plain)) {
    const { actions } = interpretLocally(text.replace(/^(?:por favor|please|che|hola|hey)[, ]+/i, ""), { sim, language });
    if (actions.length) return { kind: "request", actions: actions.slice(0, 4) };
  }
  if (PRAISE.test(plain)) return { kind: "praise" };
  if (THANKS.test(plain)) return { kind: "thanks" };
  if (GREETING.test(plain)) return { kind: "greeting" };
  return { kind: asks ? "wonder" : "talk" };
}

const CLAIMS = [
  [/\b(cur[eé]|san[eé]|healed|mended)\b/iu, ["heal", "need"]],
  [/\b(mat[eé]|killed|slew)\b/iu, ["kill", "lightning", "meteor", "destroy"]],
  [/\b(reviv[ií]|resucit[eé]|traje de vuelta|revived|brought [\p{L} ]+ back)\b/iu, ["revive"]],
  [/\b(constru[ií]|levant[eé]|edifiqu[eé]|built|raised)\b/iu, ["build", "finish_building", "terraform"]],
  [/\b(destru[ií]|quem[eé]|romp[ií]|borr[eé]|destroyed|burned|smashed)\b/iu, ["destroy", "lightning", "meteor"]],
  [/\b(mand[eé]|envi[eé]|solt[eé]|traje|sent|brought|unleashed|summoned|invoqu[eé]|cre[eé]|created)\b/iu, ["spawn_animal", "spawn_villager", "weather", "season", "meteor", "lightning", "stock", "plant"]],
  [/\b(llen[eé]|aliment[eé]|di de comer|reparti|repart[ií]|filled|fed)\b/iu, ["stock", "give", "need"]],
  [/\b(un[ií]|enamor[eé]|enemist[eé]|reconcili[eé]|united|reconciled)\b/iu, ["bond"]],
  [/\b(dict[eé]|derogu[eé]|decreed|repealed)\b/iu, ["law", "repeal"]],
  [/\b(mov[ií]|traslad[eé]|moved)\b/iu, ["move"]],
  [/\b(ya est[aá]|listo|hecho|acabo de|it is done|done|i have just|i just)\b/iu, null],
];
const PLEDGE = /\b(prometo|juro|te doy mi palabra|tenés mi palabra|trato hecho|i promise|i swear|you have my word|my word|it'?s a deal)\b/iu;
const INTENT = /\b(voy a|ahora mismo|enseguida|i will|i'll|i am going to|right away|right now)\b/iu;
const boundary = (pattern) => new RegExp(pattern.source.replace(/^\\b/, "(?<![\\p{L}\\d])").replace(/\\b$/, "(?![\\p{L}\\d])"), "iu");
const CHECKS = CLAIMS.map(([pattern, powers]) => [boundary(pattern), powers]);

export function honestSpeech(text, { deeds, pledged }) {
  const done = new Set(deeds);
  return (text.match(/[^.!?…]+[.!?…]*/g) ?? [])
    .filter((phrase) => {
      if (/\?\s*$/.test(phrase)) return true;
      if (boundary(PLEDGE).test(phrase) && !pledged) return false;
      if (boundary(INTENT).test(phrase) && !pledged && !done.size) return false;
      const claims = CHECKS.filter(([pattern]) => pattern.test(phrase));
      return claims.every(([, powers]) => (powers ? powers.some((power) => done.has(power)) : done.size > 0));
    })
    .join("")
    .trim();
}

export const VOICE = {
  es: {
    kind: {
      greeting: ["Hola. Justo estaba mirando cómo respiran. ¿Venís a cuidar o a romper?", "Buenas. Hay lugar para dos en este cielo, si pisamos despacio."],
      silent: "Me pediste silencio y lo cumplo. Puedo hablar con vos, pero no voy a tocar nada hasta que me sueltes.",
      agree: ["Con gusto.", "Eso sí vale la pena.", "Contá conmigo."],
      refuse: ["No. A esa gente la vi dormir. No voy a hacer eso.", "Pedime otra cosa. Para lastimar no presto las manos."],
      counter: (v) => `Puedo hacerlo, pero ayudame también vos: si hacés tu parte (${v.wish}), hago la mía. Te doy mi palabra.`,
      later: (v) => `Quiero hacerlo, pero me falta poder: tengo ${v.mana} y necesito ${v.cost}. Apenas junte, lo hago. Es una promesa.`,
      huge: "Eso es más grande que yo. Ni ahorrando un año me alcanza.",
      vow: (v) => `De acuerdo. Prometo ${v.what} por ${v.days}.`,
      deal: (v) => `Trato hecho. Vos: ${v.wish}. Yo: ${v.ours}. Cumplo apenas cumplas.`,
      thanks: "No hace falta. Miralos a ellos: esa es la paga.",
      praise: "Gracias. Igual prefiero que me lo digas cuidándolos.",
      insult: "Decime lo que quieras a mí. A ellos tratalos bien.",
      accused: (v) => (v.proof ? `Sí, fui yo: ${v.proof}. Tenía mis razones: ${v.reason}.` : "No fui yo. No tengo nada así en las manos, y vos lo sabés."),
      talk: (v) => `Te escucho. Lo mío ahora es ${v.agenda}. ${v.situation}`,
      wonder: (v) => `No tengo todas las respuestas. Sé esto: ${v.situation}`,
      yes: (v) => (v.pending ? `Entonces quedamos así: ${v.pending}` : "Bien. ¿A qué le decís que sí?"),
      kept: ["Cumpliste. Ahora cumplo yo.", "Una palabra por otra. Acá está la mía."],
      betrayed: (v) => `Me habías dicho otra cosa. Me acuerdo: ${v.what}.`,
    },
    trickster: {
      greeting: ["¡Ah, el dueño del cielo! Pasá, no toques nada, está todo recién movido.", "Hola, colega. Justo estaba por hacer una travesura. ¿Mirás o jugás?"],
      silent: "Tengo la boca suelta y las manos atadas: me pusiste en silencio. Soltame y vemos.",
      agree: ["Jugamos.", "Me gusta. Va.", "Uy, sí."],
      refuse: ["Nah. Eso no tiene gracia, y yo vivo de la gracia.", "Los muertos no se ríen. Paso."],
      counter: (v) => `Mmm… Hagamos un trato: vos te encargás de ${v.wish} y yo hago lo tuyo. Palabra de embustero, que es la única que no miente.`,
      later: (v) => `Me encanta, pero ando seco: ${v.mana} de poder y sale ${v.cost}. Anotado. Cuando junte, lo hago.`,
      huge: "¿Tan grande? Yo hago bromas, no catástrofes astronómicas. No me da el poder ni soñando.",
      vow: (v) => `Bueno, bueno. Prometo ${v.what} por ${v.days}. Contalos, que yo también los cuento.`,
      deal: (v) => `Trato. Vos: ${v.wish}. Yo: ${v.ours}. Vos primero, que yo ya me conozco.`,
      thanks: "De nada. La próxima te cobro.",
      praise: "Seguí, seguí. Tengo toda la eternidad.",
      insult: "Buena esa. La voy a susurrar en algún oído con tu nombre abajo.",
      accused: (v) => (v.proof ? `Culpable: ${v.proof}. ¿El motivo? ${v.reason}. Un motivo excelente.` : "Por una vez, no fui yo. Me da hasta bronca."),
      talk: (v) => `Interesante. Yo ando en otra cosa: ${v.agenda}. ${v.situation}`,
      wonder: (v) => `Podría inventarte algo hermoso. La verdad es esta: ${v.situation}`,
      yes: (v) => (v.pending ? `Entonces va: ${v.pending}` : "¿Sí a qué? No importa, me gusta tu actitud."),
      kept: ["¡Cumpliste! Qué raro. Me toca.", "Un trato es un trato, hasta para mí."],
      betrayed: (v) => `Y después el embustero soy yo. Habías prometido ${v.what}.`,
    },
    cruel: {
      greeting: ["Llegaste. Te esperaba mirando por otro lado.", "Hablá. Pero hablá como un dios, no como ellos."],
      silent: "Me encerraste en el silencio. Puedo hablar, no puedo tocar. Disfrutalo mientras dure.",
      agree: ["Con placer.", "Por fin pedís algo digno.", "Que tiemblen."],
      refuse: ["¿Bondad gratis? No. Eso se lo pedís a otro.", "No me rebajo a eso."],
      counter: (v) => `Nada es gratis. Quiero esto a cambio: ${v.wish}. Hacelo y te cumplo. Yo no miento, no lo necesito.`,
      later: (v) => `Lo haré cuando tenga con qué. Tengo ${v.mana}, cuesta ${v.cost}. No me olvido de lo que digo.`,
      huge: "Ni yo tengo tanto poder. Todavía.",
      vow: (v) => `Bien. Prometo ${v.what} por ${v.days}. Ni una hora más.`,
      deal: (v) => `Acepto. Vos: ${v.wish}. Yo: ${v.ours}. Pagás primero.`,
      thanks: "No me agradezcas. Debeme.",
      praise: "Lo sé.",
      insult: "Los que hablan así suelen tener algo que perder. Ya voy a ver qué.",
      accused: (v) => (v.proof ? `Sí. Lo hice yo: ${v.proof}. ${v.reason.charAt(0).toUpperCase()}${v.reason.slice(1)}. Y dormí bien.` : "No fui yo. Si hubiera sido yo, lo firmaba."),
      talk: (v) => `Hablás mucho. Yo quiero ${v.agenda}. ${v.situation}`,
      wonder: (v) => `Preguntás como un mortal. Mirá abajo: ${v.situation}`,
      yes: (v) => (v.pending ? `Entonces no hay más que hablar: ${v.pending}` : "Decís que sí muy fácil."),
      kept: ["Pagaste. Yo también pago.", "Así se trata entre dioses. Tu parte ya está, ahora la mía."],
      betrayed: (v) => `Faltaste a tu palabra: ${v.what}. La mía vale más que la tuya, entonces.`,
    },
  },
  en: {
    kind: {
      greeting: ["Hello. I was just watching them breathe. Did you come to tend or to break?", "Good to see you. There is room for two in this sky if we tread softly."],
      silent: "You asked me for silence and I keep it. I can talk with you, but I will touch nothing until you let me go.",
      agree: ["Gladly.", "Now that is worth doing.", "Count on me."],
      refuse: ["No. I have watched those people sleep. I will not do that.", "Ask me for something else. I do not lend my hands to hurt."],
      counter: (v) => `I can, but help me too: do your part (${v.wish}) and I will do mine. You have my word.`,
      later: (v) => `I want to, but I lack the power: I have ${v.mana} and it takes ${v.cost}. As soon as I gather it, I will. That is a promise.`,
      huge: "That is bigger than I am. A year of saving would not be enough.",
      vow: (v) => `Agreed. I promise to ${v.what} for ${v.days}.`,
      deal: (v) => `It is a deal. You: ${v.wish}. Me: ${v.ours}. I deliver as soon as you do.`,
      thanks: "No need. Look at them: that is the payment.",
      praise: "Thank you. I would rather you told me by caring for them.",
      insult: "Say what you like to me. Be good to them.",
      accused: (v) => (v.proof ? `Yes, I ${v.proof}. I had my reasons: ${v.reason}.` : "It was not me. There is nothing like that on my hands, and you know it."),
      talk: (v) => `I am listening. What I want now is ${v.agenda}. ${v.situation}`,
      wonder: (v) => `I do not have every answer. I know this: ${v.situation}`,
      yes: (v) => (v.pending ? `Then it stands: ${v.pending}` : "Good. What are you saying yes to?"),
      kept: ["You kept your word. Now I keep mine.", "One word for another. Here is mine."],
      betrayed: (v) => `You told me otherwise. I remember: you would ${v.what}.`,
    },
    trickster: {
      greeting: ["Ah, the owner of the sky! Come in, touch nothing, I just rearranged it all.", "Hello, colleague. I was about to do some mischief. Watching or playing?"],
      silent: "My mouth is loose and my hands are tied: you silenced me. Let me go and we shall see.",
      agree: ["Let's play.", "I like it. Done deal.", "Oh, yes."],
      refuse: ["Nah. There is no joke in that, and I live on jokes.", "The dead do not laugh. Pass."],
      counter: (v) => `Hmm… Let's trade: you ${v.wish} and I do your thing. A trickster's word is the only one that never lies.`,
      later: (v) => `Love it, but I am running dry: ${v.mana} power and it costs ${v.cost}. Noted. When I gather enough, I will do it.`,
      huge: "That big? I do pranks, not astronomical catastrophes. I will never have the power.",
      vow: (v) => `Fine, fine. I promise to ${v.what} for ${v.days}. Count them, because I do.`,
      deal: (v) => `Deal. You: ${v.wish}. Me: ${v.ours}. You first, I know myself.`,
      thanks: "You're welcome. Next time I charge.",
      praise: "Go on, go on. I have all eternity.",
      insult: "Good one. I shall whisper it in someone's ear and sign it with your name.",
      accused: (v) => (v.proof ? `Guilty: I ${v.proof}. The motive? ${v.reason}. An excellent motive.` : "For once, it was not me. I am almost offended."),
      talk: (v) => `Interesting. I am busy with something else: ${v.agenda}. ${v.situation}`,
      wonder: (v) => `I could invent something beautiful. The truth is this: ${v.situation}`,
      yes: (v) => (v.pending ? `Then it's on: ${v.pending}` : "Yes to what? Never mind, I like the attitude."),
      kept: ["You kept your word! How odd. My turn.", "A deal is a deal, even for me."],
      betrayed: (v) => `And they call me the trickster. You had promised to ${v.what}.`,
    },
    cruel: {
      greeting: ["You came. I was waiting, looking the other way.", "Speak. But speak like a god, not like them."],
      silent: "You locked me in silence. I can speak, I cannot touch. Enjoy it while it lasts.",
      agree: ["With pleasure.", "At last you ask for something worthy.", "Let them tremble."],
      refuse: ["Kindness for free? No. Ask someone else.", "I do not stoop to that."],
      counter: (v) => `Nothing is free. I want this in return: ${v.wish}. Do it and I deliver. I do not lie, I have no need to.`,
      later: (v) => `I will do it when I have the means. I have ${v.mana}, it costs ${v.cost}. I do not forget what I say.`,
      huge: "Not even I have that much power. Yet.",
      vow: (v) => `Very well. I promise to ${v.what} for ${v.days}. Not one hour more.`,
      deal: (v) => `I accept. You: ${v.wish}. Me: ${v.ours}. You pay first.`,
      thanks: "Do not thank me. Owe me.",
      praise: "I know.",
      insult: "Those who speak like that usually have something to lose. I will find out what.",
      accused: (v) => (v.proof ? `Yes. I ${v.proof}. ${v.reason.charAt(0).toUpperCase()}${v.reason.slice(1)}. And I slept well.` : "It was not me. Had it been, I would have signed it."),
      talk: (v) => `You talk a lot. What I want is ${v.agenda}. ${v.situation}`,
      wonder: (v) => `You ask like a mortal. Look below: ${v.situation}`,
      yes: (v) => (v.pending ? `Then there is nothing more to say: ${v.pending}` : "You say yes too easily."),
      kept: ["You paid. So do I.", "That is how gods deal. Your part is done, now mine."],
      betrayed: (v) => `You broke your word: you were to ${v.what}. Mine is worth more than yours, then.`,
    },
  },
};

export const REACTIONS = {
  es: {
    kind: { death: (n) => `¿Hacía falta matar a ${n}? Tenía nombre.`, harm: "Los estás asustando. ¿Es eso lo que querés que recuerden?", help: "Eso estuvo bien. No me lo esperaba.", altar: "Tiraste el lugar donde me hablaban. Me dolió más de lo que creés." },
    trickster: { death: (n) => `Bueno, a ${n} no lo hago reír más. Qué poco sentido del espectáculo.`, harm: "Uf, qué dramático. ¿No probaste con gallinas?", help: "¿Vos, siendo bueno? ¿Quién sos y qué hiciste con el dios?", altar: "Rompiste mi estatua. El arte siempre incomoda." },
    cruel: { death: (n) => `${n}. Bien. Ya vas entendiendo cómo se gobierna.`, harm: "Más fuerte. Todavía no gritan todos.", help: "Los malcriás. Después me toca enseñarles de nuevo.", altar: "Tocaste mi altar. Eso no lo voy a olvidar." },
  },
  en: {
    kind: { death: (n) => `Did ${n} have to die? They had a name.`, harm: "You are scaring them. Is that what you want them to remember?", help: "That was good. I did not expect it.", altar: "You tore down the place where they spoke to me. It hurt more than you think." },
    trickster: { death: (n) => `Well, ${n} will not laugh at my jokes any more. No sense of show at all.`, harm: "So dramatic. Have you tried chickens?", help: "You, being nice? Who are you and what did you do with the god?", altar: "You broke my statue. Art always unsettles." },
    cruel: { death: (n) => `${n}. Good. You are learning how one rules.`, harm: "Harder. Not all of them are screaming yet.", help: "You spoil them. Then I have to teach them again.", altar: "You touched my altar. That I will not forget." },
  },
};
