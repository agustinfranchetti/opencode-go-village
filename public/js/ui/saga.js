import { and, capitalize, has, t, tEnum } from "../i18n.js";
import { isErrand, some as several, taleText, thing } from "./describe.js";

export const SAGA_TYPES = [
  "tale", "arrived", "built", "destroyed", "trade", "proposal", "law", "rejected", "repealed", "bond", "prayer", "power", "rival", "attack", "killed", "died", "revived",
  "season", "avatar", "sighting", "gift",
];

const QUIET = new Set(["say", "playerSay", "thought", "goal", "task", "taskDone", "react", "vote", "ate", "gathered", "avatarAct", "mind", "site", "day", "weather", "thunder"]);
const BLOCKS = [[6, "night"], [12, "morning"], [19, "afternoon"], [24, "evening"]];
const TITLES = [
  ["died", (e) => ({ name: e.fromName })], ["birth", (e) => ({ name: e.fromName })], ["revived", (e) => ({ name: e.fromName })],
  ["meteor"], ["fire"], ["love", (e) => ({ a: e.aName, b: e.bName })], ["wedding"], ["fireLost"], ["arcDone"], ["attack"], ["fever"], ["quarrel"], ["hungry"], ["avatar"], ["law"], ["season", (e) => ({ season: e.season })], ["built", (e) => ({ name: e.name })], ["rival"],
];

export function weave(template, vars = {}) {
  return template.split(/(\{\w+\})/).filter(Boolean).flatMap((piece) => {
    const name = /^\{(\w+)\}$/.exec(piece)?.[1];
    if (!name) return piece;
    return name === "text" ? String(vars.text ?? "").replace(/(?<!\.)\.\s*$/, "") : vars[name] ?? "";
  });
}

const blockOf = (hour = 12) => BLOCKS.find(([until]) => hour < until)?.[1] ?? "evening";
const pick = (list, seed) => list[Math.abs(Math.floor(seed)) % list.length];
const uniqueBy = (list, key) => [...new Map(list.map((x) => [key(x), x])).values()];

const plainOf = (item) => (Array.isArray(item) ? item.map(plainOf).join("") : typeof item === "string" ? item : item?.textContent ?? "");

function listOf(items) {
  return items.flatMap((item, i) => (i === 0 ? [item] : [i === items.length - 1 ? ` ${and(plainOf(item))} ` : ", ", item]));
}

function some(items, limit = 4) {
  const shown = items.length > limit ? [...items.slice(0, limit - 1), t("deed.more", { n: items.length - limit + 1 })] : items;
  return listOf(shown);
}

const SMALL_TALES = new Set(["envy", "steps", "unanswered", "arcLost", "shoal", "herd", "storyNight", "stormComing", "recovered", "feverSpread"]);

export function createSaga({ person, linked = (text) => [text], nameOf, rivalName = () => "", living = () => 0 }) {
  const who = (id, name) => person(id, name);
  const folk = (ids = []) => some(uniqueBy(ids.filter((id) => nameOf(id)), (id) => id).map((id) => who(id)));
  const line = (key, vars, seed = 0) => weave(pick(t(key).split("|"), seed), vars);

  function godly(e) {
    const { power, params = {} } = e;
    const hit = e.hitCitizens?.length ? e.hitCitizens : e.killed?.length ? e.killed : [];
    const names = folk(e.affected?.length ? e.affected : [params.citizen, params.a, params.b].filter(Boolean));
    const vars = {
      names: names.length ? names : t(power === "spawn_villager" ? "saga.someone" : "deed.everyone"),
      item: tEnum("item", params.item),
      season: t(`saga.season.${params.season}`),
      text: params.text ?? "",
      count: params.count ?? 1,
      what: power === "spawn_animal" ? several(params.species, params.count)
        : power === "plant" ? tEnum("node", `${params.node}.many`).toLowerCase()
        : params.kind ? (params.count > 1 ? several(params.kind, params.count) : thing(params.kind, params.name)) : has(`one.${params.target}`) ? several(params.target, params.count) : t("saga.something"),
    };
    if (vars.names === t("deed.everyone") || (e.affected?.length > 4 && e.affected.length >= living() - 1)) vars.names = t("deed.everyone");
    const voice = e.by === "player" ? "you" : "rival";
    const detail = power === "weather" ? `weather.${params.weather}` : power === "need" && params.amount < 0 ? "need.less" : power === "destroy" && params.fire ? "burn" : power;
    const key = `saga.${voice}.${detail}`;
    const words = has(key) ? line(key, vars) : [tEnum("power", power).toLowerCase()];
    return hit.length ? [...words, ...line("saga.hit", { names: folk(hit) })] : words;
  }

  const TELL = {
    arrived: (list) => (list.length > 1 ? line("saga.arrived.many", { names: some(list.map((e) => who(e.from, e.fromName))) }) : line("saga.arrived", { from: who(list[0].from, list[0].fromName) }, list[0].t)),
    built: (list) => {
      const works = [...new Set(list.map((e) => thing(e.kind, e.name)))];
      return works.length > 1 ? line("saga.built.many", { list: some(works) }) : line("saga.built", { what: works[0] }, list[0].t);
    },
    destroyed: (list) => {
      const ruins = [...new Set(list.map((e) => thing(e.kind, e.name)))];
      return ruins.length > 1 ? line("saga.lost.many", { list: some(ruins) }) : line("saga.lost", { what: ruins[0] });
    },
    trade: (list) => (list.length > 1 ? line("saga.trades", { list: some(list.map((e) => e.name)) }) : line("saga.trade", { from: who(list[0].from, list[0].fromName), name: list[0].name })),
    proposal: (list) => line("saga.proposal", { by: who(list[0].by, list[0].byName), text: list[0].text }, list[0].t),
    law: (list) => list.map((e, i) => line(e.by === "player" ? "saga.law.you" : e.by === "rival" ? "saga.law.rival" : "saga.law", { text: e.text, rival: e.byName ?? rivalName() }, i)),
    rejected: (list) => line("saga.rejected", { text: list[0].text }),
    repealed: (list) => list.map((e) => line("saga.repealed", { text: e.text })),
    bond: (list) => ["love", "friend", "rival"].flatMap((kind) => {
      const pairs = list.filter((e) => e.kind === kind);
      if (!pairs.length) return [];
      if (pairs.length === 1) return [line(`saga.${kind}`, { a: who(pairs[0].a, pairs[0].aName), b: who(pairs[0].b, pairs[0].bName) }, pairs[0].t)];
      return [line(`saga.${kind}.many`, { list: some(pairs.map((e) => [who(e.a, e.aName), ` ${and(nameOf(e.b) ?? e.bName)} `, who(e.b, e.bName)])) })];
    }),
    prayer: (list) => {
      const best = [...list].sort((a, b) => b.text.length - a.text.length)[0];
      const first = line("saga.prayer", { from: who(best.from, best.fromName), text: best.text }, best.t);
      return list.length > 2 ? [first, line("saga.prayer.more", { n: list.length - 1 })] : first;
    },
    power: (list) => ["player", "rival"].flatMap((by) => {
      const own = list.filter((e) => (by === "player" ? e.by === "player" : e.by !== "player") && !["law", "repeal", "revive"].includes(e.power));
      if (!own.length) return [];
      const grand = own.filter((e) => !isErrand(e));
      const deeds = uniqueBy(grand.length ? grand : own.slice(0, 2), (e) => `${e.power}${e.params?.weather ?? ""}${e.params?.season ?? ""}${e.params?.kind ?? ""}${e.params?.fire ?? ""}`).map(godly);
      return [line(`saga.${by}.deeds`, { rival: own[0].byName ?? rivalName(), list: some(deeds, 5) }, own[0].day * 5 + Math.floor((own[0].hour ?? 0) / 6))];
    }),
    rival: (list) => line("saga.rivalSaid", { rival: list[0].name ?? rivalName(), text: list[0].text }, list[0].t),
    attack: (list) => {
      const victims = uniqueBy(list, (e) => e.target);
      const kind = tEnum("animal", list[0].kind);
      const named = victims.map((e) => (nameOf(e.target) || e.targetName ? who(e.target, e.targetName) : tEnum("animal", e.target)));
      return line(list.length > 1 ? "saga.attacks" : "saga.attack", { kind, kinds: tEnum("animal", `${list[0].kind}.many`).toLowerCase(), names: some(named) }, list[0].t);
    },
    killed: (list) => {
      const heroes = list.filter((e) => ["wolf", "bear"].includes(e.kind) && nameOf(e.by));
      const names = uniqueBy(heroes, (e) => e.by).map((e) => who(e.by, e.byName));
      return heroes.length ? line(names.length > 1 ? "saga.hunted.many" : "saga.hunted", { by: some(names), kind: tEnum("animal", heroes[0].kind) }) : [];
    },
    died: (list) => list.map((e) => {
      const cause = has(`saga.cause.${e.cause}`) ? t(`saga.cause.${e.cause}`) : tEnum("cause", e.cause, "");
      return [...line("saga.died", { from: who(e.from, e.fromName) }, e.t), ...(cause && cause !== e.cause ? [`. ${cause.replace(/\.$/, "")}`] : [])];
    }),
    revived: (list) => line("saga.revived", { names: some(list.map((e) => who(e.from, e.fromName))) }),
    avatar: (list) => {
      const entry = list.find((e) => e.state !== "leave");
      return entry ? line("saga.descended", { form: tEnum("saga.form", entry.form, "") }) : [];
    },
    sighting: (list) => {
      const first = uniqueBy(list.filter((e) => e.first !== false), (e) => e.from);
      return first.length ? line(first.length > 3 ? "saga.seen.many" : "saga.seen", { n: first.length, names: some(first.map((e) => who(e.from, e.fromName))) }) : [];
    },
    gift: (list) => {
      const mine = list.filter((e) => e.from === "player");
      const e = mine[0] ?? list[0];
      const vars = { from: who(e.from, e.fromName), to: who(e.to, e.toName), item: tEnum("item", e.item) };
      return line(mine.length ? "saga.gift.you" : "saga.gift", vars);
    },
    season: () => [],
    tale: (list) => list.map((e) => linked(taleText(e))),
  };

  const wrap = (told) => (!told.length ? [] : told.some((x) => Array.isArray(x)) && told.every((x) => Array.isArray(x)) ? told.filter((x) => x.length) : [told]);
  const plain = (e) => (typeof e.text === "string" && e.text.trim() ? [[e.fromName && !e.text.includes(e.fromName) ? `${e.fromName}: ${e.text}` : e.text]] : []);

  function sentencesOf(events) {
    const settled = new Set(events.filter((e) => ["law", "rejected"].includes(e.type)).map((e) => e.text));
    const told = new Set(events.filter((e) => e.type === "tale" && ["birth", "stranger", "foundling"].includes(e.kind)).map((e) => e.from));
    const divine = events.filter((e) => e.type === "power" && e.ok !== false);
    const conjured = (e) => (e.type === "arrived" ? divine.some((p) => p.power === "spawn_villager" && p.affected?.includes(e.from)) : e.type === "built" && divine.some((p) => ["build", "finish_building"].includes(p.power) && (p.params?.building ? p.params.building === e.building : p.params?.kind === e.kind && (p.params.name ?? e.name) === e.name)));
    const small = new Set(events.filter((e) => e.type === "tale" && SMALL_TALES.has(e.kind)));
    const marvel = events.some((e) => e.type === "tale" && ["giant", "glow"].includes(e.kind));
    const fell = events.some((e) => e.type === "tale" && e.kind === "meteor");
    const blamed = new Set(divine.flatMap((e) => [...(e.destroyed ?? []), ...(e.lostBuildings ?? []), ...(e.power === "destroy" ? e.affected ?? [] : [])]));
    const mourned = events.filter((e) => e.type === "tale" && ["meteor", "fireLost", "stormDamage"].includes(e.kind)).map((e) => taleText(e).toLowerCase());
    let minor = 0;
    const groups = [];
    for (const e of events) {
      if (e.type === "avatar" && marvel) continue;
      if (e.type === "proposal" && settled.has(e.text)) continue;
      if (e.type === "trade" && !e.founded) continue;
      if (e.type === "power" && (e.ok === false || (e.power === "meteor" && fell))) continue;
      if ((e.type === "arrived" && told.has(e.from)) || conjured(e)) continue;
      if (e.type === "destroyed" && (blamed.has(e.building) || (e.name && mourned.some((text) => text.includes(e.name.toLowerCase()))))) continue;
      if (e.type === "tale" && small.has(e) && ++minor > 1) continue;
      const known = groups.find((g) => g.type === e.type);
      if (known && TELL[e.type]) known.list.push(e);
      else groups.push({ type: e.type, list: [e] });
    }
    return groups.flatMap(({ type, list }) => {
      const told = TELL[type] ? wrap(TELL[type](list)) : plain(list[0]);
      return told.map((words) => ({ type, words }));
    });
  }

  const lostFor = (events) => events.filter((e) => e.type === "died" && !events.some((back) => back.type === "revived" && back.from === e.from && back.t >= e.t));

  function titleOf(events, day) {
    const lost = lostFor(events);
    const matches = (key) => events.filter((e) => (e.type === "tale" ? e.kind : e.type) === key || (key === "meteor" && e.type === "power" && e.power === "meteor") || (key === "love" && e.type === "bond" && e.kind === "love"));
    for (const [key, vars] of TITLES) {
      const found = key === "died" ? lost : matches(key).filter((e) => key !== "avatar" || e.state !== "leave");
      if (!found.length || !has(`saga.title.${key}`)) continue;
      const values = vars?.(found[0]) ?? {};
      if (values.season) return capitalize(t(`ev.season.${values.season}`));
      if (key === "built") return capitalize(thing(found[0].kind, found[0].name));
      if (Object.values(values).some((v) => !v)) continue;
      return t(`saga.title.${key}`, values);
    }
    return pick(t(day === 1 ? "saga.title.first" : "saga.title.calm").split("|"), day);
  }

  function chapter(day, events, { today = false } = {}) {
    const season = events.find((e) => e.type === "season");
    const opening = day === 1 ? t("saga.open.first") : season ? t(`saga.open.${season.season}`) : pick(t("saga.open").split("|"), day * 7);
    const paragraphs = [];
    const lost = lostFor(events);
    const losses = sentencesOf(lost);
    for (const [, block] of BLOCKS) {
      const bright = sentencesOf(events.filter((e) => blockOf(e.hour) === block && !lost.includes(e)));
      if (!bright.length) continue;
      const words = [];
      bright.forEach((sentence, i) => {
        const lead = sentence.type === "tale" ? "" : i === 0 ? `${t(`saga.when.${block}`)}, ` : i % 3 === 2 ? `${pick(t("saga.then").split("|"), day + i)}, ` : "";
        words.push(...upper(lead ? [lead, ...sentence.words] : sentence.words), finish(sentence.words), " ");
      });
      paragraphs.push(words);
    }
    if (losses.length) paragraphs.push([...losses.flatMap((s) => [...upper(s.words), ". "]), pick(t("saga.mourning").split("|"), day)]);
    if (!paragraphs.length) paragraphs.push([t(today ? "saga.nothingYet" : "saga.nothing")]);
    else if (today) paragraphs.push([t("saga.unfinished")]);
    paragraphs[0].unshift(`${opening} `);
    return { day, title: titleOf(events, day), paragraphs, today };
  }

  const finish = (words) => (/[.!?…]["»”]?$/.test(plainOf(words).trim()) ? "" : ".");
  function upper(words) {
    const [first, ...rest] = words;
    return typeof first === "string" ? [capitalize(first), ...rest] : words;
  }

  return {
    chapters(events, { today, from = 1 } = {}) {
      const days = new Map();
      for (const e of events) {
        if (QUIET.has(e.type) || !Number.isFinite(e.day)) continue;
        if (!days.has(e.day)) days.set(e.day, []);
        days.get(e.day).push(e);
      }
      const last = Math.max(today ?? 0, ...days.keys());
      const out = [];
      for (let day = Math.max(from, Math.min(last, ...days.keys())); day <= last; day++) out.push(chapter(day, days.get(day) ?? [], { today: day === today }));
      return out.reverse();
    },
  };
}
