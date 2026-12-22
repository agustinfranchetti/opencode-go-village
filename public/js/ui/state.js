export function createState() {
  const listeners = new Map();
  const state = {
    ready: false,
    village: null,
    world: { seed: "", size: 72, center: null, landmarks: [] },
    citizens: new Map(),
    buildings: new Map(),
    nodes: new Map(),
    animals: [],
    stock: {},
    society: { proposals: [], laws: [], history: [], trades: [] },
    climate: { weather: "clear", season: "spring", temperature: 18 },
    time: 0,
    day: 1,
    hour: 7,
    light: 1,
    paused: false,
    speed: 1,
    language: "es",
    rival: null,
    minds: null,
    avatar: { active: false },
    selection: null,
    mode: "god",
    feed: [],
  };

  const emit = (type, data) => listeners.get(type)?.forEach((fn) => fn(data, state));

  function putCitizen(citizen) {
    const known = state.citizens.get(citizen.id);
    if (known) Object.assign(known, citizen);
    else state.citizens.set(citizen.id, { ...citizen });
  }

  function takeSim({ paused, speed, language }) {
    if (paused !== undefined) state.paused = paused;
    if (speed !== undefined) state.speed = speed;
    if (language !== undefined) state.language = language;
  }

  return Object.assign(state, {
    on(types, fn) {
      for (const type of types.split(" ")) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      }
      return () => types.split(" ").forEach((type) => listeners.get(type).delete(fn));
    },
    emit,

    init(data) {
      const sameVillage = state.village && state.village === data.village;
      state.citizens = new Map(data.citizens.map((c) => [c.id, { ...c }]));
      state.buildings = new Map(data.world.buildings.map((b) => [b.id, b]));
      state.nodes = new Map(data.world.nodes.map((n) => [n.id, n]));
      state.world = { seed: data.world.seed, size: data.world.size, center: data.world.center, landmarks: data.world.landmarks || [] };
      state.animals = data.animals || [];
      state.stock = data.stock || {};
      state.society = { ...state.society, ...data.society };
      state.climate = { ...state.climate, ...data.climate };
      state.time = data.time ?? 0;
      state.day = data.day ?? 1;
      state.hour = data.hour ?? 7;
      state.rival = data.rival ?? null;
      state.minds = data.minds ?? null;
      state.avatar = data.avatar ?? { active: false };
      state.village = data.village ?? state.village;
      takeSim(data);
      if (!sameVillage) {
        state.feed = [];
        state.selection = null;
      }
      state.ready = true;
      emit("init", { sameVillage });
    },

    tick(data) {
      state.time = data.time ?? state.time;
      state.day = data.day ?? state.day;
      state.hour = data.hour ?? state.hour;
      state.light = data.light ?? state.light;
      if (data.weather) state.climate.weather = data.weather;
      for (const update of data.citizens || []) {
        const citizen = state.citizens.get(update.id);
        if (citizen) Object.assign(citizen, update);
      }
      if (data.animals) state.animals = data.animals;
      const wasInside = state.avatar.active;
      if (data.avatar) state.avatar = { ...state.avatar, ...data.avatar };
      if (wasInside !== Boolean(state.avatar.active)) emit("avatar", state.avatar);
      emit("tick", data);
    },

    patch(data) {
      for (const citizen of data.citizens || []) putCitizen(citizen);
      for (const id of data.removedCitizens || []) state.citizens.delete(id);
      for (const building of data.buildings || []) state.buildings.set(building.id, building);
      for (const id of data.removedBuildings || []) state.buildings.delete(id);
      for (const node of data.nodes || []) state.nodes.set(node.id, node);
      for (const id of data.removedNodes || []) state.nodes.delete(id);
      if (data.stock) state.stock = data.stock;
      if (data.society) state.society = { ...state.society, ...data.society };
      if (data.climate) state.climate = { ...state.climate, ...data.climate };
      if (data.rival !== undefined) state.rival = data.rival;
      if (data.minds !== undefined) state.minds = data.minds;
      if (data.sim) takeSim(data.sim);
      emit("patch", data);
      const { selection } = state;
      const gone = selection && !state.find(selection);
      if (gone) state.select(null);
    },

    find(selection) {
      if (!selection) return null;
      if (selection.kind === "citizen") return state.citizens.get(selection.id) ?? null;
      if (selection.kind === "building") return state.buildings.get(selection.id) ?? null;
      if (selection.kind === "node") return state.nodes.get(selection.id) ?? null;
      return state.animals.find((a) => a.id === selection.id) ?? null;
    },

    select(selection) {
      const same = selection?.id === state.selection?.id && selection?.kind === state.selection?.kind;
      if (same) return;
      state.selection = selection;
      emit("select", selection);
    },
    selectedCitizen: () => (state.selection?.kind === "citizen" ? state.citizens.get(state.selection.id) ?? null : null),
    setMode(mode) {
      state.mode = mode;
      emit("mode", mode);
    },
    living: () => [...state.citizens.values()].filter((c) => c.alive !== false),
    dead: () => [...state.citizens.values()].filter((c) => c.alive === false),
    nameOf: (id, fallback) => state.citizens.get(id)?.name ?? fallback ?? null,
    foodPortions: () => ["berries", "fish", "meat", "wheat", "meal"].reduce((sum, item) => sum + (state.stock[item] || 0), 0),
    modeKind: () => (typeof state.mode === "string" ? state.mode : state.mode?.eyes ? "eyes" : "follow"),
    modeTarget: () => (typeof state.mode === "string" ? null : state.mode?.eyes ?? state.mode?.follow ?? null),
  });
}
