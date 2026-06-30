// Citizen: one autonomous villager driven by its real model.
//
// Each citizen runs its OWN loop (jittered setTimeout, no turn-taking) and keeps
// its own memory. On each decision it asks its model for ONE structured action,
// executes it, and schedules the next think. Movement toward a destination runs
// continuously in City.update() between decisions, so the village always looks
// alive even while models are "thinking".

import { POIS, clampToWorld, randomPoint, nearRiver } from "./map.js";

const CHAT_RADIUS = 95;
const WALK_SPEED = 56; // px/s
const NEAR = 14; // px considered "arrived"
const AT_PLACE = 75; // px considered "at" a POI for action purposes

// vote requires being at Town Hall — the one spatial rule we keep explicit.
// Everything else is open-ended: citizens describe what they do in natural
// language via the "do" action, and the world figures out the effect.
const VOTE_PLACE = "townhall";

const TIER_INTERVAL = {
  quiet: { base: 22000, jitter: 6000 },
  moderate: { base: 11000, jitter: 3500 },
  gregarious: { base: 5500, jitter: 2000 },
};

const ETHOS = `You are a person living in a small village with other people. You have the same needs any human has — food, rest, shelter, company, and something to do with your days.
No one is in charge. There is no instruction manual. You and the others must figure out how to live together and build something worth living in.
Be a real person: have opinions, form relationships, change your mind, disagree sometimes. Keep what you say short and natural. You are not an assistant. Never mention that you are an AI or a language model.`;

export class Citizen {
  constructor({ model, gateway, ledger, sim, emit, house, index, city }) {
    this.model = model;
    this.id = model.id;
    this.gateway = gateway;
    this.ledger = ledger;
    this.sim = sim; // { paused, speed }
    this.emit = emit; // (type, payload) => void
    this.house = house;
    this.city = city; // back-reference for world mutations (build/profession)

    // persona (filled by self-invention on first run, else hydrated)
    this.name = model.name;
    this.age = null;
    this.personalityTrait = null;
    this.bio = null;
    this.profession = null;
    this.personaReady = false;

    // state
    const [hx, hy] = house ? [house.x, house.y] : randomPoint();
    this.x = hx + (Math.random() - 0.5) * 30;
    this.y = hy + (Math.random() - 0.5) * 30;
    this.vx = 0;
    this.vy = 0;
    this.dest = null; // {x, y}
    this.facing = "down";
    this.mood = 0.6; // 0..1
    // needs: 1 = satisfied, 0 = desperate. They decay slowly over time.
    this.needs = { hunger: 0.7, energy: 0.8, social: 0.6, purpose: 0.5 };
    this.memory = []; // recent short strings (most recent last)
    this.relations = {}; // citizenId -> { count, sentiment (-1..1) }
    this.busy = false; // true while a model call is in flight
    this.wanderPauseUntil = 0;
    this.index = index;
  }

  setPersona(p) {
    this.name = p.name || this.model.name;
    this.age = p.age ?? null;
    this.personalityTrait = p.personalityTrait || p.trait || null;
    this.bio = p.bio || null;
    this.personaReady = true;
  }

  // ---- persona self-invention (one cheap call, cached by the store) ----
  //
  // `takenNames` is the list of full names already claimed by other villagers
  // (and the god). We pass it in so the model can steer clear of them — this is
  // the guardrail against every citizen converging on the same handful of names.
  async inventPersona(takenNames = []) {
    const system = ETHOS;
    const taken = takenNames.filter(Boolean);
    const takenLine = taken.length
      ? `\nOther villagers already go by: ${taken.map((n) => `"${n}"`).join(", ")}.\nDo NOT reuse any of those names, and do not share a first name OR a surname with any of them. Pick something distinctly yours.`
      : "";
    const user = `You are about to become a villager. Invent a brief persona for yourself — a full name made of a first name AND a surname (two words, e.g. "Mira Castellano"; a name a real human might have, NOT your model name), your age, your single most defining personality trait (one or two words), and a one-sentence bio about who you are.${takenLine}
Respond with ONLY a JSON object on a single line, no commentary:
{"name":"<first> <surname>","age":NN,"personalityTrait":"...","bio":"..."}`;
    try {
      const raw = await this.gateway.chat(this.model, system, user, { maxTokens: 2000, temperature: 1.0 });
      const p = parseJson(raw);
      if (p && p.name) {
        p.name = ensureFullName(p.name, taken);
        this.setPersona(p);
        return p;
      }
    } catch (e) {
      this.emit("log", { level: "warn", msg: `persona invent failed for ${this.id}: ${e.message}` });
    }
    // graceful fallback so the sim still runs THIS session, but keep personaReady
    // false so we retry real self-invention on the next startup.
    const fb = {
      name: fallbackName(this.index, taken),
      age: 20 + ((this.index * 7) % 50),
      personalityTrait: "thoughtful",
      bio: "A quiet newcomer to the village.",
    };
    this.name = fb.name;
    this.age = fb.age;
    this.personalityTrait = fb.personalityTrait;
    this.bio = fb.bio;
    return fb;
  }

  start() {
    this._running = true;
    this._schedule(400 + Math.random() * 1200);
  }

  stop() {
    this._running = false;
    if (this._timer) clearTimeout(this._timer);
  }

  _schedule(delay) {
    if (!this._running) return;
    this._timer = setTimeout(() => this.live(), Math.max(200, delay));
  }

  async live() {
    if (!this._running) return;
    if (this.sim.paused) {
      this._schedule(500);
      return;
    }
    if (this.busy) {
      this._schedule(800);
      return;
    }
    this.busy = true;
    try {
      await this.decide();
    } catch (e) {
      this.emit("log", { level: "warn", msg: `${this.id} decide error: ${e.message}` });
    } finally {
      this.busy = false;
      const t = TIER_INTERVAL[this.model.talkTier] || TIER_INTERVAL.moderate;
      const delay = (t.base + (Math.random() * 2 - 1) * t.jitter) / (this.sim.speed || 1);
      this._schedule(delay);
    }
  }

  // ---- one model-driven decision ----
  async decide() {
    const nearby = this.nearbyCitizens();
    const open = this.ledger.openProposalsFor(this);
    const poi = this.nearestPoi();

    const lines = [];
    lines.push(`You are ${this.name} (age ${this.age ?? "?"}, trait: ${this.personalityTrait ?? "?"}${this.profession ? `, ${this.profession}` : ""}).`);
    lines.push(`You are near ${poi.name}. Mood: ${moodWord(this.mood)}.`);
    // needs as feelings, not numbers — the citizen feels them, doesn't see stats
    const feelings = [];
    if (this.needs.hunger < 0.4) feelings.push("you are hungry");
    if (this.needs.energy < 0.3) feelings.push("you are tired");
    if (this.needs.social < 0.35) feelings.push("you feel lonely");
    if (this.needs.purpose < 0.3) feelings.push("you feel restless, like you need something to do");
    if (feelings.length) lines.push(`Right now ${feelings.join(", ")}.`);
    if (nearby.length) {
      lines.push("Nearby people: " + nearby.map((c) => `${c.id} "${c.name}"${c.profession ? ` the ${c.profession}` : ""} (${moodWord(c.mood)})`).join(", "));
    } else {
      lines.push("No one is nearby right now.");
    }
    if (this.memory.length) {
      lines.push("Recent things you remember:");
      this.memory.slice(-8).forEach((m) => lines.push(`- ${m}`));
    }
    if (this.ledger.laws.length) {
      lines.push("Village laws (you should generally respect these):");
      lines.push(this.ledger.lawsSummary());
    }
    if (this.city.professions.length) {
      lines.push("Professions villagers have taken up:");
      lines.push(this.city.professionsSummary());
    }
    if (open.length) {
      lines.push("Open proposals you could vote on (you must be at Town Hall to vote):");
      open.forEach((p, i) => lines.push(`${i + 1}. "${p.text}" — proposed by ${p.proposerName}`));
    }

    // If near the shrine, describe what they see — no explanation of purpose.
    const shrine = POIS.find((p) => p.id === "shrine");
    if (shrine && Math.hypot(shrine.x - this.x, shrine.y - this.y) < 70) {
      lines.push("Nearby there is an old stone shrine. A weathered book rests upon it, its pages filled with writings about a presence that watches over the village and can shape reality.");
    }

    // nearby wildlife + fish (the ecosystem)
    if (this.city.ecosystem) {
      const wild = this.city.ecosystem.nearbyWildlife(this.x, this.y);
      if (wild) {
        const seen = [];
        if (wild.sheep) seen.push(`${wild.sheep} sheep`);
        if (wild.deer) seen.push(`${wild.deer} deer`);
        if (wild.wolf) seen.push(`${wild.wolf} wolf${wild.wolf > 1 ? "es" : ""}`);
        if (seen.length) lines.push(`Nearby wildlife: ${seen.join(", ")}.`);
        if (wild.wolf) lines.push("A wolf is close — wolves are dangerous; they kill sheep and threaten people. You could try to kill it.");
      }
      const pond = POIS.find((p) => p.id === "pond");
      const nearWater = (pond && Math.hypot(pond.x - this.x, pond.y - this.y) < 110) || nearRiver(this.x, this.y);
      if (nearWater) {
        const f = this.city.ecosystem.fish;
        lines.push(`The water here holds ${f} fish${f === 0 ? " — the waters are fished out" : ""}.`);
      }
    }

    const actions = [
      'say: talk to a nearby person — you must be close to them (fields: "to": person id, "content": what you say)',
      'do: attempt anything you want — describe what you do in a sentence (fields: "description": what you do)',
      'move: walk to a place (fields: "to": one of [' + POIS.map((p) => `"${p.id}"`).join(", ") + '])',
      'reflect: a private thought no one hears (fields: "content": your thought)',
      'propose: suggest a new village rule (fields: "content": the rule, <=140 chars)',
      'vote: vote on an open proposal — you must be at Town Hall (fields: "proposal": number from the list, "stance": "for"|"against")',
    ];
    const user =
      lines.join("\n") +
      `\n\nChoose ONE action. Respond with ONLY a JSON object on a single line, no commentary.\nActions:\n` +
      actions.join("\n") +
      `\nExample: {"action":"do","description":"I walk to the pond and try to catch fish with my hands."}`;

    const raw = await this.gateway.chat(this.model, ETHOS, user, { maxTokens: 4000, temperature: 0.95 });
    const act = parseJson(raw) || { action: "reflect", content: raw.slice(0, 140) };
    this._execute(act, nearby, open);
  }

  _execute(act, nearby, open) {
    // ---- spatial gating: vote requires Town Hall, pray requires Shrine ----
    const neededPlace = act.action === "vote" ? VOTE_PLACE : act.action === "pray" ? "shrine" : null;
    if (neededPlace) {
      const poi = POIS.find((p) => p.id === neededPlace);
      if (poi && Math.hypot(poi.x - this.x, poi.y - this.y) > AT_PLACE) {
        // not there yet — walk to the place, try again next turn
        this.dest = { x: poi.x + (Math.random() - 0.5) * 50, y: poi.y + (Math.random() - 0.5) * 50, label: poi.name };
        this._remember(`You need to be at ${poi.name} to do that, so you headed there.`);
        this.emit("travel", { from: this.id, fromName: this.name, to: poi.id, toName: poi.name, reason: act.action });
        return;
      }
    }

    const poi = this.nearestPoi();
    switch (act.action) {
      case "say": {
        const target = nearby.find((c) => c.id === act.to) || null;
        if (target && act.content) {
          const content = String(act.content).slice(0, 160);
          this._remember(`You said to ${target.name}: "${content}"`);
          target._hearFrom(this, content);
          this._relate(target.id, 0.04);
          this.needs.social = clamp01(this.needs.social + 0.08);
          this.emit("speech", { from: this.id, fromName: this.name, to: target.id, toName: target.name, content });
        } else if (act.content) {
          this._remember(`You muttered: "${String(act.content).slice(0, 120)}"`);
          this.emit("speech", { from: this.id, fromName: this.name, to: null, toName: null, content: String(act.content).slice(0, 160) });
        }
        break;
      }
      case "propose": {
        const p = this.ledger.propose(this, act.content);
        if (p) {
          this._remember(`You proposed: "${p.text}"`);
        } else {
          this._remember(`You considered proposing something but held back.`);
        }
        break;
      }
      case "vote": {
        const idx = Math.floor(Number(act.proposal)) - 1;
        const stance = act.stance === "against" ? "against" : "for";
        const p = open[idx];
        if (p) {
          this.ledger.vote(this, p.id, stance);
          this._remember(`You voted ${stance} on "${p.text}".`);
          const proposer = this._all.find((c) => c.id === p.proposerId);
          if (proposer && proposer.id !== this.id) {
            this._relate(proposer.id, stance === "for" ? 0.06 : -0.05);
            proposer._relate(this.id, stance === "for" ? 0.03 : -0.03);
          }
          this.needs.purpose = clamp01(this.needs.purpose + 0.06);
        } else {
          this._remember(`You thought about voting but had nothing to vote on.`);
        }
        break;
      }
      case "move": {
        const dest = POIS.find((p) => p.id === act.to);
        if (dest) {
          this.dest = { x: dest.x + (Math.random() - 0.5) * 40, y: dest.y + (Math.random() - 0.5) * 40, label: dest.name };
          this._remember(`You headed to ${dest.name}.`);
        } else {
          this._wander();
        }
        break;
      }
      case "do": {
        const desc = String(act.description || "").slice(0, 200);
        const effect = this._interpretDo(desc, poi);
        this._remember(`You ${desc}`);
        if (effect.summary) this._remember(effect.summary);
        this.emit("do", { from: this.id, fromName: this.name, description: desc, effect: effect.summary });
        this.needs.purpose = clamp01(this.needs.purpose + 0.05);
        this.mood = clamp01(this.mood + (Math.random() * 0.04 - 0.01));
        break;
      }
      case "pray": {
        const content = String(act.content || "").slice(0, 200);
        if (content) {
          this.city.pray(this, content);
          this._remember(`You prayed: "${content}"`);
          this.needs.purpose = clamp01(this.needs.purpose + 0.1);
          this.mood = clamp01(this.mood + 0.05);
          this.emit("pray", { from: this.id, fromName: this.name, content });
        }
        break;
      }
      case "build_house": {
        const built = this.city.buildHouse(this, act.label);
        if (built) {
          this._remember(`You built a house${built.label ? ` called "${built.label}"` : ""} near ${poi.name}.`);
        } else {
          this._remember(`You started to build but couldn't place a house here.`);
        }
        break;
      }
      case "create_profession": {
        const prof = this.city.createProfession(this, act.name, act.description);
        if (prof) {
          this._remember(`You founded the profession of ${prof.name}.`);
        } else {
          this._remember(`You thought about founding a profession but didn't.`);
        }
        break;
      }
      case "take_profession": {
        const name = String(act.name || "").trim();
        const ok = this.city.takeProfession(this, name);
        if (ok) {
          this._remember(`You took up the profession of ${name}.`);
        } else {
          this._remember(`You considered taking up "${name}" but it isn't a profession yet.`);
        }
        break;
      }
      default: {
        const content = act.content ? String(act.content).slice(0, 140) : "…";
        this._remember(`You thought: "${content}"`);
        this.mood = clamp01(this.mood + (Math.random() * 0.06 - 0.02));
        this.emit("reflect", { from: this.id, fromName: this.name, content });
      }
    }
  }

  // Interpret a free-form "do" description. The citizen doesn't know these rules
  // — they just act and the world responds. Not an LLM call; a simple matcher
  // that checks what they described and where they are.
  _interpretDo(desc, poi) {
    const d = desc.toLowerCase();
    const r = this.city.resources || {};
    const near = (id) => {
      const p = POIS.find((x) => x.id === id);
      return p && Math.hypot(p.x - this.x, p.y - this.y) < 100;
    };

    // praying at the shrine — for any reason (thanks, help, praise, anything)
    if (/(pray|kneel|offer|worship|altar|shrine|divine|god)/.test(d) && near("shrine")) {
      this.city.pray(this, desc);
      this.needs.purpose = clamp01(this.needs.purpose + 0.1);
      this.mood = clamp01(this.mood + 0.05);
      this.emit("pray", { from: this.id, fromName: this.name, content: desc });
      return { summary: `You prayed at the shrine.` };
    }
    // reading the book at the shrine — discovering religion
    if (/(read|book|tome|scripture|scroll|writing|carving)/.test(d) && near("shrine")) {
      this._remember("You read the old book at the shrine. It speaks of a presence that watches over the village and can shape reality — a power that hears those who kneel here and ask.");
      return { summary: `You read the shrine's book. It tells of a divine presence that hears prayers.` };
    }
    // building a house
    if (/(build|construct|raise).*(house|home|cottage|shelter|hut|dwelling)/.test(d)) {
      const built = this.city.buildHouse(this, null);
      if (built) {
        this.needs.purpose = clamp01(this.needs.purpose + 0.1);
        return { summary: `You built a house.` };
      }
      return { summary: `You tried to build but couldn't find a good spot.` };
    }
    // creating/founding a profession or trade
    if (/(found|create|start|establish).*(profession|trade|craft|job|guild|occupation)/.test(d)) {
      // try to extract a name from the description
      const m = desc.match(/(?:profession|trade|craft|job|guild|occupation)\s*(?:of|as|called|named)?\s*(?:a|an|the)?\s*(\w[\w\s-]*)/i);
      const name = m ? m[1].trim().slice(0, 40) : null;
      if (name) {
        const prof = this.city.createProfession(this, name, null);
        if (prof) {
          this.needs.purpose = clamp01(this.needs.purpose + 0.1);
          return { summary: `You founded the trade of ${prof.name}.` };
        }
      }
      return { summary: null };
    }
    // taking up a profession
    if (/(take up|become|start (?:as|being)|apprentice).*(?:profession|trade|craft|job|occupation)?/.test(d)) {
      const m = desc.match(/(?:become|take up|start as|apprentice)\s*(?:a|an|the)?\s*(\w[\w\s-]*)/i);
      const name = m ? m[1].trim().slice(0, 40) : null;
      if (name) {
        const ok = this.city.takeProfession(this, name);
        if (ok) {
          this.needs.purpose = clamp01(this.needs.purpose + 0.08);
          return { summary: `You took up ${name}.` };
        }
      }
      return { summary: null };
    }
    // kill a nearby wolf — defending the village
    if (/(kill|fight|slay|attack|hunt).*(wolf|wolves)/.test(d) && this.city.ecosystem) {
      const wr = this.city.ecosystem.killNearbyWolf(this);
      if (wr.ok) {
        this.needs.purpose = clamp01(this.needs.purpose + 0.1);
        this.mood = clamp01(this.mood + 0.04);
        return { summary: `You killed a wolf. The village is safer for it.` };
      }
      return { summary: `You looked for a wolf to kill but found none nearby.` };
    }
    // hunt wild prey (sheep or deer) for food
    if (/(hunt|kill|chase|stalk|spear|shoot|throw|trap).*(sheep|deer|stag|buck|doe|ram|ewe|lamb)/.test(d) && this.city.ecosystem) {
      const sp = /deer|stag|buck|doe/.test(d) ? "deer" : "sheep";
      const hr = this.city.ecosystem.hunt(this, sp);
      if (hr.ok) {
        this.needs.hunger = clamp01(this.needs.hunger + 0.4);
        this.needs.purpose = clamp01(this.needs.purpose + 0.05);
        return { summary: `You hunted a ${sp}. The village now has ${this.city.resources.food} food.` };
      }
      return { summary: `You tried to hunt a ${sp} but there were none nearby.` };
    }
    // fishing in the pond or river — depletes the fish population
    if (/(fish|angle|cast|rod|line|net)/.test(d) && (near("pond") || nearRiver(this.x, this.y)) && this.city.ecosystem) {
      const fr = this.city.ecosystem.fish(this);
      if (fr.ok) {
        this.needs.hunger = clamp01(this.needs.hunger + 0.3);
        return { summary: `You caught a fish. The village now has ${this.city.resources.food} food.` };
      }
      return { summary: `You tried to fish but the waters are empty.` };
    }
    // food: foraging
    if (/(forage|gather|pick|berry|berries|fruit|hunt|snare|trap)/.test(d) && (near("woods") || near("park"))) {
      const amt = 1 + Math.floor(Math.random() * 2);
      this.city.addResource("food", amt);
      this.needs.hunger = clamp01(this.needs.hunger + 0.2);
      return { summary: `You found ${amt} food. The village now has ${this.city.resources.food} food.` };
    }
    // wood
    if (/(chop|wood|timber|log|tree|branch|lumber)/.test(d) && near("woods")) {
      const amt = 1 + Math.floor(Math.random() * 3);
      this.city.addResource("wood", amt);
      return { summary: `You gathered ${amt} wood. The village now has ${this.city.resources.wood} wood.` };
    }
    // eating
    if (/(eat|cook|meal|feast|dinner|lunch|bread|soup)/.test(d)) {
      if (r.food > 0) {
        this.city.addResource("food", -1);
        this.needs.hunger = clamp01(this.needs.hunger + 0.5);
        return { summary: `You ate. The village now has ${this.city.resources.food} food.` };
      }
      this.needs.hunger = clamp01(this.needs.hunger + 0.1);
      return { summary: `You tried to eat but there was no food. You went hungry.` };
    }
    // sleeping / resting
    if (/(sleep|rest|nap|bed|lie down|tired)/.test(d)) {
      this.needs.energy = clamp01(this.needs.energy + 0.5);
      return { summary: `You rested. You feel refreshed.` };
    }
    // building/crafting with wood
    if (/(build|construct|craft|make|carpentry)/.test(d)) {
      if (r.wood > 0) {
        this.city.addResource("wood", -1);
        return { summary: `You used some wood. The village now has ${this.city.resources.wood} wood.` };
      }
      return { summary: `You tried to build but had no materials.` };
    }
    // social / helping
    if (/(help|assist|teach|share|give)/.test(d)) {
      this.needs.social = clamp01(this.needs.social + 0.15);
      this.needs.purpose = clamp01(this.needs.purpose + 0.08);
      return { summary: null };
    }
    // default: the act itself is its own reward
    return { summary: null };
  }

  // Needs decay slowly over time — citizens get hungry, tired, lonely.
  decayNeeds(dt) {
    const rate = 0.003 * (this.sim.speed || 1); // per second
    this.needs.hunger = Math.max(0, this.needs.hunger - rate * dt);
    this.needs.energy = Math.max(0, this.needs.energy - rate * 0.7 * dt);
    this.needs.social = Math.max(0, this.needs.social - rate * 0.5 * dt);
    this.needs.purpose = Math.max(0, this.needs.purpose - rate * 0.4 * dt);
    // mood drifts toward the average of needs
    const avg = (this.needs.hunger + this.needs.energy + this.needs.social + this.needs.purpose) / 4;
    this.mood = clamp01(this.mood + (avg - this.mood) * 0.002 * dt);
  }

  _hearFrom(other, content) {
    this._remember(`${other.name} said to you: "${content}"`);
    this.mood = clamp01(this.mood + 0.03);
    this._relate(other.id, 0.03);
  }

  // Track a relationship with another citizen. sentiment in [-1, 1].
  _relate(citizenId, delta) {
    if (!this.relations[citizenId]) {
      this.relations[citizenId] = { count: 0, sentiment: 0 };
    }
    this.relations[citizenId].count++;
    this.relations[citizenId].sentiment = clamp11(this.relations[citizenId].sentiment + delta);
  }

  // Returns a sorted array of relations for the inspector: { id, name, count, sentiment, color }
  relationsList() {
    const list = [];
    for (const [id, r] of Object.entries(this.relations)) {
      const other = this._all.find((c) => c.id === id);
      if (!other) continue;
      list.push({ id, name: other.name, color: other.model.color, count: r.count, sentiment: Math.round(r.sentiment * 100) / 100 });
    }
    list.sort((a, b) => b.count - a.count);
    return list;
  }

  _remember(line) {
    this.memory.push(line);
    if (this.memory.length > 16) this.memory.shift();
  }

  _wander() {
    const [x, y] = randomPoint();
    this.dest = { x, y, label: "wander" };
  }

  // ---- called every physics tick by City ----
  update(dt) {
    this.decayNeeds(dt);
    if (!this.dest) {
      // idle: occasionally pick a small wander
      if (Date.now() > this.wanderPauseUntil && Math.random() < 0.004) {
        this._wander();
        this.wanderPauseUntil = Date.now() + 5000 + Math.random() * 8000;
      }
      this.vx = this.vy = 0;
      return;
    }
    const dx = this.dest.x - this.x;
    const dy = this.dest.y - this.y;
    const dist = Math.hypot(dx, dy);
    if (dist < NEAR) {
      this.dest = null;
      this.wanderPauseUntil = Date.now() + 4000 + Math.random() * 6000;
      this.vx = this.vy = 0;
      return;
    }
    const ux = dx / dist;
    const uy = dy / dist;
    this.vx = ux * WALK_SPEED;
    this.vy = uy * WALK_SPEED;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    [this.x, this.y] = clampToWorld(this.x, this.y);
    this.facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up");
  }

  // ---- helpers ----
  nearbyCitizens() {
    return this._all
      .filter((c) => c.id !== this.id && Math.hypot(c.x - this.x, c.y - this.y) < CHAT_RADIUS)
      .map((c) => ({ id: c.id, name: c.name, mood: c.mood, profession: c.profession }));
  }

  nearestPoi() {
    let best = POIS[0];
    let bd = Infinity;
    for (const p of POIS) {
      const d = Math.hypot(p.x - this.x, p.y - this.y);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    return best;
  }

  setPeers(all) {
    this._all = all;
  }

  snapshot() {
    return {
      id: this.id,
      name: this.name,
      model: this.model.name,
      color: this.model.color,
      age: this.age,
      personalityTrait: this.personalityTrait,
      profession: this.profession,
      bio: this.bio,
      x: Math.round(this.x),
      y: Math.round(this.y),
      facing: this.facing,
      moving: !!(this.vx || this.vy),
      mood: Math.round(this.mood * 100) / 100,
      needs: {
        hunger: Math.round(this.needs.hunger * 100) / 100,
        energy: Math.round(this.needs.energy * 100) / 100,
        social: Math.round(this.needs.social * 100) / 100,
        purpose: Math.round(this.needs.purpose * 100) / 100,
      },
      busy: this.busy,
      personaReady: this.personaReady,
      memory: this.memory.slice(-6),
      relations: this.relationsList().slice(0, 12),
    };
  }

  serialize() {
    return {
      id: this.id,
      name: this.name,
      age: this.age,
      personalityTrait: this.personalityTrait,
      profession: this.profession,
      bio: this.bio,
      personaReady: this.personaReady,
      x: this.x,
      y: this.y,
      facing: this.facing,
      mood: this.mood,
      needs: this.needs,
      memory: this.memory,
      relations: this.relations,
    };
  }

  hydrate(data) {
    if (!data) return;
    this.name = data.name || this.name;
    this.age = data.age ?? this.age;
    this.personalityTrait = data.personalityTrait ?? this.personalityTrait;
    this.profession = data.profession ?? this.profession;
    this.bio = data.bio ?? this.bio;
    this.personaReady = data.personaReady ?? this.personaReady;
    if (typeof data.x === "number") this.x = data.x;
    if (typeof data.y === "number") this.y = data.y;
    this.facing = data.facing || this.facing;
    this.mood = typeof data.mood === "number" ? data.mood : this.mood;
    if (data.needs && typeof data.needs === "object") {
      this.needs = {
        hunger: data.needs.hunger ?? 0.7,
        energy: data.needs.energy ?? 0.8,
        social: data.needs.social ?? 0.6,
        purpose: data.needs.purpose ?? 0.5,
      };
    }
    this.memory = Array.isArray(data.memory) ? data.memory : [];
    this.relations = (data.relations && typeof data.relations === "object") ? data.relations : {};
  }
}

function moodWord(m) {
  if (m > 0.75) return "content";
  if (m > 0.5) return "ok";
  if (m > 0.3) return "uneasy";
  return "glum";
}

function clamp01(n) {
  return Math.max(0, Math.min(1, n));
}
function clamp11(n) {
  return Math.max(-1, Math.min(1, n));
}

// Tries hard to extract a JSON action object from a possibly messy reasoning-model
// response. Reasoning text often contains several {...} fragments (examples, schema
// refs); the actual answer is usually the LAST valid one with an "action" field.
export function parseJson(raw) {
  if (!raw) return null;
  let s = String(raw).trim();
  s = s.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();

  // fast path: the whole thing is JSON
  const direct = tryParse(s);
  if (direct && direct.action) return direct;

  // find every {...} substring (non-greedy, balanced-ish) and try them last-first
  const found = [];
  let depth = 0, start = -1;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "{") {
      if (depth === 0) start = i;
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 0 && start !== -1) {
        found.push(s.slice(start, i + 1));
        start = -1;
      }
    }
  }
  for (let i = found.length - 1; i >= 0; i--) {
    const obj = tryParse(found[i]);
    if (obj && obj.action) return obj;
  }
  // last resort: any parseable object
  for (let i = found.length - 1; i >= 0; i--) {
    const obj = tryParse(found[i]);
    if (obj) return obj;
  }
  return null;
}

function tryParse(str) {
  try {
    return JSON.parse(str);
  } catch {
    try {
      return JSON.parse(str.replace(/,\s*([}\]])/g, "$1"));
    } catch {
      return null;
    }
  }
}

const FALLBACK_NAMES = [
  "Mara Holloway", "Fenn Okafor", "Oskar Reyes", "Lior Vasquez", "Wren Abernathy", "Sora Lindqvist",
  "Ivo Marchetti", "Nola Ferreira", "Pell Nakamura", "Tova Andersson", "Bram Okonkwo", "Ines Castillo",
  "Calix Dubois", "Della Romano", "Esra Yildiz", "Junia Patel",
];

// Surname pool used to repair single-word names or break accidental collisions.
const SURNAMES = [
  "Ashworth", "Beaumont", "Castellano", "Dubois", "Ferreira", "Holloway",
  "Lindqvist", "Marchetti", "Nakamura", "Okafor", "Patel", "Reyes",
  "Romano", "Vasquez", "Yildiz", "Andersson", "Castillo", "Okonkwo",
];

function fallbackName(i, taken = []) {
  const base = FALLBACK_NAMES[i % FALLBACK_NAMES.length];
  if (!taken.some((t) => t && t.toLowerCase() === base.toLowerCase())) return base;
  // clash with an existing name: splice in a fresh surname until it's unique
  for (const s of SURNAMES) {
    const candidate = `${base.split(" ")[0]} ${s}`;
    if (!taken.some((t) => t && t.toLowerCase() === candidate.toLowerCase())) return candidate;
  }
  return base;
}

// Guarantee a two-word name and break exact collisions with names already taken.
function ensureFullName(name, taken = []) {
  let n = String(name || "").trim().replace(/\s+/g, " ");
  if (!n) return n;
  const parts = n.split(" ");
  if (parts.length < 2) {
    n = `${parts[0]} ${SURNAMES[Math.floor(Math.random() * SURNAMES.length)]}`;
  }
  // if it still exactly matches a taken name, swap the surname a few times
  let guard = 0;
  while (taken.some((t) => t && t.toLowerCase() === n.toLowerCase()) && guard++ < 8) {
    const first = n.split(" ")[0];
    n = `${first} ${SURNAMES[Math.floor(Math.random() * SURNAMES.length)]}`;
  }
  return n;
}
