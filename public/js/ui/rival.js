import { t } from "../i18n.js";
import { fill, h } from "./dom.js";
import { icon } from "./icons.js";
import { chipGroup, drawer, meter, switchRow } from "./widgets.js";

const TEMPERS = ["kind", "trickster", "cruel"];
const lines = [];

export function createRival({ state, net, actions, describe, onclose }) {
  const { node, page } = drawer({ title: t("rival.title"), right: true, onclose });
  const mana = meter(t("rival.mana"), "#6d2a72");
  const faith = meter(t("rival.faith"), "#b4801f");
  const idol = h("div.idol");
  const log = h("div.chat", { role: "log", "aria-live": "polite" });
  const input = h("input.field", { type: "text", maxlength: 500, autocomplete: "off", enterkeyhint: "send", placeholder: t("rival.placeholder"), "aria-label": t("rival.placeholder") });
  let waiting = false;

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
      lines.slice(-40).map((line) => (line.aside ? h("p.aside", {}, line.aside) : h("p.said", { class: line.mine ? "mine" : "" }, line.text, line.deeds?.length > 0 && h("small", {}, t("rival.did", { what: line.deeds.join(", ") }))))),
      waiting && h("p.waiting", {}, icon("need", { size: 22 }), t("rival.thinking")));
    log.lastElementChild?.scrollIntoView({ block: "nearest" });
  }

  async function speak(event) {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || waiting) return;
    input.value = "";
    lines.push({ mine: true, text });
    waiting = true;
    renderLog();
    try {
      const { reply, results } = await net.rivalChat(text);
      const deeds = (results ?? []).filter((r) => r.ok).map((r) => describe.deed(r.power, r.params, r));
      if (lines.at(-1)?.text !== reply || lines.at(-1)?.mine) lines.push(reply ? { text: reply, deeds } : { aside: t("rival.failed") });
      else lines.at(-1).deeds = deeds;
    } catch (error) {
      lines.push({ aside: error.code === "offline" ? t("app.offline") : t("rival.failed") });
    }
    waiting = false;
    renderLog();
    input.focus({ preventScroll: true });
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

