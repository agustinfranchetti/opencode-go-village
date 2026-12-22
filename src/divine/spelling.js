import {
  fold, ANIMAL_UNKNOWN, BUILDING_WORDS, HOUR_WORDS, ITEM_WORDS, LAW_WORDS, NEED_WORDS, NODE_WORDS, PLACE_WORDS, SEASON_WORDS, SPECIES_WORDS, WEATHER_WORDS, WORK_WORDS,
} from "./lexicon.js";

const SHORT = {
  q: "que", k: "que", ke: "que", qe: "que", x: "por", xq: "porque", pq: "porque", xfa: "por favor", porfa: "por favor", tmb: "también", tb: "también", d: "de", dl: "del", toos: "todos", tds: "todos", tdos: "todos",
  u: "you", ppl: "people", pls: "please", plz: "please", gimme: "give me", wanna: "want to", ur: "your", w: "with",
};
const VERBS = "matar maten matalos construir construi construime levantar destruir destrui destruilo prender prende quemar incendiar llueva llover nieve enamoren enamorar casen peleen pelear revivir revivi curar curalos sanar traer traeme mandar manda soltar invocar crear plantar planta sembrar hacer haceme quiero necesito dormir duerman trabajen trabajar cocinen recen rezar bailen festejen castigar premiar bendecir maldecir prohibir prohibi decretar susurrar susurrale decile avisales mover llevar destroy build create summon bring remove burn flood whisper marry revive heal punish bless hacia cerca lado todos todas aldeanos aldeano personas gente pueblo".split(" ");

const VOCABULARY = [...new Set([
  ...[SPECIES_WORDS, ITEM_WORDS, BUILDING_WORDS, NODE_WORDS, WEATHER_WORDS, SEASON_WORDS, PLACE_WORDS, NEED_WORDS, WORK_WORDS, LAW_WORDS].flatMap((table) => Object.values(table).flat()),
  ...HOUR_WORDS.flatMap(([, list]) => list), ...ANIMAL_UNKNOWN, ...VERBS,
].flatMap((entry) => entry.split(" ")))].filter((word) => word.length >= 4);
const EVERYDAY = new Set("para como cada este esta esto estos estas todo toda desde hasta entre sobre tras ante bajo contra segun durante cuando donde quien quienes cual cuales porque pero aunque mientras tambien tampoco siempre nunca ahora despues antes luego hoy ayer mucho mucha muchos muchas poco poca pocos otra otro otros otras algo alguien nadie nada solo sola ellos ellas nosotros ustedes vamos tienen tiene tenga tengan haga hagan hace hacen sean seria puede pueden podes quiere quieren sabe saben mejor peor mayor menor grande chico nuevo nueva cosa cosas vida mundo casi igual mismo misma favor gracias dios cielo with that this these those then than from have make made more most less some any each every when where what which while there here into over under about after before again never always please want wants need needs could would should they them their your mine good better best thing things life world like just only also very much many".split(" "));

const sounds = (word) => word.replace(/h/g, "").replace(/v/g, "b").replace(/z|c(?=[ei])/g, "s").replace(/qu(?=[ei])|k/g, "c").replace(/ll/g, "y").replace(/g(?=[ei])/g, "j").replace(/(.)\1+/g, "$1");

function apart(a, b, limit) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  const rows = [Array.from({ length: b.length + 1 }, (_, i) => i)];
  for (let i = 1; i <= a.length; i++) {
    rows[i] = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
    }
  }
  return rows[a.length][b.length];
}

const unquoted = (text, change) => text.split(/(["“«][^"”»]*["”»])/).map((part, n) => (n % 2 ? part : change(part))).join("");

export const expand = (text) => unquoted(text, (part) => part.replace(/(?<![\p{L}\p{N}'’])(\p{L}{1,5})(?![\p{L}\p{N}'’])/gu, (word) => (word !== word.toUpperCase() || word.length === 1 ? (Object.hasOwn(SHORT, fold(word)) ? SHORT[fold(word)] : word) : word)));

export function correct(text, names = []) {
  const people = names.flatMap((name) => name.split(/\s+/)).filter((word) => word.length >= 4);
  const known = new Set([...VOCABULARY, ...people.map(fold)]);
  return unquoted(text, (part) => part.replace(/\p{L}{4,}/gu, (word) => {
    const plain = fold(word);
    if (known.has(plain) || EVERYDAY.has(plain)) return word;
    const limit = plain.length >= 8 ? 2 : 1;
    let best = null;
    for (const candidate of [...people, ...VOCABULARY]) {
      const target = fold(candidate);
      if (target[0] !== plain[0] && sounds(target)[0] !== sounds(plain)[0]) continue;
      const gap = sounds(target) === sounds(plain) ? 0.5 : plain.length < 6 && target.length === plain.length && [...plain].sort().join() !== [...target].sort().join() ? limit + 1 : apart(plain, target, limit);
      if (gap <= limit && (!best || gap < best.gap)) best = { gap, word: candidate };
    }
    return best ? best.word : word;
  }));
}
