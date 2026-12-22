import { W, HATE, selectionPoint, targetsOf, xy } from "./grammar.js";
import { compassPoint, livingCitizens } from "./resolve.js";

const FREEZE = W("(?:des)?congel\\w*|hiel\\w*|helar|helad[oa]s?|freez\\w*|frozen|froze|ice over");
const WATER = W("lagos?|agua|rio|mar|laguna|lakes?|water|river|pond|sea");
const STEAL = W("rob(?:e|en|a|ar|ale|arle|es|o|aron)|saque|saquen|quite|quiten|le afane|afan\\w*|steals?|robs?|stole|takes?");
const EDIBLE = W("comida|pan|guiso|bayas?|pescado|carne|trigo|food|bread|stew|berries|fish|meat|wheat");
const THIEF = W("(?:al|a la|el|la|a|quien|los|a los) (?:que|quien|quienes) (?:se )?(?:rob\\w+|llev\\w+)|ladron\\w*|quien (?:haya )?rob\\w+|thief|thieves|(?:whoever|who|the one who) (?:stole|robbed|took)");
const PUNISH = W("castig\\w*|penit\\w*|(?:una )?leccion|escarmient\\w*|que pague\\w*|punish\\w*|(?:a )?lesson|make .* pay");
const FAMILY = W("familias?|matrimonio|pareja nueva|nueva pareja|famil(?:y|ies)|new couple");
const ARRIVES = W("veng\\w*|lleg\\w*|tra(?:e|eme|iga|igan)|aparezc\\w*|que se mud\\w*|mud\\w*|cre(?:a|ar|ame)|invit\\w*|sum\\w*|nuev[oa]s?|come|arrives?|bring|create|invite|add|new|move in");
const RIVAL = W("(?:otr[oa]|rival|segund[oa]) (?:dios\\w*)|(?:dios\\w*) (?:rival|otr[oa])|rival|(?:other|rival|second) god(?:dess)?");
const HUSH = W("call\\w*|silenci\\w*|se vaya|desaparezc\\w*|que pare|no (?:hable|moleste|intervenga|haga|juegue)\\w*|dej\\w*|shut up|quiet|be silent|go away|stop|leave|disappear");
const GUARD = W("proteg\\w*|proteja\\w*|defend\\w*|defiend\\w*|cuid\\w*|salv\\w*|protect\\w*|guard\\w*|save|keep .* safe");
const FROM_BEASTS = W("(?:de|contra|from|against) (?:los |las |el |la |the |any )?(lobos?|osos?|fieras?|wolf|wolves|bears?|beasts?)");
const STARS = W("(?:lluvia|noche) de estrellas|estrellas fugaces|estrella fugaz|shooting stars?|meteor shower|starry night");
const FIRST = { es: ["Amparo", "Bautista", "Celina", "Dardo", "Eugenia", "Fermín", "Guadalupe", "Hilario", "Irma", "Joaquín", "Leonor", "Milo"], en: ["Agnes", "Barnaby", "Cora", "Desmond", "Edith", "Felix", "Greta", "Hollis", "Ivy", "Jonah", "Lena", "Miles"] };
const LAST = { es: ["Arrieta", "Bermúdez", "Cardozo", "Domenech", "Escalada", "Funes"], en: ["Ashdown", "Birch", "Crane", "Dunmore", "Ellwood", "Fenn"] };

const first = (c) => c.name.split(" ")[0];
const plain = (actions, es, en) => ({ actions, quiet: !actions.length, note: ["plain", { es, en }] });

function frost(ctx) {
  const { masked, sim } = ctx;
  if (!FREEZE.test(masked) || !WATER.test(masked) || ctx.people.length) return null;
  if (/(?<![a-z])(?:descongel|unfreez)/.test(masked)) return plain([{ power: "season", season: "spring" }, { power: "weather", weather: "clear", hours: 8 }], "Traje la primavera: el hielo se va con ella.", "I brought spring: the ice goes with it.");
  if (sim.climate.season === "winter") return plain([{ power: "weather", weather: "snow", hours: 10 }], "Ya es invierno. Con esta nevada el agua se cubre de hielo.", "It is winter already. This snowfall will cover the water in ice.");
  return plain([{ power: "season", season: "winter" }, { power: "weather", weather: "snow", hours: 10 }], "El agua sola no se congela: traje el invierno, y el lago se cubre de hielo. Ojo, los cultivos también lo sienten.", "Water alone does not freeze: I brought winter, and the lake is icing over. Careful, the crops will feel it too.");
}

function robbery(ctx) {
  const { masked, sim, people } = ctx;
  if (people.length < 2 || !STEAL.test(masked) || !EDIBLE.test(masked)) return null;
  const [thief, victim] = [people[0].citizen, people.find((p) => p.citizen !== people[0].citizen)?.citizen];
  if (!victim) return null;
  const en = sim.language === "en";
  const actions = [{ power: "give", citizen: thief.id, item: "meal", amount: 2 }, { power: "need", citizen: victim.id, need: "food", amount: -0.3 }, { power: "whisper", citizen: victim.id, text: en ? `${first(thief)} took your food while you were not looking.` : `${first(thief)} se llevó tu comida mientras no mirabas.` }];
  actions.unshift({ power: "bond", a: thief.id, b: victim.id, amount: HATE.test(masked) ? -1.4 : -0.6 });
  return plain(actions, `${first(thief)} se quedó con la comida de ${first(victim)}, y ${first(victim)} ya lo sabe.`, `${first(thief)} has ${first(victim)}'s food now, and ${first(victim)} knows it.`);
}

function justice(ctx) {
  const { masked, sim } = ctx;
  if (!PUNISH.test(masked)) return null;
  const en = sim.language === "en";
  const words = en ? "I know what you did." : "Sé lo que hiciste.";
  const sentence = (c) => [{ power: "need", citizen: c.id, need: "mood", amount: -0.7 }, { power: "whisper", citizen: c.id, text: words }];
  if (THIEF.test(masked)) {
    const thieves = livingCitizens(sim).filter((c) => c.feelings.some((f) => f.key === "guilt"));
    if (!thieves.length) return plain([], "Miré en todos los corazones: por ahora nadie robó comida.", "I looked into every heart: so far nobody has stolen food.");
    const names = thieves.map(first).join(", ");
    return plain(thieves.flatMap(sentence), `Fue ${names}. Ya sabe que lo sé.`, `It was ${names}. The guilty now know that I know.`);
  }
  if (!/leccion|escarmient|lesson|pague|pay/.test(masked)) return null;
  const ref = targetsOf(ctx)?.ref;
  if (!ref || ref === "all") return null;
  return [ref].flat().flatMap((id) => sentence(sim.citizen(id)));
}

function household(ctx) {
  const { masked, sim } = ctx;
  if (!FAMILY.test(masked) || !ARRIVES.test(masked) || ctx.people.length) return null;
  const pool = sim.language === "en" ? "en" : "es";
  const taken = new Set(sim.citizens.flatMap((c) => c.name.split(" ")));
  const free = (list) => list.filter((name) => !taken.has(name));
  const surname = free(LAST[pool])[0] ?? LAST[pool][sim.citizens.length % LAST[pool].length];
  const names = free(FIRST[pool]).slice(0, 3);
  if (names.length < 3) return [{ power: "spawn_villager", count: 3 }];
  const at = xy(selectionPoint(ctx.selection) ?? compassPoint(sim, "south"));
  const [one, two, child] = names.map((name) => `${name} ${surname}`);
  return plain([
    { power: "spawn_villager", name: one, age: 34, ...at }, { power: "spawn_villager", name: two, age: 32, ...at }, { power: "spawn_villager", name: child, age: 8, ...at },
    { power: "bond", a: one, b: two, amount: 1.4, love: true },
  ], `Llega la familia ${surname}: ${names[0]}, ${names[1]} y ${names[2]}, que tiene ocho años.`, `The ${surname} family is coming: ${names[0]}, ${names[1]} and ${names[2]}, who is eight.`);
}

const hushRival = (ctx) => (RIVAL.test(ctx.masked) && HUSH.test(ctx.masked) ? plain([], "El otro dios no recibe órdenes. En su panel podés pedirle una tregua o apagar «Dejarlo actuar».", "The other god takes no orders. In its panel you can ask for a truce or switch off \"Let it act\".") : null);

function shelter(ctx) {
  const { masked, sim } = ctx;
  const beasts = GUARD.test(masked) && FROM_BEASTS.exec(masked);
  if (!beasts) return null;
  const kinds = /lob|wol/.test(beasts[0]) ? ["wolf"] : /\bos|bear/.test(beasts[0]) ? ["bear"] : ["wolf", "bear"];
  const present = kinds.filter((kind) => sim.wildlife.animals.some((animal) => animal.kind === kind));
  const ref = ctx.people.length ? targetsOf(ctx).ref : "all";
  return plain([...present.map((target) => ({ power: "destroy", target })), { power: "command", citizen: ref, action: { action: "defend" } }],
    present.length ? "Saqué a las fieras del valle y puse gente a vigilar." : "Ahora no hay ninguna cerca. Igual puse gente a vigilar.", present.length ? "I drove the beasts out of the valley and set people to keep watch." : "There are none around right now. I set people to keep watch all the same.");
}

const starfall = (ctx) => (STARS.test(ctx.masked) ? plain([{ power: "weather", weather: "clear", hours: 8 }, { power: "time", hour: 22 }], "Despejé el cielo y traje la noche. Que miren para arriba.", "I cleared the sky and brought the night. Let them look up.") : null);

export const DECREES = [frost, robbery, justice, household, hushRival, shelter, starfall];

const BECAUSE = /\s*,\s*(?:que|porque|ya que|pues|because|since|as)\s+(?:(?:los|las|el|la|mis|todos|the|my|our|they|everyone)\s+)?[^.,;]*?(?<!\p{L})(?:est[aá]n?|tienen?|hay|hace|falta|faltan|are|is|have|has|need|needs)(?!\p{L})[^.,;]*(?=$|[.;,])/giu;
export const withoutReasons = (text) => text.replace(BECAUSE, "");
