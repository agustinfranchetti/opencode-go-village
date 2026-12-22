import { AVATAR_ACTS, AVATAR_FORMS, CARRY_LIMIT, CRITICAL_NEED, ITEMS, NODE_KINDS } from "../shared/content.js";
import { carriedItem, pocket, remember, stir } from "./Citizen.js";
import { addLabor, deliver, laborCeiling } from "./Construction.js";
import { nudgeBelief, witness } from "./belief.js";
import { tell } from "./chronicle.js";
import { clamp, clearCourse, distance, distanceTo, faceToward, followCourse, setCourse, tryMove } from "./movement.js";
import { playerLine } from "./phrases.js";
import { heedCall } from "./replies.js";
import { leaveConversation, realTime, utter } from "./social.js";
import { cancelTask, refugeFrom, startTask } from "./tasks.js";
import { firstName, nameOf, t } from "./text.js";

const SIGHT = { human: 8, giant: 20, light: 14 };
const SHOUT_RADIUS = 14;
const CLEARANCE = 1.7;
const ENCOUNTER_GAP = 60;
const REACTION_SECONDS = { stare: 3, greet: 2.6, kneel: 5.5, follow: 14, flee: 6, ignore: 12 };
const PASSIVE = new Set(["ignore", "follow"]);
const ACT_SECONDS = { talk: 1.2, shout: 1.6, give: 1.2, bless: 1.8, strike: 0.7, comfort: 1.8, help: 1, gather: 1, lead: 0.8, release: 0.8, kneel: 3, dance: 5 };
const STRIKE_DAMAGE = { human: 0.22, giant: 0.65, light: 0.35 };

export function createAvatar(sim) {
  const say = (key, vars) => t(sim.language, key, vars);
  const refuse = (key, vars) => ({ ok: false, reason: say(key, vars) });
  let wish = { dx: 0, dy: 0, run: false };
  let acting = null;

  const avatar = {
    active: false, form: "human", revealed: false, name: "", x: sim.world.center.x, y: sim.world.center.y, facing: 0, moving: false, running: false, inventory: {},
    get carry() {
      return carriedItem(avatar);
    },
    get acting() {
      return acting && sim.time < acting.until ? acting.kind : null;
    },
    nameFor(c) {
      if (avatar.name && (c.belief.divine || c.belief.known || c.belief.seen > 2)) return avatar.name;
      return say(knows(c) ? "god" : "stranger");
    },
    enter,
    leave,
    input({ dx = 0, dy = 0, run = false } = {}) {
      const length = Math.hypot(dx, dy);
      if (!Number.isFinite(length)) return;
      const scale = length > 1 ? 1 / length : 1;
      wish = { dx: dx * scale, dy: dy * scale, run: Boolean(run) };
    },
    act,
    update,
    perceive,
    react,
    sees,
    snapshot: () => ({
      active: avatar.active, form: avatar.form, name: avatar.name, x: round(avatar.x), y: round(avatar.y), facing: round(avatar.facing),
      moving: avatar.moving, running: avatar.running, act: avatar.acting, carry: avatar.carry, inventory: { ...avatar.inventory },
    }),
    serialize: () => ({ active: avatar.active, form: avatar.form, revealed: avatar.revealed, name: avatar.name, x: avatar.x, y: avatar.y, facing: avatar.facing, inventory: { ...avatar.inventory } }),
    hydrate(saved) {
      if (!saved) return;
      for (const key of ["active", "form", "revealed", "name", "x", "y", "facing"]) if (saved[key] !== undefined) avatar[key] = saved[key];
      avatar.inventory = { ...saved.inventory };
    },
  };

  const body = () => AVATAR_FORMS[avatar.form];
  const knows = (c) => c.belief.divine && (!avatar.active || avatar.form !== "human" || avatar.revealed);

  function enter({ x, y, form = "human", name } = {}) {
    if (!avatar.active) avatar.revealed = false;
    avatar.form = AVATAR_FORMS[form] ? form : "human";
    if (avatar.form !== "human") avatar.revealed = true;
    if (name !== undefined) avatar.name = String(name ?? "").trim().slice(0, 40);
    const at = { x: Number.isFinite(x) ? x : avatar.active ? avatar.x : sim.world.center.x, y: Number.isFinite(y) ? y : avatar.active ? avatar.y : sim.world.center.y + 2 };
    let spot = body().collides && !sim.world.isWalkable(Math.floor(at.x), Math.floor(at.y)) ? sim.world.nearestWalkable(at.x, at.y, sim.world.size * 1.5) ?? at : at;
    if (body().collides) spot = clearing(spot);
    avatar.x = clamp(spot.x, 0.5, sim.world.size - 0.5);
    avatar.y = clamp(spot.y, 0.5, sim.world.size - 0.5);
    avatar.active = true;
    avatar.moving = false;
    wish = { dx: 0, dy: 0, run: false };
    for (const c of sim.citizens) if (c.belief) c.lastEncounterAt = -1e9;
    sim.emit("avatar", { state: "enter", form: avatar.form, name: avatar.name });
    const wonder = { giant: "giant", light: "glow" }[avatar.form];
    if (wonder && sim.fate.state[wonder] !== sim.day) {
      sim.fate.state[wonder] = sim.day;
      tell(sim, wonder, {}, { x: avatar.x, y: avatar.y });
    }
    return { ok: true };
  }

  function clearing(at) {
    const crowded = (p) => [...sim.world.nodes.values()].some((node) => Math.hypot(node.x + 0.5 - p.x, node.y + 0.5 - p.y) < CLEARANCE);
    for (let ring = 0; ring <= 9; ring += 1.5) {
      for (let turn = 0; turn < 8; turn++) {
        const p = { x: at.x + Math.cos((turn * Math.PI) / 4) * ring, y: at.y + Math.sin((turn * Math.PI) / 4) * ring };
        if (sim.world.isWalkable(Math.floor(p.x), Math.floor(p.y)) && !crowded(p)) return p;
        if (!ring) break;
      }
    }
    return at;
  }

  function leave() {
    if (!avatar.active) return { ok: true };
    avatar.active = false;
    avatar.moving = false;
    acting = null;
    for (const c of sim.citizens) {
      c.followingPlayer = false;
      c.ledByPlayer = false;
      c.lookAt = null;
      if (c.reaction) endReaction(c);
    }
    sim.emit("avatar", { state: "leave", form: avatar.form });
    return { ok: true };
  }

  function update(dt) {
    if (!avatar.active) return;
    const speed = Math.hypot(wish.dx, wish.dy);
    avatar.moving = speed > 0.05;
    avatar.running = avatar.moving && wish.run;
    if (!avatar.moving) return;
    const form = body();
    const wading = form.collides ? 1 : avatar.form === "giant" && sim.world.isWater(avatar.x, avatar.y) ? 0.75 : 1;
    const stride = ((wish.run ? form.run : form.speed) * wading * dt) / realTime(sim, 1);
    const pieces = Math.max(1, Math.ceil((stride * speed) / 0.3));
    for (let n = 0; n < pieces; n++) {
      const dx = (wish.dx * stride) / pieces;
      const dy = (wish.dy * stride) / pieces;
      if (form.collides) tryMove(sim.world, avatar, dx, dy);
      else {
        avatar.x = clamp(avatar.x + dx, 0.5, sim.world.size - 0.5);
        avatar.y = clamp(avatar.y + dy, 0.5, sim.world.size - 0.5);
      }
    }
    if (avatar.form !== "light") sim.world.addWear(avatar.x, avatar.y);
    avatar.facing = Math.atan2(wish.dy, wish.dx);
  }

  function sees(c) {
    return avatar.active && c.alive && !c.sleeping && !c.inside && distance(c, avatar) <= SIGHT[avatar.form];
  }

  function perceive(c) {
    if (!sees(c)) {
      c.lookAt = null;
      return;
    }
    c.lookAt = "player";
    const firstEver = !c.belief.seen;
    if (sim.time - (c.lastEncounterAt ?? -1e9) > ENCOUNTER_GAP) meet(c, firstEver);
    c.lastEncounterAt = sim.time;
    if (c.reaction || c.conversation || c.task?.source === "god" || c.ledByPlayer || c.needs.food < CRITICAL_NEED || c.task?.kind === "flee") return;
    const rest = c.belief.divine ? 22 + c.belief.seen * 1.5 : 26 + c.belief.seen * 4;
    if (sim.time - c.lastReactionAt < realTime(sim, Math.min(70, rest))) return;
    begin(c, chooseReaction(c, firstEver));
  }

  function meet(c, first) {
    const { belief, temper } = c;
    belief.seen++;
    if (avatar.form === "giant") nudgeBelief(sim, c, { faith: first || !belief.divine ? 0.2 : 0.04, fear: (first || !belief.divine ? 0.32 : 0.03) * (1.1 - temper.brave * 0.7), divine: true });
    else if (avatar.form === "light") nudgeBelief(sim, c, { faith: first || !belief.divine ? 0.28 : 0.05, fear: first ? 0.06 : -0.02, divine: true });
    else nudgeBelief(sim, c, { faith: belief.divine ? 0.02 : 0.03, fear: first ? 0.05 * (1 - temper.brave) : -0.03 });
    if (first || avatar.form !== belief.lastForm) remember(sim, c, say(`memory.sight.${avatar.form}`), avatar.form === "human" ? 0.4 : 0.9);
    belief.lastForm = avatar.form;
    if (!c.sights?.includes(avatar.form)) c.sights = [...(c.sights ?? []), avatar.form];
    c.lastReactionAt = -1e9;
    sim.emit("sighting", { from: c.id, fromName: c.name, first, form: avatar.form });
  }

  function chooseReaction(c, first) {
    const { faith, fear } = c.belief;
    const divine = knows(c);
    const roll = sim.rng.next();
    if (fear > 0.45 && fear > faith * 1.05 + c.temper.brave * 0.25) return "flee";
    if (!divine) {
      if (first) return c.temper.warm + c.temper.social > 0.95 ? "greet" : "stare";
      return roll < 0.3 + c.temper.social * 0.3 ? "greet" : roll < 0.65 ? "stare" : c.temper.curious > 0.75 && roll < 0.8 ? "follow" : "ignore";
    }
    if (avatar.form === "giant" && roll < 0.85) return fear - c.temper.brave * 0.35 > faith * 0.6 ? "flee" : roll < 0.6 ? "kneel" : "stare";
    const awe = faith * 0.8 + c.temper.pious * 0.45 + (avatar.form === "human" ? 0 : 0.2);
    if (awe > 0.62 && roll < 0.35 + awe * 0.35) return "kneel";
    if (faith > 0.45 && roll > 0.78) return "follow";
    if (faith > fear && roll < 0.7) return "greet";
    return first || roll < 0.92 ? "stare" : "ignore";
  }

  function begin(c, kind) {
    c.lastReactionAt = sim.time;
    if (kind === "follow" && (c.task?.source === "mind" || !startTask(sim, c, { action: "go", place: "player" }, "instinct").ok)) kind = "stare";
    if (kind === "flee") {
      cancelTask(sim, c);
      const refuge = refugeFrom(sim, c, avatar, avatar.form === "giant" ? 14 : 10);
      if (!refuge || !setCourse(sim, c, refuge)) kind = "stare";
    }
    c.reaction = { kind, passive: PASSIVE.has(kind), until: sim.time + realTime(sim, REACTION_SECONDS[kind] * sim.rng.range(0.85, 1.25)) };
    if (!c.reaction.passive && kind !== "flee") c.moving = false;
    if (kind === "greet" && sim.rng.chance(0.75)) utter(sim, c, "player", playerLine(sim.rng, sim.language, knows(c) ? "greetPasserbyGod" : "greetPasserby"), "warm", { greeting: true });
    if (kind !== "ignore") sim.emit("react", { from: c.id, fromName: c.name, react: kind });
  }

  function endReaction(c) {
    if (c.reaction.kind === "flee") clearCourse(c);
    if (c.reaction.kind === "follow") c.followingPlayer = false;
    c.running = false;
    c.reaction = null;
  }

  function react(c, dt) {
    const { reaction } = c;
    if (sim.time >= reaction.until || !avatar.active) {
      endReaction(c);
      return;
    }
    if (reaction.kind === "flee") {
      c.running = true;
      const state = c.path ? followCourse(sim, c, dt, true) : "arrived";
      if (state === "moving") return;
      const refuge = distance(c, avatar) < SIGHT[avatar.form] ? refugeFrom(sim, c, avatar, 9) : null;
      if (!refuge || !setCourse(sim, c, refuge)) endReaction(c);
      return;
    }
    if (!reaction.passive) faceToward(c, avatar, dt);
  }

  function find(target) {
    if (target && typeof target === "object") return target;
    return sim.citizen(target) ?? sim.world.buildings.get(target) ?? sim.world.nodes.get(target) ?? sim.wildlife.animals.find((a) => a.id === target) ?? null;
  }

  function nearestCitizen() {
    const reach = body().reach;
    return sim.living().filter((c) => distance(c, avatar) <= reach).sort((a, b) => distance(a, avatar) - distance(b, avatar))[0] ?? null;
  }

  function act({ kind, target, item, amount, text } = {}) {
    const perform = (result) => {
      if (result.ok) acting = { kind, until: sim.time + realTime(sim, ACT_SECONDS[kind]) };
      sim.emit("avatarAct", { kind, target: result.target ?? target ?? null, ok: result.ok, reason: result.reason ?? null, item: result.item ?? null, text: kind === "shout" ? text : null });
      return result;
    };
    if (!AVATAR_ACTS.includes(kind)) return refuse("fail.act");
    if (!avatar.active) return refuse("fail.absent");
    if (["shout", "kneel", "dance"].includes(kind)) return perform(GESTURES[kind]({ text }));
    const subject = target === undefined || target === null ? (kind === "help" || kind === "gather" ? null : nearestCitizen()) : find(target);
    if (!subject) return perform(refuse(target === undefined || target === null ? "fail.far" : "fail.nobody"));
    if (distanceTo(avatar, subject) > body().reach + 0.35) return perform(refuse("fail.far"));
    if (subject.alive === false) return perform(refuse("fail.dead"));
    if (!subject.w || kind !== "help") faceToward(avatar, subject);
    const isPerson = subject.needs !== undefined;
    const isBuilding = subject.w !== undefined;
    if (kind === "help" ? !isBuilding : kind === "gather" ? !NODE_KINDS[subject.kind] : kind === "strike" ? isBuilding || NODE_KINDS[subject.kind] : kind === "give" ? !isPerson && !isBuilding : !isPerson) return perform(refuse("fail.act"));
    return perform({ target: subject.id, ...DEEDS[kind](subject, { item, amount, text }) });
  }

  const DEEDS = {
    talk(c, { text }) {
      c.belief.known = Boolean(avatar.name);
      return sim.playerSay(c.id, text);
    },
    give(receiver, { item, amount }) {
      const chosen = ITEMS[item] ? item : avatar.carry ?? "berries";
      const n = clamp(Math.floor(Number(amount)) || 1, 1, 99);
      const own = Math.min(n, avatar.inventory[chosen] ?? 0);
      if (own) pocket(avatar, chosen, -own);
      if (receiver.w) {
        sim.stock.add(chosen, n);
        return { ok: true, item: chosen };
      }
      pocket(receiver, chosen, n);
      const hungry = receiver.needs.food < 0.5 && ITEMS[chosen].food > 0;
      nudgeBelief(sim, receiver, { faith: hungry ? 0.16 : 0.08, fear: -0.08 });
      stir(receiver, hungry ? 0.18 : 0.1);
      receiver.needs.social = clamp(receiver.needs.social + 0.08);
      const itemName = nameOf(sim.language, "items", chosen);
      remember(sim, receiver, say("memory.playergift", { name: avatar.nameFor(receiver), item: itemName }), 0.65);
      sim.emit("gift", { from: "player", fromName: avatar.name || null, to: receiver.id, toName: receiver.name, item: chosen, amount: n });
      respond(receiver, "gift", "warm", { item: itemName });
      if (hungry && receiver.task?.source !== "god") startTask(sim, receiver, { action: "eat" }, "instinct");
      return { ok: true, item: chosen };
    },
    bless(c) {
      avatar.revealed = true;
      for (const need of Object.keys(c.needs)) c.needs[need] = clamp(c.needs[need] + 0.35);
      c.health = clamp(c.health + 0.4);
      stir(c, 0.3);
      witness(sim, avatar.x, avatar.y, { kind: "wonder", strength: 0.8, by: "player", radius: 12, text: null });
      nudgeBelief(sim, c, { faith: 0.25, fear: -0.2, divine: true });
      remember(sim, c, say("memory.bless"), 0.9);
      respond(c, "bless", "warm");
      return { ok: true };
    },
    strike(victim) {
      if (victim.needs === undefined) {
        sim.wildlife.hurt(victim.id, avatar.form === "human" ? 1 : 8, "player");
        witness(sim, avatar.x, avatar.y, { kind: "help", strength: 0.35, by: "player", radius: 10, reveals: avatar.form !== "human" });
        return { ok: true };
      }
      const name = avatar.nameFor(victim);
      cancelTask(sim, victim);
      leaveConversation(sim, victim);
      sim.rouse(victim);
      victim.ledByPlayer = false;
      stir(victim, -0.35);
      nudgeBelief(sim, victim, { fear: 0.45, faith: -0.12 });
      remember(sim, victim, say("memory.strike", { name }), 0.95);
      witness(sim, avatar.x, avatar.y, { kind: "harm", strength: 1, by: "player", radius: 12, reveals: avatar.form !== "human" });
      for (const c of sim.living()) if (c !== victim && sees(c) && distance(c, avatar) < 12) remember(sim, c, say("memory.witness.strike", { name: avatar.nameFor(c), to: firstName(victim.name) }), 0.8);
      sim.hurt(victim, STRIKE_DAMAGE[avatar.form], "strike", "player");
      if (victim.alive) {
        respond(victim, "hurt", "hostile");
        begin(victim, "flee");
      }
      return { ok: true };
    },
    comfort(c) {
      c.needs.social = clamp(c.needs.social + 0.3);
      stir(c, 0.22);
      nudgeBelief(sim, c, { faith: 0.08, fear: -0.25 });
      remember(sim, c, say("memory.comfort", { name: avatar.nameFor(c) }), 0.7);
      respond(c, "comfort", "warm");
      return { ok: true };
    },
    help(building) {
      const strength = avatar.form === "giant" ? 14 : 5;
      if (building.status === "done") {
        if (building.kind !== "farm") return refuse("fail.sitedone");
        const { crop } = building;
        if (crop.stage <= 0) Object.assign(crop, { stage: 0.03, tended: 0.8, care: 0 });
        else crop.tended = 1;
        sim.world.dirty.buildings.add(building.id);
        return { ok: true };
      }
      const delivered = deliver(sim, avatar, building);
      const before = building.laborDone;
      const crew = sim.living().filter((c) => c.task?.params.site === building.id && distance(c, avatar) < 10);
      addLabor(sim, building, strength);
      if (!delivered && building.laborDone <= before) {
        const item = Object.keys(building.need).find((id) => (building.delivered[id] ?? 0) < building.need[id]);
        return building.laborDone >= laborCeiling(building) && item ? refuse("fail.materials", { item: nameOf(sim.language, "items", item) }) : { ok: true };
      }
      for (const c of crew) {
        nudgeBelief(sim, c, { faith: 0.05, fear: -0.04 });
        stir(c, 0.05);
        remember(sim, c, say("memory.helped", { name: avatar.nameFor(c), building: building.name }), 0.5);
      }
      const voiceOf = crew.find((c) => !c.saying);
      if (voiceOf && sim.rng.chance(0.3)) respond(voiceOf, "helped", "warm");
      return { ok: true };
    },
    gather(node) {
      if (node.amount < 1) return refuse("fail.empty");
      const held = Object.values(avatar.inventory).reduce((sum, n) => sum + n, 0);
      const limit = avatar.form === "giant" ? CARRY_LIMIT * 8 : CARRY_LIMIT * 2;
      const taken = sim.world.takeFromNode(node.id, Math.min(avatar.form === "giant" ? 5 : 1, Math.max(1, limit - held)));
      const { item } = NODE_KINDS[node.kind];
      pocket(avatar, item, taken);
      return { ok: true, item };
    },
    lead(c) {
      if (c.task?.source === "god") return refuse("fail.godtask");
      sim.rouse(c);
      leaveConversation(sim, c);
      c.reaction = null;
      const result = startTask(sim, c, { action: "go", place: "player" }, "mind");
      if (!result.ok) return result;
      c.ledByPlayer = true;
      remember(sim, c, say("memory.lead", { name: avatar.nameFor(c) }), 0.5);
      respond(c, "follow", "neutral");
      return { ok: true };
    },
    release(c) {
      c.ledByPlayer = false;
      c.followingPlayer = false;
      respond(c, "stop", "neutral");
      return { ok: true };
    },
  };

  const GESTURES = {
    shout({ text }) {
      const words = String(text ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
      if (!words) return refuse("fail.notext");
      const audience = sim.living().filter((c) => distance(c, avatar) <= SHOUT_RADIUS).sort((a, b) => distance(a, avatar) - distance(b, avatar));
      for (const c of audience) {
        if (c.sleeping && distance(c, avatar) < 7) sim.rouse(c);
        if (c.sleeping) continue;
        remember(sim, c, say("memory.shout", { name: avatar.nameFor(c), text: words.slice(0, 140) }), 0.55);
      }
      const spokesman = audience.find((c) => !c.sleeping && c.conversation?.with !== "player");
      for (const c of audience) {
        if (c === spokesman || c.sleeping || c.conversation?.with === "player") continue;
        const order = heedCall(sim, c, words);
        if (order) {
          leaveConversation(sim, c);
          c.reaction = null;
          if (startTask(sim, c, order, "mind").ok) continue;
        }
        if (!c.reaction && !c.conversation && c.task?.source !== "god") begin(c, "stare");
      }
      if (spokesman) sim.playerSay(spokesman.id, words);
      return { ok: true, heard: audience.map((c) => c.id) };
    },
    kneel() {
      for (const c of sim.living()) if (sees(c) && !c.conversation && !c.reaction && c.task?.source !== "god" && c.belief.faith > 0.3 && distance(c, avatar) < 8) begin(c, "kneel");
      return { ok: true };
    },
    dance() {
      let joined = 0;
      for (const c of sim.living()) {
        const free = sees(c) && !c.conversation && c.task?.source !== "god" && c.needs.food > CRITICAL_NEED && c.belief.fear < 0.5 && distance(c, avatar) < 8;
        if (!free || !sim.rng.chance(0.35 + c.temper.social * 0.6)) continue;
        c.reaction = null;
        if (!startTask(sim, c, { action: "dance", seconds: 9 }, "instinct").ok) continue;
        nudgeBelief(sim, c, { faith: 0.04, fear: -0.12 });
        if (!joined) respond(c, "danced", "playful");
        joined++;
      }
      return { ok: true, joined };
    },
  };

  function respond(c, key, tone, vars) {
    if (c.sleeping) return;
    utter(sim, c, "player", playerLine(sim.rng, sim.language, key, vars), tone);
  }

  return avatar;
}

const round = (value) => Math.round(value * 1000) / 1000;
