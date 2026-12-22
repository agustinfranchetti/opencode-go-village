const HOUR_MS = 3_600_000;
const BUCKET_MS = 10_000;
const PACE_MS = [60_000, 300_000];
export const MAX_CAP = 1000;

const PRIORITIES = { talk: 0, converse: 0, will: 0, check: 0, whisper: 1, reply: 2, god: 3, plan: 3 };
const CEILINGS = [1, 0.94, 0.86, 0.76];
const PACED_FROM = 2;
const PACED_SHARE = 0.72;
const BURST_SHARE = 0.1;
const DEAREST_CALL = 0.3;
const SPLIT = { chatter: 0.35, plans: 0.65 };

export function priorityOf(purpose) {
  return PRIORITIES[purpose] ?? 3;
}

const isCap = (value) => value === Infinity || (typeof value === "number" && value >= 0 && value <= MAX_CAP);
const pack = (value) => (value === Infinity ? "off" : value);
const unpack = (value) => (value === "off" ? Infinity : isCap(value) ? value : null);
const shown = (value) => (value === Infinity ? null : value);
const cents = (usd) => Math.round(usd * 100) / 100;

export function createBudget({ budgetUsdPerHour, usdPerHour = budgetUsdPerHour ?? 0.6, now = Date.now } = {}) {
  const envCap = usdPerHour;
  let cap = envCap;
  let chosen = null;
  let restored = false;
  let ledger = [];
  let nextReservation = 1;
  let total = 0;
  const allowance = {};
  const openedAt = now();
  let refilledAt = openedAt;
  const reservations = new Map();
  const spentBy = {};

  const purseOf = (purpose) => (priorityOf(purpose) === PACED_FROM ? "chatter" : "plans");
  const sizeOf = (purse) => cap * BURST_SHARE * SPLIT[purse];
  const fillPurses = () => {
    for (const purse of Object.keys(SPLIT)) allowance[purse] = sizeOf(purse);
  };
  fillPurses();

  function refill(t) {
    if (cap === Infinity) return;
    const income = (Math.max(0, t - refilledAt) * cap * PACED_SHARE) / HOUR_MS;
    let spare = 0;
    for (const purse of Object.keys(SPLIT)) {
      const filled = allowance[purse] + income * SPLIT[purse] + spare;
      allowance[purse] = Math.min(sizeOf(purse), filled);
      spare = filled - allowance[purse];
    }
    allowance.chatter = Math.min(sizeOf("chatter"), allowance.chatter + spare);
  }

  function refresh() {
    const t = now();
    refill(t);
    refilledAt = t;
    const horizon = t - HOUR_MS;
    let stale = 0;
    while (stale < ledger.length && ledger[stale].t <= horizon) stale++;
    if (stale) ledger = ledger.slice(stale);
  }

  function spent() {
    refresh();
    return ledger.reduce((sum, entry) => (entry.past ? sum : sum + entry.usd), 0);
  }

  function pace() {
    const t = now();
    const opened = Math.min(openedAt, ledger[0]?.t ?? openedAt);
    const window = Math.min(PACE_MS[1], Math.max(PACE_MS[0], t - opened));
    const recent = ledger.reduce((sum, entry) => (entry.t > t - window ? sum + entry.usd : sum), 0);
    return cents((recent * HOUR_MS) / window);
  }

  function record(usd) {
    const t = now();
    const last = ledger.at(-1);
    if (last && !last.past && t - last.from < BUCKET_MS) {
      last.usd += usd;
      last.t = t;
    } else ledger.push({ t, from: t, usd });
    total += usd;
  }

  function startOver() {
    for (const entry of ledger) entry.past = true;
  }

  function choose(next) {
    if (next !== null && !isCap(next)) throw new RangeError(`the cap must be from 0 to ${MAX_CAP}, or Infinity`);
    refresh();
    const before = cap;
    restored = true;
    chosen = next;
    cap = chosen ?? envCap;
    if (cap === before) return;
    if (cap < before) startOver();
    fillPurses();
  }

  function reserved() {
    let sum = 0;
    for (const entry of reservations.values()) sum += entry.worst;
    return sum;
  }

  function check({ purpose, expected = 0, worst = expected }) {
    if (worst <= 0) return { ok: true };
    const priority = priorityOf(purpose);
    if (spent() + reserved() + worst > cap * CEILINGS[priority]) return { ok: false, reason: "hourly_cap" };
    if (priority >= PACED_FROM && allowance[purseOf(purpose)] <= 0) return { ok: false, reason: "pacing" };
    return { ok: true };
  }

  function admit(request) {
    const verdict = check(request);
    if (!verdict.ok) return verdict;
    const id = nextReservation++;
    const { purpose, expected = 0, worst = expected } = request;
    const paced = priorityOf(purpose) >= PACED_FROM;
    reservations.set(id, { worst, expected, paced, purpose });
    if (paced) allowance[purseOf(purpose)] -= expected;
    return { ok: true, id };
  }

  function settle(id, usd) {
    const entry = reservations.get(id);
    if (!entry) return;
    reservations.delete(id);
    refresh();
    if (entry.paced) allowance[purseOf(entry.purpose)] += entry.expected - usd;
    if (usd <= 0) return;
    record(usd);
    spentBy[entry.purpose] = (spentBy[entry.purpose] ?? 0) + usd;
  }

  return {
    check,
    admit,
    settle,
    canEverAfford: ({ purpose, worst }) => worst <= cap * CEILINGS[priorityOf(purpose)],
    priceCeiling(purpose) {
      if (cap === Infinity || priorityOf(purpose) < PACED_FROM) return Infinity;
      refresh();
      const purse = purseOf(purpose);
      const size = sizeOf(purse);
      const fill = size > 0 ? Math.max(0, allowance[purse]) / size : 0;
      return size * DEAREST_CALL * fill ** 2;
    },
    planUsdPerSecond: () => (cap * PACED_SHARE * SPLIT.plans) / 3600,
    choose,
    status() {
      const counted = spent();
      return {
        unlimited: cap === Infinity,
        capUsdPerHour: shown(cap),
        source: chosen === null ? "env" : "game",
        envUnlimited: envCap === Infinity,
        envUsdPerHour: shown(envCap),
        spentLastHour: ledger.reduce((sum, entry) => sum + entry.usd, 0),
        usdPerHourNow: pace(),
        remainingUsd: cap === Infinity ? null : Math.max(0, cap - counted),
        totalUsd: total,
        spentBy: { ...spentBy },
      };
    },
    serialize: () => ({ ledger: ledger.slice(-2000), total, cap: pack(cap), chosen: chosen === null ? null : pack(chosen) }),
    hydrate(saved) {
      if (!saved || restored) return;
      restored = true;
      chosen = unpack(saved.chosen);
      cap = chosen ?? envCap;
      fillPurses();
      if (!Array.isArray(saved.ledger) || ledger.length) return;
      ledger = saved.ledger
        .filter((entry) => Number.isFinite(entry?.t) && Number.isFinite(entry?.usd) && entry.t <= now())
        .map(({ t, usd, past }) => ({ t, usd, ...(past ? { past: true } : {}) }));
      total = Number.isFinite(saved.total) ? saved.total : 0;
      if (cap < (unpack(saved.cap) ?? 0)) startOver();
    },
  };
}
