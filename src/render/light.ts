import {
  Color,
  DataTexture,
  LinearFilter,
  RedFormat,
  RepeatWrapping,
  type Texture,
  Vector2,
  Vector3,
  Vector4,
} from 'three';

/**
 * The light of the moment. Every shader and light reads its colours from here, by reference;
 * `atmosphere.ts` changes them with the time of day and the weather. Starts as late afternoon.
 */
export const LIGHT = {
  /** Towards the sun: low in the south-west. */
  sunDir: new Vector3(-0.79, 0.6, 0.31).normalize(),
  sun: new Color(0xffd6a0),
  sunIntensity: 4.1,
  skyFill: new Color(0xb0c0e4),
  groundFill: new Color(0xd9a07a),
  fillIntensity: 1.9,
  zenith: new Color(0x2f78c4),
  upper: new Color(0x6bade0),
  horizon: new Color(0xf6dcb6),
  glow: new Color(0xffc27a),
};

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
  uWet: { value: 0 },
  uSnow: { value: 0 },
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
};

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
  vec3 c = mix(uUpper, uZenith, smoothstep(0.12, 0.75, h));
  c = mix(uHorizon, c, 1.0 - exp(-h * 7.5));
  c += uGlow * (0.24 * pow(s, 5.0) + 0.5 * pow(s, 48.0)) * (1.0 - 0.45 * h);
  return c;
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
