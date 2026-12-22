import { WORK_KINDS } from "../shared/content.js";
import { createRng } from "../shared/rng.js";
import { t } from "./text.js";

const FIRST_NAMES = {
  f: ["Mira", "Lucía", "Elena", "Rosa", "Clara", "Nadia", "Alba", "Inés", "Marta", "Olivia", "Vera", "Noa", "Pilar", "Aurora", "Greta", "Lía", "Jana", "Abril", "Selma", "Maia"],
  m: ["Tomás", "Bruno", "Iván", "Mateo", "Simón", "Hugo", "Darío", "Leandro", "Gael", "Ramiro", "Joaquín", "Esteban", "Félix", "Nicolás", "Santino", "Emilio", "Óscar", "Teo", "Ciro", "Benicio"],
};
const SURNAMES = [
  "Castellano", "Rivas", "Montes", "Olmedo", "Vidal", "Serrano", "Paredes", "Luna", "Robles", "Campos", "Ferrer", "Quiroga", "Salvatierra", "Roca",
  "Arce", "Medina", "Duarte", "Solís", "Barrios", "Fuentes", "Navarro", "Ibarra", "Cordero", "Peña", "Lagos", "Herrera", "Prado", "Sosa", "Valle", "Rey",
];

const LOOK = {
  skin: ["#f2d0b1", "#e0ac84", "#c68a5e", "#9a623c", "#6e4427"],
  hair: ["#2b1d14", "#5b3a1e", "#a8672b", "#d9b25f", "#8a8a8a", "#b1461f"],
};
const STYLE = {
  f: { hairStyle: ["long", "bun", "curly", "braid", "long", "braid", "short"], beard: ["none"], outfit: ["dress", "apron", "tunic", "robe", "cloak", "dress"] },
  m: { hairStyle: ["short", "curly", "bald", "short", "short", "long"], beard: ["none", "none", "full", "moustache", "goatee", "long", "stubble"], outfit: ["tunic", "apron", "vest", "robe", "cloak", "vest"] },
};
const COLORS = ["#d97757", "#4f9d69", "#4a7fb5", "#c9a227", "#9b5de5", "#e76f51", "#2a9d8f", "#bc4749", "#6a994e", "#577590", "#f28482", "#8d6a9f"];

export const TEMPER_KEYS = ["social", "diligent", "brave", "pious", "warm", "curious"];

const TRAITS = {
  es: {
    social: ["conversa con todos", "nunca calla"], diligent: ["trabaja sin descanso", "perfeccionista"], brave: ["no le teme a nada", "temerario de corazón noble"],
    pious: ["mira siempre al cielo", "cree en las señales"], warm: ["gran corazón", "cuida de todos"], curious: ["pregunta por todo", "sueña con otros lugares"],
  },
  en: {
    social: ["talks to everyone", "never quiet"], diligent: ["works without rest", "perfectionist"], brave: ["fears nothing", "reckless but noble"],
    pious: ["always watching the sky", "believes in signs"], warm: ["big-hearted", "looks after everyone"], curious: ["asks about everything", "dreams of other places"],
  },
};
const BIOS = {
  es: {
    social: "Llegó con una historia para cada persona y ganas de escuchar otras mil.", diligent: "Aprendió de su familia que las manos quietas traen problemas.",
    brave: "Una vez cruzó el bosque de noche solo para demostrar que se podía.", pious: "Dejó su aldea siguiendo una estrella que nadie más veía.",
    warm: "Nadie que haya pasado frío a su lado siguió con frío por mucho tiempo.", curious: "Vino hasta aquí para saber qué había detrás de la colina.",
  },
  en: {
    social: "Arrived with a story for everyone and the wish to hear a thousand more.", diligent: "Learned from family that idle hands bring trouble.",
    brave: "Once crossed the forest at night just to prove it could be done.", pious: "Left home following a star nobody else could see.",
    warm: "Nobody who was cold beside them stayed cold for long.", curious: "Came all this way to find out what was behind the hill.",
  },
};
const TEMPER_WORDS = {
  social: /soci|charl|convers|parlan|talk|chat|outgoing|extrov|alegr|cheer/i,
  diligent: /trabaj|labor|dilig|perfec|work|disciplin|metic|organi/i,
  brave: /valien|brav|audaz|temer|fearless|bold|coraj|courag|fier/i,
  pious: /relig|devot|pious|espirit|spirit|fe\b|faith|mist|myst/i,
  warm: /amab|amor|gener|kind|warm|caring|dulce|sweet|cuid|noble/i,
  curious: /curio|explor|soñ|dream|invent|wonder|aventur|advent/i,
};
const TEMPER_OPPOSITES = {
  social: /tímid|timid|shy|reserv|solitar|quiet|calla|introv/i,
  diligent: /perez|vag|lazy|distra/i,
  brave: /mied|cobard|coward|nervi|anxious|ansios/i,
  pious: /escép|escep|skept|cínic|cynic|ateo|atheist/i,
  warm: /gruñ|grump|fr[ií]o|cold|cruel|amarg|bitter|egoís|selfish/i,
  curious: /tradic|terc|stubborn|conserv/i,
};

export function temperFromTrait(temper, trait) {
  const next = { ...temper };
  for (const key of TEMPER_KEYS) {
    if (TEMPER_WORDS[key].test(trait)) next[key] = Math.max(next[key], 0.85);
    if (TEMPER_OPPOSITES[key].test(trait)) next[key] = Math.min(next[key], 0.15);
  }
  return next;
}

const chooseFrom = (rng, wardrobe) => Object.fromEntries(Object.entries(wardrobe).map(([key, options]) => [key, rng.pick(options)]));

export function genderOf(name) {
  const first = String(name ?? "").split(" ")[0];
  for (const gender of ["f", "m"]) if (FIRST_NAMES[gender].includes(first)) return gender;
  return /[aá]$/i.test(first) ? "f" : "m";
}

export const styleFor = (id, name, gender) => ({ gender, ...chooseFrom(createRng(`${id}:${name}`), STYLE[gender] ?? STYLE.f) });

export function inventIdentity(rng, language, taken) {
  const usedFirst = new Set(taken.map((name) => name.split(" ")[0]));
  const everyone = [...FIRST_NAMES.f, ...FIRST_NAMES.m];
  const free = everyone.filter((name) => !usedFirst.has(name));
  const temper = Object.fromEntries(TEMPER_KEYS.map((key) => [key, 0.15 + rng.next() * 0.7]));
  const dominant = rng.pick(TEMPER_KEYS);
  temper[dominant] = 0.92;
  const words = language === "en" ? "en" : "es";
  const calling = rng.pick(WORK_KINDS);
  return {
    name: `${rng.pick(free.length ? free : everyone)} ${rng.pick(SURNAMES)}`,
    age: rng.int(18, 64),
    temper,
    calling,
    trait: rng.pick(TRAITS[words][dominant]),
    bio: BIOS[words][dominant],
    goal: t(language, "goal", { work: calling }),
    color: rng.pick(COLORS),
    look: chooseFrom(rng, LOOK),
    chronotype: rng.range(-0.7, 0.7),
  };
}

export function compatibility(a, b) {
  const shared = TEMPER_KEYS.reduce((sum, key) => sum + Math.abs(a.temper[key] - b.temper[key]), 0) / TEMPER_KEYS.length;
  const pair = [a.id, b.id].sort().join("|");
  let h = 0;
  for (let i = 0; i < pair.length; i++) h = (Math.imul(h, 31) + pair.charCodeAt(i)) | 0;
  const spark = ((h >>> 0) % 1000) / 1000;
  return Math.max(-1, Math.min(1, 0.42 - shared * 1.4 + (spark - 0.5) * 1.3 + (a.temper.warm + b.temper.warm - 1) * 0.3));
}
