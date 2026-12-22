import { capitalize, getLanguage, setLanguage, t, tEnum } from "../i18n.js";
import { createAmbience } from "../audio/ambience.js";
import { createBook } from "./book.js";
import { createCinema, openingShots, tourShots } from "./cinema.js";
import { createPlaceCard, createVillagerCard } from "./card.js";
import { createDescriber } from "./describe.js";
import { createConversations, createDialogue } from "./dialogue.js";
import { fill, h, isTyping, prefersCalm } from "./dom.js";
import { createLens, createMedals, createToasts } from "./feed.js";
import { createGodbar } from "./godbar.js";
import { createGuide } from "./guide.js";
import { createHerald, placeOf, weightOf } from "./herald.js";
import { icon } from "./icons.js";
import { createMinds, describeTrouble, isLive, mindsVerdict, PROVIDERS } from "./minds.js";
import { createPhoto } from "./photo.js";
import { createPrefs } from "./prefs.js";
import { createRival } from "./rival.js";
import { createSaints } from "./saints.js";
import { createDescend, createHelp, createSettings, createTitle } from "./sheets.js";
import { createState } from "./state.js";
import { createTopbar, SPEEDS } from "./topbar.js";
import { troubleOf } from "./trouble.js";
import { createWalk } from "./walk.js";

const FEED_LIMIT = 700;
const SOLID = ".invite:not([hidden]), .notice, .dial-face, .toast, .answer:not([hidden])";
const CINEMA_SOLID = "section.cinema .bar, .caption.shown";
const DRAWERS = { book: createBook, rival: createRival, minds: createMinds };
const SHEETS = { settings: createSettings, help: createHelp, descend: createDescend };
const idOf = (v) => (v && typeof v === "object" ? v.id : v) ?? null;

export function createApp({ root, net, loadView }) {
  const state = createState();
  const prefs = createPrefs();
  setLanguage(prefs.get("language") ?? "es");
  const audio = createAmbience({ state, prefs });
  const conversations = createConversations({ state, net, explain: (error) => actions.explain(error) });
  const describe = createDescriber({ state, onPerson: (id) => actions.meet(id) });
  let view = null;
  let hud = null;
  let title = null;
  let entered = false;
  let panel = null;
  let sheet = null;
  let dialogue = null;
  let guide = null;
  let cinema = null;
  let photo = null;
  let before = null;
  let opener = null;
  let pending = null;
  let landedAt = 0;

  const dress = () => {
    const { dataset } = document.documentElement;
    dataset.calm = String(prefs.get("calm") || prefersCalm());
    dataset.text = prefs.get("bigText") ? "big" : "";
  };
  prefs.on(["calm", "bigText"], dress);
  prefs.on(["quality"], (level) => show((v) => v.setQuality(level)));

  function show(task) {
    if (!view) return;
    try {
      return task(view);
    } catch (error) {
      console.error(error);
    }
  }

  const actions = {
    explain(error) {
      if (error?.code === "offline") return t("app.offline");
      const key = `error.${error?.code}`;
      const text = t(key);
      return text === key ? error?.message && error.message !== error.code ? error.message : t("app.failed") : text;
    },
    toast: (text, options) => hud?.toasts.show(text, options),
    async power(action, { quiet = false, done } = {}) {
      try {
        const reply = await net.power(action);
        const result = reply.results?.[0] ?? reply;
        const text = capitalize(!result.power && reply.note ? reply.note : result.ok ? done ?? describe.deed(result.power ?? action.power, { ...action, ...result.params }, result) : describe.failure(result));
        const alone = reply.source === "local" && isLive(state.minds) && t(reply.capped ? "ask.local.capped" : "ask.local.failing");
        if (!quiet) actions.toast(text, { bad: !result.ok });
        return { ok: result.ok, text: alone ? `${text}. ${alone}` : text, result };
      } catch (error) {
        const text = actions.explain(error);
        if (!quiet) actions.toast(text, { bad: true });
        return { ok: false, text };
      }
    },
    async bless(id) {
      const [healed, filled] = await Promise.all([net.power({ power: "heal", citizen: id }), net.power({ power: "need", citizen: id, need: "all", amount: 1 })].map((p) => p.catch((error) => ({ error }))));
      const ok = !healed.error && !filled.error;
      actions.toast(ok ? t("do.blessed", { name: state.nameOf(id) }) : actions.explain(healed.error ?? filled.error), { bad: !ok, glyph: ok ? "bless" : undefined });
    },
    smite(id) {
      const c = state.citizens.get(id);
      return c && actions.power({ power: "lightning", x: c.x, y: c.y });
    },
    take(power, preset) {
      if (state.modeKind() !== "god") actions.watch(null);
      closePanel();
      closeDialogue();
      hud?.godbar.take(power, preset);
    },
    summon(id) {
      if (!hud?.godbar.pickPerson(id)) actions.meet(id);
    },
    meet(id) {
      if (!state.citizens.has(id)) return;
      if (state.modeKind() === "avatar") return;
      if (state.modeKind() !== "god") return actions.watch(state.modeKind(), id);
      if (panel?.right) closePanel();
      state.select({ kind: "citizen", id });
      show((v) => v.focus(id));
    },
    talk(id) {
      const citizen = state.citizens.get(id);
      if (!citizen) return;
      if (citizen.alive === false) return actions.toast(t("talk.gone", { name: citizen.name }), { bad: true });
      closePanel();
      closeDialogue();
      const inPerson = state.modeKind() === "avatar";
      document.exitPointerLock?.();
      dialogue = createDialogue({
        id, state, conversations, inPerson, onclose: closeDialogue, oncap: actions.changeCap,
        attend: net.attend,
        speak: (who, text) => (state.modeKind() === "avatar" ? net.act({ kind: "talk", target: who, text }) : net.say(who, text)),
      });
      hud.node.append(dialogue.node);
      resized.observe(dialogue.node);
      arrange();
      dialogue.focus();
      if (state.modeKind() === "god") show((v) => v.focus(id, 5.5));
      show((v) => v.face?.(id));
    },
    talking: () => Boolean(dialogue),
    watch(kind, id) {
      closeDialogue();
      closePanel();
      const mode = kind ? { [kind]: id } : "god";
      setMode(mode);
      show((v) => v.setMode(mode));
      if (kind) show((v) => v.select(null));
    },
    openDescend() {
      openSheet("descend", { where: whereToLand().text, onchoose: actions.descend });
    },
    async descend(form, name) {
      const { x, y } = whereToLand();
      try {
        const reply = await net.enter({ form, x, y, name });
        if (reply?.ok === false) throw Object.assign(new Error(reply.reason), { code: "refused" });
        if (reply?.avatar) state.avatar = reply.avatar;
        state.avatar.active = true;
        landedAt = performance.now();
        state.avatar.form = form;
        closeSheet();
        closePanel();
        hud.godbar.putDown();
        state.select(null);
        if (!before) before = { paused: state.paused, speed: state.speed };
        net.sim({ paused: false, speed: 1 }).catch(() => {});
        audio.play("descend");
        setMode("avatar");
        show((v) => v.setMode("avatar"));
        document.activeElement?.blur();
      } catch (error) {
        closeSheet();
        actions.toast(actions.explain(error), { bad: true });
      }
    },
    async wear(form) {
      if (state.avatar.form === form) return;
      try {
        await net.enter({ form, x: state.avatar.x, y: state.avatar.y, name: prefs.get("avatarName") });
        audio.play("descend");
      } catch (error) {
        actions.toast(actions.explain(error), { bad: true });
      }
    },
    async ascend() {
      closeDialogue();
      net.halt();
      audio.play("ascend");
      setMode("god");
      show((v) => v.setMode("god"));
      if (before) net.sim(before).catch(() => {});
      before = null;
      try {
        await net.leave();
      } catch (error) {
        actions.toast(actions.explain(error), { bad: true });
      }
    },
    changeCap: () => openPanel("minds", { at: "cap" }),
    openBook(tab) {
      if (panel?.kind === "book") return panel.show(tab);
      openPanel("book", { tab });
    },
    toggle(kind) {
      if (kind in SHEETS) return sheet?.kind === kind ? closeSheet() : openSheet(kind);
      return panel?.kind === kind ? closePanel() : openPanel(kind);
    },
    togglePause: () => net.sim({ paused: !state.paused }).catch((error) => actions.toast(actions.explain(error), { bad: true })),
    stepSpeed(step) {
      const at = SPEEDS.reduce((best, speed, i) => (Math.abs(speed - state.speed) < Math.abs(SPEEDS[best] - state.speed) ? i : best), 0);
      const speed = SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, at + step))];
      return net.sim({ speed, paused: false }).catch((error) => actions.toast(actions.explain(error), { bad: true }));
    },
    speak(language) {
      prefs.set("language", language);
      setLanguage(language);
      net.sim({ language }).catch(() => {});
      redraw();
    },
    async foundAnother(seed) {
      try {
        await net.reset(seed || undefined);
        conversations.clear();
        return true;
      } catch (error) {
        actions.toast(actions.explain(error), { bad: true });
        return false;
      }
    },
    replayIntro() {
      if (state.modeKind() === "avatar") actions.ascend();
      else if (state.modeKind() !== "god") actions.watch(null);
      state.select(null);
      prefs.set("taught", false);
      openScene();
    },
    goTo(place) {
      if (state.modeKind() === "avatar") return;
      if (state.modeKind() !== "god") actions.watch(null);
      if (panel && innerWidth < 1100) closePanel();
      closeDialogue();
      if (place.citizen) return actions.meet(place.citizen);
      if (place.building) {
        if (panel?.right) closePanel();
        state.select({ kind: "building", id: place.building });
        return show((v) => v.focus(place.building, 16));
      }
      state.select(null);
      show((v) => v.focus({ x: place.x, y: place.y }, 16));
    },
    photo() {
      if (photo) {
        photo.dispose();
        photo.node.remove();
        photo = null;
        document.body.classList.remove("photo");
        return arrange();
      }
      if (!view || !hud) return;
      closeSheet();
      closePanel();
      closeDialogue();
      photo = createPhoto({ state, view, audio, onclose: actions.photo, ontour: actions.tour });
      hud.node.after(photo.node);
      document.body.classList.add("photo");
      document.activeElement?.blur();
      show((v) => v.frame?.({}));
    },
    tour() {
      if (cinema) return cinema.end();
      if (!view || !hud) return;
      closeSheet();
      closePanel();
      closeDialogue();
      const back = state.mode;
      play(tourShots({ state, describe, latest: recentNews }), t("cinema.exit"), () => {
        if (back !== state.mode || back !== "god") {
          setMode(back);
          show((v) => v.setMode(back));
        }
      });
    },
    willDone(results) {
      const person = results.map((r) => r.params?.citizen ?? r.affected?.[0]).find((id) => state.citizens.has(id));
      const spot = results.find((r) => Number.isFinite(r.params?.x) && Number.isFinite(r.params?.y))?.params;
      const vast = results.some((r) => VAST_POWERS.has(r.power) || r.params?.citizen === "all");
      const { center } = state.world;
      if (spot) {
        const places = results.map((r) => r.params).filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y));
        const middle = { x: places.reduce((sum, p) => sum + p.x, 0) / places.length, y: places.reduce((sum, p) => sum + p.y, 0) / places.length };
        const spread = Math.max(...places.map((p) => Math.hypot(p.x - middle.x, p.y - middle.y) + (p.radius ?? 0)));
        show((v) => v.focus(middle, Math.min(64, Math.max(...results.map((r) => FRAME[r.power] ?? 16)) + spread * 2.4)));
      } else if (vast && center) show((v) => v.focus({ x: center.x, y: center.y }, 44));
      else if (person && results.length === 1) show((v) => v.focus(person, 11));
    },
  };

  function recentNews() {
    return state.feed.slice(-160).filter((e) => state.time - (e.t ?? 0) < 90 && weightOf(e) >= 3).reverse().map((event) => ({ event, place: placeOf(event, state) }));
  }

  function play(shots, hint, done) {
    guide?.end();
    state.select(null);
    hud.herald.clear();
    cinema = createCinema({ view, shots, hint, calm: document.documentElement.dataset.calm === "true", onend: () => {
      cinema = null;
      document.body.classList.remove("cinema");
      done?.();
      arrange();
    } });
    root.append(cinema.node);
    document.body.classList.add("cinema");
    document.activeElement?.blur();
    show((v) => v.frame?.({}));
    cinema.start();
  }

  function openScene() {
    if (!view) return;
    play(openingShots({ state, calm: document.documentElement.dataset.calm === "true" }), t("opening.skip"), () => {
      const center = state.world.center;
      if (center) show((v) => v.focus({ x: center.x, y: center.y }, 27));
      setTimeout(startGuide, 900);
    });
  }

  function whereToLand() {
    const chosen = state.find(state.selection);
    if (chosen && state.selection.kind === "citizen") return { x: chosen.x + 1.6, y: chosen.y + 1.2, text: chosen.name };
    if (chosen && Number.isFinite(chosen.x)) return { x: chosen.x + (chosen.w ?? 1) / 2, y: chosen.y + (chosen.h ?? 1) + 1, text: chosen.kind in state ? "" : describe.buildingName?.(chosen.kind, chosen.name) ?? tEnum("node", chosen.kind) };
    const at = show((v) => v.center?.() ?? (v.state?.focus && { x: v.state.focus.x, y: v.state.focus.z }));
    const center = state.world.center ?? { x: state.world.size / 2, y: state.world.size / 2 };
    const size = state.world.size;
    if (at && at.x > 1 && at.y > 1 && at.x < size - 1 && at.y < size - 1) return { x: at.x, y: at.y, text: t("descend.here") };
    return { x: center.x, y: center.y + 2, text: t("descend.center") };
  }

  function setMode(mode) {
    state.setMode(mode);
    document.body.dataset.mode = state.modeKind();
    net.embody(state.modeKind() === "avatar");
    arrange();
  }

  function mountMode() {
    hud.lens?.dispose();
    hud.lens?.node.remove();
    hud.walk?.dispose();
    hud.walk?.node.remove();
    hud.lens = hud.walk = null;
    const kind = state.modeKind();
    if (kind === "avatar") hud.walk = createWalk({ state, view, net, actions, describe });
    else if (kind !== "god") hud.lens = createLens({ state, kind, id: state.modeTarget(), actions, describe });
    const node = (hud.walk ?? hud.lens)?.node;
    if (node) hud.node.append(node);
    hud.modeKey = JSON.stringify(state.mode);
  }

  function arrange() {
    if (!hud) return;
    if (hud.modeKey !== JSON.stringify(state.mode)) mountMode();
    const kind = state.modeKind();
    const god = kind === "god";
    hud.godbar.node.hidden = !god || Boolean(dialogue);
    hud.saints.node.hidden = !god || panel?.kind === "book";
    hud.herald.node.hidden = panel?.kind === "book" || Boolean(sheet) || (dialogue && innerWidth < 1100);
    hud.medals.node.hidden = kind === "avatar";
    for (const node of hud.topbar.nodes) node.classList.toggle("away", kind === "avatar");
    if (hud.lens) hud.lens.node.hidden = Boolean(dialogue);
    if (hud.card) hud.card.node.hidden = !god || Boolean(panel?.right) || (panel && innerWidth < 1560) || Boolean(dialogue);
    document.body.classList.toggle("has-card", Boolean(hud.card && !hud.card.node.hidden));
    document.body.classList.toggle("has-right", Boolean(panel?.right));
    document.body.classList.toggle("has-talk", Boolean(dialogue));
    document.body.classList.toggle("has-left", Boolean(panel && !panel.right));
    hud.medals.mark(panel?.kind ?? sheet?.kind ?? null);
    if (!cinema && !photo) show((v) => v.frame?.(openWindow()));
  }

  const resized = new ResizeObserver(() => arrange());

  function overlays() {
    return [...document.querySelectorAll(cinema ? CINEMA_SOLID : SOLID)].map((node) => node.getBoundingClientRect()).filter((r) => r.width && r.height);
  }

  function openWindow() {
    const free = { left: 0, right: 0, top: innerWidth < 760 ? 60 : 92, bottom: 0, headroom: !dialogue ? 0 : innerWidth < 760 ? 124 : 60 };
    const eat = (node) => {
      if (!node?.offsetWidth) return;
      const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: tall } = node;
      if (w > innerWidth * 0.55 && y + tall < innerHeight * 0.3) free.top = Math.max(free.top, y + tall);
      else if (w > innerWidth * 0.55) free.bottom = Math.max(free.bottom, innerHeight - y);
      else if (x + w / 2 < innerWidth / 2) free.left = Math.max(free.left, x + w);
      else free.right = Math.max(free.right, innerWidth - x);
    };
    for (const node of [hud.saints.node, hud.card?.node, panel?.node, dialogue?.node]) eat(node);
    if (!hud.godbar.node.hidden) free.bottom = Math.max(free.bottom, hud.godbar.reserve());
    return free;
  }

  function renderCard() {
    if (!hud) return;
    hud.card?.dispose();
    if (hud.card) resized.unobserve(hud.card.node);
    hud.card?.node.remove();
    hud.card = null;
    const { selection } = state;
    if (selection) {
      hud.card = selection.kind === "citizen" ? createVillagerCard({ id: selection.id, state, net, actions, describe }) : createPlaceCard({ selection, state, actions, describe });
      hud.node.append(hud.card.node);
      resized.observe(hud.card.node);
    }
    arrange();
  }

  function openPanel(kind, extra = {}) {
    closePanel();
    if (dialogue) closeDialogue();
    opener = document.activeElement;
    panel = DRAWERS[kind]({ state, net, actions, describe, onclose: closePanel, ...extra });
    panel.kind = kind;
    panel.right = kind !== "book";
    hud.node.append(panel.node);
    panel.focus?.();
    arrange();
  }

  function closePanel() {
    if (!panel) return;
    panel.dispose();
    panel.node.remove();
    panel = null;
    restoreFocus();
    arrange();
  }

  function openSheet(kind, extra = {}) {
    closeSheet();
    opener = document.activeElement;
    document.exitPointerLock?.();
    sheet = SHEETS[kind]({ state, prefs, audio, actions, onclose: closeSheet, ...extra });
    sheet.kind = kind;
    hud.node.append(sheet.node);
    sheet.focus();
    arrange();
  }

  function closeSheet() {
    if (!sheet) return;
    sheet.dispose();
    sheet.node.remove();
    sheet = null;
    restoreFocus();
    arrange();
  }

  function restoreFocus() {
    if (opener?.isConnected && opener !== document.body) opener.focus?.({ preventScroll: true });
    opener = null;
  }

  function closeDialogue() {
    if (!dialogue) return;
    dialogue.dispose();
    resized.unobserve(dialogue.node);
    dialogue.node.remove();
    dialogue = null;
    document.activeElement?.blur();
    show((v) => v.face?.(null));
    arrange();
  }

  function startGuide() {
    guide?.end();
    if (!hud || cinema || prefs.get("taught")) return;
    guide = createGuide({
      state, view, onmeet: (id) => actions.meet(id), onend: () => {
        guide = null;
        prefs.set("taught", true);
      },
      busy: () => Boolean(cinema || photo || sheet || panel || dialogue || hud.godbar.active()),
    });
    hud.node.append(...guide.nodes);
  }

  function build() {
    const node = h("div.stage");
    const parts = { state, net, view: view ?? BLIND, actions, describe, audio };
    hud = {
      node, topbar: createTopbar(parts), saints: createSaints(parts), medals: createMedals(parts), herald: createHerald(parts), toasts: createToasts(), godbar: createGodbar(parts),
      card: null, lens: null, walk: null, modeKey: "",
    };
    node.append(...hud.topbar.nodes, hud.saints.node, hud.herald.node, hud.medals.node, hud.godbar.node, hud.toasts.node);
    for (const child of [...root.childNodes]) if (child !== title?.node) child.remove();
    root.prepend(node);
    renderCard();
    if (offline) node.append(outage);
  }

  function tearDown() {
    if (!hud) return;
    closeSheet();
    closePanel();
    closeDialogue();
    for (const part of [hud.topbar, hud.saints, hud.medals, hud.godbar, hud.card, hud.lens, hud.walk]) part?.dispose?.();
    hud.node.remove();
    hud = null;
  }

  function redraw() {
    const kept = { panel: panel?.kind, sheet: sheet?.kind, talk: dialogue?.id };
    if (!entered) {
      openTitle();
      return;
    }
    const guided = Boolean(guide);
    guide?.end();
    if (guided) prefs.set("taught", false);
    if (photo) actions.photo();
    cinema?.end();
    tearDown();
    build();
    if (kept.panel) openPanel(kept.panel);
    if (kept.sheet && kept.sheet !== "descend") openSheet(kept.sheet);
    if (kept.talk) actions.talk(kept.talk);
    if (guided) startGuide();
  }

  function openTitle() {
    title?.node.remove();
    title = createTitle({ prefs, actions, onenter: enter });
    root.append(title.node);
    if (state.ready && view) welcome();
    else if (state.ready) title.say(t("app.building"));
  }

  function welcome() {
    const minds = state.minds ?? {};
    const models = new Set(state.living().map((c) => c.modelId)).size;
    const verdict = mindsVerdict(minds);
    const minding = verdict === "offline" ? t("title.minds.offline") : verdict === "failing" ? t("title.minds.failing") : t(models === 1 ? "title.minds.one" : "title.minds", { n: models });
    const greet = (latest) => title?.ready(`${t("title.day", { day: state.day, n: state.living().length })} ${minding}`, latest);
    greet();
    if (state.day < 2) return;
    net.history({ types: ["died", "tale", "revived", "law", "built", "bond"], limit: 40 }).then(({ events }) => {
      const best = events.map((e) => e.data).filter((e) => e.type !== "died" || state.citizens.get(e.from)?.alive === false).reverse().sort((a, b) => weightOf(b) - weightOf(a))[0];
      if (best) greet(t("title.latest", { what: h("span", {}, describe.parts(best)).textContent.replace(/\.$/, "") }));
    }, () => {});
  }

  function enter() {
    entered = true;
    build();
    title.leave();
    title = null;
    prefs.set("met", true);
    document.activeElement?.blur();
    if (!prefs.get("taught") && view) openScene();
    warnOfMinds();
  }

  let offline = false;
  let returned = false;
  const outage = h("p.toast.leaf.bad.adrift", { role: "alert" });

  function link({ up, again }) {
    if (up) {
      returned = offline && again;
      offline = false;
      outage.remove();
      return;
    }
    if (offline) return;
    offline = true;
    fill(outage, icon("need", { size: 20 }), t("app.reconnecting"));
    if (title) title.say(t("app.reconnecting"));
    hud?.node.append(outage);
  }

  function pick(raw) {
    const chosen = { ...raw, citizen: idOf(raw.citizen), building: idOf(raw.building), node: idOf(raw.node), animal: idOf(raw.animal) };
    if (!hud) return;
    if (state.modeKind() === "avatar") return hud.walk?.tap(chosen);
    if (hud.godbar.pick(chosen)) return;
    if (state.modeKind() !== "god") return chosen.citizen && actions.watch(state.modeKind(), chosen.citizen);
    for (const kind of ["citizen", "animal", "building", "node"]) if (chosen[kind]) return state.select({ kind, id: chosen[kind] });
    state.select(null);
  }

  function wireView() {
    view.on("pick", pick);
    view.on("drop", (event) => hud?.godbar.drop({ ...event, citizen: idOf(event.citizen) }));
    view.on("move", (move) => net.move(move));
    view.on("mode", (mode) => {
      if (cinema) return;
      if (state.modeKind() === "avatar" && mode === "god") return actions.ascend();
      if (JSON.stringify(mode) !== JSON.stringify(state.mode)) setMode(mode);
    });
  }

  state.on("select", (selection) => {
    show((v) => v.select(selection?.id ?? null));
    renderCard();
  });

  net.on("link", link);
  net.on("init", (data) => {
    const first = !state.ready;
    const { village } = state;
    state.init(data);
    if (!prefs.get("language") && state.language !== getLanguage()) {
      setLanguage(state.language);
      if (title) openTitle();
    }
    pending = data;
    raise();
    if (first || !entered) return;
    if (village !== state.village) {
      conversations.clear();
      if (state.modeKind() !== "god") {
        setMode("god");
        show((v) => v.setMode("god"));
      }
      before = null;
    } else if (state.modeKind() === "avatar" && !state.avatar.active) actions.ascend();
    redraw();
    if (returned) actions.toast(t("app.back"));
    returned = false;
  });
  net.on("tick", (data) => {
    if (!state.ready) return;
    state.tick(data);
    show((v) => v.tick(data));
  });
  net.on("patch", (data) => {
    if (!state.ready) return;
    state.patch(data);
    show((v) => v.patch(data));
    if (data.minds) warnOfMinds();
  });
  net.on("event", (event) => {
    if (!state.ready) return;
    state.feed.push(event);
    if (state.feed.length > FEED_LIMIT) state.feed.splice(0, state.feed.length - FEED_LIMIT);
    conversations.event(event);
    show((v) => v.event(event));
    audio.event(event);
    if (dialogue && event.type === "say" && event.to === "player" && event.from === dialogue.id) audio.play("voice");
    if (!cinema) hud?.herald.event(event);
    hud?.medals.event(event);
    state.emit("feed", event);
  });
  state.on("avatar", (avatar) => {
    if (!avatar.active && state.modeKind() === "avatar" && performance.now() - landedAt > 800) actions.ascend();
  });

  function raise() {
    if (!view || !pending) {
      if (title) title.say(t("app.building"));
      return;
    }
    const data = pending;
    pending = null;
    show((v) => v.init(data));
    if (title) welcome();
  }

  function backOut() {
    if (sheet) return closeSheet();
    if (cinema) return cinema.end();
    if (photo) return actions.photo();
    if (guide && !dialogue && !panel && !state.selection) return guide.end();
    if (dialogue) return closeDialogue();
    if (hud.walk?.closeAsides()) return;
    if (panel) return closePanel();
    if (state.modeKind() === "avatar") return actions.ascend();
    if (state.modeKind() !== "god") return actions.watch(null);
    if (hud.godbar.back()) return;
    state.select(null);
  }

  let lastHelped = 0;
  function nextInNeed() {
    const needy = state.living().filter(troubleOf).sort((a, b) => troubleOf(b).urgency - troubleOf(a).urgency);
    if (!needy.length) return actions.toast(t("trouble.none"));
    actions.meet(needy[lastHelped++ % needy.length].id);
  }

  let warned = "";
  function warnOfMinds() {
    const providers = Object.entries(state.minds?.providers ?? {}).filter(([, p]) => p.state === "paused");
    const key = providers.map(([id]) => id).join();
    if (key === warned || !hud) return;
    warned = key;
    for (const [id, provider] of providers) {
      hud.herald.post({ key: `mind${id}`, weight: 5, tone: "blood", glyph: "minds", content: `${PROVIDERS[id] ?? id}: ${describeTrouble(provider.trouble)}`, onopen: () => actions.toggle("minds"), life: 30000 });
    }
  }

  const chosenOne = () => state.selectedCitizen()?.id ?? state.modeTarget();
  const KEYS = {
    Space: () => actions.togglePause(), Comma: () => actions.stepSpeed(-1), Period: () => actions.stepSpeed(1),
    KeyT: () => chosenOne() && actions.talk(chosenOne()),
    KeyG: () => chosenOne() && actions.watch("follow", chosenOne()),
    KeyV: () => chosenOne() && actions.watch("eyes", chosenOne()),
    KeyB: () => actions.openDescend(), KeyC: () => actions.toggle("book"), KeyO: () => actions.toggle("rival"), KeyM: () => actions.toggle("minds"), KeyL: () => nextInNeed(),
  };
  const PHOTO_KEYS = { KeyF: () => photo.take(), KeyG: () => photo.toggleVoices(), KeyK: () => actions.tour(), KeyH: () => actions.photo() };
  const WALK_KEYS = { KeyE: () => hud.walk.interact(), KeyQ: () => hud.walk.toggleWheel() };

  function onKey(event) {
    if (!hud) return;
    if (event.key === "Escape") {
      event.preventDefault();
      if (isTyping() && !sheet && !dialogue && !panel && !hud.walk) return document.activeElement.blur();
      return backOut();
    }
    if (isTyping() || event.ctrlKey || event.metaKey || event.altKey) return;
    if (cinema) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return cinema.end();
    }
    if (photo && PHOTO_KEYS[event.code]) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return event.repeat ? undefined : PHOTO_KEYS[event.code]();
    }
    const onControl = document.activeElement?.matches?.("button, a, input, [role=tab]");
    if (onControl && ["Space", "Enter"].includes(event.code)) return;
    if (event.key === "?") return actions.toggle("help");
    if (event.code === "KeyN") {
      prefs.set("sound", !prefs.get("sound"));
      return actions.toast(t(prefs.get("sound") ? "settings.soundOn" : "settings.soundOff"));
    }
    if (sheet) return;
    if (!event.repeat && event.code === "KeyH") return actions.photo();
    if (!event.repeat && event.code === "KeyK") return actions.tour();
    if (photo && event.code !== "Space") return;
    const digit = /^(Digit|Numpad)([1-9])$/.exec(event.code)?.[2];
    if (state.modeKind() === "avatar") {
      if (WALK_KEYS[event.code]) {
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat && !dialogue) WALK_KEYS[event.code]();
      } else if (digit && !dialogue) hud.walk.gestureAt(Number(digit) - 1);
      return;
    }
    if (event.key === "/" || event.code === "Enter") {
      if (state.modeKind() !== "god" || dialogue) return;
      event.preventDefault();
      return hud.godbar.focusWill();
    }
    if (digit && state.modeKind() === "god" && !dialogue) return hud.godbar.openIndex(Number(digit) - 1);
    const run = KEYS[event.code];
    if (!run || event.repeat) return;
    event.preventDefault();
    run();
  }
  addEventListener("keydown", onKey, true);
  addEventListener("resize", arrange);

  async function start() {
    dress();
    document.body.dataset.mode = "god";
    openTitle();
    net.connect();
    try {
      view = await loadView();
      view.setQuality(prefs.get("quality"));
      wireView();
      view.keepClear?.(overlays);
    } catch (error) {
      console.error(error);
      view = null;
      fill(document.getElementById("view"), h("div.outage", {}, icon("eyes", { size: 60 }), h("h2", {}, t("app.noWebgl")), h("p", {}, t("app.noWebglHint")), h("button.btn.gold", { type: "button", onclick: () => location.reload() }, t("app.retry"))));
      blind();
    }
    raise();
  }

  function blind() {
    title?.node.remove();
    title = null;
    const go = () => {
      if (entered) return;
      entered = true;
      build();
    };
    if (state.ready) go();
    else state.on("init", go);
  }

  return { start, state, actions };
}

const VAST_POWERS = new Set(["weather", "season", "time", "omen", "law"]);
const FRAME = { meteor: 32, lightning: 28, terraform: 26, build: 20, plant: 22, spawn_animal: 16, spawn_villager: 12 };
const BLIND = { setTool() {}, setMode() {}, focus() {}, select() {}, nearestTarget: () => null, project: () => null, on() {} };
