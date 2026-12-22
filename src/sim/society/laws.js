import { LAW_EFFECTS } from "../../shared/content.js";
import { hashSeed } from "../../shared/rng.js";

const LAW_WORDS = {
  ban_hunting: {
    es: { text: "Nadie caza a los animales del valle", meaning: "Prohibido cazar. La fauna se recupera más rápido y falta la carne." },
    en: { text: "No one hunts the animals of the valley", meaning: "Hunting is forbidden. Wildlife recovers faster and there is no meat." },
  },
  ration_food: {
    es: { text: "La comida se raciona entre todos", meaning: "Porciones más chicas. La despensa dura más y el ánimo baja un poco." },
    en: { text: "Food is rationed among everyone", meaning: "Smaller portions. The pantry lasts longer and spirits drop a little." },
  },
  curfew: {
    es: { text: "De noche nadie sale de su casa", meaning: "Desde las 22 hasta las 5:30 solo salen los guardias y quien tenga una urgencia." },
    en: { text: "No one leaves home at night", meaning: "From 22:00 to 5:30 only guards and people in real need go out." },
  },
  festival: {
    es: { text: "Cada cuatro días hay fiesta al atardecer", meaning: "Fiesta de 16 a 23 cada cuatro días. Charlar y descansar juntos vale el doble." },
    en: { text: "Every four days there is a feast at dusk", meaning: "A feast from 16:00 to 23:00 every four days. Company counts double." },
  },
  shared_labor: {
    es: { text: "Las obras se hacen entre todos", meaning: "Construir rinde más, sobre todo cuando varios ayudan en la misma obra." },
    en: { text: "Building is everyone's work", meaning: "Construction goes faster, above all when several people share a site." },
  },
  protect_forest: {
    es: { text: "Ningún árbol se tala hasta el final", meaning: "Los árboles conservan parte de su madera y el bosque crece el doble de rápido." },
    en: { text: "No tree is cut down completely", meaning: "Trees keep part of their wood and the forest grows back twice as fast." },
  },
  welcome_strangers: {
    es: { text: "Los forasteros son bienvenidos", meaning: "Si hay camas y comida, llega gente nueva al pueblo." },
    en: { text: "Strangers are welcome here", meaning: "New people arrive while there are beds and food." },
  },
};

const REPEAL_WORDS = {
  es: (text) => `Derogar la ley: ${text}`,
  en: (text) => `Repeal the law: ${text}`,
};

const STOPWORDS = new Set(
  ("the a an of to in on at for and or is are be we us our all every everyone must should shall will let that this with from by it its do does " +
    "el la los las un una unos unas de del al en por para y o que se es son ser lo su sus nos nuestro nuestra todos todas todo toda con como debe deben debemos cada")
    .split(" "),
);
const NEGATIONS = new Set(["no", "not", "never", "nobody", "none", "without", "nunca", "nadie", "ningun", "ninguna", "ninguno", "sin", "prohibido", "forbidden"]);

export const isLawEffect = (effect) => typeof effect === "string" && Object.hasOwn(LAW_EFFECTS, effect);

export function lawText(effect, language) {
  return LAW_WORDS[effect]?.[language === "en" ? "en" : "es"].text ?? "";
}

export function lawMeaning(effect, language) {
  return LAW_WORDS[effect]?.[language === "en" ? "en" : "es"].meaning ?? "";
}

export function repealText(text, language) {
  return REPEAL_WORDS[language === "en" ? "en" : "es"](text);
}

export function cleanText(text, max = 160) {
  return String(text ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

function signature(text) {
  const words = String(text)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  return {
    negated: words.some((word) => NEGATIONS.has(word)),
    stems: new Set(words.filter((word) => !STOPWORDS.has(word) && !NEGATIONS.has(word)).map((word) => word.slice(0, 5))),
  };
}

export function similarText(a, b) {
  const first = signature(a);
  const second = signature(b);
  if (first.negated !== second.negated) return false;
  if (!first.stems.size || !second.stems.size) return cleanText(a).toLowerCase() === cleanText(b).toLowerCase();
  let shared = 0;
  for (const stem of first.stems) if (second.stems.has(stem)) shared++;
  const smaller = Math.min(first.stems.size, second.stems.size);
  const union = first.stems.size + second.stems.size - shared;
  return shared / union >= 0.6 || (smaller >= 2 && shared / smaller >= 0.8);
}

const INTERESTS = {
  ban_hunting: ({ work, foodDays, game }) => [
    [work === "hunting", -0.85, "my_trade_suffers"],
    [work === "faith" || work === "healing", 0.25, "it_is_right"],
    [foodDays < 1.5, -0.45, "food_is_short"],
    [game < 7, 0.4, "animals_are_few"],
  ],
  ration_food: ({ foodDays, hunger }) => [
    [foodDays < 2.5, 0.6, "food_is_short"],
    [foodDays > 5, -0.45, "food_is_plenty"],
    [hunger > 0.6, -0.3, "i_am_hungry"],
  ],
  curfew: ({ work, attacks, loneliness }) => [
    [attacks > 0, 0.6, "the_night_is_dangerous"],
    [attacks === 0, -0.25, "the_night_is_calm"],
    [work === "guarding", 0.35, "my_trade_gains"],
    [loneliness > 0.5, -0.25, "i_need_company"],
  ],
  festival: ({ mood, loneliness, foodDays }) => [
    [true, 0.2, "everyone_likes_a_feast"],
    [mood < 0.5, 0.35, "spirits_are_low"],
    [loneliness > 0.5, 0.3, "i_need_company"],
    [foodDays < 1.5, -0.5, "food_is_short"],
  ],
  shared_labor: ({ work, sites, tiredness }) => [
    [sites > 0, 0.35, "there_is_much_to_build"],
    [work === "building", 0.3, "my_trade_gains"],
    [tiredness > 0.6, -0.4, "i_am_tired"],
  ],
  protect_forest: ({ work, treeShare, wood }) => [
    [work === "woodcutting", -0.7, "my_trade_suffers"],
    [work === "foraging" || work === "faith", 0.25, "it_is_right"],
    [treeShare < 0.6, 0.5, "the_forest_is_thin"],
    [wood < 6, -0.25, "wood_is_short"],
  ],
  welcome_strangers: ({ foodDays, freeBeds, loneliness }) => [
    [foodDays > 4, 0.3, "food_is_plenty"],
    [foodDays < 1.5, -0.6, "food_is_short"],
    [freeBeds < 1, -0.25, "there_are_no_beds"],
    [loneliness > 0.5, 0.25, "i_need_company"],
  ],
};

export function selfInterest(citizen, effect, situation) {
  const active = (INTERESTS[effect]?.(situation) ?? []).filter(([applies]) => applies);
  const temperament = (hashSeed(`${citizen.id}:${effect ?? "custom"}`) / 4294967296 - 0.5) * 0.5;
  const factors = active.map(([, weight, reason]) => ({ weight, reason }));
  factors.push({ weight: temperament, reason: temperament >= 0 ? "it_feels_right" : "it_feels_wrong" });
  return factors;
}
