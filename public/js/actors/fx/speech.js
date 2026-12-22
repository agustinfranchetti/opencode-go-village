const BREAKS = [/[.!?…]["»”']?\s/g, /[,;:—]\s/g, /\s/g];

export function splitSpeech(text, size = 120) {
  const parts = [];
  let rest = String(text ?? "").replace(/\s+/g, " ").trim();
  while (rest.length > size) {
    const window = rest.slice(0, size + 1);
    let cut = -1;
    for (const pattern of BREAKS) {
      const ends = [...window.matchAll(pattern)].map((m) => m.index + m[0].length).filter((at) => at > size * 0.4);
      if (ends.length) {
        cut = ends.at(-1);
        break;
      }
    }
    if (cut < 0) cut = size;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

export const readingTime = (text, pace = 0.05) => Math.min(8.5, Math.max(1.9, 1.3 + text.length * pace));

const SIDEWAYS = [0, -0.3, 0.3, -0.62, 0.62, -0.95, 0.95];

export function settle(boxes, { gap = 5, reach = 130, step = 9, left = 0, width = Infinity, top = 6, faces = [], walls = [] } = {}) {
  const placed = [];
  const open = (x, y, w, h) => walls.every((r) => x - w / 2 >= r.right + gap || x + w / 2 <= r.left - gap || y - h >= r.bottom + gap || y <= r.top - gap);
  const clear = (x, y, w, h) => open(x, y, w, h) && placed.every((p) => x - w / 2 >= p.x + p.w / 2 + gap || x + w / 2 <= p.x - p.w / 2 - gap || y - h >= p.y + gap || y <= p.y - p.h - gap);
  const shows = (x, y, w, h, owner, polite) => faces.every((f) => f.owner === owner || (!polite && !f.firm) || x - w / 2 >= f.x + f.r || x + w / 2 <= f.x - f.r || y - h >= f.y + f.r || y <= f.y - f.r);
  return boxes.map(({ x, y, w, h, still, owner }) => {
    let best = null;
    const search = (polite) => {
      for (const side of still ? [0] : SIDEWAYS) {
        const dx = side * w;
        if (dx && (x + dx - w / 2 < left + 4 || x + dx + w / 2 > width - 4)) continue;
        for (let up = 0; up <= (still ? 3 * step : reach); up += step) {
          const cost = up + Math.abs(dx) * 0.75;
          if ((best && cost >= best.cost) || (up && y - up - h < top)) break;
          if (clear(x + dx, y - up, w, h) && shows(x + dx, y - up, w, h, owner, polite)) {
            best = { dx, shift: up, cost };
            break;
          }
        }
        for (let down = step; walls.length && down <= reach * 1.4; down += step) {
          const cost = 30 + down * 1.6 + Math.abs(dx) * 0.75;
          if (best && cost >= best.cost) break;
          if (clear(x + dx, y + down, w, h) && shows(x + dx, y + down, w, h, owner, polite)) {
            best = { dx, shift: -down, cost };
            break;
          }
        }
      }
    };
    if (faces.length) search(true);
    if (!best && (!still || !faces.length)) search(false);
    if (!best) return { dx: 0, shift: 0, fits: false };
    placed.push({ x: x + best.dx, y: y - best.shift, w, h });
    return { dx: best.dx, shift: best.shift, fits: true };
  });
}

export function blocked(eye, head, boxes) {
  const d = [head.x - eye.x, head.y - eye.y, head.z - eye.z];
  const o = [eye.x, eye.y, eye.z];
  return boxes.some((b) => {
    let near = 0;
    let far = 0.96;
    const low = [b.x + 0.25, b.floor - 1, b.y + 0.25];
    const high = [b.x + b.w - 0.25, b.floor + b.rise, b.y + b.h - 0.25];
    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-6) {
        if (o[i] < low[i] || o[i] > high[i]) return false;
        continue;
      }
      const [a, c] = [(low[i] - o[i]) / d[i], (high[i] - o[i]) / d[i]];
      near = Math.max(near, Math.min(a, c));
      far = Math.min(far, Math.max(a, c));
    }
    return near < far;
  });
}
