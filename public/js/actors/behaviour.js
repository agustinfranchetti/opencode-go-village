export const POSE_CLIPS = {
  stand: "idle", idle: "idle", wait: "idle", look: "idle", rest: "sit", sit: "sit", relax: "sit", walk: "walk", run: "walk",
  chop: "chop", mine: "mine", pick: "pick", gather: "pick", forage: "pick", hoe: "hoe", till: "hoe", dig: "hoe", tend: "hoe", sow: "sow", plant: "sow",
  water: "water", harvest: "harvest", reap: "harvest", hammer: "hammer", build: "hammer", craft: "craft", fish: "fish", cast: "fish", cook: "cook", stir: "cook",
  eat: "eat", drink: "drink", sleep: "sleep", talk: "talk", listen: "talk", stare: "stare", wave: "wave", greet: "wave", kneel: "kneel", pray: "pray",
  cower: "cower", hide: "cower", cheer: "cheer", celebrate: "dance", dance: "dance", give: "give", heal: "heal", teach: "teach", speak: "speak", propose: "speak",
  vote: "vote", fight: "fight", throw: "hurl", hunt: "hurl", guard: "guard", defend: "guard", think: "think", paint: "paint", lift: "stoop", drop: "stoop", survey: "survey", dead: "die",
};

const ACTION_CLIPS = {
  eat: "eat", sleep: "sleep", farm: "hoe", cook: "cook", build: "hammer", help_build: "hammer", talk: "talk", give: "give", relax: "sit", celebrate: "dance",
  defend: "guard", heal: "heal", teach: "teach", propose: "speak", vote: "vote", pray: "pray", found_trade: "cheer", take_trade: "cheer",
};
const ITEM_CLIPS = { wood: "chop", stone: "mine", berries: "pick", fish: "fish", meat: "hurl", wheat: "harvest" };
const ACTION_TOOLS = { chop: "axe", mine: "pick", hoe: "hoe", harvest: "hoe", fish: "rod", hurl: "spear", fight: "spear", guard: "spear" };

export function clipForAction(action, item) {
  if (action === "gather") return ITEM_CLIPS[item] || "pick";
  return ACTION_CLIPS[action] || "idle";
}

export function chooseClip(tick, { item = null, seated = false } = {}) {
  if (tick.alive === false || tick.action === "dead") return "die";
  if (tick.sleeping || tick.step === "sleep") return "sleep";
  if (tick.moving) return tick.action === "flee" || tick.react === "flee" ? "panic" : "walk";
  if (tick.action === "flee" || tick.react === "flee") return "cower";
  if (tick.talkingTo || tick.speaking) return "talk";
  if (tick.pose && tick.pose !== "stand" && POSE_CLIPS[tick.pose]) {
    const clip = POSE_CLIPS[tick.pose];
    if (tick.pose === "throw" && !["gather", "defend"].includes(tick.action)) return "toss";
    if (tick.pose === "walk" || tick.pose === "run") return "idle";
    if (clip === "sit" && tick.action === "relax" && seated) return "drink";
    return clip;
  }
  if (tick.react === "stare") return "stare";
  if (tick.react === "greet") return "wave";
  if (tick.react === "kneel") return "kneel";
  if (tick.step === "talk") return "talk";
  if (tick.step === "eat") return "eat";
  if (tick.step === "work" || (tick.pose === undefined && tick.step !== "idle" && tick.step !== "walk")) return clipForAction(tick.action, item);
  return "idle";
}

export function toolWhileWalking(tick, item) {
  return ACTION_TOOLS[clipForAction(tick.action, item)] || null;
}

export function emotionOf(tick) {
  const needs = tick.needs || {};
  const lowest = Object.entries(needs).sort((a, b) => a[1] - b[1])[0];
  if (tick.alive === false) return null;
  if (tick.action === "flee" || tick.react === "flee") return "fear";
  if (tick.ill) return "ill";
  if ((tick.health ?? 1) < 0.35) return "hurt";
  if (lowest && lowest[1] < 0.22) return { food: "hungry", energy: "tired", social: "lonely", purpose: "bored" }[lowest[0]] || null;
  return null;
}
