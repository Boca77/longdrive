import {
  type Camera,
  Color,
  DepthTexture,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  Mesh,
  NearestFilter,
  NoBlending,
  OrthographicCamera,
  type PerspectiveCamera,
  PlaneGeometry,
  RawShaderMaterial,
  RGBAFormat,
  Scene,
  UnsignedIntType,
  Vector2,
  Vector3,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { NOISE_GLSL, SKY_GLSL, skyUniforms } from './light';

const VERT = /* glsl */ `
in vec3 position;
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const HEAD = /* glsl */ `
precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 outColor;
`;

const HAZE_GLSL = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tDepth;
uniform vec3 uRayBL; uniform vec3 uRayX; uniform vec3 uRayY; uniform vec3 uForward;
uniform vec3 uEye;
uniform float uNear; uniform float uFar;
uniform float uHaze;
${SKY_GLSL}
// Scene colour behind the air in between, and how deep it lies.
vec4 hazed() {
  vec3 c = texture(tScene, vUv).rgb;
  float d = texture(tDepth, vUv).r;
  vec3 ray = uRayBL + uRayX * vUv.x + uRayY * vUv.y;
  vec3 dir = normalize(ray);
  float z = uNear * uFar / (uFar - d * (uFar - uNear));
  float dist = z / max(dot(dir, uForward), 1e-3);
  if (d < 0.999999) {
    // Exponential haze that thins with altitude, taking on the colour of the sky behind it.
    float y = uEye.y + dir.y * dist * 0.5;
    float density = 0.00098 * uHaze * exp(-max(y, 0.0) * 0.0085);
    float f = 1.0 - exp(-pow(dist * density, 1.18));
    vec3 haze = skyColor(normalize(vec3(dir.x, abs(dir.y) * 0.35 + 0.015, dir.z)));
    c = mix(c, haze * vec3(0.93, 0.97, 1.05), f * 0.94);
  }
  return vec4(min(c, vec3(24.0)), z);
}
`;

/** Atmospheric haze from depth, plus circle of confusion in alpha. */
const HAZE = /* glsl */ `${HEAD}${HAZE_GLSL}
uniform vec4 uLens; // focus distance, far falloff, near falloff, strength
void main() {
  vec4 c = hazed();
  float z = c.a;
  float coc = 0.0;
  if (uLens.w > 0.0) {
    float far = smoothstep(0.0, 1.0, (z - uLens.x) / uLens.y);
    float near = smoothstep(0.0, 1.0, (uLens.x - z) / uLens.z);
    coc = max(far, near) * uLens.w;
  }
  outColor = vec4(c.rgb, coc);
}
`;

/** Half-resolution disc blur weighted so sharp foreground never bleeds outwards. */
const LENS = /* glsl */ `${HEAD}
uniform sampler2D tInput;
uniform vec2 uTexel;
uniform float uRadius;
${NOISE_GLSL}
void main() {
  vec4 mid = texture(tInput, vUv);
  vec3 sum = mid.rgb;
  float total = 1.0;
  float a = hash12(gl_FragCoord.xy) * 6.2832;
  float coc = mid.a;
  for (int i = 1; i < 28; i++) {
    float r = sqrt(float(i) / 28.0);
    a += 2.39996;
    vec4 s = texture(tInput, vUv + vec2(cos(a), sin(a)) * r * uRadius * uTexel);
    float w = smoothstep(r - 0.2, r + 0.2, s.a + 0.02);
    // Bright points bloom into soft bokeh.
    w *= 1.0 + min(dot(s.rgb, vec3(0.33)), 3.0) * 0.6;
    sum += s.rgb * w;
    total += w;
    coc = max(coc, s.a * step(r, s.a));
  }
  outColor = vec4(sum / total, coc);
}
`;

const BRIGHT = /* glsl */ `${HEAD}
uniform sampler2D tInput;
uniform vec2 uTexel;
void main() {
  vec3 c = vec3(0.0);
  c += texture(tInput, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
  c += texture(tInput, vUv + uTexel * vec2(1.0, -1.0)).rgb;
  c += texture(tInput, vUv + uTexel * vec2(-1.0, 1.0)).rgb;
  c += texture(tInput, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  c *= 0.25;
  float l = max(c.r, max(c.g, c.b));
  outColor = vec4(c * smoothstep(0.85, 1.9, l), 1.0);
}
`;

const BLUR = /* glsl */ `${HEAD}
uniform sampler2D tInput;
uniform vec2 uStep;
void main() {
  vec3 c = texture(tInput, vUv).rgb * 0.1964;
  c += (texture(tInput, vUv + uStep * 1.411).rgb + texture(tInput, vUv - uStep * 1.411).rgb) * 0.2969;
  c += (texture(tInput, vUv + uStep * 3.294).rgb + texture(tInput, vUv - uStep * 3.294).rgb) * 0.0945;
  c += (texture(tInput, vUv + uStep * 5.176).rgb + texture(tInput, vUv - uStep * 5.176).rgb) * 0.0104;
  outColor = vec4(c, 1.0);
}
`;

const GRADE_GLSL = /* glsl */ `
uniform vec2 uResolution;
uniform float uTime;
uniform float uFade;
uniform vec3 uFadeColor;
${NOISE_GLSL}
// Hue-preserving shoulder: keeps the flat palette clean right up to the highlights.
vec3 tonemap(vec3 c) {
  float peak = max(c.r, max(c.g, c.b));
  const float start = 0.68;
  if (peak > start) {
    float d = 1.0 - start;
    float np = 1.0 - d * d / (peak + d - start);
    c *= np / peak;
    c = mix(c, vec3(np), 1.0 - 1.0 / (0.13 * (peak - np) + 1.0));
  }
  return c;
}
vec4 graded(vec3 c) {
  c *= 0.92;

  // Grade: cool the shadows, warm the lights, keep colour rich.
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, 1.13);
  c += vec3(0.012, 0.010, 0.030) * (1.0 - smoothstep(0.0, 0.32, l));
  c *= mix(vec3(0.965, 0.985, 1.05), vec3(1.03, 1.0, 0.95), smoothstep(0.04, 0.6, l));
  c = tonemap(max(c, 0.0));

  vec2 q = (vUv - 0.5) * vec2(min(uResolution.x / uResolution.y, 1.9), 1.0);
  c *= 1.0 - 0.30 * smoothstep(0.42, 1.18, length(q));

  c = mix(c, uFadeColor, uFade);
  c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c += (hash12(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * 0.017;
  return vec4(c, 1.0);
}
`;

const FINISH = /* glsl */ `${HEAD}${GRADE_GLSL}
uniform sampler2D tInput;
uniform sampler2D tLens;
uniform sampler2D tBloom;
uniform float uLensOn;
uniform float uBloomOn;
void main() {
  vec4 src = texture(tInput, vUv);
  vec3 c = src.rgb;
  if (uLensOn > 0.0) {
    // Four overlapping taps hide the half-resolution grid and the sampling noise.
    vec2 t = 0.85 / vec2(textureSize(tLens, 0));
    vec4 l = 0.25 * (texture(tLens, vUv + t * vec2(0.4, 1.0)) + texture(tLens, vUv + t * vec2(-1.0, 0.4))
                   + texture(tLens, vUv + t * vec2(-0.4, -1.0)) + texture(tLens, vUv + t * vec2(1.0, -0.4)));
    c = mix(c, l.rgb, smoothstep(0.05, 0.32, max(l.a, src.a)));
  }
  if (uBloomOn > 0.0) c += texture(tBloom, vUv).rgb * 0.42;
  outColor = graded(c);
}
`;

/** Haze and grade in one go, for when there is nothing to do in between. */
const DIRECT = /* glsl */ `${HEAD}${HAZE_GLSL}${GRADE_GLSL}
void main() { outColor = graded(hazed().rgb); }
`;

export interface PipelineOptions {
  samples: number;
  bloom: boolean;
  lens: boolean;
}

/** Scene to screen: HDR scene, haze, lens blur, bloom, grade. */
export class Pipeline {
  private readonly fsScene = new Scene();
  private readonly fsCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad: Mesh<PlaneGeometry, RawShaderMaterial>;
  private sceneTarget!: WebGLRenderTarget;
  /** Missing when the scene goes to the screen in one pass. */
  private hazeTarget: WebGLRenderTarget | null = null;
  private lensTarget: WebGLRenderTarget | null = null;
  private bloomA: WebGLRenderTarget | null = null;
  private bloomB: WebGLRenderTarget | null = null;
  private options: PipelineOptions = { samples: 4, bloom: true, lens: true };
  private width = 1;
  private height = 1;
  private scale = 1;

  /** Focus distance, far falloff, near falloff, strength 0..1. */
  readonly lens = { focus: 8, far: 320, near: 6, strength: 0.4, radius: 7 };
  /** 0 clear .. 1 fully faded to {@link fadeColor}. */
  fade = 0;
  readonly fadeColor = new Color(0x2a1f33);

  private readonly haze: RawShaderMaterial;
  private readonly lensPass: RawShaderMaterial;
  private readonly bright: RawShaderMaterial;
  private readonly blur: RawShaderMaterial;
  private readonly finish: RawShaderMaterial;
  private readonly direct: RawShaderMaterial;

  constructor(private readonly renderer: WebGLRenderer) {
    const pass = (fragmentShader: string, uniforms: RawShaderMaterial['uniforms']) =>
      new RawShaderMaterial({
        glslVersion: GLSL3,
        vertexShader: VERT,
        fragmentShader,
        uniforms,
        depthTest: false,
        depthWrite: false,
        blending: NoBlending,
      });
    const air = {
      ...skyUniforms(),
      tScene: { value: null },
      tDepth: { value: null },
      uRayBL: { value: new Vector3() },
      uRayX: { value: new Vector3() },
      uRayY: { value: new Vector3() },
      uForward: { value: new Vector3() },
      uEye: { value: new Vector3() },
      uNear: { value: 0.1 },
      uFar: { value: 1000 },
    };
    const grade = {
      uResolution: { value: new Vector2(1, 1) },
      uTime: { value: 0 },
      uFade: { value: 0 },
      uFadeColor: { value: this.fadeColor },
    };
    this.haze = pass(HAZE, { ...air, uLens: { value: [0, 1, 1, 0] } });
    this.direct = pass(DIRECT, { ...air, ...grade });
    this.lensPass = pass(LENS, {
      tInput: { value: null },
      uTexel: { value: new Vector2() },
      uRadius: { value: 7 },
    });
    this.bright = pass(BRIGHT, { tInput: { value: null }, uTexel: { value: new Vector2() } });
    this.blur = pass(BLUR, { tInput: { value: null }, uStep: { value: new Vector2() } });
    this.finish = pass(FINISH, {
      tInput: { value: null },
      tLens: { value: null },
      tBloom: { value: null },
      uLensOn: { value: 0 },
      uBloomOn: { value: 0 },
      ...grade,
    });
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.haze);
    this.quad.frustumCulled = false;
    this.fsScene.add(this.quad);
  }

  configure(options: PipelineOptions): void {
    this.options = options;
    this.allocate();
  }

  /** `scale` renders the 3D scene below canvas resolution; UI stays sharp. */
  resize(width: number, height: number, scale: number): void {
    if (width === this.width && height === this.height && scale === this.scale) return;
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.scale = scale;
    this.allocate();
  }

  private allocate(): void {
    this.release();
    const w = Math.max(1, Math.round(this.width * this.scale));
    const h = Math.max(1, Math.round(this.height * this.scale));
    const base = {
      type: HalfFloatType,
      format: RGBAFormat,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      generateMipmaps: false,
      depthBuffer: false,
    } as const;
    const depth = new DepthTexture(w, h, UnsignedIntType);
    depth.minFilter = depth.magFilter = NearestFilter;
    this.sceneTarget = new WebGLRenderTarget(w, h, {
      ...base,
      depthBuffer: true,
      depthTexture: depth,
      samples: this.options.samples,
    });
    const { lens, bloom } = this.options;
    this.hazeTarget = lens || bloom ? new WebGLRenderTarget(w, h, base) : null;
    const half = (n: number, d: number): number => Math.max(1, Math.round(n / d));
    this.lensTarget = lens ? new WebGLRenderTarget(half(w, 2), half(h, 2), base) : null;
    if (bloom) {
      this.bloomA = new WebGLRenderTarget(half(w, 4), half(h, 4), base);
      this.bloomB = new WebGLRenderTarget(half(w, 4), half(h, 4), base);
    }
  }

  private release(): void {
    this.sceneTarget?.depthTexture?.dispose();
    this.sceneTarget?.dispose();
    this.hazeTarget?.dispose();
    this.lensTarget?.dispose();
    this.bloomA?.dispose();
    this.bloomB?.dispose();
    this.hazeTarget = this.lensTarget = this.bloomA = this.bloomB = null;
  }

  dispose(): void {
    this.release();
    for (const m of [this.haze, this.lensPass, this.bright, this.blur, this.finish, this.direct]) m.dispose();
    this.quad.geometry.dispose();
  }

  private run(material: RawShaderMaterial, target: WebGLRenderTarget | null): void {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.fsScene, this.fsCamera as Camera);
  }

  render(scene: Scene, camera: PerspectiveCamera, time: number): void {
    const r = this.renderer;
    r.setRenderTarget(this.sceneTarget);
    r.render(scene, camera);

    // Camera rays, so the haze pass can rebuild world directions from depth.
    const e = camera.matrixWorld.elements;
    const tan = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom;
    const u = this.haze.uniforms;
    const fwd = (u['uForward']!.value as Vector3).set(-e[8]!, -e[9]!, -e[10]!);
    const rx = tan * camera.aspect;
    (u['uRayBL']!.value as Vector3).set(
      fwd.x - e[0]! * rx - e[4]! * tan,
      fwd.y - e[1]! * rx - e[5]! * tan,
      fwd.z - e[2]! * rx - e[6]! * tan,
    );
    (u['uRayX']!.value as Vector3).set(e[0]!, e[1]!, e[2]!).multiplyScalar(2 * rx);
    (u['uRayY']!.value as Vector3).set(e[4]!, e[5]!, e[6]!).multiplyScalar(2 * tan);
    (u['uEye']!.value as Vector3).set(e[12]!, e[13]!, e[14]!);
    u['uNear']!.value = camera.near;
    u['uFar']!.value = camera.far;
    const { lens } = this;
    const lensOn = this.lensTarget !== null && lens.strength > 0.01;
    u['uLens']!.value = [lens.focus, lens.far, lens.near, lensOn ? lens.strength : 0];
    u['tScene']!.value = this.sceneTarget.texture;
    u['tDepth']!.value = this.sceneTarget.depthTexture;
    // The combined pass shares its uniforms with the other two.
    const f = this.finish.uniforms;
    (f['uResolution']!.value as Vector2).set(this.width, this.height);
    f['uTime']!.value = time % 10;
    f['uFade']!.value = this.fade;
    if (!this.hazeTarget) {
      this.run(this.direct, null);
      return;
    }
    this.run(this.haze, this.hazeTarget);

    const texel = 1 / this.hazeTarget.height;
    const aspect = this.hazeTarget.width / this.hazeTarget.height;
    if (this.lensTarget && lensOn) {
      const l = this.lensPass.uniforms;
      l['tInput']!.value = this.hazeTarget.texture;
      // Radius is defined at 1080p so the look does not depend on resolution.
      (l['uTexel']!.value as Vector2).set(1 / 1080 / aspect, 1 / 1080);
      l['uRadius']!.value = lens.radius;
      this.run(this.lensPass, this.lensTarget);
    }
    if (this.bloomA && this.bloomB) {
      const b = this.bright.uniforms;
      b['tInput']!.value = this.hazeTarget.texture;
      (b['uTexel']!.value as Vector2).set(texel / aspect, texel);
      this.run(this.bright, this.bloomA);
      const s = this.blur.uniforms;
      const px = 1 / this.bloomA.height;
      for (const spread of [1, 2.4]) {
        s['tInput']!.value = this.bloomA.texture;
        (s['uStep']!.value as Vector2).set((px * spread) / aspect, 0);
        this.run(this.blur, this.bloomB);
        s['tInput']!.value = this.bloomB.texture;
        (s['uStep']!.value as Vector2).set(0, px * spread);
        this.run(this.blur, this.bloomA);
      }
    }

    f['tInput']!.value = this.hazeTarget.texture;
    f['tLens']!.value = this.lensTarget?.texture ?? null;
    f['tBloom']!.value = this.bloomA?.texture ?? null;
    f['uLensOn']!.value = lensOn ? 1 : 0;
    f['uBloomOn']!.value = this.bloomA ? 1 : 0;
    this.run(this.finish, null);
  }
}
