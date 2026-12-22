import { capitalize, formatMoney, formatNumber, t } from "../i18n.js";
import { mindName } from "./describe.js";
import { fill, h, setText } from "./dom.js";
import { icon } from "./icons.js";
import { drawer } from "./widgets.js";

export const PROVIDERS = { opencode: "OpenCode Go", vercel: "Vercel AI Gateway" };
const KEYS = [
  ["opencode", "OPENCODE_API_KEY=", "https://opencode.ai/docs/go"],
  ["vercel", "AI_GATEWAY_API_KEY=", "https://vercel.com/docs/ai-gateway"],
];
const PRESETS = [0.6, 1, 2, 4, "off"];
const GIVES = {
  opencode: { 0.6: [91, 5], 1: [92, 8], 2: [93, 20], 4: [95, 38], off: [97, 45, 5, 10] },
  vercel: { 0.6: [73, 3], 1: [88, 5], 2: [92, 12], 4: [95, 23], off: [96, 44, 8, 14] },
  both: { 0.6: [86, 4], 1: [89, 7], 2: [95, 16], 4: [95, 35], off: [97, 46, 6, 12] },
};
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

const isCapped = (budget) => budget?.capUsdPerHour > 0 && budget.remainingUsd <= budget.capUsdPerHour * 0.05;
const capText = (cap) => (cap === null ? t("cap.off") : t("cap.per", { n: formatMoney(cap) }));

function capControl({ state, net, actions }) {
  let pending = false;
  let shown = "";
  const givesOf = () => {
    const services = Object.keys(state.minds?.providers ?? {});
    return GIVES[services.length > 1 ? "both" : services[0]] ?? GIVES.opencode;
  };

  async function choose(cap) {
    if (pending) return;
    pending = true;
    update();
    try {
      const reply = await net.budget(cap);
      state.minds = { ...state.minds, budget: reply.budget };
      const text = capText(reply.budget.capUsdPerHour);
      actions.toast(t(reply.saved ? "cap.done" : "cap.unsaved", { cap: text }), { bad: !reply.saved, glyph: reply.saved ? "minds" : undefined });
      input.value = "";
      hint.textContent = "";
    } catch (error) {
      actions.toast(actions.explain(error), { bad: true });
    }
    pending = false;
    update();
  }

  const rule = h("p", { "aria-live": "polite" });
  const rows = PRESETS.map((cap) => {
    const gives = h("small");
    const button = h("button", { type: "button", onclick: () => choose(cap) }, h("strong", {}, capText(cap === "off" ? null : cap)), gives);
    return { cap, button, gives };
  });
  const back = h("button.btn", { type: "button", onclick: () => choose("env") });
  const input = h("input.field", { type: "text", inputmode: "decimal", autocomplete: "off", enterkeyhint: "done", maxlength: 8, placeholder: "1,50", "aria-label": t("cap.custom") });
  const hint = h("p.muted", { role: "status" });
  const typed = () => {
    const text = input.value.trim().replace(/^(us)?\$\s*/i, "").replace(",", ".");
    const value = Number(text);
    return /^\d*\.?\d+$|^\d+\.$/.test(text) && value <= 1000 ? value : null;
  };
  function forecast() {
    const value = typed();
    if (!input.value.trim()) return "";
    if (value === null) return t("cap.bad");
    if (value === 0) return t("cap.zero");
    const known = PRESETS.filter((cap) => cap !== "off");
    if (known.includes(value)) return givesText(value);
    const below = known.findLast((cap) => cap < value);
    const above = known.find((cap) => cap > value);
    return t(below === undefined ? "cap.less" : above === undefined ? "cap.more" : "cap.between", { a: formatMoney(below ?? above), b: formatMoney(above ?? below) });
  }
  const givesText = (cap) => {
    const [talk, plan, usd, most] = givesOf()[cap];
    return `${t("cap.gives", { talk, plan })}${usd ? ` ${t("cap.runs", { usd, most })}` : ""}`;
  };
  input.addEventListener("input", () => (hint.textContent = forecast()));

  const node = h("section.cap", {},
    h("h3", { tabindex: "-1" }, t("cap.title")), rule,
    h("div.caps", { role: "group", "aria-label": t("cap.title") }, rows.map((row) => row.button)),
    h("form.capform", { onsubmit: (event) => {
      event.preventDefault();
      const value = typed();
      if (value === null) return void ((hint.textContent = t("cap.bad")), input.focus());
      choose(value);
    } }, h("label", {}, h("span", {}, t("cap.custom")), h("span.money", {}, "US$", input)), h("button.btn.gold", { type: "submit" }, t("cap.set"))),
    hint, back, h("p.muted", {}, t("cap.note")));

  function update() {
    const budget = isLive(state.minds) ? state.minds.budget : null;
    const key = JSON.stringify([pending, budget?.capUsdPerHour, budget?.source, budget?.envUsdPerHour, Object.keys(state.minds?.providers ?? {})]);
    if (key === shown) return;
    shown = key;
    node.hidden = !budget;
    if (!budget) return;
    const inGame = budget.source === "game";
    setText(rule, t(inGame ? "cap.from.game" : "cap.from.env", { cap: capText(budget.capUsdPerHour), env: capText(budget.envUsdPerHour) }));
    for (const { cap, button, gives } of rows) {
      button.setAttribute("aria-pressed", String((cap === "off" ? null : cap) === budget.capUsdPerHour));
      button.setAttribute("aria-disabled", String(pending));
      setText(gives, givesText(cap));
    }
    setText(back, t("cap.back", { env: capText(budget.envUsdPerHour) }));
    back.hidden = !inGame;
  }
  update();
  return { node, update, reveal: () => {
    node.scrollIntoView({ block: "start" });
    node.firstChild.focus({ preventScroll: true });
  } };
}

export function createMinds({ state, net, actions, onclose, at }) {
  const { node, page } = drawer({ title: t("minds.title"), right: true, onclose });
  const banner = h("div.verdict", { role: "status" });
  const guide = h("div");
  const upper = h("div");
  const lower = h("div");
  const cap = capControl({ state, net, actions });
  fill(page, banner, guide, upper, cap.node, lower);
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
      fill(guide, verdict === "offline" && howTo({ demo }));
    }
    const rows = models.length ? [...models] : [...people].map(([modelId, folk]) => ({ modelId, name: folk[0].modelName ?? modelId, color: folk[0].color, state: "idle" }));
    rows.sort((a, b) => (people.get(b.modelId)?.length ?? 0) - (people.get(a.modelId)?.length ?? 0));
    cap.update();
    fill(upper,
      Object.entries(providers).filter(([, p]) => p.state === "paused").map(([id, p]) => h("div.alarm", {}, icon("wrath", { size: 22 }), h("div", {}, h("strong", {}, PROVIDERS[id] ?? id), h("p", {}, describeTrouble(p.trouble)), p.reason && h("small", {}, p.reason), p.retryInMs > 0 && h("small", {}, capitalize(t("minds.retry", { n: wait(p.retryInMs) })))))),
      budget && isLive(minds) && h("div.ledger", {},
        h("div.sum", {}, h("span", {}, t("minds.now")), h("strong", {}, capText(budget.usdPerHourNow))),
        budget.capUsdPerHour > 0 && h("div.beam", { style: { "--v": `${Math.min(100, (1 - budget.remainingUsd / budget.capUsdPerHour) * 100)}%` } }),
        h("p", {}, t("minds.lastHour", { spent: formatMoney(budget.spentLastHour), total: formatMoney(budget.totalUsd), calls: formatNumber(minds.calls ?? 0) }), budget.capUsdPerHour > 0 && ` ${t("minds.left", { left: formatMoney(budget.remainingUsd) })}`, minds.inFlight > 0 && ` ${t("minds.active", { n: minds.inFlight })}.`),
        isCapped(budget) && h("p", {}, t("minds.capped")))),
    fill(lower,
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
  return { node, dispose: off, focus: () => (at === "cap" || isCapped(state.minds?.budget)) && !cap.node.hidden && cap.reveal() };
}
