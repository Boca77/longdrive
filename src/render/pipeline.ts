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
  type InstancedMesh,
  Line,
  Object3D,
  Points,
  Sprite,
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
import { LIGHT, NOISE_GLSL, SKY_GLSL, skyUniforms } from './light';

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
#ifdef SHADED
uniform sampler2D tShade;
#endif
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
    #ifdef SHADED
      // Corners and undersides, a little warm as the light in them has bounced around.
      vec2 cavity = texture(tShade, vUv).rg;
      c *= mix(vec3(0.17, 0.13, 0.16), vec3(1.0), cavity.r) * (1.0 + cavity.g);
    #endif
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

/**
 * How much of the open air each spot sees, from depth alone, at half size. Also finds the edges that
 * stick out, which catch a little more light: that takes the hardness off corners.
 */
const SHADE = /* glsl */ `${HEAD}
uniform sampler2D tDepth;
uniform vec3 uRayBL; uniform vec3 uRayX; uniform vec3 uRayY; uniform vec3 uForward;
uniform float uNear; uniform float uFar;
uniform vec2 uTexel;
uniform float uFocal;
float deep(vec2 uv) { return uNear * uFar / (uFar - texture(tDepth, uv).r * (uFar - uNear)); }
// The rays all reach one unit ahead, so scaling one by its depth lands on the spot.
vec3 spot(vec2 uv, float z) { return (uRayBL + uRayX * uv.x + uRayY * uv.y) * z; }
// Between two texels of the depth, which of them is read is down to luck.
vec2 onto(vec2 uv) { return (floor(uv / uTexel + 0.25) + 0.5) * uTexel; }
void main() {
  vec2 here = onto(vUv);
  float z = deep(here);
  outColor = vec4(1.0, 0.0, 0.0, 1.0);
  if (z > 420.0) return;
  vec3 p = spot(here, z);
  // The flatter neighbour on each side tells the way the surface faces.
  vec2 ex = vec2(uTexel.x, 0.0);
  vec2 ey = vec2(0.0, uTexel.y);
  float l = deep(here - ex); float r = deep(here + ex);
  float b = deep(here - ey); float t = deep(here + ey);
  vec3 dx = abs(l - z) < abs(r - z) ? p - spot(here - ex, l) : spot(here + ex, r) - p;
  vec3 dy = abs(b - z) < abs(t - z) ? p - spot(here - ey, b) : spot(here + ey, t) - p;
  vec3 n = normalize(cross(dx, dy));
  float reach = clamp(0.55 + z * 0.028, 0.55, 4.5);
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float angle = turn * 6.28318;
  float hidden = 0.0;
  float jut = 0.0;
  for (int i = 0; i < 12; i++) {
    float k = (float(i) + 0.5 + (turn - 0.5) * 0.8) / 12.0;
    angle += 2.39996;
    vec2 o = vec2(cos(angle), sin(angle)) * k * reach * uFocal / z;
    // Never so wide that near things pick up the whole street.
    o *= min(1.0, 0.16 / max(length(o), 1e-4));
    vec2 uv = onto(here + o * vec2(uTexel.x / uTexel.y, 1.0));
    vec3 v = spot(uv, deep(uv)) - p;
    float far = length(v);
    float up = dot(v, n) / max(far, 1e-3);
    float counts = 1.0 - smoothstep(reach * 0.7, reach * 2.0, far);
    hidden += max(up - 0.1, 0.0) * counts;
    jut += max(-up - 0.08, 0.0) * counts * step(far, reach);
  }
  float fade = 1.0 - smoothstep(260.0, 420.0, z);
  float open = 1.0 - clamp(hidden / 12.0 * 2.5, 0.0, 1.0) * fade;
  outColor = vec4(open, min(jut / 12.0 * 0.5, 0.16) * fade * open, 0.0, 1.0);
}
`;

/** Takes out the grain of the pass above, whose pattern repeats every few pixels. */
const SOFTEN = /* glsl */ `${HEAD}
uniform sampler2D tInput;
uniform vec2 uTexel;
void main() {
  vec4 c = vec4(0.0);
  for (int y = 0; y < 3; y++) {
    for (int x = 0; x < 3; x++) c += texture(tInput, vUv + (vec2(x, y) - 1.0) * uTexel * 1.5);
  }
  outColor = c / 9.0;
}
`;

/** Shafts of light: how much open sky lies between each spot and the sun. */
const SHAFTS = /* glsl */ `${HEAD}
uniform sampler2D tDepth;
uniform vec2 uSunAt;
uniform float uAspect;
void main() {
  vec2 to = uSunAt - vUv;
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float sum = 0.0;
  float all = 0.0;
  for (int i = 0; i < 20; i++) {
    float k = (float(i) + grain) / 20.0;
    vec2 at = vUv + to * k * 0.92;
    float w = 1.0 - 0.6 * k;
    vec2 in01 = step(vec2(0.0), at) * step(at, vec2(1.0));
    sum += w * mix(1.0, step(0.999999, texture(tDepth, at).r), in01.x * in01.y);
    all += w;
  }
  float near = length(to * vec2(uAspect, 1.0));
  float v = sum / all;
  outColor = vec4(vec3(v * v * exp(-near * 1.35)), 1.0);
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
  c *= 0.98;

  // Grade: blue-green in the shade, honey in the light, colour rich but never shrill.
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float most = max(c.r, max(c.g, c.b));
  float dull = 1.0 - (most - min(c.r, min(c.g, c.b))) / max(most, 1e-4);
  c = mix(vec3(l), c, 1.08 + 0.24 * dull);
  c *= mix(vec3(0.97, 1.0, 1.02), vec3(1.05, 1.0, 0.92), smoothstep(0.03, 0.5, l));
  // Some bite: darks go down, lights go up, the middle stays put.
  vec3 g = max(c, 0.0);
  c = g * mix(vec3(1.0), smoothstep(vec3(-0.26), vec3(0.32), g) * 1.13, 0.75);
  c = tonemap(max(c, 0.0));

  vec2 q = (vUv - 0.5) * vec2(min(uResolution.x / uResolution.y, 1.9), 1.0);
  c *= 1.0 - 0.24 * smoothstep(0.5, 1.2, length(q));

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
uniform sampler2D tShafts;
uniform vec3 uShafts;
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
  // Laid over like a screen, so that it glows without washing the picture out.
  if (uShafts.r > 0.0) c += uShafts * texture(tShafts, vUv).r / (1.0 + 0.8 * dot(c, vec3(0.33)));
  outColor = graded(c);
}
`;

/** Haze and grade in one go, for when there is nothing to do in between. */
const DIRECT = /* glsl */ `${HEAD}${HAZE_GLSL}${GRADE_GLSL}
void main() { outColor = graded(hazed().rgb); }
`;

/**
 * Has the shaders of part of a scene made ready, without waiting for them. They differ by whether they
 * draw to the screen or, as {@link Pipeline} has it, to a target of its own.
 */
export function warm(renderer: WebGLRenderer, part: Object3D, scene: Scene, camera: Camera): void {
  renderer.setRenderTarget((_target ??= new WebGLRenderTarget(1, 1, { type: HalfFloatType })));
  renderer.compile(oneOfEach(part), camera, scene);
  renderer.setRenderTarget(null);
}
let _target: WebGLRenderTarget | null = null;

/** Of all that needs the same shader only the first, as there are thousands of things in a scene. */
function oneOfEach(part: Object3D): Object3D {
  const kinds = new Map<string, Object3D>();
  part.traverse((o) => {
    if (!(o instanceof Mesh || o instanceof Points || o instanceof Line || o instanceof Sprite)) return;
    const { geometry, material } = o as Mesh;
    const paint = [material].flat().map((m) => m.uuid);
    const { isInstancedMesh, instanceColor } = o as Partial<InstancedMesh>;
    const kind = [
      ...paint,
      ...Object.keys(geometry.attributes),
      o.receiveShadow,
      isInstancedMesh,
      !!instanceColor,
    ];
    if (!kinds.has(kind.join())) kinds.set(kind.join(), o);
  });
  // Not `add`, which would take them out of the scene.
  const out = new Object3D();
  out.children = [...kinds.values()];
  return out;
}

export interface PipelineOptions {
  samples: number;
  bloom: boolean;
  lens: boolean;
  /** Soft shade in corners and under things, and shafts of light. */
  shade: boolean;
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
  private shadeA: WebGLRenderTarget | null = null;
  private shadeB: WebGLRenderTarget | null = null;
  private shaftTarget: WebGLRenderTarget | null = null;
  private bloomA: WebGLRenderTarget | null = null;
  private bloomB: WebGLRenderTarget | null = null;
  private options: PipelineOptions = { samples: 4, bloom: true, lens: true, shade: true };
  private width = 1;
  private height = 1;
  private scale = 1;

  /** Focus distance, far falloff, near falloff, strength 0..1. */
  readonly lens = { focus: 8, far: 320, near: 6, strength: 0.4, radius: 7 };
  /** 0 clear .. 1 fully faded to {@link fadeColor}. */
  fade = 0;
  readonly fadeColor = new Color(0x2a1f33);
  /** Strength of the shafts of light, by the weather and the hour. */
  shine = 1;

  private readonly haze: RawShaderMaterial;
  private readonly shadePass: RawShaderMaterial;
  private readonly soften: RawShaderMaterial;
  private readonly shafts: RawShaderMaterial;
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
    this.haze = pass(HAZE, { ...air, uLens: { value: [0, 1, 1, 0] }, tShade: { value: null } });
    this.shadePass = pass(SHADE, { ...air, uTexel: { value: new Vector2() }, uFocal: { value: 1 } });
    this.soften = pass(SOFTEN, { tInput: { value: null }, uTexel: { value: new Vector2() } });
    this.shafts = pass(SHAFTS, {
      tDepth: air.tDepth,
      uSunAt: { value: new Vector2() },
      uAspect: { value: 1 },
    });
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
      tShafts: { value: null },
      uShafts: { value: new Color(0, 0, 0) },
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
    if (this.options.shade && this.hazeTarget) {
      this.shadeA = new WebGLRenderTarget(half(w, 2), half(h, 2), base);
      this.shadeB = new WebGLRenderTarget(half(w, 2), half(h, 2), base);
      this.shaftTarget = new WebGLRenderTarget(half(w, 4), half(h, 4), base);
    }
    const shaded = this.shadeA !== null;
    if ('SHADED' in this.haze.defines !== shaded) {
      this.haze.defines = shaded ? { SHADED: '' } : {};
      this.haze.needsUpdate = true;
    }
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
    this.shadeA?.dispose();
    this.shadeB?.dispose();
    this.shaftTarget?.dispose();
    this.shadeA = this.shadeB = this.shaftTarget = null;
    this.hazeTarget = this.lensTarget = this.bloomA = this.bloomB = null;
  }

  dispose(): void {
    this.release();
    for (const m of [
      this.haze,
      this.shadePass,
      this.soften,
      this.shafts,
      this.lensPass,
      this.bright,
      this.blur,
      this.finish,
      this.direct,
    ]) {
      m.dispose();
    }
    this.quad.geometry.dispose();
  }

  /** Waits until everything in the scene can be drawn, and all that is done to the picture after. */
  async ready(scene: Scene, camera: PerspectiveCamera): Promise<void> {
    const { renderer, quad, fsScene, fsCamera } = this;
    const waits: Promise<unknown>[] = [];
    const on = (target: WebGLRenderTarget | null, what: Object3D, by: Camera, within: Scene): void => {
      renderer.setRenderTarget(target);
      waits.push(renderer.compileAsync(what, by, within));
    };
    on(this.sceneTarget, oneOfEach(scene), camera, scene);
    const { hazeTarget, shadeA, shaftTarget, lensTarget, bloomA } = this;
    const passes: [RawShaderMaterial, WebGLRenderTarget | null][] = hazeTarget
      ? [[this.haze, hazeTarget]]
      : [];
    if (shadeA) passes.push([this.shadePass, shadeA], [this.soften, shadeA]);
    if (shaftTarget) passes.push([this.shafts, shaftTarget]);
    if (lensTarget) passes.push([this.lensPass, lensTarget]);
    if (bloomA) passes.push([this.bright, bloomA], [this.blur, bloomA]);
    passes.push([hazeTarget ? this.finish : this.direct, null]);
    for (const [material, target] of passes) {
      quad.material = material;
      on(target, fsScene, fsCamera, fsScene);
    }
    renderer.setRenderTarget(null);
    await Promise.all(waits);
  }

  private run(material: RawShaderMaterial, target: WebGLRenderTarget | null): void {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.fsScene, this.fsCamera as Camera);
  }

  /** Shafts of light, when the sun is ahead and out. */
  private beam(camera: PerspectiveCamera, forward: Vector3, aspect: number): void {
    const f = this.finish.uniforms;
    const color = f['uShafts']!.value as Color;
    const ahead = forward.dot(LIGHT.sunDir);
    if (!this.shaftTarget || ahead < 0.12) {
      color.setRGB(0, 0, 0);
      return;
    }
    const at = _sun.copy(LIGHT.sunDir).multiplyScalar(1000).add(camera.position).project(camera);
    const s = this.shafts.uniforms;
    (s['uSunAt']!.value as Vector2).set(at.x * 0.5 + 0.5, at.y * 0.5 + 0.5);
    s['uAspect']!.value = aspect;
    this.run(this.shafts, this.shaftTarget);
    f['tShafts']!.value = this.shaftTarget.texture;
    const strength = Math.min(1, (ahead - 0.12) * 3) * this.shine;
    color.copy(LIGHT.glow).multiplyScalar(strength);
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
    const texel = 1 / this.hazeTarget.height;
    const aspect = this.hazeTarget.width / this.hazeTarget.height;
    if (this.shadeA && this.shadeB) {
      const a = this.shadePass.uniforms;
      (a['uTexel']!.value as Vector2).set(texel / aspect, texel);
      a['uFocal']!.value = 0.5 / tan;
      this.run(this.shadePass, this.shadeA);
      const s = this.soften.uniforms;
      s['tInput']!.value = this.shadeA.texture;
      (s['uTexel']!.value as Vector2).set(1 / this.shadeA.width, 1 / this.shadeA.height);
      this.run(this.soften, this.shadeB);
      u['tShade']!.value = this.shadeB.texture;
    }
    this.run(this.haze, this.hazeTarget);
    this.beam(camera, fwd, aspect);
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

const _sun = new Vector3();
