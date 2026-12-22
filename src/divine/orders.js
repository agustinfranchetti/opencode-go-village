import { ACTIONS, ACTION_IDS, BUILDINGS, FOOD_ITEMS, ITEMS } from "../shared/content.js";
import { fold, findWords, firstWord, toId, BUILDING_WORDS, GATHER_WORDS, ITEM_WORDS, NODE_WORDS, PLACE_WORDS, SPECIES_WORDS, WORK_WORDS, COMPASS_WORDS, numberBefore } from "./lexicon.js";
import { landmark, matchCitizens, resolveBuilding, resolveCitizen, livingCitizens } from "./resolve.js";

const GO = /(?<![a-z])(ir|vaya|vayan|anda|andate|camina hasta|camine hasta|caminen hasta|acercarse|acerque|acerquen|volver|vuelva|vuelvan|ir hasta|go|walk to|head to|come|venga|vengan|ven)(?![a-z])/;
const BUILD = /(?<![a-z])(constru\w*|edifi\w*|levant\w*|erig\w*|build|builds|raise|erect|haga una|haga un|hagan una|hagan un)(?![a-z])/;
const TALK = /(?<![a-z])(habl\w*|charl\w*|convers\w*|salud\w*|visit\w*|confies\w*|declar\w*|disculp\w*|pida perdon|pedir perdon|confess|apologi[sz]e|talk|speak|chat|greet|visit)(?![a-z])/;
const GIVE = /(?<![a-z])(le de|le den|de|den|darle|dar|regal\w*|convid\w*|entreg\w*|give|gives|hand|share)(?![a-z])/;
const HEAL = /(?<![a-z])(cur\w*|san\w*|cuid\w*|heal|heals|nurse|tend)(?![a-z])/;
const TEACH = /(?<![a-z])(ensen\w*|teach\w*|educ\w*|instru\w*)(?![a-z])/;
const FIGHT = /(?<![a-z])(mat\w*|pelee\w*|pelear|enfrent\w*|kill|fight|slay)(?![a-z])/;
const TEND_FARM = /(?<![a-z])(trabaj\w*|cuid\w*|atiend\w*|work|tend)(?![a-z])/;

function placeFor(sim, text) {
  const building = findWords(BUILDING_WORDS, text)[0];
  const found = building && resolveBuilding(sim, building.id);
  if (found) return found.id;
  const place = findWords(PLACE_WORDS, text)[0];
  if (place && landmark(sim, place.id)) return place.id;
  return findWords(COMPASS_WORDS, text)[0] ? "forest" : null;
}

const SUGGESTS = /que tal si|por ?que no (vas|te|me|lo|la)|how about|why don.?t you/;
const FORBIDS = /(?<![a-z])(?:no|nunca|jamas|ni|tampoco|sin|don.?t|do not|never|without|stop|(?:dej|par)\w* de|basta de)(?![a-z])/;
const PIECES = /\s*(?:[,;.!?¡¿]+|(?<!\p{L})(?:pero|sino|y|but|and)(?!\p{L}))\s*/iu;
const wanted = (original) => original.split(PIECES).filter((piece) => piece && !FORBIDS.test(fold(piece)) || SUGGESTS.test(fold(piece ?? ""))).join(", ");

const INQUIRES = /^(y |che |ey |hey |and )?(a |de |con |por |en |para )?(que|quien|quienes|como|cuando|donde|adonde|cual|cuales|cuanto|cuanta|cuantos|cuantas|hay|hubo|esta|estan|estas|sos|son|eres|es|fue|viste|vieron|has|tenes|tienes|what|who|whose|how|when|where|which|why|is|are|do|does|did|have|has|was|were|(?:ya )?[a-z]{2,}(?:aste|iste|aron|ieron))(?![a-z])/;

export function onlyAsks(original) {
  if (!/[?¿]/.test(original)) return false;
  const text = fold(original);
  const question = (text.match(/¿([^?]*)/)?.[1] ?? text.split("?")[0].split(/[.!]\s*/).at(-1)).replace(/^[^a-z]+/, "").trim();
  return INQUIRES.test(question) && !SUGGESTS.test(question);
}

export function readOrder(sim, spoken, { subject } = {}) {
  const original = FORBIDS.test(fold(spoken)) ? wanted(String(spoken)) : spoken;
  const text = fold(original).trim();
  if (!text) return null;
  if (ACTIONS[text]) return { action: text };
  const people = matchCitizens(sim, original).map((h) => h.citizen).filter((c) => c.id !== subject?.id && c.alive !== false);
  const to = people[0]?.id;

  if (/(?<![a-z])(fund\w*|empie\w* un oficio|found a trade|start a trade)(?![a-z])/.test(text)) {
    const name = original.match(/(?:llamad[oa]|de|called|named)\s+(.+)$/i)?.[1]?.trim();
    return { action: "found_trade", name: name ?? original.trim(), work: "building" };
  }
  if (/(?<![a-z])(se casen|festej|celebr|bail|fiesta|party|dance)/.test(text)) return { action: "celebrate" };
  if (HEAL.test(text) && to) return { action: "heal", to };
  if (TEACH.test(text) && to) return { action: "teach", to };
  const gather = findWords(GATHER_WORDS, text)[0];
  if (gather) return { action: "gather", item: gather.id };
  const item = findWords(ITEM_WORDS, text)[0];
  if (GIVE.test(text) && to && item) return { action: "give", to, item: item.id, amount: numberBefore(text, item.index) ?? 1 };
  if (TALK.test(text) && to) return { action: "talk", to };
  if (BUILD.test(text)) {
    const kind = firstWord(BUILDING_WORDS, text);
    if (kind) {
      const site = [...sim.world.buildings.values()].find((b) => b.kind === kind && b.status === "site");
      return site ? { action: "help_build", site: site.id } : { action: "build", kind };
    }
    const site = [...sim.world.buildings.values()].find((b) => b.status === "site");
    return site ? { action: "help_build", site: site.id } : null;
  }
  if (FIGHT.test(text)) {
    const prey = firstWord(SPECIES_WORDS, text);
    if (prey === "wolf" || prey === "bear") return { action: "defend" };
    if (prey && prey !== "fish") return { action: "gather", item: "meat" };
  }
  if (TEND_FARM.test(text) && firstWord(BUILDING_WORDS, text) === "farm") return { action: "farm" };
  const work = findWords(WORK_WORDS, text)[0];
  if (work) return { action: work.id };
  if (GO.test(text)) {
    const place = placeFor(sim, text) ?? (to ? null : /(?<![a-z])(casa|home)(?![a-z])/.test(text) ? subject?.homeId : null);
    if (place) return { action: "go", place };
    if (to) return { action: "talk", to };
  }
  if (/(?<![a-z])(trabaj|work|ayud|help)/.test(text)) {
    const site = [...sim.world.buildings.values()].find((b) => b.status === "site");
    return site ? { action: "help_build", site: site.id } : to ? { action: "talk", to } : { action: "farm" };
  }
  if (/(?<![a-z])(junt|busc|tra|recog|recolect|consig|gather|collect|bring|get|fetch)\w*/.test(text)) {
    if (item) return { action: "gather", item: item.id === "meal" || item.id === "wheat" ? "berries" : item.id };
    if (findWords(NODE_WORDS, text)[0]?.id === "tree") return { action: "gather", item: "wood" };
  }
  return null;
}

export function settleOrder(sim, raw) {
  const order = { ...raw };
  if (["talk", "give", "heal", "teach"].includes(order.action)) order.to = resolveCitizen(sim, order.to)?.id ?? "";
  if (["gather", "give"].includes(order.action)) order.item = (ITEMS[order.item] ? order.item : toId(ITEM_WORDS, order.item)) ?? order.item ?? "?";
  if (order.action === "give") order.amount = Math.max(1, Math.round(Number(order.amount) || 1));
  if (order.action === "build") order.kind = (BUILDINGS[order.kind] ? order.kind : toId(BUILDING_WORDS, order.kind)) ?? order.kind ?? "?";
  if (order.action === "help_build") order.site = (resolveBuilding(sim, order.site) ?? (!order.site || /obra|site/i.test(order.site) ? [...sim.world.buildings.values()].find((b) => b.status === "site") : null))?.id ?? "";
  if (["go", "relax"].includes(order.action) && order.place !== undefined && !["player", "home"].includes(order.place) && !landmark(sim, order.place)) {
    order.place = resolveBuilding(sim, order.place)?.id ?? placeFor(sim, fold(order.place)) ?? order.place;
  }
  return order;
}

export function normalizeOrder(sim, raw, subject) {
  let order = raw;
  if (typeof raw === "string") order = readOrder(sim, raw, { subject });
  if (!order || typeof order !== "object") return null;
  const id = fold(order.action ?? order.do ?? order.id).trim();
  if (!ACTION_IDS.includes(id)) {
    const read = readOrder(sim, id, { subject });
    return read ? { ...order, ...read } : null;
  }
  const next = { ...order, action: id };
  if (next.to !== undefined) {
    const target = resolveCitizen(sim, next.to);
    if (target) next.to = target.id;
  } else if (["talk", "give", "heal", "teach"].includes(id) && subject) {
    const others = livingCitizens(sim).filter((c) => c.id !== subject.id);
    others.sort((a, b) => Math.hypot(a.x - subject.x, a.y - subject.y) - Math.hypot(b.x - subject.x, b.y - subject.y));
    const target = id === "heal" ? [...others].sort((a, b) => a.health - b.health)[0] : others[0];
    if (target) next.to = target.id;
  }
  if (next.item !== undefined) next.item = toId(ITEM_WORDS, next.item) ?? next.item;
  if (id === "gather") next.item = ["wood", "stone", "berries", "fish", "meat"].includes(next.item) ? next.item : FOOD_ITEMS.includes(next.item) ? "berries" : "wood";
  if (id === "give") {
    if (!ITEMS[next.item]) next.item = Object.keys(subject?.inventory ?? {}).find((i) => subject.inventory[i] > 0) ?? "berries";
    next.amount = Math.max(1, Math.round(Number(next.amount) || 1));
  }
  if (id === "build") next.kind = BUILDINGS[next.kind] ? next.kind : toId(BUILDING_WORDS, next.kind) ?? "house";
  if (id === "help_build") {
    const site = resolveBuilding(sim, next.site) ?? [...sim.world.buildings.values()].find((b) => b.status === "site");
    if (site) next.site = site.id;
  }
  if ((id === "go" || id === "relax") && next.place !== undefined && !sim.world.buildings.has(next.place) && !landmark(sim, next.place)) {
    const place = resolveBuilding(sim, next.place)?.id ?? placeFor(sim, fold(next.place));
    if (place) next.place = place;
  }
  if (id === "go" && next.place === undefined) next.place = "center";
  return next;
}
