export const TICK_MS = 100;
export const STEP_MS = 33;
export const MAX_REAL_DT = 0.25;
export const SAVE_MS = 15000;
export const STATUS_MS = 1000;
export const BODY_LIMIT = 16 * 1024;
export const WS_PAYLOAD_LIMIT = 4 * 1024;
export const WS_SKIP_TICK_BYTES = 512 * 1024;
export const WS_DROP_BYTES = 16 * 1024 * 1024;
export const INPUT_PER_SECOND = 40;
export const INPUT_TIMEOUT_MS = 1200;
export const AVATAR_LEAVE_MS = 30000;
export const WS_CLIENTS = 64;
export const REST_AFTER_MS = 600000;
export const THINKING_AT_ONCE = 6;
export const SPEED_MIN = 0.25;
export const SPEED_MAX = 8;
export const TEXT_LIMIT = 600;

export class HttpError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}

export const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function requireText(value, field = "text", limit = TEXT_LIMIT) {
  if (typeof value !== "string") throw new HttpError(400, "bad_request", `"${field}" must be a string`);
  const text = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, limit);
  if (!text) throw new HttpError(400, "empty_text", `"${field}" is empty`);
  return text;
}

export function parseSpeed(value) {
  const speed = Number(value);
  if (!Number.isFinite(speed)) throw new HttpError(400, "bad_speed", "speed must be a number");
  return clamp(speed, SPEED_MIN, SPEED_MAX);
}

export function parseAvatarInput(data) {
  if (!isObject(data)) return null;
  const dx = Number(data.dx);
  const dy = Number(data.dy);
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return null;
  const length = Math.hypot(dx, dy);
  const scale = length > 1 ? 1 / length : 1;
  return { dx: dx * scale, dy: dy * scale, run: data.run === true };
}

export const encode = (type, data) => JSON.stringify({ type, data });
