import { capitalize, formatClock, t, tEnum } from "../i18n.js";
import { fill, h } from "./dom.js";
import { icon } from "./icons.js";
import { FILTERS, mindName } from "./describe.js";
import { portrait } from "./portrait.js";
import { createSaga, SAGA_TYPES } from "./saga.js";
import { troubleOf } from "./trouble.js";
import { chipGroup, drawer, tabs } from "./widgets.js";

const PAGE = 120;
const STORY_PAGE = 500;

export function createBook({ state, net, actions, describe, onclose, tab: opening = "story" }) {
  let tab = opening;
  let filter = "all";
  let older = [];
  let exhausted = false;
  const { node, page } = drawer({ title: t("book.title"), onclose });
  const bar = tabs(["story", "feed", "law", "trades", "people"].map((id) => [id, t(`book.tab.${id}`)]), tab, (id) => {
    tab = id;
    render();
  });
  const content = h("div");
  page.append(bar, content);

  const entry = (e) => h("li.entry", { class: describe.tone(e) }, icon(describe.icon(e)), h("div", {}, describe.parts(e)), h("time", {}, Number.isFinite(e.hour) ? formatClock(e.hour) : t("book.day", { day: e.day })));

  let tale = [];
  let taleDone = false;

  async function gatherTale() {
    try {
      const { events } = await net.history({ types: storyTypes(), before: tale[0]?.rowId, limit: STORY_PAGE });
      taleDone = events.length < STORY_PAGE;
      tale = [...events.map((e) => ({ ...e.data, rowId: e.id })), ...tale];
    } catch {
      taleDone = true;
    }
  }

  const storyTypes = () => [...new Set([...SAGA_TYPES, ...state.feed.filter((e) => typeof e.text === "string" && !["say", "playerSay", "thought", "goal"].includes(e.type)).map((e) => e.type)])];

  const saga = createSaga({ person: describe.person, linked: describe.linked, nameOf: (id) => (id ? state.nameOf(id) : null), rivalName: () => state.rival?.name ?? t("rival.title"), living: () => state.living().length });

  function chapters() {
    const known = new Set(tale.map((e) => `${e.type}${e.t}${e.from ?? e.id ?? ""}`));
    const events = [...tale, ...state.feed.filter((e) => !known.has(`${e.type}${e.t}${e.from ?? e.id ?? ""}`))].sort((a, b) => a.t - b.t);
    const complete = taleDone ? 1 : (tale[0]?.day ?? state.day) + 1;
    return saga.chapters(events, { today: state.day, from: Math.min(complete, state.day) });
  }

  function renderStory() {
    const holder = h("div.tale");
    const button = h("button.btn.small", { type: "button", onclick: async () => {
      button.disabled = true;
      await gatherTale();
      button.disabled = false;
      draw();
    } }, t("book.older"));
    const copy = h("button.btn.small", { type: "button", onclick: async () => {
      const text = [...holder.querySelectorAll("article")].reverse().map((a) => [...a.children].map((n) => n.textContent).join("\n")).join("\n\n");
      const ok = await navigator.clipboard.writeText(text).then(() => true, () => false);
      actions.toast(t(ok ? "saga.copied" : "app.failed"), { bad: !ok });
    } }, t("saga.copy"));
    const foot = h("div.tale-foot");
    let drawn = "";
    function draw() {
      if (tab !== "story") return;
      const all = chapters();
      const key = JSON.stringify(all, (_, v) => (v instanceof Node ? v.textContent : v));
      if (key === drawn) return;
      drawn = key;
      fill(holder, all.map((c) => h("article", { class: c.today ? "today" : "" }, h("p.when", {}, t(c.today ? "saga.today" : "book.day", { day: c.day })), h("h3", {}, c.title), c.paragraphs.map((words) => h("p", {}, words)))));
      fill(foot, !taleDone && button, copy);
    }
    fill(content, holder, foot);
    content.live = () => holder.contains(document.activeElement) || draw();
    fill(holder, h("p.muted", {}, t("saga.opening")));
    if (tale.length) draw();
    else gatherTale().then(draw);
  }

  function feedList() {
    const live = state.feed;
    const known = new Set(live.map((e) => `${e.type}${e.t}${e.text ?? ""}`));
    const all = [...older.filter((e) => !known.has(`${e.type}${e.t}${e.text ?? ""}`)), ...live].filter((e) => describe.inFeed(e) && (!FILTERS[filter] || FILTERS[filter].includes(e.type)));
    const rows = [];
    let day = null;
    for (const e of all.slice(-PAGE * 3).reverse()) {
      if (e.day !== day) {
        day = e.day;
        rows.push(h("li.day", {}, t("book.day", { day })));
      }
      rows.push(entry(e));
    }
    return rows;
  }

  function renderFeed() {
    const filters = chipGroup(Object.keys(FILTERS).map((id) => ({ id, text: t(`book.filter.${id}`) })), filter, (id) => {
      filter = id;
      older = [];
      exhausted = false;
      list.replaceChildren(...feedList());
      more();
    });
    const list = h("ol.annals", {}, feedList());
    const button = h("button.btn.small", { type: "button", onclick: more }, t("book.older"));
    const foot = h("p.muted", { style: { "text-align": "center", "margin-top": "14px" } }, button);
    async function more() {
      if (exhausted) return;
      button.disabled = true;
      try {
        const { events } = await net.history({ types: FILTERS[filter] ?? undefined, before: older[0]?.rowId, limit: PAGE });
        exhausted = events.length < PAGE;
        older = [...events.map((e) => ({ ...e.data, rowId: e.id })), ...older];
        list.replaceChildren(...feedList());
      } catch {
        exhausted = true;
      }
      button.disabled = false;
      fill(foot, exhausted ? (list.childElementCount ? t("book.noOlder") : t("book.empty")) : button);
    }
    fill(content, filters, list, foot);
    content.live = () => {
      if (page.scrollTop < 60) list.replaceChildren(...feedList());
    };
    if (!older.length) more();
  }

  function ballot(p) {
    const votes = Object.values(p.votes ?? {});
    const yes = votes.filter((v) => v === "for").length;
    const no = votes.length - yes;
    const living = Math.max(1, state.living().length);
    return h("div.ballot", {},
      h("div.beam", { "aria-hidden": "true" }, h("i", { style: { width: `${(yes / living) * 100}%` } }), h("i", { style: { width: `${(no / living) * 100}%` } })),
      h("div.sides", {}, h("span", {}, `${t("book.for")}: ${yes}`), h("span", {}, `${t("book.against")}: ${no}`)));
  }

  function renderLaw() {
    const { laws, proposals } = state.society;
    const history = state.society.history.filter((e) => ["law", "repealed", "rejected"].includes(e.type));
    const by = (x) => x.by === "player" ? t("ev.god") : t("book.by", { name: x.byName ?? state.nameOf(x.by) ?? t("ev.someone") });
    fill(content,
      h("h3", {}, t("book.proposals")),
      proposals.length ? proposals.map((p) => h("div.edict", {}, h("p", {}, p.text), h("small", {}, [by(p), p.effect && tEnum("effect", p.effect)].filter(Boolean).join(". ")), ballot(p),
        h("div.ops", {}, h("button.btn.small", { type: "button", onclick: () => actions.power({ power: "law", text: p.text, effect: p.effect ?? undefined }) }, icon("law", { size: 18 }), t("book.impose"))))) : h("p.muted", {}, t("book.noProposals")),
      h("h3", {}, t("book.laws")),
      laws.length ? laws.map((law) => h("div.edict", {}, h("p", {}, law.text), h("small", {}, [by(law), law.effect && tEnum("effect", law.effect)].filter(Boolean).join(". ")),
        h("div.ops", {}, h("button.btn.small", { type: "button", onclick: () => actions.power({ power: "repeal", law: law.id }) }, icon("repeal", { size: 18 }), t("book.repeal"))))) : h("p.muted", {}, t("book.noLaws")),
      h("div", { style: { "margin-top": "12px" } }, h("button.btn.gold.small", { type: "button", onclick: () => actions.take("law") }, icon("law", { size: 18 }), t("power.law"))),
      history.length > 0 && [h("h3", {}, t("book.lawHistory")), h("ol.annals", {}, [...history].reverse().slice(0, 30).map((e) => entry(e)))]);
  }

  function renderTrades() {
    const { trades } = state.society;
    fill(content, trades.length ? trades.map((trade) => {
      const members = (trade.members ?? state.living().filter((c) => c.tradeId === trade.id).map((c) => c.id)).map((m) => state.nameOf(m?.id ?? m)).filter(Boolean);
      return h("div.edict", {}, h("p", {}, h("strong", {}, trade.name)), h("small", {}, capitalize(tEnum("work", trade.work))), h("small", {}, members.length ? t("book.members", { names: members.join(", ") }) : t("book.noMembers")));
    }) : h("p.muted", {}, t("book.noTrades")));
  }

  function renderPeople() {
    const row = (c) => h("button", { type: "button", onclick: () => actions.meet(c.id) }, portrait(c, { size: 44 }), h("span", {}, h("strong", {}, c.name), h("small", { class: c.alive !== false && troubleOf(c) ? "ail" : "" }, c.alive === false ? t("card.dead") : troubleOf(c)?.text ?? describe.taskLabel(c))), h("small", {}, mindName(c.modelId, c.modelName)));
    const dead = state.dead();
    fill(content, h("div.census", {}, state.living().map(row)), dead.length > 0 && [h("h3", {}, t("book.dead")), h("div.census", {}, dead.map(row))]);
  }

  function render() {
    content.live = null;
    ({ story: renderStory, feed: renderFeed, law: renderLaw, trades: renderTrades, people: renderPeople })[tab]();
    page.scrollTop = 0;
  }

  let peopleClock = 0;
  const offs = [
    state.on("feed", (e) => (tab === "feed" || (tab === "story" && SAGA_TYPES.includes(e.type))) && content.live?.()),
    state.on("patch", (data) => {
      if (content.contains(document.activeElement) && document.activeElement !== document.body) return;
      if (data.society && tab === "law") renderLaw();
      if (data.society && tab === "trades") renderTrades();
      const now = performance.now();
      if (data.citizens && tab === "people" && now - peopleClock > 2500) {
        peopleClock = now;
        renderPeople();
      }
    }),
  ];
  render();
  return {
    node,
    show(next) {
      tab = next;
      bar.mark(next);
      render();
    },
    dispose: () => offs.forEach((off) => off()),
  };
}
