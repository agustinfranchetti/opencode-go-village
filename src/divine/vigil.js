import { DAY_SECONDS, POWERS } from "../shared/content.js";
import { fold, firstWord, findWords, BUILDING_WORDS, SEASON_WORDS, SPECIES_WORDS } from "./lexicon.js";
import { matchCitizens, livingCitizens } from "./resolve.js";

const LIMIT = 12;
const COOLDOWN = 60;
const LOOK_EVERY = 1;
const DAWN = 6.5;
const HOUR_SECONDS = DAY_SECONDS / 24;
const PATIENT = ["dry", "wakes"];

const ONCE = "si|cuando|apenas|ni bien|en cuanto|el dia que|la proxima vez que|if|when|as soon as|once|next time";
const EACH = "cada vez que|siempre que|todas las veces que|every time|whenever|each time";
const VERB_BEAST = "(?:aparezcan?|aparecen?|vengan?|vienen?|vean?|haya|hay|lleguen?|llegan?|entren?|entran?|se acerquen?|se acercan?|ataquen?|atacan?|shows? up|appears?|comes?|attacks?|there (?:is|are))";
const beasts = (as) => `(?:un |una |unos |algun |el |los |a |an |any |the |some )?(?<${as}>lobos?|osos?|bestias?|fieras?|wolf|wolves|bears?|beasts?)`;
const SHAPES = [
  ["night", "(?:sea |es |caiga |llegue |se haga |se haga la |haya )?(?:de |la )?noche|anochezca|anochece|oscurezca|it(?:'s| is| gets) (?:night|dark)|night (?:falls|comes)|at night"],
  ["dawn", "amanezca|amanece|salga el sol|(?:sea|es) de dia|sea de manana|(?:it's|it is) (?:morning|day)|(?:the )?sun rises|dawn|morning comes"],
  ["noon", "(?:sea|es) (?:el )?mediodia|(?:it's|it is) noon"],
  ["dusk", "atardezca|atardece|caiga el sol|se ponga el sol|the sun sets|(?:it's|it is) sunset"],
  ["clock", "(?:sean|son|sea) las? (?<hour>\\d{1,2})(?: de la (?<part>tarde|noche|manana))?|it(?:'s| is) (?<hour2>\\d{1,2}) ?(?<part2>am|pm)?"],
  ["dry", "(?:pare|deje|termine) de llover|se despeje|(?:the rain|it) stops(?: raining)?"],
  ["rain", "(?:empiece a )?llueva|llueve|llover|haya tormenta|it (?:starts raining|rains)|(?:a|the) storm (?:comes|starts)"],
  ["snow", "nieve|nieva|it snows"],
  ["season", "(?:llegue|venga|sea|empiece) (?:el |la )?(?<season>primavera|verano|otono|invierno)|(?:it's|it is) (?<season2>spring|summer|autumn|winter)|(?<season3>spring|summer|autumn|winter) comes"],
  ["beast", `${VERB_BEAST} ${beasts("beast")}(?: (?:al pueblo|en el pueblo|cerca|rondando|the village|in town|nearby|prowling))?|${beasts("beast2")} ${VERB_BEAST}(?: (?:al pueblo|cerca|the village))?`],
  ["death", "(?:se )?(?:muera|muere) (?:alguien|alguno|a?§+)|(?:alguien|§+) (?:se )?(?:muera|muere)|(?:someone|somebody|§+) dies"],
  ["hunger", "(?:alguien |uno |§+ )?(?:tenga|tiene|pase|pasa) hambre|(?:alguien|§+) (?:tenga|tiene|pase|pasa) hambre|falte (?:la )?comida|se acabe la comida|no haya (?:mas )?comida|(?:someone|somebody|§+) (?:is|gets) hungry|(?:the )?food runs out"],
  ["hurt", "(?:alguien|§+) se (?:lastime|enferme|lastima|enferma)|se (?:lastime|enferme) (?:alguien|§+)|(?:someone|somebody|§+) (?:gets|is) (?:hurt|sick|ill)"],
  ["built", "(?:terminen|termine|este lista|este listo|construyan) (?:de construir )?(?:la |el |una |un )?(?<made>[a-z ]{3,20}?)|(?:the )?(?<made2>[a-z ]{3,20}?) is (?:finished|done|built)"],
  ["wakes", "(?:se )?(?:despierte|despierta) §+|§+ (?:se )?(?:despierte|despierta)|§+ wakes(?: up)?"],
].map(([kind, body]) => ({ kind, opening: new RegExp(`^(?:${body})(?![\\p{L}§])`, "u"), whole: new RegExp(`^(?:${body})$`, "u") }));
const LEAD = new RegExp(`^\\s*(?:y |and )?(?:(?<each>${EACH})|(?<once>${ONCE}))\\s+`);
const CLOSING = /^(?:\s*[,:;]\s*|\s+)(?:(?:entonces|then|ahi|que hagan)\s+)?/;
const MOMENT = [
  ["tomorrow", "manana(?: a la manana| temprano)?|tomorrow(?: morning)?"],
  ["everyNight", "(?:todas las|cada) noches?|(?:every|each) night"],
  ["everyDay", "(?:todos los dias|todas las mananas|cada dia|cada manana)|(?:every|each) (?:day|morning)"],
  ["after", "(?:en|dentro de|de aca a|in) (?<n>\\d+|un|una|dos|tres|cuatro|cinco|seis|a|an|one|two|three|four|five|six) (?<unit>horas?|dias?|hours?|days?)"],
].map(([kind, body]) => ({
  kind, first: new RegExp(`^\\s*(?:y |and )?(?:${body})(?![\\p{L}])`, "u"), last: new RegExp(`(?<!(?:la|de|esta|hasta|el|until|this) )(?<![\\p{L}])(?:${body})[.!\\s]*$`, "u"),
}));
const TAIL = new RegExp(`[,\\s]+(?:(?<each>${EACH})|(?<once>${ONCE}))\\s+(?<body>.+?)[.!\\s]*$`);
const NUMBERS = { un: 1, una: 1, a: 1, an: 1, one: 1, dos: 2, two: 2, tres: 3, three: 3, cuatro: 4, four: 4, cinco: 5, five: 5, seis: 6, six: 6 };

function shapeOf(sim, kind, groups, source) {
  const who = matchCitizens(sim, source)[0]?.citizen.id;
  const hour = () => {
    const n = Number(groups.hour ?? groups.hour2);
    return ((n + (n < 12 && ["tarde", "noche", "pm"].includes(groups.part ?? groups.part2) ? 12 : 0)) % 24);
  };
  switch (kind) {
    case "clock": return { kind, hour: hour() };
    case "season": return { kind, season: firstWord(SEASON_WORDS, groups.season ?? groups.season2 ?? groups.season3) };
    case "beast": return { kind, species: firstWord(SPECIES_WORDS, groups.beast ?? groups.beast2) ?? null };
    case "built": {
      const building = findWords(BUILDING_WORDS, groups.made ?? groups.made2 ?? "")[0]?.id;
      return building ? { kind, building } : null;
    }
    case "death": case "hunger": case "hurt": case "wakes": return { kind, ...(who && { who }) };
    default: return { kind };
  }
}

function momentOf(sim, kind, groups) {
  if (kind === "tomorrow") return { when: { kind: "at", time: (sim.day + DAWN / 24) * DAY_SECONDS }, every: false };
  if (kind === "everyNight") return { when: { kind: "night" }, every: true };
  if (kind === "everyDay") return { when: { kind: "dawn" }, every: true };
  const n = Number(groups.n) || NUMBERS[groups.n] || 1;
  return { when: { kind: "at", time: sim.time + Math.min(n * (/^[dD]/.test(groups.unit) ? 24 : 1), 24 * 30) * HOUR_SECONDS }, every: false };
}

function masked(sim, source) {
  const chars = [...fold(source)];
  for (const { index, end } of matchCitizens(sim, source)) for (let i = index; i < end; i++) chars[i] = "§";
  return chars.join("");
}

export function readVigil(sim, source) {
  const text = masked(sim, source);
  const lead = LEAD.exec(text);
  if (lead) {
    const rest = text.slice(lead[0].length);
    for (const { kind, opening } of SHAPES) {
      const match = opening.exec(rest);
      if (!match) continue;
      const when = shapeOf(sim, kind, match.groups ?? {}, source.slice(lead[0].length, lead[0].length + match[0].length));
      const from = lead[0].length + match[0].length;
      const closing = CLOSING.exec(text.slice(from));
      if (!when || !closing) continue;
      return { when, every: Boolean(lead.groups.each), order: source.slice(from + closing[0].length).trim(), condition: source.slice(lead.index, from).trim() };
    }
    return { when: null };
  }
  const tail = TAIL.exec(text);
  if (tail) {
    for (const { kind, whole } of SHAPES) {
      const match = whole.exec(tail.groups.body);
      const when = match && shapeOf(sim, kind, match.groups ?? {}, source.slice(tail.index));
      if (when) return { when, every: Boolean(tail.groups.each), order: source.slice(0, tail.index).trim(), condition: source.slice(tail.index).replace(/^[,\s]+/, "").replace(/[.!\s]+$/, "") };
    }
  }
  for (const { kind, first, last } of MOMENT) {
    const start = first.exec(text);
    const end = start ? null : last.exec(text);
    const found = start ?? end;
    if (!found) continue;
    const order = (start ? source.slice(start[0].length).replace(/^[\s,:]+/, "") : source.slice(0, end.index)).trim();
    if (order) return { ...momentOf(sim, kind, found.groups ?? {}), order, condition: source.slice(found.index, found.index + found[0].length).trim().replace(/^(?:y|and) /, "").replace(/[.!\s]+$/, ""), moment: true };
  }
  return null;
}

const within = (hour, from, to) => (from < to ? hour >= from && hour < to : hour >= from || hour < to);
const nearHeart = (sim, p) => Math.hypot(p.x - sim.world.center.x, p.y - sim.world.center.y) < 22;

function holds(sim, when) {
  const { hour, climate } = sim;
  const people = () => livingCitizens(sim).filter((c) => !when.who || c.id === when.who);
  switch (when.kind) {
    case "at": return sim.time >= when.time;
    case "night": return within(hour, 21.5, 4);
    case "dawn": return within(hour, 6, 10);
    case "noon": return within(hour, 12, 14);
    case "dusk": return within(hour, 19, 21.5);
    case "clock": return within(hour, when.hour, (when.hour + 1) % 24);
    case "rain": return ["rain", "storm"].includes(climate.weather);
    case "dry": return !["rain", "storm"].includes(climate.weather);
    case "snow": return climate.weather === "snow";
    case "season": return climate.season === when.season;
    case "beast": {
      const beast = sim.wildlife.animals.find((a) => (when.species ? a.kind === when.species : ["wolf", "bear"].includes(a.kind)) && nearHeart(sim, a));
      return beast ? { animal: beast.id } : false;
    }
    case "hunger": {
      const hungry = people().find((c) => c.needs.food < 0.22);
      return hungry ? { citizen: hungry.id } : false;
    }
    case "hurt": {
      const hurt = people().find((c) => c.health < 0.6 || c.illness);
      return hurt ? { citizen: hurt.id } : false;
    }
    case "wakes": {
      const awake = people().find((c) => !c.sleeping);
      return awake ? { citizen: awake.id } : false;
    }
    default: return false;
  }
}

export const CONDITIONS = ["at", ...SHAPES.map(({ kind }) => kind)];

export function vetWhen(sim, when) {
  if (!when || !CONDITIONS.includes(when.kind)) return null;
  const { kind } = when;
  if (kind === "at") return Number.isFinite(when.hours) ? { kind, time: sim.time + Math.min(Math.max(when.hours, 0), 24 * 30) * HOUR_SECONDS } : null;
  if (kind === "clock") return Number.isFinite(when.hour) ? { kind, hour: Math.abs(Math.floor(when.hour)) % 24 } : null;
  if (kind === "season") return Object.hasOwn(SEASON_WORDS, when.season ?? "") ? { kind, season: when.season } : null;
  if (kind === "built") return Object.hasOwn(BUILDING_WORDS, when.building ?? "") ? { kind, building: when.building } : null;
  return { kind, ...(kind === "beast" && { species: Object.hasOwn(SPECIES_WORDS, when.species ?? "") ? when.species : null }), ...(sim.citizen(when.who) && { who: when.who }) };
}

export const WHOEVER = "$who";
export function putWho(value, who) {
  if (value === WHOEVER) return who;
  if (Array.isArray(value)) return value.map((entry) => putWho(entry, who));
  return value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, putWho(entry, who)])) : value;
}

function aimed(sim, action, selection) {
  const who = selection?.citizen ?? selection?.animal ?? selection?.building ?? null;
  const beast = sim.wildlife.animals.find((animal) => animal.id === selection?.animal);
  const at = beast && POWERS[action.power]?.target === "tile" && JSON.stringify(action).includes(JSON.stringify(WHOEVER)) ? { x: beast.x, y: beast.y } : null;
  return { ...putWho(action, who), ...at };
}

export function createVigil({ sim, read, saved = null }) {
  let list = [];
  let serial = 0;
  let act = () => {};
  let clock = 0;

  const off = sim.on((event) => {
    for (const entry of [...list]) {
      const { when } = entry;
      if (when.kind === "death" && event.type === "died" && (!when.who || when.who === event.from)) fire(entry, { citizen: event.from });
      if (when.kind === "built" && event.type === "built" && when.building === event.kind && event.by !== "player") fire(entry, { building: event.building });
    }
  });

  hydrate(saved);

  function hydrate(state) {
    if (!Array.isArray(state?.list)) return;
    list = state.list.filter((entry) => CONDITIONS.includes(entry?.when?.kind) && (typeof entry.order === "string" || Array.isArray(entry.actions))).slice(-LIMIT);
    serial = Number(state.serial) || list.length;
  }

  function fire(entry, selection) {
    if (sim.time < (entry.restUntil ?? 0)) return;
    if (entry.every) Object.assign(entry, { armed: false, restUntil: sim.time + COOLDOWN });
    else list = list.filter((other) => other !== entry);
    queueMicrotask(() => act(entry, entry.actions?.map((action) => aimed(sim, action, selection)) ?? read(entry.order, { sim, selection }).actions));
  }

  return {
    add({ when, every = false, order = null, actions = null, condition }) {
      const entry = { id: ++serial, when, every, order, actions, condition, armed: !PATIENT.includes(when.kind) };
      list = [...list, entry].slice(-LIMIT);
      return entry;
    },
    update(dt) {
      clock += dt;
      if (clock < LOOK_EVERY) return;
      clock = 0;
      for (const entry of [...list]) {
        const now = holds(sim, entry.when);
        if (!now) entry.armed = true;
        else if (entry.armed) fire(entry, now === true ? null : now);
      }
    },
    clear(ids = null) {
      list = ids ? list.filter((entry) => !ids.includes(entry.id)) : [];
    },
    list: () => list.map(({ id, every, condition, order }) => ({ id, every, condition, order })),
    serialize: () => ({ list, serial }),
    onDue(work) {
      act = work;
    },
    stop: off,
  };
}
