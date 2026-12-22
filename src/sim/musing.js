import { DAY_SECONDS } from "../shared/content.js";
import { feelingsNow } from "./feelings.js";
import { sentence, theName } from "./grammar.js";
import { firstName, nameOf } from "./text.js";

const OWN_MEMORY = 10;
const VILLAGE_MEMORY = 48;
const CALM_AGAIN = DAY_SECONDS * 0.75;

const HEART = {
  grief: [["Hoy iba a contarle algo a {name}. Me acordé tarde.", "{name} se hubiera reído de esto.", "Sigo guardándole lugar a {name} junto al fuego."], ["I was about to tell {name} something. I remembered too late.", "{name} would have laughed at this.", "I still save {name} a place by the fire."]],
  widowed: [["La casa quedó enorme sin {name}.", "Dos platos. Otra vez saqué dos platos.", "Si cierro los ojos, {name} todavía respira al lado."], ["The house is far too big without {name}.", "Two plates. I took out two plates again.", "If I close my eyes, {name} is still breathing beside me."]],
  bereaved: [["Nadie me avisó que se podía extrañar así a {name}.", "Le prometí a {name} que iba a estar bien. Mentí."], ["Nobody told me it was possible to miss {name} this much.", "I promised {name} I would be fine. I lied."]],
  homeless: [["Todo lo que tenía entraba en una casa. Y ya no hay casa.", "Esta noche, ¿dónde apoyo la cabeza?"], ["Everything I had fit in one house. Now there is no house.", "Where do I lay my head tonight?"]],
  fright: [["Cada ruido me hace dar vuelta.", "Si vuelve a pasar, no sé si me dan las piernas para correr.", "No quiero mirar para arriba."], ["Every noise makes me turn around.", "If it happens again, I am not sure my legs will run.", "I do not want to look up."]],
  wounded: [["Si no respiro hondo, casi no duele.", "Va a quedar cicatriz. Ojalá quede linda."], ["If I do not breathe deep, it barely hurts.", "It will scar. I hope it is a good one."]],
  ill: [["Tengo frío y estoy ardiendo. Las dos cosas.", "Que nadie note que me tiemblan las manos."], ["I am cold and I am burning. Both.", "I hope nobody sees my hands shaking."]],
  hero: [["Todavía no puedo creer que me animé.", "Hoy alguien va a contar lo que hice. Que lo cuenten bien."], ["I still cannot believe I dared.", "Someone will tell what I did today. They had better tell it well."]],
  inlove: [["¿Se nota que ando pensando en {name}? Se nota.", "{name} se rió de mi chiste. Era malísimo.", "Voy a pasar por donde está {name}. De casualidad, claro."], ["Can people tell I am thinking about {name}? They can.", "{name} laughed at my joke. It was a terrible joke.", "I will walk past where {name} is. By chance, of course."]],
  heartbreak: [["No pienso mirar para donde está {name}. Ya miré.", "Ojalá {name} fuera más feo. Ayudaría."], ["I will not look at {name}. I just looked.", "I wish {name} were uglier. It would help."]],
  parent: [["{name} hizo una cara nueva hoy. Me cambió el día.", "¿Y si {name} sale a mí? Pobre criatura."], ["{name} made a new face today. It made my day.", "What if {name} takes after me? Poor thing."]],
  expecting: [["Se movió. Juro que se movió.", "Todavía no tiene nombre y ya me quita el sueño."], ["It moved. I swear it moved.", "No name yet, and already keeping me up at night."]],
  grudge: [["{name} pasó y ni miró. Mejor.", "Un día le voy a decir a {name} todo lo que pienso."], ["{name} walked by without a glance. Good.", "One day I will tell {name} exactly what I think."]],
  suspected: [["Me cuentan los pasos cuando paso por el almacén.", "Que miren. No tengo nada en los bolsillos."], ["They count my steps when I pass the storehouse.", "Let them look. My pockets are empty."]],
  guilt: [["Eran unas bayas. Nada más que unas bayas.", "Si alguien pregunta, yo dormía."], ["It was some berries. Only some berries.", "If anyone asks, I was asleep."]],
  peace: [["Me saqué un peso de encima con {name}.", "Con {name} era más fácil hablar que pelear. Quién diría."], ["Making up with {name} took a weight off me.", "It was easier to talk to {name} than to fight. Who knew."]],
  triumph: [["Lo hice. Lo hice de verdad.", "¿Y ahora qué quiero? No había pensado en eso."], ["I did it. I really did it.", "And now what do I want? I had not thought about that."]],
  failure: [["Mañana pruebo de otra manera.", "Lo tenía casi hecho. Casi."], ["Tomorrow I will try another way.", "I almost had it. Almost."]],
  frail: [["Las rodillas saben cuándo va a llover. Ya saben demasiado.", "Quisiera ver una primavera más."], ["My knees know when it will rain. They know too much.", "I would like to see one more spring."]],
  answered: [["Pedí y me escucharon. ¿Y ahora qué debo?", "No le voy a contar a nadie que lloré."], ["I asked and was heard. What do I owe now?", "I will not tell anyone that I cried."]],
  forsaken: [["Hablé con el cielo y me contestó un pájaro.", "Capaz que pedí mal."], ["I spoke to the sky and a bird answered.", "Maybe I asked the wrong way."]],
  hunger: [["El hambre de ayer todavía me habla.", "Voy a guardar un pan bajo la cama. Por las dudas."], ["Yesterday's hunger still talks to me.", "I will keep some bread under the bed. Just in case."]],
};

const NEED = {
  food: [["Me ruge el estómago.", "Pagaría lo que fuera por un guiso caliente.", "Hasta la corteza de ese árbol tiene buena cara.", "¿Eso que huelo es guiso o son ganas?"], ["My stomach is growling.", "I would pay anything for a hot stew.", "Even the bark on that tree looks good.", "Is that stew I smell, or wishful thinking?"]],
  energy: [["Los párpados me pesan.", "Una siesta me vendría bien.", "Si me apoyo acá un segundo, no me levanto más.", "Conté los pasos hasta la cama. Son muchos."], ["My eyelids are heavy.", "I could use a nap.", "If I lean here for a second, I will never get up.", "I counted the steps to my bed. Too many."]],
  social: [["Hace rato que no hablo con nadie.", "¿Dónde se metieron todos?", "Le hablé a una gallina. Me escuchó bien.", "Capaz que hoy me siento al lado de alguien y listo."], ["I have not talked to anyone in a while.", "Where did everybody go?", "I talked to a chicken. Good listener.", "Maybe today I will just sit next to someone."]],
  purpose: [["Debería hacer algo que valga la pena.", "Tantas horas y tan poco hecho.", "¿Quién se va a acordar de lo que hice hoy?", "Las manos quietas me ponen de mal humor."], ["I should do something worthwhile.", "So many hours and so little done.", "Who will remember what I did today?", "Idle hands put me in a bad mood."]],
};

const WORK = {
  "gather:wood": [["Este árbol es más viejo que mi abuela. Perdón.", "Tres golpes más y cae para el otro lado. Espero."], ["This tree is older than my grandmother. Sorry.", "Three more blows and it falls the other way. I hope."]],
  "gather:stone": [["La piedra no se queja. La espalda sí.", "Cada piedra que saco es un pedazo de pared."], ["The stone does not complain. My back does.", "Every stone I pull out is a piece of wall."]],
  "gather:berries": [["Una para la canasta, una para mí.", "Las de abajo siempre son las más dulces."], ["One for the basket, one for me.", "The low ones are always the sweetest."]],
  "gather:fish": [["Si no me muevo, el pez no sabe que existo.", "Picó algo. O fue el agua. O fueron mis ganas."], ["If I keep still, the fish does not know I exist.", "Something bit. Or it was the water. Or I imagined it."]],
  "gather:meat": [["Paso corto. Sin pisar ramas.", "Lo siento por el ciervo. Mi panza no."], ["Short steps. No twigs.", "I feel sorry for the deer. My belly does not."]],
  farm: [["La tierra de hoy huele a pan de mañana.", "Hablarles a las plantas funciona. No pienso explicarlo.", "Un surco derecho. Que alguien lo mire, por favor."], ["Today's soil smells like tomorrow's bread.", "Talking to the plants works. I will not explain it.", "A straight furrow. Someone look at it, please."]],
  cook: [["Le falta algo. Siempre le falta algo.", "Si nadie repite, me ofendo."], ["It needs something. It always needs something.", "If nobody asks for seconds, I will be offended."]],
  help_build: [["Este clavo lo puse yo. Ese torcido, no.", "De a poco esto va teniendo cara de casa."], ["I drove this nail. Not that crooked one.", "Little by little this is starting to look like something."]],
  build: [["En la cabeza ya está terminado. Falta lo demás."], ["In my head it is already finished. Only the rest is missing."]],
  defend: [["Todo tranquilo. Demasiado tranquilo.", "Esa sombra se movió. No. Bueno, capaz."], ["All quiet. Too quiet.", "That shadow moved. No. Well, maybe."]],
  pray: [["No sé si hay alguien ahí arriba, pero hablar me hace bien."], ["I do not know if anyone is up there, but talking helps."]],
  relax: [["Cinco minutos más y sigo.", "Qué bien se está sin hacer nada."], ["Five more minutes and I will get going.", "Doing nothing is wonderful."]],
};

const HOUR = {
  dawn: [["El rocío me mojó los pies. Me gusta.", "Me gusta el pueblo cuando todavía nadie habla.", "Hoy arranco antes que el gallo. Bueno, casi."], ["The dew soaked my feet. I like it.", "I like the village before anyone talks.", "Today I beat the rooster. Well, almost."]],
  noon: [["El sol pica. Buscaría sombra, si tuviera tiempo.", "Medio día ya. ¿En qué se me fue?"], ["The sun bites. I would look for shade if I had time.", "Half the day gone already. Where did it go?"]],
  dusk: [["Se ven los humos de todas las casas. Estamos todos.", "Esta luz perdona hasta las paredes torcidas."], ["Smoke from every chimney. We are all here.", "This light forgives even the crooked walls."]],
  night: [["Las estrellas se ven enormes desde acá.", "De noche el lago parece un agujero.", "Algo cruje en el bosque. Siempre cruje algo en el bosque.", "A esta hora se me ocurren las mejores ideas. Mañana no me acuerdo de ninguna."], ["The stars look huge from here.", "At night the lake looks like a hole.", "Something creaks in the forest. Something always does.", "My best ideas come at this hour. By morning I forget them all."]],
};

const WEATHER = {
  rain: [["Tengo agua hasta en las ideas.", "Que llueva. El trigo lo agradece, mis botas no."], ["Even my thoughts are soaked.", "Let it rain. The wheat is grateful; my boots are not."]],
  storm: [["Uno, dos, tres… Ese trueno cayó cerca.", "Que aguante el techo. Que aguante el techo."], ["One, two, three… That thunder was close.", "Hold, roof. Please hold."]],
  snow: [["La nieve hace que hasta el almacén parezca lindo.", "No siento los dedos. Los cuento, por las dudas."], ["Snow makes even the storehouse look pretty.", "I cannot feel my fingers. I count them, just in case."]],
  fog: [["No veo ni mis pies. Ojalá sigan ahí."], ["I cannot even see my feet. I hope they are still there."]],
  winter: [["Este frío no perdona.", "Hay que cuidar la leña.", "¿Falta mucho para la primavera? Hoy pregunto de nuevo."], ["This cold does not forgive.", "We have to watch the firewood.", "Is spring far off? I will ask again today."]],
  autumn: [["Las hojas caen y nadie las barre. Mejor."], ["The leaves fall and nobody sweeps them. Good."]],
  spring: [["Hay flores donde ayer había barro."], ["There are flowers where yesterday there was mud."]],
  summer: [["Con este calor hasta las gallinas buscan sombra."], ["In this heat even the chickens look for shade."]],
};

const PEOPLE = {
  liked: [["{name} dijo que hoy tenía buena cara. Lo voy a creer.", "Le debo una a {name}. ¿O me la debe a mí?", "Tengo que preguntarle a {name} cómo durmió."], ["{name} said I look well today. I will believe it.", "I owe {name} one. Or does {name} owe me?", "I must ask {name} how the night went."]],
  disliked: [["{name} respira muy fuerte. Siempre lo hizo.", "Si {name} empieza otra vez, me voy."], ["{name} breathes too loudly. Always has.", "If {name} starts again, I am leaving."]],
  shortage: [["Conté lo que queda en el almacén. Lo conté dos veces.", "Si no traemos comida hoy, mañana se va a notar."], ["I counted what is left in the storehouse. Twice.", "If we bring no food today, tomorrow will show it."]],
  site: [["Pasé por la obra. Va a quedar bien {place}.", "Todavía no está {place} y ya no me acuerdo de cómo era antes."], ["I walked past the site. I like how it is going: {place}.", "{place} is not finished and I already forget how it was before."]],
  dream: [["Lo mío es esto y no otra cosa: {aim}.", "Hoy tampoco avancé con lo mío. {goal}. No me olvido."], ["This is what I want, nothing else: {aim}.", "No progress on my own thing today either. {goal}. I have not forgotten."]],
  faith: [["Hoy sentí que alguien me miraba desde arriba. No me molestó.", "¿Los dioses también se aburren?"], ["Today I felt someone watching from above. I did not mind.", "Do gods get bored too?"]],
  dread: [["Hablo bajito, por si el cielo escucha.", "Si el dios vuelve, yo no estoy."], ["I speak softly, in case the sky is listening.", "If the god comes back, I am not here."]],
};

const PLAIN = {
  good: [["No está nada mal este lugar.", "Hoy todo parece posible.", "Me cruzaría el lago a nado. Bueno, medio lago.", "Estoy tarareando algo y no sé de dónde lo saqué.", "Si mañana es igual que hoy, firmo."], ["This place is not bad at all.", "Everything seems possible today.", "I could swim across the lake. Well, half of it.", "I am humming something and I do not know where I got it.", "If tomorrow is like today, I will take it."]],
  low: [["Hoy no me sale ni silbar.", "Que nadie me hable hasta que se me pase.", "Hay días que son todos cuesta arriba."], ["I cannot even whistle today.", "Nobody talk to me until this passes.", "Some days are uphill all the way."]],
  child: [["Si corro muy rápido, ¿despego?", "Encontré una piedra que parece un sapo. O es un sapo.", "Los grandes hablan mucho y juegan poco.", "Cuando sea grande voy a tener tres gallinas."], ["If I run really fast, will I take off?", "I found a rock that looks like a toad. Or it is a toad.", "Grown-ups talk a lot and play very little.", "When I grow up I will have three chickens."]],
};

const fill = (text, vars) => text.replace(/\{(\w+)\}/g, (_, key) => vars[key] ?? "");

const dreamOf = (text) => {
  const goal = text.replace(/[.!?]+$/, "");
  return { goal, aim: goal.charAt(0).toLowerCase() + goal.slice(1) };
};

function sourcesOf(sim, c) {
  const { language, climate } = sim;
  const out = [];
  const add = (weight, pool, vars = {}) => pool && out.push({ weight, pool, vars });
  const [need, level] = Object.entries(c.needs).sort((a, b) => a[1] - b[1])[0];
  if (level < 0.35) add(level < 0.2 ? 9 : 4, NEED[need]);
  for (const f of feelingsNow(sim, c).slice(0, 4)) {
    const feeling = c.feelings.find((entry) => entry.key === f.key && entry.about === f.about);
    add(2 + Math.abs(f.amount) * 14, HEART[f.key], feeling?.vars);
  }
  const shaken = (sim.fate.state.wrathUntil ?? 0) - sim.time > CALM_AGAIN;
  if (c.childhood || c.age < 14) add(shaken ? 1 : 6, PLAIN.child);
  const { kind, params } = c.task ?? {};
  add(2.4, WORK[kind === "gather" ? `gather:${params.item}` : kind]);
  add(shaken ? 0 : 1.4, HOUR[sim.isNight ? "night" : sim.hour < 8.5 ? "dawn" : sim.hour > 12 && sim.hour < 14 ? "noon" : sim.hour > 17.5 ? "dusk" : null]);
  add(shaken ? 0 : 2.2, WEATHER[climate.weather]);
  add(shaken ? 0 : climate.season === "winter" ? 1.5 : 0.7, WEATHER[climate.season]);
  const bonds = Object.entries(c.relations).map(([id, relation]) => [sim.citizen(id), relation.affinity ?? 0]).filter(([other]) => other?.alive && !other.cradle).sort((a, b) => b[1] - a[1]);
  if (bonds[0]?.[1] > 0.35) add(1.3, PEOPLE.liked, { name: firstName(bonds[0][0].name) });
  if (bonds.at(-1)?.[1] < -0.2) add(1.5, PEOPLE.disliked, { name: firstName(bonds.at(-1)[0].name) });
  if (sim.economy.foodDays < 1) add(2.5, PEOPLE.shortage);
  const site = [...sim.world.buildings.values()].find((b) => b.status === "site");
  if (site && c.age >= 14) add(0.9, PEOPLE.site, { place: theName(language, site.name || nameOf(language, "buildings", site.kind)) });
  if (c.goal && c.age >= 14) add(1, PEOPLE.dream, dreamOf(c.goal));
  if (c.belief.faith > 0.5) add(1, PEOPLE.faith);
  if (c.belief.fear > 0.45) add(2, PEOPLE.dread);
  add(shaken ? 0 : c.mood > 0.55 ? 1.1 : 0.2, PLAIN.good);
  add(c.mood < 0.42 ? 1.6 : 0, PLAIN.low);
  return out;
}

export function museOn(sim, c) {
  const { rng, language } = sim;
  const mine = (c.mused ??= []);
  const shared = (sim.fate.state.mused ??= []);
  const lines = sourcesOf(sim, c).filter((source) => source.weight > 0).flatMap(({ weight, pool, vars }) => {
    const texts = pool[language === "en" ? 1 : 0].filter((text) => !mine.includes(text));
    const fresh = texts.filter((text) => !shared.includes(text));
    return fresh.map((text) => ({ text, vars, weight: weight / fresh.length }));
  });
  if (!lines.length) return null;
  let roll = rng.next() * lines.reduce((sum, line) => sum + line.weight, 0);
  const chosen = lines.find((line) => (roll -= line.weight) <= 0) ?? lines.at(-1);
  mine.push(chosen.text);
  shared.push(chosen.text);
  if (mine.length > OWN_MEMORY) mine.shift();
  if (shared.length > VILLAGE_MEMORY) shared.shift();
  return sentence(fill(chosen.text, chosen.vars ?? {}));
}
