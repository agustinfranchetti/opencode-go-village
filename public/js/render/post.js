import { BufferGeometry, Camera, DepthTexture, Float32BufferAttribute, HalfFloatType, LinearFilter, Matrix4, Mesh, NoBlending, NoToneMapping, Scene, ShaderMaterial, UnsignedIntType, Vector2, Vector3, WebGLRenderTarget } from "three";

const vertexShader = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";

const occlusionShader = `
varying vec2 vUv;
uniform sampler2D tDepth;
uniform mat4 uUnproject;
uniform mat4 uProject;
uniform vec2 uTexel;
uniform float uRadius;
vec3 viewAt(vec2 uv) {
  vec4 p = uUnproject * vec4(vec3(uv, texture2D(tDepth, uv).r) * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
void main() {
  vec3 p = viewAt(vUv);
  if (p.z < -170.0) { gl_FragColor = vec4(1.0); return; }
  vec3 r = viewAt(vUv + vec2(uTexel.x, 0.0)) - p;
  vec3 l = p - viewAt(vUv - vec2(uTexel.x, 0.0));
  vec3 t = viewAt(vUv + vec2(0.0, uTexel.y)) - p;
  vec3 b = p - viewAt(vUv - vec2(0.0, uTexel.y));
  vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b));
  float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
  float reach = uRadius * uProject[1][1] / -p.z * 0.5;
  reach = clamp(reach, uTexel.y * 3.0, 0.12);
  float sum = 0.0;
  for (int i = 0; i < SAMPLES; i++) {
    float k = (float(i) + 0.5) / float(SAMPLES);
    float a = spin + float(i) * 2.3999632;
    vec2 uv = vUv + vec2(cos(a) * uTexel.x / uTexel.y, sin(a)) * reach * sqrt(k);
    vec3 v = viewAt(uv) - p;
    float d = length(v);
    sum += max(0.0, dot(v / max(d, 0.0001), n) - 0.12) * (1.0 - smoothstep(uRadius * 0.6, uRadius * 1.8, d));
  }
  float ao = 1.0 - sum / float(SAMPLES) * 1.75;
  gl_FragColor = vec4(clamp(ao, 0.0, 1.0), 0.0, 0.0, 1.0);
}
`;

const downShader = `
varying vec2 vUv;
uniform sampler2D tSource;
uniform vec2 uTexel;
uniform float uThreshold;
void main() {
  vec3 c = texture2D(tSource, vUv).rgb * 4.0;
  c += texture2D(tSource, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  c += texture2D(tSource, vUv + uTexel * vec2(-1.0, 1.0)).rgb;
  c += texture2D(tSource, vUv + uTexel * vec2(1.0, -1.0)).rgb;
  c += texture2D(tSource, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
  c = min(c / 8.0, vec3(24.0));
  if (uThreshold > 0.0) {
    float peak = max(c.r, max(c.g, c.b));
    c *= smoothstep(uThreshold, uThreshold * 2.2, peak);
  }
  gl_FragColor = vec4(c, 1.0);
}
`;

const upShader = `
varying vec2 vUv;
uniform sampler2D tSource;
uniform sampler2D tBase;
uniform vec2 uTexel;
void main() {
  vec3 c = vec3(0.0);
  c += texture2D(tSource, vUv + uTexel * vec2(-2.0, 0.0)).rgb;
  c += texture2D(tSource, vUv + uTexel * vec2(2.0, 0.0)).rgb;
  c += texture2D(tSource, vUv + uTexel * vec2(0.0, 2.0)).rgb;
  c += texture2D(tSource, vUv + uTexel * vec2(0.0, -2.0)).rgb;
  c += texture2D(tSource, vUv + uTexel * vec2(1.0, 1.0)).rgb * 2.0;
  c += texture2D(tSource, vUv + uTexel * vec2(-1.0, 1.0)).rgb * 2.0;
  c += texture2D(tSource, vUv + uTexel * vec2(1.0, -1.0)).rgb * 2.0;
  c += texture2D(tSource, vUv + uTexel * vec2(-1.0, -1.0)).rgb * 2.0;
  gl_FragColor = vec4(c / 12.0 * 0.85 + texture2D(tBase, vUv).rgb, 1.0);
}
`;

const finalShader = `
varying vec2 vUv;
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tOcclusion;
uniform sampler2D tBloom;
uniform sampler2D tSoft;
uniform vec2 uTexel;
uniform vec4 uLens;
uniform vec4 uGrade;
uniform vec4 uSunSpot;
uniform vec3 uSunTint;
uniform vec4 uRange;
uniform float uTimeSeed;
float linearDepth(vec2 uv) {
  float z = texture2D(tDepth, uv).r * 2.0 - 1.0;
  return 2.0 * uRange.x * uRange.y / (uRange.y + uRange.x - z * (uRange.y - uRange.x));
}
vec3 filmic(vec3 x) {
  const mat3 inputMatrix = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 outputMatrix = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  x = inputMatrix * x;
  x = (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.4329510) + 0.238081);
  return clamp(outputMatrix * x, 0.0, 1.0);
}
void main() {
  vec3 color = texture2D(tColor, vUv).rgb;
  float depth = linearDepth(vUv);
#ifdef OCCLUSION
  float ao = 0.0;
  float total = 0.0;
  for (int y = -1; y <= 2; y++) {
    for (int x = -1; x <= 2; x++) {
      vec2 uv = vUv + (vec2(float(x), float(y)) - 0.5) * uTexel * 2.0;
      float w = exp(-abs(linearDepth(uv) - depth) / (0.02 * depth + 0.06));
      ao += texture2D(tOcclusion, uv).r * w;
      total += w;
    }
  }
  ao = mix(1.0, ao / max(total, 0.001), 1.0 - smoothstep(90.0, 160.0, depth));
  color *= mix(vec3(0.24, 0.20, 0.32), vec3(1.0), ao);
#endif
#ifdef BLOOM
  float blur = smoothstep(0.0, 1.0, (abs(depth - uLens.x) - uLens.y) / max(uLens.z, 0.001)) * uLens.w;
  color = mix(color, texture2D(tSoft, vUv).rgb, blur);
  color += texture2D(tBloom, vUv).rgb * uGrade.y;
  if (uSunSpot.z > 0.001) {
    vec2 ray = (uSunSpot.xy - vUv) / 14.0;
    vec3 shaft = vec3(0.0);
    vec2 uv = vUv + ray * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    for (int i = 0; i < 14; i++) {
      shaft += texture2D(tSoft, clamp(uv, 0.0, 1.0)).rgb * step(uRange.y * 0.6, linearDepth(clamp(uv, 0.0, 1.0)));
      uv += ray;
    }
    color += shaft / 14.0 * uSunTint * uSunSpot.z;
  }
#endif
  color *= uGrade.x;
  color = filmic(color);
  float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
  color = mix(vec3(luma), color, uGrade.z);
  color = mix(color, color * vec3(0.95, 0.98, 1.08), (1.0 - luma) * 0.55);
  color = mix(color, color * vec3(1.05, 1.01, 0.92), luma * 0.7);
  vec2 q = vUv - 0.5;
  color *= 1.0 - smoothstep(0.12, 0.62, dot(q, q) * 1.55) * 0.55;
  float lid = smoothstep(0.0, 0.05, 0.56 * (1.0 - uGrade.w) - abs(q.y) + (1.0 - uGrade.w) * 0.12 * cos(q.x * 3.1));
  color *= uGrade.w > 0.001 ? lid : 1.0;
  color = mix(color * 12.92, 1.055 * pow(max(color, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, color));
  color += (fract(sin(dot(gl_FragCoord.xy + uTimeSeed, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 160.0;
  gl_FragColor = vec4(color, 1.0);
}
`;

const LEVELS = {
  high: { samples: 4, mips: 5, occlusion: 12 },
  medium: { samples: 2, mips: 4, occlusion: 8 },
  low: { samples: 0, mips: 0, occlusion: 0 },
};

export function createPost(renderer) {
  const scene = new Scene();
  const camera = new Camera();
  const triangle = new BufferGeometry();
  triangle.setAttribute("position", new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  triangle.setAttribute("uv", new Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const quad = new Mesh(triangle);
  quad.frustumCulled = false;
  scene.add(quad);
  renderer.toneMapping = NoToneMapping;

  const material = (fragmentShader, uniforms, defines = {}) => new ShaderMaterial({ vertexShader, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, blending: NoBlending });
  const down = material(downShader, { tSource: { value: null }, uTexel: { value: new Vector2() }, uThreshold: { value: 0 } });
  const up = material(upShader, { tSource: { value: null }, tBase: { value: null }, uTexel: { value: new Vector2() } });
  const occlusion = material(occlusionShader, { tDepth: { value: null }, uUnproject: { value: new Matrix4() }, uProject: { value: new Matrix4() }, uTexel: { value: new Vector2() }, uRadius: { value: 0.55 } }, { SAMPLES: 12 });
  const final = material(finalShader, {
    tColor: { value: null },
    tDepth: { value: null },
    tOcclusion: { value: null },
    tBloom: { value: null },
    tSoft: { value: null },
    uTexel: { value: new Vector2() },
    uLens: { value: { x: 30, y: 10, z: 60, w: 0 } },
    uGrade: { value: { x: 1, y: 0.5, z: 1.12, w: 0 } },
    uSunSpot: { value: { x: 0, y: 0, z: 0, w: 0 } },
    uSunTint: { value: { x: 1, y: 0.8, z: 0.6 } },
    uRange: { value: { x: 0.1, y: 500, z: 0, w: 0 } },
    uTimeSeed: { value: 0 },
  });

  let level = LEVELS.high;
  let main = null;
  let shade = null;
  let mips = [];
  let ups = [];
  const size = new Vector2(1, 1);
  const spot = new Vector3();
  const target = (w, h, options = {}) => new WebGLRenderTarget(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, ...options });

  const release = () => {
    main?.depthTexture?.dispose();
    for (const t of [main, shade, ...mips, ...ups]) t?.dispose();
    main = shade = null;
    mips = [];
    ups = [];
  };

  const allocate = () => {
    release();
    main = target(size.x, size.y, { depthBuffer: true, samples: level.samples });
    main.depthTexture = new DepthTexture(size.x, size.y, UnsignedIntType);
    if (level.occlusion) shade = target(size.x / 2, size.y / 2);
    for (let i = 0; i < level.mips; i++) mips.push(target(size.x / 2 ** (i + 1), size.y / 2 ** (i + 1)));
    for (let i = 1; i < level.mips - 1; i++) ups.push(target(size.x / 2 ** (i + 1), size.y / 2 ** (i + 1)));
  };

  const pass = (mat, output) => {
    quad.material = mat;
    renderer.setRenderTarget(output);
    renderer.render(scene, camera);
  };

  return {
    grade: final.uniforms.uGrade.value,
    lens: final.uniforms.uLens.value,
    setQuality(quality) {
      level = LEVELS[quality];
      final.defines = { ...(level.occlusion ? { OCCLUSION: "" } : {}), ...(level.mips ? { BLOOM: "" } : {}) };
      final.needsUpdate = true;
      occlusion.defines.SAMPLES = Math.max(1, level.occlusion);
      occlusion.needsUpdate = true;
      if (main) allocate();
    },
    setSize(w, h) {
      size.set(Math.max(1, Math.floor(w)), Math.max(1, Math.floor(h)));
      allocate();
    },
    render(world, view, { sunDirection, sunTint, shafts, seed }) {
      renderer.setRenderTarget(main);
      renderer.render(world, view);
      const u = final.uniforms;
      if (level.occlusion) {
        const o = occlusion.uniforms;
        o.tDepth.value = main.depthTexture;
        o.uUnproject.value.copy(view.projectionMatrixInverse);
        o.uProject.value.copy(view.projectionMatrix);
        o.uTexel.value.set(1 / shade.width, 1 / shade.height);
        pass(occlusion, shade);
        u.tOcclusion.value = shade.texture;
      }
      if (level.mips) {
        let source = main;
        mips.forEach((mip, i) => {
          down.uniforms.tSource.value = source.texture;
          down.uniforms.uTexel.value.set(1 / source.width, 1 / source.height);
          down.uniforms.uThreshold.value = i === 1 ? 1.15 : 0;
          pass(down, mip);
          source = mip;
        });
        for (let i = ups.length - 1; i >= 0; i--) {
          up.uniforms.tSource.value = source.texture;
          up.uniforms.tBase.value = mips[i + 1].texture;
          up.uniforms.uTexel.value.set(1 / source.width, 1 / source.height);
          pass(up, ups[i]);
          source = ups[i];
        }
        u.tBloom.value = source.texture;
        u.tSoft.value = mips[0].texture;
        spot.copy(view.position).addScaledVector(sunDirection, 100).project(view);
        const ahead = spot.z < 1 ? Math.max(0, 1 - Math.max(Math.abs(spot.x), Math.abs(spot.y)) / 1.6) : 0;
        Object.assign(u.uSunSpot.value, { x: spot.x * 0.5 + 0.5, y: spot.y * 0.5 + 0.5, z: ahead * shafts });
        Object.assign(u.uSunTint.value, { x: sunTint.r, y: sunTint.g, z: sunTint.b });
      }
      u.tColor.value = main.texture;
      u.tDepth.value = main.depthTexture;
      u.uTexel.value.set(1 / size.x, 1 / size.y);
      u.uRange.value.x = view.near;
      u.uRange.value.y = view.far;
      u.uTimeSeed.value = seed % 61;
      pass(final, null);
    },
    dispose() {
      release();
      for (const m of [down, up, occlusion, final]) m.dispose();
      triangle.dispose();
    },
  };
}
