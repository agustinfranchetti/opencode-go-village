const SCALE_DAY = [0, 2, 4, 7, 9, 12, 14, 16];
const SCALE_NIGHT = [0, 3, 5, 7, 10, 12, 15, 17];

export function createInstruments(context) {
  const { destination } = context;
  const rate = context.sampleRate;
  const main = context.createGain();
  const limiter = context.createDynamicsCompressor();
  main.gain.value = 0;
  main.connect(limiter).connect(destination);

  const room = context.createConvolver();
  room.buffer = reverbTail(2.6);
  const wet = context.createGain();
  wet.gain.value = 0.5;
  room.connect(wet).connect(main);

  const noise = noiseBuffer(3, false);
  const pink = noiseBuffer(6, true);
  const beds = {
    wind: bed(pink, [["lowpass", 420, 0.6]], { wobble: [0.09, 190] }),
    rain: bed(noise, [["highpass", 900, 0.4], ["lowpass", 7200, 0.3]]),
    fire: bed(pink, [["bandpass", 240, 0.8]], { wobble: [0.6, 60] }),
    crickets: crickets(),
  };

  function noiseBuffer(seconds, soft) {
    const buffer = context.createBuffer(1, rate * seconds, rate);
    const data = buffer.getChannelData(0);
    let [a, b, c] = [0, 0, 0];
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      if (!soft) {
        data[i] = white * 0.6;
        continue;
      }
      a = 0.997 * a + white * 0.029;
      b = 0.985 * b + white * 0.032;
      c = 0.95 * c + white * 0.048;
      data[i] = (a + b + c + white * 0.05) * 2.2;
    }
    const seam = Math.floor(rate * 0.2);
    for (let i = 0; i < seam; i++) data[data.length - seam + i] = data[data.length - seam + i] * (1 - i / seam) + data[i] * (i / seam);
    return buffer;
  }

  function reverbTail(seconds) {
    const buffer = context.createBuffer(2, rate * seconds, rate);
    for (let channel = 0; channel < 2; channel++) {
      const data = buffer.getChannelData(channel);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3.2;
    }
    return buffer;
  }

  function filterChain(source, filters) {
    let node = source;
    const made = filters.map(([type, frequency, q]) => {
      const filter = context.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      node.connect(filter);
      node = filter;
      return filter;
    });
    return { end: node, made };
  }

  function bed(buffer, filters, { wobble } = {}) {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const { end, made } = filterChain(source, filters);
    const gain = context.createGain();
    gain.gain.value = 0;
    end.connect(gain).connect(main);
    if (wobble) {
      const lfo = context.createOscillator();
      const depth = context.createGain();
      lfo.frequency.value = wobble[0];
      depth.gain.value = wobble[1];
      lfo.connect(depth).connect(made[0].frequency);
      lfo.start();
    }
    source.start(0, Math.random());
    return gain;
  }

  function crickets() {
    const gain = context.createGain();
    gain.gain.value = 0;
    gain.connect(main);
    for (const [pitch, beat, trill, pan] of [[4350, 1.7, 34, -0.6], [4780, 1.31, 41, 0.5], [3980, 0.83, 29, 0.05]]) {
      const tone = context.createOscillator();
      const shake = context.createGain();
      const shaker = context.createOscillator();
      const rhythm = context.createGain();
      const pulse = context.createOscillator();
      const place = context.createStereoPanner();
      tone.frequency.value = pitch;
      shaker.frequency.value = trill;
      pulse.type = "square";
      pulse.frequency.value = beat;
      shake.gain.value = 0.5;
      rhythm.gain.value = 0.5;
      const half = context.createGain();
      half.gain.value = 0.5;
      const depth = context.createGain();
      depth.gain.value = 0.5;
      shaker.connect(depth).connect(shake.gain);
      pulse.connect(half).connect(rhythm.gain);
      place.pan.value = pan;
      tone.connect(shake).connect(rhythm).connect(place).connect(gain);
      for (const node of [tone, shaker, pulse]) node.start();
    }
    return gain;
  }

  function envelope(peak, attack, decay, at = context.currentTime) {
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
    return gain;
  }

  function tone({ type = "sine", from, to = from, peak, attack = 0.005, decay, at = context.currentTime, pan = 0, space = 0 }) {
    const osc = context.createOscillator();
    const gain = envelope(peak, attack, decay, at);
    const place = context.createStereoPanner();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, at + attack + decay);
    place.pan.value = pan;
    osc.connect(gain).connect(place).connect(main);
    if (space) {
      const send = context.createGain();
      send.gain.value = space;
      place.connect(send).connect(room);
    }
    osc.start(at);
    osc.stop(at + attack + decay + 0.05);
  }

  function burst({ filters, peak, attack = 0.003, decay, at = context.currentTime, pan = 0, space = 0, buffer = noise, sweep }) {
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const { end, made } = filterChain(source, filters);
    if (sweep) made[0].frequency.exponentialRampToValueAtTime(sweep, at + attack + decay);
    const gain = envelope(peak, attack, decay, at);
    const place = context.createStereoPanner();
    place.pan.value = pan;
    end.connect(gain).connect(place).connect(main);
    if (space) {
      const send = context.createGain();
      send.gain.value = space;
      place.connect(send).connect(room);
    }
    source.start(at, Math.random() * 2);
    source.stop(at + attack + decay + 0.05);
  }

  const strings = new Map();
  function stringBuffer(frequency) {
    const key = Math.round(frequency);
    if (strings.has(key)) return strings.get(key);
    const length = Math.floor(rate * 2.8);
    const buffer = context.createBuffer(1, length, rate);
    const data = buffer.getChannelData(0);
    const period = Math.round(rate / frequency);
    for (let i = 0; i < period; i++) data[i] = (Math.random() * 2 - 1) * 0.8;
    for (let i = period; i < length; i++) data[i] = 0.4975 * (data[i - period] + data[i - period + (i > period ? -1 : 0)]);
    strings.set(key, buffer);
    return buffer;
  }

  function pluck(frequency, at, peak, pan = 0) {
    const source = context.createBufferSource();
    source.buffer = stringBuffer(frequency);
    const gain = context.createGain();
    const place = context.createStereoPanner();
    const send = context.createGain();
    gain.gain.value = peak;
    place.pan.value = pan;
    send.gain.value = 0.55;
    source.connect(gain).connect(place).connect(main);
    place.connect(send).connect(room);
    source.start(at);
  }

  const spread = () => Math.random() * 1.6 - 0.8;

  return {
    context,
    master: (value) => main.gain.setTargetAtTime(value * 0.9, context.currentTime, 0.25),
    level: (name, value) => beds[name].gain.setTargetAtTime(value, context.currentTime, 1.4),
    hush() {
      for (const gain of Object.values(beds)) gain.gain.setTargetAtTime(0, context.currentTime, 0.4);
    },
    bird(force) {
      const base = 2100 + Math.random() * 2400;
      const pan = spread();
      const notes = 1 + Math.floor(Math.random() * 5);
      const falling = Math.random() < 0.5;
      for (let i = 0; i < notes; i++) {
        const at = context.currentTime + i * (0.09 + Math.random() * 0.07);
        tone({ from: base * (1 + Math.random() * 0.12), to: base * (falling ? 0.78 : 1.32), peak: 0.055 * force, attack: 0.012, decay: 0.07 + Math.random() * 0.06, at, pan, space: 0.35 });
      }
    },
    crackle(force) {
      burst({ filters: [["bandpass", 1400 + Math.random() * 2600, 2.5]], peak: (0.02 + Math.random() * 0.07) * force, attack: 0.001, decay: 0.012 + Math.random() * 0.03, pan: spread() * 0.4 });
    },
    knock(force) {
      const pan = spread() * 0.6;
      const pitch = 330 + Math.random() * 120;
      tone({ type: "triangle", from: pitch, to: pitch * 0.7, peak: 0.11 * force, attack: 0.001, decay: 0.07, pan, space: 0.25 });
      burst({ filters: [["bandpass", 1900, 1.6]], peak: 0.08 * force, attack: 0.001, decay: 0.03, pan });
    },
    bell(scale) {
      const root = 294 * scale;
      for (const [ratio, peak, decay] of [[0.5, 0.08, 5], [1, 0.16, 4.2], [1.19, 0.08, 3.4], [1.5, 0.07, 2.6], [2, 0.09, 2.2], [2.74, 0.04, 1.3], [3.76, 0.022, 0.8]]) tone({ from: root * ratio, peak, attack: 0.004, decay, space: 0.7 });
    },
    chime(force = 1) {
      const now = context.currentTime;
      [0, 4, 7, 11, 14].forEach((step, i) => tone({ from: 660 * 2 ** (step / 12), peak: 0.05 * force, attack: 0.01, decay: 1.5, at: now + i * 0.075, pan: (i - 2) * 0.25, space: 0.9 }));
    },
    breath: () => burst({ filters: [["bandpass", 500, 1.2]], sweep: 1500, peak: 0.03, attack: 0.7, decay: 1.3, space: 1, buffer: pink }),
    omen() {
      for (const [f, pan] of [[73.4, -0.4], [77.8, 0.4], [110, 0]]) tone({ type: "sawtooth", from: f, to: f * 0.94, peak: 0.03, attack: 0.8, decay: 2.8, pan, space: 0.9 });
    },
    thunder(force) {
      const now = context.currentTime;
      burst({ filters: [["highpass", 800, 0.4]], peak: 0.3 * force, attack: 0.002, decay: 0.16, space: 0.6 });
      for (let i = 0; i < 4; i++) burst({ filters: [["lowpass", 170 - i * 22, 0.7]], peak: 0.62 * force / (i + 1), attack: 0.05 + i * 0.1, decay: 1.4 + i * 0.7, at: now + 0.08 + i * 0.34, pan: spread() * 0.5, space: 0.5, buffer: pink });
    },
    impact(force = 1) {
      tone({ from: 120, to: 28, peak: 0.55 * force, attack: 0.004, decay: 1.5, space: 0.4 });
      burst({ filters: [["lowpass", 900, 0.5]], sweep: 90, peak: 0.6 * force, attack: 0.004, decay: 2.1, space: 0.6, buffer: pink });
    },
    sweep: (up) => burst({ filters: [["bandpass", up ? 260 : 2200, 0.9]], sweep: up ? 2600 : 240, peak: 0.12, attack: 0.35, decay: 1, space: 0.8, buffer: pink }),
    tap: () => tone({ type: "triangle", from: 520, to: 380, peak: 0.07, attack: 0.001, decay: 0.05 }),
    shutter() {
      for (const [from, delay] of [[1500, 0], [900, 0.07]]) tone({ type: "square", from, to: from / 3, peak: 0.045, attack: 0.001, decay: 0.03, at: context.currentTime + delay });
    },
    voice() {
      for (let i = 0; i < 3; i++) tone({ type: "triangle", from: 200 + Math.random() * 90, to: 170 + Math.random() * 90, peak: 0.06, attack: 0.02, decay: 0.09, at: context.currentTime + i * 0.11, space: 0.2 });
    },
    phrase(night, season) {
      const scale = night || season === "winter" ? SCALE_NIGHT : SCALE_DAY;
      const root = night ? 146.8 : { spring: 196, summer: 220, autumn: 174.6, winter: 146.8 }[season] ?? 196;
      let step = Math.floor(Math.random() * 4);
      let at = context.currentTime + 0.1;
      const notes = 5 + Math.floor(Math.random() * 6);
      for (let i = 0; i < notes; i++) {
        pluck(root * 2 ** (scale[step] / 12), at, 0.17 + Math.random() * 0.07, Math.sin(i) * 0.3);
        if (i === 0 || i === notes - 1) pluck(root / 2, at, 0.15, 0);
        step = Math.max(0, Math.min(scale.length - 1, step + [-2, -1, -1, 1, 1, 2][Math.floor(Math.random() * 6)]));
        at += [0.28, 0.28, 0.56, 0.42, 0.84][Math.floor(Math.random() * 5)];
      }
    },
  };
}
