import { DynamicDrawUsage, Frustum, InstancedBufferAttribute, InstancedMesh, Matrix4, Sphere } from "three";

const HIDDEN = new Matrix4().makeScale(0, 0, 0);
const sphere = new Sphere();
const projection = new Matrix4();
const seen = new Matrix4();

export class Sight {
  constructor() {
    this.frustum = new Frustum();
    this.version = 0;
    this.eye = { x: 0, y: 0, z: 0 };
    this.shadow = null;
    this.stamp = "";
  }

  aim(camera, shadow, near) {
    camera.updateMatrixWorld();
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const stamp = `${near}|${shadow.x.toFixed(1)}|${shadow.y.toFixed(1)}|${shadow.span.toFixed(1)}|${shadow.right.x.toFixed(3)}|${shadow.upward.y.toFixed(3)}`;
    if (this.stamp === stamp && projection.elements.every((v, i) => Math.abs(v - seen.elements[i]) < 1e-5)) return;
    this.stamp = stamp;
    seen.copy(projection);
    this.frustum.setFromProjectionMatrix(projection);
    this.eye = { x: camera.position.x, y: camera.position.y, z: camera.position.z };
    this.shadow = shadow;
    this.near = near;
    this.version++;
  }

  casts(x, y, z, radius) {
    const { right, upward, span, x: ox, y: oy } = this.shadow;
    return Math.abs(x * right.x + y * right.y + z * right.z - ox) < span + radius && Math.abs(x * upward.x + y * upward.y + z * upward.z - oy) < span + radius;
  }
}

export class Instances {
  constructor(parent, layers, capacity, { radius = 1, middle = 0.5, reach = Infinity, casts = true } = {}) {
    Object.assign(this, { parent, layers, radius, middle, reach, casts, free: [], used: 0, dirty: true, version: -1, share: 1 });
    this.matrices = new Float32Array(0);
    this.life = new Float32Array(0);
    this.meshes = [];
    this.allocate(capacity);
  }

  allocate(capacity) {
    const keep = (old, size) => {
      const next = new Float32Array(size);
      next.set(old);
      return next;
    };
    this.capacity = capacity;
    this.matrices = keep(this.matrices, capacity * 16);
    this.life = keep(this.life, capacity * 4);
    this.clear();
    const buffers = () => ({
      matrix: new InstancedBufferAttribute(new Float32Array(capacity * 16), 16).setUsage(DynamicDrawUsage),
      life: new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage),
    });
    this.near = buffers();
    this.far = buffers();
    const build = (geometry, layer, buffer, casts, counted) => {
      const own = geometry.clone();
      own.setAttribute("aLife", buffer.life);
      const mesh = new InstancedMesh(own, layer.material, 1);
      mesh.instanceMatrix = buffer.matrix;
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      mesh.castShadow = casts;
      mesh.receiveShadow = true;
      if (layer.depth) mesh.customDepthMaterial = layer.depth;
      mesh.onBeforeRender = () => (mesh.count = this[counted]);
      mesh.onBeforeShadow = () => (mesh.count = this.shadowed);
      mesh.count = 0;
      this.parent.add(mesh);
      this.meshes.push(mesh);
    };
    this.nearCount = this.farCount = this.shadowed = 0;
    for (const layer of this.layers) {
      build(layer.geometry, layer, this.near, false, "nearCount");
      build(layer.lod ?? layer.geometry, layer, this.far, this.casts, "farCount");
    }
    this.dirty = true;
  }

  claim() {
    const slot = this.free.pop() ?? this.used++;
    if (slot >= this.capacity) this.allocate(Math.ceil(this.capacity * 1.6) + 16);
    return slot;
  }

  release(slot) {
    this.write(slot, HIDDEN, 0, -99, 0, 0);
    this.free.push(slot);
  }

  write(slot, matrix, tint, shaken, fullness, growth) {
    matrix.toArray(this.matrices, slot * 16);
    const at = slot * 4;
    this.life[at] = tint;
    this.life[at + 1] = shaken;
    this.life[at + 2] = fullness;
    this.life[at + 3] = growth;
    this.dirty = true;
  }

  copy(slot, buffer, index) {
    const { matrices, life } = this;
    const m = buffer.matrix.array;
    const l = buffer.life.array;
    for (let i = 0, a = slot * 16, b = index * 16; i < 16; i++) m[b + i] = matrices[a + i];
    for (let i = 0, a = slot * 4, b = index * 4; i < 4; i++) l[b + i] = life[a + i];
  }

  upload(buffer, count) {
    for (const [attribute, size] of [[buffer.matrix, 16], [buffer.life, 4]]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, count * size);
      attribute.needsUpdate = count > 0;
    }
  }

  cull(sight) {
    if (!this.dirty && this.version === sight.version) return;
    this.dirty = false;
    this.version = sight.version;
    const { matrices, near, far, reach, middle } = this;
    const { eye, frustum } = sight;
    const limit = sight.near * sight.near;
    const end = reach * reach;
    const total = Math.floor(this.used * this.share);
    const waiting = [];
    let closeBy = 0;
    let visible = 0;
    for (let slot = 0; slot < total; slot++) {
      const o = slot * 16;
      const size = Math.hypot(matrices[o + 4], matrices[o + 5], matrices[o + 6]);
      if (size < 1e-3) continue;
      const x = matrices[o + 12];
      const y = matrices[o + 13] + middle * size;
      const z = matrices[o + 14];
      const radius = this.radius * size;
      const distance = (x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2;
      sphere.center.set(x, y, z);
      sphere.radius = radius;
      const shows = distance < end && frustum.intersectsSphere(sphere);
      const casts = this.casts && sight.casts(x, y, z, radius);
      if (shows && distance < limit) {
        this.copy(slot, near, closeBy++);
        if (casts) waiting.push(slot);
      } else if (shows) this.copy(slot, far, visible++);
      else if (casts) waiting.push(slot);
    }
    this.nearCount = closeBy;
    this.farCount = visible;
    this.shadowed = visible;
    for (const slot of waiting) this.copy(slot, far, this.shadowed++);
    this.meshes.forEach((mesh, i) => {
      mesh.visible = i % 2 ? this.shadowed > 0 : closeBy > 0;
    });
    this.upload(near, closeBy);
    this.upload(far, this.shadowed);
  }

  clear() {
    for (const mesh of this.meshes) {
      this.parent.remove(mesh);
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.meshes = [];
  }

  dispose() {
    this.clear();
  }
}
