import { ANIMAL_KINDS, BUILDING_KINDS, ITEM_IDS, LAW_EFFECTS, NEEDS, NODE_KINDS, SEASONS, TERRAFORM_MODES, WEATHERS } from "/shared/content.js";
import { capitalize, formatClock, t, tEnum } from "../i18n.js";
import { h } from "./dom.js";
import { chipGroup, face, slider } from "./widgets.js";

export const CATEGORIES = [
  { id: "creation", icon: "life", powers: ["spawn_villager", "spawn_animal", "plant", "terraform", "build", "finish_building"] },
  { id: "sky", icon: "sky", powers: ["weather", "time", "season"] },
  { id: "gifts", icon: "gifts", powers: ["stock", "give", "need", "heal", "revive"] },
  { id: "souls", icon: "souls", powers: ["whisper", "command", "move", "bond", "persona"] },
  { id: "word", icon: "word", powers: ["law", "repeal", "omen"] },
  { id: "wrath", icon: "wrath", powers: ["lightning", "meteor", "destroy", "kill"] },
];

const SIMPLE_ORDERS = ["eat", "sleep", "farm", "cook", "relax", "celebrate", "defend", "pray", "wander"];
const GATHERABLE = ["wood", "stone", "berries", "fish", "meat"];
const ORDER_DETAILS = {
  gather: { key: "item", options: GATHERABLE, prefix: "item" },
  build: { key: "kind", options: BUILDING_KINDS, prefix: "building" },
  go: { key: "place", options: ["center", "lake", "forest", "hill", "beach"], prefix: "place" },
};

const options = (ids, prefix, { icons, suffix = "" } = {}) =>
  ids.map((id) => ({ id, text: capitalize(tEnum(prefix, `${id}${suffix}`)), iconName: icons ? (icons === true ? id : icons) : null }));

const chips = (ctx, key, list, prefix, look) =>
  chipGroup(options(list, prefix, look), ctx.params[key], (id) => ctx.set({ [key]: id }), { label: tEnum("power", ctx.power) });

const amount = (ctx, key, { min, max, step, label, format }) =>
  slider({ min, max, step, value: ctx.params[key], label, format, oninput: (v) => ctx.set({ [key]: v }) });

function textForm(ctx, { key = "text", label, maxlength = 300, extra }) {
  const input = h("input.field.grow", { type: "text", maxlength, "aria-label": label, placeholder: label, value: ctx.params[key] ?? "" });
  const send = h("button.btn.gold", { type: "submit" }, t("tool.apply"));
  return h("form.row", {
    onsubmit: (event) => {
      event.preventDefault();
      if (!input.value.trim()) return input.focus();
      if (send.disabled) return;
      send.disabled = true;
      ctx.apply({ [key]: input.value.trim() }).then((ok) => {
        send.disabled = false;
        if (ok) input.value = "";
      });
    },
  }, input, extra, send);
}

const REACH = 1.7;

export function nearestPerson(state, { x, y }) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const near = state.living().filter((c) => !c.inside).map((c) => [c.id, Math.hypot(c.x - x, c.y - y)]).sort((a, b) => a[1] - b[1])[0];
  return near?.[1] <= REACH ? near[0] : null;
}

const personPicked = (ctx, pick) => {
  if (!pick.citizen) return ctx.say(t("tool.wrong"), false);
  return ctx.apply({ citizen: pick.citizen });
};
const everyone = (ctx) => h("button.chip", { type: "button", onclick: () => ctx.apply({ citizen: "all" }) }, t("tool.everyone"));
export const tilePicked = (ctx, pick) => ctx.apply({ x: pick.x, y: pick.y });

function withPerson(render) {
  return {
    people: true,
    prompt: (ctx) => (ctx.params.citizen ? null : t("tool.pickPerson")),
    start: (ctx) => ({ citizen: ctx.selected() }),
    pick(ctx, pick) {
      if (!pick.citizen) return ctx.params.citizen ? undefined : ctx.say(t("tool.wrong"), false);
      ctx.set({ citizen: pick.citizen });
      ctx.redraw();
    },
    controls(ctx) {
      const citizen = ctx.state.citizens.get(ctx.params.citizen);
      if (!citizen) return null;
      const chosen = face(citizen, () => {
        ctx.set({ citizen: null });
        ctx.redraw();
      }, { note: h("span", { style: { opacity: 0.75 } }, t("tool.changeWho")) });
      return [h("div.row", {}, chosen), render(ctx, citizen)];
    },
  };
}

function commandControls(ctx) {
  const second = h("div");
  const order = (action, detail) => ctx.apply({ action: { action, ...detail } });
  const first = h("div.chips.scroll", {},
    Object.keys(ORDER_DETAILS).map((id) => h("button.chip", { type: "button", onclick: () => {
      const { key, options: list, prefix } = ORDER_DETAILS[id];
      second.replaceChildren(h("div.chips.scroll", {}, list.map((value) => h("button.chip", { type: "button", onclick: () => order(id, { [key]: value }) }, capitalize(tEnum(prefix, value))))));
    } }, t(`order.${id}`))),
    SIMPLE_ORDERS.map((id) => h("button.chip", { type: "button", onclick: () => order(id) }, t(`order.${id}`))));
  return h("div", { style: { display: "grid", gap: "9px" } }, first, second);
}

function personaControls(ctx, citizen) {
  const fields = { name: ["tool.name", 40, citizen.name], trait: ["tool.trait", 60, citizen.trait], bio: ["tool.bio", 240, citizen.bio] };
  const inputs = Object.fromEntries(Object.entries(fields).map(([key, [label, maxlength, value]]) =>
    [key, h("input.field.grow", { type: "text", maxlength, "aria-label": t(label), placeholder: t(label), value: value ?? "" })]));
  return h("form.row", {
    onsubmit: (event) => {
      event.preventDefault();
      const changes = Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value.trim()]).filter(([k, v]) => v && v !== citizen[k]));
      ctx.apply({ citizen: citizen.id, ...changes });
    },
  }, inputs.name, inputs.trait, inputs.bio, h("button.btn.gold", { type: "submit" }, t("tool.apply")));
}

export const TOOLS = {
  spawn_villager: {
    prompt: () => t("tool.active"), tool: () => ({ kind: "brush", radius: 0.6, color: "#ffe7a0" }), pick: tilePicked,
    controls(ctx) {
      const models = new Map();
      for (const m of ctx.state.minds?.models ?? []) if (m.state !== "missing") models.set(m.modelId, m.name);
      for (const c of ctx.state.citizens.values()) if (c.modelId && !models.has(c.modelId)) models.set(c.modelId, c.modelName ?? c.modelId);
      return h("div.row", {},
        h("input.field.grow", { type: "text", maxlength: 40, placeholder: t("tool.name"), "aria-label": t("tool.name"), oninput: (e) => ctx.set({ name: e.target.value.trim() || undefined }) }),
        models.size > 1 && h("select.field.grow", { "aria-label": t("tool.model"), onchange: (e) => ctx.set({ model: e.target.value || undefined }) },
          h("option", { value: "" }, `${t("tool.model")}: ${t("tool.anyModel").toLowerCase()}`), [...models].map(([id, name]) => h("option", { value: id }, name))));
    },
  },
  spawn_animal: {
    params: { species: "sheep", count: 3 }, prompt: () => t("tool.active"), pick: tilePicked,
    tool: (ctx) => ({ kind: "brush", radius: 1.2, color: ANIMAL_KINDS[ctx.params.species]?.predator ? "#ff7a5c" : "#ffe7a0" }),
    controls: (ctx) => [
      chipGroup(options([...Object.keys(ANIMAL_KINDS), "fish"], "animal", { suffix: ".many" }), ctx.params.species, (id) => ctx.set({ species: id })),
      amount(ctx, "count", { min: 1, max: 12, label: t("tool.amount") }),
    ],
  },
  plant: {
    params: { node: "tree", radius: 3 }, prompt: () => t("tool.active"), pick: tilePicked, tool: (ctx) => ({ kind: "brush", radius: ctx.params.radius, color: "#8fe08a" }),
    controls: (ctx) => [chips(ctx, "node", Object.keys(NODE_KINDS), "node", { suffix: ".many" }), amount(ctx, "radius", { min: 0, max: 8, label: t("tool.radius") })],
  },
  terraform: {
    params: { mode: "raise", radius: 3 }, prompt: () => t("tool.active"), pick: tilePicked,
    tool: (ctx) => ({ kind: "brush", radius: ctx.params.radius, color: { water: "#6cc3ff", lower: "#6cc3ff", fertile: "#c08a4a", sand: "#ffe2a0", rock: "#c9c9d2" }[ctx.params.mode] ?? "#8fe08a" }),
    controls: (ctx) => [chips(ctx, "mode", TERRAFORM_MODES, "terraform"), amount(ctx, "radius", { min: 1, max: 10, label: t("tool.radius") })],
  },
  build: {
    params: { kind: "house" }, prompt: () => t("tool.active"), pick: tilePicked, tool: (ctx) => ({ kind: "ghost", building: ctx.params.kind }),
    controls: (ctx) => [
      h("div.scroll", {}, chips(ctx, "kind", BUILDING_KINDS, "building")),
      h("input.field", { type: "text", maxlength: 48, placeholder: t("tool.name"), "aria-label": t("tool.name"), oninput: (e) => ctx.set({ name: e.target.value.trim() || undefined }) }),
    ],
  },
  finish_building: {
    live: true,
    prompt: () => t("tool.pickSite"),
    pick(ctx, pick) {
      const building = ctx.state.buildings.get(pick.building);
      return building?.status === "site" ? ctx.apply({ building: building.id }) : ctx.say(t("tool.wrongSite"), false);
    },
    controls(ctx) {
      const sites = [...ctx.state.buildings.values()].filter((b) => b.status === "site");
      if (!sites.length) return h("p", {}, t("tool.noSites"));
      return h("div.chips", {}, sites.map((b) => h("button.chip", { type: "button", onclick: () => ctx.apply({ building: b.id }) }, b.name || tEnum("building", b.kind))));
    },
  },
  destroy: {
    prompt: () => t("tool.pickAny"),
    pick(ctx, pick) {
      const target = pick.building ?? pick.node ?? pick.animal;
      return target ? ctx.apply({ target }) : ctx.say(t("tool.wrongAny"), false);
    },
  },
  lightning: { prompt: () => t("tool.active"), tool: () => ({ kind: "brush", radius: 1.6, color: "#a9c8ff" }), pick: tilePicked },
  meteor: { once: true, prompt: () => t("tool.active"), tool: () => ({ kind: "brush", radius: 3, color: "#ff7a3c" }), pick: tilePicked },

  weather: {
    params: { hours: 6 },
    controls: (ctx) => [
      chipGroup(options(WEATHERS, "weather", { icons: true }), ctx.state.climate.weather, (weather) => ctx.apply({ weather })),
      amount(ctx, "hours", { min: 1, max: 48, label: t("tool.hours"), format: (n) => t("tool.hoursValue", { n }) }),
    ],
  },
  time: {
    controls(ctx) {
      const pickHour = slider({ min: 0, max: 23.75, step: 0.25, value: Math.round(ctx.state.hour * 4) / 4, label: t("power.time"), format: formatClock, oninput: () => {} });
      pickHour.querySelector("input").addEventListener("change", (event) => ctx.apply({ hour: Number(event.target.value) }));
      return [
        h("div.chips", {}, [["dawn", 6.5], ["noon", 12], ["dusk", 18.75], ["midnight", 0]].map(([id, hour]) => h("button.chip", { type: "button", onclick: () => ctx.apply({ hour }) }, t(`time.${id}`)))),
        h("div.row", {}, pickHour),
      ];
    },
  },
  season: { controls: (ctx) => chipGroup(options(SEASONS, "season", { icons: true }), ctx.state.climate.season, (season) => ctx.apply({ season })) },

  stock: {
    params: { item: "meal", amount: 20 },
    controls: (ctx) => [
      chips(ctx, "item", ITEM_IDS, "item", { icons: true }),
      h("div.row", {}, amount(ctx, "amount", { min: 5, max: 100, step: 5, label: t("tool.amount") }), h("button.btn.gold", { type: "button", onclick: () => ctx.apply({}) }, t("tool.apply"))),
    ],
  },
  give: {
    people: true, params: { item: "meal", amount: 2 }, prompt: () => t("tool.pickPerson"), pick: personPicked,
    controls: (ctx) => [chips(ctx, "item", ITEM_IDS, "item", { icons: true }), h("div.row", {}, amount(ctx, "amount", { min: 1, max: 8, label: t("tool.amount") }), everyone(ctx))],
  },
  need: {
    people: true, params: { need: "all", amount: 1 }, prompt: () => t("tool.pickPerson"), pick: personPicked,
    controls: (ctx) => h("div.row", {}, chips(ctx, "need", ["all", ...NEEDS], "need"), everyone(ctx)),
  },
  heal: { people: true, prompt: () => t("tool.pickPerson"), pick: personPicked, controls: (ctx) => h("div.chips", {}, everyone(ctx)) },
  revive: {
    live: true,
    controls(ctx) {
      const dead = ctx.state.dead();
      return dead.length ? h("div.faces.scroll", {}, dead.map((c) => face(c, () => ctx.apply({ citizen: c.id })))) : h("p", {}, t("tool.nobodyDead"));
    },
    pick: (ctx, pick) => (pick.citizen && ctx.state.citizens.get(pick.citizen)?.alive === false ? ctx.apply({ citizen: pick.citizen }) : undefined),
  },
  kill: { people: true, prompt: () => t("tool.pickPerson"), pick: personPicked },

  move: { prompt: () => t("tool.drag"), tool: () => ({ kind: "grab" }), drop: (ctx, { citizen, x, y }) => ctx.apply({ citizen, x, y }) },
  whisper: withPerson((ctx, citizen) => textForm(ctx, { label: t("do.whisperPlaceholder", { name: citizen.name }) })),
  command: withPerson(commandControls),
  persona: withPerson(personaControls),
  bond: {
    people: true,
    params: { amount: 0.6 },
    start: (ctx) => ({ a: ctx.selected(), b: null }),
    prompt: (ctx) => (!ctx.params.a ? t("tool.pickPerson") : !ctx.params.b ? t("tool.pickSecond") : null),
    pick(ctx, pick) {
      if (!pick.citizen) return ctx.say(t("tool.wrong"), false);
      if (!ctx.params.a) ctx.set({ a: pick.citizen });
      else if (pick.citizen !== ctx.params.a) ctx.set({ b: pick.citizen });
      ctx.redraw();
    },
    controls(ctx) {
      const chosen = ["a", "b"].filter((k) => ctx.params[k]).map((k) => face(ctx.state.citizens.get(ctx.params[k]), () => {
        ctx.set({ [k]: null });
        ctx.redraw();
      }));
      if (chosen.length < 2) return chosen.length ? h("div.faces", {}, chosen) : null;
      return [h("div.faces", {}, chosen), h("div.row", {},
        amount(ctx, "amount", { min: -1, max: 1, step: 0.1, label: t("tool.effect"), format: (v) => (v < 0 ? t("tool.hate") : t("tool.love")) }),
        h("button.btn.gold", { type: "button", onclick: () => ctx.apply({}) }, t("tool.apply")))];
    },
  },

  law: {
    controls(ctx) {
      const effect = h("select.field.grow", { "aria-label": t("tool.effect"), onchange: (e) => ctx.set({ effect: e.target.value || undefined }) },
        h("option", { value: "" }, t("tool.readEffect")), h("option", { value: "none" }, t("tool.noEffect")), Object.keys(LAW_EFFECTS).map((id) => h("option", { value: id }, t(`effect.${id}`))));
      return textForm(ctx, { label: t("tool.text"), maxlength: 160, extra: effect });
    },
  },
  repeal: {
    live: true,
    controls: (ctx) => (ctx.state.society.laws.length
      ? h("div.chips.scroll", {}, ctx.state.society.laws.map((law) => h("button.chip", { type: "button", onclick: () => ctx.apply({ law: law.id }) }, law.text)))
      : h("p", {}, t("tool.noLaws"))),
  },
  omen: { controls: (ctx) => textForm(ctx, { label: t("tool.text") }) },
};
