/**
 * What surfaces are like close up: tar with stones in it, plaster, turf, soil and so on. Each is one layer of a
 * tiling picture that holds which way every dot faces, how light it is and which way its colour leans. They come
 * from photographs, see `skins.ts`. Should those be missing, the graphics card draws some that will do.
 */
import {
  DataArrayTexture,
  GLSL3,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoBlending,
  OrthographicCamera,
  PlaneGeometry,
  RawShaderMaterial,
  RepeatWrapping,
  type Texture,
  WebGLArrayRenderTarget,
  type WebGLRenderer,
} from 'three';

/** The layers, and how many metres each goes on for before it starts again. */
export const GRAINS = {
  tar: 0,
  wall: 1,
  turf: 2,
  soil: 3,
  concrete: 4,
  rock: 5,
  bark: 6,
  gravel: 7,
} as const;
export type Grain = keyof typeof GRAINS;
export const SPAN: Record<Grain, number> = {
  tar: 3.4,
  wall: 2.6,
  turf: 2.1,
  soil: 1.9,
  concrete: 3,
  rock: 7,
  bark: 1.5,
  gravel: 1.7,
};
/** The colours that a photograph varies between, as `build.py` tells them: how much of each comes and goes. */
const TINT: Record<Grain, readonly [number, number, number]> = {
  tar: [0.073, -0.007, -0.066],
  wall: [0.089, -0.006, -0.083],
  turf: [0.32, 1.276, -1.596],
  soil: [0.612, 0.049, -0.661],
  concrete: [0.092, 0.012, -0.104],
  rock: [1.197, 0.218, -1.415],
  bark: [1.072, -0.121, -0.951],
  gravel: [0.288, 0.005, -0.293],
};
/** How deep the bumps are, and how far light and dark lie apart. */
const DEPTH: Record<Grain, readonly [number, number]> = {
  tar: [0.75, 1.5],
  wall: [0.8, 0.9],
  turf: [0.75, 1.5],
  soil: [0.8, 1.4],
  concrete: [0.8, 1.1],
  rock: [1.1, 1.5],
  bark: [0.9, 1.5],
  gravel: [1.0, 1.7],
};

const VERT = /* glsl */ `
in vec3 position;
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const FRAG = /* glsl */ `
precision highp float;
in vec2 vUv;
out vec4 outColor;
uniform int uLayer;
uniform float uTexel;
vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
// Smooth noise that comes back to where it was after so many cells.
float smoothed(vec2 uv, float cells) {
  vec2 p = uv * cells;
  vec2 i = floor(p);
  vec2 f = p - i;
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = hash22(mod(i, cells) + cells).x;
  float b = hash22(mod(i + vec2(1.0, 0.0), cells) + cells).x;
  float c = hash22(mod(i + vec2(0.0, 1.0), cells) + cells).x;
  float d = hash22(mod(i + 1.0, cells) + cells).x;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float many(vec2 uv, float cells, int octaves) {
  float v = 0.0;
  float k = 0.5;
  for (int i = 0; i < octaves; i++) {
    v += k * smoothed(uv, cells);
    cells *= 2.0;
    k *= 0.5;
  }
  return v / (1.0 - k * 2.0 + k);
}
// Pebbles: how near the middle of the next one is, and a number of its own.
vec2 pebbles(vec2 uv, float cells) {
  vec2 p = uv * cells;
  vec2 i = floor(p);
  float best = 9.0;
  float own = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 c = i + vec2(x, y);
      vec2 h = hash22(mod(c, cells) + cells * 1.7);
      float d = distance(p, c + 0.15 + 0.7 * h) / (0.75 + 0.5 * fract(h.x * 17.0));
      if (d < best) { best = d; own = fract(h.y * 31.7 + h.x * 7.1); }
    }
  }
  return vec2(best, own);
}
// Blades of grass that lie about: short strokes, one to a cell, every one its own way.
vec2 blades(vec2 uv, float cells) {
  vec2 p = uv * cells;
  vec2 i = floor(p);
  vec2 top = vec2(0.0);
  for (int y = -2; y <= 2; y++) {
    for (int x = -2; x <= 2; x++) {
      vec2 c = i + vec2(x, y);
      vec2 h = hash22(mod(c, cells) + cells * 2.3);
      float a = 6.2832 * fract(h.x * 13.1 + h.y);
      vec2 d = p - c - h;
      vec2 q = vec2(d.x * cos(a) + d.y * sin(a), d.y * cos(a) - d.x * sin(a));
      q.y += 0.12 * q.x * q.x;
      float up = 0.5 + q.x / 3.4;
      float wide = 0.17 * (1.05 - up);
      float on = smoothstep(wide, wide * 0.35, abs(q.y)) * step(0.0, up) * step(up, 1.0);
      float high = on * (0.25 + 0.75 * up) * (0.6 + 0.4 * h.y);
      if (high > top.x) top = vec2(high, h.x);
    }
  }
  return top;
}
// Height, how light it is, and how open to the sky.
vec3 surface(vec2 uv) {
  if (uLayer == 0) {
    vec2 big = pebbles(uv, 150.0);
    vec2 small = pebbles(uv + 0.37, 290.0);
    float stone = smoothstep(0.62, 0.2, big.x) * step(0.35, big.y);
    float chip = smoothstep(0.6, 0.2, small.x);
    float worn = many(uv, 6.0, 4);
    float h = max(stone * (0.65 + 0.35 * big.y), chip * 0.55) * (0.75 + 0.5 * worn);
    // Stones of every grey, a few nearly white, in tar that is much darker.
    float pale = smoothstep(0.93, 0.99, big.y);
    float tone = 0.27 + 0.22 * worn + stone * (0.1 + (big.y - 0.45) * 0.6 + pale * 0.25) + chip * (0.05 + (small.y - 0.42) * 0.42);
    return vec3(h * 0.7, tone, mix(0.5, 1.0, smoothstep(0.02, 0.4, h)));
  }
  if (uLayer == 1) {
    float broad = many(uv, 5.0, 5);
    float fine = many(uv, 70.0, 3);
    float grit = smoothed(uv, 420.0);
    vec2 pit = pebbles(uv, 46.0);
    float hole = smoothstep(0.15, 0.05, pit.x) * step(0.93, pit.y);
    return vec3(broad * 1.1 + fine * 0.46 + grit * 0.13 - hole * 0.3, 0.5 + (broad - 0.5) * 0.7 + (fine - 0.5) * 0.4 + (grit - 0.5) * 0.2 - hole * 0.2,
      mix(0.86, 1.0, smoothstep(0.3, 0.6, 0.5 * fine + 0.5 * grit)) * (1.0 - 0.5 * hole));
  }
  if (uLayer == 2) {
    // Short blades close together, with moss and earth in the dark between them.
    vec2 a = blades(uv, 58.0);
    vec2 b = blades(uv + 0.41, 83.0);
    float clump = many(uv, 9.0, 5);
    float h = max(a.x, b.x * 0.75);
    float own = a.x > b.x * 0.75 ? a.y : b.y;
    float in_ = smoothstep(0.02, 0.5, h);
    return vec3(h * 1.4 + clump * 0.8, 0.16 + 0.44 * in_ * (0.7 + 0.6 * own) + (clump - 0.5) * 0.7 + (smoothed(uv, 300.0) - 0.5) * 0.12, mix(0.42, 1.0, in_));
  }
  vec2 big = pebbles(uv, 38.0);
  vec2 small = pebbles(uv + 0.2, 120.0);
  float stone = smoothstep(0.42, 0.18, big.x) * step(0.6, big.y);
  float chip = smoothstep(0.55, 0.2, small.x) * step(0.3, small.y);
  float dust = many(uv, 9.0, 6);
  return vec3(stone * 0.9 + chip * 0.35 + dust * 1.3, 0.14 + dust * 0.66 + stone * (big.y - 0.6) * 0.7 + chip * (small.y - 0.5) * 0.3,
    mix(0.6, 1.0, smoothstep(0.25, 0.55, dust + 0.4 * max(stone, chip))));
}
void main() {
  vec3 s = surface(vUv);
  float r = surface(vUv + vec2(uTexel, 0.0)).x;
  float u = surface(vUv + vec2(0.0, uTexel)).x;
  float by = uLayer == 0 ? 2.2 : uLayer == 1 ? 7.5 : uLayer == 2 ? 1.6 : 2.6;
  vec2 lean = vec2(s.x - r, s.x - u) * by;
  outColor = vec4(lean / sqrt(1.0 + dot(lean, lean)) * 0.5 + 0.5, clamp(s.y, 0.0, 1.0), 0.5);
}
`;

/** For `uGrain`; plain until it has been drawn. */
export const uGrain: { value: Texture } = { value: plain() };

function plain(): Texture {
  const t = new DataArrayTexture(new Uint8Array(16).fill(128), 1, 1, 4);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

const LAYERS = Object.keys(GRAINS).length;

function tiled(texture: Texture, renderer: WebGLRenderer): void {
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
}

/** Takes them from photographs, one layer after the other. */
export function layGrain(renderer: WebGLRenderer, data: Uint8Array, size: number): void {
  const texture = new DataArrayTexture(data, size, size, LAYERS);
  tiled(texture, renderer);
  texture.needsUpdate = true;
  // It is on the graphics card by then, and too big to keep twice.
  texture.onUpdate = () => {
    texture.image.data = null;
    texture.onUpdate = null;
  };
  uGrain.value = texture;
}

/** What each layer is drawn as: concrete as plaster, rock, bark and gravel as soil. */
const DRAWN = [0, 1, 2, 3, 1, 3, 3, 3];

/** Draws them all. `size` is the number of dots to the side. */
export function drawGrain(renderer: WebGLRenderer, size: number): void {
  const target = new WebGLArrayRenderTarget(size, size, LAYERS, { depthBuffer: false });
  const { texture } = target;
  tiled(texture, renderer);
  const material = new RawShaderMaterial({
    glslVersion: GLSL3,
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: { uLayer: { value: 0 }, uTexel: { value: 1 / size } },
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const camera = new OrthographicCamera();
  for (let i = 0; i < LAYERS; i++) {
    material.uniforms['uLayer']!.value = DRAWN[i];
    material.uniformsNeedUpdate = true;
    renderer.setRenderTarget(target, i);
    renderer.render(quad, camera);
  }
  renderer.setRenderTarget(null);
  material.dispose();
  quad.geometry.dispose();
  uGrain.value = texture;
}

/** GLSL: one of several values, by the number of the layer. */
const byLayer = (of: (g: Grain) => string): string =>
  (Object.keys(GRAINS) as Grain[]).reduceRight(
    (rest, g) => (rest ? `layer < ${(GRAINS[g] + 0.5).toFixed(1)} ? ${of(g)} : ${rest}` : of(g)),
    '',
  );
const three = (v: readonly number[]): string => `vec3(${v.map((n) => n.toFixed(3)).join(', ')})`;

/**
 * GLSL: takes a sample of a layer where a surface lies, along whichever way it faces most. Changes the normal,
 * and gives back how light the spot is and which way its colour leans; `grainDye` makes a colour of that.
 */
export const GRAIN_GLSL = /* glsl */ `
float grainPer(float layer) { return ${byLayer((g) => (1 / SPAN[g]).toFixed(4))}; }
vec2 grainDepth(float layer) { return ${byLayer((g) => `vec2(${DEPTH[g].map((v) => v.toFixed(2)).join(', ')})`)}; }
vec3 grainDye(vec2 got, float layer, float at) {
  vec3 lean = ${byLayer((g) => three(TINT[g]))};
  return max((1.0 + (got.x - 0.5) * grainDepth(layer).y * at) * (1.0 + lean * (got.y - 0.5) * at * 0.8), 0.04);
}
uniform mediump sampler2DArray uGrain;
// How rough a spot is, how open to the sky, and what else bends its normal.
float grainRough = 0.8;
float grainOpen = 1.0;
vec3 grainLean = vec3(0.0);
vec3 grainFacing(vec3 seen) { return normalize((vec4(seen, 0.0) * viewMatrix).xyz); }
vec2 grain(vec3 at, vec3 dx, vec3 dy, vec3 facing, float layer, float per, float bump, float broad, inout vec3 seen) {
  vec3 side = abs(facing);
  vec2 uv; vec2 ux; vec2 uy; vec3 t; vec3 b;
  if (side.y > max(side.x, side.z)) { uv = at.xz; ux = dx.xz; uy = dy.xz; t = vec3(1.0, 0.0, 0.0); b = vec3(0.0, 0.0, 1.0); }
  else if (side.x > side.z) { uv = at.zy; ux = dx.zy; uy = dy.zy; t = vec3(0.0, 0.0, 1.0); b = vec3(0.0, 1.0, 0.0); }
  else { uv = at.xy; ux = dx.xy; uy = dy.xy; t = vec3(1.0, 0.0, 0.0); b = vec3(0.0, 1.0, 0.0); }
  vec4 near = textureGrad(uGrain, vec3(uv * per, layer), ux * per, uy * per);
  // The same again, larger and turned, so that nobody sees it repeat.
  mat2 turned = mat2(0.8, 0.6, -0.6, 0.8) * (per * 0.19);
  // Of grass only the clumps are seen that way: blades as long as an arm would look like hair.
  vec2 across = turned * ux; vec2 along = turned * uy;
  if (layer == 2.0) {
    across = normalize(across + 1e-7) * max(length(across), 0.016);
    along = normalize(along + vec2(0.0, 1e-7)) * max(length(along), 0.016);
  }
  vec4 wide = textureGrad(uGrain, vec3(turned * uv + 0.31, layer), across, along);
  vec2 lean = (near.xy * 2.0 - 1.0 + (wide.xy * 2.0 - 1.0) * broad) * bump;
  seen = normalize(seen + mat3(viewMatrix) * (t * lean.x + b * lean.y));
  return vec2(near.z * 0.62 + wide.z * 0.38, near.w * 0.6 + wide.w * 0.4);
}
`;
