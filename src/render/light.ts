import {
  Color,
  CustomBlending,
  DataTexture,
  LinearFilter,
  OneFactor,
  RedFormat,
  RepeatWrapping,
  SrcAlphaFactor,
  type Texture,
  Vector2,
  Vector3,
  Vector4,
  ZeroFactor,
} from 'three';

/**
 * The light of the moment. Every shader and light reads its colours from here, by reference;
 * `atmosphere.ts` changes them with the time of day and the weather. Starts as late afternoon.
 */
export const LIGHT = {
  /** Towards the sun: low in the south-west. */
  sunDir: new Vector3(-0.79, 0.6, 0.31).normalize(),
  sun: new Color(0xffe6c8),
  sunIntensity: 6.5,
  /** Half of what a street sees above it is houses in the sun, so this is less blue than the sky. */
  skyFill: new Color(0xc3cad6),
  groundFill: new Color(0xa3957f),
  fillIntensity: 1.38,
  zenith: new Color(0x2c62a8),
  upper: new Color(0x5f97d2),
  horizon: new Color(0xc4d6e6),
  glow: new Color(0xfff0d8).multiplyScalar(0.62),
};

/** How many cars at a time have it dark under them. */
export const UNDER = 8;

/** The state of the air, as uniforms that every shader shares. */
export const AIR = {
  /** Thickness of the haze, 1 on a clear afternoon. */
  uHaze: { value: 1 },
  /** Wisps at 0, closed cloud at 1. */
  uCover: { value: 0 },
  uCloudLit: { value: new Color(1.25, 1.05, 0.82) },
  uCloudDim: { value: new Color(0.95, 0.9, 0.92) },
  /** Depth of the cloud shadows that drift over the land. */
  uShade: { value: 0.3 },
  uStars: { value: 0 },
  /** The face of the sun or moon, and the cosines where it begins and is full. */
  uDisc: { value: new Color(9, 6.4, 3.6) },
  uDiscEdge: { value: new Vector2(0.99935, 0.99965) },
  /** Daylight on whatever brings its own colours, such as the sea and smoke. */
  uDay: { value: new Color(1, 1, 1) },
  /** What the sun sends, for the glint on whatever is smooth. */
  uSunLight: { value: new Color(1, 1, 1) },
  /** Whether what mirrors leaves that to the pass that can see the whole picture, see `Pipeline`. */
  uMirror: { value: 0 },
  uWet: { value: 0 },
  uSnow: { value: 0 },
  /** 1 on the map of a city, where trees and lawns look like winter once it snows; see skopje/snow.ts. */
  uCity: { value: 0 },
  /** Street lamps, windows and headlights, 0 off to 1 at night. */
  uLamps: { value: 0 },
  /** Lamplight on the ground across the map: strength, and height of the ground it falls on. */
  uLampMap: { value: null as Texture | null },
  /** What that covers: its north-western corner, and how far it goes from there. */
  uLampBox: { value: new Vector4(0, 0, 1, 1) },
  /** What the heights in it are counted from. */
  uLampFloor: { value: -10 },
  /** Between the headlights of the car, and the way they point. */
  uBeamAt: { value: new Vector3() },
  uBeamDir: { value: new Vector3(1, 0, 0) },
  /** What stands on the ground, see `Contact`: where, with the cosine of its heading; half its size, with the sine. */
  uUnders: { value: 0 },
  uUnderAt: { value: Array.from({ length: UNDER }, () => new Vector4()) },
  uUnderBox: { value: Array.from({ length: UNDER }, () => new Vector4()) },
};

/** Blending for what only adds light. It leaves alone what says how much of a mirror lies behind it, see `Pipeline`. */
export const GLOWING = {
  blending: CustomBlending,
  blendSrc: SrcAlphaFactor,
  blendDst: OneFactor,
  blendSrcAlpha: ZeroFactor,
  blendDstAlpha: OneFactor,
} as const;

/** GLSL: sky radiance for a view direction. Shared by the dome, the haze and the water. */
export const SKY_GLSL = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uZenith;
uniform vec3 uUpper;
uniform vec3 uHorizon;
uniform vec3 uGlow;
vec3 skyColor(vec3 dir) {
  float h = max(dir.y, 0.0);
  float s = max(dot(dir, uSunDir), 0.0);
  vec3 c = mix(uUpper, uZenith, smoothstep(0.08, 0.8, h));
  c = mix(uHorizon, c, 1.0 - exp(-h * 5.6));
  // Dust in the air is bright towards the sun, most of all right beside it.
  c += uGlow * (0.16 * pow(s, 4.0) + 0.3 * pow(s, 24.0) + 0.9 * pow(s, 320.0)) * (1.0 - 0.3 * h);
  return c;
}
`;

/**
 * GLSL: what a pane of glass has before it: clouds, and the houses over the street with their windows, which move
 * past as one does. Needs `skyColor`, `uNoise`, and to know the way out of the wall and the way along it.
 */
export const MIRRORED_GLSL = /* glsl */ `
uniform float uCover;
uniform vec3 uCloudLit;
uniform vec3 uCloudDim;
vec3 heavens(vec3 dir) {
  vec3 c = skyColor(dir);
  vec2 p = dir.xz / (dir.y + 0.16);
  float n = texture2D(uNoise, p * 0.021).r * 0.6 + texture2D(uNoise, p * 0.067 + 0.3).r * 0.28 + texture2D(uNoise, p * 0.19 + 0.7).r * 0.12;
  float cloud = smoothstep(0.5 - 0.42 * uCover, 0.68 - 0.3 * uCover, n);
  float thick = smoothstep(0.55, 0.85, n);
  return mix(c, mix(uCloudLit * 0.78, uCloudDim, thick * 0.75 + 0.2 * uCover), cloud * 0.9 * smoothstep(0.0, 0.1, dir.y));
}
vec3 across(vec3 at, vec3 dir, vec3 out_, vec3 along, float ground, float other) {
  float leaves = max(dot(dir, out_), 0.03);
  float far = 21.0 / leaves;
  vec3 hit = at + dir * far;
  // By the points of the compass, or a round house would see the whole city slide past.
  float u = abs(along.x) > abs(along.z) ? hit.x : hit.z;
  float plot = floor(u / 17.0 + other);
  vec2 luck = vec2(hash12(vec2(plot, floor(other * 9.0))), hash12(vec2(plot + 7.0, 3.0)));
  float up = hit.y - ground;
  float tall = 7.0 + 17.0 * luck.x;
  vec3 seen = heavens(normalize(vec3(dir.x, max(dir.y, 0.0) + 0.02, dir.z)));
  // How much of it one dot of the picture takes in.
  float blur = min(0.25 + (distance(cameraPosition, at) + far) * 0.0011 / leaves, 14.0);
  float roof = smoothstep(tall + 0.15 + blur, tall - blur * 0.2, up) * smoothstep(620.0, 260.0, far);
  vec3 wall = mix(vec3(0.42, 0.39, 0.34), mix(vec3(0.36, 0.2, 0.15), vec3(0.3, 0.32, 0.33), step(0.66, luck.y)), step(0.45, luck.y));
  vec2 w = abs(fract(vec2(u / 3.1, up / 2.9)) - vec2(0.5, 0.55));
  float dark = smoothstep(0.27 + blur * 0.16, 0.23 - blur * 0.1, w.x) * smoothstep(0.29 + blur * 0.16, 0.24 - blur * 0.1, w.y);
  wall *= 1.0 - 0.4 * mix(dark, 0.3, smoothstep(0.6, 2.2, blur));
  // Trees along the kerb, cars, and the road.
  float row = u / 9.0 + other * 5.0;
  float each = hash12(vec2(floor(row), 11.0));
  vec2 crown = vec2((fract(row) - 0.5) * 9.0 + each - 0.5, (up - 4.0 - each) * 0.85);
  wall = mix(wall, vec3(0.075, 0.09, 0.045) * (0.7 + 0.12 * up), step(0.35, each) * (1.0 - smoothstep(1.5, 2.6 + blur, length(crown))) * 0.9);
  wall = mix(vec3(0.17, 0.165, 0.16), wall, smoothstep(-0.3, 0.6, up));
  return mix(seen, wall * uDay * (0.62 + 0.25 * luck.x), roof);
}
`;

export const skyUniforms = () => ({
  ...AIR,
  uSunDir: { value: LIGHT.sunDir },
  uZenith: { value: LIGHT.zenith },
  uUpper: { value: LIGHT.upper },
  uHorizon: { value: LIGHT.horizon },
  uGlow: { value: LIGHT.glow },
});

const HASH_GLSL = /* glsl */ `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
`;

const CLOUD_GLSL = /* glsl */ `
uniform float uShade;
// Shadows of drifting clouds, sliding over the land.
float cloudShade(vec2 p, float t) {
  float n = vnoise(p * 0.0036 + t * vec2(0.013, 0.005)) * 0.62
          + vnoise(p * 0.0105 + t * vec2(0.022, 0.012) + 4.0) * 0.38;
  return 1.0 - uShade * smoothstep(0.5, 0.74, n);
}
`;

/** Value noise, worked out on the spot. For vertex shaders. */
export const NOISE_GLSL = /* glsl */ `${HASH_GLSL}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x),
             mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x), f.y);
}
${CLOUD_GLSL}`;

/** GLSL: which way the skin of a river faces, by the place, the time and how far off the eye is. Needs `vnoise`. */
export const WAVES_GLSL = /* glsl */ `
float ripples(vec2 p, float t, float fine) {
  float a = vnoise(p * vec2(0.17, 0.42) + t * vec2(-0.34, 0.05));
  float b = vnoise(mat2(0.8, 0.6, -0.6, 0.8) * p * vec2(0.62, 0.9) + t * vec2(-0.5, 0.21) + 9.0);
  float c = vnoise(mat2(0.6, -0.8, 0.8, 0.6) * p * 2.3 + t * vec2(0.9, -0.7) + 31.0);
  return a * 1.1 + b * 0.42 + c * 0.13 * fine;
}
vec3 waves(vec2 p, float t, float away) {
  float e = 0.12 + away * 0.004;
  float fine = 1.0 - smoothstep(20.0, 90.0, away);
  float h = ripples(p, t, fine);
  vec2 lean = vec2(h - ripples(p + vec2(e, 0.0), t, fine), h - ripples(p + vec2(0.0, e), t, fine)) / e;
  return normalize(vec3(lean.x * 0.11, 1.0, lean.y * 0.11));
}
`;

const NOISE_SIZE = 256;

/** The same kind of noise read from a small texture: one look-up a time, which phones much prefer. */
export const TEXTURE_NOISE_GLSL = /* glsl */ `
uniform sampler2D uNoise;
${HASH_GLSL}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  return texture2D(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / ${NOISE_SIZE.toFixed(1)}).r;
}
${CLOUD_GLSL}`;

/** For `uNoise`. */
export const uNoise = { value: noiseTexture() };

function noiseTexture(): DataTexture {
  const data = new Uint8Array(NOISE_SIZE * NOISE_SIZE);
  // A linear congruential walk; only its evenness matters.
  let v = 20011;
  for (let i = 0; i < data.length; i++) {
    v = (Math.imul(v, 1664525) + 1013904223) >>> 0;
    data[i] = v >>> 24;
  }
  const t = new DataTexture(data, NOISE_SIZE, NOISE_SIZE, RedFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}
