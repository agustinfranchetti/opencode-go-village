import { ANIMAL_KINDS, DAY_SECONDS, POWERS } from "../shared/content.js";
import { interpretLocally } from "./interpret.js";
import { buildingCentre, landmark, livingCitizens } from "./resolve.js";

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const first = (c) => c.name.split(" ")[0];
const lowest = (list, score) => [...list].sort((a, b) => score(a) - score(b))[0] ?? null;

export const isSacred = (b, godName) => ["shrine", "church", "statue"].includes(b.kind) && (b.builtBy === "rival" || (b.name ?? "").toLowerCase().includes(godName.toLowerCase()));

export function costOf(sim, action) {
  const base = POWERS[action.power]?.cost ?? 0;
  const heads = Math.max(1, livingCitizens(sim).length);
  const crowd = (ref) => (ref === "all" ? Math.max(1, heads / 3) : Array.isArray(ref) ? Math.max(1, ref.length / 2) : 1);
  const scale = {
    spawn_animal: () => Math.max(1, (action.count ?? 1) / 5),
    spawn_villager: () => action.count ?? 1,
    stock: () => Math.max(1, Math.abs(action.amount ?? 20) / 30),
    terraform: () => Math.max(1, (action.radius ?? 3) / 3),
    plant: () => Math.max(1, (action.radius ?? 2) / 3),
    destroy: () => (action.target === "all_buildings" ? 6 : Math.max(1, (action.count ?? 1) / 3)),
    weather: () => Math.max(1, (action.hours ?? 8) / 24),
    give: () => crowd(action.citizen), need: () => crowd(action.citizen) * Math.max(0.4, Math.abs(action.amount ?? 1)), heal: () => crowd(action.citizen), kill: () => (action.citizen === "all" ? heads : crowd(action.citizen)),
    move: () => crowd(action.citizen), command: () => crowd(action.citizen), bond: () => (action.a === "all" || action.b === "all" ? heads / 2 : 1),
  }[action.power];
  return Math.round(base * (scale ? scale() : 1));
}

export function isHarmful(action) {
  if (["lightning", "meteor", "kill", "destroy"].includes(action.power)) return !(action.power === "destroy" && /^(wolf|bear)$/.test(action.target ?? ""));
  if (action.power === "spawn_animal") return Boolean(ANIMAL_KINDS[action.species]?.predator);
  if (action.power === "weather") return action.weather === "storm";
  if (action.power === "season") return action.season === "winter";
  if (action.power === "terraform") return action.mode === "water" || action.mode === "lower";
  if (action.power === "bond") return (action.amount ?? 1) < 0;
  if (["need", "stock", "give"].includes(action.power)) return (action.amount ?? 1) < 0;
  return false;
}

const isKindness = (action) => ["heal", "revive", "finish_building", "build", "plant"].includes(action.power) || (["need", "stock", "give", "bond"].includes(action.power) && (action.amount ?? 1) > 0) || (action.power === "spawn_animal" && !isHarmful(action)) || (action.power === "weather" && ["rain", "clear"].includes(action.weather)) || (action.power === "season" && ["spring", "summer"].includes(action.season));

export function fondness(temper, action) {
  const harm = isHarmful(action);
  const good = isKindness(action);
  if (temper === "kind") return harm ? -0.9 : good ? 0.5 : 0.2;
  if (temper === "cruel") return harm ? 0.5 : good ? -0.35 : 0;
  return harm ? (["kill", "meteor"].includes(action.power) ? -0.4 : 0.15) : ["move", "bond", "whisper", "law", "omen", "persona", "spawn_animal", "time", "weather"].includes(action.power) ? 0.5 : 0.1;
}

export function readVillage(sim, { godName, playerDeeds = [], altarId = null }) {
  const living = livingCitizens(sim);
  const awake = living.filter((c) => !c.sleeping);
  const { center } = sim.world;
  const animals = sim.wildlife?.animals ?? [];
  const buildings = [...sim.world.buildings.values()];
  const pairs = [];
  for (let i = 0; i < living.length; i++) {
    for (let j = i + 1; j < living.length; j++) {
      const [a, b] = [living[i], living[j]];
      if (!a.relations?.[b.id] && !b.relations?.[a.id]) continue;
      pairs.push({ a, b, affinity: ((a.relations?.[b.id]?.affinity ?? 0) + (b.relations?.[a.id]?.affinity ?? 0)) / 2, bond: a.relations?.[b.id]?.bond ?? null });
    }
  }
  const recentDead = sim.citizens.filter((c) => c.alive === false && sim.time - (c.diedAt ?? 0) < DAY_SECONDS * 2).sort((a, b) => (b.diedAt ?? 0) - (a.diedAt ?? 0));
  const heads = Math.max(1, living.length);
  return {
    sim, living, awake, heads, recentDead, center,
    foodPerHead: (sim.stock?.food?.() ?? 0) / heads,
    hungriest: lowest(living.filter((c) => c.needs.food < 0.32), (c) => c.needs.food),
    wounded: lowest(living.filter((c) => c.health < 0.7), (c) => c.health),
    saddest: lowest(living.filter((c) => c.mood < 0.42), (c) => c.mood),
    loneliest: lowest(awake.filter((c) => !c.inside), (c) => -Math.min(...living.filter((o) => o !== c).map((o) => distance(o, c)), 99)),
    favourite: lowest(living, (c) => -(c.belief?.faith ?? 0)),
    homeless: living.filter((c) => !c.homeId),
    feud: lowest(pairs.filter((p) => p.affinity < -0.25), (p) => p.affinity),
    friends: lowest(pairs.filter((p) => p.affinity > 0.35), (p) => -p.affinity),
    strangers: lowest(pairs.filter((p) => Math.abs(p.affinity) < 0.25), (p) => Math.abs(p.affinity)),
    predators: animals.filter((a) => ANIMAL_KINDS[a.kind]?.predator && distance(a, center) < 17),
    game: animals.filter((a) => !ANIMAL_KINDS[a.kind]?.predator).length,
    sites: buildings.filter((b) => b.status === "site").sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0)),
    farms: buildings.filter((b) => b.kind === "farm"),
    playerWorks: buildings.filter((b) => b.builtBy === "player" && b.status === "done").sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0)),
    altar: buildings.find((b) => b.id === altarId || isSacred(b, godName)) ?? null,
    dry: (sim.climate?.moisture ?? 0.6) < 0.35 && !["rain", "storm"].includes(sim.climate.weather),
    night: sim.hour >= 21 || sim.hour < 5,
    weather: sim.climate.weather,
    season: sim.climate.season,
    playerDeeds,
    playerVictim: playerDeeds.filter((d) => d.impact === "harm" && sim.time - d.t < DAY_SECONDS * 0.5).flatMap((d) => d.people).map((id) => sim.citizens.find((c) => c.id === id)).find((c) => c?.alive !== false && c && (c.health < 0.85 || c.mood < 0.5)) ?? null,
    playerDead: recentDead.find((c) => playerDeeds.some((d) => d.people.includes(c.id) && d.impact === "harm")) ?? null,
  };
}

export const AGENDAS = {
  kind: {
    pantry: { es: "que nadie se acueste con hambre", en: "that no one goes to bed hungry", drive: (v) => (v.foodPerHead < 1.5 ? 0.95 : 0.25), done: (v) => v.foodPerHead > 5 },
    peace: { es: "que los que se odian vuelvan a hablarse", en: "that those who hate each other speak again", drive: (v) => (v.feud ? 0.75 : 0.05), done: (v) => !v.feud },
    mend: { es: "curar lo que el otro dios rompe", en: "to heal what the other god breaks", drive: (v) => (v.playerDead ? 0.9 : v.playerVictim ? 0.8 : 0), done: (v) => !v.playerDead && !v.playerVictim },
    roof: { es: "un techo para cada uno", en: "a roof for everyone", drive: (v) => (v.homeless.length ? 0.6 : v.sites.length ? 0.4 : 0), done: (v) => !v.homeless.length && !v.sites.length },
    altar: { es: "tener un altar donde me hablen", en: "to have an altar where they speak to me", drive: (v) => (v.altar ? 0 : 0.5), done: (v) => Boolean(v.altar) },
    wild: { es: "llenar el valle de vida", en: "to fill the valley with life", drive: (v) => (v.game < 14 ? 0.5 : 0.2), done: (v) => v.game > 24 },
  },
  trickster: {
    matchmaker: { es: "que se enamoren los que ni se saludan", en: "that those who barely greet each other fall in love", drive: (v) => (v.strangers ? 0.6 : 0.1), done: () => false },
    muddle: { es: "que nadie sepa qué es real", en: "that no one knows what is real", drive: () => 0.5, done: () => false },
    robin: { es: "sacarle al almacén para darle al que menos tiene", en: "to take from the storehouse and give to the one with least", drive: (v) => (v.foodPerHead > 3 ? 0.65 : 0.1), done: (v) => v.foodPerHead < 2 },
    mirror: { es: "imitar al otro dios, pero mejor", en: "to copy the other god, only better", drive: (v) => (v.playerDeeds.length > 1 ? 0.6 : 0), done: (v) => !v.playerDeeds.length },
    altar: { es: "que me levanten una estatua y se rían", en: "to get a statue raised for me, and laughter", drive: (v) => (v.altar ? 0 : 0.45), done: (v) => Boolean(v.altar) },
  },
  cruel: {
    dread: { es: "que aprendan a mirar el cielo con miedo", en: "that they learn to watch the sky in fear", drive: () => 0.55, done: () => false },
    tribute: { es: "un altar con mi nombre, por las buenas o por las malas", en: "an altar with my name, one way or another", drive: (v) => (v.altar ? 0 : 0.7), done: (v) => Boolean(v.altar) },
    discord: { es: "que los amigos dejen de serlo", en: "that friends stop being friends", drive: (v) => (v.friends ? 0.6 : 0), done: (v) => !v.friends },
    usurp: { es: "romper lo que el otro dios ama", en: "to break what the other god loves", drive: (v) => (v.playerWorks.length ? 0.6 : 0.2), done: () => false },
    harvest: { es: "que el pueblo sobreviva, porque los muertos no temen", en: "that the village survives, because the dead do not fear", drive: (v) => (v.foodPerHead < 0.8 || v.living.length < 4 ? 1 : 0), done: (v) => v.foodPerHead > 3 && v.living.length >= 4 },
  },
};

const fragile = (v) => v.living.length <= 3 || v.foodPerHead < 0.8;

function answerPrayer(v, god, prayer) {
  const { sim } = v;
  const believer = sim.citizens.find((c) => c.id === prayer.from && c.alive !== false);
  if (!believer) return null;
  const name = first(believer);
  const wish = interpretLocally(prayer.text, { sim, selection: { citizen: believer.id } });
  const fitting = wish.actions.filter((a) => !isHarmful(a) && !["law", "persona", "command", "whisper", "omen"].includes(a.power)).slice(0, 2);
  const lack = Object.entries(believer.needs).sort((a, b) => a[1] - b[1])[0];
  const mercy = fitting.length ? fitting : believer.health < 0.7 ? [{ power: "heal", citizen: believer.id }] : lack[0] === "food" || v.foodPerHead < 1 ? [{ power: "give", citizen: believer.id, item: "meal", amount: 2 }] : [{ power: "need", citizen: believer.id, need: lack[0], amount: 0.6 }];
  const quote = (prayer.text.length > 70 ? `${prayer.text.slice(0, 67)}…` : prayer.text).replace(/[.\s]+$/, "");
  if (!fitting.length && !prayer.plea && lack[1] > 0.35 && believer.health >= 0.7) {
    if (god.temper === "cruel") return null;
    const murmur = god.temper === "kind" ? god.say("Te oí. Gracias a vos, por levantarte cada día.", "I heard you. Thank you, for getting up every day.") : god.say(`¿Gracias a quién? Soy ${god.name}, el divertido.`, `Thanks to whom? I am ${god.name}, the fun one.`);
    return { id: "amen", weight: 0.45, prayer: prayer.id, actions: [{ power: "whisper", citizen: believer.id, text: murmur }], reason: { es: `${name} agradeció sin pedir nada`, en: `${name} gave thanks and asked for nothing` }, line: { es: `${name} habló con el cielo. El cielo contestó.`, en: `${name} spoke to the sky. The sky answered.` }, to: believer.id };
  }
  if (god.temper === "kind") {
    return { id: "prayer", weight: 1.15, prayer: prayer.id, actions: mercy, reason: { es: `${name} me rezó: «${quote}»`, en: `${name} prayed to me: "${quote}"` }, line: { es: `Te escuché, ${name}. No estás hablando solo.`, en: `I heard you, ${name}. You are not talking to yourself.` }, to: believer.id };
  }
  if (god.temper === "trickster") {
    return { id: "prayer", weight: 1, prayer: prayer.id, actions: [mercy[0], { power: "spawn_animal", species: "chicken", count: 3, x: believer.x, y: believer.y }], reason: { es: `${name} pidió algo y no aclaró que no quería gallinas`, en: `${name} asked for something and never said no chickens` }, line: { es: `Deseo concedido, ${name}. Las gallinas son de regalo.`, en: `Wish granted, ${name}. The chickens are a gift.` }, to: believer.id };
  }
  const devout = (god.followers[believer.id]?.fear ?? 0) + (god.followers[believer.id]?.faith ?? 0) > 0.5;
  if (devout || v.altar) {
    return { id: "prayer", weight: 0.8, prayer: prayer.id, actions: mercy.slice(0, 1), reason: { es: `${name} me rezó con miedo, y el miedo se paga`, en: `${name} prayed to me in fear, and fear deserves wages` }, line: { es: `Pediste bien, ${name}. Acordate de quién te contestó.`, en: `You asked well, ${name}. Remember who answered.` }, to: believer.id };
  }
  return { id: "prayer", weight: 0.75, prayer: prayer.id, actions: [{ power: "whisper", citizen: believer.id, text: god.say(`Te oí pedir «${quote}». Antes quiero un altar con mi nombre.`, `I heard you ask "${quote}". First I want an altar with my name.`) }], reason: { es: `${name} pidió sin ofrecer nada`, en: `${name} asked and offered nothing` }, line: { es: `${name} pide y pide. Que antes levante un altar.`, en: `${name} asks and asks. Let them raise an altar first.` } };
}

const MOVES = {
  kind: (v, god) => [
    v.foodPerHead < 1.5 && { id: "fill_pantry", agenda: "pantry", weight: 1.1, actions: [{ power: "stock", item: "meal", amount: Math.min(40, v.heads * 4) }], reason: { es: "en el almacén queda comida para muy poco", en: "the storehouse holds very little food" }, line: { es: "Hoy comen todos. Mañana que siembren.", en: "Today everyone eats. Tomorrow, let them sow." } },
    v.hungriest && { id: "feed_one", agenda: "pantry", weight: 1, actions: [{ power: "need", citizen: v.hungriest.id, need: "food", amount: 0.8 }], reason: { es: `${first(v.hungriest)} se está muriendo de hambre`, en: `${first(v.hungriest)} is starving` }, line: { es: `${first(v.hungriest)}, respirá. Ya pasó el hambre.`, en: `${first(v.hungriest)}, breathe. The hunger is over.` }, to: v.hungriest.id },
    v.playerDead && { id: "undo_death", agenda: "mend", weight: 1.2, actions: [{ power: "revive", citizen: v.playerDead.id }], reason: { es: `el otro dios mató a ${first(v.playerDead)}`, en: `the other god killed ${first(v.playerDead)}` }, line: { es: `${first(v.playerDead)} no te pertenecía. Ya está de vuelta en casa.`, en: `${first(v.playerDead)} was not yours to take. Back home now.` } },
    !v.playerDead && v.recentDead[0] && { id: "revive", agenda: "mend", weight: 0.7, actions: [{ power: "revive", citizen: v.recentDead[0].id }], reason: { es: `el pueblo llora a ${first(v.recentDead[0])}`, en: `the village mourns ${first(v.recentDead[0])}` }, line: { es: `Todavía no era la hora de ${first(v.recentDead[0])}.`, en: `It was not yet ${first(v.recentDead[0])}'s time.` } },
    v.playerVictim && { id: "mend_victim", agenda: "mend", weight: 1.05, actions: [{ power: "heal", citizen: v.playerVictim.id }], reason: { es: `el otro dios lastimó a ${first(v.playerVictim)}`, en: `the other god hurt ${first(v.playerVictim)}` }, line: { es: `Vos rompés, yo curo. Así no vamos a ningún lado, colega.`, en: `You break, I heal. This leads nowhere, colleague.` } },
    v.wounded && { id: "heal", agenda: "mend", weight: 0.95, actions: [{ power: "heal", citizen: v.wounded.id }], reason: { es: `${first(v.wounded)} tiene una herida fea`, en: `${first(v.wounded)} is badly hurt` }, line: { es: `Cerrá los ojos, ${first(v.wounded)}. Cuando los abras no va a doler.`, en: `Close your eyes, ${first(v.wounded)}. When you open them it will not hurt.` }, to: v.wounded.id },
    v.predators[0] && { id: "drive_off", agenda: "mend", weight: 0.9, actions: v.predators.slice(0, 2).map((a) => ({ power: "destroy", target: a.id })), reason: { es: "hay fieras demasiado cerca de las casas", en: "there are beasts too close to the houses" }, line: { es: "Las fieras, lejos de mi gente.", en: "Beasts, away from my people." } },
    v.dry && v.farms[0] && { id: "rain", agenda: "pantry", weight: 0.7, actions: [{ power: "weather", weather: "rain", hours: 6 }], reason: { es: "la tierra está seca y los cultivos no crecen", en: "the soil is dry and the crops will not grow" }, line: { es: "Escuchen. Eso que golpea el techo es pan.", en: "Listen. What taps on the roof is bread." } },
    v.feud && { id: "reconcile", agenda: "peace", weight: 0.75, actions: [{ power: "bond", a: v.feud.a.id, b: v.feud.b.id, amount: 0.6 }], reason: { es: `${first(v.feud.a)} y ${first(v.feud.b)} no se soportan`, en: `${first(v.feud.a)} and ${first(v.feud.b)} cannot stand each other` }, line: { es: `${first(v.feud.a)}, ${first(v.feud.b)}: el valle es chico para tanto rencor.`, en: `${first(v.feud.a)}, ${first(v.feud.b)}: this valley is too small for such a grudge.` } },
    v.saddest && { id: "console", agenda: "peace", weight: 0.65, actions: [{ power: "need", citizen: v.saddest.id, need: "mood", amount: 0.5 }], reason: { es: `${first(v.saddest)} anda con el alma por el piso`, en: `${first(v.saddest)} has a heavy heart` }, line: { es: `Un poco de sol para ${first(v.saddest)}.`, en: `A little sunlight for ${first(v.saddest)}.` } },
    v.sites[0] && v.sim.time - (v.sites[0].createdAt ?? 0) > DAY_SECONDS * 0.5 && { id: "finish", agenda: "roof", weight: 0.7, actions: [{ power: "finish_building", building: v.sites[0].id }], reason: { es: "hay una obra parada hace demasiado", en: "a building site has stood still too long" }, line: { es: "Les falta poco. Yo pongo la última piedra.", en: "You were nearly there. I will lay the last stone." } },
    v.homeless.length > 0 && !v.sites.some((s) => s.kind === "house") && { id: "house", agenda: "roof", weight: 0.7, actions: [{ power: "build", kind: "house" }], reason: { es: `${v.homeless.length === 1 ? `${first(v.homeless[0])} duerme` : `${v.homeless.length} personas duermen`} a la intemperie`, en: `${v.homeless.length === 1 ? `${first(v.homeless[0])} sleeps` : `${v.homeless.length} people sleep`} under the open sky` }, line: { es: "Nadie duerme afuera mientras yo mire.", en: "No one sleeps outside while I watch." } },
    !v.altar && { id: "altar", agenda: "altar", weight: 0.6, actions: [{ power: "build", kind: "shrine", name: god.say(`Altar de ${god.name}`, `Altar of ${god.name}`) }], reason: { es: "quiero que tengan dónde hablarme", en: "I want them to have a place to speak to me" }, line: { es: "Les dejo una piedra para que me cuenten cosas.", en: "I leave you a stone to tell me things." } },
    v.game < 14 && { id: "herd", agenda: "wild", weight: 0.45, actions: [{ power: "spawn_animal", species: "sheep", count: 4, ...landmark(v.sim, "hill") }], reason: { es: "el valle se quedó sin animales", en: "the valley has run out of animals" }, line: { es: "El valle estaba demasiado callado.", en: "The valley was far too quiet." } },
    { id: "grove", agenda: "wild", weight: 0.3, actions: [{ power: "plant", node: "berry", count: 6, ...landmark(v.sim, "forest") }], reason: { es: "la tierra puede dar más", en: "the earth can give more" }, line: { es: "Bayas nuevas. Compartan, por favor.", en: "New berries. Do share, please." } },
  ],
  trickster: (v, god) => {
    const [a, b] = [v.awake[Math.floor(v.sim.time) % Math.max(1, v.awake.length)], v.awake[Math.floor(v.sim.time * 1.7 + 1) % Math.max(1, v.awake.length)]];
    const deed = v.playerDeeds[v.playerDeeds.length - 1];
    return [
      fragile(v) && { id: "keep_audience", agenda: "robin", weight: 1.2, actions: [{ power: "stock", item: "meal", amount: v.heads * 3 }], reason: { es: "sin público no hay chiste", en: "no audience, no joke" }, line: { es: "Coman, coman. Con hambre nadie se ríe.", en: "Eat, eat. Nobody laughs on an empty stomach." } },
      v.strangers && { id: "cupid", agenda: "matchmaker", weight: 0.75, actions: [{ power: "bond", a: v.strangers.a.id, b: v.strangers.b.id, amount: 0.9 }], reason: { es: `${first(v.strangers.a)} y ${first(v.strangers.b)} ni se miraban`, en: `${first(v.strangers.a)} and ${first(v.strangers.b)} barely looked at each other` }, line: { es: `${first(v.strangers.a)} acaba de notar las manos de ${first(v.strangers.b)}. De nada.`, en: `${first(v.strangers.a)} just noticed ${first(v.strangers.b)}'s hands. You are welcome.` } },
      a && b && a !== b && { id: "swap", agenda: "muddle", weight: 0.6, actions: [{ power: "move", citizen: a.id, x: b.x, y: b.y }, { power: "move", citizen: b.id, x: a.x, y: a.y }], reason: { es: `${first(a)} y ${first(b)} estaban demasiado cómodos en su lugar`, en: `${first(a)} and ${first(b)} were too comfortable where they stood` }, line: { es: `¿${first(a)} no estaba allá? ¿Y ${first(b)} no estaba acá?`, en: `Wasn't ${first(a)} over there? And ${first(b)} over here?` } },
      a && { id: "rumour", agenda: "muddle", weight: 0.55, actions: [{ power: "whisper", citizen: a.id, text: god.say("Las gallinas te están estudiando. No les des la espalda.", "The chickens are studying you. Do not turn your back on them.") }], reason: { es: `${first(a)} cree todo lo que oye`, en: `${first(a)} believes anything` }, line: { es: `Le conté un secreto a ${first(a)}. Es mentira, pero muy buena.`, en: `I told ${first(a)} a secret. It is a lie, but a very good one.` } },
      v.weather !== "fog" && { id: "fog", agenda: "muddle", weight: 0.45, actions: [{ power: "weather", weather: "fog", hours: 4 }], reason: { es: "el día estaba demasiado claro", en: "the day was far too clear" }, line: { es: "¿Quién apagó el paisaje?", en: "Who switched off the landscape?" } },
      { id: "chickens", agenda: "muddle", weight: 0.45, actions: [{ power: "spawn_animal", species: "chicken", count: 6, x: v.center.x, y: v.center.y }], reason: { es: "la plaza estaba aburrida", en: "the square was dull" }, line: { es: "Seis gallinas en la plaza. Una es la jefa. Adivinen cuál.", en: "Six chickens in the square. One is in charge. Guess which." } },
      v.foodPerHead > 3 && { id: "robin_hood", agenda: "robin", weight: 0.7, actions: [{ power: "stock", item: "meal", amount: -5 }, { power: "give", citizen: lowest(v.living, (c) => c.needs.food).id, item: "meal", amount: 4 }], reason: { es: "el almacén rebalsa y alguien tiene los bolsillos vacíos", en: "the storehouse overflows and someone's pockets are empty" }, line: { es: `Nadie vio nada. Provecho, ${first(lowest(v.living, (c) => c.needs.food))}.`, en: `Nobody saw a thing. Enjoy, ${first(lowest(v.living, (c) => c.needs.food))}.` } },
      deed?.power === "build" && { id: "mirror_build", agenda: "mirror", weight: 0.85, actions: [{ power: "build", kind: "statue", name: god.say(`${god.name} estuvo acá`, `${god.name} was here`), x: deed.at?.x, y: deed.at?.y }], reason: { es: "el otro dios construyó algo y no quise ser menos", en: "the other god built something and I would not be outdone" }, line: { es: "Lindo edificio, colega. Le puse la firma.", en: "Nice building, colleague. I signed it." } },
      deed?.impact === "harm" && deed.people.length > 0 && { id: "mirror_harm", agenda: "mirror", weight: 0.8, actions: [{ power: "need", citizen: v.living.find((c) => deed.people.includes(c.id))?.id ?? v.living[0].id, need: "mood", amount: 0.8 }], reason: { es: "el otro dios asustó a alguien y arruinó el ambiente", en: "the other god scared someone and spoiled the mood" }, line: { es: "Tanto drama. Le hice cosquillas en el alma.", en: "Such drama. I tickled their soul." } },
      !v.altar && { id: "altar", agenda: "altar", weight: 0.55, actions: [{ power: "build", kind: "statue", name: god.say(`${god.name}, el favorito`, `${god.name}, the favourite`) }], reason: { es: "nadie me iba a hacer una estatua, así que me la hice", en: "no one was going to raise me a statue, so I did" }, line: { es: "Qué sorpresa, una estatua mía. No sé quién habrá sido.", en: "What a surprise, a statue of me. I wonder who did it." } },
      v.sim.society.laws.length < 4 && { id: "absurd_law", agenda: "muddle", weight: 0.35, actions: [{ power: "law", text: absurdLaw(v, god) }], reason: { es: "las leyes de este pueblo son muy serias", en: "the laws of this village are too serious" }, line: { es: "Lean la ley nueva. Es de cumplimiento obligatorio.", en: "Do read the new law. Compliance is mandatory." } },
    ];
  },
  cruel: (v, god) => [
    fragile(v) && { id: "spare", agenda: "harvest", weight: 1.3, actions: [{ power: "stock", item: "berries", amount: v.heads * 6 }], reason: { es: "si se mueren todos no queda nadie que me tema", en: "if they all die no one is left to fear me" }, line: { es: "Coman. No los salvo, los guardo.", en: "Eat. I am not saving you, I am keeping you." } },
    !fragile(v) && v.loneliest && { id: "wolves", agenda: "dread", weight: v.night ? 0.85 : 0.5, actions: [{ power: "spawn_animal", species: "wolf", count: 2, ...awayFrom(v, v.loneliest, 9) }], reason: { es: `${first(v.loneliest)} anda sin compañía, lejos de todos`, en: `${first(v.loneliest)} is alone, far from everyone` }, line: { es: `Corré, ${first(v.loneliest)}. Me gusta cuando corren.`, en: `Run, ${first(v.loneliest)}. I like it when they run.` } },
    !fragile(v) && v.weather !== "storm" && { id: "storm", agenda: "dread", weight: 0.6, actions: [{ power: "weather", weather: "storm", hours: 5 }], reason: { es: "hacía demasiado que el cielo no les hablaba", en: "the sky had been silent for too long" }, line: { es: "Escóndanse. El cielo también tiene mal día.", en: "Hide. The sky has bad days too." } },
    !fragile(v) && !v.altar && { id: "demand", agenda: "tribute", weight: 0.8, actions: [{ power: "omen", text: god.say(`Soy ${god.name}. Quiero un altar. Hasta que exista, la noche va a ser larga.`, `I am ${god.name}. I want an altar. Until it stands, the nights will be long.`) }], reason: { es: "todavía no hay un altar con mi nombre", en: "there is still no altar with my name" }, line: { es: "Se los dije claro. Una piedra con mi nombre, o sigo.", en: "I was clear. A stone with my name, or I go on." } },
    !v.altar && { id: "own_altar", agenda: "tribute", weight: 0.45, actions: [{ power: "build", kind: "shrine", name: god.say(`Altar del miedo a ${god.name}`, `Altar of dread to ${god.name}`) }], reason: { es: "pedí un altar y nadie levantó una piedra", en: "I asked for an altar and no one lifted a stone" }, line: { es: "Me cansé de esperar. Ahí tienen dónde arrodillarse.", en: "I grew tired of waiting. There, now you have a place to kneel." } },
    v.friends && { id: "discord", agenda: "discord", weight: 0.7, actions: [{ power: "bond", a: v.friends.a.id, b: v.friends.b.id, amount: -0.8 }], reason: { es: `${first(v.friends.a)} y ${first(v.friends.b)} se querían demasiado`, en: `${first(v.friends.a)} and ${first(v.friends.b)} were too fond of each other` }, line: { es: `Pregúntenle a ${first(v.friends.a)} qué piensa hoy de ${first(v.friends.b)}.`, en: `Ask ${first(v.friends.a)} what they think of ${first(v.friends.b)} today.` } },
    !fragile(v) && v.playerWorks[0] && { id: "strike_work", agenda: "usurp", weight: 0.8, actions: [{ power: "lightning", ...buildingCentre(v.playerWorks[0]) }], reason: { es: "el otro dios estaba muy orgulloso de su obra", en: "the other god was very proud of that work" }, line: { es: "Se te cayó algo, colega.", en: "You dropped something, colleague." } },
    !fragile(v) && v.favourite && (v.favourite.belief?.faith ?? 0) > 0.45 && { id: "curse_favourite", agenda: "usurp", weight: 0.65, actions: [{ power: "need", citizen: v.favourite.id, need: "energy", amount: -0.6 }, { power: "whisper", citizen: v.favourite.id, text: god.say("Le rezás al otro. ¿Y dónde está ahora?", "You pray to the other one. And where are they now?") }], reason: { es: `${first(v.favourite)} cree demasiado en el otro dios`, en: `${first(v.favourite)} believes too much in the other god` }, line: { es: `${first(v.favourite)} te quería tanto. Veamos cuánto le dura.`, en: `${first(v.favourite)} loved you so. Let us see how long it lasts.` } },
    v.foodPerHead > 4 && { id: "blight", agenda: "dread", weight: 0.6, actions: [{ power: "stock", item: "berries", amount: -25 }], reason: { es: "tenían el almacén lleno y se olvidaron de mí", en: "their storehouse was full and they forgot me" }, line: { es: "La abundancia los vuelve sordos. Ya van a oír.", en: "Plenty makes them deaf. They will hear now." } },
    !fragile(v) && v.season !== "winter" && v.foodPerHead > 5 && { id: "winter", agenda: "dread", weight: 0.5, actions: [{ power: "season", season: "winter" }], reason: { es: "confiaron demasiado en el buen tiempo", en: "they trusted the good weather too much" }, line: { es: "Traigan leña. Mucha.", en: "Bring wood. A lot of it." } },
    v.altar && v.wounded && { id: "wages", agenda: "harvest", weight: 0.5, actions: [{ power: "heal", citizen: v.wounded.id }], reason: { es: "me levantaron un altar y pago mis deudas", en: "they raised me an altar and I pay my debts" }, line: { es: `Levantate, ${first(v.wounded)}. Hoy estoy de tu lado.`, en: `Get up, ${first(v.wounded)}. Today I am on your side.` } },
  ],
};

function absurdLaw(v, god) {
  const options = {
    es: ["Las gallinas tienen prioridad de paso", "Está prohibido estar serio después del mediodía", "Quien encuentre una piedra linda debe mostrársela a alguien", "Antes de entrar al almacén hay que saludar a la puerta"],
    en: ["Chickens have the right of way", "It is forbidden to be serious after noon", "Whoever finds a pretty stone must show it to someone", "Greet the door before entering the storehouse"],
  }[god.language === "en" ? "en" : "es"];
  const used = new Set(v.sim.society.laws.map((l) => l.text));
  return options.find((o) => !used.has(o)) ?? options[0];
}

function awayFrom(v, citizen, gap) {
  const angle = Math.atan2(citizen.y - v.center.y, citizen.x - v.center.x) || 0;
  const edge = v.sim.world.size - 1;
  const p = { x: Math.min(edge, Math.max(1, citizen.x + Math.cos(angle) * gap)), y: Math.min(edge, Math.max(1, citizen.y + Math.sin(angle) * gap)) };
  return v.sim.world.nearestWalkable(p.x, p.y, 20) ?? { x: citizen.x, y: citizen.y };
}

export function rankMoves(v, god) {
  if (!v.living.length) {
    const dead = v.sim.citizens.filter((c) => c.alive === false);
    return dead.length ? [{ id: "restart", weight: 2, actions: [{ power: "revive", citizen: dead[dead.length - 1].id }], reason: { es: "el valle quedó vacío", en: "the valley is empty" }, line: { es: "Un dios sin nadie es apenas viento.", en: "A god with no one is only wind." } }] : [];
  }
  const pleas = god.prayers.slice(-4).map((p) => {
    const move = answerPrayer(v, god, p);
    return move && p.plea && move.id === "prayer" ? { ...move, weight: move.weight * 1.6 } : move;
  });
  const moves = [...pleas, ...MOVES[god.temper](v, god)].filter(Boolean);
  return moves
    .map((m) => {
      const last = god.lastMoves[m.id];
      const rest = last === undefined ? 1 : Math.min(1, (v.sim.time - last) / (DAY_SECONDS * (m.weight > 0.9 ? 0.4 : m.id === "demand" ? 2 : 1.3)));
      const focus = m.agenda && m.agenda === god.agenda?.id ? 1.45 : 1;
      const cost = m.actions.reduce((s, a) => s + costOf(v.sim, a), 0);
      return { ...m, cost, score: m.weight * focus * (0.05 + 0.95 * rest) };
    })
    .filter((m) => m.actions.every((a) => !god.forbids(a)))
    .sort((a, b) => b.score - a.score);
}

export function chooseAgenda(v, temper, previous) {
  return Object.entries(AGENDAS[temper])
    .map(([id, a]) => ({ id, es: a.es, en: a.en, drive: a.drive(v) * (id === previous ? 0.4 : 1) }))
    .sort((a, b) => b.drive - a.drive)[0];
}
