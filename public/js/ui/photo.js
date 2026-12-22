import { t } from "../i18n.js";
import { h } from "./dom.js";
import { icon } from "./icons.js";

const FADE_MS = 3000;

export function createPhoto({ state, view, audio, onclose, ontour }) {
  let bubbles = true;
  let timer = 0;
  const word = h("span.word", { role: "status", "aria-live": "polite" });
  const button = (glyph, label, key, onclick) => h("button.lensknob", { type: "button", onclick }, icon(glyph, { size: 22 }), h("span", {}, label), h("kbd", {}, key));
  const voices = button("talk", t("photo.voices"), "G", () => toggleVoices());
  voices.setAttribute("aria-pressed", "true");
  const bar = h("div.lensbar.leaf", { role: "toolbar", "aria-label": t("photo.title") },
    button("camera", t("photo.take"), "F", () => take()), button("film", t("photo.tour"), "K", () => ontour()), voices, button("close", t("photo.exit"), "H", () => onclose()));
  const flash = h("div.flash");
  const node = h("section.darkroom", {}, flash, word, bar);

  function wake() {
    node.classList.remove("idle");
    clearTimeout(timer);
    timer = setTimeout(() => !bar.matches(":hover, :focus-within") && node.classList.add("idle"), FADE_MS);
  }

  function toggleVoices() {
    bubbles = !bubbles;
    voices.setAttribute("aria-pressed", String(bubbles));
    view.actors?.bubbles?.setEnabled?.(bubbles);
  }

  function take() {
    let picture = null;
    try {
      picture = view.snapshotImage?.();
    } catch {}
    if (!picture) return say(t("photo.failed"));
    const hour = String(Math.floor(state.hour)).padStart(2, "0");
    h("a", { href: picture, download: `${t("photo.file")}-${state.day}-${hour}h.jpg` }).click();
    audio.play("shutter");
    flash.classList.remove("on");
    void flash.offsetWidth;
    flash.classList.add("on");
    say(t("photo.saved"));
  }

  function say(text) {
    word.textContent = text;
    clearTimeout(word.timer);
    word.timer = setTimeout(() => (word.textContent = ""), 2600);
  }

  const listeners = [["pointermove", wake], ["pointerdown", wake], ["keydown", wake]];
  for (const [type, fn] of listeners) addEventListener(type, fn, { passive: true });
  wake();
  return {
    node, take, toggleVoices,
    dispose() {
      clearTimeout(timer);
      clearTimeout(word.timer);
      if (!bubbles) view.actors?.bubbles?.setEnabled?.(true);
      for (const [type, fn] of listeners) removeEventListener(type, fn);
    },
  };
}
