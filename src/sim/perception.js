import { ANIMAL_KINDS, BUILDINGS, BUILDING_KINDS, ITEM_IDS, WORK_KINDS } from "../shared/content.js";
import { isAdult, stageOf } from "./Citizen.js";
import { doneOf, missingFor, siteLimit, sitesOf } from "./Construction.js";
import { bedsOf, farmJobs, recipeFor, wantsMore } from "./economy.js";
import { recentTales } from "./chronicle.js";
import { ailmentOf } from "./fate/fever.js";
import { feelingsNow } from "./feelings.js";
import { arcText, beastName, taskText } from "./lore.js";
import { distance, distanceTo } from "./movement.js";
import { bestSkill, FISH_RESERVE, hasFoodSource, nearestPredator, nearestShore, nodeSource, preyFor, threatNear } from "./tasks.js";
import { firstName, levelName, nameOf, needName, t, timeName } from "./text.js";

const NEARBY = 14;
const AILMENTS = { fever: ["Tenés fiebre", "You have a fever"], wound: ["Tenés una herida que no deja de sangrar", "You have a wound that will not stop bleeding"], age: ["Se te están yendo las fuerzas: ya viviste mucho", "You are fading with old age"] };
const GROWN_ONLY = new Set(["build", "help_build", "defend", "propose", "vote", "found_trade", "take_trade", "farm", "cook", "teach", "heal"]);
const HEAVY_ITEMS = new Set(["wood", "stone", "meat", "fish"]);
const round = (value, digits = 1) => Math.round(value * 10 ** digits) / 10 ** digits;

export function optionsFor(sim, c) {
  if (!c?.alive) return [];
  const { language, world, stock, society } = sim;
  const options = [];
  const item = (id) => nameOf(language, "items", id);
  const small = stageOf(c) === "child";
  const add = (action, params, label, target = null) => {
    if (small && (GROWN_ONLY.has(action) || HEAVY_ITEMS.has(params.item))) return;
    if (society.forbids?.(c, { action, ...params })) return;
    options.push({ id: `o${options.length + 1}`, action, params, label, distance: target ? round(distanceTo(c, target)) : 0 });
  };
  const store = doneOf(sim, "storehouse")[0] ?? doneOf(sim, "campfire")[0];

  if (c.needs.food < 0.9 && hasFoodSource(sim, c)) add("eat", {}, t(language, "label.eat"), store);
  const home = world.buildings.get(c.homeId);
  if (c.needs.energy < 0.7 || sim.isNight) add("sleep", {}, t(language, sim.isNight ? "label.sleep" : "label.nap", { home: Boolean(home) }), home);

  for (const [id, kind] of [["wood", "tree"], ["stone", "rock"], ["berries", "berry"]]) {
    const node = nodeSource(sim, c, kind, id === "wood" ? (n) => society.mayCutTree(n) : null);
    if (node) add("gather", { item: id }, `${t(language, `label.gather.${id}`)} (${item(id)}: ${stock.get(id)})`, node);
  }
  const shore = sim.wildlife.fish >= FISH_RESERVE ? nearestShore(sim, c) : null;
  if (shore) add("gather", { item: "fish" }, `${t(language, "label.gather.fish")} (${item("fish")}: ${stock.get("fish")})`, shore);
  const prey = preyFor(sim, c);
  if (prey) add("gather", { item: "meat" }, `${t(language, "label.gather.meat")}: ${nameOf(language, "animals", prey.kind)}`, prey);

  for (const farm of doneOf(sim, "farm")) {
    const job = farmJobs(sim, farm);
    if (job) add("farm", { farm: farm.id }, `${t(language, `label.farm.${job}`)} (${farm.name})`, farm);
  }
  if (recipeFor(stock.get)) add("cook", {}, t(language, "label.cook"), doneOf(sim, "kitchen")[0] ?? doneOf(sim, "campfire")[0]);

  for (const site of sitesOf(sim)) {
    const missing = Object.entries(missingFor(sim, site)).map(([id, n]) => `${n} ${item(id)}`).join(", ");
    add("help_build", { site: site.id }, `${site.damaged ? taskText(language, "mend", { building: site.name }) : t(language, "label.help_build", { name: site.name })}${missing ? ` (- ${missing})` : ""}`, site);
  }
  if (sitesOf(sim).length < siteLimit(sim) && isAdult(c)) {
    for (const kind of BUILDING_KINDS.filter((id) => wantsMore(sim, id))) {
      const cost = Object.entries(BUILDINGS[kind].cost).map(([id, n]) => `${stock.get(id)}/${n} ${item(id)}`).join(", ");
      add("build", { kind }, `${t(language, "label.build", { name: nameOf(language, "buildings", kind) })} (${cost})`);
    }
  }

  const around = neighbours(sim, c, 26);
  for (const other of around.slice(0, 8)) {
    const name = { to: firstName(other.name) };
    if (!other.sleeping && !other.inside) add("talk", { to: other.id }, t(language, "label.talk", name), other);
    if (other.health < 0.9 || other.illness) add("heal", { to: other.id }, other.illness ? taskText(language, "tend", { name: name.to }) : t(language, "label.heal", name), other);
  }
  const gift = ["meal", "berries", "fish", "meat"].find((id) => (c.inventory[id] ?? 0) + stock.get(id) >= 1);
  if (gift) for (const other of around.slice(0, 3)) add("give", { to: other.id, item: gift, amount: 1 }, t(language, "label.give", { item: item(gift), to: firstName(other.name) }), other);
  const pupil = around.find((o) => !o.sleeping && !o.inside);
  if (pupil && c.skills[bestSkill(c)] > 0.3) add("teach", { to: pupil.id, work: bestSkill(c) }, `${t(language, "label.teach", { to: firstName(pupil.name) })} (${nameOf(language, "work", bestSkill(c))})`, pupil);

  for (const b of doneOf(sim)) {
    if (["campfire", "tavern", "garden", "market"].includes(b.kind)) add("relax", { place: b.id }, t(language, "label.relax", { place: b.name }), b);
  }
  for (const mark of world.landmarks) add("go", { place: mark.id }, t(language, "label.go", { place: nameOf(language, "landmarks", mark.id) }), mark);
  if (home) add("go", { place: home.id }, t(language, "label.go", { place: home.name }), home);
  if (sim.avatar.sees(c)) add("go", { place: "player" }, t(language, "label.follow", { to: sim.avatar.nameFor(c) }), sim.avatar);
  add("celebrate", {}, t(language, "label.celebrate"), doneOf(sim, "campfire")[0]);
  const threat = threatNear(sim, c, 26);
  add("defend", {}, t(language, "label.defend", { kind: threat ? nameOf(language, "animals", threat.kind) : null }), threat);

  for (const proposal of society.proposals) {
    if (proposal.votes[c.id]) continue;
    for (const stance of ["for", "against"]) add("vote", { proposal: proposal.id, stance }, `${t(language, "label.vote", { stance })}: ${proposal.text}`);
  }
  add("propose", { text: "", effect: null }, t(language, "label.propose"));
  add("pray", { text: "" }, t(language, "label.pray"), doneOf(sim, "shrine")[0] ?? doneOf(sim, "church")[0]);
  for (const trade of society.trades) if (trade.id !== c.tradeId) add("take_trade", { trade: trade.id }, `${t(language, "label.take_trade", { name: trade.name })} (${nameOf(language, "work", trade.work)})`);
  if (!c.tradeId) add("found_trade", { name: "", work: bestSkill(c) }, t(language, "label.found_trade", { name: "…" }));
  add("wander", {}, t(language, "label.wander"));
  return options;
}

function neighbours(sim, c, range) {
  return sim.citizens.filter((o) => o !== c && o.alive && !o.cradle && distance(o, c) <= range).sort((a, b) => distance(a, c) - distance(b, c));
}

export function placeOf(sim, c) {
  const { world, language } = sim;
  if (c.inside) return { id: c.inside, name: world.buildings.get(c.inside)?.name ?? "", distance: 0 };
  const spots = [
    ...[...world.buildings.values()].map((b) => ({ id: b.id, name: b.name, distance: distanceTo(c, b) })),
    ...world.landmarks.map((m) => ({ id: m.id, name: nameOf(language, "landmarks", m.id), distance: distance(c, m) })),
  ].sort((a, b) => a.distance - b.distance);
  return { ...spots[0], distance: round(spots[0].distance) };
}

export function shortagesOf(sim) {
  const { language, stock, economy } = sim;
  const pop = sim.living().length;
  const shortages = [];
  const add = (id, text) => shortages.push({ id, text });
  const say = (es, en) => (language === "en" ? en : es);
  if (economy.foodDays < 2) add("food", say(`Comida para ${round(economy.foodDays)} días`, `Food for ${round(economy.foodDays)} days`));
  const names = (list) => list.slice(0, 3).map((o) => firstName(o.name)).join(", ");
  for (const b of sim.fate.firesNow()) add("fire", say(`¡Se quema ${b.name}!`, `${b.name} is on fire!`));
  const ill = sim.living().filter((o) => ailmentOf(o) === "fever");
  const dying = sim.living().filter((o) => ["wound", "age"].includes(ailmentOf(o)));
  if (dying.length) add("dying", say(`En cama, muy grave: ${names(dying)}`, `In bed and close to death: ${names(dying)}`));
  if (ill.length) add("illness", say(`Con fiebre: ${names(ill)}`, `Down with fever: ${names(ill)}`));
  if (!economy.heated && sim.climate.temperature < 4) add("cold", say("No queda leña y las casas están heladas", "There is no firewood and the houses are freezing"));
  const beast = nearestPredator(sim, sim.world.center.x, sim.world.center.y, 20);
  if (beast) add("beast", say(`Hay ${beastName(language, beast.kind)} cerca del pueblo`, `There is ${beastName(language, beast.kind)} near the village`));
  for (const b of sitesOf(sim)) if (b.damaged) add("repair", say(`Hay que reparar: ${b.name}`, `Needs repair: ${b.name}`));
  const beds = bedsOf(sim);
  if (beds < pop) add("beds", say(`${pop - beds} personas sin cama`, `${pop - beds} people without a bed`));
  for (const id of ["wood", "stone"]) if (stock.get(id) < 8) add(id, say(`Poca ${nameOf(language, "items", id)}: ${stock.get(id)}`, `Low on ${nameOf(language, "items", id)}: ${stock.get(id)}`));
  if (!doneOf(sim, "kitchen").length) add("kitchen", say("No hay cocina", "There is no kitchen"));
  if (sim.climate.season === "autumn") add("winter", say("Se acerca el invierno", "Winter is coming"));
  if (economy.wish) add("wish", say(`Vendría bien: ${nameOf(language, "buildings", economy.wish)}`, `Would help: ${nameOf(language, "buildings", economy.wish)}`));
  return shortages;
}

const say = (language, es, en) => (language === "en" ? en : es);
const kin = (sim, ids) => ids.map((id) => sim.citizen(id)).filter(Boolean).map(({ id, name, age, alive }) => ({ id, name, age, alive }));

export function contextFor(sim, c) {
  const { language, world, society, climate, stock } = sim;
  const trade = society.trades.find((entry) => entry.id === c.tradeId) ?? null;
  const partner = sim.citizen(c.partnerId);
  const skills = WORK_KINDS.map((work) => [work, c.skills[work] ?? 0]).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const threat = nearestPredator(sim, c.x, c.y, 16);
  const sees = sim.avatar.sees(c);
  return {
    self: {
      id: c.id, name: c.name, age: c.age, trait: c.trait, bio: c.bio, goal: c.goal, health: round(c.health, 2), mood: round(c.mood, 2), moodWord: levelName(language, "moods", c.mood),
      trade: trade && { id: trade.id, name: trade.name, work: trade.work },
      skills: skills.map(([work, level]) => ({ work, name: nameOf(language, "work", work), level: round(level, 2) })),
      home: world.buildings.get(c.homeId)?.name ?? null,
      partner: partner ? { id: partner.id, name: partner.name, alive: partner.alive } : null,
      carrying: { ...c.inventory },
      task: c.task && { action: c.task.action, label: c.task.label, source: c.task.source },
      thought: c.thought, stage: stageOf(c), married: Boolean(c.married),
      arc: c.arc && { kind: c.arc.kind, goal: c.arc.goal, next: arcText(language, c.arc, "next"), with: c.arc.with ?? null, withName: c.arc.withName ?? null, progress: round(c.arc.progress, 2) },
      feelings: feelingsNow(sim, c).slice(0, 5).map(({ text, amount }) => ({ text, amount })),
      illness: c.illness && { kind: ailmentOf(c), text: AILMENTS[ailmentOf(c)][language === "en" ? 1 : 0], severity: round(c.illness.severity, 2), cared: c.illness.care > 0 },
      family: { parents: kin(sim, c.parents ?? []), children: kin(sim, sim.citizens.filter((o) => o.parents?.includes(c.id)).map((o) => o.id)) },
    },
    needs: Object.fromEntries(Object.entries(c.needs).map(([need, value]) => [need, { value: round(value, 2), text: needName(language, need, value) }])),
    place: placeOf(sim, c),
    time: { day: sim.day, hour: round(sim.hour), text: timeName(language, sim.hour), night: sim.isNight },
    weather: { id: climate.weather, text: nameOf(language, "weather", climate.weather), season: climate.season, seasonText: nameOf(language, "seasons", climate.season), temperature: Math.round(climate.temperature) },
    nearby: neighbours(sim, c, NEARBY).slice(0, 8).map((other) => {
      const relation = c.relations[other.id];
      return {
        id: other.id, name: other.name, trait: other.trait, distance: round(distance(c, other)), doing: other.sleeping ? "sleep" : other.task?.label ?? "idle", mood: levelName(language, "moods", other.mood),
        affinity: round(relation?.affinity ?? 0, 2), bond: relation?.bond ?? null, bondText: relation?.bond ? nameOf(language, "bonds", relation.bond) : null, note: relation?.note ?? "", met: Boolean(relation), asleep: other.sleeping,
      };
    }),
    village: {
      population: sim.living().length, stock: Object.fromEntries(ITEM_IDS.map((id) => [id, Math.floor(stock.get(id))])), foodDays: round(sim.economy.foodDays), beds: bedsOf(sim),
      buildings: doneOf(sim).map((b) => ({ id: b.id, kind: b.kind, name: b.name })),
      sites: sitesOf(sim).map((b) => ({ id: b.id, kind: b.kind, name: b.name, missing: missingFor(sim, b), progress: round(b.laborDone / b.labor, 2) })),
      shortages: shortagesOf(sim),
      dead: sim.graves.map((grave) => grave.name),
      recent: recentTales(sim, 8),
    },
    laws: society.laws.map(({ id, text, effect }) => ({ id, text, effect })),
    proposals: society.proposals.map((p) => ({ id: p.id, text: p.text, effect: p.effect, by: p.byName, myVote: p.votes[c.id] ?? null })),
    trades: society.trades.map(({ id, name, work }) => ({ id, name, work })),
    conversation: conversationOf(sim, c),
    danger: threat && { kind: threat.kind, name: nameOf(language, "animals", threat.kind), distance: round(distance(c, threat)), deadly: ANIMAL_KINDS[threat.kind].hp >= 5 },
    avatar: sees || c.playerTalk
      ? { visible: sees, form: sim.avatar.active ? sim.avatar.form : null, name: sim.avatar.nameFor(c), distance: sim.avatar.active ? round(distance(c, sim.avatar)) : null, act: sim.avatar.acting, voice: c.playerTalk?.voice ?? false, said: c.playerTalk && !c.playerTalk.answered ? c.playerTalk.text : null }
      : null,
    belief: { ...c.belief, faith: round(c.belief.faith, 2), fear: round(c.belief.fear, 2) },
    lastFailure: c.lastFailure && sim.time - c.lastFailure.t < 300 ? { action: c.lastFailure.action, label: c.lastFailure.label, reason: c.lastFailure.reason } : null,
    memories: recall(c),
  };
}

function conversationOf(sim, c) {
  if (!c.conversation) return null;
  if (c.conversation.with === "player") return { with: "player", withName: sim.avatar.nameFor(c), myTurn: !c.playerTalk?.answered, turns: c.playerTalk?.text ? [{ from: "player", text: c.playerTalk.text }] : [] };
  const talk = sim.conversations.get(c.conversation.id);
  const other = sim.citizen(c.conversation.with);
  return { id: c.conversation.id, with: c.conversation.with, withName: other?.name ?? "", topic: talk?.topic ?? null, myTurn: c.conversation.turn === c.id, turns: (talk?.turns ?? []).map(({ from, text, tone }) => ({ from, text, tone })) };
}

function recall(c) {
  const recent = c.memories.slice(-8);
  const weighty = c.memories.filter((m) => !recent.includes(m)).sort((a, b) => b.weight - a.weight).slice(0, 8);
  return [...weighty, ...recent].sort((a, b) => a.t - b.t).map(({ day, text, weight }) => ({ day, text, weight: Math.round(weight * 100) / 100 }));
}
