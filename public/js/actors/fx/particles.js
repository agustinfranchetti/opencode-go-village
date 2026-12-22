import * as THREE from "three";

export const FRAMES = { dot: 0, smoke: 1, star: 2, leaf: 3, petal: 4, chip: 5, heart: 6, note: 7, drop: 8, ring: 9, flame: 10, cross: 11, straw: 12, crack: 13, feather: 14, wisp: 15 };
const GRID = 4;
const CELL = 128;

function paintAtlas() {
  if (typeof document === "undefined") return new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = GRID * CELL;
  const g = canvas.getContext("2d");
  const cell = (name, draw) => {
    const index = FRAMES[name];
    g.save();
    g.translate((index % GRID) * CELL + CELL / 2, Math.floor(index / GRID) * CELL + CELL / 2);
    g.beginPath();
    g.rect(-CELL / 2, -CELL / 2, CELL, CELL);
    g.clip();
    g.beginPath();
    g.fillStyle = g.strokeStyle = "#fff";
    draw();
    g.restore();
  };
  const radial = (r, stops) => {
    const gradient = g.createRadialGradient(0, 0, 0, 0, 0, r);
    for (const [at, alpha] of stops) gradient.addColorStop(at, `rgba(255,255,255,${alpha})`);
    g.fillStyle = gradient;
    g.fillRect(-r, -r, r * 2, r * 2);
  };
  cell("dot", () => radial(60, [[0, 1], [0.18, 0.85], [0.45, 0.28], [1, 0]]));
  cell("smoke", () => {
    for (let i = 0; i < 15; i++) {
      const a = i * 2.4;
      const d = Math.sqrt(i / 15) * 30;
      g.save();
      g.translate(Math.cos(a) * d, Math.sin(a) * d);
      radial(29, [[0, 0.34], [0.5, 0.18], [1, 0]]);
      g.restore();
    }
  });
  cell("star", () => {
    radial(26, [[0, 1], [0.35, 0.5], [1, 0]]);
    for (let k = 0; k < 2; k++) {
      g.rotate(Math.PI / 2);
      const gradient = g.createLinearGradient(-60, 0, 60, 0);
      gradient.addColorStop(0, "rgba(255,255,255,0)");
      gradient.addColorStop(0.5, "rgba(255,255,255,1)");
      gradient.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gradient;
      g.beginPath();
      g.moveTo(-60, 0);
      g.quadraticCurveTo(0, -4, 0, -7);
      g.quadraticCurveTo(0, -4, 60, 0);
      g.quadraticCurveTo(0, 4, 0, 7);
      g.quadraticCurveTo(0, 4, -60, 0);
      g.fill();
    }
  });
  cell("leaf", () => {
    g.moveTo(-46, 0);
    g.quadraticCurveTo(-6, -36, 48, 0);
    g.quadraticCurveTo(-6, 36, -46, 0);
    g.fill();
    g.strokeStyle = "rgba(120,120,120,0.8)";
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(-54, 0);
    g.lineTo(40, 0);
    g.stroke();
  });
  cell("petal", () => {
    g.ellipse(0, 0, 40, 24, 0.3, 0, 7);
    g.fill();
  });
  cell("chip", () => {
    g.moveTo(-34, -18);
    g.lineTo(18, -30);
    g.lineTo(38, 6);
    g.lineTo(-6, 32);
    g.lineTo(-40, 14);
    g.fill();
  });
  cell("heart", () => {
    g.moveTo(0, 42);
    g.bezierCurveTo(-64, 0, -40, -52, 0, -22);
    g.bezierCurveTo(40, -52, 64, 0, 0, 42);
    g.fill();
  });
  cell("note", () => {
    g.ellipse(-16, 30, 18, 13, -0.4, 0, 7);
    g.fill();
    g.fillRect(-4, -44, 7, 74);
    g.beginPath();
    g.moveTo(3, -44);
    g.quadraticCurveTo(38, -26, 26, 4);
    g.quadraticCurveTo(28, -14, 3, -20);
    g.fill();
  });
  cell("drop", () => radial(34, [[0, 1], [0.6, 0.9], [1, 0]]));
  cell("ring", () => {
    g.lineWidth = 6;
    g.shadowColor = "#fff";
    g.shadowBlur = 10;
    g.arc(0, 0, 46, 0, 7);
    g.stroke();
  });
  cell("flame", () => {
    g.scale(0.62, 1);
    g.translate(0, 8);
    radial(54, [[0, 1], [0.35, 0.7], [1, 0]]);
  });
  cell("cross", () => {
    g.shadowColor = "#fff";
    g.shadowBlur = 14;
    g.fillRect(-10, -34, 20, 68);
    g.fillRect(-34, -10, 68, 20);
  });
  cell("straw", () => g.fillRect(-50, -4, 100, 8));
  cell("crack", () => {
    g.lineWidth = 7;
    g.moveTo(-6, -50);
    g.lineTo(12, -14);
    g.lineTo(-12, 6);
    g.lineTo(8, 50);
    g.stroke();
  });
  cell("feather", () => {
    g.rotate(0.5);
    g.moveTo(-52, 0);
    g.bezierCurveTo(-20, -30, 30, -22, 54, 0);
    g.bezierCurveTo(30, 16, -20, 18, -52, 0);
    g.fill();
    g.strokeStyle = "rgba(170,170,170,0.9)";
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(-58, 0);
    g.lineTo(50, 0);
    g.stroke();
  });
  cell("wisp", () => {
    g.lineCap = "round";
    for (let i = 0; i < 26; i++) {
      const t = i / 25;
      g.globalAlpha = Math.sin(t * Math.PI) * 0.6;
      g.beginPath();
      g.arc(Math.sin(t * 5) * 16, 52 - t * 104, 5 + Math.sin(t * Math.PI) * 9, 0, 7);
      g.fill();
    }
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  return texture;
}

let atlas = null;

const vertexShader = `
attribute vec4 aPlace; attribute vec4 aColor; attribute vec4 aTrail; attribute vec2 aFrame;
varying vec2 vUv; varying vec4 vColor;
#include <common>
#include <fog_pars_vertex>
void main() {
  float c = cos(aFrame.y); float s = sin(aFrame.y);
  vec4 mvPosition = viewMatrix * vec4(aPlace.xyz, 1.0);
  vec2 corner = position.xy;
  float index = floor(aFrame.x + 0.5);
  float stretch = aTrail.w;
  if (stretch > 0.0) {
    vec3 along = mat3(viewMatrix) * aTrail.xyz;
    float run = length(along.xy);
    vec2 axis = run > 0.0001 ? along.xy / run : vec2(0.0, 1.0);
    float reach = 1.0 + stretch * length(aTrail.xyz) / max(aPlace.w, 0.001);
    mvPosition.xy += axis * corner.y * aPlace.w * reach + vec2(-axis.y, axis.x) * corner.x * aPlace.w;
  } else {
    corner = mat2(c, s, -s, c) * corner;
    if (stretch < 0.0) corner.x *= cos(aTrail.x * 6.0);
    mvPosition.xy += corner * aPlace.w;
  }
  vec2 cell = vec2(mod(index, 4.0), 3.0 - floor(index / 4.0));
  vUv = (cell + uv * 0.96 + 0.02) / 4.0;
  vColor = aColor;
  mvPosition.xyz *= 1.0 - min(0.25, aPlace.w * 0.3 / max(0.01, length(mvPosition.xyz)));
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const fragmentShader = `
varying vec2 vUv; varying vec4 vColor;
uniform sampler2D uAtlas; uniform vec3 uLight; uniform float uAdditive;
#include <common>
#include <fog_pars_fragment>
void main() {
  vec4 texel = texture2D(uAtlas, vUv);
  float alpha = texel.a * vColor.a;
  if (alpha < 0.003) discard;
  vec3 color = vColor.rgb * mix(texel.rgb * uLight, vec3(1.0), uAdditive);
  gl_FragColor = vec4(uAdditive > 0.5 ? color * alpha : color, uAdditive > 0.5 ? 1.0 : alpha);
  if (uAdditive < 0.5) {
    #include <fog_fragment>
  }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const tint = new THREE.Color();

export class Particles {
  constructor(scene, { capacity = 2000, additive = false, order = 6 } = {}) {
    atlas ||= paintAtlas();
    this.capacity = capacity;
    this.limit = capacity;
    const quad = new THREE.PlaneGeometry(1, 1);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute("position", quad.attributes.position);
    geometry.setAttribute("uv", quad.attributes.uv);
    const buffer = (size) => new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(THREE.DynamicDrawUsage);
    this.place = buffer(4);
    this.color = buffer(4);
    this.trail = buffer(4);
    this.frame = buffer(2);
    geometry.setAttribute("aPlace", this.place);
    geometry.setAttribute("aColor", this.color);
    geometry.setAttribute("aTrail", this.trail);
    geometry.setAttribute("aFrame", this.frame);
    geometry.instanceCount = 0;
    this.uniforms = { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uAtlas: { value: atlas }, uLight: { value: new THREE.Color(1, 1, 1) }, uAdditive: { value: additive ? 1 : 0 } };
    const material = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: true, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: this.uniforms, vertexShader, fragmentShader });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    scene.add(this.mesh);
    this.active = [];
  }

  spawn({ x, y, z, vx = 0, vy = 0, vz = 0, life = 1, size = 0.1, grow = 1, color = "#ffffff", fade = null, power = 1, alpha = 1, gravity = 0, drag = 0, frame = "dot", spin = 0, rot = Math.random() * 6.28, stretch = 0, tumble = false, floor = null, bounce = 0, wander = 0, delay = 0, attract = null, ease = 0.12 }) {
    if (this.active.length >= Math.min(this.limit, this.capacity)) return null;
    tint.set(color);
    const [r, g, b] = [tint.r * power, tint.g * power, tint.b * power];
    let to = [r, g, b];
    if (fade) {
      tint.set(fade);
      to = [tint.r * power, tint.g * power, tint.b * power];
    }
    const p = { x, y, z, vx, vy, vz, age: -delay, life, size, grow, r, g, b, to, alpha, gravity, drag, frame: FRAMES[frame], spin, rot, stretch, tumble, floor, bounce, wander, attract, ease, seed: Math.random() * 100 };
    this.active.push(p);
    return p;
  }

  update(dt) {
    let count = 0;
    const list = this.active;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      p.age += dt;
      if (p.age >= p.life) continue;
      list[count] = p;
      if (p.age < 0) {
        this.place.setXYZW(count, 0, -999, 0, 0);
        this.color.setXYZW(count, 0, 0, 0, 0);
        count++;
        continue;
      }
      const k = p.age / p.life;
      if (p.drag) {
        const d = Math.exp(-p.drag * dt);
        p.vx *= d;
        p.vy *= d;
        p.vz *= d;
      }
      p.vy -= p.gravity * dt;
      if (p.wander) {
        p.vx += Math.sin(p.age * 2.3 + p.seed) * p.wander * dt;
        p.vz += Math.cos(p.age * 1.9 + p.seed * 1.7) * p.wander * dt;
        p.vy += Math.sin(p.age * 3.1 + p.seed * 2.3) * p.wander * 0.4 * dt;
      }
      if (p.attract) {
        const { x, y, z, pull = 4, turn = 0 } = p.attract;
        const [dx, dy, dz] = [x - p.x, y - p.y, z - p.z];
        p.vx += (dx * pull - dz * turn) * dt;
        p.vy += dy * pull * dt;
        p.vz += (dz * pull + dx * turn) * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.floor !== null && p.y < p.floor) {
        p.y = p.floor;
        p.vy = Math.abs(p.vy) * p.bounce;
        p.vx *= 0.55;
        p.vz *= 0.55;
        p.spin *= 0.4;
      }
      p.rot += p.spin * dt;
      const size = p.size * (1 + (p.grow - 1) * (1 - (1 - k) * (1 - k)));
      const alpha = p.alpha * Math.min(1, k / p.ease) * Math.min(1, (1 - k) / 0.45);
      this.place.setXYZW(count, p.x, p.y, p.z, size);
      this.color.setXYZW(count, p.r + (p.to[0] - p.r) * k, p.g + (p.to[1] - p.g) * k, p.b + (p.to[2] - p.b) * k, alpha);
      if (p.tumble) this.trail.setXYZW(count, p.age * 0.5 + p.seed, 0, 0, -1);
      else this.trail.setXYZW(count, p.vx, p.vy, p.vz, p.stretch);
      this.frame.setXY(count, p.frame, p.rot);
      count++;
    }
    list.length = count;
    this.mesh.geometry.instanceCount = count;
    this.mesh.visible = count > 0;
    for (const attribute of [this.place, this.color, this.trail, this.frame]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, count * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
