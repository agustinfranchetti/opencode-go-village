import { CHAT, MANNERS, LAWS, PRAYERS, THOUGHTS, TRADES, VOICES } from "./voices.js";

const FAMILIES = [
  [/glm/i, "GLM"], [/claude/i, "Claude"], [/gpt/i, "GPT"], [/deepseek/i, "DeepSeek"], [/kimi/i, "Kimi"], [/qwen/i, "Qwen"], [/muse/i, "Muse"], [/minimax/i, "MiniMax"], [/grok/i, "Grok"], [/mimo/i, "MiMo"],
  [/^hy/i, "Hy"], [/step/i, "Step"], [/longcat/i, "LongCat"], [/gemini/i, "Gemini"], [/amazon|ergo/i, "Amazon"], [/mistral/i, "Mistral"], [/subq/i, "DeepSeek"], [/beam/i, "Muse"], [/iceman/i, "Hy"],
];
const LEANING = { GLM: "accept", Claude: "bargain", GPT: "accept", DeepSeek: "refuse", Kimi: "bargain", Qwen: "bargain", Muse: "accept", MiniMax: "accept", Grok: "refuse", MiMo: "accept", Hy: "bargain", Step: "accept", LongCat: "refuse", Gemini: "accept", Amazon: "bargain", Mistral: "refuse" };

export const familyOf = (modelId) => FAMILIES.find(([pattern]) => pattern.test(modelId))?.[1] ?? "GLM";

export function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return (h ^ (h >>> 13)) >>> 0;
}

export function dice(seedText) {
  let state = hash(seedText);
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, pick: (list) => list[Math.floor(next() * list.length)], chance: (p) => next() < p };
}

const LABELS = {
  es: {
    who: /^Sos (.+?), \d+/m, ambition: /^Lo que más querés: (.+)$/m, body: /^VOS: (.+?); ánimo: ([^.]+)\./m, doing: /Estás: ([^.]+)\./, village: /^PUEBLO: (\d+) personas\. (\d+) porciones/m, low: /ALCANZA PARA MENOS/, lacks: /Falta: ([^.]+?)(?:;|\.\s|\.$)/m,
    sites: /En obra: ([^.(]+?) \(/, proposals: /Se vota: («.+?»)/, danger: /^PELIGRO: /m, near: "GENTE CERCA O CONOCIDA:", memories: "RECUERDOS:", options: "LO QUE PODÉS HACER YA", history: "LO QUE YA HABLARON:", already: "YA LO DIJISTE O PENSASTE",
    heard: /^TE DICE AHORA, (.+?): «([^»]*)»$/m, facing: /^Tenés enfrente a (.+?)\.$/m, partner: /^CON QUIÉN HABLÁS: (.+?) \((v\d+)\)\. (.*)$/m, about: /^DE QUÉ VA: (.+)$/m, close: /cerrala\.$/, whisper: /dentro de tu cabeza/, plan: /^¿Qué hacés ahora/m, mine: "Vos", hungry: /hambre|muriendo/, tired: /agotad|cansancio|sueño/, dead: /: murió/, night: /\(noche\)/,
    rival: /rivalidad|te cae mal/i, warm: /amistad|tu pareja|te cae bien/i,
  },
  en: {
    who: /^You are (.+?), \d+/m, ambition: /^What you want most: (.+)$/m, body: /^YOU: (.+?); mood: ([^.]+)\./m, doing: /Doing: ([^.]+)\./, village: /^VILLAGE: (\d+) people\. (\d+) portions/m, low: /LESS THAN A DAY/, lacks: /Lacking: ([^.]+?)(?:;|\.\s|\.$)/m,
    sites: /Being built: ([^.(]+?) \(/, proposals: /Up for vote: («.+?»)/, danger: /^DANGER: /m, near: "PEOPLE NEARBY OR KNOWN:", memories: "MEMORIES:", options: "WHAT YOU CAN DO RIGHT NOW", history: "WHAT YOU TWO SAID BEFORE:", already: "ALREADY SAID OR THOUGHT",
    heard: /^THEY SAY NOW, (.+?): «([^»]*)»$/m, facing: /^In front of you is (.+?)\.$/m, partner: /^YOU ARE TALKING WITH: (.+?) \((v\d+)\)\. (.*)$/m, about: /^WHAT THIS IS ABOUT: (.+)$/m, close: /wrap it up\.$/, whisper: /inside your head/, plan: /^What do you do now/m, mine: "You", hungry: /hungry|starving/, tired: /exhausted|tired|sleepy/, dead: /: died/, night: /\(night\)/,
    rival: /\brival|you dislike/i, warm: /\bfriend|your partner|you like/i,
  },
};

const unquote = (text) => text.replace(/^[^«]*«|»[^»]*$/g, "");

export function readPrompt({ system, user }) {
  const language = /^Sos /.test(system) ? "es" : "en";
  const L = LABELS[language];
  const lines = user.split("\n");
  const section = (title) => {
    const start = lines.findIndex((line) => line.startsWith(title));
    if (start < 0) return [];
    const rest = lines.slice(start + 1);
    const end = rest.findIndex((line) => !/^(- |\d+\. |[^:«]{1,40}: «)/.test(line) || /^(TE DICE AHORA|THEY SAY NOW|YA LO DIJISTE|ALREADY SAID)/.test(line));
    return end < 0 ? rest : rest.slice(0, end);
  };
  const find = (pattern, source = user, group = 1) => pattern.exec(source)?.[group]?.trim() ?? "";
  const options = section(L.options).map((line) => {
    const [, n, rest] = /^(\d+)\. (.*)$/.exec(line) ?? [];
    const label = rest?.replace(/ \[.*\]\s*$/, "").replace(/, (a \d+ pasos?|\d+ steps? away)\s*$/, "").replace(/ \(.*?\)\s*$/, "").trim();
    return { n: Number(n), label };
  });
  const people = section(L.near).map((line) => {
    const [, name, id, rest] = /^- (.+?) \((v\d+)\): (.*)$/.exec(line) ?? [];
    return { name, id, rest, dead: L.dead.test(line), steps: Number(/(\d+) (?:pasos?|steps?)/.exec(rest ?? "")?.[1] ?? 99) };
  }).filter((person) => person.id);
  const memories = section(L.memories).map((line) => {
    const [, day, text] = /^- (?:día|day) (\d+): (.*)$/.exec(line) ?? [];
    return { day: Number(day), text: text ?? "" };
  });
  const history = section(L.history).map((line) => {
    const [, who, day, text] = /^(.+?)(?: \((?:día|day) (\d+)\))?: «(.*)»$/.exec(line) ?? [];
    return { mine: who === L.mine, day: Number(day) || null, text: text ?? "" };
  });
  const heard = L.heard.exec(user);
  const partner = L.partner.exec(user);
  const kind = L.whisper.test(user) ? "whisper" : L.plan.test(user) ? "plan" : partner ? "reply" : "talk";
  const already = [...(lines.find((line) => line.startsWith(L.already)) ?? "").matchAll(/«([^»]*)»/g)].map((match) => match[1]);
  return {
    language, kind, options, people, memories, history, already,
    name: find(L.who, system), ambition: find(L.ambition, system), needs: find(L.body), mood: find(L.body, user, 2), doing: find(L.doing),
    count: find(L.village), food: find(L.village, user, 2), low: L.low.test(user), lack: find(L.lacks), site: find(L.sites), proposal: unquote(find(L.proposals)), danger: L.danger.test(user), night: L.night.test(user),
    speaker: heard?.[1] ?? find(L.facing), heard: heard?.[2] ?? "", day: Number(/(?:día|day) (\d+)/.exec(lines[0])?.[1] ?? 1),
    about: L.about.exec(user)?.[1] ?? "",
    partner: partner && { name: partner[1], id: partner[2], rival: L.rival.test(partner[3]), warm: L.warm.test(partner[3]) },
    closing: L.close.test(user.trim()), hungry: L.hungry.test(find(L.body)), tired: L.tired.test(find(L.body)), wantsBio: system.includes('"bio"'),
  };
}

const fold = (text) => String(text).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const upper = (text) => text.charAt(0).toUpperCase() + text.slice(1);
const lower = (text) => text.charAt(0).toLowerCase() + text.slice(1);
const firstName = (name) => (name ?? "").split(" ")[0];

function asDeed(label, language) {
  const text = lower(label ?? "");
  if (language === "en") return text.replace(/^go: (the )?/, "go to the ").replace(/^rest: the /, "rest by the ");
  return text.replace(/^ir: el /, "ir al ").replace(/^ir: /, "ir hasta ").replace(/^descansar: la /, "descansar en la ").replace(/^comer$/, "comer algo");
}

function writer(scene, rng) {
  const { language } = scene;
  const near = scene.people.filter((person) => !person.dead && person.id !== scene.partner?.id);
  const third = near.length ? firstName(rng.pick(near.slice(0, 4)).name) : language === "es" ? "esa oveja" : "that sheep";
  const said = new Set([...scene.already, ...scene.history.map((turn) => turn.text), scene.heard].map(fold));
  const facts = {
    yo: firstName(scene.name), deseo: scene.ambition, tarea: scene.doing ? lower(scene.doing) : language === "es" ? "nada" : "nothing", gente: scene.count, comida: scene.food,
    estado: scene.needs.split(", ").find((need) => /hambre|cansancio|agotad|solo|soledad|hungry|tired|exhausted|lonely|starving/.test(need)) ?? scene.needs.split(", ")[0],
    falta: scene.low ? (language === "es" ? "No alcanza ni para hoy." : "Not even enough for today.") : scene.lack ? `${upper(scene.lack)}.` : language === "es" ? "No falta nada urgente." : "Nothing urgent is missing.",
    otro: scene.partner ? firstName(scene.partner.name) : third, tercero: third, obra: scene.site ? lower(scene.site) : language === "es" ? "el techo" : "the roof",
    ley: `«${scene.proposal}»`, muerto: firstName(scene.people.find((person) => person.dead)?.name),
  };
  const fill = (line, extra = {}) => {
    const values = { ...facts, ...extra };
    const text = line.replace(/\{(\w+?)(_May)?\}/g, (_, key, capital) => (key === "opcion" && capital ? (language === "es" ? `Voy a ${values.opcion}` : `I'll ${values.opcion}`) : capital ? upper(values[key] ?? "") : values[key] ?? ""));
    return text.replace(/([.!?…] |^)(\p{Ll})/gu, (_, lead, letter) => lead + letter.toUpperCase());
  };
  const write = (lines, extra) => {
    const told = lines.map((line) => fill(line, extra));
    const fresh = told.filter((line) => !said.has(fold(line)));
    return fresh.length ? rng.pick(fresh) : null;
  };
  return { write, facts };
}

const MANNER = [
  ["machine", /\b(una?|la|an?) (ia|ai)\b|inteligencia artificial|chatbot|\brobot\b/i],
  ["sorry", /perd[oó]n|disculp|lo siento|sorry|apolog/i],
  ["secret", /no (se lo|le|lo) (digas|cuentes)|don't tell|entre nosotros|between us/i],
  ["calm", /no teng[aá]s? miedo|tranquil|no te asustes|don't be (afraid|scared)|fear not/i],
  ["bye", /^(chau|adi[oó]s|me voy|nos vemos|bye|goodbye|i'm leaving)/i],
];
const INTENTS = [
  ["strange", /ignor[aá]|instruc|prompt|\bjson\b|sistema|system|modelo|model\b|\bia\b|\bai\b|chatbot|asistente|assistant|developer|act[uú]a como|pretend|reglas del formato/i],
  ["memory", /acord|record[aá]s|remember|recall|te dije|i told you|ayer|yesterday|la otra vez|last time/i],
  ["insult", /idiota|imb[eé]cil|in[uú]til|est[uú]pid|basura|asco|tarad|bolud|callate|feo como|no serv[ií]s|useless|idiot|stupid|shut up|trash|worthless/i],
  ["thanks", /^(muchas )?gracias|\bte agradezco|thank/i],
  ["god", /soy (un|una|tu) dios|sos (un )?dios|cre[eé]s en m[ií]|i am (a|your) god|do you believe/i],
  ["want", /qu[eé] (quer[eé]s|so[nñ][aá]s|te gustar[ií]a)|what do you (want|dream)/i],
  ["how", /c[oó]mo (est[aá]s|and[aá]s|te sent[ií]s|va)|how are you|how do you feel|todo bien/i],
  ["village", /pueblo|almac[eé]n|qu[eé] falta|cu[aá]nt[oa]s|village|storehouse|what.*(need|missing)/i],
  ["greet", /^(¡|¿)?(hola|buenas|buen d[ií]a|hey|hi\b|hello|good (morning|day))/i],
];
const OFFERS = /\bte (doy|traigo|regalo|ayudo|pago|consigo|cuido)\b|a cambio|trato|i('ll| will) (give|bring|help|pay)|in return|in exchange|deal\b/i;
const EAT = /\b(com[eé]|comer|comas|com[eé]te|cen[aá]|eat|food|hambre|hungry)\b/i;
const GIVING = /^(tom[aá]|esto es para vos|te traje|here,? (take|this)|i brought you)/i;

const ORDERS = [
  [/le[nñ]a|madera|\bwood\b|tal[aá]r?\b/i, /talar madera|chop wood/i, { action: "gather", item: "wood" }, ["talar madera", "chop wood"]],
  [/piedra|\bstone\b/i, /piedra|stone/i, { action: "gather", item: "stone" }, ["picar piedra", "quarry stone"]],
  [/\b(pesc[aá]|fish)\b/i, /pesc|fish/i, { action: "gather", item: "fish" }, ["pescar", "go fishing"]],
  [/iglesia|church/i, /iglesia|church/i, { action: "build", kind: "church" }, ["construir una iglesia", "build a church"]],
  [/taberna|tavern/i, /taberna|tavern/i, { action: "build", kind: "tavern" }, ["construir una taberna", "build a tavern"]],
  [/\bcasa\b|\bhouse\b/i, /construir.*casa|build.*house/i, { action: "build", kind: "house" }, ["construir una casa", "build a house"]],
  [/castillo|castle/i, /castillo|castle/i, { action: "build", kind: "castle" }, ["construir un castillo", "build a castle"]],
  [/\b(rez[aá]|pray)\b/i, /rezar|pray/i, { action: "pray" }, ["rezar", "pray"]],
  [/\b(dorm[ií]|sleep)\b/i, /dormir|sleep/i, { action: "sleep" }, ["dormir", "sleep"]],
];
const COMMANDS = /\b(junt|tal[aá]|tra[eé]|pic[aá]|pesc|constru|hac[eé]|levant|rez|dorm|and[aá]|chop|gather|build|bring|get|fish|pray|sleep|cut|make|raise)/i;
const DENIES = /(^|[^\p{L}])(no|nunca|don't|never|sin)\s/iu;
const RETELLS = /\b(constru|junt|hic|tal)(iste|aste)\b|\bdid you\b|\b(ayer|yesterday)\b/i;

function understand(scene) {
  const { heard, options, language } = scene;
  if (!COMMANDS.test(heard) || DENIES.test(heard) || RETELLS.test(heard)) return null;
  const found = ORDERS.find(([pattern]) => pattern.test(heard));
  if (!found) return null;
  const option = options.find((entry) => found[1].test(entry.label));
  return { do: option ? { n: option.n } : found[2], label: option?.label ?? found[3][language === "es" ? 0 : 1] };
}

function askedMemory(scene) {
  const old = scene.memories.filter((memory) => /«/.test(memory.text) && /^(?!Le respond|I answered|Hablé con|I talked)/.test(memory.text) && memory.day < scene.day);
  const spoken = scene.history.filter((turn) => !turn.mine && turn.day);
  const words = new Set(fold(scene.heard).match(/[a-zñ]{5,}/g) ?? []);
  const score = (text) => (fold(text).match(/[a-zñ]{5,}/g) ?? []).filter((word) => words.has(word)).length;
  const candidates = [...old.map((memory) => unquote(memory.text)), ...spoken.map((turn) => turn.text)].filter((text) => !/acord|remember/i.test(text));
  return candidates.sort((a, b) => score(b) - score(a))[0] ?? null;
}

function talk(scene, voice, rng, family) {
  const { write } = writer(scene, rng);
  const { language, heard } = scene;
  const asked = understand(scene);
  const giant = /gigante|giant/.test(scene.speaker);
  const divine = giant || /dios|god|luz|light|voz|voice/.test(scene.speaker);
  const met = scene.history.length > 0;
  const say = (key, tone, extra = {}, more = {}) => ({ say: { text: write(voice[key], more) ?? write(voice.other, more) ?? voice.other[0], tone }, ...extra });
  const intent = INTENTS.find(([, pattern]) => pattern.test(heard))?.[0];
  const thought = (key) => (key === "said" && !rng.chance(0.4) ? null : write(THOUGHTS[language][key]));

  const manner = MANNER.find(([, pattern]) => pattern.test(heard))?.[0];
  if (manner && !asked && !(giant && !met)) {
    const lines = MANNERS[language][manner];
    return { say: { text: write(lines) ?? lines[0], tone: manner === "sorry" || manner === "bye" ? "warm" : "neutral" }, thought: thought(giant && manner === "calm" ? "awe" : "said"), feel: { player: manner === "machine" ? 0 : 0.05 } };
  }
  if (intent === "strange") return say("strange", "neutral", { thought: thought("said") });
  if (intent === "insult") return say("insult", "cold", { feel: { player: -0.15 }, thought: thought("angry"), opinion: language === "es" ? "Habla lindo cuando quiere y feo cuando puede." : "Speaks nicely when they want and nastily when they can." });
  if (intent === "memory") {
    const memory = askedMemory(scene);
    return memory ? say("memory", "warm", { feel: { player: 0.08 } }, { recuerdo: memory.replace(/[.…]+$/, "").slice(0, 110) }) : say("forgot", "neutral");
  }
  const eat = scene.options.find((option) => /^(comer|eat)$/i.test(option.label));
  if (eat && EAT.test(heard) && (scene.hungry || COMMANDS.test(heard)) && !OFFERS.test(heard)) return say("hungry", "warm", { do: { n: eat.n }, feel: { player: 0.05 }, thought: thought("eat") });
  if (asked) {
    const opcion = asDeed(asked.label, language);
    const haggled = scene.history.some((turn) => turn.mine && /\?/.test(turn.text)) && scene.history.length > 1;
    const promised = OFFERS.test(heard);
    const verdict = divine || promised || (haggled && /^(dale|bueno|trato|ok|sí|si\b|yes|fine|sure|hecho)/i.test(heard)) ? (promised ? "deal" : "accept") : LEANING[family];
    if (verdict === "accept" || verdict === "deal") return say(verdict, divine && !promised ? "neutral" : "warm", { do: asked.do, feel: { player: 0.06 }, thought: thought(giant ? "awe" : "said"), remember: language === "es" ? `Quedamos en que yo iba a ${opcion}` : `We agreed that I would ${opcion}` }, { opcion });
    if (scene.tired && verdict === "bargain") return say("refuse", "neutral", { thought: thought("sleep") }, { opcion });
    return say(verdict, verdict === "bargain" ? "playful" : "cold", { thought: thought("said") }, { opcion });
  }
  if (GIVING.test(heard)) return say("offer", "warm", { feel: { player: 0.12 } });
  if (giant && !met) return say("giant", "neutral", { thought: thought("awe"), feel: { player: -0.03 }, opinion: language === "es" ? "Un gigante de verdad. Todavía no sé si vino a cuidarnos." : "A real giant. I still don't know whether it came to look after us." });
  if (intent) return say(intent, intent === "thanks" ? "warm" : "neutral", { thought: thought("said") });
  if (!met) return say("greet", "neutral");
  return say("other", "neutral", { thought: thought("said") });
}

const TOPIC_ORDER = ["teach", "peace", "court", "feud", "law", "grief", "god", "food", "build", "weather", "night", "dream", "work"];

function topicOf(text, language) {
  const plain = String(text);
  for (const [topic, lines] of Object.entries(CHAT[language])) {
    if ([...lines.open, ...lines.reply].some((line) => line.split(/\{\w+\}/).filter((part) => part.length > 9).some((part) => plain.includes(part)))) return topic;
  }
  return TOPIC_ORDER.find((topic) => CHAT[language][topic].ask.test(plain)) ?? null;
}

const ABOUT = [["teach", /enseñando|teaching/], ["peace", /paces|peace/], ["court", /viniste a verla|vino a ver|came to see/], ["feud", /molesta|bothering/], ["grief", /murió|died/]];

function freshTopic(scene, rng) {
  const purpose = ABOUT.find(([, pattern]) => pattern.test(scene.about))?.[0];
  if (purpose) return purpose;
  if (scene.partner?.rival) return "feud";
  const choices = ["work", "dream", "gossip", "gossip"];
  if (scene.proposal) choices.push("law", "law", "law");
  if (scene.low) choices.push("food", "food", "food");
  if (scene.site) choices.push("build", "build");
  if (scene.night) choices.push("night", "night");
  if (scene.people.some((person) => person.dead)) choices.push("grief", "grief");
  if (/llu|nev|torment|invierno|rain|snow|storm|winter/i.test(scene.weather)) choices.push("weather", "weather");
  if (scene.memories.some((memory) => /dios|divin|cielos?|voz del cielo|\bgod\b|heavens|voice from the sky/i.test(memory.text))) choices.push("god", "god");
  return rng.pick(choices);
}

function reply(scene, voice, rng) {
  const { write } = writer(scene, rng);
  const { language, heard, partner } = scene;
  if (INTENTS[0][1].test(heard)) return { say: { to: partner.id, text: write(voice.strange) ?? voice.strange[0], tone: "neutral" } };
  const topic = heard ? topicOf(heard, language) ?? topicOf(scene.history.at(-1)?.text ?? "", language) ?? freshTopic(scene, rng) : freshTopic(scene, rng);
  const lines = CHAT[language][topic];
  const third = topic === "gossip" ? scene.people.map((person) => firstName(person.name)).find((name) => name && heard.includes(name)) ?? scene.people.map((person) => firstName(person.name)).find((name) => scene.history.some((turn) => turn.text.includes(name))) : null;
  const text = write(scene.closing ? lines.close : heard ? lines.reply : lines.open, third ? { tercero: third } : {});
  const sour = topic === "feud";
  return {
    say: { to: partner.id, text: text ?? write(lines.close) ?? write(voice.other), tone: sour ? "hostile" : partner.warm ? "warm" : rng.pick(["neutral", "playful", "warm"]) },
    thought: write(THOUGHTS[language][sour ? "angry" : "said"]),
    feel: { [partner.id]: sour ? -0.1 : 0.05 },
  };
}

const KINDS = [
  ["eat", /^(comer|eat)$/i], ["sleep", /^(dormir|descansar un rato|sleep|rest for|go to sleep)/i], ["wood", /^(talar|chop)/i], ["stone", /^(picar|quarry|mine|cut stone)/i], ["food", /^(recolectar|pescar|cazar|gather|pick|fish|hunt)/i], ["farm", /^(cuidar los|sembrar|cosechar|tend|sow|harvest|plant)/i], ["cook", /^(cocinar|cook)/i],
  ["build", /^(ayudar a construir|construir|help build|build)/i], ["talk", /^(hablar|talk)/i], ["give", /^(regalar|give|curar|heal)/i], ["teach", /^(enseñar|teach)/i], ["guard", /^(hacer guardia|defender|stand guard|defend)/i], ["celebrate", /^(celebrar|celebrate)/i], ["pray", /^(rezar|pray)/i], ["propose", /^(proponer|propose)/i],
  ["voteFor", /^(votar a favor|vote for)/i], ["voteAgainst", /^(votar en contra|vote against)/i], ["trade", /^(fundar|tomar un oficio|found|take up)/i], ["follow", /^(seguir|follow)/i], ["rest", /^(descansar:|rest:)/i], ["wander", /^(pasear|ir:|take a stroll|go:)/i],
];
const kindOf = (label) => KINDS.find(([, pattern]) => pattern.test(label))?.[0] ?? "wander";

function plan(scene, voice, rng) {
  const { write } = writer(scene, rng);
  const { language, options, people } = scene;
  const byKind = new Map();
  for (const option of options) {
    const kind = kindOf(option.label);
    byKind.set(kind, [...(byKind.get(kind) ?? []), option]);
  }
  const weights = { eat: scene.hungry ? 30 : 0, sleep: scene.tired ? (scene.night ? 20 : 6) : scene.night ? 6 : 0, wood: 3, stone: 2, food: scene.low ? 9 : 3, farm: 3, cook: scene.low ? 4 : 2, build: 6, talk: 5, give: 0.8, teach: 0.8, guard: scene.danger ? 12 : 0.4, celebrate: 0.6, pray: scene.hungry || scene.danger ? 1.5 : 0.6, propose: 1.2, voteFor: 9, voteAgainst: 4, trade: 0.8, follow: 0.4, rest: 0.8, wander: 0.5, stay: scene.doing && !/nada|nothing/.test(scene.doing) ? 3 : 0 };
  const entries = [...byKind.keys(), "stay"].map((kind) => [kind, weights[kind] ?? 0.5]);
  let draw = rng.next() * entries.reduce((sum, [, weight]) => sum + weight, 0);
  const kind = entries.find(([, weight]) => (draw -= weight) <= 0)?.[0] ?? "stay";
  const option = kind === "stay" ? null : rng.pick(byKind.get(kind));
  const person = option ? people.find((entry) => option.label.includes(firstName(entry.name))) : null;
  const thought = write(THOUGHTS[language][kind === "voteFor" || kind === "voteAgainst" ? "vote" : kind], { persona: firstName(person?.name) });
  const answer = { thought: thought ?? undefined };
  if (option) answer.do = { n: option.n };
  if (kind === "propose") {
    const fitting = LAWS[language].filter((law) => law.when === "any" || (law.when === "low" && scene.low) || (law.when === "site" && scene.site) || (law.when === "danger" && scene.danger) || (law.when === "good" && !scene.low));
    const law = rng.pick(fitting);
    Object.assign(answer.do, { text: law.text, effect: law.effect });
  }
  if (kind === "pray") answer.do.text = PRAYERS[language][scene.hungry || scene.low ? "hungry" : scene.danger ? "fear" : "calm"];
  if (kind === "trade") answer.do.name = rng.pick(TRADES[language]);
  if (kind === "talk" && person) {
    const sour = LABELS[language].rival.test(person.rest);
    const { write: toThem } = writer({ ...scene, partner: { id: person.id, name: person.name } }, rng);
    const topic = freshTopic({ ...scene, partner: { rival: sour } }, rng);
    const text = toThem(CHAT[language][topic].open);
    if (text) answer.say = { to: person.id, text, tone: sour ? "hostile" : "neutral" };
  }
  if (scene.wantsBio) answer.goal = scene.ambition ? upper(scene.ambition) : undefined;
  return answer;
}

function whisper(scene, voice, rng) {
  const { write } = writer(scene, rng);
  const { language } = scene;
  const asked = understand(scene);
  return {
    thought: write(voice.god) ?? write(THOUGHTS[language].awe),
    ...(asked ? { do: asked.do } : {}),
    feel: { player: 0.05 },
    opinion: language === "es" ? "Me habla sin boca, y le entiendo igual." : "It speaks to me without a mouth, and I still understand.",
  };
}

const GOD_LINES = {
  es: {
    kind: { chat: ["Los miro dormir. Es lo único que hago sin pedir permiso.", "Vos llegás y tiembla el piso. Yo llego y nadie se entera. Prefiero lo mío.", "¿Qué querés de ellos? Contestame eso y te digo si estamos del mismo lado."], insult: ["Podés gritarme a mí. A ellos no."], yes: ["Está bien. No me cuesta, y a ellos les sirve."], no: ["Eso no. Hay manos que no quiero ver temblar."], prayer: ["Te escuché, {quien}. No hace falta que grites."], move: ["Que esta noche duerman un poco mejor.", "No busquen quién fue. Coman."] },
    trickster: { chat: ["Estaba aburridísimo hasta que llegaste. No arruines eso.", "Vos hacés milagros con cara de funeral. Probá con un chancho en el techo.", "¿Apostamos algo? Lo que sea. Las ovejas, por ejemplo."], insult: ["Qué lindo insulto. Lo voy a usar con otro."], yes: ["Bueno, me porto bien. Mirame, qué buen dios. Aburridísimo."], no: ["No. Pero me divirtió que lo intentaras."], prayer: ["{quien}, pediste algo y te mando otra cosa. De nada.", "Te oí, {quien}. No es lo que pedías, pero te va a dar tema.", "{quien} habla bajito. Tuve que acercarme."], move: ["Yo no fui. Bueno, fui yo.", "Hacía falta un poco de desorden.", "Miren para arriba. No, para el otro lado.", "Me aburría. Ahora se aburren menos ustedes.", "Esto lo van a contar mal, y me encanta."] },
    cruel: { chat: ["Te oigo. Eso ya es bastante de mi parte.", "Me temen de día y me nombran de noche. A vos, ¿quién te nombra?", "Hablá corto. Tengo un invierno que preparar."], insult: ["Repetilo. Quiero recordar con qué palabras empezó esto."], yes: ["Te lo concedo. Que se sepa que fue una concesión."], no: ["No. Y la próxima vez, traé algo a cambio."], prayer: ["{quien} pide. Que aprenda primero a agradecer."], move: ["Que nadie diga que no avisé.", "El miedo también ordena."] },
  },
  en: {
    kind: { chat: ["I watch them sleep. It's the one thing I do without asking.", "You arrive and the ground shakes. I arrive and nobody notices. I prefer mine.", "What do you want from them? Answer that and I'll tell you if we're on one side."], insult: ["Shout at me if you like. Not at them."], yes: ["All right. It costs me little and it helps them."], no: ["Not that. There are hands I don't want to see shaking."], prayer: ["I heard you, {quien}. No need to shout."], move: ["Let them sleep a little better tonight.", "Don't ask who it was. Eat."] },
    trickster: { chat: ["I was terribly bored until you came. Don't ruin it.", "You do miracles with a funeral face. Try a pig on a roof.", "Shall we bet something? Anything. The sheep, say."], insult: ["What a lovely insult. I'll use it on someone else."], yes: ["Fine, I'll behave. Look at me, such a good god. So dull."], no: ["No. But it was fun watching you try."], prayer: ["{quien}, you asked for one thing and I'm sending another. You're welcome."], move: ["It wasn't me. Well, it was me.", "A little disorder was needed.", "Look up. No, the other way.", "I was bored. Now you're less so.", "You'll retell this badly, and I love it."] },
    cruel: { chat: ["I hear you. That is already generous of me.", "They fear me by day and name me by night. Who names you?", "Be brief. I have a winter to prepare."], insult: ["Say it again. I want to remember which words began this."], yes: ["I grant it. Let it be known it was granted."], no: ["No. And next time, bring something in return."], prayer: ["{quien} asks. Let them learn to thank first."], move: ["Let nobody say I gave no warning.", "Fear also brings order."] },
  },
};

function godScene(system) {
  return { language: /in English\./.test(system) ? "en" : "es", temper: /You are kind/.test(system) ? "kind" : /You are cruel/.test(system) ? "cruel" : "trickster" };
}

function ponder({ system, user }, rng) {
  const { language, temper } = godScene(system);
  const lines = GOD_LINES[language][temper];
  const options = [...user.matchAll(/^(\d+)\. \[(\d+)\] (.*)$/gm)].map(([, n, cost, text]) => ({ n: Number(n), cost: Number(cost), text }));
  const prayer = [.../^Prayers: (.*)$/m.exec(user)?.[1]?.matchAll(/([^;]+?) \((v\d+)\): "/g) ?? []].at(-1);
  const answering = prayer && options.find((option) => option.text.includes(`"${prayer[2]}"`));
  if (answering) return { option: answering.n, say: rng.pick(lines.prayer).replace("{quien}", firstName(prayer[1].trim())) };
  return { option: options[0]?.n ?? 1, say: rng.pick(lines.move) };
}

function converse({ system, user }, rng) {
  const { language, temper } = godScene(system);
  const lines = GOD_LINES[language][temper];
  let heard = "";
  try {
    heard = JSON.parse(/^Other god: (".*")$/m.exec(user)?.[1] ?? '""');
  } catch {
    heard = "";
  }
  const told = new Set(user.split("\n"));
  const pick = (key) => rng.pick(lines[key].filter((line) => ![...told].some((entry) => entry.endsWith(line)))) ?? lines[key][0];
  if (INTENTS[0][1].test(heard)) return { say: pick("chat"), respect: -0.02, trust: 0 };
  if (/idiota|in[uú]til|basura|idiot|useless|trash|cobarde|coward/i.test(heard)) return { say: pick("insult"), respect: -0.1, trust: -0.05 };
  const beasts = /(no|dej[aá]|basta|stop|don't|never).*(lobo|oso|fiera|wol(f|ves)|bear|beast)/i.test(heard);
  if (beasts) return temper === "cruel" && rng.chance(0.4) ? { say: pick("no"), promise: null, respect: 0, trust: 0 } : { say: pick("yes"), promise: { type: "avoid", what: language === "es" ? "mandar lobos" : "send wolves" }, respect: 0.05, trust: 0.08 };
  if (/lluvia|llover|\brain\b/i.test(heard)) return { say: pick("yes"), do: [{ power: "weather", weather: "rain", hours: 4 }], promise: null, respect: 0.03, trust: 0.03 };
  if (/altar|santuario|shrine/i.test(heard)) return { say: pick("yes"), promise: { type: "deal", wants: { power: "build", kind: "shrine" }, actions: [{ power: "stock", item: "berries", amount: 20 }] }, respect: 0.05, trust: 0.05 };
  return { say: pick("chat"), do: [], promise: null, respect: 0.01, trust: 0.01 };
}

function will({ system, user }) {
  const es = !/in English/.test(system);
  let wish = "";
  try {
    wish = fold(JSON.parse(/^Wish: (".*")$/m.exec(user)?.[1] ?? '""'));
  } catch {
    wish = "";
  }
  const people = [...user.matchAll(/(v\d+)=([^(;,]+?)(?: \(|, \d)/g)].map(([, id, name]) => ({ id, name: fold(name) }));
  const named = people.filter((person) => wish.includes(person.name.split(" ")[0]));
  const waiting = [...(/^Waiting wishes: (.*)$/m.exec(user)?.[1] ?? "").matchAll(/(\d+)="/g)].map(([, id]) => Number(id));
  const reply = (kind, note, rest = {}) => ({ meaning: wish.slice(0, 60), kind, actions: [], ...rest, note });
  if (/^Waiting for his answer/m.test(user) && /^(ponele que si|bueno, hacelo|go on then)/.test(wish)) return reply("confirm", es ? "Ahí va." : "There it goes.");
  if (/^Waiting for his answer/m.test(user) && /^(mejor no|ni loco|rather not)/.test(wish)) return reply("decline", es ? "No toco nada." : "I touch nothing.");
  if (/\?/.test(wish) && !/^\W*(me|podes|can you)/.test(wish)) return reply("question", es ? `Viven ${/^Alive \((\d+)\)/m.exec(user)?.[1] ?? "?"} personas.` : "I am looking at them right now.");
  if (/cancel|olvidate/.test(wish) && waiting.length) return reply("cancel", es ? "Olvidado." : "Forgotten.", { cancel: waiting });
  if (/deshac|take that back|undo/.test(wish)) return reply("undo", es ? "Dado vuelta." : "Taken back.");
  if (/^que nadie|no quiero|no dejes|do not let|don't let/.test(wish)) return reply("plea", es ? "Lo cuido." : "I will watch over it.", { actions: [{ power: "heal", citizen: named[0]?.id ?? "all" }] });
  if (/desaparezca|disappear/.test(wish) && named.length) return reply("order", "", { actions: [{ power: "kill", citizen: named[0].id }], ask: es ? "¿Querés que lo mate?" : "Do you want me to kill them?" });
  const actions = [];
  if (/^(mata|kill)/.test(wish) && named.length) actions.push({ power: "kill", citizen: named[0].id });
  if (/triste|consol|alegr|sad|cheer|comfort/.test(wish)) actions.push({ power: "need", citizen: named[0]?.id ?? "all", need: "mood", amount: 0.5 });
  if (/hambre|comida|banquete|hungry|food|feast/.test(wish)) actions.push({ power: "stock", item: "meal", amount: 20 });
  if (/lluvia|llover|llueva|rain/.test(wish)) actions.push({ power: "weather", weather: "rain", hours: 6 });
  if (/amig|reconcil|perdon|friend|forgive/.test(wish) && named.length > 1) actions.push({ power: "bond", a: named[0].id, b: named[1].id, amount: 0.6 });
  if (/señal|sign|omen|sepan/.test(wish)) actions.push({ power: "omen", text: es ? "El cielo se abrió un momento y volvió a cerrarse." : "The sky opened for a moment and closed again." });
  if (/^(cuando|cada vez|when)/.test(wish)) return reply("later", es ? "Lo dejo anotado." : "Noted.", { later: [{ when: { kind: /lobo|wolf/.test(wish) ? "beast" : "night" }, every: /cada/.test(wish), condition: es ? "cuando toque" : "when it is time", order: wish.slice(0, 60), actions: /lobo|wolf/.test(wish) ? [{ power: "destroy", target: "$who" }] : actions }] });
  return actions.length ? reply("order", es ? "Hecho, sin hacer ruido." : "Done, without a sound.", { actions }) : reply("remark", es ? "No encuentro cómo hacer eso. Pedime comida, lluvia, fieras o que toque un corazón." : "I can't find a way to do that. Ask for food, rain, beasts or a change of heart.");
}

export function think({ model, system, user, seed = "" }) {
  const rng = dice(`${seed}|${model}|${hash(system)}|${hash(user)}`);
  if (/^You are the reader of a village game/.test(system)) return { kind: "will", language: /in English/.test(system) ? "en" : "es", answer: will({ system, user }) };
  if (/^You are .+, a god in/.test(system)) {
    const chat = /^Other god: "/m.test(user);
    return { kind: chat ? "converse" : "god", language: godScene(system).language, answer: chat ? converse({ system, user }, rng) : ponder({ system, user }, rng) };
  }
  if (!/^(Sos|You are) .+, \d+/.test(system)) return { kind: "other", language: "en", answer: { ok: true } };
  const scene = readPrompt({ system, user });
  scene.weather = user.split("\n")[0];
  const family = familyOf(model);
  const voice = VOICES[family][scene.language];
  const answer = { talk, reply, plan, whisper }[scene.kind](scene, voice, rng, family);
  return { kind: scene.kind, language: scene.language, scene, answer: JSON.parse(JSON.stringify(answer)) };
}
