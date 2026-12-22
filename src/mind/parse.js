import { ACTIONS, ACTION_IDS, LAW_EFFECTS, TONES } from "../shared/content.js";

const QUOTES = { '"': ['"'], "'": ["'"], "“": ["”", '"'], "‘": ["’", "'"], "«": ["»"] };
const LITERALS = { true: true, false: false, null: null, True: true, False: false, None: null, undefined: null };
const ESCAPES = { n: "\n", t: "\t", r: "", b: "", f: "" };
const REPLY_KEYS = ["say", "do", "thought", "goal", "feel", "opinion", "remember", "bio", "follow"];
const FREE_PARAMS = ["text", "name", "effect", "amount", "stance"];
const BREAKS_CHARACTER = /\b(as an ai|ai (language )?model|language model|modelo de lenguaje|(como|soy) una? (ia|inteligencia artificial)|artificial intelligence|json)\b/i;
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

export function cleanSpeech(value, maxLength = 280) {
  if (typeof value !== "string") return "";
  let text = value
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]+/g, " ")
    .replace(/\*[^*]{1,80}\*/g, " ")
    .replace(/[*_`#<>{}[\]]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  text = unwrap(text);
  if (BREAKS_CHARACTER.test(text)) return "";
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
  const candidates = options.filter((option) => option.action === id);
  if (!candidates.length) return { action: null, error: "not_possible_now" };

  const flat = { ...(typeof source.params === "object" ? source.params : null), ...source };
  if (flat.to !== undefined) flat.to = resolvePerson(flat.to, people) ?? flat.to;
  const fixed = Object.keys(ACTIONS[id].params).filter((key) => !FREE_PARAMS.includes(key) && flat[key] !== undefined && flat[key] !== null && flat[key] !== "");
  const matching = candidates.filter((option) => fixed.every((key) => foldName(option.params?.[key] ?? "") === foldName(flat[key])));
  if (!matching.length) return { action: null, error: "not_possible_now" };
  return { action: fromOption(matching[0], flat) };
}

function readSay(raw, { people, replyTo }) {
  if (!raw) return null;
  const source = typeof raw === "string" ? { text: raw } : raw;
  if (typeof source !== "object" || Array.isArray(source)) return null;
  const text = cleanSpeech(source.text ?? source.message);
  if (!text) return null;
  const to = source.to === undefined ? replyTo ?? null : resolvePerson(source.to, people) ?? replyTo ?? null;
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

export function parseReply(text, { options = [], people = [], selfId = null, replyTo = null, acceptProse = false } = {}) {
  const others = people.filter((person) => person.id !== selfId);
  const found = extractJson(text, REPLY_KEYS);
  if (!found) {
    const prose = acceptProse && !String(text).includes("{") ? cleanSpeech(dropReasoning(text), 260) : "";
    if (!prose || prose.endsWith("…")) return null;
    return { thought: "", say: { to: replyTo, text: prose, tone: "neutral" }, action: null, actionError: null, goal: "", feel: {}, opinion: "", remember: "", bio: "", follow: null };
  }
  const raw = found.value;
  if (found.truncated) closeCutSentence(raw);
  const { action, error } = resolveAction(raw.do, options, others);
  return {
    thought: cleanSpeech(raw.thought, 180),
    say: readSay(raw.say, { people: others, replyTo }),
    action,
    actionError: error ?? null,
    goal: cleanSpeech(raw.goal, 120),
    feel: readFeelings(raw.feel, others, selfId),
    opinion: cleanSpeech(raw.opinion, 120),
    remember: cleanSpeech(raw.remember, 160),
    bio: cleanSpeech(raw.bio, 200),
    follow: typeof raw.follow === "boolean" ? raw.follow : null,
  };
}
