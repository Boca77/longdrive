/**
 * Clouds of fair weather, with depth to them. Light is followed through them once for each place of the sun, and
 * kept as a picture of the whole sky: how much sunlight and how much skylight comes from each spot, how near it
 * is, and how much of the sky it covers. A few strips are worked out in each frame, so that nothing halts.
 */
import {
  ClampToEdgeWrapping,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoBlending,
  OrthographicCamera,
  PlaneGeometry,
  RawShaderMaterial,
  RepeatWrapping,
  type Texture,
  Vector3,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';

/** The picture goes from the horizon up to this height, radians, with more room for what is low. */
export const CLOUD_TOP = 1.45;

const VERT = /* glsl */ `
in vec3 position;
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform vec3 uSun;
uniform int uSteps;
const float ROUND = 6371000.0;
const float LOW = 1500.0;
const float DEEP = 1900.0;
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
float hash12(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float plane(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x),
             mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x), f.y);
}
// Round billows: 1 in the middle of one, 0 between them.
float billow(vec3 p) {
  vec3 i = floor(p);
  vec3 f = p - i;
  float d = 1.0;
  for (int z = -1; z <= 1; z++)
    for (int y = -1; y <= 1; y++)
      for (int x = -1; x <= 1; x++) {
        vec3 o = vec3(x, y, z);
        vec3 r = o + hash33(i + o) - f;
        d = min(d, dot(r, r));
      }
  return 1.0 - sqrt(d);
}
// How far up the cloud over a place reaches, 0 where there is none.
float heap(vec2 p) {
  p *= 0.00026;
  float n = plane(p) * 0.52 + plane(p * 2.3 + 7.0) * 0.3 + plane(p * 5.1 + 3.0) * 0.18;
  float where = plane(p * 0.23 + 21.0);
  return clamp((n - mix(0.62, 0.47, where)) * 3.6, 0.0, 1.0);
}
float density(vec3 p, float h, bool fine) {
  float tall = heap(p.xz);
  if (tall <= 0.0) return 0.0;
  float up = h / DEEP;
  // Flat below, and round above.
  float body = tall * smoothstep(0.0, 0.05, up) * (1.0 - smoothstep(0.35, 1.0, up / (0.12 + 0.88 * sqrt(tall))));
  if (body <= 0.0) return 0.0;
  vec3 q = p + vec3(0.0, h * 0.4, 0.0);
  float puff = billow(q * 0.0019);
  if (fine) puff = puff * 0.58 + billow(q * 0.0053) * 0.28 + billow(q * 0.0137) * 0.14;
  else puff = puff * 0.8 + 0.07;
  return clamp(body * 1.5 - (1.0 - puff) * 1.02 + 0.06, 0.0, 1.0);
}
float phase(float c, float g) {
  return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5) * 0.25;
}
void main() {
  float turn = vUv.x * 6.2831853;
  float over = vUv.y * vUv.y * ${CLOUD_TOP.toFixed(3)};
  float s = sin(over);
  float c = cos(over);
  vec3 dir = vec3(cos(turn) * c, s, sin(turn) * c);
  outColor = vec4(0.0);
  // The air layer the clouds are in bends with the earth.
  float t0 = -ROUND * s + sqrt(ROUND * ROUND * s * s + 2.0 * ROUND * LOW);
  float t1 = -ROUND * s + sqrt(ROUND * ROUND * s * s + 2.0 * ROUND * (LOW + DEEP));
  t1 = min(t1, t0 + 16000.0);
  if (t0 > 70000.0) return;
  float len = (t1 - t0) / float(uSteps);
  float t = t0 + len * hash13(vec3(gl_FragCoord.xy, 3.0));
  float through = 1.0;
  vec3 sum = vec3(0.0);
  float ahead = dot(dir, uSun);
  float glow = mix(phase(ahead, 0.72), phase(ahead, -0.12), 0.62) * 1.7 + 0.42;
  for (int i = 0; i < uSteps; i++) {
    float h = t * s + t * t * c * c / (2.0 * ROUND) - LOW;
    vec3 p = vec3(dir.x * t, h, dir.z * t);
    float d = density(p, h, true);
    if (d > 0.0) {
      // How much cloud there is on the way to the sun.
      float way = 0.0;
      float step1 = 60.0;
      vec3 q = p;
      for (int k = 0; k < 5; k++) {
        q += uSun * step1;
        way += density(q, q.y, false) * step1;
        step1 *= 1.75;
      }
      // Light that has bounced about inside gets further than light that came straight.
      float sun = max(exp(-way * 0.011), exp(-way * 0.0028) * 0.42);
      sun *= 0.55 + 0.45 * (1.0 - exp(-d * 9.0));
      float up = clamp(h / DEEP, 0.0, 1.0);
      float sky = 0.42 + 0.58 * sqrt(up);
      float part = 1.0 - exp(-d * len * 0.016);
      sum += through * part * vec3(sun * glow, sky, exp(-t * 0.00003));
      through *= 1.0 - part;
      if (through < 0.01) break;
    }
    t += len;
  }
  outColor = vec4(sum, 1.0 - through);
}
`;

/** How many strips the picture is worked out in. */
const STRIPS = 32;

export class Clouds {
  /** The picture in use, the one before it, and how far one has given way to the other. */
  static readonly now: { value: Texture | null } = { value: null };
  static readonly before: { value: Texture | null } = { value: null };
  static readonly blend = { value: 1 };

  private readonly targets: WebGLRenderTarget[];
  private readonly material: RawShaderMaterial;
  private readonly quad: Mesh;
  private readonly camera = new OrthographicCamera();
  private readonly sun = new Vector3();
  private at = STRIPS;
  private next = 0;

  constructor(
    private readonly renderer: WebGLRenderer,
    fine: boolean,
  ) {
    const [wide, high, steps] = fine ? [3072, 768, 56] : [1024, 256, 22];
    this.targets = [0, 1].map(
      () =>
        new WebGLRenderTarget(wide, high, {
          type: HalfFloatType,
          depthBuffer: false,
          minFilter: LinearMipmapLinearFilter,
          magFilter: LinearFilter,
          wrapS: RepeatWrapping,
          wrapT: ClampToEdgeWrapping,
          generateMipmaps: true,
        }),
    );
    this.material = new RawShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uSun: { value: this.sun }, uSteps: { value: steps } },
      depthTest: false,
      depthWrite: false,
      blending: NoBlending,
    });
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.material);
    this.quad.frustumCulled = false;
  }

  /** Lights them anew. `now` does it all at once. */
  light(sun: Vector3, now: boolean): void {
    if (this.sun.distanceTo(sun) > 0.004) {
      this.sun.copy(sun);
      this.at = 0;
    }
    while (now && this.at < STRIPS) this.strip();
    if (now) Clouds.blend.value = 1;
  }

  /** Call in every frame. */
  update(dt: number): void {
    if (this.at < STRIPS) this.strip();
    else if (Clouds.blend.value < 1) Clouds.blend.value = Math.min(1, Clouds.blend.value + dt * 1.2);
  }

  private strip(): void {
    const { renderer, targets, next } = this;
    const target = targets[next]!;
    const high = target.height / STRIPS;
    target.scissorTest = true;
    target.scissor.set(0, this.at * high, target.width, high);
    this.at++;
    const last = this.at === STRIPS;
    const was = renderer.getRenderTarget();
    const clears = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    renderer.render(this.quad, this.camera);
    renderer.setRenderTarget(was);
    renderer.autoClear = clears;
    if (!last) return;
    Clouds.before.value = Clouds.now.value ?? target.texture;
    Clouds.now.value = target.texture;
    Clouds.blend.value = 0;
    this.next = 1 - next;
  }

  dispose(): void {
    for (const t of this.targets) t.dispose();
    this.material.dispose();
    this.quad.geometry.dispose();
  }
}
