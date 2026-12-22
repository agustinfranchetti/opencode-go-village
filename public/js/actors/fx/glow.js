import * as THREE from "three";

const CAPACITY = 320;

export function createGlow(scene, capacity = CAPACITY) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = quad.index;
  geometry.setAttribute("position", quad.attributes.position);
  geometry.setAttribute("uv", quad.attributes.uv);
  const place = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const tint = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("place", place);
  geometry.setAttribute("tint", tint);
  geometry.instanceCount = 0;
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
    vertexShader: `attribute vec4 place; attribute vec4 tint; varying vec2 vUv; varying vec4 vTint;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv * 2.0 - 1.0; vTint = tint;
        float flatness = step(tint.a, 0.0);
        vec4 mvPosition;
        if (flatness > 0.5) mvPosition = viewMatrix * vec4(place.xyz + vec3(position.x, 0.0, -position.y) * place.w, 1.0);
        else { mvPosition = viewMatrix * vec4(place.xyz, 1.0); mvPosition.xy += position.xy * place.w; }
        mvPosition.xyz *= flatness > 0.5 ? 0.985 : 1.0 - min(0.7, place.w * 0.5 / max(0.001, length(mvPosition.xyz)));
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `varying vec2 vUv; varying vec4 vTint;
      #include <fog_pars_fragment>
      void main() {
        float d = length(vUv);
        float falloff = pow(max(0.0, 1.0 - d), 2.2) + 0.55 * exp(-d * d * 28.0) * step(0.0, vTint.a);
        vec4 color = vec4(vTint.rgb * falloff * abs(vTint.a), 1.0);
        gl_FragColor = color;
        #ifdef USE_FOG
          #ifdef FOG_EXP2
            gl_FragColor.rgb *= exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
          #else
            gl_FragColor.rgb *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
          #endif
        #endif
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 8;
  scene.add(mesh);
  let count = 0;
  const c = new THREE.Color();
  const put = (x, y, z, size, color, alpha) => {
    if (count >= capacity) return;
    c.set(color);
    place.setXYZW(count, x, y, z, size);
    tint.setXYZW(count, c.r, c.g, c.b, alpha);
    count++;
  };
  return {
    mesh,
    begin() {
      count = 0;
    },
    halo: (x, y, z, size, color, strength = 1) => put(x, y, z, size, color, Math.max(1e-4, strength)),
    pool: (x, y, z, size, color, strength = 1) => put(x, y, z, size, color, -Math.max(1e-4, strength)),
    end() {
      geometry.instanceCount = count;
      mesh.visible = count > 0;
      place.needsUpdate = true;
      tint.needsUpdate = true;
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}
