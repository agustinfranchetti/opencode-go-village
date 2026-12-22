import { Color } from "three";
import { SEASONS } from "/shared/content.js";

const GROUND = {
  spring: { uGrassA: "#7fae3c", uGrassB: "#a4c04c", uGrassC: "#c9ca62", uForest: "#4f7c33", uField: "#8fb545", uSoil: "#7b5535" },
  summer: { uGrassA: "#6c9c38", uGrassB: "#93ac40", uGrassC: "#cbb95a", uForest: "#45702f", uField: "#88a83c", uSoil: "#80583a" },
  autumn: { uGrassA: "#97933a", uGrassB: "#b89c44", uGrassC: "#d0a452", uForest: "#8a6a30", uField: "#a5963f", uSoil: "#6e4b33" },
  winter: { uGrassA: "#8a9468", uGrassB: "#a3a277", uGrassC: "#b8ac82", uForest: "#6d7452", uField: "#969a6e", uSoil: "#675044" },
};

export const ground = Object.fromEntries(Object.keys(GROUND.summer).map((key) => [key, { value: new Color(GROUND.summer[key]) }]));

export const groundGlsl = `
uniform vec3 uGrassA;
uniform vec3 uGrassB;
uniform vec3 uGrassC;
uniform vec3 uForest;
uniform vec3 uField;
uniform vec3 uSoil;
vec3 meadow(vec2 p, float forest, float fertile) {
  float a = texture2D(uNoise, p * 0.017).r;
  float b = texture2D(uNoise, p * 0.061 + 0.37).r;
  vec3 c = mix(uGrassA, uGrassB, smoothstep(0.32, 0.68, a));
  c = mix(c, uGrassC, smoothstep(0.52, 0.8, b) * 0.65);
  c = mix(c, uForest, clamp(forest * 0.95 + (b - 0.5) * 0.4 * step(0.02, forest), 0.0, 0.9));
  return mix(c, uField, fertile * 0.6);
}
`;

export function blendGround(season, amount) {
  const goal = GROUND[season] ?? GROUND.summer;
  const next = new Color();
  for (const key of Object.keys(ground)) ground[key].value.lerp(next.set(goal[key]), amount);
}

export const FOLIAGE = {
  oak: {
    spring: ["#6fa23a", "#a5c552", 1],
    summer: ["#4d7f2e", "#86a83e", 1],
    autumn: ["#b5591f", "#e39a34", 0.85],
    winter: ["#7b6248", "#8d7458", 0.03],
  },
  maple: {
    spring: ["#82ad41", "#b9cf5e", 0.95],
    summer: ["#5b8b33", "#97b446", 1],
    autumn: ["#a92f1c", "#e8652a", 0.9],
    winter: ["#7b5b48", "#8d6a58", 0],
  },
  birch: {
    spring: ["#96bb4b", "#cbdc74", 0.9],
    summer: ["#7a9f3f", "#b1c155", 1],
    autumn: ["#d49a26", "#f4cf4c", 0.8],
    winter: ["#90805a", "#a08d60", 0],
  },
  cherry: {
    spring: ["#e88fae", "#ffd9e4", 1],
    summer: ["#5f9139", "#98b34a", 1],
    autumn: ["#c4552c", "#eb8f4a", 0.75],
    winter: ["#7b6248", "#8d7458", 0],
  },
  poplar: {
    spring: ["#7aa63f", "#b0ca5a", 1],
    summer: ["#5a8733", "#93ad42", 1],
    autumn: ["#c98d22", "#efc342", 0.85],
    winter: ["#86754f", "#97855a", 0.02],
  },
  pine: {
    spring: ["#2f6640", "#5a8f50", 1],
    summer: ["#2a5b3a", "#4f8449", 1],
    autumn: ["#2c5738", "#557f45", 1],
    winter: ["#2b5240", "#4d7755", 1],
  },
  bush: {
    spring: ["#4f8a38", "#8ab54b", 1],
    summer: ["#437a30", "#78a140", 1],
    autumn: ["#8d6a2a", "#bd8a38", 0.95],
    winter: ["#6b6a4b", "#84805c", 0.55],
  },
};

export const seasonIndex = (season) => Math.max(0, SEASONS.indexOf(season));
