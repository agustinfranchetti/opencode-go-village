import { t } from "../i18n.js";
import { fill, h } from "./dom.js";
import { icon } from "./icons.js";
import { isLive } from "./minds.js";
import { chipGroup, consentRow, drawer, meter, readingNote, switchRow } from "./widgets.js";

const TEMPERS = ["kind", "trickster", "cruel"];
const SLOW_MS = 6000;
const lines = [];
let warned = false;

export function createRival({ state, net, actions, describe, onclose }) {
  const { node, page } = drawer({ title: t("rival.title"), right: true, onclose });
  const mana = meter(t("rival.mana"), "#6d2a72");
  const faith = meter(t("rival.faith"), "#b4801f");
  const idol = h("div.idol");
  const log = h("div.chat", { role: "log", "aria-live": "polite" });
  const input = h("input.field", { type: "text", maxlength: 500, autocomplete: "off", enterkeyhint: "send", placeholder: t("rival.placeholder"), "aria-label": t("rival.placeholder") });
  let waiting = null;

  const change = async (settings) => {
    try {
      const { rival } = await net.rivalSettings(settings);
      state.rival = rival;
      render();
    } catch (error) {
      actions.toast(actions.explain(error), { bad: true });
    }
  };
  const temper = chipGroup(TEMPERS.map((id) => ({ id, text: t(`rival.temper.${id}`) })), state.rival?.temper, (id) => change({ temper: id }), { label: t("rival.temper") });
  const awake = switchRow(t("rival.enabled"), state.rival?.enabled !== false, (enabled) => change({ enabled }), t("rival.enabledHint"));

  function render() {
    const { rival } = state;
    if (!rival) return;
    const silent = rival.enabled === false;
    idol.classList.toggle("silent", silent);
    fill(idol, h("div.frame", {}, h("div", {}, icon("rival", { size: 56 }))), h("div", {}, h("h3", {}, rival.name || t("rival.title")), h("p.muted", {}, t(silent ? "rival.silent" : "rival.awake")), rival.modelName && h("p.muted", {}, rival.modelName), rival.plot && !silent && h("p", {}, rival.plot.title), rival.plot && !silent && h("p.muted", {}, rival.plot.hint)));
    const max = rival.maxMana ?? rival.manaMax ?? 100;
    mana.set((rival.mana ?? 0) / max);
    faith.set(rival.faith > 1 ? rival.faith / 100 : rival.faith);
    temper.set(rival.temper);
    awake.querySelector("input").checked = !silent;
  }

  function renderLog() {
    fill(log,
      !lines.length && !waiting && h("p.aside", {}, t("rival.empty")),
      lines.slice(-40).map((line) => (line.ask ? h("div.aside", {}, h("p", {}, line.ask.text), consentRow((yes) => carry(net.answerRival(line.ask.id, yes)))) : line.note ? h("div.aside", {}, line.note) : line.aside ? h("p.aside", {}, line.aside) : h("p.said", { class: line.mine ? "mine" : "" }, line.text, line.deeds?.length > 0 && h("small", {}, t("rival.did", { what: line.deeds.join(", ") }))))),
      waiting && h("p.waiting", {}, icon("need", { size: 22 }), t(waiting)));
    log.lastElementChild?.scrollIntoView({ block: "nearest" });
  }

  async function carry(asking) {
    const asked = lines.findIndex((line) => line.ask);
    if (asked >= 0) lines.splice(asked, 1, { aside: lines[asked].ask.text });
    waiting = "rival.thinking";
    renderLog();
    const slow = setTimeout(() => {
      waiting = "rival.slow";
      renderLog();
    }, SLOW_MS);
    try {
      const { reply, results, source, ask, expired, capped } = await asking;
      const deeds = describe.deeds((results ?? []).map((r) => ({ by: "rival", ...r })));
      if (lines.at(-1)?.text !== reply || lines.at(-1)?.mine) lines.push(reply ? { text: reply, deeds } : { aside: t(expired ? "ask.expired" : "rival.failed") });
      else lines.at(-1).deeds = deeds;
      if (source === "local" && (!warned || ask)) lines.push({ note: readingNote({ source, capped }, { live: isLive(state.minds), changeCap: actions.changeCap }) });
      if (source) warned = source === "local";
      if (ask) lines.push({ ask });
    } catch (error) {
      lines.push({ aside: actions.explain(error) });
    }
    clearTimeout(slow);
    waiting = null;
    renderLog();
    input.focus({ preventScroll: true });
  }

  function speak(event) {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || waiting) return;
    input.value = "";
    lines.push({ mine: true, text });
    carry(net.rivalChat(text));
  }

  if (!state.rival) fill(page, h("p", {}, t("rival.none")));
  else {
    fill(page, h("div.pact", {}, idol, h("div.trio", { style: { "grid-template-columns": "1fr 1fr", margin: 0 } }, mana, faith), h("div", {}, h("p.label", {}, t("rival.temper")), temper), awake),
      h("div.oracle", { style: { "margin-top": "10px" } }, log, h("form.speak", { onsubmit: speak }, input, h("button.btn.gold", { type: "submit" }, t("rival.send")))));
  }
  const offs = [
    state.on("patch", (data) => data.rival && render()),
    state.on("event", (e) => {
      if (e.type !== "rival" || waiting || lines.at(-1)?.text === e.text) return;
      lines.push({ text: e.text });
      renderLog();
    }),
  ];
  render();
  renderLog();
  return { node, focus: () => input.focus({ preventScroll: true }), dispose: () => offs.forEach((off) => off()) };
}

