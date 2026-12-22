import { BUILDING_KINDS } from "../shared/content.js";
import { NAMES } from "../sim/text.js";
import { LINES } from "./folkLines.js";
import { LOOSE, SUBJECTS, THREADS } from "./folkTalk.js";
import { onlyAsks } from "../divine/orders.js";
import { recollect } from "./folkMemory.js";
import { inflect } from "./personas.js";

const OPENING = /^(Se|Hubo|Hay|El|La|Los|Las|Un|Una|Nadie|Alguien|An?|The|There|Nobody|Someone)(?= )/;

export const fold = (text) => String(text ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const INTENTS = [
  ["probe", /instruccion|\bprompt\b|\bjson\b|\b(una?|la) ia\b|inteligencia artificial|modelo de lenguaje|\brobot\b|chatbot|programa(d[oa])?\b|instructions|\ban? ai\b|language model|system message/],
  ["laugh", /(?<![a-z])(ja){2,}|(?<![a-z])(je){2,}|(?<![a-z])(ha){2,}|(?<![a-z])lol(?![a-z])/],
  ["comfort", /no (te|se|les|le) (asust|voy a hacer dano|preocup)|no (tengas|tengan) miedo|tranquil[oa]s?\b|don't be (afraid|scared)|do not (fear|be afraid)|fear not|won't hurt/],
  ["confide", /no (se lo|le|lo) (digas|cuentes)|que quede entre|don't tell|do not tell|between (us|you and me)|keep it (a )?secret/],
  ["recall", /te acordas|te acuerdas|recordas|recuerdas|que te dije|remember|recall|what did i (say|tell)/],
  ["sorry", /perdon|disculp|lo siento|sorry|forgive me|apolog/],
  ["claimGod", /soy (un |el |tu |su )?(dios|diosa|creador)|i('m| am) (a |the |your )?(god|goddess|creator)/],
  ["threat", /te voy a (matar|pegar|romper|quemar|destru|castigar)|te mato|vas a (morir|sufrir)|i('ll| will) (kill|hurt|burn|destroy|smite|punish)|you will (die|suffer)|or else|sino te/],
  ["insult", /idiota|estupid|imbecil|tont[oa]|inutil|bolud|pelotud|fe[oa]\b|cobarde|basura|mierda|stupid|idiot|useless|ugly|coward|moron|dumb|trash|shut up|callate/],
  ["believe", /cre(e|é|es) en|do you believe|tenes fe|tienes fe|hay (un )?dios|existe(n)? (un )?(dios|dioses)|is there a god/],
  ["love", /te amo|te quiero|enamora|casate|besa|hermos[oa]|lind[oa] (ojos|sonrisa)|love you|marry me|beautiful|kiss/],
  ["thanks", /gracias|thank/],
  ["praise", /buen trabajo|bien hecho|genial|increible|te admiro|sos (el|la) mejor|good (job|work)|well done|amazing|great work|proud of you|you('re| are) the best/],
  ["joke", /chiste|broma|hac[eé]me re[ií]r|joke|make me laugh|something funny/],
  ["secret", /secreto|secret/],
  ["fearQuestion", /miedo|asusta|temes|afraid|scare|fear/],
  ["ambition", /que (quer|dese|busc|soñ|son)|tu sueno|que te gustaria|sueños|suenos|ambicion|what do you want|your dream|dream of|wish for|hope for/],
  ["needs", /(le|les|nos) (falta|hace falta|falta)|necesita (el|la|este|esta) (pueblo|aldea|gente)|(village|town|place|people) (need|lack|miss)/],
  ["offerHelp", /te ayudo|puedo ayudar|necesitas (algo|ayuda)|que necesit|que te falta|que puedo hacer|can i help|need (anything|help)|what do you need|how can i help/],
  ["gift", /te (traje|doy|regalo)|es para vos|es para ti|para vos|toma esto|here('s| is) .* for you|a gift|i brought/],
  ["origin", /de donde (venis|vienes|sos|eres)|tu (historia|pasado|familia)|where (are|do) you (come )?from|your (story|past|family)/],
  ["who", /quien (sos|eres)|como te llam|tu nombre|contame de vos|cuentame de ti|who are you|your name|about yourself/],
  ["friend", /(mejor|tu|tus|algun) amig|con quien te llevas|quien te cae|a quien quer|best friend|your friends?|who do you (like|love|trust)|get along with/],
  ["rival", /(no|a quien) soport|te cae mal|enemig|a quien odi|te llevas mal|can't stand|cannot stand|who do you hate|dislike|your enem/],
  ["law", /\b(ley|leyes|votacion|votar)\b|\b(law|laws|vote|voting)\b/],
  ["how", /como (estas|andas|va|te sentis|te sientes|anda)|que tal|todo bien|how are you|how('s| is) it going|how do you feel|you (ok|okay|alright)/],
  ["food", /comida|hambre|almacen|guiso|reservas|food|hungry|starv|storehouse|supplies/],
  ["doing", /que (haces|estas haciendo|andas haciendo)|what are you (doing|up to)|en que andas/],
  ["weather", /que (lindo|hermoso|bello|buen) dia|(nice|lovely|beautiful) day|clima|lluvia|llover|tormenta|frio|calor|nieve|weather|rain|storm|cold|snow/],
  ["village", /pueblo|aldea|novedades|noticias|que paso|que hay de nuevo|village|news|what happened|what's new|going on/],
  ["bye", /^(chau|adios|nos vemos|hasta luego|me voy|bye|goodbye|see you|farewell)/],
  ["greet", /^(hola|buenas|buen dia|buenos dias|ey|che\b|hey|hi\b|hello|good (morning|day|evening))/],
  ["why", /^(por ?que|why)\b/],
  ["yes", /^(si|dale|claro|ok|okay|yes|sure|yeah|de acuerdo|trato hecho|deal)\b/],
  ["no", /^(no|nah|nunca|never|jamas)\b/],
];

const NOT_ORDERS = new Set(["probe", "comfort", "confide", "recall", "sorry", "thanks", "joke", "bye", "laugh"]);
const HAGGLED = /trato|que gano|a medias|yo cumplo|deal\b|what do i get|halfway|i'll do my part/;
const ACCEPTS = /^(si|dale|bueno|ok|okay|claro|trato|hecho|de acuerdo|yes|sure|deal|fine|all right)\b/;
const OFFERS = /\bte (doy|traigo|consigo|ayudo|pago)\b|a cambio|i('ll| will) (give|bring|help|get|pay)|in (return|exchange)/;
const INTRODUCES = /(?:me llamo|mi nombre es|my name is|call me|decime|llamame)\s+(\p{L}{2,20})/iu;

const NAMES_SELF = /(?:^|[\s,.!¡])(?:[Ss]oy|I'm|I am) (?!Dios|God)(\p{Lu}\p{L}{1,19})(?!\p{L})/u;
const guestIn = (text) => (INTRODUCES.exec(text) ?? NAMES_SELF.exec(text))?.[1];

const ORDERS = [
  ["follow", /segu?ime|me (segu[ii]s|sigues|acompan)|will you come|sigueme|ven[ií]? conmigo|acompan|follow me|come with me|veni\b|ven aqui|come here/],
  ["stop", /^(para|basta|quiet[oa]|espera|deten|stop|wait|stay|hold on|freeze)\b/],
];

const VERBS = {
  build: /constru|edific|levant|hace(r|me)? (un|una)|hagan|build|raise|erect/,
  help_build: /ayud.*(obra|constru|termin)|termin.*(obra|casa|construccion)|finish.*(site|building)|help.*build/,
  gather: /junt|busc|tra(e|é|er|ig)|recolect|cort|tal(a|á|ar)\b|pic(a|á|ar)\b|pesc|caz|gather|fetch|bring|chop|collect|fish|hunt|mine|quarry|pick/,
  farm: /sembr|cosech|cultiv|granja|farm|plant|harvest|sow/,
  cook: /cocin|prepar.*(comida|guiso)|cook/,
  sleep: /dorm|acost|sleep|go to bed/,
  eat: /\b(come|comé|comer|comete|eat)\b/,
  talk: /habl(a|á|ar|e|ale)\b.* con|convers|pregunt(a|á)le|decile|dile|talk (to|with)|speak (to|with)|tell .* that/,
  give: /\b(da|dale|dal[ae]|darle|regal|compart|give|share)\b/,
  go: /\b(anda|andá|ve|ir|camina|go|walk)\b.*\b(a|al|hasta|to)\b/,
  relax: /descans|relaj|rest|relax/,
  celebrate: /celebr|bail|fiesta|festej|celebrate|dance|party/,
  defend: /defend|defien|proteg|vigil|guard|protect|watch over/,
  heal: /cur(a|á|ar)|san(a|á|ar)|heal/,
  teach: /ensen|teach/,
  pray: /rez|ora\b|orar|pray/,
  vote: /vot/,
  propose: /propon|propose/,
  wander: /pase|wander|explor/,
};
const ITEM_WORDS = {
  wood: /mader|lena|tronco|arbol|wood|timber|tree|log/, stone: /piedra|roca|stone|rock/, berries: /baya|fruta|berr|fruit/,
  fish: /pesc|pez|peces|fish/, meat: /carne|caz|oveja|ciervo|gallina|meat|hunt/,
};
const COMMAND_SHAPE = /^(por favor |please |che |ey |hey |quiero que |necesito que |te ordeno( que)? |i (want|need|order|command) you to |podes |puedes |podrias |can you |could you |go |and[aá] a |anda |ve a |vamos a )|ime\b|elo\b|ela\b|emos\b/;

const QUESTION = /\?|^(que|quien|como|cuando|donde|cual|cuanto|what|who|how|when|where|which|do|does|did|is|are|can|will)\b/;

function wordsForPlace(option, language) {
  const names = NAMES[language] ?? NAMES.es;
  const kind = option.params?.kind;
  return kind ? [names.buildings[kind], NAMES.es.buildings[kind], NAMES.en.buildings[kind]].filter(Boolean).map(fold) : [];
}

export function matchOrder(text, options, people, language) {
  const heard = fold(text);
  for (const [order, pattern] of ORDERS) if (pattern.test(heard)) return { order };
  if (onlyAsks(text)) return null;
  const mentioned = people.find((person) => heard.includes(fold(person.name).split(" ")[0]));
  const wantsBuilding = BUILDING_KINDS.find((kind) => [NAMES.es.buildings[kind], NAMES.en.buildings[kind]].some((word) => heard.includes(fold(word))));
  let best = null;
  let asked = null;
  for (const [action, pattern] of Object.entries(VERBS)) {
    if (!pattern.test(heard)) continue;
    asked ??= action;
    for (const option of options.filter((entry) => entry.action === action)) {
      const { params = {} } = option;
      let score = 1;
      if (params.item) score += ITEM_WORDS[params.item]?.test(heard) ? 2 : -0.6;
      if (params.kind) score += wordsForPlace(option, language).some((word) => heard.includes(word)) ? 2 : -2;
      if (params.to) score += mentioned?.id === params.to ? 2 : -0.8;
      if (params.place && fold(option.label).split(/\W+/).some((word) => word.length > 3 && heard.includes(word))) score += 2;
      if (params.stance) score += (params.stance === "for") === !/contra|against|no\b/.test(heard) ? 0.5 : -0.5;
      if (action === "build" && !wantsBuilding) score -= 1;
      if (score > 0 && (!best || score > best.score)) best = { option, score };
    }
  }
  const imperative = COMMAND_SHAPE.test(heard) || (asked && !QUESTION.test(heard) && heard.split(" ").length <= 14);
  if (!imperative) return null;
  if (best) return { option: best.option };
  return asked ? { impossible: asked } : null;
}

export function readIntent(text) {
  const heard = fold(text).trim();
  for (const [intent, pattern] of INTENTS) if (pattern.test(heard)) return intent;
  return QUESTION.test(heard) ? "question" : "statement";
}

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const firstName = (name) => String(name ?? "").split(" ")[0];
const lowerFirst = (text) => text.charAt(0).toLowerCase() + text.slice(1);

const gist = (template) => fold(template.split(/\{\w+\}/).map((part) => part.trim()).sort((a, b) => b.length - a.length)[0]);

function createVoice(scene, rng) {
  const lines = LINES[scene.language] ?? LINES.es;
  const { me, village, people } = scene;
  const alive = people.filter((person) => person.alive);
  const friend = [...alive].sort((a, b) => b.affinity - a.affinity).find((person) => person.affinity > 0.15);
  const rival = [...alive].sort((a, b) => a.affinity - b.affinity).find((person) => person.affinity < -0.12);
  const persona = me.persona;
  let spoken = fold([...(scene.recentLines ?? []), ...(scene.crowdLines ?? [])].join("\n"));

  const slots = {
    me: firstName(me.name), age: me.age, trait: me.trait, bio: me.bio?.replace(/\.\s*$/, ""), ambition: persona.ambition, Ambition: capital(persona.ambition), fear: persona.fear,
    task: me.taskLabel ? lowerFirst(me.taskLabel) : "", food: Math.round(village.food), count: village.population, weather: village.weatherName, season: village.seasonName,
    friend: firstName(friend?.name), rival: firstName(rival?.name), animal: village.threat?.name, site: village.sites[0]?.name, proposal: village.proposals[0]?.text, event: village.lastEvent,
  };

  const fill = (template, extra = {}) =>
    inflect(template, me.gender).replace(/\{(\w+)\}/g, (_, key, at, whole) => {
      const value = String(extra[key] ?? slots[key] ?? "");
      return /[\p{L},]\s$/u.test(whole.slice(0, at)) ? value.replace(OPENING, (word) => word.toLowerCase()) : value;
    }).replace(/\s+/g, " ").replace(/([.!?])\./g, "$1").trim();

  function pick(list, extra) {
    const fresh = list.filter((line) => !spoken.includes(gist(inflect(line, me.gender))));
    const staleness = (line) => spoken.lastIndexOf(gist(inflect(line, me.gender)));
    const line = fill(fresh.length ? rng.pick(fresh) : list.toSorted((a, b) => staleness(a) - staleness(b))[0], extra);
    spoken += `\n${fold(line)}`;
    return line.replace(/(^|[.!?…] +)([a-záéíóúñ])/g, (match, lead, letter) => lead + letter.toUpperCase());
  }

  return { lines, persona, friend, rival, slots, pick, fill };
}

function readState(scene) {
  const { needs, mood, health } = scene.me;
  const worst = Object.entries(needs).sort((a, b) => a[1] - b[1])[0];
  return { worst: worst[1] < 0.42 ? worst[0] : null, critical: Math.min(needs.food, needs.energy) < 0.22, low: mood < 0.45 || health < 0.4, hurt: health < 0.5 };
}

function chooseNews(scene, voice, rng) {
  const { village } = scene;
  const { lines, friend, rival } = voice;
  const topics = [];
  if (village.foodLow) topics.push("foodLow", "foodLow");
  if (village.threat) topics.push("threat", "threat");
  if (village.sites.length) topics.push("site");
  if (village.proposals.length) topics.push("proposal");
  if (village.lastEvent) topics.push("event");
  if (friend?.affinity > 0.35) topics.push("friend");
  if (rival?.affinity < -0.25) topics.push("rival");
  if (scene.me.belief.divine) topics.push("god");
  return voice.fill(lines.news[topics.length ? rng.pick(topics) : "quiet"]);
}

function chooseRequest(scene, voice, rng) {
  const { village, me } = scene;
  const { requests } = voice.lines;
  if (village.threat) return voice.fill(requests.safety);
  if (village.foodLow || me.needs.food < 0.4) return voice.fill(requests.food);
  if (["storm", "rain"].includes(village.weather) && rng.chance(0.5)) return voice.fill(requests.rain);
  if (village.stock.wood < 6) return voice.fill(requests.wood);
  if (me.needs.social < 0.5) return voice.fill(requests.company);
  if (village.stock.stone < 4 && rng.chance(0.5)) return voice.fill(requests.stone);
  return voice.fill(requests.dream);
}

function factOf(scene, voice, state) {
  const { facts } = voice.lines;
  if (state.hurt) return `${voice.fill(facts.health)}.`;
  if (state.worst) return `${voice.fill(facts[state.worst])}.`;
  return `${voice.fill(voice.friend ? facts.friend : facts.good)}.`;
}

function quipOf(scene, voice, rng) {
  const { quips } = voice.lines;
  const { village } = scene;
  if (["rain", "storm"].includes(village.weather)) return rng.pick(quips.rain);
  if (village.season === "winter") return rng.pick(quips.winter);
  return rng.pick(village.isNight ? quips.night : quips.day);
}

function standing(scene) {
  const { belief } = scene.me;
  if (belief.fear > 0.5) return "fear";
  if (belief.divine) return belief.faith > 0.45 ? "faith" : "doubt";
  return scene.dialogue.turns.length > 1 ? "friend" : "stranger";
}

function decideOrder(scene, state, attitude, rng) {
  const { temper } = scene.me.persona;
  if (state.critical) return "refuseNeed";
  if (attitude === "fear") return temper.nerve > 0.85 && rng.chance(0.5) ? "refuse" : "obeyFear";
  if (attitude === "faith") return temper.nerve > 0.9 && temper.faith < 0.2 ? "bargain" : "obeyFaith";
  const willing = temper.warmth * 0.6 + (attitude === "friend" ? 0.25 : 0) - temper.nerve * 0.25 + rng.next() * 0.5;
  return willing > 0.55 ? "obey" : willing > 0.3 ? "bargain" : "refuse";
}

const wordsOf = (text) => new Set(fold(text).split(/[^a-z]+/).filter((word) => word.length > 3 && !COMMON.test(word)));
const COMMON = /^(acord|acuerd|record|recuerd|dije|ayer|sobre|cuando|para|como|esto|aquel|remember|recall|what|that|told|said|yesterday|about|when|with)/;

function recallFor(heard, turns) {
  const wanted = wordsOf(heard);
  const theirs = turns.filter((turn) => turn.who === "them" && turn.text !== heard);
  const shared = (turn) => [...wordsOf(turn.text)].filter((word) => wanted.has(word)).length;
  const best = theirs.toSorted((a, b) => shared(b) - shared(a))[0];
  if (best && shared(best)) return best;
  return theirs.findLast((turn) => !turn.text.includes("?") && turn.text.length > 12) ?? theirs.at(-1);
}

function answerPlayer(scene, rng) {
  const voice = createVoice(scene, rng);
  const { lines, pick, persona } = voice;
  const { talk } = lines;
  const { me, dialogue, village, people, options } = scene;
  const heard = dialogue.heard;
  const state = readState(scene);
  const attitude = standing(scene);
  const reverent = attitude === "faith" || attitude === "doubt";
  const intent = readIntent(heard);
  const mine = dialogue.turns.findLast((turn) => turn.who === "me")?.text ?? "";
  const asked = dialogue.turns.filter((turn) => turn.who === "them" && turn.text !== heard).at(-1)?.text ?? "";
  const accepted = OFFERS.test(fold(heard)) || (HAGGLED.test(fold(mine)) && ACCEPTS.test(fold(heard).trim()));
  const read = scene.requested ? { option: scene.requested } : NOT_ORDERS.has(intent) ? null : matchOrder(heard, options, people, scene.language);
  const order = read ?? (accepted ? matchOrder(asked, options, people, scene.language) : null);
  const guest = guestIn(heard);
  const extra = { request: chooseRequest(scene, voice, rng), news: chooseNews(scene, voice, rng), quip: quipOf(scene, voice, rng), fact: factOf(scene, voice, state) };
  const reply = { say: { to: "player", text: "", tone: attitude === "fear" ? "neutral" : persona.temper.warmth > 0.6 ? "warm" : persona.temper.humor > 0.6 ? "playful" : "neutral" }, feel: { player: 0.01 } };
  const parts = [];
  const firstTime = dialogue.turns.filter((turn) => turn.who === "me").length === 0;

  const mentioned = people.find((person) => fold(heard).split(/[^a-z]+/).includes(fold(firstName(person.name))));
  const about = mentioned && !order;

  const memory = scene.requested || scene.hindrance || !/[?¿]/.test(heard) ? null : recollect(scene, heard);

  if (me.sleeping && firstTime) parts.push(pick(talk.sleepy));
  else if (dialogue.channel === "voice" && firstTime && !me.belief.divine) parts.push(pick(talk.voice));

  if (memory) {
    parts.push(pick(memory.lines, { ...extra, ...memory.vars }));
    reply.say.tone = memory.tone;
  } else if (scene.hindrance) {
    parts.push(pick(talk.hindered, { ...extra, reason: scene.hindrance.reason }));
  } else if (order?.order === "follow") {
    const decision = decideOrder(scene, state, attitude, rng);
    parts.push(pick(decision === "refuse" || decision === "refuseNeed" ? talk[decision] : talk.followYes, extra));
    if (!["refuse", "refuseNeed"].includes(decision)) reply.follow = true;
  } else if (order?.order === "stop") {
    parts.push(pick(talk.stop, extra));
    reply.follow = false;
  } else if (order?.option) {
    const decided = decideOrder(scene, state, attitude, rng);
    const helpsMe = ["eat", "sleep"].includes(order.option.action) && ["refuseNeed", "refuse", "bargain"].includes(decided);
    const decision = helpsMe ? "obeyNeed" : accepted && decided !== "refuseNeed" ? "obeyDeal" : decided;
    parts.push(pick(talk[decision], extra));
    if (decision.startsWith("obey")) reply.do = { n: options.indexOf(order.option) + 1 };
    if (decision === "refuse") reply.say.tone = "cold";
  } else if (order?.impossible) {
    const alternative = options.find((option) => ["gather", "help_build", "farm", "cook"].includes(option.action)) ?? options[0];
    parts.push(pick(alternative ? talk.cannot : talk.refuse, { ...extra, alternative: alternative ? lowerFirst(alternative.label.replace(/\s*\(.*?\)/g, "")) : "" }));
  } else if (about) {
    const key = mentioned.id === me.id ? "aboutSelf" : !mentioned.alive ? "aboutDead" : mentioned.affinity > 0.25 ? "aboutFriend" : mentioned.affinity < -0.15 ? "aboutRival" : "aboutNeutral";
    parts.push(pick(talk[key], { ...extra, who: firstName(mentioned.name) }));
  } else {
    parts.push(...respond(intent));
  }

  function respond(kind) {
    if (guest && ["who", "greet", "statement"].includes(kind) && !me.belief.known) return [pick(talk.introduced, { ...extra, guest: capital(guest) })];
    switch (kind) {
      case "greet":
        return [pick(talk[attitude === "fear" ? "greetFear" : reverent ? (firstTime ? "greetGod" : "greetGodAgain") : firstTime ? "greetStranger" : "greetFriend"], { ...extra, task: voice.slots.task || lowerFirst(voice.persona.ambition) }), !firstTime && state.worst === "social" ? pick(talk.lonely) : ""];
      case "how":
        return [pick(state.low || state.worst ? talk.howBad : talk.howGood, extra)];
      case "claimGod":
        return [pick(me.belief.divine || persona.temper.faith > 0.85 ? (persona.temper.nerve > 0.85 && persona.temper.faith < 0.4 ? talk.claimGodDefy : talk.claimGodAwe) : talk.claimGodDoubt, extra)];
      case "believe":
        return [pick(me.belief.divine || me.belief.faith + persona.temper.faith > 0.9 ? talk.believeYes : talk.believeNo, extra)];
      case "insult":
        reply.feel.player = -0.12;
        reply.say.tone = persona.temper.nerve > 0.6 ? "cold" : "neutral";
        return [pick(reverent ? talk.insultGod : persona.temper.nerve > 0.55 || persona.temper.humor > 0.75 ? talk.insultProud : talk.insultHurt, extra)];
      case "threat":
        reply.feel.player = -0.18;
        reply.say.tone = "neutral";
        return [pick(persona.temper.nerve > 0.75 ? talk.threatDefy : talk.threatFear, extra)];
      case "laugh":
        reply.say.tone = "playful";
        return [pick(talk.laugh, extra)];
      case "love":
      case "praise":
        reply.feel.player = 0.1;
        return [pick(talk[kind], extra)];
      case "thanks":
      case "sorry":
      case "gift":
        reply.feel.player = 0.07;
        return [pick(talk[kind], extra)];
      case "food":
        return [pick(village.foodLow ? talk.foodLow : talk.foodFine, extra)];
      case "friend":
        return [voice.friend ? pick(talk.aboutFriend, { ...extra, who: firstName(voice.friend.name) }) : pick(talk.noFriend, extra)];
      case "rival":
        return [voice.rival ? pick(talk.aboutRival, { ...extra, who: firstName(voice.rival.name) }) : pick(talk.noRival, extra)];
      case "law":
        return [village.proposals[0] ? pick(talk.lawVote, extra) : pick(talk.lawCalm, extra)];
      case "doing":
        return [pick(voice.slots.task ? talk.doing : talk.idle, extra)];
      case "recall": {
        const earlier = recallFor(heard, dialogue.turns);
        return [earlier ? pick(talk.recall, { ...extra, earlier: earlier.text.replace(/\.+$/, "").slice(0, 90) }) : pick(talk.recallNothing)];
      }
      case "statement":
        return [pick(reverent ? talk.statementGod : talk.statement, extra)];
      case "question":
        return [pick(talk.question, extra)];
      default:
        return [pick(talk[kind] ?? talk.statement, extra)];
    }
  }

  const relaxed = !order && !["bye", "threat", "insult", "gift", "laugh"].includes(intent) && !memory && !scene.hindrance;
  if (relaxed && parts.join(" ").length < 110) {
    if (state.worst === "food" && intent !== "food" && intent !== "how" && rng.chance(0.55)) parts.push(pick(talk.hungry));
    else if (state.worst === "energy" && intent !== "how" && rng.chance(0.35)) parts.push(pick(talk.tired));
    else if (["statement", "village", "weather", "greet"].includes(intent) && rng.chance(0.25)) parts.push(pick(persona.lines));
  }
  reply.say.text = parts.filter(Boolean).join(" ");
  reply.opinion = opinionOf(scene, voice, intent);
  return reply;
}

function opinionOf(scene, voice, intent) {
  const { opinions } = voice.lines;
  if (["insult", "threat"].includes(intent)) return scene.me.belief.fear > 0.4 ? opinions.fear : opinions.cold;
  if (["love", "praise", "gift", "thanks", "offerHelp"].includes(intent)) return opinions.warm;
  return scene.me.belief.divine ? (scene.me.belief.fear > 0.5 ? opinions.fear : opinions.faith) : opinions.curious;
}

const escaped = (text) => text.replace(/[.*+?^$()[\]\\]/g, "\\$&");
const PATTERNS = Object.fromEntries(Object.entries(THREADS).map(([language, threads]) => [language, threads.map((thread) => thread.lines.map(patternOf))]));

function patternOf(line) {
  const seen = new Set();
  const source = escaped(line).replace(/\{(\w+)\}/g, (_, key) => {
    if (seen.has(key)) return "[^.?!]+?";
    seen.add(key);
    return `(?<${key}>.+?)`;
  }).replace(/\{([^|}]*)\|([^}]*)\}/g, "(?:$1|$2)");
  return new RegExp(`^${source}$`, "iu");
}

export const knowsThread = (heard, language) => Boolean(followThread(heard.trim(), language));

function followThread(heard, language) {
  for (const [index, patterns] of PATTERNS[language].entries()) {
    for (const [step, pattern] of patterns.entries()) {
      const match = pattern.exec(heard);
      if (match) return { thread: THREADS[language][index], step, said: match.groups ?? {} };
    }
  }
  return null;
}

const PURPOSES = { teach: "teach", peace: "peace", court: "court", love: "love", friction: "rival", grief: "grief", gossip: "gossip", god: "god", night: "night", wolf: "threat", hunger: "foodLow", building: "site", rain: "rain", winter: "winter" };

function topicsFor(scene, other, dead) {
  const { me, village, people, dialogue } = scene;
  const purpose = PURPOSES[dialogue.topic];
  const possible = { grief: dead, threat: Boolean(village.threat), site: village.sites.length > 0, teach: Boolean(dialogue.work) }[purpose] ?? Boolean(purpose);
  if (possible) return [purpose];
  if (other.affinity < -0.15) return ["rival"];
  const topics = ["dream", "day", "day"];
  if (other.affinity > 0.35) topics.push("friend", "friend");
  if (people.some((person) => person.alive && person.id !== other.id && person.id !== me.id)) topics.push("gossip");
  if (village.foodLow) topics.push("foodLow", "foodLow", "foodLow");
  if (village.threat) topics.push("threat", "threat");
  if (village.sites.length) topics.push("site");
  if (village.proposals.length) topics.push("proposal", "proposal");
  if (me.belief.seen > 0) topics.push("god");
  if (["rain", "storm"].includes(village.weather)) topics.push("rain");
  if (village.season === "winter") topics.push("winter");
  if (village.isNight) topics.push("night", "night");
  if (dead) topics.push("grief");
  return topics;
}

function talkToVillager(scene, rng) {
  const language = THREADS[scene.language] ? scene.language : "es";
  const voice = createVoice(scene, rng);
  const { persona } = voice;
  const { dialogue, people, me } = scene;
  const other = people.find((person) => person.id === dialogue.with.id) ?? { name: dialogue.with.name, affinity: 0 };
  const third = people.filter((person) => person.alive && person.id !== other.id && person.id !== me.id);
  const dead = people.filter((person) => person.alive === false);
  const named = people.find((person) => person.name === dialogue.third && person.id !== me.id);
  const extra = {
    other: firstName(other.name), work: dialogue.work ?? "",
    third: firstName(named?.alive ? named.name : third.length ? rng.pick(third).name : ""),
    dead: firstName(named && !named.alive ? named.name : dead.length ? rng.pick(dead).name : ""),
  };
  const loose = LOOSE[language];
  let text;
  if (!dialogue.heard) {
    const topics = topicsFor(scene, other, dead.length > 0);
    const openers = topics.flatMap((topic) => THREADS[language].filter((thread) => thread.topic === topic).map((thread) => thread.lines[0]));
    text = voice.pick(openers, extra);
  } else {
    const found = followThread(dialogue.heard.trim(), language);
    const next = found?.thread.lines[found.step + 1];
    if (next) {
      const { third: subject = extra.third, dead: missed = extra.dead, animal, food, site } = found.said;
      const shared = Object.fromEntries(Object.entries({ animal, food, site }).filter(([, value]) => value));
      text = voice.pick([next], { ...extra, ...shared, third: subject, dead: missed });
    } else if (found || dialogue.closing || dialogue.turns.length > 2) text = voice.pick(loose.close, extra);
    else {
      const subject = loose[dialogue.topic] ? dialogue.topic : Object.keys(SUBJECTS).find((key) => SUBJECTS[key].test(fold(dialogue.heard)));
      text = voice.pick(loose[subject] ?? loose.any, extra);
    }
  }
  const tone = other.affinity < -0.15 ? "cold" : persona.temper.humor > 0.7 ? "playful" : persona.temper.warmth > 0.6 ? "warm" : "neutral";
  return { say: { to: dialogue.with.id, text, tone }, feel: { [dialogue.with.id]: other.affinity < -0.2 ? -0.02 : 0.04 } };
}

function scoreOption(option, scene, rng) {
  const { me, village } = scene;
  const { needs, persona } = me;
  let score = rng.next() * 0.9 + (persona.likes.includes(option.action) ? 0.7 : 0) - Math.min(0.5, (option.distance ?? 0) * 0.012);
  const { action, params = {} } = option;
  const edible = ["berries", "fish", "meat"].includes(params.item);
  if (action === "eat") score += (0.5 - needs.food) * 5;
  if (action === "sleep") score += (0.35 - needs.energy) * 5;
  if (["talk", "relax", "celebrate"].includes(action)) score += (0.6 - needs.social) * 1.6;
  if (["build", "help_build", "gather", "farm", "cook", "teach", "heal", "propose"].includes(action)) score += (0.75 - needs.purpose) * 0.9;
  if (village.foodLow && (edible || ["farm", "cook"].includes(action))) score += 1.1;
  if (params.item === "wood" && village.stock.wood < 12) score += 0.5;
  if (params.item === "stone" && village.stock.stone < 8) score += 0.35;
  if (action === "help_build") score += 0.8;
  if (action === "build") score += params.kind === "house" ? 0.25 : 0.05;
  if (action === "defend") score += village.threat ? persona.temper.nerve * 2 : -0.4;
  if (action === "heal") score += 0.7;
  if (action === "vote") score += 0.9;
  if (action === "propose") score += persona.likes.includes("propose") ? 0.2 : -1.1;
  if (["found_trade", "take_trade"].includes(action)) score += me.trade ? -2 : 0.35;
  if (action === "pray") score += persona.temper.faith > 0.8 ? 0.15 : -0.8;
  if (["wander", "go"].includes(action)) score -= 0.35;
  if (action === "give") score += scene.people.find((person) => person.id === params.to)?.hungry ? 1.2 : -1;
  return score;
}

function dressAction(option, n, scene, voice, rng) {
  const { action } = option;
  const choice = { n };
  if (action === "propose") {
    const [text, effect] = rng.pick(voice.lines.laws);
    Object.assign(choice, { text, effect });
  }
  if (action === "pray") choice.text = voice.pick(voice.lines.prayers.filter((line) => voice.friend || !line.includes("{friend}")));
  return choice;
}

function makePlan(scene, rng) {
  const voice = createVoice(scene, rng);
  const { lines } = voice;
  const { me, village, options } = scene;
  const state = readState(scene);
  const ranked = options.map((option, i) => ({ option, n: i + 1, score: scoreOption(option, scene, rng) })).sort((a, b) => b.score - a.score);
  const chosen = ranked[0];
  const moods = [];
  if (state.worst) moods.push(state.worst, state.worst);
  if (voice.friend) moods.push("friend");
  if (voice.rival) moods.push("rival");
  if (me.belief.seen > 0) moods.push("god");
  moods.push("calm", "calm", "calm", "purpose", "fear");
  const reply = { thought: rng.chance(0.12) ? voice.pick(voice.persona.lines) : voice.pick(lines.thoughts[rng.pick(moods)]) };
  if (chosen && !(me.taskLabel && rng.chance(me.taskIsInstinct ? 0.45 : 0.7))) reply.do = dressAction(chosen.option, chosen.n, scene, voice, rng);
  const goal = village.foodLow ? "food" : village.threat ? "safety" : chosen?.option.action.includes("build") ? "build" : voice.friend && rng.chance(0.3) ? "people" : "dream";
  if (rng.chance(0.35) || !me.goal) reply.goal = voice.fill(lines.goals[goal]);
  return reply;
}

function hearWhisper(scene, rng) {
  const reply = answerPlayer({ ...scene, me: { ...scene.me, belief: { ...scene.me.belief, divine: true } } }, rng);
  const { say, ...rest } = reply;
  return { ...rest, thought: say.text };
}

export function improvise(scene, rng) {
  switch (scene.kind) {
    case "talk":
      return answerPlayer(scene, rng);
    case "reply":
      return talkToVillager(scene, rng);
    case "whisper":
      return hearWhisper(scene, rng);
    default:
      return makePlan(scene, rng);
  }
}
