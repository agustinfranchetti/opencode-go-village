export const WORLD_SIZE = 72;
export const DAY_SECONDS = 600;
export const SEASON_DAYS = 4;
export const SEASONS = ["spring", "summer", "autumn", "winter"];
export const WEATHERS = ["clear", "cloudy", "rain", "storm", "snow", "fog"];

export const TERRAIN = { DEEP: 0, SHALLOW: 1, SAND: 2, GRASS: 3, FERTILE: 4, FOREST: 5, ROCK: 6 };

export const NEEDS = ["food", "energy", "social", "purpose"];
export const CRITICAL_NEED = 0.25;

export const ITEMS = {
  wood: { food: 0, icon: "🪵" },
  stone: { food: 0, icon: "🪨" },
  berries: { food: 0.22, icon: "🫐" },
  fish: { food: 0.34, icon: "🐟" },
  meat: { food: 0.4, icon: "🍖" },
  wheat: { food: 0.08, icon: "🌾" },
  meal: { food: 0.7, icon: "🍲" },
};
export const ITEM_IDS = Object.keys(ITEMS);
export const FOOD_ITEMS = ["meal", "meat", "fish", "berries", "wheat"];
export const START_STOCK = { wood: 24, stone: 10, berries: 40, fish: 6, meat: 0, wheat: 12, meal: 12 };
export const CARRY_LIMIT = 8;

export const NODE_KINDS = {
  tree: { item: "wood", max: 5, regrowDays: 3, blocks: true },
  berry: { item: "berries", max: 6, regrowDays: 1.2, blocks: true },
  rock: { item: "stone", max: 12, regrowDays: 0, blocks: true },
};

export const ANIMAL_KINDS = {
  sheep: { hp: 1, speed: 1.1, meat: 3, cap: 12 },
  deer: { hp: 1, speed: 1.9, meat: 4, cap: 8 },
  chicken: { hp: 1, speed: 0.9, meat: 1, cap: 12 },
  wolf: { hp: 3, speed: 1.7, meat: 0, cap: 4, predator: true },
  bear: { hp: 6, speed: 1.3, meat: 6, cap: 1, predator: true },
};

export const BUILDINGS = {
  campfire: { w: 1, h: 1, cost: { wood: 3 }, labor: 8, zone: "center", role: "social", public: true, door: false },
  storehouse: { w: 3, h: 2, cost: { wood: 14, stone: 4 }, labor: 40, zone: "center", role: "storage", public: true },
  house: { w: 2, h: 2, cost: { wood: 10, stone: 2 }, labor: 34, zone: "residential", role: "sleep", beds: 2 },
  farm: { w: 3, h: 3, cost: { wood: 5 }, labor: 16, zone: "fertile", role: "farm", public: true, door: false, walkable: true },
  kitchen: { w: 2, h: 2, cost: { wood: 8, stone: 6 }, labor: 30, zone: "center", role: "cook", public: true },
  well: { w: 1, h: 1, cost: { stone: 6 }, labor: 16, zone: "center", role: "farmBoost", public: true, door: false },
  tavern: { w: 3, h: 2, cost: { wood: 16, stone: 6 }, labor: 48, zone: "center", role: "social", public: true },
  townhall: { w: 3, h: 3, cost: { wood: 20, stone: 14 }, labor: 70, zone: "center", role: "civic", public: true },
  market: { w: 3, h: 2, cost: { wood: 12, stone: 2 }, labor: 34, zone: "center", role: "social", public: true, door: false },
  workshop: { w: 2, h: 2, cost: { wood: 12, stone: 4 }, labor: 36, zone: "industry", role: "craft", public: true },
  school: { w: 3, h: 2, cost: { wood: 14, stone: 8 }, labor: 50, zone: "center", role: "learn", public: true },
  shrine: { w: 1, h: 1, cost: { stone: 8 }, labor: 24, zone: "scenic", role: "faith", public: true, door: false },
  church: { w: 3, h: 3, cost: { wood: 12, stone: 24 }, labor: 80, zone: "scenic", role: "faith", public: true },
  watchtower: { w: 1, h: 1, cost: { wood: 10, stone: 6 }, labor: 30, zone: "edge", role: "guard", public: true, door: false },
  garden: { w: 2, h: 2, cost: { wood: 3, stone: 1 }, labor: 12, zone: "residential", role: "beauty", public: true, door: false, walkable: true },
  statue: { w: 1, h: 1, cost: { stone: 10 }, labor: 28, zone: "center", role: "beauty", public: true, door: false },
};
export const BUILDING_KINDS = Object.keys(BUILDINGS);

export const WORK_KINDS = [
  "woodcutting", "mining", "foraging", "fishing", "hunting", "farming", "cooking",
  "building", "guarding", "healing", "teaching", "leading", "art", "faith",
];

export const ACTIONS = {
  eat: { params: {} },
  sleep: { params: {} },
  gather: { params: { item: "wood|stone|berries|fish|meat" } },
  farm: { params: {} },
  cook: { params: {} },
  build: { params: { kind: "building kind", name: "optional name" } },
  help_build: { params: { site: "building id" } },
  talk: { params: { to: "villager id" } },
  give: { params: { to: "villager id", item: "item", amount: "number" } },
  go: { params: { place: "building id or landmark" } },
  relax: { params: { place: "building id, optional" } },
  celebrate: { params: {} },
  defend: { params: {} },
  heal: { params: { to: "villager id" } },
  teach: { params: { to: "villager id" } },
  propose: { params: { text: "rule", effect: "optional law effect" } },
  vote: { params: { proposal: "proposal id", stance: "for|against" } },
  pray: { params: { text: "prayer" } },
  found_trade: { params: { name: "trade name", work: "work kind" } },
  take_trade: { params: { trade: "trade id" } },
  wander: { params: {} },
};
export const ACTION_IDS = Object.keys(ACTIONS);

export const LAW_EFFECTS = {
  ban_hunting: {},
  ration_food: {},
  curfew: {},
  festival: {},
  shared_labor: {},
  protect_forest: {},
  welcome_strangers: {},
};

export const TONES = ["warm", "neutral", "playful", "cold", "hostile"];

export const POWERS = {
  spawn_animal: { params: ["species", "count", "x", "y"], cost: 8, target: "tile" },
  spawn_villager: { params: ["name", "model", "x", "y"], cost: 30, target: "tile" },
  plant: { params: ["node", "x", "y", "radius"], cost: 6, target: "tile" },
  terraform: { params: ["mode", "x", "y", "radius"], cost: 15, target: "tile" },
  build: { params: ["kind", "name", "x", "y"], cost: 20, target: "tile" },
  finish_building: { params: ["building"], cost: 8, target: "building" },
  destroy: { params: ["target"], cost: 15, target: "any" },
  lightning: { params: ["x", "y"], cost: 15, target: "tile" },
  meteor: { params: ["x", "y"], cost: 45, target: "tile" },
  weather: { params: ["weather", "hours"], cost: 10, target: "none" },
  time: { params: ["hour"], cost: 12, target: "none" },
  season: { params: ["season"], cost: 25, target: "none" },
  stock: { params: ["item", "amount"], cost: 8, target: "none" },
  give: { params: ["citizen", "item", "amount"], cost: 4, target: "citizen" },
  need: { params: ["citizen", "need", "amount"], cost: 6, target: "citizen" },
  heal: { params: ["citizen"], cost: 6, target: "citizen" },
  kill: { params: ["citizen"], cost: 40, target: "citizen" },
  revive: { params: ["citizen"], cost: 35, target: "citizen" },
  move: { params: ["citizen", "x", "y"], cost: 5, target: "citizen" },
  whisper: { params: ["citizen", "text"], cost: 4, target: "citizen" },
  command: { params: ["citizen", "action"], cost: 8, target: "citizen" },
  bond: { params: ["a", "b", "amount"], cost: 8, target: "citizen" },
  persona: { params: ["citizen", "name", "trait", "bio"], cost: 10, target: "citizen" },
  law: { params: ["text", "effect"], cost: 20, target: "none" },
  repeal: { params: ["law"], cost: 12, target: "none" },
  omen: { params: ["text"], cost: 2, target: "none" },
};
export const POWER_IDS = Object.keys(POWERS);
export const TERRAFORM_MODES = ["raise", "lower", "water", "land", "sand", "fertile", "rock"];

export const AVATAR_FORMS = {
  human: { height: 1, speed: 3.2, run: 5.5, reach: 3, collides: true },
  giant: { height: 4, speed: 6, run: 10, reach: 6, collides: false },
  light: { height: 1.6, speed: 6, run: 12, reach: 5, collides: false },
};
export const AVATAR_ACTS = ["talk", "shout", "give", "bless", "strike", "comfort", "help", "gather", "lead", "release", "kneel", "dance"];
export const REACTIONS = ["stare", "greet", "kneel", "follow", "flee", "ignore"];
