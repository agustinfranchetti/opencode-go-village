import { AVATAR_FORMS } from "/shared/content.js";
import { t, tEnum, tList } from "../i18n.js";
import { fill, h, isTouch, setText } from "./dom.js";
import { icon } from "./icons.js";
import { portrait } from "./portrait.js";
import { troubleOf } from "./trouble.js";
import { closeButton } from "./widgets.js";

const SILENCE_MS = 45000;
const DEED_MS = 14000;
const FAITH_STEP = 0.035;
const SUGGESTIONS = 4;
const SHOWN = 40;
const SCRIPTED_MS = 180000;
const ATTEND_MS = 4000;
const IDLE_MS = 60000;

export function createConversations({ state, net, explain }) {
  const threads = new Map();
  const listeners = new Set();
  let warnedAt = -Infinity;

  const threadOf = (id) => {
    if (!threads.has(id)) threads.set(id, { lines: [], waiting: false, timer: 0, recalled: false, answeredAt: 0, belief: null });
    return threads.get(id);
  };
  const changed = (id) => listeners.forEach((fn) => fn(id));
  const settle = (thread) => {
    thread.waiting = false;
    clearTimeout(thread.timer);
  };

  function noteDeed(e) {
    const thread = threads.get(e.from);
    if (!thread?.answeredAt || performance.now() - thread.answeredAt > DEED_MS || e.source !== "mind" || !e.label) return;
    thread.answeredAt = 0;
    thread.lines.push({ aside: t("talk.goes", { name: state.nameOf(e.from), what: e.label.toLowerCase() }), glyph: "next" });
    changed(e.from);
  }

  function noteBelief(id, thread) {
    const now = state.citizens.get(id)?.belief;
    const before = thread.belief;
    thread.belief = null;
    if (!now || !before) return;
    const faith = (now.faith ?? 0) - before.faith;
    const fear = (now.fear ?? 0) - before.fear;
    const key = faith > FAITH_STEP ? "talk.moreFaith" : faith < -FAITH_STEP ? "talk.lessFaith" : fear > FAITH_STEP ? "talk.moreFear" : null;
    if (!key) return;
    thread.lines.push({ aside: t(key, { name: state.nameOf(id) }), glyph: key === "talk.moreFear" ? "wrath" : "bless" });
    changed(id);
  }

  return {
    threadOf,
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    clear() {
      for (const thread of threads.values()) clearTimeout(thread.timer);
      threads.clear();
    },
    event(e) {
      if (e.type === "task") return noteDeed(e);
      if (e.type !== "say" || e.to !== "player" || e.greeting) return;
      const thread = threadOf(e.from);
      settle(thread);
      thread.answeredAt = performance.now();
      setTimeout(() => noteBelief(e.from, thread), 1200);
      thread.lines.push({ text: e.text, tone: e.tone });
      if (e.scripted && performance.now() - warnedAt > SCRIPTED_MS) {
        warnedAt = e.scripted === "offline" ? Infinity : performance.now();
        thread.lines.push({ aside: t(`talk.scripted.${e.scripted}`), glyph: "minds", capped: e.scripted === "budget" });
      }
      changed(e.from);
    },
    async recall(id) {
      const thread = threadOf(id);
      if (thread.recalled) return;
      thread.recalled = true;
      try {
        const { events } = await net.history({ types: ["say", "playerSay"], limit: 400 });
        const past = events.map((e) => e.data).filter((e) => (e.type === "playerSay" ? e.to === id : e.from === id && e.to === "player" && !e.greeting));
        const known = thread.lines.length;
        if (past.length <= known) return;
        thread.lines = past.slice(-30).map((e) => ({ mine: e.type === "playerSay", text: e.text, tone: e.tone }));
        changed(id);
      } catch {}
    },
    async send(id, text, speak) {
      const thread = threadOf(id);
      const belief = state.citizens.get(id)?.belief;
      thread.belief = belief ? { faith: belief.faith ?? 0, fear: belief.fear ?? 0 } : null;
      thread.lines.push({ mine: true, text });
      thread.waiting = true;
      clearTimeout(thread.timer);
      thread.timer = setTimeout(() => {
        thread.waiting = false;
        thread.lines.push({ aside: t("talk.silence", { name: state.nameOf(id) }) });
        changed(id);
      }, SILENCE_MS);
      changed(id);
      try {
        const reply = await speak(id, text);
        if (reply?.ok === false) throw Object.assign(new Error(reply.reason), { reason: reply.reason });
      } catch (error) {
        settle(thread);
        const failed = thread.lines.findLast((line) => line.mine && line.text === text);
        if (failed) failed.lost = true;
        thread.lines.push({ aside: error.reason ? t("talk.refused", { reason: error.reason }) : error.code === "dead" ? t("talk.gone", { name: state.nameOf(id) }) : explain(error) });
        changed(id);
      }
    },
  };
}

function suggestionsFor(c, { inPerson, spoken, state }) {
  const trouble = troubleOf(c);
  const partner = state.citizens.get(c.partnerId);
  const friend = Object.entries(c.relations ?? {}).filter(([id]) => state.citizens.get(id)?.alive).sort((a, b) => Math.abs(b[1].affinity) - Math.abs(a[1].affinity))[0];
  const other = partner ?? (friend && Math.abs(friend[1].affinity) > 0.12 ? state.citizens.get(friend[0]) : null);
  const pool = [
    ...(trouble ? tList(`talk.about.${trouble.id}`) : []),
    ...tList("talk.quick.first"),
    ...(other ? [t("talk.quick.other", { name: other.name })] : []),
    ...tList(inPerson ? "talk.quick.near" : "talk.quick.sky"),
    ...tList("talk.quick.more"),
    ...tList("talk.quick.orders"),
  ];
  return [...new Set(pool)].filter((line) => !spoken.has(line)).slice(0, SUGGESTIONS);
}

export function createDialogue({ id, state, conversations, speak, attend, onclose, oncap, inPerson }) {
  const citizen = () => state.citizens.get(id);
  const { name } = citizen();
  const short = name.split(" ")[0];
  const log = h("div.chat.scroll", { role: "log", "aria-live": "polite", "aria-label": t("talk.with", { name }), tabindex: "0" });
  const frame = h("div.frame");
  const sense = h("p.mood");
  const doing = h("p");
  const input = h("input.field", { type: "text", maxlength: 500, autocomplete: "off", enterkeyhint: "send", placeholder: t("talk.placeholder", { name: short }), "aria-label": t("talk.placeholder", { name: short }) });
  const quick = h("div.quick", { role: "group", "aria-label": t("talk.ideas") });
  const node = h("section.dialogue.card.leaf", { role: "dialog", "aria-label": t("talk.with", { name }) },
    h("header", {}, frame, h("div.who", {}, h("h2", {}, name), doing, sense), closeButton(onclose)),
    h("div.speech.gesso", {}, log, quick,
      h("form.speak", {
        onsubmit: (event) => {
          event.preventDefault();
          say(input.value);
        },
      }, input, h("button.btn.gold", { type: "submit" }, t("talk.send")))));

  function say(text) {
    const clean = text.trim();
    if (!clean || conversations.threadOf(id).waiting) return;
    input.value = "";
    conversations.send(id, clean, speak);
    if (!isTouch()) input.focus({ preventScroll: true });
  }

  let attendedAt = -Infinity;
  let activeAt = performance.now();
  function hold() {
    if (performance.now() - attendedAt < ATTEND_MS || conversations.threadOf(id).waiting) return;
    attendedAt = performance.now();
    attend(id);
  }
  const stir = () => (activeAt = performance.now());
  const stay = () => performance.now() - activeAt < IDLE_MS && !conversations.threadOf(id).waiting && attend(id, true);
  const vigil = inPerson ? setInterval(stay, ATTEND_MS) : 0;
  input.addEventListener("input", hold);
  for (const kind of ["pointermove", "pointerdown", "keydown", "wheel"]) node.addEventListener(kind, stir, { passive: true });
  if (inPerson) hold();

  const bubbles = new Map();
  const hush = h("p.aside");
  const thinking = h("p.waiting", {}, icon("need", { size: 22 }), t("talk.waiting", { name: short }));
  const bubbleOf = (line) => (line.aside ? h("p.aside", {}, line.glyph && icon(line.glyph, { size: 17 }), line.aside, line.capped && h("button.btn", { type: "button", onclick: oncap }, t("cap.change"))) : h("p.said", { class: line.mine ? "mine" : line.tone ?? "" }, h("span.sr", {}, `${line.mine ? t("talk.you") : name}: `), line.text));

  let offered = "";
  function renderQuick(lines, waiting) {
    const ideas = suggestionsFor(citizen(), { inPerson, state, spoken: new Set(lines.filter((line) => line.mine).map((line) => line.text)) });
    const key = ideas.join("|");
    if (key !== offered) {
      offered = key;
      fill(quick, ideas.map((line) => h("button.chip", { type: "button", onclick: () => say(line) }, line)));
      quick.scrollLeft = 0;
    }
    for (const chip of quick.children) chip.disabled = waiting;
  }

  function render() {
    if (!citizen()) return;
    const { lines, waiting } = conversations.threadOf(id);
    const shown = lines.slice(-SHOWN);
    for (const [line, bubble] of bubbles) {
      if (shown.includes(line)) continue;
      bubble.remove();
      bubbles.delete(line);
    }
    for (const line of shown) {
      if (!bubbles.has(line)) bubbles.set(line, bubbleOf(line));
      const bubble = bubbles.get(line);
      if (!log.contains(bubble)) log.append(bubble);
      bubble.classList.toggle("lost", Boolean(line.lost));
    }
    hush.remove();
    thinking.remove();
    if (waiting) log.append(thinking);
    else if (!lines.length) log.append(hush);
    log.scrollTop = log.scrollHeight;
    renderQuick(lines, waiting);
  }

  let faceKey = "";
  function renderSitter() {
    const c = citizen();
    if (!c || c.alive === false) return onclose();
    const key = `${Math.floor((c.mood ?? 0.5) * 5)}|${c.sleeping}|${Math.round((c.belief?.faith ?? 0) * 12)}`;
    if (key !== faceKey) {
      faceKey = key;
      fill(frame, portrait(c, { size: 86 }));
    }
    setText(doing, troubleOf(c)?.text ?? tEnum("mood", Math.min(4, Math.max(0, Math.floor((c.mood ?? 0.5) * 5)))));
    const { avatar } = state;
    const gone = inPerson && avatar?.active && Math.hypot(c.x - avatar.x, c.y - avatar.y) > (AVATAR_FORMS[avatar.form] ?? AVATAR_FORMS.human).reach + 1;
    setText(hush, t(gone ? "talk.empty.gone" : inPerson ? "talk.empty.near" : "talk.empty"));
    setText(sense, gone ? t("talk.left") : c.react && c.react !== "ignore" ? t(`react.${c.react}`) : t(inPerson ? "talk.near" : "talk.sky"));
  }

  const offs = [conversations.onChange((who) => who === id && render()), state.on("tick", renderSitter)];
  render();
  renderSitter();
  conversations.recall(id);
  return { id, node, focus: () => (isTouch() ? log : input).focus({ preventScroll: true }), dispose() {
    clearInterval(vigil);
    offs.forEach((off) => off());
  } };
}
