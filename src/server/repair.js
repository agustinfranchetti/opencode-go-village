const FALLBACK = { health: 0.5, mood: 0.5, moodEvent: 0, facing: 0 };
const NEED = 0.5;

function mendNumbers(target, fallback) {
  let mended = 0;
  for (const key of Object.keys(target ?? {})) {
    if (typeof target[key] !== "number" || Number.isFinite(target[key])) continue;
    target[key] = typeof fallback === "number" ? fallback : (fallback[key] ?? 0);
    mended++;
  }
  return mended;
}

function mendCitizen(sim, c) {
  let mended = 0;
  const center = sim.world.center ?? { x: 0, y: 0 };
  if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) {
    const spot = sim.world.nearestWalkable?.(center.x, center.y, sim.world.size) ?? center;
    c.x = spot.x;
    c.y = spot.y;
    c.path = null;
    mended++;
  }
  for (const [key, value] of Object.entries(FALLBACK)) {
    if (c[key] === undefined || Number.isFinite(c[key])) continue;
    c[key] = value;
    mended++;
  }
  mended += mendNumbers(c.needs, NEED) + mendNumbers(c.belief, 0) + mendNumbers(c.skills, 0.1) + mendNumbers(c.inventory, 0);
  for (const relation of Object.values(c.relations ?? {})) mended += mendNumbers(relation, 0);
  if (mended) sim.touch?.(c);
  return mended;
}

export function mend(sim, lastTime = 0) {
  let mended = 0;
  if (!Number.isFinite(sim.time)) {
    sim.time = lastTime;
    mended++;
  }
  if (!Number.isFinite(sim.speed)) {
    sim.speed = 1;
    mended++;
  }
  for (const c of sim.citizens) mended += mendCitizen(sim, c);
  const animals = sim.wildlife?.animals;
  if (animals) {
    for (let n = animals.length - 1; n >= 0; n--) {
      const { x, y, hp } = animals[n];
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(hp ?? 1)) continue;
      animals.splice(n, 1);
      mended++;
    }
  }
  return mended;
}

export function calm(sim) {
  sim.conversations?.clear?.();
  for (const c of sim.citizens) {
    if (!c.alive) continue;
    try {
      sim.cancelTask?.(c);
    } catch {
      Object.assign(c, { task: null, run: null });
    }
    Object.assign(c, { conversation: null, reaction: null, path: null, playerTalk: null });
  }
}
