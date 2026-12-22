import { formatMoney, formatNumber, t } from "../i18n.js";
import { mindName } from "./describe.js";
import { fill, h } from "./dom.js";
import { drawer } from "./widgets.js";

export function createMinds({ state, onclose }) {
  const { node, page } = drawer({ title: t("minds.title"), right: true, onclose });

  function wait(ms) {
    const seconds = Math.ceil(ms / 1000);
    return seconds < 90 ? `${seconds} s` : seconds < 5400 ? `${Math.round(seconds / 60)} min` : `${Math.round(seconds / 3600)} h`;
  }

  function render() {
    const minds = state.minds ?? {};
    const models = minds.models ?? [];
    const budget = minds.budget;
    const people = Map.groupBy ? Map.groupBy(state.living(), (c) => c.modelId) : state.living().reduce((m, c) => m.set(c.modelId, [...(m.get(c.modelId) ?? []), c]), new Map());
    const offline = minds.mode && minds.mode !== "live";
    const rows = models.length ? models : [...people].map(([modelId, folk]) => ({ modelId, name: folk[0].modelName ?? modelId, color: folk[0].color, state: "idle" }));
    rows.sort((a, b) => (people.get(b.modelId)?.length ?? 0) - (people.get(a.modelId)?.length ?? 0));
    fill(page,
      h("p", { style: { "margin-bottom": "12px" } }, t(offline || minds.demo ? "minds.mock" : "minds.intro")),
      budget && !offline && h("div.ledger", {},
        h("div.sum", {}, h("span", {}, t("minds.budget")), h("strong", {}, t("minds.budgetOf", { spent: formatMoney(budget.spentLastHour), cap: formatMoney(budget.capUsdPerHour) }))),
        h("div.beam", { style: { "--v": `${Math.min(100, (budget.spentLastHour / Math.max(1e-6, budget.capUsdPerHour)) * 100)}%` } }),
        h("p", {}, t("minds.total", { total: formatMoney(budget.totalUsd ?? minds.costUsd), calls: formatNumber(minds.calls ?? 0) }), minds.inFlight > 0 && `. ${t("minds.active", { n: minds.inFlight })}`)),
      h("ul.brains", {}, rows.map((m) => {
        const folk = people.get(m.modelId)?.map((c) => c.name) ?? [];
        const facts = [m.calls > 0 && t("minds.calls", { n: formatNumber(m.calls) }), m.avgMs > 0 && t("minds.speed", { n: formatNumber(m.avgMs / 1000, 1) }), m.errors > 0 && t("minds.errors", { n: m.errors }), m.costUsd > 0 && formatMoney(m.costUsd), m.retryInMs > 0 && t("minds.retry", { n: wait(m.retryInMs) })].filter(Boolean);
        return h("li", { class: m.state }, h("span.seal", { style: { "--tone": m.color ?? "#888" } }), h("strong", {}, mindName(m.modelId, m.name)), h("span.health", {}, t(`minds.health.${m.state ?? "idle"}`)),
          h("p", {}, folk.length ? t("minds.thinksFor", { names: folk.join(", ") }) : t("minds.nobody"), facts.length > 0 && h("span", { style: { display: "block" } }, facts.join(", "))));
      })));
  }
  const offs = [state.on("patch", (data) => data.minds && render())];
  render();
  return { node, dispose: () => offs.forEach((off) => off()) };
}
