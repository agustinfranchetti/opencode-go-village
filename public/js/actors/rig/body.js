import { addTraveller } from "./traveller.js";
import * as THREE from "three";
import { MeshBuilder, blend, clamp, color, hash, lerp, randomFrom, shade, smooth } from "./builder.js";
import { HUMAN_INDEX, HUMAN_REST } from "./skeleton.js";
import { addHat, hoodShell } from "./hats.js";

export const SKINS = ["#f6d3b8", "#f0c19e", "#e3a878", "#cf8f5f", "#b0703f", "#8d5432", "#6b3d26", "#4c2a1b"];
export const HAIRS = ["#1d1714", "#38241a", "#5b3720", "#8a5a2e", "#c08a45", "#e2bd72", "#a5401f", "#c9643a", "#2b2230", "#71492c"];
export const HAIR_STYLES = ["short", "swept", "spiky", "bob", "long", "ponytail", "bun", "curly", "afro", "braids", "balding", "bald", "topknot"];
export const OUTFITS = ["tunic", "vest", "dress", "coat", "cloak", "apron", "robe"];
const HAIR_ALIAS = { braid: "braids" };
const EYES = ["#5b3a1e", "#3f2a18", "#4f7a4a", "#4b7fa8", "#7a5a2a", "#6a7f8c", "#2f5d6b"];
const CLOTH = ["#8c6a4a", "#5f7355", "#7a4b3d", "#4d6478", "#a7824d", "#6d5a78", "#8f7f62", "#53675f", "#9a5b46", "#c2ab84"];
const PANTS = ["#4c4036", "#5a4a3a", "#3f474d", "#66543e", "#4a4a3b"];
const HATS = {
  farming: "straw", woodcutting: "beanie", mining: "miner", foraging: "kerchief", fishing: "bucket", hunting: "feather",
  cooking: "toque", building: "flatcap", guarding: "helm", healing: "coif", teaching: "glasses", leading: "circlet", art: "beret", faith: "cowl",
};
const TRADE_OUTFIT = { cooking: "apron", healing: "apron", faith: "robe", leading: "coat", mining: "vest", woodcutting: "vest", guarding: "tunic", building: "vest", farming: "tunic" };

const HEAD = new THREE.Vector3(0, 0.145, 0);
const EYE = { x: 0.057, y: 0.134, r: 0.0385 };
const MOUTH_Y = 0.06;

const pickFrom = (value, list, h) => {
  if (typeof value === "number") return list[Math.abs(Math.floor(value)) % list.length];
  if (typeof value === "string" && value.startsWith("#")) return value;
  if (list.includes(value)) return value;
  return list[(value ? hash(value) : h) % list.length];
};

const blendHex = (a, b, amount) => `#${new THREE.Color(a).lerp(new THREE.Color(b), amount).getHexString()}`;

export function describeVillager(citizen, work = null) {
  const seed = `${citizen.id}:${citizen.name || ""}`;
  const random = randomFrom(seed);
  const h = () => Math.floor(random() * 1e6);
  const look = citizen.look || {};
  const years = Number.isFinite(citizen.age) ? citizen.age : 20 + (h() % 45);
  const child = years < 13;
  const young = years < 17;
  const age = child ? 9 : young ? 15 : years < 30 ? 25 : Math.round(years / 6) * 6;
  const ill = Boolean(citizen.illness);
  const bare = pickFrom(look.skin, SKINS, h());
  const skin = ill ? blendHex(bare, "#c9cfae", 0.42) : bare;
  let hair = pickFrom(look.hair, HAIRS, h());
  if (age > 58 && !String(look.hair || "").startsWith("#")) hair = random() < 0.5 ? "#b9b4ae" : "#e7e2da";
  const wanted = pickFrom(HAIR_ALIAS[look.hairStyle] || look.hairStyle, HAIR_STYLES, h());
  const variants = { short: ["short", "swept", "spiky", "topknot"], long: ["long", "bob", "ponytail"], curly: ["curly", "afro"], bald: ["bald", "balding"] };
  const hairStyle = child && wanted === "bald" ? "short" : variants[wanted] ? variants[wanted][h() % variants[wanted].length] : wanted;
  const longHair = ["bob", "long", "ponytail", "bun", "braids"].includes(hairStyle);
  const feminine = look.gender ? look.gender === "f" : longHair;
  const beard = young ? "none" : look.beard ?? "none";
  const wantedOutfit = TRADE_OUTFIT[work] && random() < 0.85 ? TRADE_OUTFIT[work] : pickFrom(OUTFITS.includes(look.outfit) ? look.outfit : null, OUTFITS.slice(0, 5), h());
  const outfit = wantedOutfit === "cloak" ? "tunic" : wantedOutfit;
  const clothSeed = look.outfit && !OUTFITS.includes(look.outfit) ? hash(look.outfit) : h();
  const main = typeof look.outfit === "string" && look.outfit.startsWith("#") ? look.outfit : CLOTH[clothSeed % CLOTH.length];
  const spare = random();
  return {
    seed, skin, hair, hairStyle, beard, outfit, main,
    cape: wantedOutfit === "cloak",
    second: CLOTH[(clothSeed + 3) % CLOTH.length],
    pants: PANTS[h() % PANTS.length],
    accent: citizen.color || "#d9a441",
    eye: EYES[h() % EYES.length],
    hat: child ? null : work ? HATS[work] || null : spare < 0.16 ? "straw" : spare < 0.24 ? "kerchief" : null,
    work,
    age,
    lashes: feminine,
    build: clamp(0.92 + random() * 0.3 + (age > 50 ? 0.06 : 0), 0.9, 1.25),
    height: lerp(0.95, 1.07, random()) - (age > 62 ? 0.03 : 0),
    child, ill,
    jaw: lerp(0.7, 1.15, random()) * (feminine ? 1.05 : 0.92),
    nose: h() % 4,
    browThick: feminine ? 0.0045 : lerp(0.0055, 0.0085, random()),
    freckles: random() < 0.25,
    ear: lerp(0.9, 1.2, random()),
  };
}

function headShape(spec) {
  const p = new THREE.Vector3();
  const point = (dx, dy, dz, out, puff = 0) => {
    let x = dx * 0.147;
    const y = dy * (dy > 0 ? 0.158 : 0.138);
    let z = dz * (dz > 0 ? 0.138 : 0.15);
    const low = smooth(0.05, 1, -dy);
    x *= 1 - 0.17 * low * spec.jaw;
    z *= 1 - 0.1 * low;
    const front = clamp(dz);
    const cheek = Math.exp(-(((dy + 0.38) / 0.28) ** 2)) * front * smooth(0.15, 0.6, Math.abs(dx));
    x += Math.sign(dx) * cheek * 0.009;
    z += cheek * 0.006 - Math.exp(-((dy / 0.22) ** 2)) * front * 0.006 + Math.exp(-(((dy + 0.92) / 0.2) ** 2)) * front * 0.01;
    out.set(x, y, z);
    if (puff) out.multiplyScalar(1 + puff);
    return out.add(HEAD);
  };
  const onFace = (x, y, lift = 0) => {
    const d = new THREE.Vector3(x / 0.147, (y - HEAD.y) / 0.15, 0);
    for (let i = 0; i < 7; i++) {
      d.z = Math.sqrt(Math.max(0.01, 1 - d.x * d.x - d.y * d.y));
      point(d.x, d.y, d.z, p);
      d.x += (x - p.x) / 0.147;
      d.y += (y - p.y) / 0.15;
    }
    d.z = Math.sqrt(Math.max(0.01, 1 - d.x * d.x - d.y * d.y));
    point(d.x, d.y, d.z, p);
    const n = p.clone().sub(HEAD).normalize();
    return p.clone().addScaledVector(n, lift);
  };
  return { point, onFace };
}

const sphereDirection = (u, v, out) => {
  const a = u * Math.PI * 2;
  const b = v * Math.PI;
  return out.set(Math.sin(b) * Math.sin(a), Math.cos(b), Math.sin(b) * Math.cos(a));
};

function addHead(b, spec, shape) {
  const at = HUMAN_REST.head;
  const matrix = new THREE.Matrix4().makeTranslation(at.x, at.y, at.z);
  const skin = color(spec.skin);
  const dark = shade(spec.skin, -0.25);
  const pale = clamp((skin.r + skin.g + skin.b) / 1.5);
  const blush = blend(spec.skin, blendHex("#6e3123", "#e0523f", pale), spec.ill ? 0.2 : lerp(0.26, 0.42, pale));
  const lip = blend(spec.skin, "#a93c3a", spec.lashes ? 0.5 : 0.3);
  const stubble = blend(spec.skin, spec.hair, 0.32);
  const d = new THREE.Vector3();
  const tone = (v) => {
    const x = Math.abs(v.x - at.x);
    const y = v.y - at.y;
    const z = v.z - at.z;
    const c = skin.clone();
    if (z > 0) {
      c.lerp(blush, 0.9 * Math.exp(-(((x - 0.082) / 0.026) ** 2) - ((y - 0.088) / 0.02) ** 2));
      c.lerp(dark, 0.28 * Math.exp(-(((x - EYE.x) / 0.046) ** 2) - ((y - EYE.y) / 0.036) ** 2));
      if (spec.beard === "stubble") c.lerp(stubble, smooth(0.098, 0.05, y) * 0.75);
    }
    return c.multiplyScalar(lerp(0.8, 1, smooth(-0.005, 0.05, y)));
  };
  const nu = b.segments(38, 9);
  const nv = b.segments(28, 7);
  b.surfaceGrid(nu, nv, (u, v, out) => {
    sphereDirection(u, v, d);
    shape.point(d.x, d.y, d.z, out);
  }, { closed: true, matrix, bone: "head", color: tone, rough: 0.62 });

  const earSize = 0.03 * spec.ear;
  for (const s of [1, -1]) {
    b.ball([s * 0.146, 0.125, -0.008], [0.013, earSize, earSize * 0.72], { seg: 10, matrix, bone: "head", color: skin, rough: 0.6 });
    if (b.detail > 0.6) b.ball([s * 0.155, 0.127, -0.001], [0.006, earSize * 0.6, earSize * 0.4], { seg: 8, matrix, bone: "head", color: blush, rough: 0.7 });
  }

  const nosePoint = shape.onFace(0, 0.103);
  const noses = [[0.017, 0.015, 0.02], [0.021, 0.018, 0.022], [0.014, 0.022, 0.024], [0.025, 0.017, 0.018]];
  const [nx, ny, nz] = noses[spec.nose];
  b.ball([0, nosePoint.y, nosePoint.z + nz * 0.25], [nx, ny, nz], { seg: 12, matrix, bone: "head", color: blend(spec.skin, "#d4553c", 0.16), rough: 0.55 });
  if (b.detail > 0.5) b.tube([[0, nosePoint.y + 0.004, nosePoint.z + 0.004], [0, 0.135, shape.onFace(0, 0.135).z - 0.004]], [nx * 0.72, nx * 0.42], { seg: 8, matrix, bone: "head", color: skin, rough: 0.6 });

  if (spec.freckles && b.detail > 0.9) {
    const random = randomFrom(`${spec.seed}:freckles`);
    for (let i = 0; i < 12; i++) {
      const s = i % 2 ? 1 : -1;
      const q = shape.onFace(s * lerp(0.03, 0.1, random()), lerp(0.078, 0.108, random()), 0.0002);
      b.ball(q.toArray(), 0.0026, { seg: 5, matrix, bone: "head", color: blend(spec.skin, "#8a4a26", 0.55), rough: 0.7 });
    }
  }
  addMouth(b, shape, matrix, lip, spec);
}

function addMouth(b, shape, matrix, lip, spec) {
  const inside = color("#4a1218");
  const tongue = color("#c4585a");
  const teeth = color("#f7f1e4");
  const half = 0.036;
  const columns = b.segments(16, 6);
  const rows = b.detail > 0.6 ? [
    [0, 0.0055, lip, 0.4], [0, 0.0014, lip, 0.4], [0, 0.0008, teeth, -0.8], [0.32, 0, teeth, -0.8], [0.33, 0, inside, -1.2], [0.72, 0, inside, -1.2], [0.74, 0, tongue, -0.9], [1, -0.0008, tongue, -0.6], [1, -0.0014, lip, 0.4], [1, -0.007, lip, 0.5], [1, -0.0095, lip, -0.8],
  ] : [[0, 0.005, lip, 0.4], [0, 0.001, lip, 0.4], [0.1, 0, inside, 0], [0.9, 0, inside, 0], [1, -0.001, lip, 0.4], [1, -0.007, lip, 0.4]];
  const point = (u, v, out) => {
    const [, dy, , lift] = rows[Math.round(v * (rows.length - 1))];
    const x = (u * 2 - 1) * half;
    const edge = 1 - Math.abs(u * 2 - 1) ** 3;
    out.copy(shape.onFace(x, MOUTH_Y + dy * edge, 0.0015 + lift * 0.0022 * edge));
  };
  const skinFor = (_, u, v) => {
    const [r] = rows[Math.round(v * (rows.length - 1))];
    const x = u * 2 - 1;
    const corner = Math.abs(x) ** 1.6;
    return [["mouthL", x > 0 ? corner : 0], ["mouthR", x < 0 ? corner : 0], ["mouthT", (1 - corner) * (1 - r)], ["mouthB", (1 - corner) * r]];
  };
  b.surfaceGrid(columns, rows.length - 1, point, { matrix, skin: skinFor, color: (_, u, v) => rows[Math.round(v * (rows.length - 1))][2], rough: 0.35 });
}

function addEyes(b, spec, shape) {
  const iris = color(spec.eye);
  const irisEdge = shade(spec.eye, -0.6);
  const irisGlow = shade(spec.eye, 0.35);
  const white = color("#fbf7f0");
  const pupil = color("#0b0908");
  const skinColor = blend(spec.skin, spec.ill ? "#7d5a78" : "#b5503c", spec.ill ? 0.3 : 0.1);
  const lash = spec.lashes ? color("#1a1210") : blend(spec.hair, "#1a1210", 0.75);
  const r = EYE.r;
  for (const side of ["L", "R"]) {
    const s = side === "L" ? 1 : -1;
    const c = HUMAN_REST[`eye${side}`];
    const place = new THREE.Matrix4().makeTranslation(c.x, c.y, c.z);
    const rings = b.detail > 0.6 ? [0, 0.3, 0.305, 0.4, 0.55, 0.6, 0.64, 0.66, 0.9, 1.3, 1.7] : [0, 0.32, 0.33, 0.62, 0.66, 1.1, 1.7];
    const paint = (angle, i) => {
      if (angle <= 0.302) return pupil;
      if (angle <= 0.45) return i > 0 ? irisGlow : iris;
      if (angle < 0.57) return iris;
      if (angle < 0.65) return irisEdge;
      return white;
    };
    const nu = b.segments(26, 8);
    b.surfaceGrid(nu, rings.length - 1, (u, v, out) => {
      const angle = rings[Math.round(v * (rings.length - 1))];
      const a = u * Math.PI * 2;
      out.set(Math.sin(angle) * Math.sin(a) * r, Math.sin(angle) * Math.cos(a) * r, Math.cos(angle) * r);
    }, { closed: true, matrix: place, bone: `eye${side}`, rough: 0.12, glow: 0.06, color: (p, u, v) => paint(rings[Math.round(v * (rings.length - 1))], -Math.cos(u * Math.PI * 2)) });
    b.ball([c.x + 0.009, c.y + 0.0115, c.z + r * 0.93], [0.0062, 0.0068, 0.003], { seg: 8, bone: "head", color: "#ffffff", glow: 0.9, rough: 0.2 });
    if (b.detail > 0.6) b.ball([c.x - 0.008, c.y - 0.009, c.z + r * 0.945], [0.003, 0.003, 0.002], { seg: 6, bone: "head", color: "#ffffff", glow: 0.45, rough: 0.2 });

    const lidR = r * 1.09;
    const lidNu = b.segments(16, 6);
    const lidNv = b.segments(9, 3);
    const lidPoint = (sign) => (u, v, out) => {
      const across = (u - 0.5) * Math.PI;
      const around = v * Math.PI * 0.62;
      out.set(Math.sin(across) * lidR, sign * Math.cos(across) * Math.sin(around) * lidR, Math.cos(across) * Math.cos(around) * lidR);
    };
    b.surfaceGrid(lidNu, lidNv, lidPoint(1), { matrix: place, bone: `lid${side}`, color: skinColor, rough: 0.6, flip: true });
    const low = new THREE.Matrix4().makeRotationX(0.86).premultiply(place);
    b.surfaceGrid(lidNu, lidNv, lidPoint(-1), { matrix: low, bone: "head", color: skinColor, rough: 0.6 });
    if (b.detail > 0.45) {
      const edge = [];
      for (let i = 0; i <= 8; i++) {
        const a = (i / 8 - 0.5) * Math.PI * 0.92;
        edge.push([c.x + Math.sin(a) * lidR * 1.01, c.y, c.z + Math.cos(a) * lidR * 1.01]);
      }
      const outer = s > 0 ? [0.001, 0.0022, 0.0034, 0.0038] : [0.0038, 0.0034, 0.0022, 0.001];
      b.tube(edge, spec.lashes ? outer.map((w) => w * 1.15) : 0.0021, { seg: 6, bone: `lid${side}`, color: lash, rough: 0.8 });
      if (spec.lashes) {
        for (const k of [0.55, 0.78]) {
          const a = s * k * 1.25;
          const p0 = [c.x + Math.sin(a) * lidR, c.y, c.z + Math.cos(a) * lidR];
          b.tube([p0, [p0[0] + s * 0.009, p0[1] + 0.007, p0[2] + 0.004]], [0.002, 0.0006], { seg: 5, bone: `lid${side}`, color: lash });
        }
      }
    }
    const browPoints = [0.02, 0.045, 0.072, 0.094].map((x, i) => shape.onFace(s * x, [0.19, 0.198, 0.197, 0.186][i], 0.004).add(HUMAN_REST.head).toArray());
    const t = spec.browThick;
    b.tube(browPoints, [t * 0.95, t * 1.15, t * 0.95, t * 0.35], { seg: 7, bone: `brow${side}`, color: blend(spec.hair, "#20140e", 0.35), rough: 0.9, flatten: 0.6 });
  }
}

function addHair(b, spec, shape, hatted) {
  const at = HUMAN_REST.head;
  const matrix = new THREE.Matrix4().makeTranslation(at.x, at.y, at.z);
  const base = color(spec.hair);
  const light = color(spec.hair).multiplyScalar(1.45);
  const deep = shade(spec.hair, -0.35);
  const random = randomFrom(`${spec.seed}:hair`);
  const d = new THREE.Vector3();
  const covered = ["cowl", "coif"].includes(spec.hat) || spec.cloak;
  const style = covered ? "short" : hatted && ["afro", "curly", "spiky", "topknot", "bun", "swept"].includes(spec.hairStyle) ? "short" : spec.hairStyle;
  const strands = 9 + (hash(spec.seed) % 6);
  const offset = random() * 6;
  const paint = (v, u, w) => {
    const streak = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * strands * 2 + offset);
    return base.clone().lerp(streak > 0.5 ? light : deep, Math.abs(streak - 0.5) * 0.7);
  };
  const shell = ({ thick = 0.05, front = 0.5, side = -0.1, back = -0.6, ridge = 0.35, bump = null, top = 0 }) => {
    const nu = b.segments(56, 12);
    const nv = b.segments(28, 7);
    b.surfaceGrid(nu, nv, (u, v, out) => {
      sphereDirection(u, v, d);
      const heading = Math.atan2(Math.abs(d.x), d.z) / Math.PI;
      const line = heading < 0.42 ? lerp(front, side, smooth(0.16, 0.42, heading)) : lerp(side, back, smooth(0.5, 0.72, heading));
      const inside = smooth(line - 0.05, line + 0.1, d.y);
      let t = thick * (1 + ridge * Math.sin(u * Math.PI * 2 * strands + d.y * 2.5 + offset) * (1 - Math.max(0, d.y) ** 4)) + top * Math.max(0, d.y);
      if (bump) t += bump(d);
      shape.point(d.x, d.y, d.z, out, lerp(-0.12, t, inside));
    }, { closed: true, matrix, bone: "head", color: paint, rough: 0.55 });
  };
  const lock = (points, radii, bone = "head", flatten = 0.62) => b.tube(points, radii, { seg: 8, matrix, bone, color: random() < 0.4 ? light : base, rough: 0.5, flatten });
  const surfaceLock = (path, radius, lift = 0.012) => {
    const points = path.map(([dx, dy, dz], i) => {
      d.set(dx, dy, dz).normalize();
      return shape.point(d.x, d.y, d.z, new THREE.Vector3(), 0.05 + lift * (i === path.length - 1 ? 2 : 1)).toArray();
    });
    lock(points, [radius * 0.7, radius, radius * 0.75, radius * 0.15]);
  };
  const bangs = (count, sweep, drop) => {
    for (let i = 0; i < count; i++) {
      const x = lerp(-0.72, 0.72, (i + 0.5) / count);
      const wobble = (random() - 0.5) * 0.12;
      surfaceLock([[x * 0.5 - sweep * 0.2, 0.9, 0.35], [x * 0.85, 0.68, 0.7], [x + sweep * 0.25, drop + wobble + Math.abs(x) * -0.18, 0.86]], 0.022, 0.02);
    }
  };
  const tight = { thick: 0.045, front: 0.55, side: 0.05, back: -0.5, ridge: 0.12 };

  if (style === "short") {
    shell({ thick: covered ? 0.035 : 0.07, front: 0.56, side: covered ? 0.1 : -0.05, back: -0.5, ridge: 0.3, top: 0.02 });
    if (!hatted && b.detail > 0.4) bangs(6, random() < 0.5 ? 0.6 : -0.6, 0.52);
  } else if (style === "swept") {
    shell({ thick: 0.07, front: 0.58, side: 0.05, back: -0.48, ridge: 0.2, top: 0.05 });
    for (let i = 0; i < 6; i++) {
      const x = -0.5 + i * 0.2;
      surfaceLock([[x, 0.62 + i * 0.03, 0.75], [x + 0.18, 0.95, 0.35], [x + 0.5, 0.72, -0.15]], 0.036, 0.05);
    }
  } else if (style === "spiky") {
    shell({ thick: 0.06, front: 0.55, side: 0, back: -0.5, ridge: 0.3 });
    const count = b.detail > 0.4 ? 22 : 10;
    for (let i = 0; i < count; i++) {
      const a = i * 2.4;
      const up = lerp(0.98, 0.3, i / count);
      const flat = Math.sqrt(1 - up * up);
      const dir = new THREE.Vector3(Math.sin(a) * flat, up, Math.cos(a) * flat - 0.12).normalize();
      if (dir.z > 0.5 && dir.y < 0.6) continue;
      const p0 = shape.point(dir.x, dir.y, dir.z, new THREE.Vector3(), -0.03).toArray();
      const p1 = shape.point(dir.x, dir.y, dir.z, new THREE.Vector3(), 0.2).toArray();
      const p2 = shape.point(dir.x, dir.y, dir.z, new THREE.Vector3(), 0.36 + random() * 0.14).add(new THREE.Vector3(0, 0.012, -0.022)).toArray();
      lock([p0, p1, p2], [0.034, 0.024, 0.003], "head", 0.8);
    }
  } else if (style === "bob") {
    shell({ thick: 0.12, front: 0.54, side: -0.62, back: -0.85, ridge: 0.22, bump: (v) => smooth(0.2, -0.6, v.y) * 0.1 * (1 - Math.max(0, v.z)) });
    if (!hatted) bangs(8, 0.15, 0.36);
    for (const s of [1, -1]) lock([[s * 0.13, 0.19, 0.05], [s * 0.162, 0.1, 0.045], [s * 0.14, 0.02, 0.06]], [0.024, 0.03, 0.008]);
  } else if (style === "long") {
    shell({ thick: 0.1, front: 0.56, side: -0.55, back: -0.9, ridge: 0.2 });
    b.loft([
      { y: 0.24, rx: 0.02, rz: 0.01, z: -0.07 }, { y: 0.2, rx: 0.1, rz: 0.035, z: -0.095 }, { y: 0.08, rx: 0.14, rz: 0.05, z: -0.112 }, { y: -0.03, rx: 0.12, rz: 0.045, z: -0.105 }, { y: -0.13, rx: 0.1, rz: 0.035, z: -0.11 }, { y: -0.2, rx: 0.03, rz: 0.012, z: -0.115 },
    ], { matrix, seg: 26, wave: (a) => Math.sin(a * 9 + offset) * 0.005, color: paint, rough: 0.5, skin: (v) => { const w = smooth(at.y + 0.1, at.y - 0.12, v.y); return [["head", 1 - w], ["hair", w * 0.4], ["chest", w * 0.6]]; } });
    if (!hatted) bangs(6, 0.8, 0.45);
    for (const s of [1, -1]) lock([[s * 0.12, 0.2, 0.06], [s * 0.158, 0.09, 0.05], [s * 0.13, -0.03, 0.055]], [0.022, 0.027, 0.006]);
  } else if (style === "ponytail") {
    shell(tight);
    if (!hatted) bangs(4, 0.9, 0.5);
    b.ball([0, 0.2, -0.155], [0.024, 0.024, 0.018], { seg: 10, matrix, bone: "head", color: spec.accent });
    lock([[0, 0.2, -0.16], [0, 0.21, -0.215], [0, 0.12, -0.245], [0, 0.0, -0.225]], [0.022, 0.04, 0.036, 0.004], "hair", 0.8);
  } else if (style === "bun") {
    shell(tight);
    if (!hatted) bangs(4, -0.8, 0.54);
    b.ball([0, 0.29, -0.08], [0.056, 0.05, 0.056], { seg: 16, matrix, bone: "head", color: paint, rough: 0.5 });
    b.tube([[0.04, 0.262, -0.075], [0, 0.262, -0.035], [-0.04, 0.262, -0.075], [0, 0.262, -0.118]], 0.008, { seg: 6, matrix, bone: "head", color: spec.accent });
  } else if (style === "curly") {
    shell({ thick: 0.08, front: 0.5, side: -0.25, back: -0.65, ridge: 0.1 });
    const count = b.detail > 0.6 ? 64 : b.detail > 0.4 ? 34 : 14;
    for (let i = 0; i < count; i++) {
      const y = 1 - (i / count) * 1.55;
      const a = i * 2.39996;
      const flat = Math.sqrt(Math.max(0, 1 - y * y));
      d.set(Math.sin(a) * flat, y, Math.cos(a) * flat);
      if (d.z > 0.35 && d.y < 0.55) continue;
      const p = shape.point(d.x, d.y, d.z, new THREE.Vector3(), 0.12).toArray();
      b.ball(p, lerp(0.024, 0.034, random()) * (count < 20 ? 1.7 : 1), { seg: 8, matrix, bone: "head", color: random() < 0.4 ? light : base, rough: 0.65 });
    }
  } else if (style === "afro") {
    shell({ thick: 0.34, front: 0.4, side: -0.1, back: -0.55, ridge: 0.02, bump: (v) => (Math.sin(v.x * 31) * Math.sin(v.y * 29) * Math.sin(v.z * 33)) * 0.05 });
  } else if (style === "braids") {
    shell(tight);
    if (!hatted) bangs(5, 0.5, 0.48);
    for (const s of [1, -1]) {
      for (let i = 0; i < 7; i++) b.ball([s * (0.142 + Math.sin(i * 0.5) * 0.008), 0.07 - i * 0.03, 0.03 + i * 0.006], [0.021 - i * 0.001, 0.02, 0.021 - i * 0.001], { seg: 8, matrix, skin: () => [["head", 1 - i * 0.09], ["chest", i * 0.09]], color: i % 2 ? light : base, rough: 0.5 });
      b.ball([s * 0.14, -0.142, 0.072], [0.013, 0.01, 0.013], { seg: 8, matrix, skin: () => [["head", 0.4], ["chest", 0.6]], color: spec.accent });
    }
  } else if (style === "balding") {
    shell({ thick: 0.06, front: 1.6, side: 0.02, back: -0.5, ridge: 0.25, bump: (v) => (v.y > 0.28 ? -0.3 : 0) });
  } else if (style === "topknot") {
    shell({ thick: 0.035, front: 0.6, side: 0.2, back: -0.35, ridge: 0.08 });
    lock([[0, 0.29, -0.02], [0, 0.345, -0.03], [0, 0.35, -0.08], [0, 0.31, -0.13]], [0.026, 0.034, 0.026, 0.004], "head", 0.9);
    b.ball([0, 0.302, -0.02], [0.027, 0.012, 0.027], { seg: 10, matrix, bone: "head", color: spec.accent });
  }
}

function addBeard(b, spec, shape) {
  if (["none", "stubble"].includes(spec.beard)) return;
  const at = HUMAN_REST.head;
  const matrix = new THREE.Matrix4().makeTranslation(at.x, at.y, at.z);
  const base = blend(spec.hair, "#3a2418", 0.12);
  const light = color(spec.hair).multiplyScalar(1.3);
  const d = new THREE.Vector3();
  const lock = (points, radii) => b.tube(points, radii, { seg: 7, matrix, bone: "mouthT", color: base, rough: 0.6, flatten: 0.7 });
  if (spec.beard !== "goatee") {
    for (const s of [1, -1]) {
      const p = [[0.003, 0.077], [0.022, 0.078], [0.042, 0.068], [0.056, 0.074]].map(([x, y]) => shape.onFace(s * x, y, 0.007).toArray());
      lock(p, [0.008, 0.0105, 0.007, 0.001]);
    }
  }
  if (spec.beard === "moustache") return;
  const goatee = spec.beard === "goatee";
  const length = spec.beard === "long" ? 0.085 : goatee ? 0.03 : 0.024;
  b.surfaceGrid(b.segments(44, 12), b.segments(22, 7), (u, v, out) => {
    sphereDirection(u, v, d);
    const heading = Math.atan2(Math.abs(d.x), d.z) / Math.PI;
    const top = goatee ? -0.68 : lerp(-0.66, -0.02, smooth(0.13, 0.36, heading));
    const limit = goatee ? 0.12 : 0.5;
    const inside = smooth(top + 0.06, top - 0.08, d.y) * smooth(limit + 0.05, limit - 0.04, heading);
    const strand = Math.sin(u * 90) * 0.02;
    shape.point(d.x, d.y, d.z, out, lerp(-0.14, 0.09 + strand, inside));
    const hang = inside * smooth(-0.6, -1, d.y) * (d.z > -0.2 ? 1 : 0);
    out.y -= hang * length * (1 + strand * 6);
    out.z += hang * length * 0.35 + inside * smooth(-0.55, -0.9, d.y) * 0.012;
  }, { closed: true, matrix, rough: 0.65, color: (v, u) => base.clone().lerp(light, 0.5 + 0.5 * Math.sin(u * 90)), skin: (v) => { const w = smooth(at.y + 0.05, at.y - 0.02, v.y) * 0.7; return [["head", 1 - w], ["mouthB", w]]; } });
}

const legBlend = (v, from, to, amount) => {
  const w = smooth(from, to, v.y) * amount;
  const left = smooth(-0.055, 0.055, v.x);
  return [w, left];
};

function addBody(b, spec) {
  const w = spec.build;
  const main = color(spec.main);
  const dark = shade(spec.main, -0.28);
  const trim = color(spec.accent);
  const linen = color("#e9dcc0");
  const isRobe = spec.outfit === "robe";
  const isDress = spec.outfit === "dress";
  const hem = isRobe ? 0.045 : isDress ? 0.12 : spec.outfit === "coat" ? 0.2 : 0.3;
  const flare = isRobe ? 1.25 : isDress ? 1.42 : spec.outfit === "coat" ? 1.22 : 1.1;
  const undershirt = spec.outfit === "vest" ? linen : main;
  const torsoSkin = (v) => {
    if (v.y > 0.53) { const t = smooth(0.53, 0.58, v.y); return [["spine", 1 - t], ["chest", t]]; }
    if (v.y > 0.42) { const t = smooth(0.42, 0.49, v.y); return [["hips", 1 - t], ["spine", t]]; }
    const [leg, left] = legBlend(v, 0.405, 0.3, 0.94);
    const [shin] = legBlend(v, 0.2, 0.06, isRobe ? 0.55 : 0.4);
    return [["hips", 1 - leg], ["thighL", leg * left * (1 - shin)], ["thighR", leg * (1 - left) * (1 - shin)], ["shinL", leg * left * shin], ["shinR", leg * (1 - left) * shin]].sort((p, q) => q[1] - p[1]).slice(0, 4);
  };
  const rings = [
    { y: 0.672, rx: 0.044, rz: 0.042, z: -0.002 }, { y: 0.66, rx: 0.07 * lerp(1, w, 0.4), rz: 0.054 }, { y: 0.644, rx: 0.093 * lerp(1, w, 0.45), rz: 0.062 }, { y: 0.61, rx: 0.099 * lerp(1, w, 0.5), rz: 0.067 * lerp(1, w, 0.5) },
    { y: 0.55, rx: 0.096 * lerp(1, w, 0.8), rz: 0.07 * w, z: 0.002 }, { y: 0.475, rx: 0.088 * w, rz: 0.071 * w ** 1.6, z: 0.003 * w }, { y: 0.415, rx: 0.1 * w, rz: 0.079 * w, z: 0.001 },
  ];
  const steps = Math.max(1, Math.round((0.415 - hem) / 0.07));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    rings.push({ y: lerp(0.415, hem, t), rx: lerp(0.1 * w, 0.107 * flare * lerp(1, w, 0.6), t), rz: lerp(0.079 * w, 0.095 * flare * lerp(1, w, 0.6), t) });
  }
  const top = 0.672;
  const total = top - hem;
  const folds = (a, v) => Math.sin(a * 7 + 0.8) * 0.007 * smooth(0.42, hem, top - v * total) * (flare - 0.75) * 1.6;
  b.loft(rings, {
    seg: 32, steps: 3, wave: folds, skin: torsoSkin, rough: 0.9,
    color: (v) => {
      if (v.y < hem + 0.016) return trim;
      if (spec.outfit === "vest" && Math.abs(v.x) < 0.026 && v.z > 0 && v.y > 0.45) return linen;
      if (spec.outfit === "coat" && v.z > 0 && Math.abs(v.x) < 0.012 && v.y < 0.66) return dark;
      return main.clone().multiplyScalar(0.92 + 0.08 * Math.sin(v.y * 160) * Math.sin(Math.atan2(v.x, v.z) * 36));
    },
    shadeBy: (v) => lerp(0.72, 1, smooth(hem - 0.02, hem + 0.12, v.y)) * lerp(0.8, 1, smooth(0.69, 0.63, v.y)),
  });
  const lining = [{ y: hem + 0.09, rx: 0.02, rz: 0.02 }, { y: hem + 0.004, rx: rings.at(-1).rx * 0.86, rz: rings.at(-1).rz * 0.86 }];
  b.loft(lining, { seg: 24, smooth: false, skin: torsoSkin, color: shade(spec.main, -0.65), rough: 1 });

  b.loft([{ y: 0.474, rx: 0.091 * w, rz: 0.075 * w ** 1.6, z: 0.003 }, { y: 0.462, rx: 0.099 * w, rz: 0.082 * w ** 1.5, z: 0.003 }, { y: 0.444, rx: 0.1 * w, rz: 0.083 * w ** 1.4, z: 0.003 }, { y: 0.432, rx: 0.095 * w, rz: 0.078 * w, z: 0.002 }], {
    seg: 26, skin: () => [["hips", 0.75], ["spine", 0.25]], color: isRobe || isDress || spec.outfit === "coat" ? trim : "#5a3a24", rough: 0.7,
  });
  const front = 0.083 * w ** 1.4 + 0.005;
  if (isRobe || isDress || spec.outfit === "coat") {
    b.ball([0.04, 0.453, front - 0.004], [0.016, 0.014, 0.011], { seg: 10, bone: "hips", color: trim });
    for (const [x, y] of [[0.052, 0.355], [0.034, 0.37]]) b.tube([[0.04, 0.45, front], [x, (y + 0.45) / 2, front + 0.009], [x + 0.004, y, front + 0.008]], [0.008, 0.012, 0.011], { seg: 6, flatten: 0.4, skin: (v) => { const t = smooth(0.44, 0.36, v.y) * 0.6; return [["hips", 1 - t], ["thighL", t]]; }, color: trim });
  } else {
    b.box([0, 0.453, front - 0.002], [0.03, 0.028, 0.012], 0.005, { bone: "hips", color: "#d8a94a", rough: 0.35 });
    b.box([-0.088 * w, 0.43, 0.035], [0.034, 0.045, 0.036], 0.01, { bone: "hips", color: "#6b4426", rough: 0.75 });
  }
  if (spec.outfit === "coat" && b.detail > 0.5) for (let i = 0; i < 4; i++) b.ball([0.022, 0.62 - i * 0.045, 0.069 + i * 0.003 * w], 0.0058, { seg: 7, skin: torsoSkin, color: "#e2bd5e", rough: 0.3 });

  addApron(b, spec, rings, torsoSkin);
  if (!spec.cape && !spec.cloak && !spec.traveller && spec.hat !== "cowl") addScarf(b, spec, trim);

  const legs = color(isRobe ? "#cfc3a8" : spec.pants);
  const boot = color(isRobe ? "#7b5a38" : "#54351f");
  const sole = color("#2c1c12");
  const short = spec.outfit === "vest" || (spec.outfit === "tunic" && hash(spec.seed) % 3 === 0);
  for (const side of ["L", "R"]) {
    const s = side === "L" ? 1 : -1;
    const hip = HUMAN_REST[`thigh${side}`];
    const knee = HUMAN_REST[`shin${side}`];
    const ankle = HUMAN_REST[`foot${side}`];
    const legSkin = (v) => {
      const k = smooth(knee.y + 0.035, knee.y - 0.035, v.y);
      return [[`thigh${side}`, 1 - k], [`shin${side}`, k]];
    };
    b.loft([
      { y: hip.y + 0.02, x: hip.x * 0.9, rx: 0.02, rz: 0.02 }, { y: hip.y - 0.03, x: hip.x, rx: 0.036, rz: 0.04 }, { y: Math.max(knee.y + 0.05, hem + 0.02), x: hip.x, rx: 0.042, rz: 0.045 }, { y: knee.y + 0.03, x: hip.x, rx: 0.044, rz: 0.047 },
      { y: knee.y - 0.03, x: hip.x, rx: 0.041, rz: 0.044 }, { y: 0.1, x: hip.x, rx: 0.037, rz: 0.04 }, { y: 0.06, x: hip.x, rx: 0.028, rz: 0.03 },
    ], { seg: 14, skin: legSkin, color: legs, rough: 0.92, shadeBy: (v) => lerp(0.75, 1, smooth(0.38, 0.28, v.y)) });
    b.loft([{ y: 0.142, x: hip.x, rx: 0.046, rz: 0.049 }, { y: 0.13, x: hip.x, rx: 0.05, rz: 0.053 }, { y: 0.112, x: hip.x, rx: 0.046, rz: 0.049 }, { y: 0.07, x: hip.x, rx: 0.038, rz: 0.043 }, { y: 0.025, x: hip.x, rx: 0.039, rz: 0.045 }], {
      seg: 14, color: (v) => (v.y > 0.114 ? shade("#6d4629", 0.12) : boot), rough: 0.6, skin: (v) => { const k = smooth(0.085, 0.045, v.y); return [[`shin${side}`, 1 - k], [`foot${side}`, k]]; },
    });
    b.box([ankle.x + s * 0.003, 0.03, 0.026], [0.084, 0.056, 0.15], 0.026, { seg: 16, bone: `foot${side}`, color: boot, rough: 0.55, shape: (p) => { if (p.z > 0.03 && p.y > 0.03) p.y -= (p.z - 0.03) * 0.22; } });
    b.box([ankle.x + s * 0.003, 0.007, 0.026], [0.09, 0.013, 0.157], 0.006, { seg: 16, bone: `foot${side}`, color: sole, rough: 0.9 });

    const shoulder = HUMAN_REST[`arm${side}`];
    const elbow = HUMAN_REST[`fore${side}`];
    const wrist = HUMAN_REST[`hand${side}`];
    const armSkin = (v) => {
      const k = smooth(elbow.y + 0.028, elbow.y - 0.028, v.y);
      return [[`arm${side}`, 1 - k], [`fore${side}`, k]];
    };
    const cuffY = short ? elbow.y - 0.012 : wrist.y + 0.012;
    b.loft([
      { y: shoulder.y + 0.034, x: shoulder.x - s * 0.016, rx: 0.006, rz: 0.008 }, { y: shoulder.y + 0.028, x: shoulder.x - s * 0.013, rx: 0.026, rz: 0.03 }, { y: shoulder.y + 0.01, x: shoulder.x - s * 0.005, rx: 0.038, rz: 0.043 }, { y: shoulder.y - 0.025, x: shoulder.x, rx: 0.038, rz: 0.042 },
      { y: elbow.y + 0.02, x: shoulder.x, rx: 0.032, rz: 0.034 }, { y: Math.min(elbow.y - 0.004, cuffY + 0.03), x: shoulder.x, rx: 0.031, rz: 0.033 }, { y: cuffY, x: shoulder.x, rx: isRobe ? 0.046 : 0.034, rz: isRobe ? 0.05 : 0.036 },
    ], { seg: 14, skin: armSkin, color: (v) => (v.y < cuffY + 0.012 ? (spec.outfit === "vest" ? linen : dark) : undershirt), rough: 0.9 });
    b.loft([{ y: elbow.y + 0.02, x: shoulder.x, rx: 0.02, rz: 0.021 }, { y: elbow.y - 0.02, x: shoulder.x, rx: 0.024, rz: 0.026 }, { y: wrist.y + 0.01, x: shoulder.x, rx: 0.018, rz: 0.019 }, { y: wrist.y - 0.012, x: shoulder.x, rx: 0.017, rz: 0.019 }], { seg: 10, skin: armSkin, color: spec.skin, rough: 0.62 });
    addHand(b, spec, side, s, wrist);
  }
  const neck = HUMAN_REST.neck;
  b.loft([{ y: neck.y + 0.07, rx: 0.04, rz: 0.042, z: -0.004 }, { y: neck.y + 0.01, rx: 0.038, rz: 0.039, z: -0.004 }, { y: neck.y - 0.03, rx: 0.046, rz: 0.044, z: -0.002 }], { seg: 12, skin: (v) => { const t = smooth(neck.y - 0.01, neck.y + 0.05, v.y); return [["neck", 1 - t], ["head", t]]; }, color: shade(spec.skin, -0.14), rough: 0.65 });
}

function addHand(b, spec, side, s, wrist) {
  const bone = `hand${side}`;
  const { x, y } = wrist;
  const skin = color(spec.skin);
  b.ball([x, y - 0.024, 0.001], [0.0175, 0.027, 0.025], { seg: 12, bone, color: skin, rough: 0.6 });
  if (b.detail > 0.6) {
    for (let i = 0; i < 4; i++) {
      const z = 0.0175 - i * 0.0118;
      const drop = [0.02, 0.025, 0.024, 0.018][i];
      b.tube([[x, y - 0.04, z], [x - s * 0.001, y - 0.046 - drop * 0.6, z], [x - s * 0.007, y - 0.046 - drop, z + 0.001]], [0.0074, 0.0072, 0.0058], { seg: 7, bone, color: skin, rough: 0.6, along: 3 });
    }
    b.tube([[x - s * 0.004, y - 0.012, 0.02], [x - s * 0.008, y - 0.027, 0.034], [x - s * 0.01, y - 0.042, 0.036]], [0.0085, 0.008, 0.0062], { seg: 7, bone, color: skin, rough: 0.6, along: 3 });
  } else b.ball([x - s * 0.004, y - 0.05, 0], [0.013, 0.022, 0.021], { seg: 8, bone, color: skin, rough: 0.6 });
}

function radiusAt(rings, y) {
  const i = Math.max(1, rings.findIndex((ring) => ring.y <= y));
  const [upper, lower] = [rings[i - 1], rings[i]];
  const t = clamp((upper.y - y) / (upper.y - lower.y));
  return [lerp(upper.rx, lower.rx, t), lerp(upper.rz, lower.rz, t), lerp(upper.z || 0, lower.z || 0, t)];
}

function addApron(b, spec, rings, torsoSkin) {
  if (spec.outfit !== "apron" && !["mining", "building"].includes(spec.work)) return;
  const cloth = spec.outfit === "apron" ? (spec.work === "healing" ? "#f4efe2" : "#e6d8b6") : "#7a5232";
  const tint = color(cloth);
  const edge = spec.work === "healing" ? "#6f9d64" : shade(cloth, -0.25);
  b.surfaceGrid(b.segments(14, 4), b.segments(16, 5), (u, v, out) => {
    const y = lerp(0.625, 0.235, v);
    const width = v < 0.38 ? 0.6 : lerp(0.6, 1.05, smooth(0.38, 0.5, v));
    const a = (u - 0.5) * 2 * width;
    const [rx, rz, z] = radiusAt(rings, Math.max(y, rings.at(-1).y));
    const lift = 0.007 + smooth(0.415, 0.235, y) * 0.012;
    out.set(Math.sin(a) * (rx + lift), y, z + Math.cos(a) * (rz + lift));
  }, { skin: torsoSkin, rough: 0.95, color: (v, u, t) => (u < 0.06 || u > 0.94 || t > 0.95 || t < 0.05 ? edge : tint) });
  if (b.detail > 0.6) {
    const [, pocketZ, pocketShift] = radiusAt(rings, 0.36);
    b.box([0, 0.36, pocketZ + pocketShift + 0.014], [0.07, 0.05, 0.008], 0.004, { skin: torsoSkin, color: shade(cloth, -0.1), rough: 0.95 });
    for (const s of [1, -1]) b.tube([[s * 0.052, 0.62, 0.068], [s * 0.05, 0.672, 0.02], [s * 0.035, 0.66, -0.05]], 0.006, { seg: 6, flatten: 0.5, bone: "chest", color: edge });
  }
}

function addScarf(b, spec, trim) {
  const deep = shade(spec.accent, -0.22);
  const ring = [];
  for (let i = 0; i <= 12; i++) {
    const a = 0.45 + (i / 12) * Math.PI * 2;
    ring.push([Math.sin(a) * 0.058, 0.678 + Math.cos(a) * -0.006 + Math.sin(a * 2) * 0.004, Math.cos(a) * 0.056 + 0.002]);
  }
  const stripes = (v, u, t) => (Math.sin(t * 60) > 0.55 ? deep : trim);
  b.tube(ring, 0.021, { seg: 10, along: b.segments(26, 8), cap: false, skin: () => [["chest", 0.55], ["neck", 0.45]], color: stripes, rough: 0.95 });
  b.ball([0.028, 0.665, 0.062], [0.026, 0.024, 0.02], { seg: 10, bone: "chest", color: trim, rough: 0.95 });
  b.tube([[0.028, 0.66, 0.072], [0.036, 0.615, 0.086], [0.04, 0.565, 0.088], [0.044, 0.53, 0.09]], [0.014, 0.02, 0.022, 0.021], { seg: 8, flatten: 0.38, blunt: true, skin: (v) => { const t = smooth(0.665, 0.6, v.y); return [["chest", 1 - t], ["scarf", t]]; }, color: stripes, rough: 0.95 });
}

function addCloak(b, spec) {
  const hooded = Boolean(spec.cloak);
  const length = hooded ? 0.09 : 0.24;
  const fabric = hooded ? spec.main : blend(spec.accent, "#4a3a34", 0.45);
  const cloth = color(fabric);
  const dark = shade(fabric, -0.4);
  const inner = shade(fabric, -0.55);
  const trim = color(spec.accent);
  const cloakSkin = (v) => {
    const t = smooth(0.62, 0.2, v.y);
    return [["chest", 1 - t], ["cape", t * 0.75], ["hips", t * 0.25]];
  };
  const point = (inset) => (u, v, out) => {
    const a = lerp(hooded ? 0.62 : 1.05, Math.PI * 2 - (hooded ? 0.62 : 1.05), u);
    const y = lerp(0.675, length, v);
    const spread = lerp(0.085, hooded ? 0.2 : 0.18, v ** 0.6) - inset;
    const fold = Math.sin(u * 40) * 0.008 * v;
    out.set(Math.sin(a) * (spread + fold) * lerp(1.45, 1, v ** 0.5), y + Math.sin(a) ** 2 * 0.006, Math.cos(a) * (spread * 0.88 + fold) - v * 0.02);
  };
  const nu = b.segments(44, 10);
  const nv = b.segments(16, 5);
  b.surfaceGrid(nu, nv, point(0), { skin: cloakSkin, rough: 0.95, color: (v, u, t) => (u < 0.03 || u > 0.97 || t > 0.95 ? trim : cloth.clone().lerp(dark, t * 0.35)) });
  b.surfaceGrid(nu, nv, point(0.006), { skin: cloakSkin, rough: 1, flip: true, color: inner });
  b.loft([{ y: 0.695, rx: 0.06, rz: 0.058, z: -0.002 }, { y: 0.678, rx: 0.1, rz: 0.076 }, { y: 0.645, rx: 0.143, rz: 0.1 }, { y: 0.605, rx: 0.156, rz: 0.112 }, { y: 0.57, rx: 0.16, rz: 0.117 }], { seg: 28, bone: "chest", wave: (a, v) => Math.sin(a * 8) * 0.004 * v, color: (v) => (v.y < 0.584 ? trim : cloth), rough: 0.95 });
  b.ball([0, 0.65, 0.1], [0.018, 0.018, 0.009], { seg: 14, bone: "chest", color: "#ffd98a", glow: hooded ? 1.3 : 0.1, rough: 0.3 });
  if (hooded) hoodShell(b, { open: 0.92, radius: [0.19, 0.205, 0.205], lift: 0.152, back: -0.002, peak: 0.03, drape: 0.02, tint: spec.main, trim: spec.accent });
}

export function buildBody(spec, detail = 1) {
  const b = new MeshBuilder(HUMAN_INDEX, detail);
  const shape = headShape(spec);
  addHead(b, spec, shape);
  addEyes(b, spec, shape);
  if (spec.hairStyle !== "bald") addHair(b, spec, shape, spec.cloak || spec.traveller || (spec.hat && !["glasses", "circlet"].includes(spec.hat)));
  addBeard(b, spec, shape);
  addBody(b, spec);
  if (spec.traveller) addTraveller(b, spec);
  else if (spec.cloak || spec.cape) addCloak(b, spec);
  if (!spec.cloak && !spec.traveller) addHat(b, spec, shape);
  return b.build();
}
