import { DAY_SECONDS, WORK_KINDS, BUILDINGS } from "../../shared/content.js";
import { cleanText, isLawEffect, lawMeaning, lawText, repealText, selfInterest, similarText } from "./laws.js";

const MAX_OPEN = 5;
const MAX_LAWS = 14;
const MAX_HISTORY = 200;
const PROPOSER_REST = DAY_SECONDS / 3;
const REJECTION_MEMORY = DAY_SECONDS;
const FESTIVAL_EVERY = 4;
const MAX_POPULATION = 16;
const DAY_BUSINESS = new Set(["gather", "farm", "cook", "build", "help_build", "go", "celebrate", "wander", "teach"]);
const FOOD_PER_HEAD_PER_DAY = 1.2;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const refuse = (reason, extra) => ({ ok: false, reason, ...extra });

export function createSociety(sim) {
  const proposals = [];
  const laws = [];
  const history = [];
  const trades = [];
  let sequence = 0;
  let revision = 0;
  let lastProposalAt = {};
  let newcomerWait = DAY_SECONDS * 0.6;
  let forestWait = 0;

  const say = (es, en) => (sim.language === "en" ? en : es);
  const nextId = (prefix) => `${prefix}${++sequence}`;
  const living = () => sim.citizens.filter((citizen) => citizen.alive !== false);
  const nameOf = (id) => sim.citizens.find((citizen) => citizen.id === id)?.name ?? null;
  const tradeOf = (citizen) => trades.find((trade) => trade.id === citizen?.tradeId) ?? null;
  const lawWith = (effect) => laws.find((law) => law.effect === effect);
  const hasLaw = (effect) => laws.some((law) => law.effect === effect);
  const recall = (citizen, text, weight) => sim.remember?.(citizen, text, weight);

  function record(entry) {
    history.push({ id: nextId("h"), t: sim.time, day: sim.day, ...entry });
    if (history.length > MAX_HISTORY) history.splice(0, history.length - MAX_HISTORY);
    revision++;
  }

  function tally(proposal) {
    const voters = living();
    let inFavour = 0;
    let against = 0;
    for (const { id } of voters) {
      if (proposal.votes[id] === "for") inFavour++;
      else if (proposal.votes[id] === "against") against++;
    }
    return { for: inFavour, against, pending: voters.length - inFavour - against, eligible: voters.length, needed: Math.floor(voters.length / 2) + 1 };
  }

  function votersByName(proposal) {
    const roll = { for: [], against: [] };
    for (const [id, stance] of Object.entries(proposal.votes)) roll[stance].push(proposal.voterNames[id] ?? nameOf(id) ?? id);
    return roll;
  }

  function close(proposal) {
    const index = proposals.indexOf(proposal);
    if (index >= 0) proposals.splice(index, 1);
    revision++;
  }

  function rememberOutcome(proposal, passed) {
    for (const citizen of living()) {
      const stance = proposal.votes[citizen.id];
      if (!stance) continue;
      const mine = proposal.by === citizen.id;
      const text = passed
        ? say(`${mine ? "Mi propuesta" : `La propuesta de ${proposal.byName}`} ahora es ley: ${proposal.text}`, `${mine ? "My proposal" : `${proposal.byName}'s proposal`} is now law: ${proposal.text}`)
        : say(`${mine ? "Rechazaron mi propuesta" : `Se rechazó la propuesta de ${proposal.byName}`}: ${proposal.text}`, `${mine ? "They turned down my proposal" : `${proposal.byName}'s proposal was turned down`}: ${proposal.text}`);
      recall(citizen, text, mine ? 0.8 : 0.4);
    }
  }

  function addLaw({ text, effect, by, byName, votes }) {
    const law = { id: nextId("l"), text, effect: effect ?? null, by, byName, enactedAt: sim.time, day: sim.day };
    if (effect === "festival") law.firstFeast = sim.day + (sim.hour < 20 ? 0 : 1);
    laws.push(law);
    record({ type: "law", text, effect: law.effect, by, byName, votes });
    sim.emit("law", { id: law.id, text, effect: law.effect, by, byName });
    return law;
  }

  function dropLaw(law, by, votes) {
    laws.splice(laws.indexOf(law), 1);
    record({ type: "repealed", text: law.text, effect: law.effect, by, byName: nameOf(by), votes });
    sim.emit("repealed", { id: law.id, text: law.text, effect: law.effect, by, byName: nameOf(by) });
  }

  function pass(proposal) {
    close(proposal);
    const votes = votersByName(proposal);
    rememberOutcome(proposal, true);
    if (proposal.repeals) {
      const law = laws.find((entry) => entry.id === proposal.repeals);
      if (law) dropLaw(law, proposal.by, votes);
      return;
    }
    addLaw({ ...proposal, votes });
  }

  function reject(proposal, why) {
    close(proposal);
    rememberOutcome(proposal, false);
    record({ type: "rejected", text: proposal.text, effect: proposal.effect, repeals: proposal.repeals, by: proposal.by, byName: proposal.byName, why, votes: votersByName(proposal) });
    sim.emit("rejected", { id: proposal.id, text: proposal.text, why, by: proposal.by, byName: proposal.byName });
  }

  function resolve(proposal) {
    const { for: inFavour, against, pending, eligible } = tally(proposal);
    if (eligible && inFavour > against + pending) return pass(proposal);
    if (against >= inFavour + pending) return reject(proposal, "outvoted");
    if (sim.time - proposal.createdAt < DAY_SECONDS) return;
    const quorum = Math.ceil(eligible / 3);
    if (inFavour + against < quorum) return reject(proposal, "ignored");
    return inFavour > against ? pass(proposal) : reject(proposal, "outvoted");
  }

  function parseEffect(effect) {
    if (isLawEffect(effect)) return { effect, repeals: null };
    if (typeof effect === "string" && effect.startsWith("repeal:")) {
      const key = effect.slice(7).trim();
      const law = laws.find((entry) => entry.id === key || (entry.effect && entry.effect === key));
      return law ? { effect: null, repeals: law.id, law } : { missing: true };
    }
    return { effect: null, repeals: null };
  }

  function findDuplicate(text, effect, repeals) {
    const sameAs = (entry) => {
      if (repeals || entry.repeals) return Boolean(repeals) && entry.repeals === repeals;
      if (effect && entry.effect) return effect === entry.effect;
      return similarText(text, entry.text);
    };
    const open = proposals.find(sameAs);
    if (open) return { kind: "open", entry: open };
    if (!repeals) {
      const law = laws.find(sameAs);
      if (law) return { kind: "law", entry: law };
    }
    const lost = history.find((entry) => entry.type === "rejected" && sim.time - entry.t < REJECTION_MEMORY && sameAs(entry));
    return lost ? { kind: "rejected", entry: lost } : null;
  }

  function propose(citizen, rawText, rawEffect = null) {
    if (!citizen || citizen.alive === false) return refuse(say("Los muertos no proponen leyes.", "The dead do not propose laws."));
    const { effect, repeals, law, missing } = parseEffect(rawEffect);
    if (law?.by === "player") return refuse(say("Esa ley la dictó un dios. No la podemos derogar.", "A god decreed that law. We cannot repeal it."));
    if (missing) return refuse(say("Esa ley no existe, no hay nada que derogar.", "That law does not exist, there is nothing to repeal."));
    const text = cleanText(rawText) || (repeals ? repealText(law.text, sim.language) : lawText(effect, sim.language));
    if (text.length < 4) return refuse(say("La propuesta está vacía.", "The proposal is empty."));

    const duplicate = findDuplicate(text, effect, repeals);
    if (duplicate) {
      const quote = duplicate.entry.text;
      const reasons = {
        open: say(`Ya se está votando algo igual: «${quote}» (${duplicate.entry.id}).`, `Something like that is already being voted: "${quote}" (${duplicate.entry.id}).`),
        law: say(`Eso ya es ley: «${quote}».`, `That is already law: "${quote}".`),
        rejected: say(`El pueblo rechazó algo igual hace poco: «${quote}».`, `The village turned down something like that recently: "${quote}".`),
      };
      return refuse(reasons[duplicate.kind], { duplicateOf: duplicate.entry.id });
    }
    if (proposals.some((entry) => entry.by === citizen.id)) return refuse(say("Ya tengo una propuesta en votación.", "I already have a proposal being voted."));
    if (sim.time - (lastProposalAt[citizen.id] ?? -Infinity) < PROPOSER_REST) return refuse(say("Hice una propuesta hace muy poco.", "I made a proposal very recently."));
    if (proposals.length >= MAX_OPEN) return refuse(say("Ya hay demasiadas propuestas abiertas. Primero hay que votar.", "There are too many open proposals. Voting comes first."));
    if (!repeals && laws.length >= MAX_LAWS) return refuse(say("Hay demasiadas leyes. Antes habría que derogar alguna.", "There are too many laws. One should be repealed first."));

    const proposal = {
      id: nextId("p"), text, effect, repeals, by: citizen.id, byName: citizen.name, createdAt: sim.time,
      votes: { [citizen.id]: "for" }, voterNames: { [citizen.id]: citizen.name },
    };
    proposals.push(proposal);
    lastProposalAt[citizen.id] = sim.time;
    revision++;
    sim.emit("proposal", { id: proposal.id, text, effect, repeals, by: citizen.id, byName: citizen.name });
    resolve(proposal);
    return { ok: true, proposal };
  }

  function shiftAffinity(from, to, amount) {
    const relation = from?.relations?.[to?.id];
    if (relation && Number.isFinite(relation.affinity)) relation.affinity = clamp(relation.affinity + amount, -1, 1);
  }

  function vote(citizen, id, stance) {
    if (!citizen || citizen.alive === false) return refuse(say("Los muertos no votan.", "The dead do not vote."));
    const proposal = proposals.find((entry) => entry.id === id);
    if (!proposal) return refuse(say("Esa propuesta ya no está en votación.", "That proposal is no longer being voted."));
    if (stance !== "for" && stance !== "against") return refuse(say("Hay que votar a favor o en contra.", "A vote is either for or against."));
    if (proposal.votes[citizen.id] === stance) return refuse(say("Ya voté eso.", "I already voted that way."));
    const proposer = sim.citizens.find((entry) => entry.id === proposal.by);
    if (proposer && proposer !== citizen && !proposal.votes[citizen.id]) shiftAffinity(proposer, citizen, stance === "for" ? 0.04 : -0.04);
    proposal.votes[citizen.id] = stance;
    proposal.voterNames[citizen.id] = citizen.name;
    revision++;
    sim.emit("vote", { proposal: id, from: citizen.id, fromName: citizen.name, stance });
    resolve(proposal);
    return { ok: true, stance };
  }

  function enact(rawText, rawEffect = null, by = "player") {
    const effect = isLawEffect(rawEffect) ? rawEffect : null;
    const text = cleanText(rawText) || lawText(effect, sim.language);
    if (!text) return refuse(say("La ley no dice nada.", "The law says nothing."));
    for (const proposal of proposals.filter((entry) => !entry.repeals && ((effect && entry.effect === effect) || similarText(entry.text, text)))) close(proposal);
    const standing = effect ? lawWith(effect) : laws.find((law) => similarText(law.text, text));
    if (standing) laws.splice(laws.indexOf(standing), 1);
    const law = addLaw({ text, effect: effect ?? standing?.effect ?? null, by, byName: nameOf(by) });
    for (const citizen of living()) recall(citizen, say(`Una voz del cielo dictó una ley: ${text}`, `A voice from the sky decreed a law: ${text}`), 0.7);
    return { ok: true, law };
  }

  function repeal(key, by = "player") {
    const law = laws.find((entry) => entry.id === key || (entry.effect && entry.effect === key));
    if (!law) return refuse(say("Esa ley no existe.", "That law does not exist."));
    for (const proposal of proposals.filter((entry) => entry.repeals === law.id)) close(proposal);
    dropLaw(law, by);
    return { ok: true, law };
  }

  function foodDays() {
    const mouths = Math.max(1, living().length);
    return (sim.stock?.food?.() ?? 0) / (mouths * FOOD_PER_HEAD_PER_DAY);
  }

  function freeBeds() {
    let beds = 0;
    for (const building of sim.world?.buildings?.values?.() ?? []) if (building.status === "done") beds += BUILDINGS[building.kind]?.beds ?? 0;
    return beds - living().length;
  }

  function treeShare() {
    let amount = 0;
    let most = 0;
    for (const node of sim.world?.nodes?.values?.() ?? []) {
      if (node.kind !== "tree") continue;
      amount += node.amount;
      most += node.max;
    }
    return most ? amount / most : 0;
  }

  function villageSituation() {
    const animals = sim.wildlife?.animals ?? [];
    let sites = 0;
    for (const building of sim.world?.buildings?.values?.() ?? []) if (building.status === "site") sites++;
    return {
      foodDays: foodDays(),
      freeBeds: freeBeds(),
      treeShare: treeShare(),
      sites,
      wood: sim.stock?.get?.("wood") ?? 0,
      game: animals.filter((animal) => animal.kind === "sheep" || animal.kind === "deer").length,
      attacks: sim.wildlife?.recentAttacks?.(2) ?? 0,
    };
  }

  function situationFor(citizen, village) {
    return {
      ...village,
      work: tradeOf(citizen)?.work ?? null,
      mood: citizen.mood ?? 0.5,
      hunger: 1 - (citizen.needs?.food ?? 1),
      tiredness: 1 - (citizen.needs?.energy ?? 1),
      loneliness: 1 - (citizen.needs?.social ?? 1),
    };
  }

  function opinionOf(citizen, proposalOrId, village = villageSituation()) {
    const proposal = typeof proposalOrId === "string" ? proposals.find((entry) => entry.id === proposalOrId) : proposalOrId;
    if (!proposal) return { score: 0, stance: "against", reason: "unknown_proposal" };
    if (proposal.by === citizen.id) return { score: 1, stance: "for", reason: "my_own_idea" };
    const target = proposal.repeals ? laws.find((law) => law.id === proposal.repeals) : null;
    const factors = selfInterest(citizen, target ? target.effect : proposal.effect, situationFor(citizen, village));
    if (target) for (const factor of factors) factor.weight *= -1;
    const affinity = citizen.relations?.[proposal.by]?.affinity ?? 0;
    factors.push({ weight: affinity * 0.6, reason: affinity >= 0 ? "i_like_who_proposes" : "i_distrust_who_proposes" });
    factors.push({ weight: 0.08, reason: "good_will" });
    const total = factors.reduce((sum, factor) => sum + factor.weight, 0);
    const score = clamp(total, -1, 1);
    const strongest = factors
      .filter((factor) => Math.sign(factor.weight) === Math.sign(score || 1))
      .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight))[0];
    return { score, stance: score > 0 ? "for" : "against", reason: strongest?.reason ?? "good_will" };
  }

  function openFor(citizen) {
    return proposals.filter((proposal) => !proposal.votes[citizen.id]);
  }

  function suggestVote(citizen) {
    const proposal = openFor(citizen)[0];
    if (!proposal) return null;
    const opinion = opinionOf(citizen, proposal);
    return { proposal: proposal.id, stance: opinion.stance, score: opinion.score, reason: opinion.reason };
  }

  function suggestProposal(citizen) {
    if (living().length < 3) return null;
    if (sim.time - (lastProposalAt[citizen.id] ?? -Infinity) < DAY_SECONDS || proposals.length) return null;
    const village = villageSituation();
    const people = living();
    const averageMood = people.reduce((sum, person) => sum + (person.mood ?? 0.5), 0) / people.length;
    const wanted = [
      [village.foodDays < 1.5, "ration_food"],
      [hasLaw("ration_food") && village.foodDays > 5, "repeal:ration_food"],
      [hasLaw("ban_hunting") && village.foodDays < 1, "repeal:ban_hunting"],
      [village.attacks > 0, "curfew"],
      [hasLaw("curfew") && village.attacks === 0 && sim.time - lawWith("curfew").enactedAt > DAY_SECONDS * 3, "repeal:curfew"],
      [village.game < 5, "ban_hunting"],
      [village.treeShare < 0.45, "protect_forest"],
      [averageMood < 0.5 && village.foodDays > 2, "festival"],
      [village.sites > 1, "shared_labor"],
      [village.foodDays > 4 && village.freeBeds > 0, "welcome_strangers"],
    ];
    for (const [applies, key] of wanted) {
      if (!applies || hasLaw(key)) continue;
      const { effect, repeals, law } = parseEffect(key);
      const text = repeals ? repealText(law.text, sim.language) : lawText(effect, sim.language);
      if (law?.by === "player" || findDuplicate(text, effect, repeals)) continue;
      const draft = { by: null, effect, repeals };
      if (opinionOf(citizen, draft, village).score > 0) return { text, effect: key };
    }
    return null;
  }

  function foundTrade(citizen, rawName, work) {
    if (!citizen || citizen.alive === false) return refuse(say("Los muertos no trabajan.", "The dead do not work."));
    const name = cleanText(rawName, 40);
    if (!name) return refuse(say("El oficio necesita un nombre.", "The trade needs a name."));
    if (!WORK_KINDS.includes(work)) return refuse(say(`«${work}» no es un trabajo posible. Opciones: ${WORK_KINDS.join(", ")}.`, `"${work}" is not a possible work. Options: ${WORK_KINDS.join(", ")}.`));
    const twin = trades.find((trade) => similarText(trade.name, name) || trade.name.toLowerCase() === name.toLowerCase());
    if (twin) return refuse(say(`Ese oficio ya existe: ${twin.name} (${twin.id}). Puedo sumarme.`, `That trade already exists: ${twin.name} (${twin.id}). I can join it.`), { duplicateOf: twin.id });
    const trade = { id: nextId("t"), name, work, by: citizen.id, byName: citizen.name, createdAt: sim.time, emptySince: null };
    trades.push(trade);
    citizen.tradeId = trade.id;
    record({ type: "trade", text: name, work, by: citizen.id, byName: citizen.name });
    sim.emit("trade", { from: citizen.id, fromName: citizen.name, name, work, trade: trade.id, founded: true });
    return { ok: true, trade };
  }

  function takeTrade(citizen, id) {
    if (!citizen || citizen.alive === false) return refuse(say("Los muertos no trabajan.", "The dead do not work."));
    const trade = trades.find((entry) => entry.id === id);
    if (!trade) return refuse(say("Ese oficio no existe.", "That trade does not exist."));
    if (citizen.tradeId === id) return refuse(say(`Ya me dedico a ${trade.name}.`, `I already work as ${trade.name}.`));
    citizen.tradeId = id;
    trade.emptySince = null;
    revision++;
    sim.emit("trade", { from: citizen.id, fromName: citizen.name, name: trade.name, work: trade.work, trade: id, founded: false });
    return { ok: true, trade };
  }

  const membersOf = (id) => living().filter((citizen) => citizen.tradeId === id);
  const workOf = (citizen) => tradeOf(citizen)?.work ?? null;
  const skillOf = (citizen, work) => clamp(citizen?.skills?.[work] ?? 0, 0, 1);
  const workMultiplier = (citizen, work) => (1 + 0.6 * skillOf(citizen, work)) * (workOf(citizen) === work ? 1.25 : 1);

  function practice(citizen, work, seconds) {
    if (!WORK_KINDS.includes(work) || !(seconds > 0)) return 0;
    citizen.skills ??= {};
    const skill = skillOf(citizen, work);
    const pace = workOf(citizen) === work ? 2 : 1;
    citizen.skills[work] = clamp(skill + (1 - skill) * (1 - Math.exp(-seconds * pace / (DAY_SECONDS * 2))), 0, 1);
    return citizen.skills[work];
  }

  const curfewActive = () => hasLaw("curfew") && (sim.hour >= 22 || sim.hour < 5.5) && !festivalActive();

  function festivalActive() {
    const law = lawWith("festival");
    if (!law || sim.hour < 16 || sim.hour >= 23) return false;
    const elapsed = sim.day - law.firstFeast;
    return elapsed >= 0 && elapsed % FESTIVAL_EVERY === 0;
  }

  function mayCutTree(node) {
    return !hasLaw("protect_forest") || (node?.amount ?? 0) > Math.ceil((node?.max ?? 5) * 0.4);
  }

  function forbids(citizen, action) {
    const kind = action?.action;
    if (kind === "gather" && (action.item === "meat" || action.params?.item === "meat") && hasLaw("ban_hunting")) {
      return say(`La ley prohíbe cazar: «${lawWith("ban_hunting").text}».`, `The law forbids hunting: "${lawWith("ban_hunting").text}".`);
    }
    const place = action?.place ?? action?.params?.place;
    const urgent = (citizen?.needs?.food ?? 1) < 0.25 || place === "player";
    if (curfewActive() && !urgent && DAY_BUSINESS.has(kind) && workOf(citizen) !== "guarding") {
      return say(`Hay toque de queda hasta las 5:30: «${lawWith("curfew").text}».`, `There is a curfew until 5:30: "${lawWith("curfew").text}".`);
    }
    return null;
  }

  function modifiers() {
    const rationed = hasLaw("ration_food");
    const feast = festivalActive();
    return {
      huntingBanned: hasLaw("ban_hunting"),
      ration: rationed ? 0.65 : 1,
      hunger: rationed ? 0.8 : 1,
      curfew: curfewActive(),
      festival: feast,
      labor: hasLaw("shared_labor") ? 1.3 : 1,
      forestProtected: hasLaw("protect_forest"),
      forestRegrowth: hasLaw("protect_forest") ? 2 : 1,
      strangersWelcome: hasLaw("welcome_strangers"),
      social: feast ? 2 : 1,
      mood: (feast ? 0.18 : 0) - (rationed ? 0.05 : 0) - (hasLaw("curfew") ? 0.02 : 0),
    };
  }

  function newcomerDue() {
    if (newcomerWait > 0 || sim.hour < 8 || sim.hour > 18 || !hasLaw("welcome_strangers")) return false;
    if (living().length >= MAX_POPULATION || freeBeds() < 1 || foodDays() < 1.5) return false;
    newcomerWait = DAY_SECONDS * 1.5;
    return true;
  }

  function healForest(dt) {
    forestWait += dt;
    if (forestWait < 5) return;
    const days = (forestWait / DAY_SECONDS) * (modifiers().forestRegrowth - 1);
    forestWait = 0;
    if (!days || !sim.world?.regrow) return;
    for (const node of sim.world.nodes.values()) if (node.kind === "tree") sim.world.regrow(node, days, sim.climate?.season ?? "spring");
  }

  function update(dt) {
    healForest(dt);
    for (const proposal of [...proposals]) if (proposals.includes(proposal)) resolve(proposal);
    if (hasLaw("welcome_strangers")) newcomerWait = Math.max(0, newcomerWait - dt);
    for (const trade of [...trades]) {
      if (membersOf(trade.id).length) trade.emptySince = null;
      else trade.emptySince ??= sim.time;
      if (trade.emptySince !== null && sim.time - trade.emptySince > DAY_SECONDS) {
        trades.splice(trades.indexOf(trade), 1);
        record({ type: "trade_lost", text: trade.name, work: trade.work, by: trade.by, byName: trade.byName });
      }
    }
  }

  const copy = (value) => JSON.parse(JSON.stringify(value));

  function serialize() {
    return copy({ proposals, laws, history, trades, sequence, lastProposalAt, newcomerWait });
  }

  function hydrate(saved) {
    if (!saved) return;
    const data = copy(saved);
    for (const [list, stored] of [[proposals, data.proposals], [laws, data.laws], [history, data.history], [trades, data.trades]]) {
      list.splice(0, list.length, ...(stored ?? []));
    }
    for (const proposal of proposals) proposal.voterNames ??= {};
    sequence = data.sequence ?? 0;
    lastProposalAt = data.lastProposalAt ?? {};
    newcomerWait = data.newcomerWait ?? newcomerWait;
    revision++;
  }

  function snapshot() {
    return copy({
      proposals: proposals.map((proposal) => ({ ...proposal, tally: tally(proposal), endsAt: proposal.createdAt + DAY_SECONDS })),
      laws: laws.map((law) => ({ ...law, meaning: lawMeaning(law.effect, sim.language) })),
      history: history.slice(-60),
      trades: trades.map((trade) => ({ ...trade, members: membersOf(trade.id).map((citizen) => citizen.id) })),
    });
  }

  return {
    proposals, laws, history, trades,
    get revision() {
      return revision;
    },
    propose, vote, enact, repeal, hasLaw, opinionOf, openFor, suggestVote, suggestProposal, tally,
    foundTrade, takeTrade, tradeOf, workOf, skillOf, membersOf, workMultiplier, practice,
    forbids, modifiers, curfewActive, festivalActive, mayCutTree, newcomerDue, foodDays, freeBeds,
    huntingBanned: () => hasLaw("ban_hunting"),
    rationMultiplier: () => modifiers().ration,
    hungerMultiplier: () => modifiers().hunger,
    laborMultiplier: (helpers = 1) => (hasLaw("shared_labor") ? 1.3 + 0.1 * clamp(helpers - 1, 0, 4) : 1),
    forestProtected: () => hasLaw("protect_forest"),
    forestRegrowth: () => modifiers().forestRegrowth,
    strangersWelcome: () => hasLaw("welcome_strangers"),
    socialMultiplier: () => modifiers().social,
    moodOffset: () => modifiers().mood,
    update, serialize, hydrate, snapshot,
  };
}
