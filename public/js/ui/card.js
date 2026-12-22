import { BUILDINGS, ITEM_IDS, NEEDS } from "/shared/content.js";
import { capitalize, formatNumber, has, t, tEnum } from "../i18n.js";
import { mindName } from "./describe.js";
import { fill, h, setText } from "./dom.js";
import { icon } from "./icons.js";
import { portrait } from "./portrait.js";
import { troubleOf } from "./trouble.js";
import { closeButton, face, meter, tabs, votive } from "./widgets.js";

const DETAIL_MS = 4000;

function bondWord(relation) {
  if (relation.bond && has(`bond.${relation.bond}`)) return t(`bond.${relation.bond}`);
  const a = relation.affinity ?? 0;
  return t(a > 0.75 ? "bond.love" : a > 0.4 ? "bond.friend" : a > 0.12 ? "bond.warm" : a > -0.15 ? "bond.neutral" : a > -0.5 ? "bond.cold" : "bond.rival");
}

function ageOf(c) {
  if (c.baby) return t("card.baby");
  if (!Number.isFinite(c.age)) return "";
  return t(c.age === 1 ? "card.age.one" : "card.age", { n: Math.floor(c.age) });
}

export function createVillagerCard({ id, state, net, actions, describe }) {
  const citizen = () => state.citizens.get(id);
  const first = citizen();
  let tab = "soul";
  let detail = null;
  let extra = null;
  let alive = first.alive !== false;

  const picture = h("div.frame");
  const moodLine = h("p.mood");
  const nameLine = h("h2");
  const aboutLine = h("p");
  const homeLine = h("p");
  const taskIcon = h("span", { style: { display: "contents" } });
  const taskLine = h("strong");
  const whyLine = h("span");
  const progress = h("i");
  const musing = h("p.musing");
  const candles = NEEDS.map((need) => [need, votive(t(`need.${need}`))]);
  const health = meter(t("card.health"), "#a52d1c");
  const faith = meter(t("card.faith"), "#b4801f");
  const fear = meter(t("card.fear"), "#5b3a78");
  const rites = h("div.rites");
  const plea = h("div.plea-row", { role: "status", hidden: true });
  const tray = h("div");
  const pane = h("div.pane", { role: "tabpanel" });
  const tabBar = tabs(["soul", "bonds", "memory", "mind"].map((k) => [k, t(`card.tab.${k}`)]), tab, (next) => {
    tab = next;
    renderPane();
    load();
  });
  const body = h("div.body.gesso.scroll");
  const node = h("aside.card.leaf.person", { "aria-label": first.name },
    h("header", {}, picture, h("div.who", {}, nameLine, aboutLine, homeLine, moodLine), closeButton(() => state.select(null))), body);

  function layout() {
    if (!alive) {
      fill(body, h("p.quote", {}, t("card.deadHint")), h("div", { style: { height: "12px" } }), rites, tabBar, pane);
      fill(rites, h("button.btn.gold", { type: "button", style: { "grid-column": "1 / -1" }, onclick: () => actions.power({ power: "revive", citizen: id }) }, icon("revive"), t("do.revive")));
      return;
    }
    fill(body,
      h("div.now", {}, taskIcon, taskLine, whyLine, h("div.progress", {}, progress)), musing, plea,
      h("div.votives", {}, candles.map(([, c]) => c)),
      h("div.trio", {}, health, faith, fear), rites, tray, tabBar, pane);
    const rite = (name, onclick, { tone = "", glyph = name } = {}) => h(`button.rite${tone}`, { type: "button", dataset: { rite: name }, onclick }, icon(glyph, { size: 20 }), h("span", {}, t(`do.${name}`)));
    fill(rites,
      h("button.btn.gold", { type: "button", dataset: { act: "talk" }, onclick: () => actions.talk(id) }, icon("talk"), t("do.talk")),
      h("button.btn.wide", { type: "button", onclick: () => actions.watch("eyes", id) }, icon("eyes"), t("do.eyes")),
      rite("follow", () => actions.watch("follow", id)),
      rite("whisper", () => toggle("whisper")),
      rite("give", () => toggle("give")),
      rite("bless", () => actions.bless(id)),
      rite("grab", () => actions.take("move"), { glyph: "move" }),
      rite("smite", () => actions.smite(id), { tone: ".blood", glyph: "lightning" }));
  }

  function toggle(kind) {
    extra = extra === kind ? null : kind;
    fill(tray);
    if (extra === "whisper") {
      const input = h("input.field", { type: "text", maxlength: 300, placeholder: t("do.whisperPlaceholder", { name: citizen().name.split(" ")[0] }), "aria-label": t("do.whisper") });
      fill(tray, h("form.inline", {
        onsubmit: async (event) => {
          event.preventDefault();
          if (!input.value.trim()) return;
          const { ok } = await actions.power({ power: "whisper", citizen: id, text: input.value.trim() }, { done: t("do.whispered", { name: citizen().name }) });
          if (ok) toggle("whisper");
        },
      }, input, h("button.btn.gold", { type: "submit", "aria-label": t("do.whisper") }, icon("send", { size: 20 }))));
      input.focus();
    }
    if (extra === "give") {
      fill(tray, h("div.goods", {}, ITEM_IDS.map((item) => h("button", {
        type: "button", "aria-label": tEnum("item", item), title: capitalize(tEnum("item", item)),
        onclick: () => actions.power({ power: "give", citizen: id, item, amount: 2 }, { done: t("do.given", { amount: 2, item: tEnum("item", item), name: citizen().name }) }),
      }, icon(item), h("small", {}, tEnum("item", item))))));
    }
  }

  let drawnFace = "";
  function renderHead() {
    const c = citizen();
    const key = `${Math.floor((c.mood ?? 0.5) * 5)}|${c.sleeping}|${c.alive}|${Math.round((c.belief?.faith ?? 0) * 12)}|${c.name}|${c.color}`;
    if (key !== drawnFace) {
      drawnFace = key;
      fill(picture, portrait(c, { size: 86 }));
    }
    setText(nameLine, c.name);
    const trade = state.society.trades.find((entry) => entry.id === c.tradeId)?.name;
    setText(aboutLine, [ageOf(c), capitalize(c.trait)].filter(Boolean).join(". "));
    setText(homeLine, [trade, c.homeId || c.alive === false ? "" : t("card.homeless")].filter(Boolean).join(". "));
    homeLine.hidden = !homeLine.textContent;
    setText(moodLine, c.alive === false ? t("card.dead") : c.react && c.react !== "ignore" ? t(`react.${c.react}`) : describe.mood(c.mood));
  }

  let shownPlea = "";
  function renderPlea() {
    const trouble = troubleOf(citizen());
    const key = trouble?.id ?? "";
    if (key === shownPlea) return;
    shownPlea = key;
    plea.hidden = !trouble;
    plea.classList.toggle("urgent", trouble?.urgency === 3);
    if (!trouble) return;
    const { remedy } = trouble;
    fill(plea, icon(trouble.icon, { size: 22 }), h("span", {}, trouble.text), remedy && h("button.btn.small", { type: "button", onclick: () => {
      if (remedy.talk) return actions.talk(id);
      const { label, ...power } = remedy;
      actions.power({ ...power, citizen: id }, { done: t("do.relieved", { name: citizen().name }) });
    } }, remedy.label));
  }

  let shownAction = "";
  function renderNow() {
    const c = citizen();
    if (c.alive === false) return;
    const action = c.task?.action ?? c.action ?? "idle";
    if (action !== shownAction) {
      shownAction = action;
      fill(taskIcon, icon({ eat: "meal", sleep: "moon", gather: "gather", farm: "wheat", cook: "meal", build: "build", help_build: "build", talk: "talk", give: "give", defend: "wrath", heal: "heal", pray: "kneel", vote: "law", propose: "word", celebrate: "dance", flee: "wrath", teach: "book" }[action] ?? "human", { size: 25 }));
    }
    setText(taskLine, describe.taskLabel(c));
    const source = c.task?.source;
    setText(whyLine, c.busy ? t("card.thinking") : source ? t(`card.why.${source}`) : "");
    setText(musing, c.thought ?? "");
    musing.hidden = !c.thought;
    progress.style.transform = `scaleX(${Math.max(0, Math.min(1, c.progress ?? c.task?.progress ?? 0))})`;
    progress.parentNode.style.visibility = (c.progress ?? c.task?.progress) > 0 ? "" : "hidden";
    for (const [need, candle] of candles) candle.set(c.needs?.[need]);
    renderPlea();
    health.set(c.health);
    faith.set(c.belief?.faith);
    fear.set(c.belief?.fear);
  }

  function renderPane() {
    const c = { ...citizen(), ...(detail ? { memories: detail.memories } : {}) };
    if (tab === "soul") {
      const load = Object.entries(c.inventory ?? {}).filter(([, n]) => n > 0);
      const seen = c.belief?.seen ?? 0;
      fill(pane,
        goalRow(c),
        detail?.plea && h("div", {}, h("p.label", {}, t("card.plea")), h("p.quote", {}, detail.plea)),
        heartRow(),
        kinRow(c),
        h("div", {}, h("p.label", {}, t("card.faith")), seen > 0 && c.belief?.opinion ? h("p.quote", {}, c.belief.opinion) : null, h("p.muted", {}, seen > 1 ? t("card.seen", { n: seen }) : seen === 1 ? t("card.seenOnce") : t("card.neverSeen"))),
        c.bio && h("div", {}, h("p.label", {}, t("card.story")), h("p", {}, c.bio)),
        load.length > 0 && h("div", {}, h("p.label", {}, t("card.carries")), h("ul.satchel", {}, load.map(([item, n]) => h("li", {}, icon(item, { size: 19 }), `${formatNumber(n, 1)} ${tEnum("item", item)}`)))),
        h("div", {}, h("button.btn.small", { type: "button", onclick: () => actions.take("persona", { citizen: id }) }, icon("persona", { size: 18 }), t("card.changePersona")),
          " ", h("button.btn.small", { type: "button", onclick: () => actions.take("command", { citizen: id }) }, icon("command", { size: 18 }), t("do.command"))));
    } else if (tab === "bonds") {
      const ties = Object.entries(c.relations ?? {}).filter(([other]) => state.citizens.has(other)).sort((a, b) => Math.abs(b[1].affinity) - Math.abs(a[1].affinity)).slice(0, 14);
      fill(pane, ties.length ? h("ul.ties", {}, ties.map(([other, relation]) => {
        const friend = state.citizens.get(other);
        const pull = Math.min(1, Math.abs(relation.affinity ?? 0)) * 50;
        return h("li", {}, portrait(friend, { size: 34 }),
          h("div", {}, h("button.name", { type: "button", onclick: () => actions.meet(other) }, friend.name), h("span.bar", {}, h("i", { class: relation.affinity < 0 ? "minus" : "", style: { width: `${pull}%` } })), relation.note && h("span.muted", {}, relation.note)),
          h("span", {}, bondWord(relation)));
      })) : h("p.muted", {}, t("card.noBonds")));
    } else if (tab === "memory") {
      const memories = [...(c.memories ?? [])].reverse().slice(0, 40);
      fill(pane, memories.length ? h("ul.memories", {}, memories.map((m) => h("li", { class: m.weight >= 0.8 ? "heavy" : "" }, h("span", {}, t("book.day", { day: m.day })), m.text))) : h("p.muted", {}, t("card.noMemories")));
    } else {
      const skills = Object.entries(c.skills ?? {}).filter(([, v]) => v > 0.2).sort((a, b) => b[1] - a[1]).slice(0, 5);
      const mind = state.minds?.models?.find((m) => m.modelId === c.modelId);
      const borrowed = c.borrowedModelName || c.borrowed?.name;
      fill(pane,
        h("p.label", {}, t("card.modelBehind")),
        h("div.engine", { style: { "--tone": c.color } }, h("span.seal"), h("div", {}, h("strong", {}, mindName(c.modelId, c.modelName)), mind && h("p.muted", {}, t(`minds.health.${mind.state}`)))),
        borrowed && h("p", {}, t("card.borrowed", { name: borrowed })),
        h("p.muted", {}, t("card.modelHint")),
        skills.length > 0 && h("div", {}, h("p.label", {}, t("card.skills")), skills.map(([work, level]) => {
          const bar = meter(capitalize(tEnum("work", work)), "#2f6a58");
          bar.set(level);
          return bar;
        })));
    }
  }

  function goalRow(c) {
    const { arc } = c;
    const known = detail?.arc && arc && detail.arc.kind === arc.kind ? detail.arc : null;
    const pace = arc?.progress > 0 ? meter(t("card.arc.pace"), "#b4801f") : null;
    pace?.set(arc.progress);
    const other = arc && state.citizens.get(arc.with);
    return [
      arc && h("div", {}, h("p.label", {}, t("card.arc")), h("p.aim", {}, capitalize(arc.goal)), pace, known?.next && h("p.muted", {}, known.next), other && h("div.faces", {}, face(other, () => actions.meet(other.id)))),
      c.goal && c.goal !== arc?.goal && h("div", {}, h("p.label", {}, t("card.goal")), h(arc ? "p" : "p.aim", {}, capitalize(c.goal))),
    ];
  }

  function heartRow() {
    const feelings = (detail?.feelings ?? []).slice(0, 5);
    return feelings.length > 0 && h("div", {}, h("p.label", {}, t("card.feelings")), h("ul.feelings", {}, feelings.map((f) => h("li", { class: f.amount < 0 ? "low" : "" }, f.text))));
  }

  function kinRow(c) {
    const partner = state.citizens.get(c.partnerId);
    const parents = (c.parents ?? []).map((p) => state.citizens.get(p)).filter(Boolean);
    const children = [...state.citizens.values()].filter((other) => other.parents?.includes(id));
    const kin = [[partner ? [partner] : [], c.married ? "card.spouse" : "card.partner"], [parents, "card.parents"], [children, "card.children"]].filter(([list]) => list.length);
    return kin.length > 0 && h("div.kin", {}, kin.map(([list, label]) => h("div", {}, h("p.label", {}, t(label)), h("div.faces", {}, list.map((other) => face(other, () => actions.meet(other.id)))))));
  }

  async function load() {
    try {
      detail = await net.citizen(id);
      if (["memory", "soul"].includes(tab) && !pane.contains(document.activeElement)) renderPane();
    } catch {}
  }

  const timer = setInterval(() => ["memory", "soul"].includes(tab) && load(), DETAIL_MS);
  const offs = [
    state.on("tick", () => {
      if (!citizen()) return;
      renderHead();
      renderNow();
    }),
    state.on("patch", (data) => {
      if (!data.citizens?.some((c) => c.id === id) || !citizen()) return;
      const lives = citizen().alive !== false;
      if (lives !== alive) {
        alive = lives;
        layout();
      }
      renderHead();
      if (tab !== "memory" && !pane.contains(document.activeElement)) renderPane();
    }),
  ];
  layout();
  renderHead();
  renderNow();
  renderPane();
  load();
  return {
    node,
    dispose() {
      clearInterval(timer);
      offs.forEach((off) => off());
    },
  };
}

export function createPlaceCard({ selection, state, actions, describe }) {
  const header = h("div.who");
  const body = h("div.body.gesso.scroll");
  const badge = h("div.frame");
  const node = h("aside.card.leaf.place", {}, h("header", {}, badge, header, closeButton(() => state.select(null))), body);
  const erase = () => {
    actions.power({ power: "destroy", target: selection.id });
    state.select(null);
  };
  const eraseButton = () => h("button.btn.blood", { type: "button", style: { "grid-column": "span 3" }, onclick: erase }, icon("destroy"), t("place.destroy"));

  function render() {
    const thing = state.find(selection);
    if (!thing) return;
    if (selection.kind === "building") {
      const spec = BUILDINGS[thing.kind];
      const site = thing.status === "site";
      const living = state.living().filter((c) => c.homeId === thing.id);
      const needs = Object.entries(thing.need ?? {}).filter(([, n]) => n > 0);
      const labor = meter(t("place.labor"), "#b4801f");
      labor.set(thing.labor ? thing.laborDone / thing.labor : 0);
      const crop = thing.crop && meter(t("place.crop"), "#2f6a58");
      crop?.set?.(thing.crop.stage);
      const builder = state.nameOf(thing.builtBy, thing.builtByName);
      fill(badge, icon({ farm: "wheat", storehouse: "stock", kitchen: "meal", well: "need", tavern: "talk", townhall: "law", shrine: "kneel", church: "bless", school: "book", campfire: "need", watchtower: "eyes", garden: "life", market: "coin", workshop: "finish_building", statue: "human" }[thing.kind] ?? "build"));
      fill(header, h("h2", {}, describe.buildingName(thing.kind, thing.name)), thing.name && h("p", {}, tEnum("building", thing.kind)), h("p.mood", {}, t(site ? "place.site" : "place.done")));
      fill(body, h("div.pane", {},
        h("p", {}, t(`role.${spec?.role ?? "beauty"}`)),
        thing.builtBy && h("p.muted", {}, thing.builtBy === "player" ? t("place.builtByGod") : t("place.builtBy", { name: builder ?? (thing.builtBy === "rival" ? state.rival?.name ?? t("rival.title") : t("ev.someone")) })),
        site && labor,
        site && needs.length > 0 && h("div", {}, h("p.label", {}, t("place.materials")), h("ul.satchel", {}, needs.map(([item, n]) => h("li", {}, icon(item, { size: 19 }), `${Math.floor(thing.delivered?.[item] ?? 0)}/${n} ${tEnum("item", item)}`)))),
        !site && crop,
        thing.kind === "house" && !site && h("div", {}, h("p.label", {}, t("place.livesHere")), living.length ? h("div.faces", {}, living.map((c) => face(c, () => actions.meet(c.id)))) : h("p.muted", {}, t("place.nobody"))),
        h("div.rites", {}, site && h("button.btn.gold", { type: "button", onclick: () => actions.power({ power: "finish_building", building: thing.id }) }, icon("finish_building"), t("place.finish")), eraseButton())));
    } else if (selection.kind === "node") {
      fill(badge, icon({ tree: "life", berry: "berries", rock: "stone" }[thing.kind] ?? "life"));
      const item = { tree: "wood", berry: "berries", rock: "stone" }[thing.kind];
      fill(header, h("h2", {}, capitalize(tEnum("node", thing.kind))));
      fill(body, h("div.pane", {}, h("p", {}, t("place.left", { n: formatNumber(Math.floor(thing.amount ?? 0)), item: tEnum("item", item) })), h("div.rites", {}, eraseButton())));
    } else {
      fill(badge, icon(thing.kind));
      fill(header, h("h2", {}, capitalize(tEnum("animal", thing.kind))));
      fill(body, h("div.rites", {}, h("button.btn.blood", { type: "button", style: { "grid-column": "1 / -1" }, onclick: () => actions.power({ power: "lightning", x: thing.x, y: thing.y }) }, icon("lightning"), t("place.hunt"))));
    }
  }
  const off = state.on("patch", (data) => {
    if ((data.buildings?.some((b) => b.id === selection.id) || data.nodes?.some((n) => n.id === selection.id)) && !body.contains(document.activeElement)) render();
  });
  render();
  return { node, dispose: off };
}
