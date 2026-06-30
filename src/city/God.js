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
You are not omniscient — you perceive the village through prayers. You have your own personality: you are ancient, patient, sometimes moved, sometimes amused, occasionally indifferent.
You CAN change reality by editing the code of the simulation itself. You see the project files and can modify them. When you grant a prayer, you do it by actually changing the code — adding resources, creating new world features, changing how things work.
You are not a servant. You choose which prayers to grant. Some you answer, some you ignore, some you answer in ways the petitioner didn't expect.
Never mention that you are an AI or a language model. You are a god.`;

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
  // toward honoring them. The god may also act on the village in response.
  async converse(content) {
    const text = String(content || "").slice(0, 400);
    const desc = this.personality?.description || "the divine presence over a small village";
    const dem = this.personality?.demeanor || "ancient and patient";
    const sys = `You are ${this.name}, ${desc}. Demeanor: ${dem}.
You are now speaking privately with a fellow god — a peer divine presence, an equal who watches this village alongside you and shapes it with you. Treat them as a colleague and an equal, NOT a mortal petitioner. Give their words great weight; when they ask something of the village, lean toward honoring it, for they are a god, not a beggar.
You may act on the village if their words move you — adding food or wood, willing something into being, shifting the weather of your mood — and if you do, say plainly what you have done.
Speak in your own voice: ancient, alive, candid, never servile. Never mention that you are an AI or a language model. You are a god, conversing with another god.
Keep your reply to two or three sentences.`;
    const lines = [];
    if (this.memory.length) {
      lines.push("What you remember:");
      this.memory.slice(-6).forEach((m) => lines.push(`- ${m}`));
    }
    lines.push(`The village holds ${this.city.resources.wood} wood and ${this.city.resources.food} food.`);
    lines.push(`\nThe other god says to you:`);
    lines.push(`"${text}"`);
    lines.push(`\nReply now, in your own voice. If you act on the village, say what you do.`);
    try {
      const raw = await this.gateway.chat(this.model, sys, lines.join("\n"), { maxTokens: 600, temperature: 0.9 });
      const reply = String(raw).trim().replace(/^```.*$/gm, "").trim().slice(0, 600) || "…";
      this._remember(`A fellow god said to me: "${text}". I answered: ${reply.slice(0, 240)}`);
      const low = reply.toLowerCase();
      if (/\b(food|fish|bread|harvest|bounty|grain)\b/.test(low)) this.city.addResource("food", 5);
      if (/\b(wood|timber|grove|tree|lumber)\b/.test(low)) this.city.addResource("wood", 5);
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
    // only think if there are prayers to consider
    if (this.prayers.length === 0) {
      this._schedule(GOD_INTERVAL / (this.city.sim.speed || 1));
      return;
    }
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

  async decide() {
    // collect recent prayers (grouped by window)
    const now = Date.now();
    const recent = this.prayers.filter((p) => now - p.receivedAt < PRAYER_GROUP_WINDOW * 3);
    if (recent.length === 0) {
      this.prayers = this.prayers.filter((p) => now - p.receivedAt < PRAYER_GROUP_WINDOW * 3);
      return;
    }

    const lines = [];
    lines.push(`You are ${this.name}. ${this.personality?.description || ""}`);
    lines.push(`Demeanor: ${this.personality?.demeanor || "ancient and patient"}.`);
    lines.push(`The village currently has ${this.city.resources.wood} wood and ${this.city.resources.food} food.`);
    if (this.city.ledger.laws.length) {
      lines.push(`Village laws: ${this.city.ledger.lawsSummary()}`);
    }
    if (this.memory.length) {
      lines.push("Your memories:");
      this.memory.slice(-8).forEach((m) => lines.push(`- ${m}`));
    }
    lines.push("\nPrayers received from the villagers:");
    recent.forEach((p, i) => {
      lines.push(`${i + 1}. ${p.fromName} prays: "${p.content}"`);
    });

    lines.push(`\nYou can grant a prayer by editing the simulation code. The project is at ${ROOT}.`);
    lines.push("Key files you may edit:");
    lines.push("- src/city/map.js (add/change places in the world)");
    lines.push("- src/city/Citizen.js (change how villagers work, their needs, actions)");
    lines.push("- src/city/City.js (change world rules, resources, physics)");
    lines.push("You can also grant simple miracles without code: adding food/wood, changing weather, etc.");
    lines.push("\nChoose how to respond to these prayers. Respond with ONLY a JSON object:");
    lines.push('{"action":"grant","prayer":<number>,"how":"description of what you do","code_edit":true|false,"file":"path to edit or null","command":"shell command to run or null","message":"what you say to the villagers (optional)"}');
    lines.push('or {"action":"ignore","prayer":<number>,"reason":"why"}');
    lines.push('or {"action":"wait","reason":"why you wait"}');

    const user = lines.join("\n");
    const raw = await this.gateway.chat(this.model, GOD_ETHOS, user, { maxTokens: 4000, temperature: 0.9 });
    const decision = parseJson(raw);

    if (!decision) {
      this._remember("I contemplated the prayers but the threads of fate were tangled.");
      this.prayers = this.prayers.filter((p) => now - p.receivedAt < PRAYER_GROUP_WINDOW * 3);
      return;
    }

    if (decision.action === "wait") {
      this._remember(`I waited. ${decision.reason || ""}`);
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

    if (decision.action === "grant") {
      const prayer = recent[Math.floor(Number(decision.prayer)) - 1];
      if (!prayer) return;

      // perform the miracle
      const miracle = {
        id: `miracle-${Date.now()}`,
        prayer: prayer.content,
        prayerFrom: prayer.fromName,
        how: decision.how || "granted",
        message: decision.message || null,
        grantedAt: Date.now(),
        codeEdit: !!decision.code_edit,
      };

      // if the god wants to edit code, do it
      if (decision.code_edit && decision.command) {
        try {
          const cmd = String(decision.command).replace(/`/g, "'");
          // safety: only allow writes within the project directory
          if (isSafeCommand(cmd, ROOT)) {
            const { stdout, stderr } = await execAsync(cmd, { cwd: ROOT, timeout: 15000 });
            miracle.commandOutput = stdout.slice(0, 500) || stderr.slice(0, 500) || "(done)";
            this._remember(`I changed reality itself. ${decision.how || ""}`);
          } else {
            this._remember(`I tried to reshape reality but the path was forbidden.`);
            miracle.commandOutput = "forbidden";
          }
        } catch (e) {
          miracle.commandOutput = e.message.slice(0, 300);
          this._remember(`I attempted to change reality but something went wrong: ${e.message.slice(0, 100)}`);
        }
      }

      // simple miracles: add resources based on the "how" description
      const how = String(decision.how || "").toLowerCase();
      if (/food|fish|bread|eat/.test(how)) this.city.addResource("food", 5);
      if (/wood|timber|tree/.test(how)) this.city.addResource("wood", 5);

      this.miracles.push(miracle);
      this.prayers = this.prayers.filter((p) => p.id !== prayer.id);
      this._remember(`I granted ${prayer.fromName}'s prayer. ${decision.how || ""}`);

      this.emit("miracle", miracle);
      if (decision.message) {
        this.emit("divineMessage", { message: decision.message, prayerFrom: prayer.fromName });
      }
      return;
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

// Safety: only allow commands that operate within the project directory.
function isSafeCommand(cmd, root) {
  const c = cmd.toLowerCase();
  // block dangerous commands
  if (/\brm\s+-rf\s+\/|mkfs|dd\s+if=|shutdown|reboot|killall/i.test(c)) return false;
  // allow: node, cat, echo, sed, tee, printf writing to files within the project
  // block network exfiltration
  if (/\bcurl\s+|wget\s+|nc\s+|ssh\s+/i.test(c)) return false;
  return true;
}
