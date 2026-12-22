import * as THREE from "three";

export function createActorMaterial({ rim = 0.55, side = THREE.FrontSide } = {}) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side });
  material.userData.glow = { value: 1 };
  material.userData.rim = { value: rim };
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uActorGlow = material.userData.glow;
    shader.uniforms.uActorRim = material.userData.rim;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 surface;\nvarying vec2 vSurface;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvSurface = surface;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vSurface;\nuniform float uActorGlow;\nuniform float uActorRim;")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = roughness * vSurface.x;")
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += diffuseColor.rgb * vSurface.y * uActorGlow;")
      .replace(
        "#include <opaque_fragment>",
        `float actorFacing = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
        vec3 actorSky = reflectedLight.indirectDiffuse + reflectedLight.directDiffuse * 0.35;
        outgoingLight += actorSky * pow(actorFacing, 3.0) * uActorRim;
        #include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => "actor-surface";
  return material;
}

let shared = null;
export function actorMaterial() {
  shared ||= createActorMaterial();
  return shared;
}
