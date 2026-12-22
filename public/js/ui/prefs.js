const KEY = "agent-village";
const DEFAULTS = { language: null, quality: "auto", sound: true, music: true, volume: 0.6, calm: false, bigText: false, met: false, taught: false, avatarName: "" };

export function createPrefs() {
  const listeners = new Map();
  let values = { ...DEFAULTS };
  try {
    values = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {}
  return {
    get: (key) => values[key],
    set(key, value) {
      if (values[key] === value) return;
      values[key] = value;
      try {
        localStorage.setItem(KEY, JSON.stringify(values));
      } catch {}
      listeners.get(key)?.forEach((fn) => fn(value));
    },
    on(keys, fn) {
      for (const key of keys) {
        if (!listeners.has(key)) listeners.set(key, new Set());
        listeners.get(key).add(fn);
      }
    },
  };
}
