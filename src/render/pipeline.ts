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
  Matrix4,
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
import {
  AIR,
  LIGHT,
  NOISE_GLSL,
  SKY_GLSL,
  skyUniforms,
  TEXTURE_NOISE_GLSL,
  uNoise,
  WAVES_GLSL,
} from './light';
import { smoothstep } from '../core/math';
import { shared } from './materials';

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
#ifdef MIRROR
uniform mat4 uOnto;
uniform float uClock;
uniform float uStill;
#define texture2D texture
${TEXTURE_NOISE_GLSL}
${WAVES_GLSL}
float depthAt(float d) { return uNear * uFar / (uFar - d * (uFar - uNear)); }
/**
 * What is seen in water and on wet roads, found by following the mirrored ray through the picture until it
 * goes behind something. Where it leaves the picture only the sky is left to see.
 */
vec3 mirrored(vec3 at, vec3 dir, float away, bool water) {
  vec3 n;
  if (water) n = waves(at.xz, uClock, away);
  else {
    float a = vnoise(at.xz * 1.7) - 0.5;
    float b = vnoise(at.zx * 1.9 + 17.0) - 0.5;
    n = normalize(vec3(a * 0.035, 1.0, b * 0.035) * vec3(1.0 - 0.6 * uStill, 1.0, 1.0 - 0.6 * uStill));
  }
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 r = reflect(dir, n);
  r.y = max(abs(r.y), 0.004);
  // Rough ground smears what it mirrors, most of all up and down. Ice does not.
  if (!water) r = normalize(r + vec3(0.0, (grain - 0.35) * 0.07 * (1.0 - 0.88 * uStill), 0.0));
  vec3 sky = skyColor(r);
  float before = 0.0;
  float t = 0.25 + away * 0.012 + grain * 0.3;
  for (int i = 0; i < 34; i++) {
    vec4 q = uOnto * vec4(at + r * t, 1.0);
    if (q.w < uNear) break;
    vec2 uv = q.xy / q.w * 0.5 + 0.5;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
    float d = textureLod(tDepth, uv, 0.0).r;
    float gap = q.w - depthAt(d);
    if (gap > 0.0 && d < 0.999999 && gap < 1.2 + (t - before) * 1.6) {
      float lo = before;
      float hi = t;
      for (int k = 0; k < 5; k++) {
        float mid = (lo + hi) * 0.5;
        q = uOnto * vec4(at + r * mid, 1.0);
        uv = q.xy / q.w * 0.5 + 0.5;
        if (q.w > depthAt(textureLod(tDepth, uv, 0.0).r)) hi = mid;
        else lo = mid;
      }
      vec4 met = textureLod(tScene, uv, 0.0);
      // A ray that skims the water far out seems to dip under it, but cannot meet it.
      if (met.a > -0.01) {
        vec2 rim = min(uv, 1.0 - uv);
        return mix(sky, min(met.rgb, vec3(8.0)), smoothstep(0.0, 0.06, min(rim.x, rim.y)));
      }
    }
    before = t;
    t = t * (1.2 + 0.05 * grain) + 0.05;
  }
  // Nothing in the way: the clouds, where they are in the picture.
  vec4 q = uOnto * vec4(r, 0.0);
  vec2 uv = q.xy / max(q.w, 1e-4) * 0.5 + 0.5;
  vec2 rim = min(uv, 1.0 - uv);
  float seen = smoothstep(0.0, 0.12, min(rim.x, rim.y)) * step(0.0, q.w);
  if (seen > 0.0 && textureLod(tDepth, uv, 0.0).r > 0.999999)
    sky = mix(sky, min(textureLod(tScene, uv, 0.0).rgb, vec3(4.0)), seen);
  return sky;
}
#endif
// Scene colour behind the air in between, and how deep it lies.
vec4 hazed() {
  vec4 raw = texture(tScene, vUv);
  vec3 c = raw.rgb;
  float d = texture(tDepth, vUv).r;
  vec3 ray = uRayBL + uRayX * vUv.x + uRayY * vUv.y;
  vec3 dir = normalize(ray);
  float z = uNear * uFar / (uFar - d * (uFar - uNear));
  float dist = z / max(dot(dir, uForward), 1e-3);
  if (d < 1.0) {
    #ifdef SHADED
      // Corners and undersides, a little warm as the light in them has bounced around.
      // Not on grass: blades are too thin for this to tell what is behind them.
      vec2 cavity = mix(texture(tShade, vUv).rg, vec2(1.0, 0.0), clamp(raw.a - 1.0, 0.0, 1.0) * 0.8);
      c *= mix(vec3(0.12, 0.11, 0.11), vec3(1.0), cavity.r) * (1.0 + cavity.g * 0.5);
    #endif
    #ifdef MIRROR
      // Whatever mirrors has said how much of it in place of how solid it is.
      if (raw.a < -0.01) {
        bool water = raw.a < -0.5;
        float much = water ? -raw.a * 2.0 - 1.0 : -raw.a * 2.0;
        c += mirrored(uEye + dir * dist, dir, dist, water) * min(much, 1.0);
      }
    #endif
    // Exponential haze that thins with altitude, taking on the colour of the sky behind it.
    float y = uEye.y + dir.y * dist * 0.5;
    float density = 0.0005 * uHaze * exp(-max(y, 0.0) * 0.006);
    float f = 1.0 - exp(-pow(dist * density, 1.18));
    vec3 haze = skyColor(normalize(vec3(dir.x, abs(dir.y) * 0.35 + 0.015, dir.z)));
    c = mix(c, haze * vec3(0.94, 0.98, 1.04), f * 0.94);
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
  float reach = clamp(0.6 + z * 0.036, 0.6, 6.0);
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
  float open = 1.0 - clamp(hidden / 12.0 * 3.1, 0.0, 1.0) * fade;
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
  outColor = vec4(c * smoothstep(1.6, 4.0, l), 1.0);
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
// How film takes in light, after the AgX curve that Troy Sobotka made: strong light loses its colour bit by bit
// and never clips, and the dark parts keep their detail.
vec3 film(vec3 c) {
  c = mat3(0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956) * c;
  c = mat3(0.856627, 0.137319, 0.111898, 0.095121, 0.761242, 0.076799, 0.048252, 0.101439, 0.811302) * c;
  c = clamp((log2(max(c, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);
  vec3 x2 = c * c;
  vec3 x4 = x2 * x2;
  c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + 0.4298 * x2 + 0.1191 * c - 0.00232;
  // Developed with more bite and a little more colour than the plain curve, as a camera would.
  c = pow(max(c, 0.0), vec3(1.72));
  c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 1.12);
  c = mat3(1.127101, -0.141330, -0.141330, -0.110607, 1.157824, -0.110607, -0.016494, -0.016494, 1.251936) * c;
  c = pow(max(c, 0.0), vec3(2.2));
  return clamp(mat3(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187) * c, 0.0, 1.0);
}
uniform float uExposure;
uniform float uFrost;
vec4 graded(vec3 c) {
  c = film(max(c, 0.0) * uExposure);
  if (uFrost > 0.0) {
    // Up in the snow: cold in the shade, warm in the sun, and more between the two.
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    vec3 f = c * mix(vec3(0.8, 0.99, 1.08), vec3(1.04, 1.0, 0.92), smoothstep(0.06, 0.6, l));
    f = mix(f, f * f * (3.0 - 2.0 * f), 0.42);
    c = mix(c, clamp(f, 0.0, 1.0), uFrost);
  }

  vec2 q = (vUv - 0.5) * vec2(min(uResolution.x / uResolution.y, 1.9), 1.0);
  c *= 1.0 - 0.13 * smoothstep(0.55, 1.25, length(q));

  c = mix(c, uFadeColor, uFade);
  c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c += (hash12(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * 0.012;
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
/**
 * Brings back what smoothing the edges, and drawing in fewer dots than the screen has, took away. Works on what the
 * eye makes of the light and never goes past what is next to it, so nothing gets a halo.
 */
vec3 crisp(vec3 c) {
  vec2 t = 1.0 / vec2(textureSize(tInput, 0));
  vec3 u = texture(tInput, vUv + vec2(0.0, t.y)).rgb;
  vec3 d = texture(tInput, vUv - vec2(0.0, t.y)).rgb;
  vec3 l = texture(tInput, vUv - vec2(t.x, 0.0)).rgb;
  vec3 r = texture(tInput, vUv + vec2(t.x, 0.0)).rgb;
  const vec3 eye = vec3(0.2126, 0.7152, 0.0722);
  vec4 near = sqrt(max(vec4(dot(u, eye), dot(d, eye), dot(l, eye), dot(r, eye)), 0.0));
  float here = max(dot(c, eye), 1e-4);
  float mid = sqrt(here);
  float low = min(min(near.x, near.y), min(near.z, near.w));
  float high = max(max(near.x, near.y), max(near.z, near.w));
  float to = mid + (mid - dot(near, vec4(0.25))) * 0.55;
  to = clamp(to, min(low, mid), max(high, mid));
  return c * min(to * to / here, 4.0);
}
void main() {
  vec4 src = texture(tInput, vUv);
  vec3 c = crisp(src.rgb);
  if (uLensOn > 0.0) {
    // Four overlapping taps hide the half-resolution grid and the sampling noise.
    vec2 t = 0.85 / vec2(textureSize(tLens, 0));
    vec4 l = 0.25 * (texture(tLens, vUv + t * vec2(0.4, 1.0)) + texture(tLens, vUv + t * vec2(-1.0, 0.4))
                   + texture(tLens, vUv + t * vec2(-0.4, -1.0)) + texture(tLens, vUv + t * vec2(1.0, -0.4)));
    c = mix(c, l.rgb, smoothstep(0.05, 0.32, max(l.a, src.a)));
  }
  if (uBloomOn > 0.0) c += texture(tBloom, vUv).rgb * 0.3;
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
  /** How far the picture is developed for deep snow, 0..1. */
  frost = 0;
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
      uOnto: { value: new Matrix4() },
      uClock: shared.uTime,
      uStill: { value: 0 },
      uNoise,
    };
    const grade = {
      uResolution: { value: new Vector2(1, 1) },
      uTime: { value: 0 },
      uExposure: { value: 2 },
      uFrost: { value: 0 },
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
    // What mirrors has to know whether this will be seen to, or to make do with the sky.
    AIR.uMirror.value = shaded ? 1 : 0;
    if ('SHADED' in this.haze.defines !== shaded) {
      this.haze.defines = shaded ? { SHADED: '', MIRROR: '' } : {};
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
    // The last one is for when it has to make do with less, which is no time to be waiting for it.
    passes.push([this.finish, null], [this.direct, null]);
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
    color.copy(LIGHT.glow).multiplyScalar(strength * 0.45);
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
    u['uStill']!.value = this.frost > 0.05 ? 1 : 0;
    u['uFar']!.value = camera.far;
    (u['uOnto']!.value as Matrix4).multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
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
    f['uFrost']!.value = this.frost;
    // As eyes do, it opens up as it gets darker, but never so far that night looks like day.
    const { r: dr, g: dg, b: db } = AIR.uDay.value;
    const day = Math.max(0.02, dr * 0.21 + dg * 0.72 + db * 0.07);
    // Snow in full sun is the brightest thing there is, and would burn out.
    const dazzle = 1 - 0.42 * this.frost * smoothstep(0.55, 1, day);
    f['uExposure']!.value = 1.95 * dazzle * Math.min(2.3, Math.max(0.95, day ** -0.36));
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
