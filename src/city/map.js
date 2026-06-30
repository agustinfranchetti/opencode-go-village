// The village map. Pure data: world size, named locations (points of interest),
// and walkable bounds. No rendering here. The City uses these for spawning and
// wandering; the frontend draws them.

export const TILE = 32;
export const COLS = 44;
export const ROWS = 32;
export const WORLD_W = COLS * TILE; // 1408
export const WORLD_H = ROWS * TILE; // 1024

// Margin citizens avoid so they don't walk into the world border.
export const MARGIN = TILE * 2;

// Points of interest. Citizens wander between these and linger.
// layout: a town hall + plaza at center, with civic/commercial spots around it.
export const POIS = [
  { id: "townhall", name: "Town Hall", type: "civic", x: WORLD_W / 2, y: WORLD_H / 2 - 40, r: 70, color: "#b45309" },
  { id: "plaza", name: "The Plaza", type: "open", x: WORLD_W / 2, y: WORLD_H / 2 + 90, r: 90, color: "#a8a29e" },
  { id: "market", name: "Market", type: "commerce", x: WORLD_W * 0.28, y: WORLD_H * 0.3, r: 70, color: "#ca8a04" },
  { id: "library", name: "Library", type: "civic", x: WORLD_W * 0.72, y: WORLD_H * 0.28, r: 70, color: "#1d4ed8" },
  { id: "tavern", name: "Tavern", type: "commerce", x: WORLD_W * 0.74, y: WORLD_H * 0.72, r: 65, color: "#9d174d" },
  { id: "park", name: "Green Park", type: "open", x: WORLD_W * 0.26, y: WORLD_H * 0.72, r: 85, color: "#15803d" },
  { id: "pond", name: "The Pond", type: "open", x: WORLD_W * 0.5, y: WORLD_H * 0.86, r: 70, color: "#0e7490" },
  { id: "woods", name: "The Woods", type: "open", x: WORLD_W * 0.12, y: WORLD_H * 0.5, r: 80, color: "#1a5c2e" },
  { id: "shrine", name: "The Old Shrine", type: "civic", x: WORLD_W * 0.88, y: WORLD_H * 0.38, r: 55, color: "#8b7355" },
];

// House plots — assigned one per citizen at startup, arranged in two rows.
export function housePlots(count) {
  const plots = [];
  const startX = TILE * 3;
  const topY = TILE * 2.5;
  const bottomY = WORLD_H - TILE * 3.5;
  const spacingX = (WORLD_W - TILE * 6) / Math.ceil(count / 2);
  for (let i = 0; i < count; i++) {
    const row = i < count / 2 ? 0 : 1;
    const col = i % Math.ceil(count / 2);
    plots.push({
      id: `house-${i}`,
      name: "Home",
      type: "house",
      x: startX + spacingX * (col + 0.5),
      y: row === 0 ? topY : bottomY,
      r: 26,
      color: "#78716c",
    });
  }
  return plots;
}

export function clampToWorld(x, y) {
  return [
    Math.max(MARGIN, Math.min(WORLD_W - MARGIN, x)),
    Math.max(MARGIN, Math.min(WORLD_H - MARGIN, y)),
  ];
}

// A river that flows from the eastern edge down into the pond. Trout live in
// both the river and the pond; citizens can fish them (and overfish to local
// extinction — at 0 the population does not recover on its own).
export const RIVER = [
  { x: WORLD_W, y: WORLD_H * 0.55 },
  { x: WORLD_W * 0.86, y: WORLD_H * 0.64 },
  { x: WORLD_W * 0.74, y: WORLD_H * 0.74 },
  { x: WORLD_W * 0.62, y: WORLD_H * 0.82 },
  { x: WORLD_W * 0.5, y: WORLD_H * 0.86 }, // meets the pond
];
export const RIVER_WIDTH = 26;

// True if (x,y) is within `max` px of the river polyline.
export function nearRiver(x, y, max = 60) {
  for (let i = 0; i < RIVER.length - 1; i++) {
    if (_segDist(x, y, RIVER[i], RIVER[i + 1]) < max) return true;
  }
  return false;
}
function _segDist(px, py, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((px - a.x) * dx + (py - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (a.x + dx * t), py - (a.y + dy * t));
}

export function randomPoint() {
  const x = MARGIN + Math.random() * (WORLD_W - MARGIN * 2);
  const y = MARGIN + Math.random() * (WORLD_H - MARGIN * 2);
  return [x, y];
}
