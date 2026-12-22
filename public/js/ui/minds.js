import { capitalize, formatMoney, formatNumber, t } from "../i18n.js";
import { mindName } from "./describe.js";
import { fill, h } from "./dom.js";
import { icon } from "./icons.js";
import { drawer } from "./widgets.js";

export const PROVIDERS = { opencode: "OpenCode Go", vercel: "Vercel AI Gateway" };
const KEYS = [
  ["opencode", "OPENCODE_API_KEY=", "https://opencode.ai/docs/go"],
  ["vercel", "AI_GATEWAY_API_KEY=", "https://vercel.com/docs/ai-gateway"],
];
const TROUBLES = { auth: "key", credit: "credit", limit: "limit", rate_limit: "busy", missing: "missing", forbidden: "denied", timeout: "slow", network: "network", server: "server" };

export const describeTrouble = (kind) => t(`minds.trouble.${TROUBLES[kind] ?? "other"}`);

export const isLive = (minds) => minds?.mode === "live" && !minds.demo;

export function mindsVerdict(minds) {
  if (!isLive(minds)) return "offline";
  const models = minds.models ?? [];
  if (!models.length || models.every((m) => ["paused", "missing", "benched"].includes(m.state))) return "failing";
  return models.some((m) => m.state === "ok") ? "live" : "waking";
}

function codeLine(text, { copy = text } = {}) {
  const button = h("button.copy", { type: "button", onclick: async () => {
    try {
      await navigator.clipboard.writeText(copy);
      button.textContent = t("minds.copied");
    } catch {
      getSelection()?.selectAllChildren(code);
      button.textContent = t("minds.selected");
    }
    setTimeout(() => (button.textContent = t("minds.copy")), 1800);
  } }, t("minds.copy"));
  const code = h("code", {}, text);
  return h("div.codeline", {}, code, button);
}

function howTo({ demo }) {
  const link = (href, text) => h("a", { href, target: "_blank", rel: "noreferrer" }, text);
  return h("section.howto", {},
    h("h3", {}, t("minds.how")),
    h("ol.steps", {},
      h("li", {}, h("p", {}, t(demo ? "minds.step.stopDemo" : "minds.step.stop"))),
      h("li", {}, h("p", {}, t("minds.step.file")), codeLine("cp -n .env.example .env")),
      h("li", {}, h("p", {}, t("minds.step.key")), KEYS.map(([id, line, href]) => h("div.keyrow", {}, h("strong", {}, PROVIDERS[id]), link(href, t("minds.getKey")), codeLine(`${line}${t("minds.yourKey")}`, { copy: line })))),
      h("li", {}, h("p", {}, t("minds.step.check")), codeLine("npm run models:check")),
      h("li", {}, h("p", {}, t(demo ? "minds.step.startDemo" : "minds.step.start")), codeLine("npm start"))),
    h("p.muted", {}, t("minds.privacy")));
}

const wait = (ms) => {
  const seconds = Math.ceil(ms / 1000);
  return seconds < 90 ? `${seconds} s` : seconds < 5400 ? `${Math.round(seconds / 60)} min` : `${Math.round(seconds / 3600)} h`;
};

export function createMinds({ state, onclose }) {
  const { node, page } = drawer({ title: t("minds.title"), right: true, onclose });
  const banner = h("div.verdict", { role: "status" });
  const lower = h("div");
  let guide = null;
  let shown = "";

  function render() {
    const minds = state.minds ?? {};
    const { budget, providers = {}, demo } = minds;
    const models = minds.models ?? [];
    const verdict = mindsVerdict(minds);
    const people = new Map();
    for (const c of state.living()) people.set(c.modelId, [...(people.get(c.modelId) ?? []), c]);
    const thinking = models.filter((m) => m.state === "ok" || m.state === "idle").length;
    if (`${verdict}${thinking}${Boolean(demo)}` !== shown) {
      shown = `${verdict}${thinking}${Boolean(demo)}`;
      banner.className = `verdict ${verdict}`;
      fill(banner, icon(verdict === "offline" ? "moon" : verdict === "failing" ? "wrath" : "minds", { size: 34 }), h("div", {}, h("h3", {}, t(`minds.verdict.${verdict}`)), h("p", {}, t(`minds.verdict.${verdict}.text`, { n: thinking }))));
      guide = verdict === "offline" ? howTo({ demo }) : null;
      fill(page, banner, guide, lower);
    }
    const rows = models.length ? [...models] : [...people].map(([modelId, folk]) => ({ modelId, name: folk[0].modelName ?? modelId, color: folk[0].color, state: "idle" }));
    rows.sort((a, b) => (people.get(b.modelId)?.length ?? 0) - (people.get(a.modelId)?.length ?? 0));
    const cap = budget?.capUsdPerHour ?? budget?.cap ?? 0;
    const spent = budget?.spentLastHour ?? 0;
    fill(lower,
      Object.entries(providers).filter(([, p]) => p.state === "paused").map(([id, p]) => h("div.alarm", {}, icon("wrath", { size: 22 }), h("div", {}, h("strong", {}, PROVIDERS[id] ?? id), h("p", {}, describeTrouble(p.trouble)), p.reason && h("small", {}, p.reason), p.retryInMs > 0 && h("small", {}, capitalize(t("minds.retry", { n: wait(p.retryInMs) })))))),
      budget && isLive(minds) && h("div.ledger", {},
        h("div.sum", {}, h("span", {}, t("minds.budget")), h("strong", {}, t("minds.budgetOf", { spent: formatMoney(spent), cap: formatMoney(cap) }))),
        h("div.beam", { style: { "--v": `${Math.min(100, (spent / Math.max(1e-6, cap)) * 100)}%` } }),
        h("p", {}, t("minds.total", { total: formatMoney(budget.totalUsd ?? minds.costUsd), calls: formatNumber(minds.calls ?? 0) }), minds.inFlight > 0 && `. ${t("minds.active", { n: minds.inFlight })}`),
        spent >= cap * 0.98 && cap > 0 && h("p", {}, t("minds.capped"))),
      isLive(minds) && h("ul.brains", {}, rows.map((m) => {
        const folk = people.get(m.modelId)?.map((c) => c.name) ?? [];
        const facts = [m.calls > 0 && t("minds.calls", { n: formatNumber(m.calls) }), m.avgMs > 0 && t("minds.speed", { n: formatNumber(m.avgMs / 1000, 1) }), m.errors > 0 && t("minds.errors", { n: m.errors }), m.costUsd > 0 && formatMoney(m.costUsd), m.retryInMs > 0 && t("minds.retry", { n: wait(m.retryInMs) })].filter(Boolean);
        const ill = ["benched", "paused", "missing"].includes(m.state) && (m.reason || m.lastError);
        return h("li", { class: m.state }, h("span.seal", { style: { "--tone": m.color ?? "#888" } }), h("strong", {}, mindName(m.modelId, m.name)), h("span.health", {}, t(`minds.health.${m.state ?? "idle"}`)),
          h("p", {}, folk.length ? t("minds.thinksFor", { names: folk.join(", ") }) : t("minds.nobody"), ill && h("span", { style: { display: "block" }, title: ill }, describeTrouble(m.trouble)), facts.length > 0 && h("span", { style: { display: "block" } }, facts.join(", "))));
      })));
  }
  const off = state.on("patch", (data) => data.minds && render());
  render();
  return { node, dispose: off };
}
