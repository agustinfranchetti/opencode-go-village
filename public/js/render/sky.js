import { BackSide, Color, DirectionalLight, Fog, HemisphereLight, Mesh, ShaderMaterial, SphereGeometry, Vector3 } from "three";
import { SEASONS } from "/shared/content.js";
import { atmosphere, env, envGlsl } from "./env.js";
import { clamp, damp, smoothstep } from "./noise.js";

const HOURS = {
  night: { zenith: "#0c1a40", horizon: "#2c4a78", fog: "#20375c", hemiSky: "#6f8fd6", hemiGround: "#2c3a4c", hemi: 1.25 },
  dusk: { zenith: "#4467b8", horizon: "#ffae62", fog: "#eda878", hemiSky: "#c3b2cf", hemiGround: "#a8703f", hemi: 1.6 },
  day: { zenith: "#2a72c4", horizon: "#c6e0ec", fog: "#a9d0e6", hemiSky: "#b4d3f2", hemiGround: "#857a4e", hemi: 1.45 },
};

const WEATHER = {
  clear: { cover: 0.12, gloom: 0, fog: 0.0042, falloff: 0.1, wet: 0, wind: 0.35 },
  cloudy: { cover: 0.62, gloom: 0.38, fog: 0.0055, falloff: 0.09, wet: 0, wind: 0.5 },
  rain: { cover: 0.9, gloom: 0.66, fog: 0.012, falloff: 0.05, wet: 1, wind: 0.7 },
  storm: { cover: 1, gloom: 0.85, fog: 0.015, falloff: 0.045, wet: 1, wind: 1.25 },
  snow: { cover: 0.8, gloom: 0.4, fog: 0.014, falloff: 0.05, wet: 0, wind: 0.4 },
  fog: { cover: 0.7, gloom: 0.4, fog: 0.05, falloff: 0.16, wet: 0.25, wind: 0.12 },
};

const palettes = Object.fromEntries(
  Object.entries(HOURS).map(([name, p]) => [name, { ...p, ...Object.fromEntries(["zenith", "horizon", "fog", "hemiSky", "hemiGround"].map((k) => [k, new Color(p[k])])) }]),
);

const vertexShader = `
varying vec3 vRay;
void main() {
  vRay = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position = p.xyww;
}
`;

const fragmentShader = `
${envGlsl}
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uFogTint;
uniform vec3 uOrb;
uniform vec3 uMoon;
uniform vec3 uOrbColor;
uniform vec4 uMood;
varying vec3 vRay;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float ridge(float a, float scale, float seed) {
  return texture2D(uNoise, vec2(a * scale, seed)).r * 0.7 + texture2D(uNoise, vec2(a * scale * 4.0, seed + 0.31)).g * 0.3;
}

void main() {
  vec3 ray = normalize(vRay);
  float h = ray.y;
  float up = max(h, 0.0);
  vec3 color = mix(uHorizon, uZenith, 1.0 - exp(-up * 3.4));
  color = mix(uFogTint, color, smoothstep(-0.02, 0.17, h));
  float toward = max(dot(ray, uOrb), 0.0);
  float day = uMood.x;
  color += uOrbColor * (pow(toward, 5.0) * 0.16 + pow(toward, 40.0) * 0.3) * uMood.z;
  color += uOrbColor * smoothstep(0.99935, 0.9997, toward) * 9.0 * uMood.z;

  float night = uNight * (1.0 - uMood.y * 0.85);
  if (night > 0.01 && h > 0.0) {
    vec3 cell = ray * 130.0;
    vec3 id = floor(cell);
    float seed = hash(id);
    float d = length(fract(cell) - 0.5 - (vec3(hash(id + 3.1), hash(id + 7.7), hash(id + 1.9)) - 0.5) * 0.5);
    float star = smoothstep(0.16, 0.0, d) * step(0.965, seed) * (0.55 + 0.45 * sin(uTime * (1.0 + seed * 3.0) + seed * 90.0));
    vec3 lean = normalize(vec3(0.35, 0.5, -0.8));
    float band = exp(-pow(dot(ray, lean) * 3.2, 2.0));
    float milk = band * texture2D(uNoise, ray.xz * 0.35 + ray.y * 0.2).r;
    color += (vec3(0.85, 0.92, 1.1) * star * 2.4 + vec3(0.20, 0.24, 0.42) * milk * milk * 0.8) * night * smoothstep(0.0, 0.2, h);
    float face = dot(ray, uMoon);
    float disc = smoothstep(0.99905, 0.9992, face);
    vec3 side = normalize(cross(uMoon, vec3(0.0, 1.0, 0.0)));
    float bite = smoothstep(0.99905, 0.9994, dot(ray, normalize(uMoon + side * 0.016)));
    float crater = 0.75 + 0.35 * texture2D(uNoise, vec2(dot(ray, side), ray.y) * 5.0).g;
    color += vec3(1.0, 0.96, 0.86) * (disc * crater * (1.0 - bite * 0.86) * 2.8 + pow(max(face, 0.0), 300.0) * 0.35 + pow(max(face, 0.0), 22.0) * 0.07) * night;
  }

  if (h > 0.005) {
    vec2 q = ray.xz / (h + 0.13) * 0.055 + uWind.xy * uTime * 0.0011;
    float body = texture2D(uNoise, q).r * 0.62 + texture2D(uNoise, q * 2.7 + 0.2).r * 0.28 + texture2D(uNoise, q * 7.0).g * 0.12;
    float lit = texture2D(uNoise, q + uOrb.xz * 0.022).r * 0.62 + texture2D(uNoise, q * 2.7 + 0.2 + uOrb.xz * 0.03).r * 0.28;
    float edge = 0.66 - uMood.y * 0.42;
    float cloud = smoothstep(edge, edge + 0.2, body) * smoothstep(0.01, 0.16, h);
    float shade = clamp(0.62 + (body - lit) * 2.4, 0.0, 1.0);
    vec3 bright = mix(uHorizon * 1.05, vec3(1.0), 0.45 * day) * (0.35 + 0.8 * day) + uOrbColor * uMood.z * 0.12 * (0.4 + pow(toward, 3.0) * 2.5);
    vec3 dim = mix(uZenith, uHorizon, 0.5) * (0.75 - uMood.y * 0.25);
    color = mix(color, mix(dim, bright, shade), cloud * 0.93);
  }

  float a = atan(ray.z, ray.x) / 6.2831853;
  for (int i = 0; i < 3; i++) {
    float layer = float(i);
    float tall = (0.115 - layer * 0.03) * smoothstep(0.28, 0.75, ridge(a, 2.0 + layer, 0.13 + layer * 0.27)) + 0.004;
    float mask = smoothstep(tall, tall - 0.0025, h) * step(-0.02, h);
    vec3 peak = mix(uFogTint, uZenith * 0.42, 0.22 + layer * 0.1);
    float crest = texture2D(uNoise, vec2(a * 26.0 + layer, h * 5.0)).g;
    float cap = smoothstep(0.052, 0.085, h + (crest - 0.5) * 0.045) * smoothstep(0.35, 0.6, crest + (h - tall) * 4.0 + 0.25);
    peak = mix(peak, mix(uFogTint, vec3(0.95), 0.5 * day) * (0.12 + 0.88 * day + 0.25 * uMood.z), cap * 0.4 * smoothstep(0.1, 0.5, day));
    color = mix(color, mix(uFogTint, peak, smoothstep(-0.01, 0.06, h) * 0.8 + 0.1), mask * (1.0 - uMood.w));
  }
  gl_FragColor = vec4(color, 1.0);
}
`;

export function createSky(scene) {
  const uniforms = {
    ...env,
    uZenith: { value: new Color() },
    uHorizon: { value: new Color() },
    uFogTint: { value: new Color() },
    uOrb: { value: new Vector3(0, 1, 0) },
    uMoon: { value: new Vector3(0, 1, 0) },
    uOrbColor: { value: new Color() },
    uMood: { value: { x: 1, y: 0, z: 1, w: 0 } },
  };
  const dome = new Mesh(new SphereGeometry(1, 32, 20), new ShaderMaterial({ vertexShader, fragmentShader, uniforms, side: BackSide, depthWrite: false, depthTest: true }));
  dome.frustumCulled = false;
  dome.renderOrder = -1;
  scene.add(dome);

  const sun = new DirectionalLight("#ffffff", 3);
  sun.castShadow = true;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 190;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.035;
  sun.shadow.radius = 2.2;
  scene.add(sun, sun.target);
  const hemisphere = new HemisphereLight("#ffffff", "#888888", 1);
  scene.add(hemisphere);
  scene.fog = new Fog("#ffffff", 40, 900);

  const mood = { ...WEATHER.clear };
  const tone = { zenith: new Color(), horizon: new Color(), fog: new Color(), hemiSky: new Color(), hemiGround: new Color(), hemi: 1 };
  const grey = new Color();
  const right = new Vector3();
  const upward = new Vector3();
  const forward = new Vector3();
  const anchor = new Vector3();
  const warm = new Color("#ff9440");
  const slant = new Vector3();
  const noon = new Color("#fff0d2");
  const moonlight = new Color("#86a6ff");
  const state = { night: 0, light: 1, gloom: 0, golden: 0, wind: 0.3, sunHeight: 1, lightning: 0, snow: 0, wet: 0, shadow: { right, upward, x: 0, y: 0, span: 20 } };
  let fresh = true;

  const mix = (elevation) => {
    const day = smoothstep(0.08, 0.33, elevation);
    const night = 1 - smoothstep(-0.26, 0.0, elevation);
    const dusk = 1 - day - night;
    for (const key of ["zenith", "horizon", "fog", "hemiSky", "hemiGround"]) {
      tone[key].setRGB(0, 0, 0);
      for (const [name, w] of [["day", day], ["night", night], ["dusk", dusk]]) {
        tone[key].r += palettes[name][key].r * w;
        tone[key].g += palettes[name][key].g * w;
        tone[key].b += palettes[name][key].b * w;
      }
    }
    tone.hemi = palettes.day.hemi * day + palettes.night.hemi * night + palettes.dusk.hemi * dusk;
    return { day, night, dusk };
  };

  return {
    state,
    sun,
    dome,
    flash() {
      state.lightning = 1;
    },
    setShadow(size) {
      sun.castShadow = size > 0;
      if (!size) return;
      sun.shadow.mapSize.set(size, size);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    },
    update(dt, { hour, season, weather, focus, span }) {
      const goal = WEATHER[weather] ?? WEATHER.clear;
      const rate = fresh ? 1e6 : 0.7;
      for (const key of Object.keys(mood)) mood[key] = damp(mood[key], goal[key], rate, dt);
      const angle = ((hour - 6) / 12) * Math.PI;
      const tilt = { spring: 0.55, summer: 0.38, autumn: 0.65, winter: 0.95 }[season] ?? 0.5;
      const elevation = Math.sin(angle);
      const { day, night, dusk } = mix(elevation);
      state.sunHeight = elevation;
      state.night = night;
      state.light = clamp(day + dusk * 0.5);
      state.gloom = mood.gloom;
      state.wind = mood.wind;

      const orb = uniforms.uOrb.value.set(Math.cos(angle), elevation, tilt).normalize();
      const moon = uniforms.uMoon.value.set(-Math.cos(angle) * 0.9, -elevation * 0.8, 0.62).normalize();
      const sunUp = smoothstep(-0.02, 0.1, elevation);
      const golden = sunUp * (1 - smoothstep(0.12, 0.62, elevation));
      state.golden = golden;
      const moonUp = smoothstep(0.02, 0.25, -elevation);
      const bySun = elevation > -0.01;
      const direction = bySun ? orb : moon;
      const clear = 1 - mood.gloom;
      sun.color.copy(bySun ? warm : moonlight);
      if (bySun) sun.color.lerp(noon, smoothstep(0.02, 0.5, elevation));
      sun.intensity = bySun ? (3.9 + golden * 1.5) * sunUp * (0.12 + 0.88 * clear) : 1.55 * moonUp * (0.3 + 0.7 * clear);

      state.lightning = Math.max(0, state.lightning - dt * 3.2);
      const bolt = state.lightning > 0 ? state.lightning * (0.6 + 0.4 * Math.sin(state.lightning * 40)) : 0;

      const luma = (tone.horizon.r + tone.horizon.g + tone.horizon.b) / 3;
      grey.setRGB(luma * 0.62, luma * 0.67, luma * 0.74);
      tone.horizon.lerp(grey, mood.gloom * 0.9);
      tone.zenith.lerp(grey.multiplyScalar(0.72), mood.gloom * 0.85);
      tone.fog.lerp(grey.multiplyScalar(1.35), mood.gloom * 0.85);

      uniforms.uZenith.value.copy(tone.zenith).multiplyScalar(1 + bolt * 3);
      uniforms.uHorizon.value.copy(tone.horizon).multiplyScalar(1 + bolt * 2);
      uniforms.uFogTint.value.copy(tone.fog).multiplyScalar(1 + bolt * 2);
      uniforms.uOrbColor.value.copy(warm).lerp(noon, smoothstep(0.05, 0.5, elevation));
      uniforms.uMood.value.x = clamp(day + dusk * 0.7) * (1 - mood.gloom * 0.4);
      uniforms.uMood.value.y = mood.cover;
      uniforms.uMood.value.z = sunUp * clear * clear;
      uniforms.uMood.value.w = clamp((mood.fog - 0.006) * 60);

      hemisphere.color.copy(tone.hemiSky);
      hemisphere.groundColor.copy(tone.hemiGround);
      hemisphere.intensity = tone.hemi * (1 - mood.gloom * 0.22 * (1 - night)) * (1 + night * mood.gloom * 0.35) + bolt * 3;

      scene.fog.color.copy(uniforms.uFogTint.value);
      const air = atmosphere.fogAir.value;
      air.x = mood.fog * (1 + night * 0.5 + dusk * 0.8);
      air.y = mood.falloff;
      const early = smoothstep(4.2, 5.6, hour) * (1 - smoothstep(7.2, 9.4, hour));
      const late = smoothstep(18.2, 20.5, hour) * 0.45 + (hour < 5 ? 0.45 : 0);
      air.z = damp(air.z, clamp(Math.max(early, late) * (1 - mood.wet) + mood.wet * 0.25) * (1 - mood.wind * 0.35), fresh ? 1e6 : 1.2, dt);
      air.w += dt * 0.012 * (0.6 + mood.wind);
      scene.fog.near = 0.12 / air.x;
      scene.fog.far = 4 / air.x;
      Object.assign(atmosphere.fogSun.value, { x: direction.x, y: direction.y, z: direction.z });
      const glow = bySun ? (0.16 + dusk * 0.5) * sunUp * clear : 0.05 * moonUp;
      Object.assign(atmosphere.fogGlow.value, { x: sun.color.r * glow, y: sun.color.g * glow, z: sun.color.b * glow });
      const cloud = atmosphere.fogCloud.value;
      cloud.x -= env.uWind.value.x * dt * (0.5 + mood.wind);
      cloud.y -= env.uWind.value.y * dt * (0.5 + mood.wind);
      cloud.z = -1.1 + mood.cover * 1.6;
      cloud.w = 0.46 * (1 - mood.gloom);

      const snowGoal = weather === "snow" ? 1 : season === "winter" ? 0.82 : 0;
      state.snow = fresh ? snowGoal : state.snow + clamp(snowGoal - state.snow, -dt * 0.05, dt * 0.07);
      state.wet = damp(state.wet, mood.wet, fresh ? 1e6 : mood.wet > state.wet ? 0.25 : 0.05, dt);
      env.uSnow.value = state.snow;
      env.uWet.value = state.wet;
      env.uNight.value = night;
      env.uWind.value.z = mood.wind;
      env.uSunDir.value.copy(direction);
      env.uSunColor.value.copy(sun.color).multiplyScalar(sun.intensity);
      env.uSkyTop.value.copy(uniforms.uZenith.value);
      env.uSkyLow.value.copy(uniforms.uHorizon.value).lerp(uniforms.uFogTint.value, 0.4);

      const shadow = sun.shadow.camera;
      if (Math.abs(shadow.right - span) > span * 0.02) {
        shadow.left = shadow.bottom = -span;
        shadow.right = shadow.top = span;
        shadow.updateProjectionMatrix();
      }
      slant.copy(direction).setY(Math.max(direction.y, 0.3)).normalize();
      forward.copy(slant);
      right.set(0, 1, 0).cross(forward).normalize();
      upward.copy(forward).cross(right);
      const texel = (span * 2) / sun.shadow.mapSize.x;
      sun.shadow.normalBias = 0.016 + texel * 1.5;
      sun.shadow.radius = clamp(0.07 / texel, 1.6, 3.2);
      const snap = (axis) => Math.round(focus.dot(axis) / texel) * texel;
      anchor.set(0, 0, 0).addScaledVector(right, snap(right)).addScaledVector(upward, snap(upward)).addScaledVector(forward, focus.dot(forward));
      Object.assign(state.shadow, { x: anchor.dot(right), y: anchor.dot(upward), span });
      sun.target.position.copy(anchor);
      sun.position.copy(anchor).addScaledVector(slant, 95);
      fresh = false;
    },
    seasons: SEASONS,
    dispose() {
      dome.geometry.dispose();
      dome.material.dispose();
      sun.shadow.map?.dispose();
    },
  };
}
