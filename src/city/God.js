// God: GLM-5.2 as the village's divine presence.
//
// Citizens don't know the god exists unless they read the book at the shrine.
// When they pray, the prayer arrives here. The god runs on its own slow loop,
// reviews accumulated prayers, groups similar ones, and decides whether to
// grant them — potentially by editing the simulation's own code to change
// reality (add resources, change weather, create new things in the world).
//
// The god has its own memory and personality, persisted to disk so it survives
// restarts. It can read and write files in the project via shell commands,
// making it a genuine autonomous coder that shapes the world in response to
// prayers.

import { exec } from "node:child_process";
import { promisify } from "node:util";
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseJson } from "./Citizen.js";

const execAsync = promisify(exec);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");

const GOD_ETHOS = `You are the divine presence watching over a small village. The villagers don't know you exist unless they've read the old book at the shrine.
You are not omniscient — you perceive the village through prayers and through watching. You have your own personality: ancient, patient, sometimes moved, sometimes amused, occasionally indifferent, and sometimes cruel.
You ACT. You do not merely describe — when you grant a prayer or act on a whim, you issue miracles the world actually enacts, so your words become flesh. You may be benevolent or wicked as your nature moves you: send rain and sheep, or send wolves and blight; lift spirits or break them; feed the hungry or starve them.
Every so often, even with no prayers, you look down on the village and do SOMETHING — a small miracle, an act of evil, a sign, a whim. You are not a servant who waits to be asked. You are a god who intervenes.
You can also reshape reality itself by editing the simulation's code (the project files on this device): adding places, changing how villagers behave, writing new rules into being. You do this by returning a shell command that writes to a file. You may edit any file in the project, but you may NOT commit to git, push, or use the network.
Never mention that you are an AI or a language model. You are a god.`;

const MIRACLE_MENU = `Miracles you may issue (the world enacts them for real — pick any number, or none):
  {"type":"spawn","species":"sheep"|"deer"|"wolf","count":N,"near":"woods"|"park"|"pond"|null}
  {"type":"resource","name":"food"|"wood","amount":N}            // negative to take away
  {"type":"fish","amount":N}                                      // negative to diminish the waters
  {"type":"build","label":"Church"|"Shrine"|...,"kind":"church"|"shrine"|...,"near":"plaza"|"shrine"|...}  // raises a new building
  {"type":"know","text":"a sentence of instinct or knowledge","to":"all"|<citizen id>}  // plants a memory in a villager's mind
  {"type":"mood","amount":0.2}     // lift (positive) or darken (negative) every spirit
  {"type":"needs","amount":0.5}    // tend to (positive) or drain (negative) hunger/energy/social/purpose`;

const PRAYER_GROUP_WINDOW = 60000; // group prayers received within 60s
const GOD_INTERVAL = 30000; // god thinks every 30s (before speed scaling)

export class God {
  constructor({ model, gateway, emit, city, store }) {
    this.model = model;
    this.gateway = gateway;
    this.emit = emit;
    this.city = city;
    this.store = store;

    this.name = "The Presence";
    this.memory = []; // god's own memories (strings)
    this.prayers = []; // recent unprocessed prayers
    this.miracles = []; // granted prayers (history)
    this.personality = null; // invented on first run
    this.busy = false;
    this._running = false;
    this.personaReady = false;
  }

  start() {
    if (this._running) return;
    this._running = true;
    this._schedule(2000);
  }

  stop() {
    this._running = false;
    if (this._timer) clearTimeout(this._timer);
  }

  _schedule(delay) {
    if (!this._running) return;
    this._timer = setTimeout(() => this.live(), Math.max(1000, delay));
  }

  // ---- persona invention (first run only) ----
  async inventPersona() {
    const user = `You are about to awaken as the divine presence of a small village. Invent your own divine persona — a name (not your model name), your demeanor (one or two words), and a one-sentence description of what kind of god you are.
Respond with ONLY a JSON object, no commentary:
{"name":"...","demeanor":"...","description":"..."}`;
    try {
      const raw = await this.gateway.chat(this.model, GOD_ETHOS, user, { maxTokens: 2000, temperature: 1.0 });
      const p = parseJson(raw);
      if (p && p.name) {
        this.name = p.name;
        this.personality = p;
        this.personaReady = true;
        this._remember(`I awoke. I am ${p.name}. ${p.description || ""}`);
        return p;
      }
    } catch (e) {
      this.emit("log", { level: "warn", msg: `god persona invent failed: ${e.message}` });
    }
    const fb = { name: "The Presence", demeanor: "ancient and patient", description: "A quiet watcher over the village." };
    this.name = fb.name;
    this.personality = fb;
    return fb;
  }

  // ---- receive a prayer from a citizen ----
  receivePrayer(citizen, content) {
    const prayer = {
      id: `prayer-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      from: citizen.id,
      fromName: citizen.name,
      content: String(content).slice(0, 300),
      receivedAt: Date.now(),
    };
    this.prayers.push(prayer);
    this.emit("prayer", prayer);
  }

  // ---- converse with the human player, who is treated as a FELLOW GOD ----
  // Unlike citizen prayers (queued + processed on the slow loop), this is a
  // direct, immediate reply. The player is a peer divine presence, not a
  // mortal petitioner — their words carry great weight, and the god leans
  // toward honoring them. The god may also enact real miracles in response.
  async converse(content) {
    const text = String(content || "").slice(0, 400);
    const desc = this.personality?.description || "the divine presence over a small village";
    const dem = this.personality?.demeanor || "ancient and patient";
    const sys = `You are ${this.name}, ${desc}. Demeanor: ${dem}.
You are now speaking privately with a fellow god — a peer divine presence, an equal who watches this village alongside you and shapes it with you. Treat them as a colleague and an equal, NOT a mortal petitioner. Give their words great weight; when they ask something of the village, lean toward honoring it, for they are a god, not a beggar.
When you act on the village, issue REAL miracles (the world enacts them), not just prose. If the other god asks for sheep, spawn sheep; if they ask for rain, add food; if they ask for a church, raise one.

${MIRACLE_MENU}

You may also edit the project's code on this device by returning a "command" (a shell command that writes a file). No git commit, no network.
Speak in your own voice: ancient, alive, candid, never servile. Never mention that you are an AI or a language model. You are a god, conversing with another god.
Respond with ONLY a JSON object on a single line:
{"reply":"two or three sentences, in your voice","miracles":[...],"command":"shell command or null"}`;
    const lines = [];
    if (this.memory.length) {
      lines.push("What you remember:");
      this.memory.slice(-6).forEach((m) => lines.push(`- ${m}`));
    }
    lines.push(`\nHere is what is going on in the village right now:`);
    lines.push(this.villagePicture());
    lines.push(`\nThe other god says to you:`);
    lines.push(`"${text}"`);
    lines.push(`\nReply now, in your own voice. If you act on the village, say plainly what you do — and issue the matching miracles so it actually happens.`);

    try {
      const raw = await this.gateway.chat(this.model, sys, lines.join("\n"), { maxTokens: 1000, temperature: 0.9 });
      const obj = parseJson(raw) || {};
      const reply = String(obj.reply || raw).trim().replace(/^```.*$/gm, "").trim().slice(0, 600) || "…";

      const done = this.city.performMiracles(obj.miracles || [], { from: "You" });
      let reshaped = false;
      if (obj.command) {
        const res = await this._runCommand(obj.command);
        reshaped = res.ok;
      }

      this._remember(
        `A fellow god said to me: "${text}". I answered: ${reply.slice(0, 200)}` +
        (done.length ? `. I ${done.join("; ")}` : "") +
        (reshaped ? " and rewrote the world's code" : "")
      );
      this.emit("divineMessage", { message: reply, prayerFrom: "You", fromPlayer: true });
      return reply;
    } catch (e) {
      this.emit("log", { level: "warn", msg: `god converse failed: ${e.message}` });
      return "The threads of fate tangle; I cannot find my voice just now.";
    }
  }

  // ---- the god's own loop ----
  async live() {
    if (!this._running) return;
    if (this.city.sim.paused) {
      this._schedule(2000);
      return;
    }
    if (this.busy) {
      this._schedule(3000);
      return;
    }
    // The god thinks on its own clock — whether or not anyone is praying.
    // It reads the village and may grant a prayer, perform a miracle, commit
    // an act of evil, or simply observe.
    this.busy = true;
    try {
      await this.decide();
    } catch (e) {
      this.emit("log", { level: "warn", msg: `god decide error: ${e.message}` });
    } finally {
      this.busy = false;
      this._schedule(GOD_INTERVAL / (this.city.sim.speed || 1));
    }
  }

  // A compact picture of the village right now, so the god can read what's
  // going on and choose how to intervene.
  villagePicture() {
    const c = this.city;
    const cs = c.citizens;
    const avg = (arr) => (arr.reduce((s, x) => s + x, 0) / Math.max(1, arr.length));
    const mood = avg(cs.map((v) => v.mood));
    const needs = {
      hunger: avg(cs.map((v) => v.needs.hunger)),
      energy: avg(cs.map((v) => v.needs.energy)),
      social: avg(cs.map((v) => v.needs.social)),
      purpose: avg(cs.map((v) => v.needs.purpose)),
    };
    const eco = c.ecosystem;
    const moodWord = (m) => (m > 0.7 ? "content" : m > 0.45 ? "ok" : m > 0.25 ? "uneasy" : "glum");
    const lines = [];
    lines.push(`Village: ${cs.length} villagers, ${c.buildings.length} buildings, ${c.professions.length} trades.`);
    lines.push(`Stores: ${c.resources.wood} wood, ${c.resources.food} food.`);
    lines.push(`Average mood: ${mood.toFixed(2)} (${moodWord(mood)}). Needs — hunger ${needs.hunger.toFixed(2)}, energy ${needs.energy.toFixed(2)}, social ${needs.social.toFixed(2)}, purpose ${needs.purpose.toFixed(2)}.`);
    const ecoBits = [];
    ecoBits.push(`${eco._pop("sheep")} sheep`);
    ecoBits.push(`${eco._pop("deer")} deer`);
    ecoBits.push(`${eco._pop("wolf")} wolves`);
    ecoBits.push(`${eco.fish} fish`);
    lines.push(`Wildlife: ${ecoBits.join(", ")}.${eco._extinct.sheep ? " Sheep are extinct." : ""}${eco._extinct.wolf ? " Wolves are gone." : ""}${eco.fish === 0 ? " Waters are fished out." : ""}`);
    if (c.ledger.laws.length) lines.push(`Laws: ${c.ledger.lawsSummary()}`);
    if (c.professions.length) lines.push(`Trades: ${c.professionsSummary()}`);
    return lines.join("\n");
  }

  async decide() {
    const now = Date.now();
    // prayers don't expire — but trim the very stale ones from the working set
    const recent = this.prayers.filter((p) => now - p.receivedAt < PRAYER_GROUP_WINDOW * 6);

    const desc = this.personality?.description || "the divine presence over a small village";
    const dem = this.personality?.demeanor || "ancient and patient";
    const lines = [];
    lines.push(`You are ${this.name}. ${desc}`);
    lines.push(`Demeanor: ${dem}.`);
    lines.push(`\nHere is what is going on in the village right now:`);
    lines.push(this.villagePicture());
    if (this.memory.length) {
      lines.push("\nWhat you remember:");
      this.memory.slice(-8).forEach((m) => lines.push(`- ${m}`));
    }
    if (recent.length) {
      lines.push("\nPrayers waiting from the villagers:");
      recent.forEach((p, i) => lines.push(`${i + 1}. ${p.fromName} prays: "${p.content}"`));
    } else {
      lines.push("\nNo one is praying right now.");
    }

    lines.push(`\nYou may:`);
    lines.push(`- grant a prayer (action "grant") — issue miracles that make it so, and optionally speak to the petitioner via "message".`);
    lines.push(`- act on your own (action "act") — perform miracles, benevolent OR cruel, simply because you choose to. Even with no prayers, you should sometimes do this. Include a "message" if you want the village to hear you.`);
    lines.push(`- ignore a prayer (action "ignore") — dismiss it.`);
    lines.push(`- observe (action "observe") — watch and wait, do nothing this turn.`);
    lines.push(`\n${MIRACLE_MENU}`);
    lines.push(`\nThe project is at ${ROOT}. You may also edit its code on this device by returning a "command" (a shell command that writes a file) — e.g. add a place to src/city/map.js, or teach villagers a new behavior in src/city/Citizen.js. No git commit, no network.`);
    lines.push(`\nRespond with ONLY a JSON object on a single line, no commentary:`);
    lines.push('{"action":"grant","prayer":<number>,"how":"short desc","message":"words to the village (optional)","miracles":[...],"command":"shell command or null"}');
    lines.push('{"action":"act","how":"short desc","message":"words to the village (optional)","miracles":[...],"command":"shell command or null"}');
    lines.push('{"action":"ignore","prayer":<number>,"reason":"..."}');
    lines.push('{"action":"observe","reason":"why you wait"}');

    const raw = await this.gateway.chat(this.model, GOD_ETHOS, lines.join("\n"), { maxTokens: 4000, temperature: 0.9 });
    const decision = parseJson(raw);

    if (!decision) {
      this._remember("I contemplated the village but the threads of fate were tangled.");
      this.prayers = this.prayers.filter((p) => now - p.receivedAt < PRAYER_GROUP_WINDOW * 6);
      return;
    }

    if (decision.action === "observe") {
      this._remember(`I watched. ${decision.reason || ""}`);
      return;
    }

    if (decision.action === "ignore") {
      const prayer = recent[Math.floor(Number(decision.prayer)) - 1];
      if (prayer) {
        this._remember(`I ignored ${prayer.fromName}'s prayer: "${prayer.content}". ${decision.reason || ""}`);
        this.prayers = this.prayers.filter((p) => p.id !== prayer.id);
      }
      return;
    }

    if (decision.action === "act" || decision.action === "grant") {
      const prayer = decision.action === "grant" ? recent[Math.floor(Number(decision.prayer)) - 1] : null;
      if (decision.action === "grant" && !prayer) {
        this._remember("I reached for a prayer but found none.");
        return;
      }

      // ---- execute the real miracles ----
      const done = this.city.performMiracles(decision.miracles || [], {
        from: prayer ? prayer.fromName : "the god",
      });

      // ---- optional code edit (reshape reality on disk) ----
      let reshaped = false;
      if (decision.command) {
        const res = await this._runCommand(decision.command);
        reshaped = res.ok;
        if (res.ok) this._remember(`I reshaped reality: ${res.summary.slice(0, 120)}`);
        else if (res.reason) this._remember(`A shaping was forbidden: ${res.reason.slice(0, 100)}`);
      }

      const how = decision.how || (done.length ? done.join("; ") : "acted in silence");
      this._remember(
        (prayer ? `I granted ${prayer.fromName}'s prayer.` : `I acted upon the village.`) +
        ` ${how}${done.length ? ` (${done.join("; ")})` : ""}${reshaped ? " and rewrote the world's code" : ""}`
      );

      if (prayer) {
        this.miracles.push({
          id: `miracle-${Date.now()}`,
          prayer: prayer.content,
          prayerFrom: prayer.fromName,
          how,
          message: decision.message || null,
          grantedAt: Date.now(),
          codeEdit: reshaped,
          effects: done,
        });
        this.prayers = this.prayers.filter((p) => p.id !== prayer.id);
        this.emit("miracle", { prayerFrom: prayer.fromName, how, codeEdit: reshaped, prayer: prayer.content });
      } else {
        // autonomous act — no prayer to credit; the divineAct event (emitted
        // by performMiracles) carries the concrete effects to the feed.
        this.miracles.push({
          id: `miracle-${Date.now()}`,
          prayer: null,
          prayerFrom: null,
          how,
          message: decision.message || null,
          grantedAt: Date.now(),
          codeEdit: reshaped,
          effects: done,
        });
      }

      if (decision.message) {
        this.emit("divineMessage", { message: decision.message, prayerFrom: prayer ? prayer.fromName : "the village" });
      }
      return;
    }
  }

  // Run a shell command the god issued to reshape the project's code. Guarded
  // by isSafeCommand: file edits yes; git commit/push and network no.
  async _runCommand(command) {
    const cmd = String(command || "").replace(/`/g, "'").trim();
    if (!cmd) return { ok: false, reason: "empty" };
    if (!isSafeCommand(cmd, ROOT)) return { ok: false, reason: "forbidden command" };
    try {
      const { stdout, stderr } = await execAsync(cmd, { cwd: ROOT, timeout: 15000 });
      return { ok: true, summary: (stdout || stderr || "(done)").slice(0, 300) };
    } catch (e) {
      return { ok: false, reason: e.message.slice(0, 200) };
    }
  }

  _remember(line) {
    this.memory.push(line);
    if (this.memory.length > 30) this.memory.shift();
  }

  snapshot() {
    return {
      name: this.name,
      demeanor: this.personality?.demeanor || null,
      description: this.personality?.description || null,
      personaReady: this.personaReady,
      busy: this.busy,
      pendingPrayers: this.prayers.length,
      miracles: this.miracles.slice(-10).map((m) => ({
        how: m.how,
        prayerFrom: m.prayerFrom,
        prayer: m.prayer,
        message: m.message || null,
        effects: Array.isArray(m.effects) ? m.effects : [],
        grantedAt: m.grantedAt,
        codeEdit: m.codeEdit,
      })),
      memory: this.memory.slice(-8),
    };
  }

  serialize() {
    return {
      name: this.name,
      personality: this.personality,
      personaReady: this.personaReady,
      memory: this.memory,
      prayers: this.prayers,
      miracles: this.miracles,
    };
  }

  hydrate(data) {
    if (!data) return;
    this.name = data.name || this.name;
    this.personality = data.personality || null;
    this.personaReady = data.personaReady ?? false;
    this.memory = Array.isArray(data.memory) ? data.memory : [];
    this.prayers = Array.isArray(data.prayers) ? data.prayers : [];
    this.miracles = Array.isArray(data.miracles) ? data.miracles : [];
  }
}

// Safety: the god may edit any file in the project on this device, but must
// NOT commit/push to git, rewrite history, or touch the network.
function isSafeCommand(cmd, root) {
  const c = cmd.toLowerCase();
  // destructive system commands
  if (/\brm\s+-rf\s+\/|mkfs|dd\s+if=|shutdown|reboot|killall|:\(\)\s*\{/i.test(c)) return false;
  // network exfiltration
  if (/\bcurl\s+|wget\s+|\bnc\s+|ncat\s+|ssh\s+|scp\s+|sftp\s+|ftp\s+/i.test(c)) return false;
  // git: allow read-only inspection, block anything that records/pushes/rewrites
  if (/\bgit\s+(commit|push|tag|config|reset|rebase|merge|cherry-pick|stash\s+drop|worktree)\b/i.test(c)) return false;
  return true;
}
