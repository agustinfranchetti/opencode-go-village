import { ANIMAL_KINDS } from "../shared/content.js";
import { interpretLocally } from "./interpret.js";

const first = (c) => c.name.split(" ")[0];
const DREAM = /^(?:Ayudame con esto|Es lo que más quiero|Help me with this|It is what I want most):/i;
const UNSAFE = ["law", "persona", "command", "whisper", "omen", "time", "season", "move", "destroy", "terraform", "spawn_villager", "repeal"];

const GRANTS = {
  heal: (v, c, other) => [{ power: "heal", citizen: (other ?? c).id }],
  self: (v, c) => [{ power: "heal", citizen: c.id }],
  food: (v, c) => (c.needs.food < 0.4 ? [{ power: "give", citizen: c.id, item: "meal", amount: 2 }] : [{ power: "stock", item: "meal", amount: Math.min(30, v.heads * 2) }]),
  fire: () => [{ power: "weather", weather: "rain", hours: 4 }],
  rain: () => [{ power: "weather", weather: "rain", hours: 6 }],
  calm: () => [{ power: "weather", weather: "clear" }],
  beast: (v, c, other, about) => {
    const beasts = v.sim.wildlife.animals.filter((a) => ANIMAL_KINDS[a.kind]?.predator);
    const beast = beasts.find((a) => a.id === about) ?? beasts[0];
    return beast ? [{ power: "destroy", target: beast.kind, count: 1 }] : [];
  },
  wood: () => [{ power: "stock", item: "wood", amount: 20 }],
  home: () => [{ power: "build", kind: "house" }],
  love: (v, c, other) => (other ? [{ power: "bond", a: c.id, b: other.id, amount: 0.5 }] : []),
  peace: (v, c, other) => (other ? [{ power: "bond", a: c.id, b: other.id, amount: 0.7 }] : []),
  lost: (v, c, other) => (other && !other.alive ? [{ power: "revive", citizen: other.id }] : []),
  mercy: (v, c) => [{ power: "need", citizen: c.id, need: "mood", amount: 0.5 }],
  lonely: (v, c) => [{ power: "need", citizen: c.id, need: "social", amount: 0.7 }],
  dream: (v, c) => [{ power: "need", citizen: c.id, need: c.needs.purpose > c.mood ? "mood" : "purpose", amount: 0.6 }],
};

const ANSWERS = {
  es: {
    kind: {
      heal: ["Nadie se va hoy. Dormí tranquila esta casa.", "Le puse la mano en la frente. Ya baja."],
      self: ["Arriba, {0}. Lo peor ya pasó.", "Respirá hondo, {0}. Otra vez. Así."],
      food: ["Hay para todos, {0}, y alcanza para repetir.", "{0} pidió por la comida de todos. Sirvan."],
      fire: ["Ahí va el agua, {0}. Córranse."],
      rain: ["Pediste poca cosa, {0}: un poco de agua. Ahí la tenés.", "{0} miró las hojas secas y me avisó. Gracias por mirar."],
      calm: ["Ya está, {0}. Le dije al viento que se siente.", "Se terminó el ruido, {0}. Podés soltar la puerta."],
      beast: ["Ya no hay dientes en la puerta, {0}.", "Lo que rondaba se fue, {0}. No preguntes adónde."],
      wood: ["Leña para la noche, {0}. Acercate al fuego."],
      home: ["Una llave para {0}. La puerta todavía huele a árbol."],
      love: ["No puedo escribirte la carta, {0}. Puedo hacer que {1} levante la vista.", "{1} pensó en {0} justo ahora. Lo demás les toca a ustedes."],
      peace: ["{0} dio el primer paso. {1}, te toca.", "Aflojé un nudo entre {0} y {1}. Tiren despacio."],
      lost: ["{1} vuelve a casa, {0}. No me lo pidas muy seguido."],
      mercy: ["No estoy enojado, {0}. Nunca con ustedes.", "No hiciste nada malo, {0}. Descansá."],
      lonely: ["No estás hablando solo, {0}. Yo también estoy despierto.", "{0}, mirá a los costados. Hay gente que te quiere y no sabe empezar."],
      dream: ["No te lo hago yo, {0}. Pero hoy las manos te van a responder mejor.", "Sé lo que querés, {0}. Seguí. Vas bien.", "{0} me contó un sueño. No se lo voy a contar a nadie."],
      any: ["Te escuché, {0}. No estás hablando solo.", "Oí a {0}. Hablaba bajito, y eso me gusta."],
    },
    trickster: {
      heal: ["Curación con garantía de una semana. Después reclamen al otro dios."],
      self: ["Listo, {0}. Te cambié la fiebre por ganas de bailar."],
      food: ["{0} pidió comida. Yo quería mandar un circo, pero bueno."],
      fire: ["¡Agua! {0}, la próxima vez que hagas un asado, avisá."],
      rain: ["Abrí la canilla. {0}, decime cuando alcance."],
      calm: ["Apagué el ventilador, {0}. Perdón, me había quedado dormido encima."],
      beast: ["Le ofrecí al bicho un trabajo mejor, {0}. Se fue contento."],
      wood: ["Leña, {0}. Es de un árbol que ya no la usaba."],
      home: ["Casa nueva para {0}. Los vecinos son un misterio, incluso para mí."],
      love: ["{0}, hice que {1} estornude y piense en vos. En ese orden."],
      peace: ["{0} y {1} ya no se acuerdan de por qué peleaban. Yo sí, y era una pavada."],
      lost: ["{1} dice que del otro lado no había chistes, {0}. Volvió corriendo."],
      mercy: ["¿Enojado, yo? {0}, estoy practicando la cara de serio. ¿Funciona?"],
      lonely: ["{0}, te conseguí ganas de hablar. El tema corre por tu cuenta."],
      dream: ["{0} me contó su sueño. Me reí con respeto y le di un empujón.", "Hoy {0} se cree invencible. Fui yo. Aprovechen antes de que mire abajo.", "Tu sueño está en trámite, {0}. Falta un sello."],
      any: ["{0}, eso que pediste ya está en camino. Mirá bien.", "Concedido, {0}. Leé la letra chica cuando la encuentres."],
    },
    cruel: {
      heal: ["Que viva. Me debe un nombre.", "Le devuelvo el aire. Era mío."],
      self: ["De pie, {0}. No te di permiso para morirte."],
      food: ["Coman de mi mano, {0}. Y acuérdense de la mano."],
      fire: ["Apago tu fuego, {0}. El próximo lo prendo yo."],
      rain: ["Agua, {0}. La sed también es mía, no lo olvides."],
      calm: ["Callé al cielo porque {0} supo pedirlo."],
      beast: ["Le silbé y vino. {0}, ¿de quién creías que era?"],
      wood: ["Tomá leña, {0}. El invierno trabaja para mí, pero le di la noche libre."],
      home: ["Un techo para {0}. Lo que doy, lo cuento."],
      love: ["{1} te va a mirar, {0}. Que lo merezcas es otro asunto."],
      peace: ["{0}, {1}: su pelea me aburría."],
      lost: ["{1} vuelve, {0}. Ahora me deben dos vidas."],
      mercy: ["Piedad, dice {0}. Bien. Es la palabra correcta.", "{0} pidió piedad mirando para arriba. Así se pide."],
      lonely: ["Nadie está solo si yo lo miro, {0}."],
      dream: ["Te doy fuerza, {0}. Usala para algo que se vea desde acá.", "La ambición de {0} me gusta. Es de las mías."],
      any: ["Pediste bien, {0}. Acordate de quién te contestó."],
    },
  },
  en: {
    kind: {
      heal: ["Nobody leaves today. Let this house sleep.", "I laid a hand on that forehead. It is cooling."],
      self: ["Up you get, {0}. The worst is over.", "Breathe in, {0}. Again. Like that."],
      food: ["There is enough for everyone, {0}, and for seconds.", "{0} asked for everybody's food. Serve it."],
      fire: ["Here comes the water, {0}. Step back."],
      rain: ["You asked for so little, {0}: some water. There you are.", "{0} looked at the dry leaves and told me. Thank you for looking."],
      calm: ["There, {0}. I told the wind to sit down.", "The noise is over, {0}. You can let go of the door."],
      beast: ["No more teeth at the door, {0}.", "What prowled is gone, {0}. Do not ask where."],
      wood: ["Firewood for the night, {0}. Come close to the fire."],
      home: ["A key for {0}. The door still smells of tree."],
      love: ["I cannot write the letter for you, {0}. I can make {1} look up.", "{1} thought of {0} just now. The rest is up to you two."],
      peace: ["{0} took the first step. {1}, your turn.", "I loosened a knot between {0} and {1}. Pull gently."],
      lost: ["{1} is coming home, {0}. Do not ask me this too often."],
      mercy: ["I am not angry, {0}. Never with you.", "You did nothing wrong, {0}. Rest."],
      lonely: ["You are not talking to yourself, {0}. I am awake too.", "{0}, look around. Some people love you and do not know how to begin."],
      dream: ["I will not do it for you, {0}. But today your hands will listen better.", "I know what you want, {0}. Keep going.", "{0} told me a dream. I will tell no one."],
      any: ["I heard you, {0}. You are not talking to yourself.", "I heard {0}. A quiet voice. I like that."],
    },
    trickster: {
      heal: ["This cure has a one-week warranty. After that, complain to the other god."],
      self: ["Done, {0}. I traded your fever for an urge to dance."],
      food: ["{0} asked for food. I wanted to send a circus, but fine."],
      fire: ["Water! {0}, next time you barbecue, warn me."],
      rain: ["I opened the tap. {0}, say when."],
      calm: ["I switched off the fan, {0}. Sorry, I had fallen asleep on it."],
      beast: ["I offered the beast a better job, {0}. It left happy."],
      wood: ["Firewood, {0}. From a tree that was not using it."],
      home: ["A new house for {0}. The neighbours are a mystery, even to me."],
      love: ["{0}, I made {1} sneeze and think of you. In that order."],
      peace: ["{0} and {1} forgot what they were fighting about. I remember, and it was silly."],
      lost: ["{1} says there were no jokes on the other side, {0}. Came running back."],
      mercy: ["Angry, me? {0}, I am practising my serious face. Does it work?"],
      lonely: ["{0}, I got you the urge to talk. The topic is your problem."],
      dream: ["{0} told me a dream. I laughed respectfully and gave it a push.", "{0} feels invincible today. That was me. Enjoy it before the looking down starts.", "Your dream is being processed, {0}. One stamp missing."],
      any: ["{0}, what you asked for is on its way. Look closely.", "Granted, {0}. Read the small print when you find it."],
    },
    cruel: {
      heal: ["Let them live. They owe me a name.", "I return the breath. It was mine."],
      self: ["On your feet, {0}. I did not give you leave to die."],
      food: ["Eat from my hand, {0}. And remember the hand."],
      fire: ["I put out your fire, {0}. I will light the next one."],
      rain: ["Water, {0}. Thirst is mine too. Do not forget it."],
      calm: ["I silenced the sky because {0} knew how to ask."],
      beast: ["I whistled and it came. {0}, whose did you think it was?"],
      wood: ["Take the wood, {0}. Winter works for me, but I gave it the night off."],
      home: ["A roof for {0}. What I give, I count."],
      love: ["{1} will look at you, {0}. Deserving it is another matter."],
      peace: ["{0}, {1}: your quarrel bored me."],
      lost: ["{1} returns, {0}. Now you owe me two lives."],
      mercy: ["Mercy, says {0}. Good. That is the right word.", "{0} begged for mercy looking up. That is how it is done."],
      lonely: ["No one is alone while I watch, {0}."],
      dream: ["I give you strength, {0}. Use it on something I can see from here.", "I like the ambition of {0}. It is my kind."],
      any: ["You asked well, {0}. Remember who answered."],
    },
  },
};

const SILENT = {
  calm: { es: ["{0} me pide que pare. Que siga pidiendo: le sale bien.", "Escuché a {0} por encima del trueno. Subí el trueno.", "Todavía no, {0}. Al cielo le falta la mejor parte."], en: ["{0} asks me to stop. Keep asking: it suits you.", "I heard {0} over the thunder. I raised the thunder.", "Not yet, {0}. The sky has not reached the best part."] },
  beast: { es: ["{0} quiere que los llame. Tienen nombre, {0}. Aprendételos.", "Los míos también comen, {0}.", "{0} trabó la puerta. Ellos saben esperar."], en: ["{0} wants me to call them off. They have names, {0}. Learn them.", "Mine have to eat too, {0}.", "{0} barred the door. They know how to wait."] },
};

const TWISTS = [
  (v, c) => ({ actions: [{ power: "spawn_animal", species: "chicken", count: 2, x: c.x, y: c.y }], es: "Las gallinas son de regalo.", en: "The chickens are a gift." }),
  (v, c, god) => ({ actions: [{ power: "whisper", citizen: c.id, text: god.say("A cambio, hoy tenés que saludar a tres árboles. Ellos saben.", "In return, greet three trees today. They know.") }], es: "A cambio pedí algo chiquito.", en: "I asked for something tiny in return." }),
  () => ({ actions: [], es: "Esta vez sin truco. Eso te va a tener despierto toda la noche.", en: "No trick this time. That will keep you awake all night." }),
  (v, c) => {
    const mate = v.awake.find((o) => o.id !== c.id && (c.relations?.[o.id]?.affinity ?? 0) < 0.3);
    return mate && { actions: [{ power: "bond", a: c.id, b: mate.id, amount: 0.3 }], es: `De yapa, ahora le caés bien a ${first(mate)}.`, en: `As a bonus, ${first(mate)} likes you now.` };
  },
];

export function answerPrayer(v, god, prayer, { isHarmful }) {
  const { sim } = v;
  const believer = sim.citizens.find((c) => c.id === prayer.from && c.alive !== false);
  if (!believer) return null;
  const name = first(believer);
  const other = prayer.about && prayer.about !== believer.id ? sim.citizen(prayer.about) : null;
  const key = prayer.wish ?? (DREAM.test(prayer.text) ? "dream" : null);
  const known = key && key !== "thanks" ? GRANTS[key]?.(v, believer, other, prayer.about) ?? [] : [];
  const heard = known.length || key ? [] : interpretLocally(prayer.text, { sim, selection: { citizen: believer.id } }).actions.filter((a) => !isHarmful(a) && !UNSAFE.includes(a.power)).slice(0, 2);
  const fitting = known.length ? known : heard;
  const lack = Object.entries(believer.needs).sort((a, b) => a[1] - b[1])[0];
  const quote = (prayer.text.length > 70 ? `${prayer.text.slice(0, 67)}…` : prayer.text).replace(/[.\s]+$/, "");
  const turn = Math.floor(prayer.t ?? 0);
  const es = (text) => ({ es: text[0], en: text[1] });
  if (!fitting.length && !prayer.plea && lack[1] > 0.35 && believer.health >= 0.7) {
    if (god.temper === "cruel") return null;
    const murmur = god.temper === "kind" ? god.say("Te oí. Gracias a vos, por levantarte cada día.", "I heard you. Thank you, for getting up every day.") : god.say(`¿Gracias a quién? Soy ${god.name}, el divertido.`, `Thanks to whom? I am ${god.name}, the fun one.`);
    return { id: "amen", weight: 0.45, prayer: prayer.id, actions: [{ power: "whisper", citizen: believer.id, text: murmur }], reason: es([`${name} agradeció sin pedir nada`, `${name} gave thanks and asked for nothing`]), line: es([`${name} habló con el cielo. El cielo contestó.`, `${name} spoke to the sky. The sky answered.`]), to: believer.id };
  }
  const mercy = fitting.length ? fitting : believer.health < 0.7 ? GRANTS.self(v, believer) : lack[0] === "food" || v.foodPerHead < 1 ? [{ power: "give", citizen: believer.id, item: "meal", amount: 2 }] : [{ power: "need", citizen: believer.id, need: lack[0], amount: 0.6 }];
  const answers = (language) => {
    const book = ANSWERS[language][god.temper];
    return (known.length && book[key] ? book[key] : book.any).map((line) => line.replaceAll("{0}", name).replaceAll("{1}", other ? first(other) : name));
  };
  const lines = { es: answers("es"), en: answers("en") };
  const reply = { id: "prayer", prayer: prayer.id, lines, to: believer.id };
  const reason = (tail) => es([`${name} me rezó: «${quote}»${tail[0]}`, `${name} prayed to me: "${quote}"${tail[1]}`]);
  if (god.temper === "kind") return { ...reply, weight: 1.15, actions: mercy, reason: reason(["", ""]) };
  if (god.temper === "trickster") {
    const twist = TWISTS[turn % TWISTS.length](v, believer, god) || TWISTS[2]();
    return { ...reply, weight: 1, actions: [mercy[0], ...twist.actions], lines: { es: lines.es.map((l) => `${l} ${twist.es}`), en: lines.en.map((l) => `${l} ${twist.en}`) }, reason: reason([". No aclaró que lo quería sin sorpresas", ". Nobody said no surprises"]) };
  }
  const devout = (god.followers[believer.id]?.fear ?? 0) + (god.followers[believer.id]?.faith ?? 0) > 0.5;
  if (SILENT[key] && turn % 3) {
    return { ...reply, weight: 0.5, to: null, actions: [{ power: "whisper", citizen: believer.id, text: god.say("Todavía no.", "Not yet.") }], lines: { es: SILENT[key].es.map((l) => l.replaceAll("{0}", name)), en: SILENT[key].en.map((l) => l.replaceAll("{0}", name)) }, reason: es([`${name} me pidió que afloje`, `${name} asked me to relent`]) };
  }
  if (devout || v.altar) return { ...reply, weight: 0.8, actions: mercy.slice(0, 1), reason: reason([". Con miedo, y el miedo se paga", ". In fear, and fear deserves wages"]) };
  return {
    ...reply, weight: 0.75, to: null,
    actions: [{ power: "whisper", citizen: believer.id, text: god.say(`Te oí pedir «${quote}». Antes quiero un altar con mi nombre.`, `I heard you ask "${quote}". First I want an altar with my name.`) }],
    lines: { es: [`${name} pide y pide. Que antes levante un altar.`, `Escuché a ${name}. Escuchar no es lo mismo que contestar.`, `${name} me pidió algo. Yo también pedí algo, y sigo esperando.`], en: [`${name} asks and asks. Let them raise an altar first.`, `I heard ${name}. Hearing is not the same as answering.`, `${name} asked me for something. I asked for something too, and I am still waiting.`] },
    reason: es([`${name} pidió sin ofrecer nada`, `${name} asked and offered nothing`]),
  };
}
