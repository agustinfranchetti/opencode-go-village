const HOUR_MS = 3_600_000;

const PRIORITIES = { talk: 0, converse: 0, will: 0, check: 0, whisper: 1, reply: 2, god: 3, plan: 3 };
const CEILINGS = [1, 0.94, 0.86, 0.76];
const PACED_FROM = 2;
const PACED_SHARE = 0.72;
const BURST_SHARE = 0.1;
const SPLIT = { chatter: 0.35, plans: 0.65 };

export function priorityOf(purpose) {
  return PRIORITIES[purpose] ?? 3;
}

export function createBudget({ budgetUsdPerHour, usdPerHour = budgetUsdPerHour ?? 0.6, now = Date.now } = {}) {
  let cap = usdPerHour;
  let ledger = [];
  let nextReservation = 1;
  let total = 0;
  const allowance = {};
  let refilledAt = now();
  const reservations = new Map();
  const spentBy = {};

  const purseOf = (purpose) => (priorityOf(purpose) === PACED_FROM ? "chatter" : "plans");
  const sizeOf = (purse) => cap * BURST_SHARE * SPLIT[purse];
  for (const purse of Object.keys(SPLIT)) allowance[purse] = sizeOf(purse);

  function refresh() {
    const t = now();
    const income = (Math.max(0, t - refilledAt) * cap * PACED_SHARE) / HOUR_MS;
    let spare = 0;
    for (const purse of Object.keys(SPLIT)) {
      const filled = allowance[purse] + income * SPLIT[purse] + spare;
      allowance[purse] = Math.min(sizeOf(purse), filled);
      spare = filled - allowance[purse];
    }
    allowance.chatter = Math.min(sizeOf("chatter"), allowance.chatter + spare);
    refilledAt = t;
    const horizon = t - HOUR_MS;
    let stale = 0;
    while (stale < ledger.length && ledger[stale].t <= horizon) stale++;
    if (stale) ledger = ledger.slice(stale);
  }

  function spent() {
    refresh();
    return ledger.reduce((sum, entry) => sum + entry.usd, 0);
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
    ledger.push({ t: now(), usd });
    total += usd;
    spentBy[entry.purpose] = (spentBy[entry.purpose] ?? 0) + usd;
  }

  return {
    check,
    admit,
    settle,
    canEverAfford: ({ purpose, worst }) => worst <= cap * CEILINGS[priorityOf(purpose)],
    planUsdPerSecond: () => (cap * PACED_SHARE * SPLIT.plans) / 3600,
    setCap(value) {
      refresh();
      cap = Math.max(0, value);
      for (const purse of Object.keys(SPLIT)) allowance[purse] = Math.min(allowance[purse], sizeOf(purse));
    },
    status() {
      const spentLastHour = spent();
      return { capUsdPerHour: cap, spentLastHour, remainingUsd: Math.max(0, cap - spentLastHour), totalUsd: total, spentBy: { ...spentBy } };
    },
    serialize: () => ({ ledger: ledger.slice(-2000), total }),
    hydrate(saved) {
      if (!Array.isArray(saved?.ledger) || ledger.length) return;
      ledger = saved.ledger.filter((entry) => Number.isFinite(entry?.t) && Number.isFinite(entry?.usd) && entry.t <= now());
      total = Number.isFinite(saved.total) ? saved.total : 0;
    },
  };
}
