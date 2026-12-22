import { DAY_SECONDS, ITEMS } from "../shared/content.js";

const HOUR = DAY_SECONDS / 24;
const WET = ["rain", "storm", "snow"];
const first = (c) => c.name.split(" ")[0];
const best = (list, score) => list.reduce((top, item) => (top === null || score(item) > score(top) ? item : top), null);
const who = (...people) => ({ who: people.map((c) => c.id), names: people.map(first) });
const bySpecies = (sim, ids) => sim.wildlife.animals.filter((a) => ids?.includes(a.id));
const larder = (v) => best(Object.entries(v.sim.stock.items()).filter(([kind, n]) => n >= 6 && ITEMS[kind]?.food > 0), ([kind, n]) => n * ITEMS[kind].food);
const steal = (v, share) => {
  const [item, amount] = larder(v) ?? ["berries", 6];
  return { power: "stock", item, amount: -Math.max(3, Math.min(60, Math.round(amount * share))) };
};
const touches = (event, cast) => (event.affected ?? []).some((id) => cast.who.includes(id));
const gives = (event) => ["heal", "revive", "give"].includes(event.power) || (["need", "stock"].includes(event.power) && (event.params?.amount ?? 1) > 0);
const offering = (event) => (event.power === "build" && ["shrine", "church", "statue"].includes(event.params?.kind) ? "bought" : null);
const OFFERING = { power: "build", kind: ["shrine", "church", "statue"] };
const edge = (v, c, gap) => {
  const angle = Math.atan2(c.y - v.center.y, c.x - v.center.x) || 0.7;
  const limit = v.sim.world.size - 2;
  const at = { x: Math.min(limit, Math.max(1, c.x + Math.cos(angle) * gap)), y: Math.min(limit, Math.max(1, c.y + Math.sin(angle) * gap)) };
  const ground = v.sim.world.nearestWalkable(at.x, at.y, 20) ?? c;
  return { x: ground.x, y: ground.y };
};

export const PLOTS = {
  table: {
    temper: "kind",
    weight: (v) => (v.feud ? 0.95 : 0.7),
    cast: (v) => (v.feud ? who(v.feud.a, v.feud.b) : who(best(v.living, (c) => -c.mood), best(v.living, (c) => c.mood))),
    title: { es: "Quiere sentar a todos a la misma mesa, sobre todo a {0} y a {1}.", en: "Wants everyone at the same table, above all {0} and {1}." },
    hint: { es: "Si aportás comida o un edificio, la fiesta es de los dos. Si asustás a alguien, no viene nadie.", en: "Bring food or a building and the feast belongs to you both. Frighten anyone and nobody comes." },
    steps: [
      { after: 0, actions: (v) => [{ power: "stock", item: "meal", amount: Math.min(24, v.heads * 2) }], es: ["Mañana los quiero a todos en la misma mesa. Traigan hambre y dejen los rencores en la puerta. {0}, {1}: hablo de ustedes."], en: ["Tomorrow I want you all at the same table. Bring your hunger and leave your grudges at the door. {0}, {1}: I mean you."] },
      { after: 9 * HOUR, actions: (v) => [{ power: "plant", node: "berry", count: 5, x: v.center.x + 6, y: v.center.y + 4 }], es: ["Falta el postre. Puse unas bayas cerca de la plaza. {0}, juntalas con {1}. Es una orden dulce."], en: ["Dessert is missing. I left some berries near the square. {0}, pick them with {1}. Consider it a sweet order."] },
      { after: 10 * HOUR, actions: (v, cast) => [{ power: "need", citizen: "all", need: "mood", amount: 0.5 }, { power: "bond", a: cast.who[0], b: cast.who[1], amount: 0.6 }], es: ["Miren a los costados. Esto es lo que quería: {0} le pasó el pan a {1}, y nadie contó las migas."], en: ["Look around you. This is what I wanted: {0} passed the bread to {1}, and nobody counted the crumbs."] },
    ],
    foils: (event) => event.impact === "harm",
    joins: (event) => (event.power === "stock" && event.params?.amount > 0) || ["build", "give"].includes(event.power),
    joined: { es: ["¿Trajiste algo para la mesa? Entonces es de los dos. No me lo esperaba, y me gusta no esperármelo."], en: ["You brought something for the table? Then it is ours. I did not expect that, and I like not expecting it."] },
    foiled: { es: ["Con el cielo así no se sienta nadie. Guardé los platos. ¿Era necesario?"], en: ["Nobody sits down under a sky like this. I put the plates away. Was that necessary?"] },
  },
  shelter: {
    temper: "kind",
    urgent: true,
    weight: (v) => (v.playerVictim && v.playerDeeds.filter((d) => d.impact === "harm").length > 1 ? 1.6 : 0),
    cast: (v) => who(v.playerVictim),
    title: { es: "Quiere sacar a {0} de tu alcance y que el pueblo sepa por qué.", en: "Wants {0} out of your reach, and the village to know why." },
    hint: { es: "Curá a {0} o dale algo, y te vuelve a creer. Si volvés a lastimar, se apura.", en: "Heal {0} or give them something and you are believed again. Hurt anyone again and it speeds up." },
    steps: [
      { after: 0, actions: (v, cast) => [{ power: "heal", citizen: cast.who[0] }], es: ["{0} queda bajo mi mano. Todavía podés arreglarlo vos. Prefiero que lo arregles vos."], en: ["{0} is under my hand now. You can still mend this yourself. I would rather you did."] },
      { after: 8 * HOUR, actions: (v, cast, god) => v.living.filter((c) => !cast.who.includes(c.id)).sort((a, b) => (b.belief?.faith ?? 0) - (a.belief?.faith ?? 0)).slice(0, 2).map((c) => ({ power: "whisper", citizen: c.id, text: god.say(`Preguntale a ${cast.names[0]} de dónde vino el golpe. Después decidí a quién rezarle.`, `Ask ${cast.names[0]} where the blow came from. Then decide who you pray to.`) })), es: ["Le conté a dos personas lo que le hiciste a {0}. En este pueblo, dos personas alcanzan."], en: ["I told two people what you did to {0}. In this village, two is enough."] },
      { after: 10 * HOUR, actions: (v, cast, god) => [{ power: "law", text: god.say(`Nadie le reza a quien lastimó a ${cast.names[0]}`, `No one prays to the one who hurt ${cast.names[0]}`) }], es: ["Escribí una ley, y no me gusta escribir leyes. Lleva el nombre de {0}. Leela despacio."], en: ["I wrote a law, and I do not enjoy writing laws. It carries the name of {0}. Read it slowly."] },
    ],
    foils: (event, cast) => gives(event) && touches(event, cast),
    hastens: (event) => event.impact === "harm",
    hastened: { es: ["¿Otra vez? Entonces no espero más."], en: ["Again? Then I am done waiting."] },
    foiled: { es: ["Volviste por {0}. Eso no lo hace cualquiera. Rompo lo que iba a escribir."], en: ["You came back for {0}. Not everyone would. I am tearing up what I was going to write."] },
    peace: true,
  },
  homecoming: {
    temper: "kind",
    weight: (v) => (v.recentDead[0] ? 1.1 : 0),
    cast: (v) => ({ ...who(v.recentDead[0]), gone: true }),
    title: { es: "Quiere traer a {0} de vuelta a casa.", en: "Wants to bring {0} home." },
    hint: { es: "Si lo hacés vos primero, el milagro es tuyo.", en: "Do it first and the miracle is yours." },
    steps: [
      { after: 0, actions: (v, cast, god) => [{ power: "whisper", citizen: best(v.living, (c) => c.relations?.[cast.who[0]]?.affinity ?? 0).id, text: god.say(`No guardes todavía las cosas de ${cast.names[0]}.`, `Do not put away the things of ${cast.names[0]} yet.`) }], es: ["Todavía escucho a {0}. Está cerca, como quien se olvidó las llaves. Denme hasta mañana."], en: ["I can still hear {0}. Close by, like someone who forgot their keys. Give me until tomorrow."] },
      { after: 12 * HOUR, actions: (v, cast) => [{ power: "revive", citizen: cast.who[0] }], es: ["Pongan un plato más. {0} viene con frío."], en: ["Set one more plate. {0} is coming home cold."] },
    ],
    ended: (v, cast) => (v.sim.citizen(cast.who[0])?.alive ? "foiled" : null),
    foiled: { es: ["Me ganaste de mano con {0}. Nunca perdí con tantas ganas."], en: ["You got to {0} before me. I have never been so glad to lose."] },
    peace: true,
  },
  race: {
    temper: "kind",
    weight: (v) => (v.wounded || v.saddest || v.living.some((c) => c.mood < 0.6) ? 0.85 : 0),
    cast: (v) => who(v.wounded ?? v.saddest ?? best(v.living, (c) => -c.mood)),
    title: { es: "Te desafía a ver quién ayuda primero a {0}.", en: "Challenges you to see who helps {0} first." },
    hint: { es: "Curá, regalá o alegrá a {0} antes de que lo haga el otro dios.", en: "Heal, give to or cheer {0} before the other god does." },
    steps: [
      { after: 0, actions: (v, cast, god) => [{ power: "whisper", citizen: cast.who[0], text: god.say("Hay dos dioses mirándote. Hoy eso es una buena noticia.", "Two gods are watching you. Today that is good news.") }], es: ["{0} anda mal y no se lo dijo a nadie. Te corro una carrera, colega: a ver quién llega primero. Te doy medio día de ventaja."], en: ["{0} is not well and has told no one. I will race you, colleague: let us see who gets there first. You have half a day's head start."] },
      { after: 12 * HOUR, actions: (v, cast) => [{ power: "heal", citizen: cast.who[0] }, { power: "need", citizen: cast.who[0], need: "mood", amount: 0.6 }], es: ["Llegué yo. {0} ya respira distinto. No gané nada, salvo una sonrisa, y no la pienso compartir."], en: ["I got there first. {0} is breathing easier. I won nothing but a smile, and I am not sharing it."] },
    ],
    foils: (event, cast) => touches(event, cast) && gives(event),
    foiled: { es: ["Llegaste antes que yo a {0}. Perder así debería estar permitido todos los días."], en: ["You reached {0} before me. Losing like this should be allowed every day."] },
    peace: true,
  },
  wager: {
    temper: "trickster",
    weight: (v) => (v.living.some((c) => c.mood < 0.6) ? 0.9 : 0),
    cast: (v) => who(best(v.living.filter((c) => c.mood < 0.6), (c) => -c.mood)),
    title: { es: "Te apostó que no podés poner de buen humor a {0} antes de mañana.", en: "Bets you cannot cheer {0} up before tomorrow." },
    hint: { es: "Si {0} termina feliz, el otro dios llena el almacén. Regalos, amigos, alegría: vale todo.", en: "If {0} ends up happy, the other god fills the storehouse. Gifts, friends, joy: anything goes." },
    steps: [
      { after: 0, actions: (v, cast, god) => [{ power: "whisper", citizen: cast.who[0], text: god.say("Hoy dos dioses apostaron por tu humor. Sin presión.", "Today two gods placed a bet on your mood. No pressure.") }], es: ["Te apuesto el almacén lleno, colega: no podés poner de buen humor a {0} antes de mañana. Yo miro. Yo siempre miro."], en: ["I bet you a full storehouse, colleague: you cannot cheer {0} up before tomorrow. I am watching. I always am."] },
      { after: 9 * HOUR, actions: (v, cast) => [{ power: "spawn_animal", species: "chicken", count: 3, x: v.sim.citizen(cast.who[0]).x, y: v.sim.citizen(cast.who[0]).y }], es: ["Medio tiempo. {0} sigue con cara de lunes. Mandé tres gallinas para que no digas que juego sucio."], en: ["Half time. {0} still has a Monday face. I sent three chickens so you cannot say I play dirty."] },
      { after: 12 * HOUR, actions: (v, cast, god) => [{ power: "law", text: god.say(`Cada vez que alguien vea a ${cast.names[0]}, tiene que contarle un chiste`, `Whoever meets ${cast.names[0]} must tell a joke`) }], es: ["¡Tiempo! Gané. Como castigo hay una ley nueva sobre {0} y los chistes. Cobro barato."], en: ["Time! I win. As punishment there is a new law about {0} and jokes. I come cheap."] },
    ],
    ended: (v, cast) => ((v.sim.citizen(cast.who[0])?.mood ?? 0) > 0.8 ? "foiled" : null),
    prize: () => [{ power: "stock", item: "meal", amount: 25 }],
    foiled: { es: ["¿{0} se está riendo? ¿De verdad? Bueno. Una apuesta es una apuesta: ahí va tu almacén."], en: ["Is {0} laughing? Really? Fine. A bet is a bet: there goes your storehouse."] },
    peace: true,
  },
  heist: {
    temper: "trickster",
    weight: (v) => (v.foodPerHead > 2.2 && larder(v) ? 0.85 : 0),
    cast: () => who(),
    title: { es: "Va a robar el almacén en dos viajes, escondido en la niebla.", en: "Will rob the storehouse in two trips, hidden in the fog." },
    hint: { es: "Sin niebla se le ve la bolsa: despejá el cielo.", en: "Without fog the sack is in plain sight: clear the sky." },
    steps: [
      { after: 0, actions: () => [{ power: "weather", weather: "fog", hours: 26 }], es: ["Me enteré de que alguien va a robar el almacén. No puedo decir quién. Rima con {god}."], en: ["I hear someone is going to rob the storehouse. I cannot say who. It rhymes with {god}."] },
      { after: 8 * HOUR, actions: (v, cast, god) => [steal(v, 0.12 + god.tide * 0.03)], es: ["Primer viaje. La niebla es una gran amiga: no pregunta qué llevás en la bolsa."], en: ["First trip. Fog is a great friend: it never asks what is in the sack."] },
      { after: 8 * HOUR, actions: (v, cast, god) => [steal(v, 0.22 + god.tide * 0.05), { power: "spawn_animal", species: "chicken", count: 5, x: v.center.x, y: v.center.y }], es: ["Listo el segundo viaje. Dejé cinco gallinas como recibo. Soy ladrón, no maleducado."], en: ["Second trip done. I left five chickens as a receipt. I am a thief, not a savage."] },
    ],
    foils: (event) => event.power === "weather" && event.params?.weather !== "fog",
    ended: (v) => (v.weather !== "fog" ? "spoiled" : null),
    samples: () => [{ power: "stock", amount: -5 }],
    price: { power: "spawn_animal", species: "chicken" },
    foiled: { es: ["¡Eh! ¿Quién prendió la luz? Estaba… contando la comida. Ordenándola. Chau."], en: ["Hey! Who turned on the light? I was… counting the food. Tidying it. Bye."] },
    spoiled: { es: ["Se me fue la niebla antes de tiempo. Hasta el clima es más puntual que yo. Dejo la bolsa."], en: ["The fog left early. Even the weather is more punctual than me. I am putting the sack down."] },
  },
  letters: {
    temper: "trickster",
    weight: (v) => (v.strangers ? 0.8 : 0),
    cast: (v) => who(v.strangers.a, v.strangers.b),
    title: { es: "Le escribe cartas falsas a {0} y a {1} para que se encuentren.", en: "Is forging letters to {0} and {1} so that they meet." },
    hint: { es: "Un susurro tuyo a cualquiera de los dos desarma la broma. O dejalo seguir: capaz sale bien.", en: "One whisper from you to either of them ends the joke. Or let it run: it may turn out well." },
    steps: [
      { after: 0, actions: (v, cast, god) => [{ power: "whisper", citizen: cast.who[0], text: god.say(`Te vi junto al fuego y se me olvidó qué iba a decir. Firmado: ${cast.names[1]}.`, `I saw you by the fire and forgot what I was going to say. Signed: ${cast.names[1]}.`) }], es: ["{0} acaba de recibir una carta firmada por {1}. {1} no sabe escribir así. Yo sí."], en: ["{0} just received a letter signed by {1}. {1} cannot write like that. I can."] },
      { after: 8 * HOUR, actions: (v, cast, god) => [{ power: "whisper", citizen: cast.who[1], text: god.say(`Mañana al mediodía, en la plaza. No faltes. Firmado: ${cast.names[0]}.`, `Tomorrow at noon, in the square. Do not miss it. Signed: ${cast.names[0]}.`) }], es: ["Ahora contestó {1}. Bueno, contesté yo. Tengo una letra preciosa."], en: ["Now {1} has replied. Well, I replied. I have beautiful handwriting."] },
      { after: 10 * HOUR, actions: (v, cast) => [...cast.who.map((id, n) => ({ power: "move", citizen: id, x: v.center.x + n + 1, y: v.center.y + 2 })), { power: "bond", a: cast.who[0], b: cast.who[1], amount: 0.8 }], es: ["{0} y {1}, en la plaza, con dos cartas que no escribieron. Ninguno se fue. Me voy a poner a llorar, qué vergüenza."], en: ["{0} and {1}, in the square, holding two letters they never wrote. Neither walked away. I may cry. How embarrassing."] },
    ],
    foils: (event, cast) => touches(event, cast) && (event.power === "whisper" || (event.power === "bond" && event.params?.amount < 0)),
    foiled: { es: ["Les contaste. Tres borradores hice, colega. Tres. {0} y {1} ahora se ríen de mí, que también es algo."], en: ["You told them. Three drafts, colleague. Three. {0} and {1} are laughing at me now, which is something."] },
  },
  siege: {
    temper: "cruel",
    weight: (v) => (v.predators.length < 2 && !v.recentDead.length ? 0.95 : 0),
    cast: (v) => who(v.loneliest ?? best(v.living, (c) => c.belief?.faith ?? 0)),
    title: { es: "Eligió a {0} para su jauría.", en: "Has chosen {0} for the pack." },
    hint: { es: "Matá a los lobos, levantale un altar, o negociá.", en: "Kill the wolves, raise an altar, or bargain." },
    samples: (sim, cast) => [{ power: "spawn_animal", species: "wolf", x: sim.citizen(cast.who[0])?.x, y: sim.citizen(cast.who[0])?.y }],
    steps: [
      { after: 0, actions: (v, cast, god) => [{ power: "whisper", citizen: cast.who[0], text: god.say("Te elegí. No hiciste nada. Por eso.", "I chose you. You did nothing. That is why.") }], es: ["Elegí a {0}. Antes de mañana suelto a los míos. Tienen un rato para juntarse alrededor de algo."], en: ["I have chosen {0}. Before tomorrow I let mine loose. You have a while to gather around something."] },
      { after: 9 * HOUR, actions: (v, cast) => [{ power: "spawn_animal", species: "wolf", count: 2, ...edge(v, v.sim.citizen(cast.who[0]), 14) }], keeps: true, es: ["Ya están en el borde. Todavía no. Los tengo de la correa, y la correa soy yo."], en: ["They are at the edge now. Not yet. I hold the leash, and the leash is me."] },
      { after: 9 * HOUR, actions: (v, cast, god) => [{ power: "weather", weather: "storm", hours: 4 }, { power: "spawn_animal", species: "wolf", count: Math.min(3, 1 + god.tide), ...edge(v, v.sim.citizen(cast.who[0]), 8) }], es: ["Solté la correa. {0}, no corras en línea recta."], en: ["I let go of the leash. {0}, do not run in a straight line."] },
    ],
    foils: offering,
    ended: (v, cast) => (cast.kept?.length && !bySpecies(v.sim, cast.kept).length ? "foiled" : null),
    price: OFFERING,
    foiled: { es: ["Dos lobos menos. Les había puesto nombre. A vos también te voy a poner uno."], en: ["My wolves are gone. I had named them. I will find a name for you too."] },
    bought: { es: ["Un altar por {0}. Es un buen precio. Llamé a los míos."], en: ["An altar for {0}. A fair price. I called mine back."] },
  },
  tithe: {
    temper: "cruel",
    weight: (v) => (v.foodPerHead > 1.6 && larder(v) && v.burnable ? (v.altar ? 0.6 : 0.85) : 0),
    cast: (v, god) => ({ ...who(), building: v.burnable.id, names: [god.nameOf(v.burnable)] }),
    title: { es: "Reclama tributo: primero la comida, después el fuego.", en: "Demands tribute: first the food, then the fire." },
    hint: { es: "Una ofrenda lo calma: un altar o una estatua. Y el fuego no prende bajo la lluvia.", en: "An offering appeases: an altar or a statue. And fire will not catch in the rain." },
    samples: (sim, cast) => [{ power: "stock", amount: -5 }, { power: "destroy", target: cast.building }],
    steps: [
      { after: 0, actions: (v, cast, god) => [{ power: "omen", text: god.say(`${god.name} no recibió nada este mes. ${god.name} sabe contar.`, `${god.name} has received nothing this month. ${god.name} can count.`) }], es: ["Quiero una ofrenda antes de mañana. Primero voy a tocar la comida. Después, algo que arda."], en: ["I want an offering before tomorrow. First I will touch the food. Then something that burns."] },
      { after: 9 * HOUR, actions: (v, cast, god) => [steal(v, 0.15 + god.tide * 0.04)], es: ["Primera cuota. Lo que falta en el almacén es lo que faltó en mi altar. Falta la segunda, y es de madera."], en: ["First payment. What is missing from the storehouse was missing from my altar. The second is made of wood."] },
      { after: 9 * HOUR, waits: (v) => WET.includes(v.weather), actions: (v, cast) => [{ power: "destroy", target: cast.building, fire: true }], es: ["Segunda cuota: {0}. Corran con los baldes. Me gusta verlos trabajar juntos."], en: ["Second payment: {0}. Run for the buckets. I like watching you work together."] },
    ],
    foils: (event, cast, stage) => offering(event) ?? (stage === 2 && event.power === "weather" && WET.includes(event.params?.weather)),
    ended: (v, cast) => (v.sim.world.buildings.has(cast.building) ? null : "lost"),
    price: OFFERING,
    foiled: { es: ["Hiciste llover sobre mi fuego. Bien jugado. Mojado, pero bien jugado."], en: ["You made it rain on my fire. Well played. Damp, but well played."] },
    bought: { es: ["Pagaron. ¿Ven que no era tan difícil? {0} se queda en pie."], en: ["They paid. Was that so hard? {0} stays standing."] },
  },
  theft: {
    temper: "cruel",
    weight: (v) => ((v.favourite?.belief?.faith ?? 0) > 0.28 && !v.favourite.illness && v.favourite.health > 0.8 ? 0.8 : 0),
    cast: (v) => who(v.favourite),
    title: { es: "Quiere robarte a {0}, que te reza a vos.", en: "Wants to steal {0}, who prays to you." },
    hint: { es: "Va a llegar una fiebre. Si {0} se cura por tu mano, no te lo saca nadie.", en: "A fever is coming. If you are the one who heals {0}, nobody takes them from you." },
    samples: (sim, cast) => [{ power: "need", citizen: cast.who[0], need: "health", amount: -1 }],
    steps: [
      { after: 0, actions: (v, cast, god) => [{ power: "whisper", citizen: cast.who[0], text: god.say("Le rezás al otro. Vamos a ver si contesta.", "You pray to the other one. Let us see if there is an answer.") }], es: ["{0} te reza a vos, colega. Qué ternura. Vamos a ver si atendés."], en: ["{0} prays to you, colleague. How tender. Let us see if you answer."] },
      { after: 6 * HOUR, actions: (v, cast) => [{ power: "need", citizen: cast.who[0], need: "health", amount: -1 }], es: ["{0} tiene fiebre y mira para arriba. ¿Estás ahí, o le digo que saliste?"], en: ["{0} has a fever and is looking up. Are you there, or shall I say you stepped out?"] },
      { after: 9 * HOUR, actions: (v, cast) => [{ power: "heal", citizen: cast.who[0] }], es: ["Al final tuve que curar yo a {0}. Preguntale ahora a quién le reza."], en: ["In the end I had to heal {0} myself. Ask now who gets the prayers."] },
    ],
    foils: (event, cast) => touches(event, cast) && ["heal", "need", "give"].includes(event.power) && (event.params?.amount ?? 1) > 0,
    ended: (v, cast, stage) => (stage === 2 && !v.sim.citizen(cast.who[0])?.illness ? "spoiled" : null),
    price: OFFERING,
    foiled: { es: ["Llegaste a tiempo con {0}. Lástima. Me había aprendido su nombre."], en: ["You reached {0} in time. A pity. I had learned that name."] },
    spoiled: { es: ["La fiebre de {0} la bajaron entre ellos. Ni vos ni yo. Qué falta de respeto."], en: ["They nursed {0} back among themselves. Not you, not me. How disrespectful."] },
  },
};

export const LOST = {
  es: { kind: ["Lo dejo acá. {0} necesita otra cosa, y yo también."], trickster: ["Se me fue la broma de las manos. Hagamos como que no pasó."], cruel: ["Esto ya no me sirve. Busco otra cosa."] },
  en: { kind: ["I will leave it here. {0} needs something else, and so do I."], trickster: ["The joke slipped out of my hands. Let us pretend it never happened."], cruel: ["This is no use to me now. I will find something else."] },
};

export const TRUCE = {
  es: { trickster: "Tres bromas arruinadas. Te propongo una tregua de tres días: me porto bien y vos no se lo contás a nadie.", cruel: "Tres veces te me pusiste adelante. Nadie lo había hecho. Tenés tres días de paz. Usalos para prepararte." },
  en: { trickster: "Three ruined jokes. I offer a three-day truce: I behave, and you tell no one.", cruel: "Three times you stood in my way. No one ever had. You have three days of peace. Use them to get ready." },
};

export function seekPlots(v, god) {
  if (v.living.length < 5 || v.foodPerHead < 0.8) return [];
  return Object.entries(PLOTS).flatMap(([id, plot]) => {
    const weight = plot.temper === god.temper ? plot.weight(v) : 0;
    const cast = weight > 0 ? plot.cast(v, god) : null;
    return cast && cast.who.length === new Set(cast.who).size ? [{ id, weight, cast, urgent: Boolean(plot.urgent) }] : [];
  });
}

export const fill = (line, cast, god) => line.replaceAll("{0}", cast.names[0] ?? "").replaceAll("{1}", cast.names[1] ?? "").replaceAll("{god}", god.name).trim();

export const near = (v, cast) => cast.who.every((id) => v.sim.citizen(id)?.alive || v.sim.citizen(id) && cast.gone);
