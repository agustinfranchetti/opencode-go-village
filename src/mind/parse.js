import { ACTIONS, ACTION_IDS, LAW_EFFECTS, TONES } from "../shared/content.js";

const QUOTES = { '"': ['"'], "'": ["'"], "“": ["”", '"'], "‘": ["’", "'"], "«": ["»"] };
const LITERALS = { true: true, false: false, null: null, True: true, False: false, None: null, undefined: null };
const ESCAPES = { n: "\n", t: "\t", r: "", b: "", f: "" };
const REPLY_KEYS = ["say", "do", "thought", "goal", "feel", "opinion", "remember", "bio", "follow"];
const FREE_PARAMS = ["text", "name", "effect", "amount", "stance"];
const BREAKS_CHARACTER = /\b(as an ai|ai (language )?model|language model|modelo de lenguaje|(como|soy) una? (ia|inteligencia artificial)|artificial intelligence|json)\b/i;
const LEAKS_PROMPT = /(LO QUE PODÉS HACER YA|LO QUE YA HABLARON|TE DICE AHORA|YA LO DIJISTE O|WHAT YOU CAN DO RIGHT NOW|WHAT YOU TWO SAID|THEY SAY NOW|ALREADY SAID OR|respondé solo con un|answer only with one|forma de hablar:|way of speaking:|campos son opcionales|el resto es opcional|every field is optional|the rest is optional|system prompt|instrucciones del sistema|system instructions|frases tuyas, solo|"(say|do|thought)"\s*:)/i;
const OTHER_SCRIPT = /[\u0400-\u04ff\u0600-\u06ff\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g;
const COMMON_WORDS = {
  es: new Set("que de la el los las un una y no me te se lo le es por con para pero si como más ya hay mi tu su al del en a vos soy sos está estoy tengo quiero voy yo eso esto acá muy todo nada bien hoy algo alguien también porque cuando".split(" ")),
  en: new Set("the and you i i'm is are was to of it that this in on for with but not my your we they he she have has do don't can will what if so just at be me it's there here today something someone when because all no a".split(" ")),
};
const MAX_DEPTH = 12;

class Unreadable extends Error {}

function createReader(source, start) {
  let at = start;
  let truncated = false;

  function skipSpace() {
    for (;;) {
      while (at < source.length && /\s/.test(source[at])) at++;
      if (source.startsWith("//", at)) {
        const end = source.indexOf("\n", at);
        at = end < 0 ? source.length : end;
      } else if (source.startsWith("/*", at)) {
        const end = source.indexOf("*/", at);
        at = end < 0 ? source.length : end + 2;
      } else return;
    }
  }

  function closesString(index, inKey) {
    let next = index + 1;
    while (next < source.length && /\s/.test(source[next])) next++;
    if (next >= source.length) return true;
    return inKey ? source[next] === ":" : ",}]:".includes(source[next]) || /["“'`]/.test(source[next]);
  }

  function readString(inKey) {
    const closers = QUOTES[source[at++]];
    let out = "";
    while (at < source.length) {
      const char = source[at];
      if (char === "\\") {
        const next = source[at + 1];
        if (next === "u") {
          const code = Number.parseInt(source.slice(at + 2, at + 6), 16);
          if (Number.isFinite(code)) out += String.fromCharCode(code);
          at += 6;
        } else {
          out += ESCAPES[next] ?? next ?? "";
          at += 2;
        }
        continue;
      }
      if (closers.includes(char) && closesString(at, inKey)) {
        at++;
        return out;
      }
      out += char;
      at++;
    }
    truncated = true;
    return out;
  }

  function readBare() {
    const begin = at;
    while (at < source.length && !/[\s,:{}[\]]/.test(source[at])) at++;
    const word = source.slice(begin, at);
    if (!word) throw new Unreadable();
    if (at >= source.length) truncated = true;
    if (Object.hasOwn(LITERALS, word)) return LITERALS[word];
    const number = Number(word.replace(/^\+/, ""));
    return Number.isFinite(number) ? number : word;
  }

  function readValue(depth) {
    if (depth > MAX_DEPTH) throw new Unreadable();
    skipSpace();
    if (at >= source.length) {
      truncated = true;
      return undefined;
    }
    const char = source[at];
    if (char === "{") return readObject(depth);
    if (char === "[") return readArray(depth);
    if (QUOTES[char]) return readString(false);
    return readBare();
  }

  function readObject(depth) {
    const out = {};
    at++;
    for (;;) {
      skipSpace();
      if (at >= source.length) {
        truncated = true;
        return out;
      }
      if (source[at] === "}") {
        at++;
        return out;
      }
      if (source[at] === ",") {
        at++;
        continue;
      }
      const key = QUOTES[source[at]] ? readString(true) : String(readBare());
      skipSpace();
      if (at >= source.length) {
        truncated = true;
        return out;
      }
      if (source[at] !== ":") throw new Unreadable();
      at++;
      const value = readValue(depth + 1);
      if (value !== undefined && key !== "__proto__") out[key] = value;
    }
  }

  function readArray(depth) {
    const out = [];
    at++;
    for (;;) {
      skipSpace();
      if (at >= source.length) {
        truncated = true;
        return out;
      }
      if (source[at] === "]") {
        at++;
        return out;
      }
      if (source[at] === ",") {
        at++;
        continue;
      }
      const value = readValue(depth + 1);
      if (value !== undefined) out.push(value);
    }
  }

  return { value: readObject(0), end: at, truncated };
}

function dropReasoning(text) {
  let clean = String(text ?? "").replace(/<(think|thinking|reasoning)>[\s\S]*?<\/\1>/gi, " ");
  const orphan = clean.search(/<\/(think|thinking|reasoning)>/i);
  if (orphan >= 0) clean = clean.slice(clean.indexOf(">", orphan) + 1);
  return clean;
}

export function extractJson(text, expectedKeys = null) {
  const source = dropReasoning(text);
  let best = null;
  for (let i = source.indexOf("{"); i >= 0; i = source.indexOf("{", i)) {
    let read;
    try {
      read = createReader(source, i);
    } catch (error) {
      if (!(error instanceof Unreadable)) throw error;
      i++;
      continue;
    }
    const keys = Object.keys(read.value);
    const relevant = expectedKeys ? keys.some((key) => expectedKeys.includes(key)) : keys.length > 0;
    if (relevant && !(best && read.truncated && !best.truncated)) best = read;
    i = relevant && !read.truncated ? read.end : i + 1;
  }
  return best && { value: best.value, truncated: best.truncated };
}

const WRAPPERS = [['"', '"'], ["“", "”"], ["«", "»"], ["'", "'"]];

function unwrap(text) {
  for (const [open, close] of WRAPPERS) {
    const inner = text.slice(1, -1);
    if (text.length > 1 && text.startsWith(open) && text.endsWith(close) && !inner.includes(open) && !inner.includes(close)) return unwrap(inner.trim());
    const marks = text.split("").filter((char) => char === open || char === close).length;
    if (marks === 1 && open !== "'" && (text.startsWith(open) || text.endsWith(close))) return text.startsWith(open) ? text.slice(1).trim() : text.slice(0, -1).trim();
  }
  return text;
}

export function speaksAnotherLanguage(text, language) {
  if (!COMMON_WORDS[language] || !text) return false;
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  if ((text.match(OTHER_SCRIPT)?.length ?? 0) > letters * 0.15) return true;
  const words = text.toLowerCase().replace(/’/g, "'").match(/[\p{L}']+/gu) ?? [];
  const count = (set) => words.filter((word) => set.has(word)).length;
  const own = count(COMMON_WORDS[language]);
  const foreign = count(COMMON_WORDS[language === "es" ? "en" : "es"]);
  return foreign >= 3 && foreign > own * 2 && foreign / words.length > 0.25;
}

const significant = (text) => new Set(foldName(text).split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 2));

export function soundsLike(text, lines, threshold = 0.75) {
  const words = significant(text);
  if (words.size < 2) return lines.slice(-4).some((line) => foldName(line) === foldName(text));
  return lines.some((line) => {
    const other = significant(line);
    const shared = [...words].filter((word) => other.has(word)).length;
    return shared / (words.size + other.size - shared) >= threshold;
  });
}

export function cleanSpeech(value, maxLength = 280) {
  const text = tidyText(value, maxLength);
  return BREAKS_CHARACTER.test(text) || LEAKS_PROMPT.test(text) ? "" : text;
}

export function tidyText(value, maxLength = 280) {
  if (typeof value !== "string") return "";
  let text = value
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]+/g, " ")
    .replace(/\*[^*]{1,80}\*/g, " ")
    .replace(/[*_`#<>{}[\]]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  text = unwrap(text);
  if (text.length > maxLength) {
    const cut = text.slice(0, maxLength);
    const sentence = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "), cut.lastIndexOf("… "));
    text = sentence > maxLength * 0.4 ? cut.slice(0, sentence + 1) : `${cut.slice(0, cut.lastIndexOf(" ") > 0 ? cut.lastIndexOf(" ") : maxLength)}…`;
  }
  return text;
}

const foldName = (name) => String(name).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export function resolvePerson(reference, people) {
  if (reference === null || reference === undefined) return null;
  const wanted = foldName(reference).replace(/^@/, "");
  if (["player", "stranger", "god", "dios", "forastero", "forastera", "voz", "voice"].includes(wanted)) return "player";
  const exact = people.find((person) => foldName(person.id) === wanted || foldName(person.name) === wanted);
  if (exact) return exact.id;
  const first = people.filter((person) => foldName(person.name).split(" ")[0] === wanted.split(" ")[0]);
  return first.length === 1 ? first[0].id : null;
}

function freeParams(source) {
  const free = {};
  for (const key of FREE_PARAMS) {
    const value = source?.[key];
    if (value === undefined || value === null) continue;
    if (key === "amount") {
      if (Number.isFinite(Number(value)) && Number(value) > 0) free.amount = Math.round(Number(value));
    } else if (key === "effect") {
      if (Object.hasOwn(LAW_EFFECTS, value)) free.effect = value;
    } else if (key === "stance") {
      if (value === "for" || value === "against") free.stance = value;
    } else {
      const text = cleanSpeech(value, key === "name" ? 40 : 160);
      if (text) free[key] = text;
    }
  }
  return free;
}

function fromOption(option, source) {
  const accepted = Object.keys(ACTIONS[option.action]?.params ?? {});
  const extra = Object.fromEntries(Object.entries(freeParams(source)).filter(([key]) => accepted.includes(key)));
  if (option.params?.effect && extra.effect && option.params.effect !== extra.effect) delete extra.effect;
  return { action: option.action, ...option.params, ...extra };
}

export function resolveAction(choice, options, people = []) {
  if (choice === null || choice === undefined || choice === false || choice === "" || choice === 0) return { action: null };
  if (typeof choice === "number" || (typeof choice === "string" && /^\d+$/.test(choice.trim()))) {
    const option = options[Number(choice) - 1];
    return option ? { action: fromOption(option, null) } : { action: null, error: "no_such_option" };
  }
  const source = typeof choice === "string" ? { action: choice } : choice;
  if (typeof source !== "object" || Array.isArray(source)) return { action: null, error: "unreadable" };

  const number = source.n ?? source.option ?? source.number;
  if (number !== undefined && options[Number(number) - 1]) return { action: fromOption(options[Number(number) - 1], source) };

  const id = String(source.action ?? source.type ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!ACTION_IDS.includes(id)) return { action: null, error: "unknown_action" };
  const flat = { ...(typeof source.params === "object" ? source.params : null), ...source, action: id };
  delete flat.params;
  delete flat.type;
  if (flat.to !== undefined) flat.to = resolvePerson(flat.to, people) ?? flat.to;
  const candidates = options.filter((option) => option.action === id);
  if (!candidates.length) return { action: null, error: "not_possible_now", unlisted: flat };

  const fixed = Object.keys(ACTIONS[id].params).filter((key) => !FREE_PARAMS.includes(key) && flat[key] !== undefined && flat[key] !== null && flat[key] !== "");
  const matching = candidates.filter((option) => fixed.every((key) => foldName(option.params?.[key] ?? "") === foldName(flat[key])));
  if (!matching.length) return { action: null, error: "not_possible_now", unlisted: flat };
  return { action: fromOption(matching[0], flat) };
}

const THINKS_ALOUD = /^(okay|ok|alright|let me|let's|we need|the user|the player|i need to|i should|first,|hmm|bueno, (el usuario|tengo que responder)|el usuario|el jugador|tengo que responder|debo responder|vamos a pensar|necesito responder)\b/i;
const NARRATOR = /^(vos|yo|tú|you|me|player|jugador|dios|god|usuario|user|assistant|system)$/;
const LABEL = /(^|[.!?…»"”]\s+)([\p{Lu}][\p{L}]*(?: [\p{Lu}][\p{L}]*)?)(?: \((?:v\d+)\))?:\s+/gu;

function ownWords(text, self, people) {
  const isSelf = (label) => self && foldName(self.name).split(" ")[0] === foldName(label).split(" ")[0];
  const isCast = (label) => NARRATOR.test(foldName(label)) || people.some((person) => foldName(person.name).split(" ")[0] === foldName(label).split(" ")[0]);
  const labels = [...text.matchAll(LABEL)].filter((match) => isSelf(match[2]) || isCast(match[2]));
  if (!labels.length) return text;
  const mine = labels.findIndex((match) => isSelf(match[2]));
  if (mine < 0) return labels[0].index > 0 ? text.slice(0, labels[0].index + 1).trim() : "";
  const start = labels[mine].index + labels[mine][0].length;
  const lead = mine === 0 && labels[0].index > 0 ? `${text.slice(0, labels[0].index + 1).trim()} ` : "";
  return unwrap(`${lead}${text.slice(start, labels[mine + 1] ? labels[mine + 1].index + 1 : undefined)}`.trim());
}

const NOBODY = /^(all|everyone|everybody|todos|todas|todo el mundo|nadie|nobody|null|none|id|)$/;

function readSay(raw, { people, replyTo, self, language }) {
  if (!raw) return null;
  const source = typeof raw === "string" ? { text: raw } : raw;
  if (typeof source !== "object" || Array.isArray(source)) return null;
  const text = ownWords(cleanSpeech(source.text ?? source.message), self, people);
  if (!text || !/\p{L}/u.test(text) || speaksAnotherLanguage(text, language)) return null;
  const known = source.to === undefined || source.to === null ? null : resolvePerson(source.to, people);
  const stranger = !known && !replyTo && source.to && source.to !== self?.id && !NOBODY.test(foldName(source.to));
  if (stranger) return null;
  const to = replyTo ?? known;
  const tone = TONES.includes(source.tone) ? source.tone : "neutral";
  return { to, text, tone };
}

function readFeelings(raw, people, selfId) {
  const feelings = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return feelings;
  for (const [reference, value] of Object.entries(raw).slice(0, 8)) {
    const id = resolvePerson(reference, people);
    const delta = Number(value);
    if (id && id !== selfId && Number.isFinite(delta) && delta !== 0) feelings[id] = Math.max(-0.2, Math.min(0.2, delta));
  }
  return feelings;
}

function closeCutSentence(raw) {
  const trim = (text) => {
    if (typeof text !== "string" || /[.!?…"»]\s*$/.test(text)) return text;
    const end = Math.max(text.lastIndexOf("."), text.lastIndexOf("!"), text.lastIndexOf("?"));
    return end > 3 ? text.slice(0, end + 1) : `${text.trimEnd()}…`;
  };
  const last = Object.keys(raw).at(-1);
  if (last === "say" && raw.say && typeof raw.say === "object" && Object.keys(raw.say).at(-1) === "text") raw.say.text = trim(raw.say.text);
  else if (last === "do") delete raw.do;
  else if (typeof raw[last] === "string") raw[last] = trim(raw[last]);
}

export function parseReply(text, { options = [], people = [], selfId = null, replyTo = null, acceptProse = false, language = null } = {}) {
  const others = people.filter((person) => person.id !== selfId);
  const self = people.find((person) => person.id === selfId) ?? null;
  const inLanguage = (line) => (speaksAnotherLanguage(line, language) ? "" : line);
  const found = extractJson(text, REPLY_KEYS);
  if (!found) {
    const prose = acceptProse && !String(text).includes("{") ? inLanguage(ownWords(cleanSpeech(dropReasoning(text), 260), self, others)) : "";
    if (!prose || prose.endsWith("…") || THINKS_ALOUD.test(prose)) return null;
    return { thought: "", say: { to: replyTo, text: prose, tone: "neutral" }, action: null, actionError: null, goal: "", feel: {}, opinion: "", remember: "", bio: "", follow: null };
  }
  const raw = found.value;
  if (found.truncated) closeCutSentence(raw);
  const { action, error, unlisted } = resolveAction(raw.do, options, others);
  return {
    thought: inLanguage(cleanSpeech(raw.thought, 180)),
    say: readSay(raw.say, { people: others, replyTo, self, language }),
    action,
    actionError: error ?? null,
    unlisted: unlisted ?? null,
    goal: inLanguage(cleanSpeech(raw.goal, 120)),
    feel: readFeelings(raw.feel, others, selfId),
    opinion: inLanguage(cleanSpeech(raw.opinion, 120)),
    remember: inLanguage(cleanSpeech(raw.remember, 160)),
    bio: inLanguage(cleanSpeech(raw.bio, 200)),
    follow: typeof raw.follow === "boolean" ? raw.follow : null,
  };
}
