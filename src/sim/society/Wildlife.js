import { ANIMAL_KINDS, DAY_SECONDS } from "../../shared/content.js";
import { createRng, hashSeed } from "../../shared/rng.js";
import { createGround } from "./ground.js";

const FISH_MAX = 60;
const FISH_START = 30;
const FISH_INFLOW_PER_DAY = 5;
const FISH_GROWTH_PER_DAY = 0.9;
const HARD_CAP = 24;
const RETURN_AFTER = DAY_SECONDS * 1.5;
const HERD_LIMIT = 8;
const BITES_PER_VICTIM = 5;
const DEADLY_BITES = 9;
const WILD_BITE = 2.2;
const HUNT_REACH = 24;
const WINTER_REACH = 34;
const VICTIM_MEMORY = DAY_SECONDS * 0.6;
const LONE_RADIUS = 4.5;
const TURN_RATE = 7;
const PREY = ["sheep", "deer", "chicken"];
const PREDATORS = Object.keys(ANIMAL_KINDS).filter((kind) => ANIMAL_KINDS[kind].predator);

const HABITS = {
  sheep: { start: 6, stroll: 0.34, roam: 2.8, births: 0.24, shy: 0, hunterRadius: 2.2, breath: 3, sprint: 1.3, distance: 3 },
  deer: { start: 4, stroll: 0.3, roam: 3.4, births: 0.3, shy: 2.4, hunterRadius: 2.4, breath: 3.2, sprint: 1.45, distance: 7 },
  chicken: { start: 5, stroll: 0.42, roam: 2.4, births: 0.35, shy: 0.8, hunterRadius: 1.4, breath: 1.2, sprint: 1.5, distance: 0 },
  wolf: { start: 2, stroll: 0.42, births: 0.1, breath: 8, sprint: 1.85, escape: 2.4, bite: 0.14, biteRest: 1.7 },
  bear: { start: 0, stroll: 0.4, births: 0, breath: 6, sprint: 1.9, escape: 2.2, bite: 0.24, biteRest: 2.4 },
};
const SEASON_BIRTHS = { spring: 1.7, summer: 1.1, autumn: 0.7, winter: 0.15 };
const BEAR_VISITS_PER_DAY = 0.26;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const angleTo = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export function createWildlife(sim) {
  const rng = createRng(hashSeed(`${sim.world.seed}:wildlife`));
  const ground = createGround(sim.world);
  const animals = [];
  const herds = new Map();
  const extinct = {};
  const absent = {};
  const births = {};
  const victims = {};
  let attacks = [];
  let fishStock = FISH_START;
  let fishRevision = 0;
  let sequence = 0;
  let den = null;
  let bearRoll = DAY_SECONDS * 0.8;
  let senses = { wait: 0, people: [], predators: [], avatar: null };

  const hour = () => sim.hour ?? 12;
  const isRestTime = () => hour() >= 21 || hour() < 5.5;
  const hungryWinter = () => Boolean(sim.fate) && sim.climate?.season === "winter";
  const isWolfTime = () => hour() >= (hungryWinter() ? 19.2 : 20.5) || hour() < (hungryWinter() ? 6.4 : 5.5);
  const biteLimit = (citizen) => (sim.fate && !sim.fate.spares(citizen, "wolf") ? DEADLY_BITES : BITES_PER_VICTIM);
  const count = (kind) => animals.reduce((sum, animal) => sum + (animal.kind === kind ? 1 : 0), 0);
  const isWounded = (animal) => animal.hp <= ANIMAL_KINDS[animal.kind].hp * 0.55;
  const topSpeed = (animal) => ANIMAL_KINDS[animal.kind].speed * (0.75 + 0.25 * animal.size);

  function setFish(value) {
    const before = Math.floor(fishStock);
    fishStock = extinct.fish ? 0 : clamp(Number.isFinite(value) ? value : 0, 0, FISH_MAX);
    if (Math.floor(fishStock) !== before) fishRevision++;
  }

  function randomSpot(accept, { near, minR = 0, maxR = ground.size, tries = 24 } = {}) {
    for (let i = 0; i < tries; i++) {
      let x = rng.range(1, ground.size - 1);
      let y = rng.range(1, ground.size - 1);
      if (near) {
        const angle = rng.range(0, Math.PI * 2);
        const radius = Math.sqrt(rng.range(minR * minR, maxR * maxR));
        x = near.x + Math.cos(angle) * radius;
        y = near.y + Math.sin(angle) * radius;
      }
      const spot = { x: Math.floor(x) + 0.5, y: Math.floor(y) + 0.5 };
      if (ground.isMain(spot.x, spot.y) && ground.isOpen(spot.x, spot.y) && accept(spot)) return spot;
    }
    return null;
  }

  function habitatSpot(kind, near) {
    const reach = near ? { near, minR: 5, maxR: 16 } : {};
    const center = sim.world.center;
    if (kind === "chicken") {
      const homes = ground.places.filter((place) => ["house", "farm", "storehouse", "kitchen", "market"].includes(place.kind));
      const home = homes.length ? rng.pick(homes) : center;
      const beside = { near: home, minR: (home.reach ?? 1) + 0.5, maxR: (home.reach ?? 1) + 5 };
      return randomSpot(() => true, beside) ?? ground.nearestOpen(home.x, home.y);
    }
    if (kind === "wolf" || kind === "bear") {
      let best = null;
      let bestScore = -Infinity;
      for (let i = 0; i < 24; i++) {
        const spot = randomSpot(() => true, { tries: 6 });
        if (!spot) continue;
        const score = Math.min(26, gap(spot, center)) + (ground.isForest(spot.x, spot.y) ? 7 : 0) - (ground.placeWithin(spot.x, spot.y, 9) ? 20 : 0);
        if (score > bestScore) {
          bestScore = score;
          best = spot;
        }
      }
      return best ?? ground.nearestOpen(center.x, center.y);
    }
    const suits = kind === "deer" ? (spot) => ground.isForest(spot.x, spot.y) || rng.chance(0.15) : (spot) => ground.isPasture(spot.x, spot.y);
    const quiet = (spot) => suits(spot) && !ground.placeWithin(spot.x, spot.y, HABITS[kind].distance) && (!den || gap(spot, den) > 7);
    return randomSpot(quiet, reach) ?? randomSpot(quiet) ?? randomSpot(suits) ?? randomSpot(() => true) ?? ground.nearestOpen(center.x, center.y);
  }

  function edgeSpot() {
    const near = (spot) => Math.min(spot.x, spot.y, ground.size - spot.x, ground.size - spot.y) < 4;
    const away = (spot) => !ground.placeWithin(spot.x, spot.y, 6);
    return randomSpot((spot) => near(spot) && away(spot), { tries: 200 }) ?? randomSpot(away, { tries: 60 }) ?? randomSpot(() => true);
  }

  function wolfDen() {
    if (!den || !ground.isOpen(den.x, den.y) || ground.placeWithin(den.x, den.y, 6)) den = habitatSpot("wolf");
    return den;
  }

  function createHerd(kind, spot) {
    const herd = { id: `h${++sequence}`, kind, x: spot.x, y: spot.y, stay: rng.range(40, 110) };
    herds.set(herd.id, herd);
    return herd;
  }

  function addAnimal(kind, spot, herd, { size = 1 } = {}) {
    const animal = {
      id: `a${++sequence}`, kind, x: spot.x, y: spot.y, facing: rng.range(-Math.PI, Math.PI), hp: ANIMAL_KINDS[kind].hp, state: "graze", size,
      herd: herd.id, vx: 0, vy: 0, path: [], pace: 0, wait: rng.range(0.5, 5), think: rng.range(0, 0.4), breath: HABITS[kind].breath,
      hunger: rng.range(0.3, 0.6), target: null, rest: 0, scare: 0, scareX: 0, scareY: 0, blocked: 0, bold: 0, leaving: null,
    };
    animals.push(animal);
    return animal;
  }

  function spawn(kind, amount = 1, x, y) {
    const wanted = Math.max(0, Math.floor(Number(amount) || 0));
    if (kind === "fish") {
      extinct.fish = false;
      const before = fishStock;
      setFish(fishStock + wanted);
      return { ok: wanted > 0, spawned: [], amount: Math.round(fishStock - before) };
    }
    if (!Object.hasOwn(ANIMAL_KINDS, kind) || !wanted) return { ok: false, spawned: [], amount: 0 };
    ground.refresh();
    const placed = Number.isFinite(x) && Number.isFinite(y);
    const origin = placed ? ground.nearestOpen(x, y, { maxR: ground.size }) : habitatSpot(kind);
    if (!origin) return { ok: false, spawned: [], amount: 0 };
    extinct[kind] = false;
    absent[kind] = 0;
    const herd = createHerd(kind, origin);
    const spawned = [];
    for (let i = 0; i < wanted && count(kind) < HARD_CAP; i++) {
      const spot = i === 0 ? origin : randomSpot(() => true, { near: origin, maxR: 1.5 + Math.sqrt(wanted), tries: 12 }) ?? origin;
      const animal = addAnimal(kind, spot, herd);
      if (placed && ANIMAL_KINDS[kind].predator) Object.assign(animal, { bold: DAY_SECONDS * 0.25, hunger: 1, wait: 0 });
      if (kind === "bear") animal.leaving = sim.time + DAY_SECONDS * rng.range(1, 2);
      spawned.push(animal);
    }
    return { ok: spawned.length > 0, spawned, amount: spawned.length };
  }

  function remove(id) {
    const index = animals.findIndex((animal) => animal.id === id);
    if (index < 0) return null;
    const [animal] = animals.splice(index, 1);
    if (!animals.some((other) => other.herd === animal.herd)) herds.delete(animal.herd);
    return animal;
  }

  function kindFilter(kind) {
    if (!kind || kind === "any") return () => true;
    if (kind === "predator") return (animal) => PREDATORS.includes(animal.kind);
    if (kind === "prey") return (animal) => PREY.includes(animal.kind);
    if (Array.isArray(kind)) return (animal) => kind.includes(animal.kind);
    return (animal) => animal.kind === kind;
  }

  function closest(x, y, maxR, accept) {
    let best = null;
    let bestDistance = maxR;
    for (const animal of animals) {
      const distance = Math.hypot(animal.x - x, animal.y - y);
      if (distance <= bestDistance && accept(animal)) {
        best = animal;
        bestDistance = distance;
      }
    }
    return best;
  }

  const nearest = (kind, x, y, maxR = Infinity) => closest(x, y, maxR, kindFilter(kind));
  const isAwakePredator = (animal) => PREDATORS.includes(animal.kind) && animal.state !== "sleep" && animal.state !== "feed";
  const nearestThreat = (x, y, maxR = Infinity) => closest(x, y, maxR, isAwakePredator);

  function frighten(animal, x, y, seconds) {
    animal.scare = Math.max(animal.scare, seconds);
    animal.scareX = x;
    animal.scareY = y;
    animal.target = null;
    animal.wait = 0;
    animal.think = 0;
  }

  function scare(x, y, radius = 8, seconds = 4) {
    const scared = animals.filter((animal) => Math.hypot(animal.x - x, animal.y - y) <= radius);
    for (const animal of scared) frighten(animal, x, y, seconds);
    return scared.map((animal) => animal.id);
  }

  function meatOf(animal) {
    const { meat } = ANIMAL_KINDS[animal.kind];
    return meat ? Math.max(1, Math.round(meat * animal.size)) : 0;
  }

  function hurt(id, damage = 1, by = null) {
    const animal = animals.find((entry) => entry.id === id);
    if (!animal) return { ok: false, killed: false, meat: 0 };
    const attacker = typeof by === "string" ? sim.citizens.find((citizen) => citizen.id === by) ?? animals.find((entry) => entry.id === by) : null;
    animal.hp -= Math.max(0, damage);
    if (animal.hp <= 0) {
      remove(id);
      for (const other of animals) if (other.kind === animal.kind && gap(other, animal) < 6) frighten(other, animal.x, animal.y, 4);
      sim.emit("killed", { kind: animal.kind, animal: id, by: attacker?.kind ?? by, byName: attacker?.name ?? null });
      return { ok: true, killed: true, kind: animal.kind, meat: meatOf(animal) };
    }
    const from = attacker ?? { x: animal.x - Math.cos(animal.facing), y: animal.y - Math.sin(animal.facing) };
    if (PREDATORS.includes(animal.kind) && !isWounded(animal) && animal.target) animal.bold = Math.max(animal.bold, 20);
    else {
      frighten(animal, from.x, from.y, 8);
      animal.breath = HABITS[animal.kind].breath;
      animal.rest = 60;
      animal.bold = 0;
    }
    return { ok: true, killed: false, kind: animal.kind, meat: 0, hp: animal.hp };
  }

  function setExtinct(kind, gone = true) {
    if (kind !== "fish" && !Object.hasOwn(ANIMAL_KINDS, kind)) return false;
    extinct[kind] = Boolean(gone);
    absent[kind] = 0;
    if (kind === "fish") setFish(gone ? 0 : Math.max(fishStock, 6));
    else if (gone) for (const animal of animals.filter((entry) => entry.kind === kind)) remove(animal.id);
    else if (!count(kind) && kind !== "bear") arrive(kind);
    return true;
  }

  function takeFish(amount = 1) {
    const caught = Math.min(Math.floor(fishStock), Math.max(0, Math.floor(amount)));
    setFish(fishStock - caught);
    return caught;
  }

  function arrive(kind) {
    const spot = kind === "chicken" ? habitatSpot(kind) : edgeSpot();
    if (!spot) return;
    const herd = createHerd(kind, spot);
    const amount = kind === "bear" ? 1 : 2;
    for (let i = 0; i < amount; i++) {
      const animal = addAnimal(kind, randomSpot(() => true, { near: spot, maxR: 2, tries: 10 }) ?? spot, herd);
      if (kind === "bear") animal.leaving = sim.time + DAY_SECONDS * rng.range(0.8, 1.6);
    }
    if (kind !== "chicken") moveHerd(herd);
    absent[kind] = 0;
  }

  function isSheltered(citizen) {
    return Boolean(citizen.inside || (citizen.homeId && (citizen.sleeping || (citizen.task?.action === "sleep" && ["sleep", "work"].includes(citizen.task.step)))));
  }

  function sense() {
    const avatar = sim.avatar?.active ? sim.avatar : null;
    const people = [];
    for (const citizen of sim.citizens) {
      if (citizen.alive === false || citizen.cradle) continue;
      const task = citizen.task;
      const item = task?.params?.item ?? task?.item;
      people.push({ citizen, id: citizen.id, x: citizen.x, y: citizen.y, sheltered: isSheltered(citizen), hunting: task?.action === "gather" && item === "meat" });
    }
    senses = { wait: 0.25, people, avatar, predators: animals.filter(isAwakePredator) };
  }

  const companyAt = (x, y, radius) => senses.people.reduce((sum, person) => sum + (!person.sheltered && Math.hypot(person.x - x, person.y - y) < radius ? 1 : 0), 0);
  const fireAt = (x, y, margin = 0) => ground.fires.find((fire) => Math.hypot(fire.x - x, fire.y - y) < fire.radius + margin) ?? null;

  function dangerFor(animal) {
    if (animal.scare > 0) return { x: animal.scareX, y: animal.scareY };
    const asleep = animal.state === "sleep";
    const habits = HABITS[animal.kind];
    let danger = null;
    let closeness = 1;
    const weigh = (other, radius) => {
      const share = gap(animal, other) / radius;
      if (share < closeness) {
        closeness = share;
        danger = other;
      }
    };
    for (const predator of senses.predators) weigh(predator, (predator.state === "hunt" ? 6 : 3.6) * (asleep ? 0.6 : 1));
    for (const person of senses.people) {
      if (person.sheltered) continue;
      const radius = (person.hunting ? habits.hunterRadius : habits.shy) * (asleep ? 0.6 : 1);
      if (radius > 0) weigh(person, radius);
    }
    if (senses.avatar?.form === "giant") weigh(senses.avatar, 7);
    else if (senses.avatar && senses.avatar.form !== "light" && habits.shy) weigh(senses.avatar, habits.shy);
    return danger;
  }

  const fleePace = (animal) => topSpeed(animal) * (animal.breath > 0 ? HABITS[animal.kind].escape ?? HABITS[animal.kind].sprint : 0.6);

  function bolt(animal, danger) {
    const threats = senses.people.filter((person) => !person.sheltered && gap(person, animal) < 24);
    const cornered = threats.some((person) => gap(person, animal) < 3);
    if (animal.state === "flee" && animal.path.length && !(cornered && rng.chance(0.4))) {
      animal.pace = fleePace(animal);
      animal.think = 0.35;
      return;
    }
    const avoid = [...ground.fires, ...threats.map(({ x, y }) => ({ x, y, radius: 5 })), { x: danger.x, y: danger.y, radius: 3 }];
    const refuges = [];
    for (let i = 0; i < 12; i++) {
      const spot = randomSpot((place) => !ground.placeWithin(place.x, place.y, 5), { near: animal, minR: 9, maxR: 26, tries: 3 });
      if (!spot) continue;
      const distance = [danger, ...threats].reduce((least, threat) => Math.min(least, gap(threat, spot)), 24);
      refuges.push({ spot, score: distance - gap(animal, spot) * 0.25 });
    }
    refuges.sort((a, b) => b.score - a.score);
    for (const { spot } of refuges.slice(0, 3)) {
      const path = ground.route(animal, spot, avoid);
      if (!path?.length) continue;
      Object.assign(animal, { state: "flee", path, wait: 0, think: 0.35, pace: fleePace(animal) });
      return;
    }
    runFrom(animal, danger);
  }

  function runFrom(animal, danger) {
    const away = Math.atan2(animal.y - danger.y, animal.x - danger.x);
    let best = null;
    let bestScore = -Infinity;
    for (let i = 0; i < 12; i++) {
      const angle = away + ((i % 2 ? -1 : 1) * Math.ceil(i / 2) * Math.PI) / 6;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      let clear = 0;
      while (clear < 5 && ground.fits(animal.x + cos * (clear + 1) * 0.6, animal.y + sin * (clear + 1) * 0.6)) clear++;
      if (!clear) continue;
      const score = clear * 0.45 + Math.cos(angleTo(away, angle)) * 1.6 + Math.cos(angleTo(animal.facing, angle)) * 0.5;
      if (score > bestScore) {
        bestScore = score;
        best = { x: animal.x + cos * clear * 0.6, y: animal.y + sin * clear * 0.6 };
      }
    }
    animal.state = "flee";
    animal.wait = 0;
    animal.path = best ? [best] : [];
    animal.pace = fleePace(animal);
    animal.think = 0.35;
  }

  function walkTo(animal, spot, pace, state, avoid) {
    if (!spot) return false;
    const direct = gap(animal, spot) < 9 && ground.lineClear(animal.x, animal.y, spot.x, spot.y) && !(avoid && fireAt(spot.x, spot.y));
    const path = direct ? [{ x: spot.x, y: spot.y }] : ground.route(animal, spot, avoid);
    if (!path?.length) return false;
    animal.path = path;
    animal.pace = pace;
    animal.state = state;
    return true;
  }

  function stand(animal, state, seconds) {
    animal.path = [];
    animal.pace = 0;
    animal.state = state;
    animal.wait = seconds;
  }

  function crowding(animal) {
    for (const other of animals) if (other !== animal && gap(other, animal) < 0.5) return other;
    return null;
  }

  function moveHerd(herd) {
    const spot = habitatSpot(herd.kind, herd.kind === "chicken" ? null : herd);
    herd.stay = rng.range(50, 130);
    if (spot) Object.assign(herd, { x: spot.x, y: spot.y });
  }

  function joinLight(animal) {
    const { avatar } = senses;
    if (avatar?.form !== "light" || gap(animal, avatar) > 7) return false;
    if (gap(animal, avatar) < 2.4) {
      stand(animal, "graze", 1.5);
      animal.facing += clamp(angleTo(animal.facing, Math.atan2(avatar.y - animal.y, avatar.x - animal.x)), -0.6, 0.6);
      return true;
    }
    return walkTo(animal, randomSpot(() => true, { near: avatar, minR: 1.2, maxR: 2.6, tries: 6 }), topSpeed(animal) * 0.5, "walk");
  }

  function thinkPrey(animal) {
    const habits = HABITS[animal.kind];
    const herd = herds.get(animal.herd);
    animal.think = 0.3;
    const danger = dangerFor(animal);
    if (danger) return runFrom(animal, danger);
    if (animal.state === "flee") stand(animal, "graze", rng.range(0.8, 2));
    if (joinLight(animal)) return;
    const distance = gap(animal, herd);
    const crowd = crowding(animal);
    if (crowd && !animal.path.length) {
      const angle = Math.atan2(animal.y - crowd.y, animal.x - crowd.x) + rng.range(-0.8, 0.8);
      const aside = { x: animal.x + Math.cos(angle) * 0.8, y: animal.y + Math.sin(angle) * 0.8 };
      if (ground.lineClear(animal.x, animal.y, aside.x, aside.y)) return void walkTo(animal, aside, topSpeed(animal) * habits.stroll, "walk");
    }
    if (isRestTime()) {
      if (distance > habits.roam && !animal.path.length && walkTo(animal, stroll(animal, herd, habits.roam * 0.7), topSpeed(animal) * 0.45, "walk")) return;
      if (!animal.path.length) stand(animal, "sleep", 2);
      return;
    }
    if (animal.state === "sleep") stand(animal, "graze", rng.range(0, 6));
    if (animal.path.length || animal.wait > 0) return;
    const spot = stroll(animal, herd, habits.roam);
    const hurry = distance > habits.roam * 2 ? 0.6 : habits.stroll;
    if (!walkTo(animal, spot, topSpeed(animal) * hurry, "walk")) stand(animal, "graze", rng.range(1, 3));
  }

  function stroll(animal, herd, radius) {
    if (gap(animal, herd) > radius * 2) return randomSpot(() => true, { near: herd, maxR: radius, tries: 6 }) ?? herd;
    return randomSpot((spot) => ground.lineClear(animal.x, animal.y, spot.x, spot.y), { near: herd, maxR: radius, tries: 6 });
  }

  function daring(animal) {
    if (animal.kind === "bear") return 3;
    const pack = () => animals.filter((mate) => mate.herd === animal.herd && gap(mate, animal) < 14).length;
    if (animal.bold <= 0 && sim.fate && animal.hunger > 0.75) return hungryWinter() ? Math.max(2, pack()) : 2;
    return animal.bold > 0 ? Math.max(2, pack()) : 1;
  }

  function canAttack(person, animal) {
    if (person.sheltered) return false;
    if ((victims[person.id]?.bites ?? 0) >= biteLimit(person.citizen) && sim.time < victims[person.id].until) return false;
    if (companyAt(person.x, person.y, LONE_RADIUS) > daring(animal)) return false;
    if (senses.avatar && gap(senses.avatar, person) < 6) return false;
    return !fireAt(person.x, person.y);
  }

  function choosePrey(wolf) {
    let best = null;
    let bestScore = hungryWinter() ? WINTER_REACH : HUNT_REACH;
    const plenty = {};
    for (const kind of PREY) plenty[kind] = count(kind) > ANIMAL_KINDS[kind].cap * 0.35;
    for (const animal of animals) {
      if (!plenty[animal.kind] || fireAt(animal.x, animal.y)) continue;
      if (companyAt(animal.x, animal.y, 5) > 1) continue;
      const score = gap(wolf, animal) + (animal.kind === "chicken" ? 3 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = animal.id;
      }
    }
    for (const person of senses.people) {
      if (!canAttack(person, wolf)) continue;
      const score = gap(wolf, person) + (wolf.bold > 0 ? -8 : wolf.hunger > 0.9 ? 3 : sim.fate ? 4 : 8);
      if (score < bestScore) {
        bestScore = score;
        best = person.id;
      }
    }
    return best;
  }

  const locate = (id) => animals.find((animal) => animal.id === id) ?? senses.people.find((person) => person.id === id) ?? null;

  function sate(hunter) {
    for (const mate of animals) {
      if (mate.kind !== hunter.kind || mate.herd !== hunter.herd) continue;
      mate.hunger = 0;
      mate.target = null;
      if (gap(mate, hunter) < 6) stand(mate, "feed", rng.range(7, 13));
    }
    stand(hunter, "feed", rng.range(9, 14));
  }

  function tellAttack(hunter, victim) {
    const english = sim.language === "en";
    const beast = english ? { wolf: "A wolf", bear: "A bear" }[hunter.kind] : { wolf: "Un lobo", bear: "Un oso" }[hunter.kind];
    sim.remember?.(victim, english ? `${beast} attacked me.` : `${beast} me atacó.`, 0.8);
    for (const { citizen, x, y, sheltered } of senses.people) {
      if (citizen === victim || sheltered || Math.hypot(x - victim.x, y - victim.y) > 9) continue;
      sim.remember?.(citizen, english ? `I saw ${beast.toLowerCase()} attack ${victim.name}.` : `Vi a ${beast.toLowerCase()} atacar a ${victim.name}.`, 0.6);
    }
  }

  function biteCitizen(hunter, person) {
    const { citizen } = person;
    const damage = HABITS[hunter.kind].bite * rng.range(0.8, 1.2) * (sim.fate ? WILD_BITE : 1);
    const memory = victims[person.id] && sim.time < victims[person.id].until ? victims[person.id] : { bites: 0, until: 0, told: -Infinity };
    memory.bites++;
    memory.until = sim.time + VICTIM_MEMORY;
    victims[person.id] = memory;
    sim.rouse?.(citizen);
    if (sim.hurt) sim.hurt(citizen, damage, hunter.kind, hunter.kind);
    else citizen.health = clamp((citizen.health ?? 1) - damage, 0, 1);
    if (sim.time - memory.told > 12) {
      memory.told = sim.time;
      attacks.push(sim.time);
      tellAttack(hunter, citizen);
      sim.emit("attack", { kind: hunter.kind, animal: hunter.id, target: citizen.id, targetName: citizen.name });
    }
    const satisfied = memory.bites >= biteLimit(citizen) || citizen.alive === false || citizen.health <= 0;
    if (!satisfied) return;
    hunter.rest = 60;
    hunter.hunger = Math.min(hunter.hunger, 0.4);
    hunter.bold = 0;
    frighten(hunter, person.x, person.y, 5);
  }

  function pursue(animal, prey) {
    const distance = gap(animal, prey);
    const reach = 0.75;
    if (distance < reach) {
      animal.path = [];
      animal.pace = 0;
      animal.state = "hunt";
      animal.facing += clamp(angleTo(animal.facing, Math.atan2(prey.y - animal.y, prey.x - animal.x)), -0.9, 0.9);
      if (animal.wait > 0) return;
      animal.wait = HABITS[animal.kind].biteRest;
      if (prey.citizen) return biteCitizen(animal, prey);
      hurt(prey.id, 99, animal.id);
      return sate(animal);
    }
    const charging = distance < 5.5;
    if (charging && animal.breath <= 0) {
      animal.target = null;
      animal.rest = rng.range(14, 24);
      return stand(animal, "graze", 2.5);
    }
    animal.think = charging ? 0.2 : 0.7;
    const pace = topSpeed(animal) * (charging ? HABITS[animal.kind].sprint : 0.75);
    const spot = ground.isOpen(prey.x, prey.y) ? prey : ground.nearestOpen(prey.x, prey.y, { maxR: 3 });
    if (walkTo(animal, spot, pace, charging ? "hunt" : "stalk", animal.kind === "wolf" ? ground.fires : undefined)) return;
    animal.target = null;
    animal.rest = 8;
  }

  function retreat(animal, danger, seconds) {
    animal.target = null;
    animal.rest = Math.max(animal.rest, 25);
    frighten(animal, danger.x, danger.y, seconds);
    bolt(animal, danger);
  }

  function crowdNear(animal, amount, radius = LONE_RADIUS) {
    if (companyAt(animal.x, animal.y, radius) < amount) return null;
    return senses.people.reduce((best, person) => (!person.sheltered && (!best || gap(animal, person) < gap(animal, best)) ? person : best), null);
  }

  function thinkWolf(wolf) {
    wolf.think = 0.4;
    if (wolf.scare > 0) return bolt(wolf, { x: wolf.scareX, y: wolf.scareY });
    const fire = fireAt(wolf.x, wolf.y);
    if (fire) return retreat(wolf, fire, 1.5);
    const wary = wolf.bold <= 0 && (!isWolfTime() || isWounded(wolf));
    const crowd = wary ? crowdNear(wolf, 1, 7) : crowdNear(wolf, daring(wolf) + 1);
    if (crowd) return retreat(wolf, crowd, wary ? 5 : 3);
    if (senses.avatar && gap(senses.avatar, wolf) < (senses.avatar.form === "human" ? 3.5 : 8)) return retreat(wolf, senses.avatar, 2);
    if (wolf.state === "flee") stand(wolf, "graze", 0.6);
    if (wolf.state === "feed" && wolf.wait > 0) return;

    if (wary) {
      wolf.target = null;
      if (wolf.path.length) return;
      const home = wolfDen();
      if (!home) return stand(wolf, "sleep", 3);
      if (gap(wolf, home) < 3.5) return stand(wolf, "sleep", 3);
      if (!walkTo(wolf, randomSpot(() => true, { near: home, maxR: 2, tries: 8 }) ?? home, topSpeed(wolf) * 0.55, "walk", ground.fires)) stand(wolf, "sleep", 5);
      return;
    }

    if (wolf.target) {
      const prey = locate(wolf.target);
      const stillGood = prey && gap(wolf, prey) < 28 && (prey.citizen ? canAttack(prey, wolf) : !fireAt(prey.x, prey.y));
      if (stillGood) return pursue(wolf, prey);
      wolf.target = null;
      wolf.rest = Math.max(wolf.rest, 4);
    }
    if (wolf.hunger > 0.5 && wolf.rest <= 0) {
      const mate = animals.find((other) => other.herd === wolf.herd && other.target && other !== wolf);
      wolf.target = mate && locate(mate.target) ? mate.target : choosePrey(wolf);
      if (wolf.target) return pursue(wolf, locate(wolf.target));
    }
    if (wolf.path.length || wolf.wait > 0) return;
    if (rng.chance(0.12)) return stand(wolf, "howl", 4);
    if (rng.chance(0.4)) return stand(wolf, "graze", rng.range(1.5, 4));
    const range = wolf.hunger > 0.5 ? 15 : 9;
    const spot = randomSpot((place) => !fireAt(place.x, place.y, 2) && !ground.placeWithin(place.x, place.y, 3), { near: wolf.hunger > 0.5 ? wolf : wolfDen() ?? wolf, minR: 3, maxR: range, tries: 8 });
    if (!walkTo(wolf, spot, topSpeed(wolf) * HABITS.wolf.stroll, "walk", ground.fires)) stand(wolf, "graze", 2);
  }

  function thinkBear(bear) {
    bear.think = 0.4;
    if (bear.scare > 0) return bolt(bear, { x: bear.scareX, y: bear.scareY });
    const fire = fireAt(bear.x, bear.y);
    if (fire) return retreat(bear, fire, 1.5);
    const crowd = crowdNear(bear, 5);
    if (crowd) return retreat(bear, crowd, 3);
    if (senses.avatar?.form === "giant" && gap(senses.avatar, bear) < 8) return retreat(bear, senses.avatar, 2);
    if (bear.state === "flee") stand(bear, "graze", 1);

    if (bear.leaving !== null && sim.time >= bear.leaving && !bear.target) {
      bear.leaving = Infinity;
      if (walkTo(bear, edgeSpot(), topSpeed(bear) * 0.5, "walk", ground.fires)) bear.exit = true;
    }
    if (bear.exit) {
      if (!bear.path.length) bear.gone = true;
      return;
    }
    if (bear.target) {
      const prey = locate(bear.target);
      if (prey && gap(bear, prey) < 8 && canAttack(prey, bear)) return pursue(bear, prey);
      bear.target = null;
      bear.rest = Math.max(bear.rest, 10);
    }
    if (bear.rest <= 0) {
      const intruder = senses.people.find((person) => gap(bear, person) < (bear.bold > 0 ? 12 : sim.fate ? 4.8 : 3.4) && canAttack(person, bear));
      if (intruder) {
        bear.target = intruder.id;
        return pursue(bear, intruder);
      }
    }
    if (bear.path.length || bear.wait > 0) return;
    if (isRestTime()) return stand(bear, "sleep", 4);
    if (rng.chance(0.55)) return stand(bear, "graze", rng.range(4, 10));
    const spot = randomSpot((place) => !ground.placeWithin(place.x, place.y, 5), { near: bear, minR: 3, maxR: 9, tries: 8 });
    if (!walkTo(bear, spot, topSpeed(bear) * HABITS.bear.stroll, "walk", ground.fires)) stand(bear, "graze", 3);
  }

  function escape(animal, dt) {
    const shore = ground.nearestOpen(animal.x, animal.y, { anyRegion: true, maxR: ground.size });
    if (!shore) return;
    const distance = gap(animal, shore) || 1;
    const step = Math.min(distance, Math.max(1.6, topSpeed(animal)) * dt);
    animal.vx = ((shore.x - animal.x) / distance) * (step / dt);
    animal.vy = ((shore.y - animal.y) / distance) * (step / dt);
    animal.x += animal.vx * dt;
    animal.y += animal.vy * dt;
    animal.path = [];
    animal.state = "flee";
    turn(animal, dt);
  }

  function turn(animal, dt) {
    if (Math.hypot(animal.vx, animal.vy) < 0.06) return;
    const difference = angleTo(animal.facing, Math.atan2(animal.vy, animal.vx));
    animal.facing = angleTo(0, animal.facing + clamp(difference, -TURN_RATE * dt, TURN_RATE * dt));
  }

  function move(animal, dt) {
    if (!ground.isOpen(animal.x, animal.y)) return escape(animal, dt);
    let wantX = 0;
    let wantY = 0;
    const point = animal.path[0];
    if (point) {
      const distance = gap(animal, point);
      const last = animal.path.length === 1;
      if (distance < (last ? 0.12 : 0.3)) {
        animal.path.shift();
        if (!animal.path.length) arriveAtSpot(animal);
      } else {
        const pace = last && animal.state === "walk" ? Math.min(animal.pace, 0.15 + distance * 1.6) : animal.pace;
        wantX = ((point.x - animal.x) / distance) * pace;
        wantY = ((point.y - animal.y) / distance) * pace;
      }
    }
    const grip = 1 - Math.exp(-dt * 8);
    animal.vx += (wantX - animal.vx) * grip;
    animal.vy += (wantY - animal.vy) * grip;
    if (Math.abs(animal.vx) + Math.abs(animal.vy) < 0.01) {
      animal.vx = 0;
      animal.vy = 0;
      return;
    }
    slide(animal, dt);
    turn(animal, dt);
  }

  function slide(animal, dt) {
    const cramped = !ground.fits(animal.x, animal.y);
    const allowed = cramped ? ground.isOpen : ground.fits;
    const nextX = animal.x + animal.vx * dt;
    const nextY = animal.y + animal.vy * dt;
    if (allowed(nextX, nextY)) {
      animal.x = nextX;
      animal.y = nextY;
      animal.blocked = 0;
      return;
    }
    if (allowed(nextX, animal.y)) {
      animal.x = nextX;
      animal.vy = 0;
    } else if (allowed(animal.x, nextY)) {
      animal.y = nextY;
      animal.vx = 0;
    } else {
      animal.vx = 0;
      animal.vy = 0;
    }
    animal.blocked += dt;
    if (animal.blocked < 0.7) return;
    animal.blocked = 0;
    animal.path = [];
    animal.think = 0;
    if (animal.state === "walk") stand(animal, "graze", 0.5);
  }

  function arriveAtSpot(animal) {
    if (animal.state !== "walk") return;
    animal.state = "graze";
    animal.wait = PREY.includes(animal.kind) ? rng.range(3, 11) : rng.range(1, 4);
  }

  const thinkers = { wolf: thinkWolf, bear: thinkBear };

  function live(animal, dt) {
    animal.think -= dt;
    animal.wait = Math.max(0, animal.wait - dt);
    animal.rest = Math.max(0, animal.rest - dt);
    animal.scare = Math.max(0, animal.scare - dt);
    animal.bold = Math.max(0, animal.bold - dt);
    animal.size = Math.min(1, animal.size + (dt / DAY_SECONDS) * 0.5);
    animal.hp = Math.min(ANIMAL_KINDS[animal.kind].hp, animal.hp + (dt / DAY_SECONDS) * ANIMAL_KINDS[animal.kind].hp);
    animal.hunger = Math.min(1, animal.hunger + (dt / DAY_SECONDS) * 0.9);
    const effort = animal.state === "hunt" ? 1 : animal.state === "flee" ? (HABITS[animal.kind].escape ? 0.3 : 1) : -0.4;
    animal.breath = clamp(animal.breath - effort * dt, 0, HABITS[animal.kind].breath);
    if (animal.think <= 0) (thinkers[animal.kind] ?? thinkPrey)(animal);
    move(animal, dt);
  }

  function tendHerds(dt) {
    for (const herd of herds.values()) {
      if (!PREY.includes(herd.kind)) continue;
      if (!isRestTime()) herd.stay -= dt;
      if (herd.stay <= 0 || !ground.isOpen(herd.x, herd.y)) moveHerd(herd);
    }
  }

  function breed(dt) {
    const season = sim.climate?.season ?? "spring";
    for (const kind of Object.keys(ANIMAL_KINDS)) {
      if (extinct[kind] || kind === "bear") continue;
      const members = animals.filter((animal) => animal.kind === kind);
      const cap = ANIMAL_KINDS[kind].cap;
      const scarce = members.length < (PREY.includes(kind) ? 3 : 1);
      absent[kind] = scarce ? (absent[kind] ?? 0) + dt : 0;
      if (absent[kind] >= RETURN_AFTER) arrive(kind);
      if (!members.length) continue;
      if (members.length >= cap) continue;
      const law = sim.society?.hasLaw;
      const peace = law && kind !== "chicken" && kind !== "wolf" && (law("ban_hunting") || law("protect_forest")) ? 1.6 : 1;
      const starving = kind === "wolf" && count("sheep") + count("deer") < 5 ? 0.2 : 1;
      births[kind] = (births[kind] ?? 0) + (Math.max(2, members.length) * HABITS[kind].births * SEASON_BIRTHS[season] * peace * starving * (1 - (members.length / cap) ** 2) * dt) / DAY_SECONDS;
      if (births[kind] < 1) continue;
      births[kind] = 0;
      const mother = rng.pick(members);
      addAnimal(kind, { x: mother.x, y: mother.y }, splitHerd(mother), { size: 0.45 });
    }
  }

  function splitHerd(mother) {
    const herd = herds.get(mother.herd);
    const members = animals.filter((animal) => animal.herd === herd.id);
    if (members.length < HERD_LIMIT || mother.kind === "wolf") return herd;
    const branch = createHerd(mother.kind, mother);
    for (const animal of members.slice(members.length / 2)) animal.herd = branch.id;
    moveHerd(branch);
    return branch;
  }

  function considerBear(dt) {
    bearRoll -= dt;
    if (bearRoll > 0) return;
    bearRoll = DAY_SECONDS;
    if (extinct.bear || count("bear") || sim.climate?.season === "winter") return;
    if (rng.chance(BEAR_VISITS_PER_DAY)) arrive("bear");
  }

  function growFish(dt) {
    if (extinct.fish || fishStock >= FISH_MAX) return;
    const pace = sim.climate?.season === "winter" ? 0.4 : 1;
    const perDay = FISH_INFLOW_PER_DAY + FISH_GROWTH_PER_DAY * fishStock * (1 - fishStock / FISH_MAX);
    setFish(fishStock + (perDay * pace * dt) / DAY_SECONDS);
  }

  function step(dt) {
    ground.tick(dt);
    senses.wait -= dt;
    if (senses.wait <= 0) sense();
    tendHerds(dt);
    for (const animal of [...animals]) if (animals.includes(animal)) live(animal, dt);
    for (const animal of animals.filter((entry) => entry.gone)) remove(animal.id);
    breed(dt);
    considerBear(dt);
    growFish(dt);
  }

  function update(dt) {
    if (!(dt > 0)) return;
    const steps = Math.ceil(dt / 0.2 - 1e-9);
    for (let i = 0; i < steps; i++) step(dt / steps);
    if (attacks.length && sim.time - attacks[0] > DAY_SECONDS * 4) attacks = attacks.filter((time) => sim.time - time <= DAY_SECONDS * 4);
  }

  function game() {
    const left = {};
    for (const kind of PREY) left[kind] = count(kind) - Math.ceil(ANIMAL_KINDS[kind].cap * 0.3);
    return animals.filter((animal) => left[animal.kind] > 0 && animal.size > 0.7);
  }

  const recentAttacks = (days = 1) => attacks.filter((time) => sim.time - time <= days * DAY_SECONDS).length;
  const round = (value) => Math.round(value * 100) / 100;
  const publicAnimal = ({ id, kind, x, y, facing, hp, state, size }) => ({ id, kind, x: round(x), y: round(y), facing: round(facing), hp, state, size: round(size) });

  function populations() {
    const totals = { fish: Math.floor(fishStock) };
    for (const kind of Object.keys(ANIMAL_KINDS)) totals[kind] = count(kind);
    return totals;
  }

  function snapshot() {
    return { animals: animals.map(publicAnimal), fish: Math.floor(fishStock), extinct: Object.keys(extinct).filter((kind) => extinct[kind]) };
  }

  function serialize() {
    return JSON.parse(JSON.stringify({
      animals: animals.map((animal) => ({ ...animal, leaving: animal.leaving === Infinity ? 0 : animal.leaving, exit: false })),
      herds: [...herds.values()], fish: fishStock, extinct, absent, births, victims, attacks, sequence, den, bearRoll, rng: rng.state(),
    }));
  }

  function hydrate(saved) {
    if (!saved) return;
    const data = JSON.parse(JSON.stringify(saved));
    animals.length = 0;
    herds.clear();
    for (const store of [extinct, absent, births, victims]) for (const key of Object.keys(store)) delete store[key];
    Object.assign(extinct, data.extinct);
    Object.assign(absent, data.absent);
    Object.assign(births, data.births);
    Object.assign(victims, data.victims);
    for (const memory of Object.values(victims)) memory.told ??= -Infinity;
    sequence = data.sequence ?? 0;
    for (const herd of data.herds ?? []) herds.set(herd.id, herd);
    for (const animal of data.animals ?? []) if (Object.hasOwn(ANIMAL_KINDS, animal.kind) && herds.has(animal.herd)) animals.push(animal);
    attacks = data.attacks ?? [];
    den = data.den ?? null;
    bearRoll = data.bearRoll ?? bearRoll;
    if (data.rng !== undefined) rng.restore(data.rng);
    setFish(data.fish ?? FISH_START);
    ground.refresh();
    senses.wait = 0;
  }

  ground.refresh();
  den = habitatSpot("wolf");
  for (const kind of Object.keys(ANIMAL_KINDS)) {
    if (!HABITS[kind].start) continue;
    const spot = kind === "wolf" ? den : habitatSpot(kind);
    if (!spot) continue;
    const herd = createHerd(kind, spot);
    for (let i = 0; i < HABITS[kind].start; i++) addAnimal(kind, randomSpot(() => true, { near: spot, maxR: 2.5, tries: 12 }) ?? spot, herd);
  }

  return {
    animals,
    get fish() {
      return Math.floor(fishStock);
    },
    set fish(value) {
      if (value > 0) extinct.fish = false;
      setFish(value);
    },
    get fishRevision() {
      return fishRevision;
    },
    takeFish,
    fishAbundance: () => fishStock / FISH_MAX,
    spawn, remove, get: (id) => animals.find((animal) => animal.id === id) ?? null,
    nearest, nearestThreat, game, hurt, scare, setExtinct, isExtinct: (kind) => Boolean(extinct[kind]), populations, recentAttacks,
    update, serialize, hydrate, snapshot,
  };
}
