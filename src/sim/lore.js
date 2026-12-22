import { aName, joinWords, sentence, theName } from "./grammar.js";
import { firstName, nameOf } from "./text.js";

const mishap = {
  es: { woodcutting: "Se le vino un árbol encima", mining: "Se le desprendió una piedra", building: "Se cayó de un andamio", hunting: "Tropezó con su propia lanza", fishing: "Resbaló en las piedras de la orilla", farming: "Se cortó con la azada", cooking: "Se quemó con la olla" },
  en: { woodcutting: "A tree came down on top of them", mining: "A rock broke loose above them", building: "They fell off the scaffolding", hunting: "They tripped on their own spear", fishing: "They slipped on the rocks by the shore", farming: "They cut themselves with the hoe", cooking: "They got burned by the pot" },
};
const beast = { es: { wolf: "un lobo", bear: "un oso" }, en: { wolf: "a wolf", bear: "a bear" } };
const why = {
  es: { envy: "envidia", jealousy: "celos", theft: "la comida que faltó", quarrel: "una pelea", insult: "viejos reproches", neglect: "una promesa rota" },
  en: { envy: "envy", jealousy: "jealousy", theft: "the missing food", quarrel: "a fight", insult: "old grievances", neglect: "a broken promise" },
};
const join = (names, and) => (names.length < 2 ? names[0] ?? "" : `${names.slice(0, -1).join(", ")} ${and} ${names.at(-1)}`);
const y = (names) => names.length > 1 && /^h?i(?!e)/i.test(names.at(-1)) ? "e" : "y";
const list = { es: (names) => join(names, y(names)), en: (names) => join(names, "and") };

const healed = {
  es: {
    fever: (v) => (v.by ? `${v.by} no se movió del lado de ${v.name} hasta que le bajó la fiebre.` : `A ${v.name} le bajó la fiebre.`),
    wound: (v) => (v.by ? `${v.by} le salvó la vida a ${v.name}: la herida cerró.` : `La herida de ${v.name} cerró. Va a vivir.`),
    age: (v) => `${v.name} volvió a levantarse de la cama. Todavía no era la hora.`,
  },
  en: {
    fever: (v) => (v.by ? `${v.by} stayed beside ${v.name} until the fever broke.` : `${v.name}'s fever broke.`),
    wound: (v) => (v.by ? `${v.by} saved ${v.name}'s life: the wound has closed.` : `${v.name}'s wound has closed. They will live.`),
    age: (v) => `${v.name} got out of bed again. It was not time yet.`,
  },
};
const cure = {
  es: {
    fever: (v) => (v.by ? `${v.by} me cuidó hasta que se me fue la fiebre.` : "Se me fue la fiebre."),
    wound: (v) => (v.by ? `${v.by} me cerró la herida. Le debo la vida.` : "La herida cerró. Pensé que me moría."),
    age: () => "Pensé que era el final, pero acá sigo.",
  },
  en: {
    fever: (v) => (v.by ? `${v.by} looked after me until the fever left.` : "My fever is gone."),
    wound: (v) => (v.by ? `${v.by} closed my wound. I owe them my life.` : "The wound closed. I thought I was dying."),
    age: () => "I thought it was the end, but I am still here.",
  },
};

const TALES = {
  meteor: ["blood",
    (v) => `${v.by ? `${v.by} arrojó una roca de fuego` : "Una roca de fuego cayó"} ${v.splash ? "al agua" : "del cielo"}.${v.ruins?.length ? ` No quedó nada en pie: ${list.es(v.ruins.map((name) => theName("es", name)))}.` : ""}${v.victims?.length ? ` ${v.victims.length > 1 ? "Murieron" : "Murió"} ${list.es(v.victims)}.` : ""}`,
    (v) => `${v.by ? `${v.by} hurled a rock of fire` : "A rock of fire fell"} ${v.splash ? "into the water" : "from the sky"}.${v.ruins?.length ? ` Nothing is left of ${list.en(v.ruins.map((name) => theName("en", name)))}.` : ""}${v.victims?.length ? ` ${list.en(v.victims)} died.` : ""}`],
  fire: ["blood", (v) => `¡Fuego en ${v.building}! ${wordOf("es", v.source)}`, (v) => `Fire at ${v.building}! ${wordOf("en", v.source)}`],
  fireSpread: ["blood", (v) => `El fuego saltó a ${v.building}.`, (v) => `The fire jumped to ${v.building}.`],
  fireOut: ["gold", (v) => (v.names.length ? `${list.es(v.names)} ${v.names.length > 1 ? "apagaron" : "apagó"} el incendio de ${v.building} a baldazos.` : `La lluvia apagó el incendio de ${v.building}.`), (v) => (v.names.length ? `${list.en(v.names)} put out the fire at ${v.building}, bucket by bucket.` : `The rain put out the fire at ${v.building}.`)],
  fireLost: ["blood", (v) => `${v.building} quedó en cenizas.`, (v) => `${v.building} burned to ashes.`],
  stormComing: ["lapis", () => "El cielo se pone negro. Se viene una tormenta de las malas.", () => "The sky is turning black. A bad storm is coming."],
  stormDamage: ["blood", (v) => `La tormenta arrancó medio techo: ${v.building}.`, (v) => `The storm tore half the roof off: ${v.building}.`],
  hail: ["blood", (v) => `El granizo arrasó ${v.building}.`, (v) => `Hail flattened ${v.building}.`],
  snowRoof: ["blood", (v) => `El peso de la nieve hundió un techo: ${v.building}.`, (v) => `The weight of the snow caved in a roof: ${v.building}.`],
  bolt: ["blood", (v) => (v.building ? `Un rayo cayó sobre ${v.building}.` : "Un rayo partió un árbol cerca del pueblo."), (v) => (v.building ? `Lightning struck ${v.building}.` : "Lightning split a tree near the village.")],
  fever: ["blood", (v) => `${v.name} cayó con fiebre. Puede ser contagioso.`, (v) => `${v.name} came down with a fever. It may be catching.`],
  feverSpread: ["blood", (v) => (v.count > 3 ? `La fiebre corre de casa en casa: ya van ${v.count}, y ahora cayó ${v.name}.` : `${v.name} también se enfermó.`), (v) => (v.count > 3 ? `The fever runs from house to house: ${v.count} now, and ${v.name} is the latest.` : `${v.name} fell ill too.`)],
  recovered: ["gold", (v) => healed.es[v.kind]?.(v) ?? healed.es.fever(v), (v) => healed.en[v.kind]?.(v) ?? healed.en.fever(v)],
  feverOver: ["gold", () => "Ya no queda nadie con fiebre en el pueblo.", () => "Nobody in the village has the fever anymore."],
  accident: ["blood", (v) => `${mishap.es[v.work] ?? "Tuvo un accidente"}: ${v.name} ${v.grave ? "pierde mucha sangre. Hay que curarle la herida ya" : "está mal"}.`, (v) => `${mishap.en[v.work] ?? "There was an accident"}: ${v.name} ${v.grave ? "is losing a lot of blood and needs care now" : "is badly hurt"}.`],
  fading: ["blood", (v) => `${v.name} ya no se levanta de la cama. A los ${v.age} años, se está apagando.`, (v) => `${v.name} no longer gets out of bed. At ${v.age}, life is slipping away.`],
  wolvesNear: ["lapis", () => "Hay huellas de lobos entre las casas. Esta noche, que nadie ande a solas.", () => "There are wolf tracks between the houses. Nobody should walk alone tonight."],
  bearNear: ["lapis", () => "Encontraron marcas de garras en los árboles: hay un oso en el valle.", () => "Claw marks on the trees: there is a bear in the valley."],
  blight: ["blood", (v) => `Una plaga se comió la mitad de ${v.building}.`, (v) => `A blight ate half of ${v.building}.`],
  rats: ["blood", (v) => `Las ratas entraron al almacén. Se perdió comida para ${v.days} ${v.days === 1 ? "día" : "días"}.`, (v) => `Rats got into the storehouse. Food for ${v.days} ${v.days === 1 ? "day" : "days"} is gone.`],
  theft: ["blood", (v) => `Faltó comida del almacén. Las miradas van hacia ${v.name}.`, (v) => `Food went missing from the storehouse. Eyes turn to ${v.name}.`],
  hungry: ["blood", () => "El almacén está vacío. En el pueblo se pasa hambre.", () => "The storehouse is empty. The village is going hungry."],
  lean: ["lapis", (v) => `Llega el invierno con comida para ${v.days} ${v.days === 1 ? "día" : "días"}. No va a alcanzar.`, (v) => `Winter arrives with food for ${v.days} ${v.days === 1 ? "day" : "days"}. It will not be enough.`],
  noWood: ["blood", () => "Se acabó la leña. Las casas están heladas.", () => "The firewood ran out. The houses are freezing."],
  thaw: ["gold", (v) => `Terminó el invierno. ${v.count === 1 ? "Queda una sola persona" : `Quedan ${v.count}`} para contarlo.`, (v) => `Winter is over. ${v.count === 1 ? "One person is" : `${v.count} are`} left to tell of it.`],
  shoal: ["gold", () => "El lago se llenó de peces. Hoy se come bien.", () => "The lake is full of fish. Tonight we eat well."],
  herd: ["gold", () => "Una manada de ciervos bajó al valle.", () => "A herd of deer came down into the valley."],
  bounty: ["gold", (v) => `${v.name} encontró un panal enorme y lo compartió con todos.`, (v) => `${v.name} found a huge honeycomb and shared it with everyone.`],
  quarrel: ["blood", (v) => `${v.a} y ${v.b} se fueron a las manos por ${why.es[v.why] ?? why.es.insult}.`, (v) => `${v.a} and ${v.b} came to blows over ${why.en[v.why] ?? why.en.insult}.`],
  envy: ["plain", (v) => `${v.a} mira con envidia lo que tiene ${v.b}.`, (v) => `${v.a} looks at what ${v.b} has with envy.`],
  jealousy: ["blood", (v) => `${v.a} quería a ${v.c}, pero ${v.c} eligió a ${v.b}.`, (v) => `${v.a} loved ${v.c}, but ${v.c} chose ${v.b}.`],
  reconciled: ["gold", (v) => `${v.a} y ${v.b} hicieron las paces.`, (v) => `${v.a} and ${v.b} made peace.`],
  wedding: ["gold", (v) => `${v.a} y ${v.b} se casaron junto al fuego.`, (v) => `${v.a} and ${v.b} were married by the fire.`],
  parted: ["blood", (v) => `${v.a} y ${v.b} ya no están juntos.`, (v) => `${v.a} and ${v.b} are no longer together.`],
  expecting: ["gold", (v) => `${v.a} y ${v.b} esperan un bebé.`, (v) => `${v.a} and ${v.b} are expecting a baby.`],
  birth: ["gold", (v) => `Nació ${v.name}, de ${v.a} y ${v.b}.`, (v) => `${v.name} was born to ${v.a} and ${v.b}.`],
  foundling: ["gold", (v) => `${v.a} y ${v.b} adoptaron a ${v.name}, que llegó al pueblo sin nadie.`, (v) => `${v.a} and ${v.b} took in ${v.name}, who came to the village with no one.`],
  steps: ["gold", (v) => `${v.name} dio sus primeros pasos.`, (v) => `${v.name} took the first steps.`],
  grown: ["gold", (v) => `${v.name} ya no es una criatura: hoy trabaja a la par de todos.`, (v) => `${v.name} is a child no more, and works alongside everyone from today.`],
  orphan: ["plain", (v) => `${v.name} se quedó sin familia. ${v.by} le abrió su casa.`, (v) => `${v.name} lost the whole family. ${v.by} opened a home for them.`],
  frail: ["lapis", (v) => `A ${v.name} le pesan los ${v.age} años. Quizás no le quede mucho.`, (v) => `${v.name} feels the weight of ${v.age} years. There may not be long left.`],
  funeral: ["blood", (v) => `Despidieron a ${v.name}. ${v.count === 1 ? "Fue una sola persona" : `Fueron ${v.count}`} a su entierro.`, (v) => `They laid ${v.name} to rest. ${v.count === 1 ? "One person" : `${v.count} people`} came to the burial.`],
  arcDone: ["gold", (v) => v.ending.es, (v) => v.ending.en],
  arcLost: ["plain", (v) => v.ending.es, (v) => v.ending.en],
  giant: ["gold", () => "Un gigante pisó el valle. Se sintió en los pies antes de verlo.", () => "A giant set foot in the valley. People felt it in their feet before they saw it."],
  glow: ["gold", () => "Una luz bajó al pueblo y caminó entre las casas sin tocar el suelo.", () => "A light came down and moved among the houses without touching the ground."],
  answered: ["gold", (v) => `${v.god ?? "El cielo"} escuchó la plegaria de ${v.name}: «${v.prayer}»`, (v) => `${v.god ?? "The sky"} heard ${v.name}'s prayer: “${v.prayer}”`],
  unanswered: ["plain", (v) => `Nadie respondió la plegaria de ${v.name}: «${v.prayer}»`, (v) => `Nobody answered ${v.name}'s prayer: “${v.prayer}”`],
  causeway: ["gold", (v) => (v.kind === "bridge" ? "El pueblo tendió un puente para volver a unir sus tierras." : "El pueblo abrió un paso de arena para quienes quedaron aislados."), (v) => (v.kind === "bridge" ? "The village threw a bridge across to join its lands again." : "The village piled up a path of sand for those who were cut off.")],
  storyNight: ["gold", (v) => `Junto al fuego, ${v.name} volvió a contar aquella historia: «${v.story}»`, (v) => `By the fire, ${v.name} told that story again: “${v.story}”`],
};

export const TALE_KINDS = Object.keys(TALES);

const FEELINGS = {
  grief: [-0.3, 4, (v) => `Extraña a ${v.name}.`, (v) => `Misses ${v.name}.`],
  widowed: [-0.48, 6, (v) => `Perdió a ${v.name}, el amor de su vida.`, (v) => `Lost ${v.name}, the love of their life.`],
  bereaved: [-0.5, 6, (v) => `Perdió a ${v.name}, sangre de su sangre.`, (v) => `Lost ${v.name}, their own blood.`],
  relief: [0.06, 1, (v) => `No llora a ${v.name}.`, (v) => `Sheds no tears for ${v.name}.`],
  farewell: [0.08, 2, (v) => `Pudo despedirse de ${v.name}.`, (v) => `Got to say goodbye to ${v.name}.`],
  homeless: [-0.2, 2, () => "Perdió su casa.", () => "Lost their home."],
  hunger: [-0.14, 1, () => "Pasó hambre.", () => "Went hungry."],
  cold: [-0.12, 0.6, () => "Pasó una noche helada.", () => "Spent a freezing night."],
  fright: [-0.14, 1, (v) => `Tiene miedo: ${v.what}.`, (v) => `Is afraid: ${v.what}.`],
  wounded: [-0.12, 1.5, () => "Le duelen las heridas.", () => "Is in pain from the wounds."],
  ill: [-0.12, 1, () => "Tiene fiebre.", () => "Has a fever."],
  recovered: [0.14, 1, () => "Volvió a sentirse con fuerzas.", () => "Feels strong again."],
  hero: [0.2, 2, (v) => `Siente orgullo: ${v.what}.`, (v) => `Is proud: ${v.what}.`],
  saved: [0.12, 1.5, (v) => `Le debe la casa a ${v.name}.`, (v) => `Owes the house to ${v.name}.`],
  inlove: [0.24, 4, (v) => `Está con ${v.name} y se le nota.`, (v) => `Is with ${v.name}, and it shows.`],
  heartbreak: [-0.32, 3, (v) => `Tiene el corazón roto por ${v.name}.`, (v) => `Is heartbroken over ${v.name}.`],
  parent: [0.26, 4, (v) => `Mira a ${v.name} y se le pasa todo.`, (v) => `One look at ${v.name} and all is well.`],
  expecting: [0.14, 2, () => "Espera un bebé.", () => "Is expecting a baby."],
  grudge: [-0.09, 2.5, (v) => `No perdona a ${v.name}: ${why.es[v.why] ?? why.es.insult}.`, (v) => `Cannot forgive ${v.name}: ${why.en[v.why] ?? why.en.insult}.`],
  suspected: [-0.2, 2, () => "Lo miran como si hubiera robado.", () => "They look at them like a thief."],
  guilt: [-0.12, 3, () => "Se llevó comida del almacén a escondidas.", () => "Took food from the storehouse in secret."],
  peace: [0.14, 2, (v) => `Hizo las paces con ${v.name}.`, (v) => `Made peace with ${v.name}.`],
  triumph: [0.26, 3, (v) => `Lo consiguió: ${v.what}.`, (v) => `Did it: ${v.what}.`],
  failure: [-0.16, 2, (v) => `No pudo: ${v.what}.`, (v) => `Could not do it: ${v.what}.`],
  frail: [-0.06, 3, () => "Siente que el tiempo se acaba.", () => "Feels that time is running out."],
  feast: [0.07, 0.6, () => "Comió en buena compañía.", () => "Ate in good company."],
  story: [0.06, 0.8, () => "Anoche hubo historias junto al fuego.", () => "There were stories by the fire last night."],
  answered: [0.22, 2, () => "El cielo escuchó su plegaria.", () => "The sky heard their prayer."],
  forsaken: [-0.1, 1.5, () => "Rezó y nadie respondió.", () => "Prayed, and nobody answered."],
  mended: [0.08, 1, (v) => `Dejó en condiciones ${v.what}.`, (v) => `Set ${v.what} right.`],
};

const CRAFTS = {
  es: { woodcutting: "con el hacha", mining: "en la cantera", foraging: "buscando frutos", fishing: "con la caña", hunting: "en la caza", farming: "en la huerta", cooking: "en la cocina", building: "levantando casas", guarding: "haciendo guardia", healing: "curando", teaching: "enseñando", leading: "al frente del pueblo", art: "en el arte", faith: "en la fe" },
  en: { woodcutting: "with an axe", mining: "at the quarry", foraging: "at finding food in the wild", fishing: "with a rod", hunting: "on the hunt", farming: "in the fields", cooking: "in the kitchen", building: "at raising houses", guarding: "on watch", healing: "at healing", teaching: "at teaching", leading: "at leading the village", art: "in art", faith: "in faith" },
};

const ARCS = {
  house: {
    goal: ["Levantar una casa propia, con mis manos", "Raise a house of my own, with my own hands"],
    next: ["Falta juntar madera y piedra, y construir la casa.", "Gather wood and stone, then build the house."],
    done: [(v) => `${v.name} terminó su propia casa y durmió ahí por primera vez.`, (v) => `${v.name} finished a house of their own and slept there for the first time.`],
    lost: [(v) => `${v.name} dejó para otro momento la casa con la que soñaba.`, (v) => `${v.name} put the dreamed house off for another day.`],
  },
  court: {
    goal: [(v) => `Ganarme el corazón de ${v.with}`, (v) => `Win ${v.with}'s heart`],
    next: [(v) => `Hablar con ${v.with}, llevarle un regalo, estar cerca.`, (v) => `Talk to ${v.with}, bring a gift, stay close.`],
    done: [(v) => `${v.name} se animó a decirlo, y ${v.with} dijo que sí.`, (v) => `${v.name} dared to say it, and ${v.with} said yes.`],
    lost: [(v) => `${v.name} entendió que ${v.with} nunca le iba a corresponder.`, (v) => `${v.name} understood that ${v.with} would never love them back.`],
  },
  master: {
    goal: [(v) => `Que nadie me iguale ${v.craft}`, (v) => `Have no equal ${v.craft}`],
    next: [(v) => `Practicar todos los días${v.with ? ` y superar a ${v.with}` : ""}.`, (v) => `Practise every day${v.with ? ` and outdo ${v.with}` : ""}.`],
    done: [(v) => `Ya nadie en el pueblo iguala a ${v.name} ${v.craft}.`, (v) => `Nobody in the village can match ${v.name} ${v.craft} any more.`],
    lost: [(v) => `${v.name} aceptó que alguien le gana ${v.craft}.`, (v) => `${v.name} accepted that someone else is better ${v.craft}.`],
  },
  avenge: {
    goal: [(v) => `Cobrarle a ${beast.es[v.beast]} la muerte de ${v.with}`, (v) => `Make ${beast.en[v.beast]} pay for ${v.with}'s death`],
    next: ["Salir de día, con compañía, a buscar a la fiera.", "Go out by day, not alone, and find the beast."],
    done: [(v) => `${v.name} vengó a ${v.with}. Volvió temblando y sin decir una palabra.`, (v) => `${v.name} avenged ${v.with}, and came back shaking, without a word.`],
    lost: [(v) => `${v.name} soltó la lanza. Nada le va a devolver a ${v.with}.`, (v) => `${v.name} put down the spear. Nothing will bring ${v.with} back.`],
  },
  reconcile: {
    goal: [(v) => `Hacer las paces con ${v.with}`, (v) => `Make peace with ${v.with}`],
    next: [(v) => `Hablar con ${v.with} de frente, sin gritos.`, (v) => `Talk to ${v.with} face to face, without shouting.`],
    done: [(v) => `${v.name} y ${v.with} volvieron a hablarse.`, (v) => `${v.name} and ${v.with} are on speaking terms again.`],
    lost: [(v) => `${v.name} se cansó de pedirle perdón a ${v.with}.`, (v) => `${v.name} grew tired of apologising to ${v.with}.`],
  },
  feud: {
    goal: [(v) => `Que ${v.with} me lo pague`, (v) => `Make ${v.with} answer for it`],
    next: [(v) => `Encarar a ${v.with} delante de todos.`, (v) => `Confront ${v.with} in front of everyone.`],
    done: [(v) => `${v.name} encaró a ${v.with} y le dijo todo en la cara.`, (v) => `${v.name} confronted ${v.with} and said it all out loud.`],
    lost: [(v) => `A ${v.name} se le fue pasando la bronca con ${v.with}.`, (v) => `${v.name}'s anger at ${v.with} faded away.`],
  },
  child: {
    goal: [(v) => `Tener un bebé con ${v.with}`, (v) => `Have a baby with ${v.with}`],
    next: ["Que haya comida de sobra y un techo seguro.", "Plenty of food and a safe roof."],
    done: [(v) => `${v.name} y ${v.with} ya tienen la familia que querían.`, (v) => `${v.name} and ${v.with} have the family they wanted.`],
    lost: [(v) => `${v.name} y ${v.with} dejaron de esperar un bebé.`, (v) => `${v.name} and ${v.with} stopped hoping for a baby.`],
  },
  legacy: {
    goal: [(v) => `Dejarle al pueblo ${v.building}`, (v) => `Leave the village ${v.building}`],
    next: [(v) => `Juntar materiales y construir ${v.building}.`, (v) => `Gather materials and build ${v.building}.`],
    done: [(v) => `El sueño de ${v.name} está en pie: ${v.building} para todo el pueblo.`, (v) => `${v.name}'s dream is standing: ${v.building} for the whole village.`],
    lost: [(v) => `El sueño de ${v.name} quedó sin construir.`, (v) => `${v.name}'s dream was never built.`],
  },
  memorial: {
    goal: [(v) => `Levantar una estatua en memoria de ${v.with}`, (v) => `Raise a statue in memory of ${v.with}`],
    next: ["Juntar piedra y tallarla.", "Gather stone and carve it."],
    done: [(v) => `${v.name} levantó una estatua para que nadie olvide a ${v.with}.`, (v) => `${v.name} raised a statue so that nobody forgets ${v.with}.`],
    lost: [(v) => `${v.name} prefirió recordar a ${v.with} en silencio.`, (v) => `${v.name} chose to remember ${v.with} in silence.`],
  },
};

const PRAYERS = {
  heal: [["Que se cure {name}. Es lo único que pido.", "No te lleves a {name}. Todavía no.", "{name} se me va. Hacé algo, por favor."], ["Let {name} get well. It is all I ask.", "Do not take {name}. Not yet.", "{name} is burning up. Do something, please."]],
  self: [["Me arde todo el cuerpo. No me dejes morir.", "Dame fuerzas para levantarme mañana."], ["My whole body burns. Do not let me die.", "Give me the strength to get up tomorrow."]],
  food: [["No queda casi nada en el almacén. Mandanos algo de comer.", "Un poco de comida. No pido un banquete.", "La comida se termina antes que la semana. Después, no sé."], ["There is almost nothing left in the storehouse. Send us something to eat.", "A little food. I am not asking for a feast.", "The food will run out before the week does. After that, I do not know."]],
  fire: [["¡Mandá lluvia! ¡Se nos quema {building}!"], ["Send rain! {building} is burning!"]],
  rain: [["La tierra está seca. Un poco de lluvia, nada más.", "Que llueva antes de que se pierda la cosecha."], ["The land is dry. A little rain, nothing more.", "Let it rain before the harvest is lost."]],
  calm: [["Que pare esta tormenta. Se nos vuelan los techos."], ["Make this storm stop. It is tearing off our roofs."]],
  beast: [["Hay {animal} rondando. Cuidanos esta noche.", "Alejá a {animal} de nuestras casas."], ["{animal} is prowling. Keep us safe tonight.", "Drive {animal} away from our homes."]],
  wood: [["Se acaba la leña y el frío no perdona.", "Que la leña alcance hasta que vuelva el sol."], ["The firewood is running out, and the cold is merciless.", "Let the firewood last until the sun returns."]],
  home: [["Quiero volver a tener un techo.", "No me dejes otra noche a la intemperie."], ["I want a roof over my head again.", "Do not leave me out in the open another night."]],
  love: [["Que {name} sienta lo mismo que yo.", "Si podés, hablale a {name} de mí."], ["Let {name} feel what I feel.", "If you can, tell {name} about me."]],
  lost: [["Devolveme a {name}. Pedime lo que quieras.", "Una noche más con {name}. Nada más que eso."], ["Give me back {name}. Ask whatever you want.", "One more night with {name}. Nothing more than that."]],
  peace: [["No quiero seguir peleando con {name}. Ayudame a arreglarlo."], ["I do not want to keep fighting with {name}. Help me fix it."]],
  mercy: [["Tené piedad de nosotros.", "No te enojes más con este pueblo. ¿Qué te hicimos?"], ["Have mercy on us.", "Do not be angry with this village any more. What did we do to you?"]],
  lonely: [["Que alguien me pregunte cómo estoy.", "Hace días que nadie me busca. Que alguien camine a mi lado."], ["Let someone ask me how I am.", "Nobody has come looking for me in days. Let someone walk beside me."]],
  dream: [["Ayudame con esto: {goal}.", "Es lo que más quiero: {goal}."], ["Help me with this: {goal}.", "It is what I want most: {goal}."]],
  thanks: [["Gracias por este día.", "No pido nada. Solo pasaba a saludar.", "Gracias por el fuego, y por quienes se sientan alrededor.", "Cuidá este lugar cuando yo no lo esté mirando.", "Hoy no nos faltó nada. Gracias."], ["Thank you for this day.", "I am not asking for anything. Just saying hello.", "Thank you for the fire, and for whoever sits around it.", "Look after this place when I am not watching.", "We lacked nothing today. Thank you."]],
};

const MEMORIES = {
  fire: [(v) => `Vi arder ${v.building}.`, (v) => `I saw ${v.building} burn.`],
  fought: [(v) => `Ayudé a apagar el incendio de ${v.building}.`, (v) => `I helped put out the fire at ${v.building}.`],
  lostHome: [(v) => `Perdí mi casa: ${v.building}.`, (v) => `I lost my home: ${v.building}.`],
  ill: [() => "Caí con fiebre.", () => "I fell ill with fever."],
  fading: [() => "Hoy no me pude levantar. Creo que me queda poco.", () => "I could not get up today. I think I have little time left."],
  cured: [(v) => cure.es[v.kind]?.(v) ?? cure.es.fever(v), (v) => cure.en[v.kind]?.(v) ?? cure.en.fever(v)],
  accident: [(v) => `${mishap.es[v.work] ?? "Tuve un accidente"}. Casi no la cuento.`.replace("Se le vino", "Se me vino").replace("Se le desprendió", "Se me desprendió").replace("Se cayó", "Me caí").replace("Tropezó con su", "Tropecé con mi").replace("Resbaló", "Resbalé").replace("Se cortó", "Me corté").replace("Se quemó", "Me quemé"), () => "I had a bad accident at work. I barely made it."],
  theft: [(v) => `Faltó comida del almacén. Dicen que fue ${v.name}.`, (v) => `Food went missing. They say it was ${v.name}.`],
  accused: [() => "Me acusan de robar comida, y yo no fui.", () => "They accuse me of stealing food, and it was not me."],
  thief: [() => "Yo me llevé la comida del almacén. No se lo dije a nadie.", () => "I took the food from the storehouse. I have told no one."],
  quarrel: [(v) => `Me fui a las manos con ${v.name} por ${why.es[v.why] ?? why.es.insult}.`, (v) => `I came to blows with ${v.name} over ${why.en[v.why] ?? why.en.insult}.`],
  sawQuarrel: [(v) => `Vi pelear a ${v.a} y ${v.b}.`, (v) => `I saw ${v.a} and ${v.b} fight.`],
  envy: [(v) => `${v.name} tiene todo lo que a mí me falta.`, (v) => `${v.name} has everything I lack.`],
  jealousy: [(v) => `${v.c} eligió a ${v.b}. Me duele verlos.`, (v) => `${v.c} chose ${v.b}. It hurts to see them.`],
  birth: [(v) => `Nació ${v.name}, nuestra criatura.`, (v) => `${v.name}, our child, was born.`],
  born: [(v) => `Nací en este valle. Soy de ${v.a} y ${v.b}.`, (v) => `I was born in this valley, to ${v.a} and ${v.b}.`],
  villageBirth: [(v) => `Nació ${v.name} en el pueblo.`, (v) => `${v.name} was born in the village.`],
  adopted: [(v) => `Recibí a ${v.name} en mi casa.`, (v) => `I took ${v.name} into my home.`],
  funeral: [(v) => `Fui al entierro de ${v.name}.`, (v) => `I went to ${v.name}'s burial.`],
  answered: [(v) => `Recé («${v.prayer}») y se cumplió.`, (v) => `I prayed (“${v.prayer}”) and it came true.`],
  forsaken: [(v) => `Recé («${v.prayer}») y nadie respondió.`, (v) => `I prayed (“${v.prayer}”) and nobody answered.`],
  arcDone: [(v) => `Cumplí lo que quería: ${v.goal}.`, (v) => `I did what I set out to do: ${v.goal}.`],
  arcLost: [(v) => `Dejé ir un sueño: ${v.goal}.`, (v) => `I let go of a dream: ${v.goal}.`],
  married: [(v) => `Me casé con ${v.name}.`, (v) => `I married ${v.name}.`],
  parted: [(v) => `${v.name} y yo nos separamos.`, (v) => `${v.name} and I parted.`],
  storm: [(v) => `La tormenta rompió ${v.building}.`, (v) => `The storm broke ${v.building}.`],
  cold: [() => "Pasé una noche helada, sin leña.", () => "I spent a freezing night without firewood."],
  tale: [(v) => v.text.es, (v) => v.text.en],
};

const LINES = {
  panic: [["¡Al suelo!", "¡Corran!", "¡El cielo se nos viene encima!", "¿Qué hicimos? ¿Qué hicimos?", "¡No miren, corran!", "¡Los chicos! ¿Dónde están los chicos?"], ["Get down!", "Run!", "The sky is falling on us!", "What did we do? What did we do?", "Do not look, run!", "The children! Where are the children?"]],
  eulogy: [["{name} se fue, pero este lugar lo construimos con sus manos.", "Descansá, {name}. Acá te vamos a extrañar.", "No hay palabras. Gracias por todo, {name}.", "Que la tierra te abrace, {name}."], ["{name} is gone, but this place was built with those hands.", "Rest, {name}. We will miss you here.", "There are no words. Thank you for everything, {name}.", "May the earth hold you gently, {name}."]],
  alarm: [["¡Fuego! ¡Traigan agua!", "¡Se quema {building}! ¡Baldes, rápido!"], ["Fire! Bring water!", "{building} is burning! Buckets, quick!"]],
  story: [["Vengan, que les cuento. ¿Se acuerdan? {story}", "Esta la vi con mis propios ojos: {story}"], ["Come close and listen. Remember this? {story}", "I saw this one with my own eyes: {story}"]],
  brawl: [["¡Me tenés harto, {name}!", "¡Vení y decímelo en la cara!", "¡Esto me lo vas a pagar, {name}!"], ["I have had enough of you, {name}!", "Come and say that to my face!", "You will pay for this, {name}!"]],
  vows: [["{name}, quiero envejecer a tu lado.", "Con vos, {name}. Lo que venga."], ["{name}, I want to grow old at your side.", "With you, {name}. Whatever comes."]],
};

const WORDS = {
  hearth: ["Se escapó una chispa del fogón.", "A spark escaped from the hearth."],
  bolt: ["Le cayó un rayo.", "Lightning struck it."],
  god: ["Prendió de la nada: fue la mano de un dios.", "It lit out of nowhere: the hand of a god."],
  dry: ["Con esta sequía, alcanza con una chispa.", "In this drought a single spark is enough."],
  chimney: ["Tanto calentar la casa, prendió la chimenea.", "All that heating set the chimney alight."],
  thefire: ["el incendio", "the fire"],
  putout: ["ayudó a apagar el incendio", "helped put out the fire"],
  sky: ["una roca de fuego cayó del cielo", "a rock of fire fell from the sky"],
  wolves: ["los lobos andan cerca", "the wolves are close"],
};

const TASKS = {
  panic: ["Huir de lo que cayó del cielo", "Run from what fell from the sky"],
  brawl: [(v) => `Pelear con ${v.name}`, (v) => `Fight with ${v.name}`],
  rest: ["Guardar cama", "Stay in bed"],
  douse: [(v) => `Apagar el incendio de ${v.building}`, (v) => `Fight the fire at ${v.building}`],
  mend: [(v) => `Reparar ${v.building}`, (v) => `Repair ${v.building}`],
  workshop: ["Fabricar herramientas en el taller", "Make tools at the workshop"],
  garden: ["Regar el jardín", "Water the garden"],
  storehouse: ["Ordenar el almacén", "Tidy the storehouse"],
  house: ["Arreglar la casa", "Fix up the house"],
  market: ["Intercambiar cosas en el mercado", "Trade at the market"],
  school: ["Preparar la escuela", "Get the school ready"],
  well: ["Acarrear agua del pozo", "Carry water from the well"],
  kitchen: ["Limpiar la cocina", "Clean the kitchen"],
  tavern: ["Atender la taberna", "Tend the tavern"],
  shrine: ["Cuidar el santuario", "Care for the shrine"],
  church: ["Cuidar la iglesia", "Care for the church"],
  statue: ["Pulir la estatua", "Polish the statue"],
  townhall: ["Poner en orden el ayuntamiento", "Put the town hall in order"],
  watchtower: ["Vigilar desde la torre", "Keep watch from the tower"],
  chickens: ["Dar de comer a las gallinas", "Feed the chickens"],
  carve: ["Tallar una figura junto al fuego", "Carve a figure by the fire"],
  play: ["Jugar", "Play"],
  funeral: [(v) => `Despedir a ${v.name}`, (v) => `Say goodbye to ${v.name}`],
  visit: [(v) => `Visitar la tumba de ${v.name}`, (v) => `Visit ${v.name}'s grave`],
  wedding: [(v) => `Casarse con ${v.name}`, (v) => `Marry ${v.name}`],
  hunt: [(v) => `Buscar a la fiera que mató a ${v.name}`, (v) => `Hunt the beast that killed ${v.name}`],
  confront: [(v) => `Encarar a ${v.name}`, (v) => `Confront ${v.name}`],
  story: ["Contar una historia junto al fuego", "Tell a story by the fire"],
  tend: [(v) => `Cuidar a ${v.name}`, (v) => `Tend to ${v.name}`],
};

const at = (language) => (language === "en" ? 1 : 0);
const say = (entry, vars) => (typeof entry === "function" ? entry(vars) : entry ?? "");
const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (_, key) => vars[key] ?? "");

export const taleTone = (kind) => TALES[kind][0];
const placed = (language, vars) => (vars.building ? { ...vars, building: theName(language, vars.building) } : vars);
export const taleTexts = (kind, vars = {}) => ({ es: tidy(TALES[kind][1](placed("es", vars))), en: tidy(TALES[kind][2](placed("en", vars))) });
export const feelingOf = (key) => ({ amount: FEELINGS[key][0], days: FEELINGS[key][1] });
export const feelingText = (language, key, vars = {}) => joinWords(FEELINGS[key][2 + at(language)](vars.what ? { ...vars, what: theName(language, vars.what) } : vars));
export const memoryText = (language, key, vars = {}) => sentence(say(MEMORIES[key][at(language)], placed(language, vars)));
export const wordOf = (language, key) => WORDS[key]?.[at(language)] ?? key ?? "";
export const taskText = (language, key, vars = {}) => joinWords(say(TASKS[key][at(language)], placed(language, vars)));
export const spokenLine = (rng, language, key, vars = {}) => tidy(fill(rng.pick(LINES[key][at(language)]), placed(language, vars)));
export function pleaLine(rng, language, key, vars = {}, used = []) {
  const lines = PRAYERS[key][at(language)];
  const fresh = lines.filter((line) => !used.includes(line));
  const line = fresh.length ? rng.pick(fresh) : lines.toSorted((a, b) => used.lastIndexOf(a) - used.lastIndexOf(b))[0];
  used.push(line);
  if (used.length > 40) used.shift();
  return tidy(fill(line, placed(language, vars)));
}
export const beastName = (language, id) => beast[language === "en" ? "en" : "es"][id] ?? nameOf(language, "animals", id);

const tidy = (text) => sentence(text).replace(/([.!?¡¿] )(\p{Ll})/gu, (_, stop, letter) => stop + letter.toUpperCase());

export function arcText(language, arc, part) {
  const vars = arcVars(language, arc);
  return say(ARCS[arc.kind][part][at(language)], vars);
}

export function arcEnding(arc, part) {
  return { es: say(ARCS[arc.kind][part][0], arcVars("es", arc)), en: say(ARCS[arc.kind][part][1], arcVars("en", arc)) };
}

function arcVars(language, arc) {
  return {
    name: arc.name, with: arc.withName ? firstName(arc.withName) : "", craft: CRAFTS[language === "en" ? "en" : "es"][arc.work] ?? "", beast: arc.beast,
    building: arc.building ? aName(language, nameOf(language, "buildings", arc.building)) : "",
  };
}
