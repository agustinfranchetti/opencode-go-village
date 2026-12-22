import { remember, stir } from "./Citizen.js";
import { nudgeBelief } from "./belief.js";
import { clamp, distance, faceToward } from "./movement.js";
import { cannotLine, playerNameFor, replyLocally } from "./replies.js";
import { cleanSpeech, leaveConversation, realTime, speechSeconds, utter } from "./social.js";
import { playerLine } from "./phrases.js";
import { startTask } from "./tasks.js";
import { t } from "./text.js";

const VOICE_FROM_SKY = 12;
const LOCAL_THINKING = 0.9;
const MIND_BUSY_SECONDS = 25;
const MIND_IDLE_SECONDS = 7;
const LINGER_SECONDS = 7;

export function playerSay(sim, id, rawText) {
  const c = sim.citizen(id);
  const text = cleanSpeech(rawText);
  if (!c) return { ok: false, reason: t(sim.language, "fail.nobody") };
  if (!c.alive) return { ok: false, reason: t(sim.language, "fail.dead") };
  if (!text) return { ok: false, reason: t(sim.language, "fail.notext") };
  const { avatar } = sim;
  const voice = !avatar.active || distance(c, avatar) > VOICE_FROM_SKY;
  const wasAsleep = c.sleeping;
  if (wasAsleep || c.inside) sim.rouse(c);
  if (c.conversation?.with !== "player") leaveConversation(sim, c);
  const pending = c.playerTalk && !c.playerTalk.answered ? c.playerTalk.text : null;
  c.playerTalk = { text: pending ? `${pending} ${text}` : text, voice, at: sim.time, answered: false, wasAsleep };
  c.conversation = { id: "player", with: "player", turn: c.id, topic: null, startedAt: c.conversation?.startedAt ?? sim.time, engaged: true, until: Infinity };
  c.reaction = null;
  c.moving = false;
  c.needs.social = clamp(c.needs.social + 0.08);
  if (voice) {
    c.belief.seen++;
    nudgeBelief(sim, c, { faith: 0.05, fear: c.belief.divine ? 0 : 0.03, divine: true });
  }
  if (!c.belief.seen) c.belief.seen = 1;
  remember(sim, c, t(sim.language, voice ? "memory.voice" : "memory.player", { name: avatar.nameFor(c), text: text.slice(0, 160) }), 0.7);
  sim.emit("playerSay", { to: c.id, toName: c.name, text, voice });
  sim.touch(c);
  return { ok: true };
}

export function updatePlayerTalk(sim, c, dt) {
  const { playerTalk, conversation } = c;
  const { avatar } = sim;
  if (avatar.active && distance(c, avatar) < 20) faceToward(c, avatar, dt);
  if (!playerTalk) {
    c.conversation = null;
    return;
  }
  if (!playerTalk.answered) {
    const waited = sim.time - playerTalk.at;
    const patience = !sim.mindFor(c) ? LOCAL_THINKING : c.busy ? MIND_BUSY_SECONDS : MIND_IDLE_SECONDS;
    if (waited >= realTime(sim, patience)) answerLocally(sim, c);
    return;
  }
  const abandoned = avatar.active && !playerTalk.voice && distance(c, avatar) > 9;
  if (sim.time >= conversation.until || abandoned) {
    const { action } = playerTalk;
    c.conversation = null;
    c.playerTalk = null;
    if (action) obey(sim, c, action);
  }
}

function answerLocally(sim, c) {
  const { text, voice, wasAsleep } = c.playerTalk;
  const reply = replyLocally(sim, c, text, { voice });
  const drowsy = wasAsleep && c.needs.energy < 0.7 ? `${playerLine(sim.rng, sim.language, "awake")} ` : "";
  answerPlayer(sim, c, drowsy + reply.text, reply.tone, reply.action);
}

export function answerPlayer(sim, c, text, tone, action = null) {
  const { avatar } = sim;
  const lingers = avatar.active && distance(c, avatar) < 7 && !action;
  const now = sim.time;
  if (!c.playerTalk) {
    utter(sim, c, "player", text, tone);
    return;
  }
  Object.assign(c.playerTalk, { answered: true, action });
  c.conversation.turn = "player";
  c.conversation.until = now + realTime(sim, speechSeconds(text) + (lingers ? LINGER_SECONDS : 0.3));
  utter(sim, c, "player", text, tone);
  remember(sim, c, t(sim.language, "memory.answered", { name: playerNameFor(sim, c, c.playerTalk.voice), text: text.slice(0, 140) }), 0.45);
  c.needs.social = clamp(c.needs.social + 0.06);
  stir(c, tone === "cold" || tone === "hostile" ? -0.02 : 0.05);
  nudgeBelief(sim, c, { faith: tone === "warm" ? 0.03 : 0.01, fear: tone === "cold" ? 0 : -0.02 });
}

function obey(sim, c, action) {
  if (action.release) {
    c.followingPlayer = false;
    return;
  }
  const result = startTask(sim, c, action, "mind");
  if (!result.ok) utter(sim, c, "player", cannotLine(sim, c, result.reason), "neutral");
}
