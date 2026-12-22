import { ANIMAL_KINDS, BUILDINGS, NODE_KINDS } from "../shared/content.js";
import { NAMES } from "../sim/text.js";
import { animalLabel, buildingLabel, buildingsLabel, nodesLabel, whoIs } from "./describe.js";
import { buildingCentre, livingCitizens, resolveCitizens } from "./resolve.js";
import { WHOEVER } from "./vigil.js";

function drowns(sim, action) {
  const spots = Array.isArray(action.points) && action.points.length ? action.points : [action];
  if (spots.some((p) => !Number.isFinite(Number(p.x ?? NaN)))) return true;
  const reach = (action.radius ?? 3) + 1.5;
  const inside = (q) => spots.some((p) => Math.hypot(q.x - p.x, q.y - p.y) < reach);
  return livingCitizens(sim).some(inside) || [...sim.world.buildings.values()].some((b) => inside(buildingCentre(b)));
}

function sinks(sim, { x, y, radius = 3, amount = 1.1, points }) {
  const spots = Array.isArray(points) && points.length ? points : [{ x, y }];
  const reach = Math.max(1, radius + 0.7);
  return [...sim.world.buildings.values()].some((b) => {
    const centre = buildingCentre(b);
    const near = Math.min(1, Math.max(0, 1 - Math.min(...spots.map((p) => Math.hypot(centre.x - p.x, centre.y - p.y))) / reach));
    return sim.world.heightAt(centre.x, centre.y) - amount * near * near * (3 - 2 * near) <= 0.02;
  });
}

export function isGrave(sim, action) {
  switch (action.power) {
    case "kill": case "destroy": case "lightning": case "meteor": return true;
    case "spawn_animal": return Boolean(ANIMAL_KINDS[action.species]?.predator);
    case "terraform": return (action.mode === "water" && drowns(sim, action)) || (action.mode === "lower" && sinks(sim, action));
    case "bond": return action.fight === true || (action.amount ?? 1) < 0;
    case "need": case "stock": case "give": return (action.amount ?? 1) < 0;
    default: return false;
  }
}

const join = (list, en) => (list.length < 2 ? list[0] ?? "" : `${list.slice(0, -1).join(", ")} ${en ? "and" : "y"} ${list.at(-1)}`);

export function foretell(sim, actions, language = sim.language) {
  const en = language === "en";
  const say = (es, english) => (en ? english : es);
  const grave = actions.filter((action) => isGrave(sim, action));
  const of = (power) => grave.filter((action) => action.power === power);
  const alive = livingCitizens(sim);
  const crowd = (refs) => {
    const list = [...new Set(refs.flatMap((ref) => resolveCitizens(sim, ref)))].filter((c) => c.alive);
    if (list.length > 1 && list.length === alive.length) return say(`todos (${list.length} personas)`, `everyone (${list.length} people)`);
    return list.length > 4 ? say(`${list.length} personas`, `${list.length} people`) : join(list.map((c) => c.name.split(" ")[0]), en) || whoIs(sim, null, language);
  };
  const lines = [];

  if (of("kill").length) lines.push(say(`mataría a ${crowd(of("kill").map((a) => a.citizen))}`, `would kill ${crowd(of("kill").map((a) => a.citizen))}`));
  const { buildings } = sim.world;
  for (const fire of [false, true]) {
    const doomed = of("destroy").filter((a) => (a.fire === true) === fire);
    const all = doomed.find((a) => a.target === "all_buildings");
    const named = [...new Set(doomed.map((a) => a.target ?? a.building))].filter((id) => buildings.has(id)).map((id) => buildings.get(id));
    const kinds = all ? [] : doomed.filter((a) => Object.hasOwn(BUILDINGS, a.target)).map((a) => {
      const standing = [...buildings.values()].filter((b) => b.kind === a.target && ![a.except ?? []].flat().includes(b.id)).length;
      const most = a.count === "all" || a.except?.length ? standing : Number(a.count) || 1;
      return buildingsLabel(a.target, Math.min(standing, most), language);
    }).filter((label) => !label.startsWith("0 "));
    const count = all ? buildings.size - [all.except ?? []].flat().length : named.length;
    const what = join([...(count > 2 ? [say(`${count} edificios`, `${count} buildings`)] : all && !named.length ? [say(`${count} edificio${count === 1 ? "" : "s"}`, `${count} building${count === 1 ? "" : "s"}`)] : named.map((b) => buildingLabel(b.kind, language, b.name).replace(/^(?:El|La|Los|Las|The) /, (article) => article.toLowerCase()))), ...kinds], en);
    if (count || kinds.length) lines.push(fire ? say(`prendería fuego a ${what}`, `would set fire to ${what}`) : say(`destruiría ${what}`, `would destroy ${what}`));
  }
  for (const { target, count: asked, except } of of("destroy").filter((a) => a.target !== "all_buildings" && !Object.hasOwn(BUILDINGS, a.target ?? "") && !buildings.has(a.target ?? a.building))) {
    if (target === WHOEVER || target === "beast") {
      lines.push(target === "beast" ? say("borraría a la fiera que aparezca", "would erase the beast that shows up") : say("borraría a quien aparezca", "would erase whoever shows up"));
      continue;
    }
    const count = Number(asked) || undefined;
    if (Object.hasOwn(NODE_KINDS, target ?? "") || sim.world.nodes.has(target)) {
      const plant = sim.world.nodes.get(target)?.kind ?? target;
      lines.push(say(`borraría ${nodesLabel(plant, sim.world.nodes.has(target) ? 1 : count, "es")}`, `would erase ${nodesLabel(plant, sim.world.nodes.has(target) ? 1 : count, "en")}`));
      continue;
    }
    const kind = ANIMAL_KINDS[target] || target === "fish" ? target : sim.wildlife.animals.find((a) => a.id === target)?.kind;
    const n = count ?? (kind && kind === target ? (kind === "fish" ? Math.round(sim.wildlife.fish) : sim.wildlife.animals.filter((a) => a.kind === kind && ![except ?? []].flat().includes(a.id)).length) : 1);
    if (kind && n === 0) continue;
    lines.push(kind ? say(`borraría ${animalLabel(kind, n, "es")}`, `would erase ${animalLabel(kind, n, "en")}`) : say("arrasaría con lo que crece ahí", "would wipe out what grows there"));
  }
  const bolts = of("lightning");
  const struck = bolts.filter((a) => a.citizen).map((a) => a.citizen);
  if (bolts.length) lines.push(struck.length ? say(`le tiraría un rayo a ${crowd(struck)}`, `would strike ${crowd(struck)} with lightning`) : bolts.length > 1 ? say(`tiraría ${bolts.length} rayos`, `would hurl ${bolts.length} lightning bolts`) : say("tiraría un rayo", "would hurl a lightning bolt"));
  if (of("meteor").length) lines.push(of("meteor").length > 1 ? say(`haría caer ${of("meteor").length} meteoritos`, `would bring down ${of("meteor").length} meteors`) : say("haría caer un meteorito", "would bring down a meteor"));
  if (of("terraform").some((a) => a.mode === "lower")) lines.push(say("hundiría un lugar con casas", "would sink a place with houses"));
  if (of("terraform").some((a) => a.mode === "water")) lines.push(say("inundaría un lugar donde hay gente o casas", "would flood a place with people or houses"));
  for (const { species, count = 1 } of of("spawn_animal")) lines.push(say(`soltaría ${animalLabel(species, count, "es")}`, `would release ${animalLabel(species, count, "en")}`));
  for (const { a, b, fight } of of("bond")) {
    const both = a === "all" || b === "all" ? say("todo el pueblo", "the whole village") : join([whoIs(sim, a, language), whoIs(sim, b, language)], en);
    lines.push(fight ? say(`haría pelear a ${both}`, `would make ${both} fight`) : a === "all" || b === "all" ? say("sembraría rencor en todo el pueblo", "would sow bitterness in the whole village") : say(`sembraría rencor entre ${both}`, `would sow bitterness between ${both}`));
  }
  const fever = of("need").filter((a) => a.need === "health");
  const drained = of("need").filter((a) => a.need !== "health");
  if (fever.length) lines.push(say(`le daría fiebre a ${crowd(fever.map((a) => a.citizen))}`, `would give a fever to ${crowd(fever.map((a) => a.citizen))}`));
  if (drained.length) lines.push(say(`haría sufrir a ${crowd(drained.map((a) => a.citizen))}`, `would make ${crowd(drained.map((a) => a.citizen))} suffer`));
  const items = [...of("stock"), ...of("give")];
  if (items.length) {
    const names = [...new Set(items.map((a) => NAMES[en ? "en" : "es"].items[a.item] ?? a.item))];
    lines.push(of("stock").length ? say(`sacaría ${join(names, false)} del almacén`, `would take ${join(names, true)} from the storehouse`) : say(`le quitaría ${join(names, false)} a ${crowd(of("give").map((a) => a.citizen))}`, `would take ${join(names, true)} from ${crowd(of("give").map((a) => a.citizen))}`));
  }
  return join([...new Set(lines)], en);
}

export function warningFor(sim, { actions = [], later = [], ask = null }, language = sim.language) {
  const en = language === "en";
  const now = foretell(sim, actions, language);
  const then = later.map((entry) => ({ entry, what: foretell(sim, entry.actions ?? entry.foreseen ?? [], language) })).filter(({ what }) => what).map(({ entry, what }) => `${entry.condition.toLowerCase()}, ${what}`).join("; ");
  if (!now && !then) return null;
  const last = ask ?? (en ? "Shall I do it?" : "¿Lo hago?");
  if (!then) return en ? `This ${now}. ${last}` : `Esto ${now}. ${last}`;
  return en ? `${now ? `This ${now}. And it` : "This"} would stay waiting: ${then}. ${last}` : `${now ? `Esto ${now}. Y quedaría` : "Esto quedaría"} pendiente: ${then}. ${last}`;
}

const YES = /^[\s¡]*(?:(?:s[ií]+|dale|obvio|claro|yes|ok)[\s,]+){0,3}(?:s[ií]+|quiero|por favor|por supuesto|please|dale(?: que va| nom[aá]s)?|de una|mandale|metele|de acuerdo|of course|absolutely|hacelo|hazlo|confirmo|confirmar|adelante|(?:mat|quem|destru|tir|borr|elimin|fulmin|hund|sac)[aeiáéí]l[oa]s?(?: a tod[oa]s)?|ok(?:ay)?|obvio|claro|yes|yep|sure|do it|go ahead|confirm)[\s!.,]*$/i;
const NO = /^[\s¡]*(?:no+|no,? (?:gracias|dejá|deja|pará|para)|nah|dejá|deja|pará|cancelar|cancelá|cancela|mejor no|nope|cancel|stop|don'?t|never ?mind)[\s!.,]*$/i;
export const readConsent = (text) => (YES.test(text) ? "confirm" : NO.test(text) ? "decline" : null);
