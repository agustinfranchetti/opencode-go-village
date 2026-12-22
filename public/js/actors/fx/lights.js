import * as THREE from "three";

const COUNTS = { high: 3, medium: 2, low: 1 };
const pools = new WeakMap();

class LightPool {
  constructor(scene, camera, quality) {
    this.scene = scene;
    this.camera = camera;
    this.requests = new Map();
    this.lights = Array.from({ length: COUNTS[quality] ?? 2 }, () => {
      const light = new THREE.PointLight(0xffffff, 0, 8, 1.7);
      light.position.set(0, -60, 0);
      scene.add(light);
      return light;
    });
  }

  assign() {
    const wanted = [...this.requests.values()].flat().sort((a, b) => a.score - b.score);
    this.lights.forEach((light, i) => {
      const r = wanted[i];
      light.intensity = r ? r.intensity : 0;
      if (!r) return;
      light.position.set(r.x, r.y, r.z);
      light.color.set(r.color);
      light.distance = r.range;
    });
  }

  dispose() {
    for (const light of this.lights) {
      light.removeFromParent();
      light.dispose();
    }
  }
}

export function lightsFor(owner, { scene, camera, quality = "high" }) {
  if (!pools.has(scene)) pools.set(scene, { pool: new LightPool(scene, camera, quality), users: 0 });
  const entry = pools.get(scene);
  entry.users++;
  const { pool } = entry;
  let mine = [];
  return {
    begin() {
      mine = [];
    },
    request(x, y, z, color, intensity, range, priority = 1) {
      const { position } = camera;
      mine.push({ x, y, z, color, intensity, range, score: Math.hypot(position.x - x, position.y - y, position.z - z) / priority });
    },
    end() {
      pool.requests.set(owner, mine);
      pool.assign();
    },
    dispose() {
      pool.requests.delete(owner);
      if (--entry.users > 0) return;
      pool.dispose();
      pools.delete(scene);
    },
  };
}
