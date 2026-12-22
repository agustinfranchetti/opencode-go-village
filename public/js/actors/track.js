import { wrap } from "./rig/actor.js";

export class Track {
  constructor(x, y, facing, now) {
    this.samples = [{ t: now, x, y, facing }];
    this.x = x;
    this.y = y;
    this.facing = facing;
    this.vx = 0;
    this.vy = 0;
    this.speed = 0;
    this.interval = 0.1;
    this.jumped = false;
  }

  push(x, y, facing, now) {
    const last = this.samples.at(-1);
    const gap = now - last.t;
    if (gap < 1e-4) {
      Object.assign(last, { x, y, facing });
      return;
    }
    if (gap < 1) this.interval += (gap - this.interval) * 0.15;
    if (Math.hypot(x - last.x, y - last.y) > Math.max(3.5, gap * 26)) {
      this.jumped = true;
      this.samples = [{ t: now, x, y, facing }];
      this.x = x;
      this.y = y;
      return;
    }
    this.samples.push({ t: now, x, y, facing });
    if (this.samples.length > 6) this.samples.shift();
  }

  sample(now, dt) {
    const at = now - Math.min(0.35, this.interval * 1.35);
    const list = this.samples;
    let i = list.length - 1;
    while (i > 0 && list[i].t > at) i--;
    const a = list[i];
    const b = list[Math.min(i + 1, list.length - 1)];
    const span = b.t - a.t;
    const k = span > 0 ? Math.min(1, Math.max(0, (at - a.t) / span)) : 1;
    const x = a.x + (b.x - a.x) * k;
    const y = a.y + (b.y - a.y) * k;
    this.x = x;
    this.y = y;
    const vx = span > 0 && k < 1 ? (b.x - a.x) / span : 0;
    const vy = span > 0 && k < 1 ? (b.y - a.y) / span : 0;
    const blend = 1 - Math.exp(-12 * dt);
    this.vx += (vx - this.vx) * blend;
    this.vy += (vy - this.vy) * blend;
    this.speed = Math.hypot(this.vx, this.vy);
    const wanted = this.speed > 0.35 ? Math.atan2(this.vy, this.vx) : a.facing + wrap(b.facing - a.facing) * k;
    this.facing = wrap(this.facing + wrap(wanted - this.facing) * (1 - Math.exp(-11 * dt)));
    return this;
  }

  takeJump() {
    const jumped = this.jumped;
    this.jumped = false;
    return jumped;
  }
}

export const yawOf = (facing) => Math.PI / 2 - facing;
