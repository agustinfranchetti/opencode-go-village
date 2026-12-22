import { t, tList } from "../i18n.js";
import { fill, h, setText } from "./dom.js";
import { icon } from "./icons.js";
import { portrait } from "./portrait.js";
import { closeButton } from "./widgets.js";

const SILENCE_MS = 45000;

export function createConversations({ state, net }) {
  const threads = new Map();
  const listeners = new Set();

  const threadOf = (id) => {
    if (!threads.has(id)) threads.set(id, { lines: [], waiting: false, timer: 0, recalled: false });
    return threads.get(id);
  };
  const changed = (id) => listeners.forEach((fn) => fn(id));
  const settle = (thread) => {
    thread.waiting = false;
    clearTimeout(thread.timer);
  };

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
      if (e.type !== "say" || e.to !== "player") return;
      const thread = threadOf(e.from);
      if (!e.greeting) settle(thread);
      thread.lines.push({ text: e.text, tone: e.tone });
      changed(e.from);
    },
    async recall(id) {
      const thread = threadOf(id);
      if (thread.recalled) return;
      thread.recalled = true;
      try {
        const { events } = await net.history({ types: ["say", "playerSay"], limit: 400 });
        const past = events.map((e) => e.data).filter((e) => (e.type === "playerSay" ? e.to === id : e.from === id && e.to === "player"));
        const known = thread.lines.length;
        if (past.length <= known) return;
        thread.lines = past.slice(-30).map((e) => ({ mine: e.type === "playerSay", text: e.text, tone: e.tone }));
        changed(id);
      } catch {}
    },
    async send(id, text, speak) {
      const thread = threadOf(id);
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
        thread.lines.push({ aside: error.reason || t(error.code === "dead" ? "talk.gone" : "app.failed", { name: state.nameOf(id) }) });
        changed(id);
      }
    },
  };
}

export function createDialogue({ id, state, conversations, speak, onclose, inPerson }) {
  const citizen = () => state.citizens.get(id);
  const name = citizen().name;
  const short = name.split(" ")[0];
  const log = h("div.chat.scroll", { role: "log", "aria-live": "polite", "aria-label": t("talk.with", { name }) });
  const frame = h("div.frame");
  const sense = h("p");
  const input = h("input.field", { type: "text", maxlength: 500, autocomplete: "off", enterkeyhint: "send", placeholder: t("talk.placeholder", { name: short }), "aria-label": t("talk.placeholder", { name: short }) });
  const quick = h("div.quick", {}, tList("talk.quick").map((line) => h("button.chip", { type: "button", onclick: () => say(line) }, line)));
  const node = h("section.dialogue.leaf", { role: "dialog", "aria-label": t("talk.with", { name }) },
    h("div.sitter", {}, frame, sense),
    h("div.speech.gesso", {}, h("header", {}, h("h2", {}, name), closeButton(onclose)), log, quick,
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
    input.focus({ preventScroll: true });
  }

  function render() {
    const { lines, waiting } = conversations.threadOf(id);
    fill(log,
      !lines.length && !waiting && h("p.aside", {}, t("talk.empty")),
      lines.slice(-40).map((line) => (line.aside ? h("p.aside", {}, line.aside) : h("p.said", { class: line.mine ? "mine" : line.tone ?? "" }, h("span.sr", {}, `${line.mine ? t("talk.you") : name}: `), line.text))),
      waiting && h("p.waiting", {}, icon("need", { size: 22 }), t("talk.waiting", { name: short })));
    log.scrollTop = log.scrollHeight;
    for (const chip of quick.children) chip.disabled = waiting;
  }

  let faceKey = "";
  function renderSitter() {
    const c = citizen();
    if (!c) return onclose();
    const key = `${Math.floor((c.mood ?? 0.5) * 5)}|${c.sleeping}|${Math.round((c.belief?.faith ?? 0) * 12)}`;
    if (key !== faceKey) {
      faceKey = key;
      fill(frame, portrait(c, { size: 118 }));
    }
    setText(sense, c.react && c.react !== "ignore" ? t(`react.${c.react}`) : t(inPerson ? "talk.near" : "talk.sky"));
  }

  const offs = [conversations.onChange((who) => who === id && render()), state.on("tick", renderSitter)];
  render();
  renderSitter();
  conversations.recall(id);
  return { id, node, focus: () => input.focus({ preventScroll: true }), dispose: () => offs.forEach((off) => off()) };
}
