// MockGateway: a drop-in stand-in for Gateway that returns canned, lively
// responses WITHOUT any network calls. Used by `npm run demo` so you can see
// the UI (and the society's rhythms) without spending API budget.
//
// It inspects the prompt text to tell apart the call kinds the sim makes
// (citizen persona, citizen decision, god persona, god decide, god converse)
// and returns plausible JSON / prose for each. Citizen personas draw from a
// fixed pool of unique full names, so no two villagers ever share a name.
//
// Same surface as Gateway: `async chat(model, system, user, { maxTokens, temperature })`.

const PERSONA_NAMES = [
  "Mira Castellano", "Tobias Ashworth", "Lena Okafor", "Rafael Marchetti",
  "Yuki Lindqvist", "Omar Castellano", "Anya Petrov", "Dorian Vasquez",
  "Selene Dubois", "Niko Ferreira", "Rosa Yildiz", "Augustus Holloway",
];
const TRAITS = [
  "thoughtful", "stubborn", "cheerful", "wary", "curious", "gentle",
  "fierce", "quiet", "ambitious", "devout", "practical", "dreamy",
];
const BIOS = [
  "Came to the village after a bad harvest upriver.",
  "Once sailed to a city no one here has seen.",
  "Knows the names of every tree in the woods.",
  "Doesn't talk much, but means what they say.",
  "Believes the village could be more than it is.",
  "Has a knack for finding things people lose.",
  "Wants to build something that outlasts them.",
  "Mistrusts strangers, loyal to friends.",
  "Can read the weather in the birds.",
  "Left a bigger place for a quieter life.",
  "Carries a knife that belonged to a parent.",
  "Thinks a lot about what's fair.",
];

const SAY_LINES = [
  "Mind how you go today.",
  "The pond's low. Worried about the fish.",
  "I saw a wolf near the woods last night.",
  "We should agree on something, soon.",
  "You look tired. Rest a while.",
  "Bread's thin this week.",
  "I've been thinking about what you said.",
  "Good weather for building.",
  "Don't trust the dark up by the trees.",
  "How long have you been here now?",
  "We could use a baker, I think.",
  "Something has to change around here.",
];
const THOUGHTS = [
  "Maybe I should head to the pond.",
  "It's been quiet. Too quiet.",
  "I wonder what the others think of me.",
  "There's work to do and I'm stalling.",
  "The shrine troubles me. In a good way.",
  "Hungry. Should find something to eat.",
  "I keep coming back to that idea.",
  "Tired. Maybe a rest would help.",
  "What if we made a rule about the wolves?",
  "I like it here. Mostly.",
];
const DO_LINES = [
  "forage for berries in the woods.",
  "chop wood for the village.",
  "sit by the pond and try to catch fish with my hands.",
  "rest a while.",
  "eat a meal.",
  "build a small house.",
  "hunt a sheep for food.",
  "stalk and kill a wolf near the woods.",
];
const PRAY_LINES = [
  "Please, a little rain for the crops.",
  "Watch over the village tonight.",
  "Grant us a good harvest.",
  "Keep the wolves from the door.",
  "Thank you for what we have.",
];
const PROPOSALS = [
  "No one may hunt sheep in the park.",
  "Share food with anyone who is hungry.",
  "The pond is closed at night.",
  "Build a wall before winter.",
  "Wolves must be killed on sight.",
  "No building on the riverbank.",
];

const GOD_NAMES = [
  "Aetherion", "The Watcher in the Reeds", "Old Stone",
  "He-Who-Counts-the-Leaves", "The Lantern",
];
const GOD_DEMEANORS = [
  "ancient and patient", "slow to anger, quick to laugh", "distant, fond of small things",
];
const GOD_DESCS = [
  "A quiet watcher over the village, who hears what is spoken at the shrine.",
  "An old presence that remembers when the river ran another way.",
  "A god of small harvests and long memory.",
];
const DIVINE_REPLIES = [
  "I hear you. The wind changes; watch the river tonight.",
  "So be it. A little bread, a little wood — small things, but yours.",
  "I turn my face toward your words. Go gently today.",
  "The shrine remembers. I will not forget what you asked.",
  "Small miracles for small requests. Take what you need.",
];
const GOD_DECIDES = [
  { action: "grant", how: "I add food to the village stores.", message: "Eat well tonight.", code_edit: false },
  { action: "grant", how: "I add wood to the village stores.", message: "Build, and stay warm.", code_edit: false },
  { action: "grant", how: "I send a gentle rain.", message: "The crops will thank you.", code_edit: false },
  { action: "wait", reason: "The time is not yet." },
  { action: "ignore", reason: "It is not mine to grant." },
];

export class MockGateway {
  constructor() {
    // per-model persona so decisions can stay in voice
    this._assigned = new Map();
    this._citizenIdx = 0;
    this._godIdx = 0;
    this._decideCounter = new Map();
    this._godDecideIdx = 0;
  }

  async chat(model, system, user, { maxTokens, temperature } = {}) {
    // simulate a little think-time so the UI's "busy" states actually show
    await sleep(280 + Math.random() * 620);
    const u = String(user || "");

    // ---- god persona ----
    if (/awaken as the divine presence/.test(u)) {
      const i = this._godIdx++ % GOD_NAMES.length;
      const p = {
        name: GOD_NAMES[i],
        demeanor: GOD_DEMEANORS[i % GOD_DEMEANORS.length],
        description: GOD_DESCS[i % GOD_DESCS.length],
      };
      return JSON.stringify(p);
    }

    // ---- citizen persona ----
    if (/about to become a villager/.test(u)) {
      const i = this._citizenIdx++ % PERSONA_NAMES.length;
      const persona = {
        name: PERSONA_NAMES[i],
        age: 19 + ((i * 11) % 48),
        personalityTrait: TRAITS[i % TRAITS.length],
        bio: BIOS[i % BIOS.length],
      };
      this._assigned.set(model.id, persona);
      return JSON.stringify(persona);
    }

    // ---- god decides on queued prayers ----
    if (/Choose how to respond to these prayers/.test(u)) {
      const m = u.match(/(\d+)\.\s[^]*?prays:/);
      const prayerNum = m ? Number(m[1]) : 1;
      const d = GOD_DECIDES[this._godDecideIdx++ % GOD_DECIDES.length];
      return JSON.stringify({ ...d, prayer: prayerNum });
    }

    // ---- god converses with the player (fellow god) ----
    if (/Reply now|other god says to you/i.test(u)) {
      return DIVINE_REPLIES[Math.floor(Math.random() * DIVINE_REPLIES.length)];
    }

    // ---- citizen decision ----
    if (/Choose ONE action/.test(u)) {
      return this._citizenDecision(model, u);
    }

    // unknown call shape — safe no-op
    return JSON.stringify({ action: "reflect", content: "…" });
  }

  _citizenDecision(model, u) {
    const counter = (this._decideCounter.get(model.id) || 0) + 1;
    this._decideCounter.set(model.id, counter);

    // nearby people: parse the "Nearby people: id "Name" ... " line only
    const nearMatch = u.match(/Nearby people:\s*(.*)/);
    const nearby = nearMatch
      ? [...nearMatch[1].matchAll(/([a-z0-9][a-z0-9.\-]*)\s+"([^"]+)"/g)].map((m) => ({ id: m[1], name: m[2] }))
      : [];

    // POI ids from the move action's "one of [...]" list
    const poiMatch = u.match(/one of \[([^\]]+)\]/);
    const pois = poiMatch ? [...poiMatch[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]) : [];

    // open proposals present?
    const hasProposals = /Open proposals you could vote on/.test(u) && /\d+\.\s+"/.test(u);

    // is the citizen near the shrine? (let them pray to feed the god loop)
    const nearShrine = /shrine/i.test(u);

    const r = Math.random();

    if (nearShrine && r < 0.18) {
      return JSON.stringify({ action: "pray", content: pick(PRAY_LINES) });
    }
    if (hasProposals && r < 0.16) {
      return JSON.stringify({ action: "vote", proposal: 1, stance: Math.random() < 0.6 ? "for" : "against" });
    }
    if (r < 0.22 && counter % 8 === 0) {
      return JSON.stringify({ action: "propose", content: pick(PROPOSALS) });
    }
    if (r < 0.5 && nearby.length) {
      const target = pick(nearby);
      return JSON.stringify({ action: "say", to: target.id, content: pick(SAY_LINES) });
    }
    if (r < 0.7 && pois.length) {
      return JSON.stringify({ action: "move", to: pick(pois) });
    }
    if (r < 0.88) {
      return JSON.stringify({ action: "reflect", content: pick(THOUGHTS) });
    }
    return JSON.stringify({ action: "do", description: pick(DO_LINES) });
  }
}

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
