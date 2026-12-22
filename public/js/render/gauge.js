export const TIER_ORDER = ["low", "medium", "high"];

export function tierFor(gpu) {
  if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(gpu)) return "low";
  if (/intel.*\bhd graphics\b(?! 6[0-9]{2}| 5[0-9]{2})|mali-[gt]?[0-6]\d\b|adreno.*[3-5]\d\d|powervr|videocore/i.test(gpu)) return "low";
  if (/apple (m\d|gpu)|nvidia|geforce|quadro|rtx|gtx|radeon (rx|pro)|\barc\b/i.test(gpu)) return "high";
  return "medium";
}

export class Pace {
  constructor(tier) {
    this.tier = tier;
    this.scale = 1;
    this.frame = 1 / 60;
    this.gpu = null;
    this.settle = 3;
    this.since = 0;
    this.smooth = 0;
    this.trial = null;
    this.ceiling = TIER_ORDER.length - 1;
  }

  rest(seconds) {
    this.settle = Math.max(this.settle, seconds);
  }

  observe(raw, gpu = null) {
    const dt = Math.min(raw, 0.05);
    this.gpu = gpu;
    if (this.settle > 0) {
      this.settle -= raw;
      this.frame = Math.min(dt, 1 / 40);
      return null;
    }
    this.frame += (dt - this.frame) * 0.035;
    this.since += raw;
    const level = TIER_ORDER.indexOf(this.tier);
    this.smooth = this.frame < 1 / 56 ? this.smooth + raw : 0;
    if (this.trial && (this.trial.left -= raw) <= 0) this.trial = null;
    if (this.since < 2.5) return null;
    const slow = this.frame > 1 / 50;
    const idle = gpu !== null && gpu < 9;
    if (this.trial && slow) {
      const { tier, scale } = this.trial;
      this.trial = null;
      return this.change(tier, scale);
    }
    if (this.frame > 1 / 22 && level > 0) return this.change("low", 1);
    if (slow && idle) return this.frame > 1 / 36 && level > 0 ? this.change(TIER_ORDER[level - 1], 1) : null;
    if (slow && this.scale > 0.75) return this.change(this.tier, this.scale > 0.9 ? 0.85 : 0.72);
    if (slow && level > 0) return this.change(TIER_ORDER[level - 1], 1);
    if (slow && this.scale > 0.62) return this.change(this.tier, 0.6);
    const roomy = gpu === null || gpu < 9.5;
    if (this.scale < 1 && roomy && this.smooth > 10) return this.change(this.tier, Math.min(1, this.scale + 0.14));
    const wait = gpu !== null && gpu < 6 ? 8 : 25;
    if (this.scale >= 1 && level < this.ceiling && roomy && (gpu === null || gpu < 7) && this.smooth > wait) {
      const trial = { tier: this.tier, scale: this.scale, left: 14 };
      const next = this.change(TIER_ORDER[level + 1], 1);
      this.trial = trial;
      return next;
    }
    return null;
  }

  change(tier, scale) {
    if (TIER_ORDER.indexOf(tier) < TIER_ORDER.indexOf(this.tier)) this.ceiling = Math.min(this.ceiling, TIER_ORDER.indexOf(tier));
    const step = { tier, scale, rebuilt: tier !== this.tier };
    this.tier = tier;
    this.scale = scale;
    this.since = 0;
    this.smooth = 0;
    return step;
  }
}

export function createTimer(renderer) {
  const gl = renderer.getContext();
  const extension = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  let pending = null;
  let open = false;
  let count = 0;
  let average = null;
  return {
    get milliseconds() {
      return average;
    },
    begin() {
      if (!extension || pending || count++ % 12) return;
      pending = gl.createQuery();
      gl.beginQuery(extension.TIME_ELAPSED_EXT, pending);
      open = true;
    },
    end() {
      if (open) gl.endQuery(extension.TIME_ELAPSED_EXT);
      else if (pending && gl.getQueryParameter(pending, gl.QUERY_RESULT_AVAILABLE)) {
        const spent = gl.getQueryParameter(pending, gl.QUERY_RESULT) / 1e6;
        if (!gl.getParameter(extension.GPU_DISJOINT_EXT) && spent > 0 && spent < 400) average = average === null ? spent : average + (spent - average) * 0.2;
        gl.deleteQuery(pending);
        pending = null;
      }
      open = false;
    },
    reset() {
      average = null;
    },
  };
}
