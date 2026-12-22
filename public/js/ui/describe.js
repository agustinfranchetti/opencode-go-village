import { and, capitalize, DICTIONARIES, formatClock, getLanguage, has, t, tEnum, tParts } from "../i18n.js";
import { h } from "./dom.js";

export const mindName = (modelId, name) => (String(modelId).startsWith("mock:") ? t("minds.local") : name || modelId || "?");

const HARMFUL = new Set(["lightning", "meteor", "kill", "destroy"]);
const ERRANDS = new Set(["give", "need", "heal", "stock", "plant", "whisper", "finish_building", "command", "move", "persona", "bond"]);
export const isErrand = (e) => e.type === "power" && e.by !== "player" && ERRANDS.has(e.power);

export const FILTERS = {
  all: null,
  voices: ["say", "playerSay", "thought", "prayer", "rival"],
  life: ["tale", "arrived", "died", "revived", "bond"],
  works: ["site", "built", "destroyed", "trade", "gift"],
  law: ["proposal", "law", "rejected", "repealed"],
  divine: ["power", "prayer", "rival", "sighting", "avatar", "revived"],
  danger: ["attack", "killed", "died", "destroyed", "mind"],
};
export const FEED_TYPES = new Set([
  "say", "playerSay", "thought", "goal", "site", "built", "destroyed", "trade", "proposal", "law", "rejected", "repealed", "prayer", "power",
  "rival", "attack", "killed", "died", "revived", "arrived", "bond", "weather", "season", "day", "gift", "mind", "avatar", "sighting",
]);
const UNSAID = new Set(["task", "taskDone", "react", "vote", "ate", "gathered", "avatarAct", "thunder"]);

const ICONS = {
  say: "talk", playerSay: "talk", thought: "whisper", goal: "next", site: "build", built: "build", destroyed: "destroy", trade: "gear", proposal: "word", law: "law", rejected: "repeal",
  repealed: "repeal", prayer: "kneel", power: "bless", rival: "rival", attack: "wrath", killed: "wrath", died: "kill", revived: "revive", arrived: "people", bond: "bond", weather: "weather",
  season: "season", day: "sun", gift: "give", mind: "minds", avatar: "descend", sighting: "eyes",
};

const TALE_ICONS = {
  fire: "flame", fireSpread: "flame", fireOut: "flame", fireLost: "flame", stormComing: "weather", stormDamage: "weather", hail: "weather", snowRoof: "weather", bolt: "lightning", fever: "fever", feverSpread: "fever",
  recovered: "heal", feverOver: "heal", accident: "heal", wolvesNear: "wrath", bearNear: "wrath", blight: "meal", rats: "meal", theft: "meal", hungry: "meal", lean: "meal", noWood: "wood", thaw: "sun", shoal: "meal", herd: "eyes",
  bounty: "meal", quarrel: "wrath", envy: "eyes", jealousy: "bond", reconciled: "bond", wedding: "bond", parted: "bond", expecting: "cradle", birth: "cradle", foundling: "cradle", steps: "cradle", grown: "people", orphan: "cradle",
  frail: "moon", fading: "moon", meteor: "meteor", giant: "eyes", glow: "bless", funeral: "kill", stranger: "people", arcDone: "check", arcLost: "next", answered: "kneel", unanswered: "kneel", causeway: "build", storyNight: "book",
};

export const taleText = (e) => e.texts?.[getLanguage()] ?? e.text ?? "";

export function thing(kind, name) {
  const generic = has(`saga.the.${kind}`) ? t(`saga.the.${kind}`) : tEnum("building", kind, name).toLowerCase();
  const plain = name?.toLowerCase();
  if (!name || Object.values(DICTIONARIES).some((words) => [words[`building.${kind}`], words[`saga.the.${kind}`]].some((word) => word?.toLowerCase() === plain))) return generic;
  if (/^(el|la|los|las|the)\s/i.test(name)) return name[0].toLowerCase() + name.slice(1);
  const bare = tEnum("building", kind, "").toLowerCase();
  return bare && plain.startsWith(bare) ? `${generic}${name.slice(bare.length)}` : `${generic} ${name}`;
}

export function createDescriber({ state, onPerson }) {
  const person = (id, fallback) => {
    if (id === "player") return t("ev.god");
    const name = state.nameOf(id, fallback) ?? fallback;
    if (!name) return id === "rival" && state.rival?.name ? state.rival.name : t("ev.someone");
    if (!state.citizens.has(id)) return h("strong", {}, name);
    return h("button.name", { type: "button", onclick: () => onPerson(id) }, name);
  };
  const item = (id) => tEnum("item", id);
  const buildingName = (kind, name) => capitalize(name || tEnum("building", kind));
  const animal = (kind) => tEnum("animal", kind);
  const names = (ids = []) => {
    const list = ids.map((id) => state.nameOf(id)).filter(Boolean);
    if (list.length > 4 && list.length >= state.living().length - 1) return t("deed.everyone");
    if (list.length > 3) return `${list.slice(0, 3).join(", ")} ${t("deed.and")} ${t("deed.more", { n: list.length - 3 })}`;
    return list.length > 1 ? `${list.slice(0, -1).join(", ")} ${and(list.at(-1))} ${list.at(-1)}` : list[0] ?? "";
  };
  const targetNames = (params, affected) => names(affected) || state.nameOf(params?.citizen) || (params?.citizen === "all" ? t("deed.everyone") : params?.names?.join(", ") || t("ev.someone"));

  function aftermath(result) {
    const lost = (result.destroyed ?? result.lostBuildings)?.length || (result.damage === "destroyed" ? 1 : 0);
    const hurt = result.damaged?.length || (result.damage && result.damage !== "destroyed" ? 1 : 0);
    return [lost && t(lost > 1 ? "deed.lost.many" : "deed.lost", { n: lost }), hurt && t(hurt > 1 ? "deed.hurt.many" : "deed.hurt", { n: hurt })].filter(Boolean).map((text) => `, ${text}`).join("");
  }

  function deed(power, params = {}, result = {}) {
    const affected = result.affected ?? [];
    switch (power) {
      case "spawn_villager": return t("deed.spawn_villager", { name: (params.names ?? [params.name]).filter(Boolean).join(", ") });
      case "spawn_animal": return t("deed.spawn_animal", { count: params.count, what: tEnum("animal", params.count === 1 ? params.species : `${params.species}.many`).toLowerCase() });
      case "plant": return t("deed.plant", { count: params.count, what: tEnum("node", params.count === 1 ? params.node : `${params.node}.many`).toLowerCase() });
      case "terraform": return t(`deed.terraform.${params.mode}`) + aftermath(result);
      case "build": return t(result.relocated ? "deed.build.moved" : "deed.build", { what: thing(params.kind, params.name) });
      case "finish_building": return t("deed.finish_building", { what: params.kind ? thing(params.kind, params.name) : `${params.count ?? ""}` });
      case "destroy": {
        const what = params.kind ? thing(params.kind, params.name) : has(`node.${params.target}`) ? t(`node.${params.target}`) : has(`animal.${params.target}`) ? animal(params.target) : t("deed.destroy.some");
        return t("deed.destroy", { what });
      }
      case "lightning": return (result.hitCitizens?.length ? t("deed.lightning.hit", { names: names(result.hitCitizens) }) : t("deed.lightning")) + aftermath(result);
      case "meteor": return (result.killed?.length ? t("deed.meteor.hit", { names: names(result.killed) }) : t("deed.meteor")) + aftermath(result);
      case "weather": return t("deed.weather", { what: tEnum("weather", params.weather).toLowerCase(), hours: params.hours });
      case "time": return t("deed.time", { hour: formatClock(params.hour) });
      case "season": return t("deed.season", { what: tEnum("season", params.season).toLowerCase() });
      case "stock": return t("deed.stock", { amount: params.amount, what: item(params.item) });
      case "give": return t("deed.give", { amount: params.amount, what: item(params.item), names: targetNames(params, affected) });
      case "need": return t(params.amount < 0 ? "deed.need.less" : params.need === "all" ? "deed.need.all" : "deed.need", { what: tEnum("need", params.need).toLowerCase(), names: targetNames(params, affected) });
      case "bond": return t("deed.bond", { names: names([params.a, params.b].filter(Boolean)) || targetNames(params, affected) });
      case "law": case "repeal": case "omen": return t(`deed.${power}`, { text: params.text ?? "" });
      case "heal": case "kill": case "revive": case "move": case "whisper": case "command": case "persona":
        return t(power === "kill" && affected.length > 1 ? "deed.kill.many" : `deed.${power}`, { names: targetNames(params, affected) });
      default: return tEnum("power", power);
    }
  }

  function failure(result) {
    if (["impossible", "refused"].includes(result?.error) && result.reason) return capitalize(result.reason);
    const key = `fail.${result?.error}`;
    return has(key) ? t(key) : t("fail.other");
  }

  function linked(text) {
    const people = [...state.citizens.values()].filter((c) => text.includes(c.name)).sort((a, b) => b.name.length - a.name.length);
    if (!people.length) return [text];
    const pattern = new RegExp(`(?<!\\p{L})(${people.map((c) => c.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?!\\p{L})`, "u");
    return text.split(pattern).filter(Boolean).map((piece) => {
      const c = people.find((other) => other.name === piece);
      return c ? person(c.id) : piece;
    });
  }

  function parts(e) {
    const from = () => person(e.from, e.fromName);
    const to = () => person(e.to, e.toName);
    const by = () => person(e.by, e.byName);
    switch (e.type) {
      case "say":
        if (e.to === "player") return tParts("ev.sayPlayer", { from: from(), text: e.text });
        return e.to ? tParts("ev.say", { from: from(), to: to(), text: e.text }) : tParts("ev.sayAloud", { from: from(), text: e.text });
      case "playerSay": return tParts("ev.playerSay", { to: to(), text: e.text });
      case "thought": case "goal": case "prayer": return tParts(`ev.${e.type}`, { from: from(), text: e.text });
      case "site": return tParts("ev.site", { by: by(), name: thing(e.kind, e.name) });
      case "built": case "destroyed": return tParts(`ev.${e.type}`, { name: capitalize(thing(e.kind, e.name)) });
      case "trade": return tParts(e.founded ? "ev.founded" : "ev.trade", { from: from(), name: e.name });
      case "proposal": return tParts("ev.proposal", { by: by(), text: e.text });
      case "law": case "rejected": case "repealed": return tParts(`ev.${e.type}`, { text: e.text });
      case "power": {
        const what = deed(e.power, e.params, e);
        return e.by === "player" ? tParts("ev.power", { what }) : tParts("ev.powerRival", { by: h("strong", {}, e.byName || t("rival.title")), what });
      }
      case "rival": return tParts("ev.rival", { text: e.text });
      case "attack": return tParts("ev.attack", { kind: animal(e.kind), target: state.citizens.has(e.target) ? person(e.target, e.targetName) : e.targetName || animal(e.target) || t("ev.someone") });
      case "killed": return e.by && e.by !== "player" && e.by !== "rival" ? tParts("ev.killed", { by: state.citizens.has(e.by) || e.byName ? by() : animal(e.by), kind: animal(e.kind) }) : tParts("ev.killedAlone", { kind: animal(e.kind) });
      case "died": return tParts("ev.died", { from: from(), cause: tEnum("cause", e.cause, "") === e.cause ? "" : tEnum("cause", e.cause, "") });
      case "revived": case "arrived": case "sighting": return tParts(`ev.${e.type}`, { from: from() });
      case "bond": return tParts("ev.bond", { a: person(e.a, e.aName), b: person(e.b, e.bName), what: tEnum("bond.kind", e.kind) });
      case "weather": return tParts("ev.weather", { what: tEnum("weather", e.weather).toLowerCase() });
      case "season": return [t(`ev.season.${e.season}`)];
      case "day": return tParts("ev.day", { day: e.day });
      case "gift": return tParts("ev.gift", { from: from(), to: to(), amount: Math.round(e.amount * 10) / 10, item: item(e.item) });
      case "mind": return tParts(/^(ok|up|recovered)$/.test(e.state) ? "ev.mindUp" : "ev.mindDown", { model: e.modelName || e.name || String(e.modelId).split(":").pop() });
      case "avatar": return [t(e.state === "leave" ? "ev.avatarLeave" : "ev.avatarEnter")];
      case "tale": return linked(taleText(e));
      default: return e.text ? (e.fromName && !e.text.includes(e.fromName) ? [from(), `: ${e.text}`] : linked(e.text)) : [];
    }
  }

  const isKnown = (e) => FEED_TYPES.has(e.type) || (!UNSAID.has(e.type) && Boolean(e.text));

  return {
    parts, person, linked, deed, failure, names, buildingName,
    icon: (e) => (e.type === "tale" ? TALE_ICONS[e.kind] ?? "book" : e.type === "power" && HARMFUL.has(e.power) ? "wrath" : ICONS[e.type] ?? "light"),
    tone(e) {
      if (e.type === "tale") return e.tone;
      if (["died", "attack", "destroyed"].includes(e.type) || (e.type === "power" && HARMFUL.has(e.power))) return "blood";
      if (["power", "prayer", "revived", "sighting", "avatar"].includes(e.type)) return "gold";
      if (e.type === "rival") return "rival";
      if (["law", "proposal", "repealed", "rejected"].includes(e.type)) return "lapis";
      return "plain";
    },
    inFeed: (e) => isKnown(e) && !(e.type === "sighting" && e.first === false) && !(e.type === "power" && !e.ok) && !isErrand(e),
    taskLabel(citizen) {
      if (citizen.alive === false) return t("action.dead");
      const label = citizen.task?.label;
      return label ? capitalize(label) : tEnum("action", citizen.task?.action ?? citizen.action ?? "idle", t("action.idle"));
    },
    mood: (value) => t(`mood.${Math.min(4, Math.max(0, Math.floor((value ?? 0.5) * 5)))}`),
  };
}
