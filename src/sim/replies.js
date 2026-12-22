import { CRITICAL_NEED } from "../shared/content.js";
import { onlyAsks, readOrder } from "../divine/orders.js";
import { playerLine } from "./phrases.js";
import { clamp } from "./movement.js";
import { feasible } from "./tasks.js";
import { firstName, levelName, nameOf, needName, t } from "./text.js";

const fold = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

const INTENTS = [
  ["follow", /\b(segui\w*|sigue\w*|sigan\w*|ven|veni|venid|vengan|acerquense|acompa\w*|vamos|follow|come (with|here)|come)\b/],
  ["stop", /\b(para|deja|detente|quieto|quedate|solt\w*|basta|stop|stay|wait|leave)\b/],
  ["threat", /\b(mat(ar|o|are)\w*|te voy a|castig\w*|destru\w*|quem\w*|kill|destroy|punish|burn|suffer)\b/],
  ["insult", /\b(idiota|tont\w*|estupid\w*|inutil|fe[oa]|odio|imbecil|basura|stupid|idiot|useless|ugly|hate|dumb)\b/],
  ["thanks", /\b(gracias|thank\w*)\b/],
  ["love", /\b(te (amo|quiero)|amor|love you|adore)\b/],
  ["praise", /\b(buen trabajo|bien hecho|linda?|hermos\w*|genial|increible|orgullos\w*|good (job|work)|well done|beautiful|great|amazing|proud)\b/],
  ["divinity", /\b(dios|dioses|divin\w*|god|gods|divine|creador|creator)\b/],
  ["who", /\b(quien eres|quien sos|como te llamas|tu nombre|presentate|who are you|your name|about you)\b/],
  ["doing", /\b(que (haces|estas haciendo|hacias)|en que andas|what are you (doing|up to)|busy)\b/],
  ["how", /\b(como (estas|andas|te sientes|te va|va)|que tal|how are you|how do you feel|feeling|triste|feliz|happy|sad)\b/],
  ["food", /\b(hambre|comida|comer|almacen|hungry|food|eat|storehouse)\b/],
  ["weather", /\b(clima|tiempo|lluvia|frio|calor|invierno|weather|rain|cold|winter|snow)\b/],
  ["relations", /\b(amig\w*|quien te cae|te llevas|pareja|friend\w*|partner|who do you like)\b/],
  ["village", /\b(pueblo|aldea|gente|villa|village|people|town)\b/],
  ["greet", /\b(hola|buenas|buenos dias|hey|ey|saludos|hello|hi|good (morning|day|evening)|greetings)\b/],
];

const intentOf = (text) => INTENTS.find(([, pattern]) => pattern.test(text))?.[0] ?? (/[?¿]/.test(text) ? "question" : "other");

const POLITE_ORDERS = new Set(["build", "help_build", "gather", "farm", "cook", "eat", "sleep", "pray", "celebrate", "defend", "talk", "give", "heal", "teach", "go", "relax", "wander"]);

export function willingness(c) {
  const { faith, fear, divine } = c.belief;
  return clamp(divine ? 0.4 + faith * 0.6 + fear * 0.35 : 0.35 + c.temper.warm * 0.3 + faith * 0.5 - fear * 0.3);
}

export function replyLocally(sim, c, original, { voice = false } = {}) {
  const text = fold(original);
  const say = (key, vars) => playerLine(sim.rng, sim.language, key, { me: firstName(c.name), ...vars });
  const { belief, needs } = c;
  const divine = belief.divine || voice;
  const intent = intentOf(text);
  const stock = say(sim.economy.foodDays < 1.3 ? "lowStock" : "plentyStock");
  const answer = (line, tone, action = null) => ({ text: line, tone, action });

  if (belief.fear > 0.65 && belief.fear > belief.faith && intent !== "thanks") return answer(say("terror"), "cold");

  const order = onlyAsks(original) || ["thanks", "how", "doing", "who", "insult"].includes(intent) ? null : readOrder(sim, original, { subject: c });
  if (order && POLITE_ORDERS.has(order.action)) return decide(sim, c, order, say, answer);

  switch (intent) {
    case "follow":
      if (!sim.avatar.active) return answer(say(divine ? "otherGod" : "other"), "neutral");
      return decide(sim, c, { action: "go", place: "player" }, say, answer, "follow");
    case "stop":
      return answer(say("stop"), "neutral", c.followingPlayer ? { release: true } : null);
    case "threat":
      return answer(say(divine ? "terror" : "threat"), "cold");
    case "insult":
      return answer(say(divine ? "insultGod" : "insult"), "cold");
    case "thanks":
    case "praise":
    case "love":
      return answer(say(intent), "warm");
    case "divinity":
      return answer(belief.divine ? `${say("godYes")} ${say("believe")}` : say("godNo"), belief.divine ? "warm" : "playful");
    case "who":
      return answer(say("who", { age: c.age, goal: c.goal }), "neutral");
    case "doing":
      return answer(c.task && c.task.action !== "wander" ? say("doing", { task: c.task.label.toLowerCase() }) : say("idle"), "neutral");
    case "how":
      return answer(say("how", { mood: levelName(sim.language, "moods", c.mood), detail: complaint(sim, c, say) }), c.mood > 0.6 ? "warm" : "neutral");
    case "food":
      return answer(needs.food < 0.4 ? say("hungry", { food: needName(sim.language, "food", needs.food) }) : `${stock}${divine ? ` ${say("askFood")}` : ""}`, "neutral");
    case "weather":
      return answer(say("weather", { weather: nameOf(sim.language, "weather", sim.climate.weather), season: nameOf(sim.language, "seasons", sim.climate.season) }), "neutral");
    case "relations": {
      const best = Object.entries(c.relations).sort((a, b) => b[1].affinity - a[1].affinity)[0];
      const friend = best && best[1].affinity > 0.1 ? sim.citizen(best[0]) : null;
      return answer(friend ? say("relations", { friend: firstName(friend.name) }) : say("noRelations"), "warm");
    }
    case "village":
      return answer(say("village", { count: sim.living().length, stock }), "neutral");
    case "greet":
      if (voice && !belief.divine) return answer(say("voice"), "neutral");
      return answer(say(belief.divine ? "greetGod" : belief.seen > 3 || belief.faith > 0.4 ? "greetFriend" : "greetStranger"), "warm");
    case "question":
      return answer(say(divine ? "questionGod" : "question"), "neutral");
    default:
      if (voice && !belief.divine) return answer(say("voice"), "neutral");
      return answer(say(divine ? "otherGod" : "other"), "neutral");
  }
}

const calls = new WeakMap();

export function heedCall(sim, c, words) {
  if (sim.mindFor(c)?.live) {
    const call = calls.get(sim);
    if (call?.words === words && call.t === sim.time) call.ids.push(c.id);
    else calls.set(sim, { words, t: sim.time, ids: [c.id] });
    return null;
  }
  if (onlyAsks(words) || c.task?.source === "god" || c.needs.food < CRITICAL_NEED) return null;
  const order = readOrder(sim, words, { subject: c }) ?? (intentOf(fold(words)) === "follow" ? { action: "go", place: "player", seconds: 40 } : null);
  return order && POLITE_ORDERS.has(order.action) && sim.rng.next() < willingness(c) + 0.15 ? order : null;
}

export function joinCall(sim, words, order) {
  const call = calls.get(sim);
  if (!call || !order || call.words !== words || sim.time - call.t > 60) return [];
  calls.delete(sim);
  return call.ids.map((id) => sim.citizen(id)).filter((c) => c?.alive && !c.sleeping && !c.conversation && c.task?.source !== "god" && c.needs.food >= CRITICAL_NEED && order.to !== c.id && POLITE_ORDERS.has(order.action) && sim.rng.next() < willingness(c) + 0.15);
}

function complaint(sim, c, say) {
  if (c.illness) return say({ wound: "bleeding", age: "fading" }[c.illness.kind] ?? "sick");
  if (c.bereftOf && sim.time - c.bereftOf.t < 1800) return say("grieving", { name: firstName(c.bereftOf.name) });
  if (c.needs.food < 0.35) return say("hungry", { food: needName(sim.language, "food", c.needs.food) });
  if (c.needs.energy < 0.3) return say("tired", { energy: needName(sim.language, "energy", c.needs.energy) });
  if (c.needs.social < 0.3) return say("lonely");
  return "";
}

function decide(sim, c, order, say, answer, accepted = null) {
  if (c.task?.source === "god") return answer(say("doing", { task: c.task.label.toLowerCase() }), "neutral");
  if (c.needs.food < CRITICAL_NEED && order.action !== "eat") return answer(say("bargain"), "neutral", { action: "eat" });
  const { action, ...params } = order;
  const able = feasible(sim, c, { action, params });
  if (!able.ok) return answer(say("cannot", { reason: able.reason }), "neutral");
  const will = willingness(c);
  if (sim.rng.next() > will + 0.15) return answer(say(will < 0.35 || !c.belief.divine ? "refuse" : "bargain"), "neutral");
  return answer(say(accepted ?? (c.belief.divine ? "obey" : "accept")), "warm", order);
}

export const cannotLine = (sim, c, reason) => playerLine(sim.rng, sim.language, "cannot", { reason });
export const playerNameFor = (sim, c, voice) => (voice ? t(sim.language, "voice") : sim.avatar.nameFor(c));
