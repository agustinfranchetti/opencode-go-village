import { capitalize, t } from "../i18n.js";
import { fill, h } from "./dom.js";
import { icon } from "./icons.js";
import { CATEGORIES, nearestPerson, TOOLS, tilePicked } from "./powers.js";
import { isLive } from "./minds.js";
import { closeButton, consentRow, readingNote } from "./widgets.js";

const SLOW_MS = 6000;

export function createGodbar({ state, net, view, actions, describe, audio }) {
  let category = null;
  let active = null;
  const shelf = h("div.shelf.leaf", { hidden: true, role: "menu" });
  const tray = h("section.tray.leaf.lacquered", { hidden: true });
  const niches = new Map();

  function openCategory(id) {
    if (active) putDown();
    category = category === id ? null : id;
    for (const [key, button] of niches) button.setAttribute("aria-expanded", String(key === category));
    shelf.hidden = !category;
    if (!category) return;
    const { powers } = CATEGORIES.find((c) => c.id === category);
    shelf.setAttribute("aria-label", t(`gods.${category}`));
    fill(shelf, powers.map((power) => h("button.relic", { type: "button", role: "menuitem", dataset: { power }, onclick: () => take(power) }, icon(power, { size: 28 }), t(`power.${power}`))));
    audio.play("tick");
  }

  function take(power, preset) {
    if (active) release();
    const spec = TOOLS[power];
    const line = h("p.prompt", { role: "status", "aria-live": "polite" });
    const ctx = {
      power, state, spec,
      params: { ...spec.params },
      selected: () => {
        const citizen = state.selectedCitizen();
        return citizen && citizen.alive !== false ? citizen.id : null;
      },
      set(changes) {
        Object.assign(ctx.params, changes);
        aim(ctx);
      },
      say(text, good) {
        fill(line, icon(good ? "check" : "close", { size: 18 }), text);
        clearTimeout(ctx.timer);
        ctx.timer = setTimeout(() => active === ctx && prompt(ctx), good ? 3200 : 2600);
      },
      async apply(extra) {
        if (power === "law" && !ctx.params.effect) {
          clearTimeout(ctx.timer);
          fill(line, icon("minds", { size: 18 }), t("will.working"));
        }
        const { ok, text } = await actions.power({ power, ...ctx.params, ...extra }, { quiet: true });
        if (active === ctx) ctx.say(text, ok);
        if (ok && spec.once) setTimeout(() => active === ctx && putDown(), 1100);
        return ok;
      },
      redraw: () => draw(ctx),
    };
    Object.assign(ctx.params, spec.start?.(ctx), preset);
    ctx.line = line;
    ctx.controls = h("div.controls");
    active = ctx;
    shelf.hidden = true;
    tray.hidden = false;
    if (!category || !CATEGORIES.find((c) => c.id === category).powers.includes(power)) {
      category = CATEGORIES.find((c) => c.powers.includes(power)).id;
      for (const [key, button] of niches) button.setAttribute("aria-expanded", String(key === category));
    }
    draw(ctx);
    aim(ctx);
    audio.play("tick");
  }

  function prompt(ctx) {
    const text = ctx.spec.prompt?.(ctx);
    if (text) fill(ctx.line, icon("hand", { size: 18 }), text);
    else fill(ctx.line);
  }

  function draw(ctx) {
    prompt(ctx);
    fill(tray, h("header", {}, icon(ctx.power, { size: 32 }), h("div", {}, h("h2", {}, t(`power.${ctx.power}`)), h("p", {}, t(`power.${ctx.power}.hint`))), ctx.line, closeButton(putDown)),
      ctx.controls);
    fill(ctx.controls, ctx.spec.controls?.(ctx));
    tray.setAttribute("aria-label", t(`power.${ctx.power}`));
  }

  const aim = (ctx) => view.setTool(ctx.spec.tool?.(ctx) ?? { kind: "select" });

  function release() {
    clearTimeout(active?.timer);
    active = null;
    view.setTool({ kind: "select" });
  }

  function putDown() {
    release();
    tray.hidden = true;
    category = null;
    for (const button of niches.values()) button.setAttribute("aria-expanded", "false");
  }

  function back() {
    if (active) {
      const from = category;
      putDown();
      openCategory(from);
      return true;
    }
    if (category) {
      openCategory(category);
      return true;
    }
    return false;
  }

  for (const { id, icon: glyph } of CATEGORIES) {
    niches.set(id, h("button.niche", { type: "button", "aria-expanded": "false", onclick: () => openCategory(id) }, icon(glyph, { size: 29 }), h("span", {}, t(`gods.${id}`))));
  }

  const off = state.on("patch", (data) => {
    if (!active?.spec.live || !(data.citizens || data.buildings || data.removedBuildings || data.society)) return;
    const fresh = h("div", {}, active.spec.controls(active));
    if (fresh.textContent !== active.controls.textContent) active.controls.replaceChildren(...fresh.childNodes);
  });

  const will = createWill({ state, net, describe, actions, audio });
  const doorway = h("button.doorway", { type: "button", "aria-label": t("gods.descendLong"), onclick: () => actions.openDescend() }, h("span.arch", {}, icon("human", { size: 48 }), t("gods.descend")));
  const altar = h("div.altar", {}, h("div.niches.leaf", {}, [...niches.values()]), doorway);
  const node = h("section.predella", { "aria-label": t("gods.bar") }, will.answer, shelf, tray, will.node, altar);

  return {
    node, take, back, active: () => Boolean(active || category), reserve: () => altar.offsetHeight + 80, putDown, focusWill: () => will.focus(),
    openIndex: (i) => CATEGORIES[i] && openCategory(CATEGORIES[i].id),
    pick(pick) {
      if (!active?.spec.pick) return Boolean(active?.spec.drop);
      active.spec.pick(active, active.spec.people && !pick.citizen ? { ...pick, citizen: nearestPerson(state, pick) } : pick);
      return true;
    },
    pickPerson(citizen) {
      if (!active?.spec.pick || active.spec.pick === tilePicked) return false;
      active.spec.pick(active, { citizen });
      return true;
    },
    drop(event) {
      if (!active?.spec.drop) return false;
      active.spec.drop(active, event);
      return true;
    },
    dispose() {
      off();
      will.dispose();
      if (active) release();
    },
  };
}

function createWill({ state, net, describe, actions, audio }) {
  const past = [];
  let cursor = 0;
  let hideTimer = 0;
  let slowTimer = 0;
  let example = 0;
  const input = h("input", { type: "text", maxlength: 600, autocomplete: "off", enterkeyhint: "send", "aria-label": t("will.label"), placeholder: t("will.placeholder") });
  const send = h("button", { type: "submit", "aria-label": t("will.send"), title: t("will.send") }, icon("bless", { size: 25 }));
  const answer = h("div.answer.gesso", { hidden: true, role: "status", "aria-live": "polite" });
  const form = h("form.will.gesso", { onsubmit: submit }, input, send);

  const rotate = setInterval(() => {
    if (document.activeElement === input || input.value) return;
    const people = state.living();
    const list = t("will.examples", { name: people.length ? people[example % people.length].name.split(" ")[0] : "Mira" }).split("|");
    input.placeholder = example % 3 === 0 ? t("will.placeholder") : list[example % list.length];
    example++;
  }, 5000);

  input.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    const next = cursor + (event.key === "ArrowUp" ? -1 : 1);
    if (next < 0 || next > past.length) return;
    event.preventDefault();
    cursor = next;
    input.value = past[cursor] ?? "";
  });

  function hide() {
    clearTimeout(hideTimer);
    answer.hidden = true;
  }

  function show(title, rows = [], more = [], { stays = false, onclose = hide } = {}) {
    clearTimeout(slowTimer);
    clearTimeout(hideTimer);
    fill(answer, h("h2", {}, title), rows.length > 0 && h("ul", {}, rows), more, closeButton(onclose));
    answer.hidden = false;
    if (!stays) hideTimer = setTimeout(hide, 9000 + rows.length * 2000);
  }
  answer.addEventListener("pointerenter", () => clearTimeout(hideTimer));

  async function carry(asking, text = null) {
    form.classList.add("busy");
    send.disabled = true;
    input.setAttribute("aria-busy", "true");
    show(t("will.working"), [], [], { stays: true });
    slowTimer = setTimeout(() => show(t("will.slow"), [], [], { stays: true }), SLOW_MS);
    try {
      const reply = await asking;
      if ((reply.ok || reply.ask) && input.value.trim() === text) input.value = "";
      tell(reply);
    } catch (error) {
      show(actions.explain(error));
    } finally {
      form.classList.remove("busy");
      send.disabled = false;
      input.removeAttribute("aria-busy");
    }
  }

  function tell(reply) {
    const alone = readingNote(reply, { live: isLive(state.minds), changeCap: actions.changeCap });
    if (reply.ask) return show(reply.ask.text, [], [consentRow((yes) => carry(net.answerWill(reply.ask.id, yes))), alone], { stays: true, onclose: () => carry(net.answerWill(reply.ask.id, false)) });
    const done = reply.results.filter((r) => r.ok);
    const rows = [
      ...describe.deeds(reply.results).map((text) => h("li", {}, icon("check", { size: 19 }), capitalize(text))),
      ...reply.results.filter((r) => !r.ok).map((r) => h("li.no", {}, icon("close", { size: 19 }), `${t(`power.${r.power}`)}: ${describe.failure(r)}`)),
    ];
    const title = !reply.results.length ? reply.note || t("will.nothing") : done.length === reply.results.length ? t("will.done") : done.length ? t("will.partly") : t("will.failed");
    if (reply.note && rows.length) rows.push(h("li", {}, icon("light", { size: 19 }), reply.note));
    show(title, rows, [alone]);
    if (reply.ok) input.blur();
    if (done.length) {
      audio.play("deed");
      actions.willDone?.(done);
    }
  }

  function submit(event) {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || form.classList.contains("busy")) return;
    past.push(text);
    cursor = past.length;
    const { selection } = state;
    carry(net.will(text, selection ? { [selection.kind]: selection.id } : {}), text);
  }

  return { node: form, answer, focus: () => input.focus(), dispose: () => { clearInterval(rotate); clearTimeout(hideTimer); clearTimeout(slowTimer); } };
}
