import { DAY_SECONDS, SEASONS, SEASON_DAYS, WEATHERS } from "../../shared/content.js";
import { createRng, hashSeed } from "../../shared/rng.js";

const HOUR_SECONDS = DAY_SECONDS / 24;
const DAYLIGHT = {
  spring: { dawn: 6, dusk: 19.5 },
  summer: { dawn: 5, dusk: 21 },
  autumn: { dawn: 6.5, dusk: 18.8 },
  winter: { dawn: 7.5, dusk: 17.5 },
};
const TWILIGHT_HOURS = 1.4;
const NIGHT_LIGHT = 0.06;
const SEASON_WARMTH = { spring: 13, summer: 25, autumn: 12, winter: -2 };
const SEASON_GROWTH = { spring: 1.25, summer: 1.1, autumn: 0.8, winter: 0.35 };
const WEATHER_WARMTH = { clear: 1.5, cloudy: -1, rain: -3.5, storm: -5, snow: -5, fog: -1.5 };
const WEATHER_GROWTH = { clear: 1, cloudy: 0.95, rain: 1.3, storm: 1.1, snow: 0.55, fog: 0.95 };
const WEATHER_LIGHT = { clear: 1, cloudy: 0.86, rain: 0.72, storm: 0.52, snow: 0.82, fog: 0.75 };
const WEATHER_MOISTURE_PER_DAY = { clear: -0.45, cloudy: -0.12, rain: 2.4, storm: 4, snow: 0.8, fog: 0.15 };
const WEATHER_HOURS = { clear: [6, 16], cloudy: [3, 8], rain: [2, 7], storm: [1, 3], snow: [3, 10], fog: [2, 4] };

const NEXT_WEATHER = {
  spring: {
    clear: { clear: 3, cloudy: 5, fog: 1 },
    cloudy: { clear: 4, rain: 5, fog: 0.5 },
    rain: { cloudy: 5, clear: 2, storm: 1.2, fog: 1 },
    storm: { rain: 5, cloudy: 2 },
    snow: { cloudy: 1 },
    fog: { clear: 3, cloudy: 2 },
  },
  summer: {
    clear: { clear: 6, cloudy: 3 },
    cloudy: { clear: 5, rain: 2, storm: 1.5 },
    rain: { clear: 3, storm: 2, cloudy: 2 },
    storm: { rain: 2, clear: 3, cloudy: 1 },
    snow: { cloudy: 1 },
    fog: { clear: 1 },
  },
  autumn: {
    clear: { cloudy: 5, fog: 2.5, clear: 1.5 },
    cloudy: { rain: 6, clear: 2.5, fog: 1.5 },
    rain: { cloudy: 5, storm: 1.2, fog: 1.5, clear: 1 },
    storm: { rain: 5, cloudy: 2 },
    snow: { cloudy: 1 },
    fog: { cloudy: 3, clear: 2 },
  },
  winter: {
    clear: { cloudy: 5, clear: 2, fog: 1 },
    cloudy: { snow: 5, clear: 3, fog: 1 },
    rain: { cloudy: 1 },
    storm: { snow: 1, cloudy: 1 },
    snow: { cloudy: 4, clear: 2, snow: 1 },
    fog: { clear: 2, cloudy: 2 },
  },
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const smoothstep = (value) => {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
};

export function createClimate(sim) {
  const rng = createRng(hashSeed(`${sim.world?.seed ?? sim.seed ?? 1}:climate`));
  const say = (es, en) => (sim.language === "en" ? en : es);
  let weather = "clear";
  let weatherLeft = 0;
  let commanded = false;
  let seasonIndex = 0;
  let seasonDay = sim.day ?? 1;
  let warmthOfDay = rng.range(-2, 2);
  let lastDay = sim.day ?? 1;
  let moisture = 0.6;
  let snowCover = 0;
  let temperature = SEASON_WARMTH.spring;
  let revision = 0;

  const season = () => SEASONS[seasonIndex];

  function stayHours(kind) {
    const [min, max] = WEATHER_HOURS[kind];
    return rng.range(min, max);
  }

  function changeWeather(next, seconds) {
    const changed = next !== weather;
    weather = next;
    weatherLeft = seconds;
    revision++;
    if (changed) sim.emit("weather", { weather });
  }

  function rollWeather() {
    const thirst = moisture < 0.15 ? 2.5 : 1;
    const options = Object.entries(NEXT_WEATHER[season()][weather]).map(([kind, weight]) => [kind, kind === "rain" || kind === "storm" || kind === "cloudy" ? weight * thirst : weight]);
    let roll = rng.next() * options.reduce((sum, [, weight]) => sum + weight, 0);
    let next = options[options.length - 1][0];
    for (const [kind, weight] of options) {
      roll -= weight;
      if (roll < 0) {
        next = kind;
        break;
      }
    }
    commanded = false;
    changeWeather(next, stayHours(next) * HOUR_SECONDS);
  }

  function targetTemperature() {
    const share = clamp((sim.day - seasonDay + sim.hour / 24) / SEASON_DAYS, 0, 1);
    const upcoming = SEASONS[(seasonIndex + 1) % SEASONS.length];
    const drift = Math.max(0, share - 0.6) * 0.6;
    const base = SEASON_WARMTH[season()] * (1 - drift) + SEASON_WARMTH[upcoming] * drift;
    const daily = Math.cos(((sim.hour - 15) / 24) * Math.PI * 2) * 5;
    const felt = base + daily + warmthOfDay + WEATHER_WARMTH[weather];
    return weather === "snow" ? Math.min(felt, 0) : felt;
  }

  function light() {
    const { dawn, dusk } = DAYLIGHT[season()];
    const half = TWILIGHT_HOURS / 2;
    const rising = smoothstep((sim.hour - dawn + half) / TWILIGHT_HOURS);
    const setting = 1 - smoothstep((sim.hour - dusk + half) / TWILIGHT_HOURS);
    const sun = Math.min(rising, setting);
    return NIGHT_LIGHT + (1 - NIGHT_LIGHT) * sun * WEATHER_LIGHT[weather];
  }

  function growth() {
    return SEASON_GROWTH[season()] * WEATHER_GROWTH[weather] * (0.65 + 0.6 * moisture);
  }

  function setWeather(next, hours = 6) {
    if (!WEATHERS.includes(next)) return { ok: false, reason: say(`No existe el clima «${next}».`, `There is no weather called "${next}".`) };
    const asked = Number(hours);
    const lasting = clamp(Number.isFinite(asked) && asked > 0 ? asked : 6, 0.25, 240);
    commanded = true;
    changeWeather(next, lasting * HOUR_SECONDS);
    return { ok: true, weather: next, hours: lasting };
  }

  function setHour(hour) {
    const asked = Number(hour);
    if (!Number.isFinite(asked)) return { ok: false, reason: say("Esa hora no existe.", "That hour does not exist.") };
    const wanted = ((asked % 24) + 24) % 24;
    const now = ((sim.time % DAY_SECONDS) / DAY_SECONDS) * 24;
    const ahead = (wanted - now + 24) % 24;
    if (ahead > 1e-6 && ahead < 24 - 1e-6) sim.time = Math.floor(sim.time / DAY_SECONDS) * DAY_SECONDS + (wanted + (wanted < now ? 24 : 0)) * HOUR_SECONDS;
    revision++;
    return { ok: true, hour: wanted };
  }

  function setSeason(next) {
    const index = SEASONS.indexOf(next);
    if (index < 0) return { ok: false, reason: say(`No existe la estación «${next}».`, `There is no season called "${next}".`) };
    const changed = index !== seasonIndex;
    seasonIndex = index;
    seasonDay = sim.day;
    temperature = targetTemperature();
    revision++;
    if (changed) sim.emit("season", { season: next });
    if (changed && weather === "snow" && next !== "winter") {
      commanded = false;
      changeWeather("clear", 5 * HOUR_SECONDS);
    }
    if (!commanded) weatherLeft = Math.min(weatherLeft, HOUR_SECONDS);
    return { ok: true, season: next };
  }

  function update(dt) {
    if (sim.day !== lastDay) {
      lastDay = sim.day;
      warmthOfDay = rng.range(-2.5, 2.5);
    }
    while (sim.day - seasonDay >= SEASON_DAYS) {
      seasonDay += SEASON_DAYS;
      seasonIndex = (seasonIndex + 1) % SEASONS.length;
      revision++;
      sim.emit("season", { season: season() });
    }
    weatherLeft -= dt;
    if (weatherLeft <= 0) rollWeather();
    temperature += (targetTemperature() - temperature) * (1 - Math.exp(-dt / HOUR_SECONDS));
    moisture = clamp(moisture + (WEATHER_MOISTURE_PER_DAY[weather] * (weather === "clear" && season() === "summer" ? 1.6 : 1) * dt) / DAY_SECONDS, 0, 1);
    const settling = weather === "snow" ? 6 : temperature > 1 ? -0.35 * temperature : -0.1;
    snowCover = clamp(snowCover + (settling * dt) / DAY_SECONDS, 0, 1);
  }

  function snapshot() {
    return {
      weather,
      season: season(),
      temperature: Math.round(temperature * 10) / 10,
      moisture: Math.round(moisture * 100) / 100,
      snowCover: Math.round(snowCover * 100) / 100,
      hoursLeft: Math.round((weatherLeft / HOUR_SECONDS) * 10) / 10,
      commanded,
      dawn: DAYLIGHT[season()].dawn,
      dusk: DAYLIGHT[season()].dusk,
    };
  }

  function serialize() {
    return { weather, weatherLeft, commanded, seasonIndex, seasonDay, warmthOfDay, lastDay, moisture, snowCover, temperature, rng: rng.state() };
  }

  function hydrate(saved) {
    if (!saved) return;
    if (WEATHERS.includes(saved.weather)) weather = saved.weather;
    weatherLeft = saved.weatherLeft ?? 0;
    commanded = Boolean(saved.commanded);
    seasonIndex = saved.seasonIndex ?? 0;
    seasonDay = saved.seasonDay ?? sim.day;
    warmthOfDay = saved.warmthOfDay ?? 0;
    lastDay = saved.lastDay ?? sim.day;
    moisture = saved.moisture ?? 0.6;
    snowCover = saved.snowCover ?? 0;
    temperature = saved.temperature ?? SEASON_WARMTH[season()];
    if (saved.rng !== undefined) rng.restore(saved.rng);
    revision++;
  }

  weatherLeft = stayHours("clear") * HOUR_SECONDS;

  return {
    get weather() {
      return weather;
    },
    get season() {
      return season();
    },
    get temperature() {
      return temperature;
    },
    get moisture() {
      return moisture;
    },
    get snowCover() {
      return snowCover;
    },
    get revision() {
      return revision;
    },
    isDark: () => {
      const { dawn, dusk } = DAYLIGHT[season()];
      return sim.hour < dawn || sim.hour >= dusk;
    },
    setWeather, setHour, setSeason, update, light, growth, serialize, hydrate, snapshot,
  };
}
