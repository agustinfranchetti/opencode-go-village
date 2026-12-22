import { getLanguage, LANGUAGES, t } from "../i18n.js";
import { h, isTouch, trapFocus } from "./dom.js";
import { icon } from "./icons.js";
import { chipGroup, closeButton, slider, switchRow } from "./widgets.js";

function sheet({ title, sub, onclose, class: extra = "" }, ...content) {
  const page = h("div.page.gesso.scroll", {}, content);
  const panel = h("div.sheet.leaf", { class: extra, role: "dialog", "aria-modal": "true", "aria-label": title }, h("header", {}, h("div", {}, h("h2", {}, title), sub && h("p", {}, sub)), closeButton(onclose)), page);
  const node = h("div.scrim", { onpointerdown: (event) => event.target === node && onclose() }, panel);
  const release = trapFocus(panel);
  return { node, page, panel, focus: () => panel.querySelector("button:not(.shut), input")?.focus(), dispose: release };
}

export function createHelp({ onclose }) {
  const row = (label, ...keys) => h("li", {}, h("span", {}, label), h("span", {}, keys.map((k) => h("kbd", {}, k))));
  return sheet({ title: t("help.title"), onclose },
    h("h3", {}, t("help.sky")),
    h("ul.keys", {},
      row(t("help.drag"), t("key.drag"), "WASD"), row(t("help.rotate"), t("key.right"), "Q", "E"), row(t("help.zoom"), t("key.wheel")), row(t("help.click"), t("key.click")),
      row(t("help.will"), "/"), row(t("help.powers"), "1", "…", "6"), row(t("help.pause"), t("key.space")), row(t("help.speed"), ",", "."),
      row(t("help.talk"), "T"), row(t("help.follow"), "G"), row(t("help.eyes"), "V"), row(t("help.descend"), "B"),
      row(t("help.chronicle"), "C"), row(t("help.rival"), "O"), row(t("help.minds"), "M"), row(t("help.mute"), "N"), row(t("help.back"), t("key.esc")), row(t("help.help"), "?")),
    h("h3", {}, t("help.ground")),
    h("ul.keys", {},
      row(t("help.walk"), "W", "A", "S", "D"), row(t("help.run"), "Shift"), row(t("help.look"), t("key.mouse")), row(t("help.first"), t("key.wheel")),
      row(t("help.interact"), "E"), row(t("help.acts"), "Q"), row(t("help.act"), "1", "…", "9"), row(t("help.back"), t("key.esc"))));
}

export function createSettings({ state, prefs, audio, actions, onclose }) {
  const setting = (label, control) => h("div.setting", {}, h("span", {}, label), control);
  const volume = slider({ min: 0, max: 1, step: 0.05, value: prefs.get("volume"), label: "", format: (v) => `${Math.round(v * 100)}%`, oninput: (v) => prefs.set("volume", v) });
  volume.querySelector("input").setAttribute("aria-label", t("settings.volume"));
  volume.style.cssText = "display:grid;grid-template-columns:0 1fr 48px;align-items:center;gap:8px";
  const seed = h("input.field", { type: "text", maxlength: 60, placeholder: t("settings.newSeed"), "aria-label": t("settings.newSeed") });
  const confirm = h("button.btn.blood", { type: "button", onclick: async () => {
    confirm.disabled = true;
    confirm.textContent = t("settings.founding");
    const ok = await actions.foundAnother(seed.value.trim());
    if (ok) onclose();
    else confirm.disabled = false;
  } }, t("settings.newConfirm"));
  const danger = h("div", { hidden: true, style: { display: "grid", gap: "9px", "margin-top": "10px" } }, h("p", {}, t("settings.newWorldHint")), seed, h("div", {}, confirm));
  const reveal = h("button.btn", { type: "button", "aria-expanded": "false", onclick: () => {
    danger.hidden = !danger.hidden;
    reveal.setAttribute("aria-expanded", String(!danger.hidden));
  } }, icon("seed"), t("settings.newWorld"));
  return sheet({ title: t("settings.title"), onclose },
    setting(t("settings.language"), chipGroup(LANGUAGES.map(([id, text]) => ({ id, text })), getLanguage(), (id) => actions.speak(id), { label: t("settings.language") })),
    setting(t("settings.quality"), chipGroup(["auto", "low", "medium", "high"].map((id) => ({ id, text: t(`settings.quality.${id}`) })), prefs.get("quality"), (id) => prefs.set("quality", id), { label: t("settings.quality") })),
    setting(t("settings.volume"), volume),
    setting(t("settings.sound"), h("div", {}, switchRow(t("settings.sound"), prefs.get("sound"), (on) => prefs.set("sound", on)), switchRow(t("settings.music"), prefs.get("music"), (on) => prefs.set("music", on)))),
    setting(t("settings.comfort"), h("div", {}, switchRow(t("settings.bigText"), prefs.get("bigText"), (on) => prefs.set("bigText", on)), switchRow(t("settings.calm"), prefs.get("calm"), (on) => prefs.set("calm", on)))),
    h("p", { style: { margin: "16px 0 0" } }, h("button.btn", { type: "button", onclick: () => {
      onclose();
      actions.replayIntro();
    } }, icon("book"), t("settings.intro"))),
    h("h3", {}, t("settings.world")), h("p.muted", {}, t("settings.seed", { seed: state.world.seed })), h("div", { style: { "margin-top": "10px" } }, reveal), danger);
}

export function createDescend({ state, prefs, where, onclose, onchoose }) {
  const name = h("input.field", { type: "text", maxlength: 40, value: prefs.get("avatarName"), placeholder: t("descend.namePlaceholder"), "aria-label": t("descend.name") });
  return sheet({ title: t("descend.title"), sub: t("descend.sub"), onclose, class: "incarnate" },
    h("div.triptych", {}, ["human", "giant", "light"].map((form) => h("button.wingpanel", { type: "button", class: form, dataset: { form }, onclick: () => {
      prefs.set("avatarName", name.value.trim());
      onchoose(form, name.value.trim());
    } }, icon(form, { size: 86 }), h("strong", {}, t(`descend.${form}`)), h("span", {}, t(`descend.${form}.text`))))),
    h("div.foot", {}, h("label", {}, t("descend.name"), name), h("p.muted", {}, t("descend.where", { where }))));
}

export function createTitle({ prefs, actions, onenter }) {
  const nimbus = document.createElement("canvas");
  nimbus.className = "nimbus";
  nimbus.width = nimbus.height = 460;
  paintNimbus(nimbus);
  const status = h("p.status", { role: "status" }, t("app.connecting"));
  const enter = h("button.btn.gold", { type: "button", hidden: true, onclick: () => onenter() }, t(prefs.get("met") ? "title.resume" : "title.enter"));
  const node = h("section.title.solid", {}, h("div.inner", {}, nimbus, h("h1", {}, "Agent Village"), h("p", {}, t("title.tagline")), status, enter,
    h("div.tongues", {}, chipGroup(LANGUAGES.map(([id, text]) => ({ id, text })), getLanguage(), (id) => actions.speak(id)))));
  return {
    node,
    say(text) {
      status.textContent = text;
    },
    ready(text) {
      node.classList.remove("solid");
      status.textContent = text;
      if (enter.hidden) {
        enter.hidden = false;
        enter.focus({ preventScroll: true });
      }
    },
    leave() {
      node.classList.add("gone");
      node.setAttribute("inert", "");
      setTimeout(() => node.remove(), 1200);
    },
  };
}

function paintNimbus(canvas) {
  const g = canvas.getContext("2d");
  if (!g) return;
  const c = canvas.width / 2;
  g.translate(c, c);
  const glow = g.createRadialGradient(0, 0, 20, 0, 0, c);
  glow.addColorStop(0, "rgba(255,236,170,.95)");
  glow.addColorStop(0.35, "rgba(240,188,84,.5)");
  glow.addColorStop(1, "rgba(200,120,40,0)");
  g.fillStyle = glow;
  g.fillRect(-c, -c, c * 2, c * 2);
  g.lineCap = "round";
  for (let i = 0; i < 48; i++) {
    const long = i % 2 === 0;
    g.save();
    g.rotate((i / 48) * Math.PI * 2);
    const ray = g.createLinearGradient(0, -92, 0, long ? -212 : -168);
    ray.addColorStop(0, "#fff3c4");
    ray.addColorStop(1, "rgba(190,122,40,.15)");
    g.fillStyle = ray;
    g.beginPath();
    g.moveTo(-3.6, -96);
    g.lineTo(0, long ? -210 : -166);
    g.lineTo(3.6, -96);
    g.fill();
    g.restore();
  }
  const disc = g.createRadialGradient(-26, -30, 8, 0, 0, 92);
  disc.addColorStop(0, "#fffbe4");
  disc.addColorStop(0.5, "#efc869");
  disc.addColorStop(1, "#94601f");
  g.fillStyle = disc;
  g.beginPath();
  g.arc(0, 0, 86, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#5b2a12";
  for (let i = 0; i < 56; i++) {
    const a = (i / 56) * Math.PI * 2;
    g.beginPath();
    g.arc(Math.cos(a) * 78, Math.sin(a) * 78, 1.7, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = "#3a160c";
  g.beginPath();
  g.moveTo(-60, 2);
  g.quadraticCurveTo(0, -48, 60, 2);
  g.quadraticCurveTo(0, 46, -60, 2);
  g.fill();
  g.fillStyle = "#fff8e0";
  g.beginPath();
  g.moveTo(-50, 2);
  g.quadraticCurveTo(0, -38, 50, 2);
  g.quadraticCurveTo(0, 36, -50, 2);
  g.fill();
  const iris = g.createRadialGradient(-5, -6, 2, 0, 0, 21);
  iris.addColorStop(0, "#7fa8e6");
  iris.addColorStop(1, "#1c3769");
  g.fillStyle = iris;
  g.beginPath();
  g.arc(0, 0, 20, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#120a10";
  g.fillRect(-7, -1, 14, 11);
  g.beginPath();
  g.moveTo(-11, 0);
  g.lineTo(0, -11);
  g.lineTo(11, 0);
  g.fill();
  g.fillStyle = "#ffe08a";
  g.fillRect(-2.4, 3, 4.8, 7);
}

export function createCoach({ state, onend, onstep }) {
  const steps = [
    { icon: "eyes", key: "look", text: isTouch() ? "intro.look.touch" : "intro.look.mouse" },
    { icon: "people", key: "meet", text: "intro.meet.text" },
    { icon: "bless", key: "act", text: "intro.act.text" },
  ];
  let at = 0;
  const node = h("section.coach.gesso", { role: "dialog", "aria-live": "polite" });
  function render() {
    const step = steps[at];
    node.setAttribute("aria-label", t(`intro.${step.key}.title`));
    node.replaceChildren(
      h("div.top", {}, icon(step.icon), h("h2", {}, t(`intro.${step.key}.title`))), h("p", {}, t(step.text)),
      h("div.ops", {}, h("span.pips", { role: "img", "aria-label": t("intro.step", { n: at + 1 }) }, steps.map((_, i) => h("i", { class: i <= at ? "on" : "" }))),
        at < 2 && h("button.btn.small", { type: "button", onclick: end }, t("intro.skip")), h("button.btn.gold.small", { type: "button", onclick: next }, t(at < 2 ? "intro.next" : "intro.done"))));
    onstep?.(step.key);
  }
  function next() {
    if (at === 2) return end();
    at++;
    render();
  }
  function end() {
    off();
    removeEventListener("wheel", moved, true);
    removeEventListener("pointerup", moved, true);
    clearTimeout(timer);
    node.remove();
    onend();
  }
  let timer = 0;
  let travelled = 0;
  function moved(event) {
    if (at !== 0 || node.contains(event.target)) return;
    travelled += event.type === "wheel" ? 1 : 3;
    if (travelled < 4) return;
    clearTimeout(timer);
    timer = setTimeout(() => at === 0 && next(), 900);
  }
  addEventListener("wheel", moved, { capture: true, passive: true });
  addEventListener("pointerup", moved, true);
  const off = state.on("select", (selection) => {
    if (at === 1 && selection?.kind === "citizen") setTimeout(() => at === 1 && next(), 1600);
  });
  render();
  return { node, end };
}
