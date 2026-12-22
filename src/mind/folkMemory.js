import { joinWords } from "../sim/grammar.js";

const fold = (text) => String(text ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const first = (name) => String(name ?? "").split(" ")[0];
const lower = (text) => text.charAt(0).toLowerCase() + text.slice(1);
const bare = (text) => text.replace(/[.!?…]+$/, "");

const RECALLS = /te acordas|te acuerdas|recordas|recuerdas|(do|don't) you (remember|recall)|remember (the|when|that)/;
const EVENTS = [
  [/meteor|roca (de fuego|que cayo)|rock (of fire|that fell)/, ["meteor"]],
  [/incendio|fuego|se (quemo|prendio)|fire|burn/, ["fire", "fireLost", "fireSpread", "fireOut"]],
  [/rayo|lightning/, ["bolt"]],
  [/granizo|hail/, ["hail"]],
  [/tormenta|storm/, ["stormDamage", "bolt", "hail", "stormComing"]],
  [/nieve|nevada|nevo|snow/, ["snowRoof"]],
  [/gigante|coloso|giant/, ["giant"]],
  [/\bluz\b|\blight\b/, ["glow"]],
  [/fiebre|peste|fever|plague/, ["fever", "feverSpread", "feverOver"]],
  [/lobo|oso\b|wol(f|ves)|bear/, ["wolvesNear", "bearNear"]],
  [/boda|casamiento|wedding/, ["wedding"]],
  [/funeral|entierro|burial/, ["funeral"]],
];

const ASKS = [
  ["recall", RECALLS],
  ["fate", /que (le |les )?paso (a|al|con)(?![a-z])|de que murio|como murio|que fue de|donde (esta|anda)|what happened to|how did .* die|where is|where's/],
  ["seen", /(viste|vieron|has visto|did you see|have you seen).*(gigante|dios|luz|roca|meteor|fuego|cielo|rayo|giant|god|light|rock|fire|sky|lightning)/],
  ["married", /casad[oa]|tenes (pareja|novi)|tienes (pareja|novi)|estas (sol|en pareja)|tu (marido|mujer|espos|pareja|novi)|married|(have|got) (a|any) (partner|husband|wife|boyfriend|girlfriend)|are you single|your (partner|husband|wife)/],
  ["children", /(tenes|tienes|tus) (hij|chicos|nenes)|(have|got) (any )?(kids|children)|your (kids|children|son|daughter)/],
  ["building", /que (estan|andan|se esta) (constru|levant|haciendo)|que obra|(como (va|viene|anda|sigue)|cuanto le falta a) la (obra|casa|construccion)|how is the (building|work|house)|what('s| is| are).*(build|being built|under construction)/],
  ["heart", /que te (pasa|preocupa|duele|entristece)|por ?que (estas|andas) (asi|trist|mal|llor|enoj|content|feliz)|estas trist|what('s| is) (wrong|bothering|the matter)|why (are|so) you (sad|crying|angry|happy|down)|are you sad/],
  ["dream", /que (queres|quieres|sonas|suenas|deseas|buscas)\b|tu (sueno|objetivo|meta)|que esperas|what do you (want|dream|wish|hope)|your (dream|goal)/],
  ["yesterday", /que (paso|hubo|hicieron|hiciste) (ayer|anoche)|ayer (que|hubo)|what happened (yesterday|last night)|yesterday\?/],
  ["news", /que (paso|hay de nuevo|novedad|cuentan|se cuenta)|novedades|noticias|what('s| is) new|what happened|any news|going on/],
  ["fever", /estas (enferm|bien de salud|herid)|tenes fiebre|que tan enferm|are you (sick|ill|hurt|wounded)/],
];

const SAY = {
  es: {
    died: ["{who} murió el día {day}. {how}. Todavía me cuesta decirlo.", "Se nos fue {who}, el día {day}. {how}.", "¿{who}? Ya no está. {how}. Fue el día {day}."],
    diedLoved: ["{who} era de los míos. {how}. No pasa un día sin que mire la puerta.", "No sé hablar de {who} sin que se me quiebre la voz. {how}. Fue el día {day}."],
    diedDisliked: ["{how}. Con {who} no nos llevábamos, pero eso no se lo deseo a nadie."],
    returned: ["{who} murió y volvió. Yo le toqué la mano: está tibia. No pregunto más.", "Lo enterramos y ahora anda por ahí, como si nada. {who}. Que alguien me lo explique."],
    returnedMe: ["Me morí. Y volví. Del medio no me acuerdo, y mejor así.", "Dicen que estuve del otro lado. Yo solo me acuerdo del frío."],
    whereabouts: ["{who} está a {steps} pasos, más o menos. {doing}.", "¿{who}? Por ahí anda. {doing}."],
    sawGiant: ["Lo vi. Alto como diez casas. El suelo temblaba y yo también.", "¿Si lo vi? Tengo el cuello torcido de mirar para arriba."],
    sawLight: ["Vi una luz que flotaba. No quemaba. Me dieron ganas de llorar y no supe por qué.", "La vi, sí. Si cierro los ojos todavía está."],
    sawRock: ["La vi caer. Primero la luz, después el ruido, después nadie dijo nada por un rato.", "Todos la vimos. {memory}"],
    sawNothing: ["Yo no vi nada. Cuentan cosas, pero la gente cuenta de todo.", "No. Y si aparece, avisame, que me peino."],
    married: ["Sí, con {partner}. El fuego estaba prendido y yo no me acordaba de las palabras.", "Con {partner}. Y no me arrepiento, salvo cuando ronca."],
    paired: ["Estoy con {partner}. Papeles no hay, pero todo el pueblo sabe.", "Con {partner}. Casarnos, lo que se dice casarnos, todavía no."],
    widow: ["Estuve. {partner} murió. Preguntame otra cosa."],
    single: ["No. Y no es por falta de guiso.", "Todavía no. ¿Por qué, me ves cara de que sí?"],
    fancies: ["No. Pero si te cuento en quién pienso, no se lo digas. {crush}. Ya está, lo dije."],
    children: ["{children}. Me sacan el sueño y me lo devuelven.", "Sí: {children}. ¿No se les nota de quién sacaron la cara?"],
    childless: ["No tengo. Las gallinas no cuentan, ¿no?"],
    building: ["Están levantando {sites}. Pasá y clavá algo, que siempre faltan manos.", "{Sites}. Va por el {progress} por ciento, si la madera no miente."],
    nobuilding: ["Nada, por ahora. Las paredes que tenemos aguantan."],
    heavy: ["Te digo la verdad: {feeling}. Eso me tiene así.", "No es nada. Bueno, sí. {Feeling}."],
    light: ["Nada malo. {Feeling}, y se me nota en la cara.", "¿A mí? Al revés: {feeling}."],
    calm: ["Nada. Es la cara que tengo."],
    dream: ["{Goal}. Eso quiero. {Next}", "Vas a reírte. {Goal}. {Next}"],
    dreamPlain: ["{Goal}. No es mucho pedir, ¿no?", "Una sola cosa: {goal}."],
    tales: ["{memory}", "{memory} De eso habla todo el mundo.", "Lo que se comenta junto al fuego: {memoryLow}"],
    quiet: ["Nada que valga un cuento. Trabajo, guiso, sueño. Días así también hacen falta."],
    ill: ["No, no estoy bien. {illness} Si sabés de alguien que cure, mandalo."],
    healthy: ["Estoy en pie y como por dos. Más no pido."],
    recalled: ["¿Cómo me voy a olvidar? {memory}", "Me acuerdo, sí. {memory} Todavía lo sueño.", "Como si fuera hoy. {memory}"],
    recalledPerson: ["Claro que me acuerdo de {who}. {memory}", "¿{who}? Sí. {memory}"],
  },
  en: {
    died: ["{who} died on day {day}. {how}. It is still hard to say.", "We lost {who} on day {day}. {how}.", "{who}? Gone. {how}. It was day {day}."],
    diedLoved: ["{who} was one of mine. {how}. Not a day goes by that I don't look at the door.", "I can't talk about {who} without my voice breaking. {how}. It was day {day}."],
    diedDisliked: ["{how}. {who} and I didn't get on, but I wouldn't wish that on anyone."],
    returned: ["{who} died and came back. I touched that hand: it's warm. I ask no more questions.", "We buried them and now they're walking around as if nothing happened. {who}. Someone explain it to me."],
    returnedMe: ["I died. And I came back. I don't remember the middle, and I'd rather not.", "They say I was on the other side. All I remember is the cold."],
    whereabouts: ["{who} is about {steps} steps from here. {doing}.", "{who}? Around here somewhere. {doing}."],
    sawGiant: ["I saw it. Tall as ten houses. The ground was shaking and so was I.", "Did I see it? My neck still hurts from looking up."],
    sawLight: ["I saw a light floating. It didn't burn. I wanted to cry and didn't know why.", "I saw it, yes. If I close my eyes it's still there."],
    sawRock: ["I saw it fall. First the light, then the noise, then nobody said a word for a while.", "We all saw it. {memory}"],
    sawNothing: ["I saw nothing. People tell stories, but people tell all sorts of stories.", "No. If it shows up, warn me, so I can comb my hair."],
    married: ["Yes, to {partner}. The fire was lit and I forgot all my words.", "To {partner}. No regrets, except for the snoring."],
    paired: ["I'm with {partner}. No papers, but the whole village knows.", "With {partner}. Married, properly married, not yet."],
    widow: ["I was. {partner} died. Ask me something else."],
    single: ["No. And it isn't for lack of stew.", "Not yet. Why, do I look it?"],
    fancies: ["No. But if I tell you who I think about, don't say a word. {crush}. There, I said it."],
    children: ["{children}. They take my sleep away and give it back.", "Yes: {children}. Can't you tell whose face that is?"],
    childless: ["I have none. Chickens don't count, do they?"],
    building: ["They're raising {sites}. Come by and drive a nail, we always need hands.", "{Sites}. It's {progress} percent done, if the wood doesn't lie."],
    nobuilding: ["Nothing for now. The walls we have still hold."],
    heavy: ["I'll tell you the truth: {feeling}. That's what it is.", "It's nothing. Well, it is something. {Feeling}."],
    light: ["Nothing bad. {Feeling}, and it shows on my face.", "Me? Quite the opposite: {feeling}."],
    calm: ["Nothing. This is just my face."],
    dream: ["{Goal}. That's what I want. {Next}", "You'll laugh. {Goal}. {Next}"],
    dreamPlain: ["{Goal}. That isn't much to ask, is it?", "Just one thing: {goal}."],
    tales: ["{memory}", "{memory} It's all anyone talks about.", "What they say by the fire: {memoryLow}"],
    quiet: ["Nothing worth a tale. Work, stew, sleep. We need days like that too."],
    ill: ["No, I'm not well. {illness} If you know anyone who heals, send them."],
    healthy: ["I'm on my feet and I eat for two. I ask for nothing more."],
    recalled: ["How could I forget? {memory}", "I remember, yes. {memory} I still dream about it.", "As if it were today. {memory}"],
    recalledPerson: ["Of course I remember {who}. {memory}", "{who}? Yes. {memory}"],
  },
};

const HOW = {
  es: { hunger: "Fue el hambre", exhaustion: "Se le acabaron las fuerzas", wounds: "Fueron las heridas", wolf: "Fueron los lobos", bear: "Fue un oso", lightning: "Le cayó un rayo", meteor: "Fue la roca que cayó del cielo", strike: "Lo hizo un dios con sus manos, delante de todos", illness: "Fue la fiebre", fire: "Fue el fuego", cold: "Fue el frío", age: "Le llegó la hora, de puros años", accident: "Fue un accidente trabajando", quarrel: "Una pelea terminó mal", divine: "Fue un dios. No me hagas decir más", unknown: "Nadie sabe bien cómo" },
  en: { hunger: "It was hunger", exhaustion: "There was no strength left", wounds: "It was the wounds", wolf: "It was the wolves", bear: "It was a bear", lightning: "It was lightning", meteor: "It was the rock that fell from the sky", strike: "A god did it with bare hands, in front of everyone", illness: "It was the fever", fire: "It was the fire", cold: "It was the cold", age: "The years caught up", accident: "It was an accident at work", quarrel: "A fight went wrong", divine: "It was a god. Don't make me say more", unknown: "Nobody really knows how" },
};

const AILING = {
  es: { fever: "Tengo fiebre y las manos me tiemblan.", wound: "La herida no para de sangrar.", age: "Son los años, que vinieron todos juntos." },
  en: { fever: "I have a fever and my hands are shaking.", wound: "The wound won't stop bleeding.", age: "It's the years. They all came at once." },
};

const FIRST_PERSON = {
  es: [[/^Extraña /, "extraño "], [/^Perdió /, "perdí "], [/, sangre de su sangre$/, ", sangre de mi sangre"], [/el amor de su vida$/, "el amor de mi vida"], [/^Perdí su casa$/i, "perdí mi casa"], [/^Pasó /, "pasé "], [/^Tiene /, "tengo "], [/^Le duelen /, "me duelen "], [/^Volvió a sentirse /, "volví a sentirme "], [/^Siente /, "siento "], [/^Le debe la casa /, "le debo la casa "], [/^Está con (.+) y se le nota$/, "estoy con $1 y se me nota"], [/^Mira a (.+) y se le pasa todo$/, "miro a $1 y se me pasa todo"], [/^Espera /, "espero "], [/^No perdona /, "no perdono "], [/^Lo miran /, "me miran "], [/^Se llevó /, "me llevé "], [/^Hizo /, "hice "], [/^Lo consiguió/, "lo conseguí"], [/^No pudo/, "no pude"], [/^Comió /, "comí "], [/^El cielo escuchó su /, "el cielo escuchó mi "], [/^Rezó y nadie respondió/, "recé y nadie respondió"], [/^Dejó /, "dejé "], [/^No llora /, "no lloro "], [/^Pudo despedirse /, "pude despedirme "]],
  en: [[/^Misses /, "I miss "], [/^Lost /, "I lost "], [/their own blood$/, "my own blood"], [/the love of their life$/, "the love of my life"], [/their home$/, "my home"], [/^Went hungry/, "I went hungry"], [/^Spent /, "I spent "], [/^Is /, "I'm "], [/^Has /, "I have "], [/^Feels /, "I feel "], [/^Owes /, "I owe "], [/^Cannot /, "I cannot "], [/^They look at them /, "they look at me "], [/^Took /, "I took "], [/^Made /, "I made "], [/^Did it/, "I did it"], [/^Could not /, "I could not "], [/^Ate /, "I ate "], [/^The sky heard their /, "the sky heard my "], [/^Prayed/, "I prayed"], [/^Set /, "I set "], [/^Sheds /, "I shed "], [/^Got /, "I got "]],
};

export const inFirstPerson = (language, feeling) => {
  const rules = FIRST_PERSON[language] ?? FIRST_PERSON.es;
  return lower(rules.reduce((text, [from, to]) => text.replace(from, to), bare(feeling)));
};

const askOf = (heard) => ASKS.find(([, pattern]) => pattern.test(heard))?.[0] ?? null;

export function recollect(scene, heardText) {
  const { language, me, village, people } = scene;
  const heard = fold(heardText);
  const kind = askOf(heard);
  if (!kind) return null;
  const lines = SAY[language] ?? SAY.es;
  const words = heard.split(/[^a-z]+/);
  const subject = people.find((person) => words.includes(fold(first(person.name))));
  const tell = (key, vars = {}, tone = "neutral") => ({ lines: lines[key], tone, vars: Object.fromEntries(Object.entries(vars).flatMap(([name, value]) => {
    const text = typeof value === "string" ? joinWords(value) : value;
    return [[name, text], [name.charAt(0).toUpperCase() + name.slice(1), typeof text === "string" ? text.charAt(0).toUpperCase() + text.slice(1) : text]];
  })) });
  const and = (names) => (names.length < 2 ? names[0] ?? "" : `${names.slice(0, -1).join(", ")} ${language === "es" ? "y" : "and"} ${names.at(-1)}`);

  switch (kind) {
    case "recall": {
      const past = [...(village.recent ?? []), ...(scene.memories ?? [])];
      const kinds = EVENTS.find(([pattern]) => pattern.test(heard));
      const event = kinds && (past.findLast((tale) => kinds[1].includes(tale.kind)) ?? past.findLast((tale) => !tale.kind && kinds[0].test(fold(tale.text))));
      if (event) return tell("recalled", { memory: event.text });
      if (/gigante|coloso|giant/.test(heard) && me.sights?.includes("giant")) return tell("sawGiant");
      if (!subject || subject.id === me.id) return null;
      const who = first(subject.name);
      if (subject.death) {
        const how = (HOW[language] ?? HOW.es)[subject.death.cause] ?? (HOW[language] ?? HOW.es).unknown;
        return tell(subject.affinity > 0.35 ? "diedLoved" : subject.affinity < -0.25 ? "diedDisliked" : "died", { who, day: subject.death.day, how });
      }
      const shared = past.findLast((tale) => fold(tale.text).includes(fold(who)));
      return shared ? tell("recalledPerson", { who, memory: shared.text }) : null;
    }
    case "fate": {
      if (!subject) return words.includes("vos") || words.includes("you") || words.includes("te") ? (me.returned ? tell("returnedMe") : null) : null;
      const who = first(subject.name);
      if (subject.death) {
        const how = (HOW[language] ?? HOW.es)[subject.death.cause] ?? (HOW[language] ?? HOW.es).unknown;
        return tell(subject.affinity > 0.35 ? "diedLoved" : subject.affinity < -0.25 ? "diedDisliked" : "died", { who, day: subject.death.day, how });
      }
      if (subject.returned) return tell("returned", { who });
      return /donde|where/.test(heard) ? tell("whereabouts", { who, steps: Math.max(1, subject.distance), doing: bare(subject.doing ?? (language === "es" ? "Sin apuro" : "In no hurry")) }) : null;
    }
    case "seen": {
      if (/roca|meteor|rock/.test(heard) && village.recent.some((tale) => tale.kind === "meteor")) return tell("sawRock", { memory: village.recent.findLast((tale) => tale.kind === "meteor").text });
      if (me.sights.includes("giant") && /gigante|dios|giant|god/.test(heard)) return tell("sawGiant");
      if (me.sights.includes("light") && /luz|dios|light|god/.test(heard)) return tell("sawLight");
      return /gigante|luz|roca|meteor|giant|light|rock/.test(heard) ? tell("sawNothing", {}, "playful") : null;
    }
    case "married":
      if (me.partner?.alive) return tell(me.partner.married ? "married" : "paired", { partner: first(me.partner.name) }, "warm");
      if (me.widowOf) return tell("widow", { partner: first(me.widowOf) });
      return me.arc?.kind === "court" && me.arc.withName ? tell("fancies", { crush: first(me.arc.withName) }, "playful") : tell("single", {}, "playful");
    case "children":
      return me.children.length ? tell("children", { children: and(me.children.map(first)) }, "warm") : tell("childless", {}, "playful");
    case "building":
      return village.sites.length ? tell("building", { sites: and(village.sites.slice(0, 3).map((site) => site.the)), progress: village.sites[0].progress }) : tell("nobuilding");
    case "heart": {
      const strongest = me.feelings[0];
      if (!strongest) return me.mood > 0.4 ? tell("calm", {}, "playful") : null;
      return tell(strongest.amount < 0 ? "heavy" : "light", { feeling: inFirstPerson(language, strongest.text) }, strongest.amount < 0 ? "neutral" : "warm");
    }
    case "dream": {
      const goal = bare(me.arc?.goal ?? me.goal ?? me.persona.ambition);
      return me.arc?.next ? tell("dream", { goal: lower(goal), next: me.arc.next }) : tell("dreamPlain", { goal: lower(goal) });
    }
    case "yesterday":
    case "news": {
      const day = kind === "yesterday" ? village.day - 1 : null;
      const tales = village.recent.filter((tale) => (day ? tale.day === day : tale.day >= village.day - 1));
      if (!tales.length) return kind === "yesterday" ? tell("quiet") : null;
      const memory = tales.slice(-2).map((tale) => tale.text).join(" ");
      return tell("tales", { memory, memoryLow: lower(memory) });
    }
    case "fever":
      return me.illness ? tell("ill", { illness: (AILING[language] ?? AILING.es)[me.illness.kind] }) : tell("healthy", {}, "warm");
    default:
      return null;
  }
}
