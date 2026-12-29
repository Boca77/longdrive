/** The shape of deep snow, for every shader that draws it or is buried in it; see snow.ts. */
import { DataTexture, Vector3 } from 'three';
import { SNOWFIELD } from '../world/snowfield';

/** GLSL: how high the snow stands over the ground. Needs `vnoise` and `snowMap`. */
export const SNOW_GLSL = /* glsl */ `
uniform sampler2D uSnowMap;
uniform float uBasin;
// Metres to the edge of the road, and how deep it may lie.
vec2 snowMap(vec2 p) {
  return texture2D(uSnowMap, (p - vec2(${SNOWFIELD.x0.toFixed(1)}, ${SNOWFIELD.z0.toFixed(1)})) / vec2(${SNOWFIELD.w.toFixed(1)}, ${SNOWFIELD.h.toFixed(1)})).rg;
}
float snowTop(vec2 p, vec2 m, float fine) {
  float wide = vnoise(p * 0.052);
  float mid = vnoise(mat2(0.8, 0.6, -0.6, 0.8) * p * 0.19 + 7.0);
  float lump = vnoise(mat2(0.6, -0.8, 0.8, 0.6) * p * 0.52 + 19.0);
  float small = vnoise(p * 1.25 + 31.0);
  float field = 0.06 + 0.5 * smoothstep(0.2, 0.85, wide) + 0.34 * mid + 0.4 * lump * lump + 0.13 * small * fine;
  float bank = 0.2 + 0.36 * mid + 0.62 * lump * lump + 0.26 * small * fine;
  float ridge = smoothstep(-0.15, 1.25, m.x) * (1.0 - smoothstep(2.0, 5.5, m.x));
  return (ridge * bank + smoothstep(0.7, 5.0, m.x) * field) * m.y;
}
`;

/** What every shader that knows of the snow reads. Nothing lies anywhere until it has been laid. */
export const SNOW = {
  uSnowMap: { value: new DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1) },
  uBasin: { value: 0 },
};
SNOW.uSnowMap.value.needsUpdate = true;

/** Metres to the side of the map that goes round with the eye in a city. */
export const TOWN_SPAN = 256;

/** The same for a city, see skopje/snow.ts. Needs `vnoise`. */
export const TOWN_GLSL = /* glsl */ `
uniform sampler2D uTownMap;
uniform vec3 uTownEye;
// Metres to the edge of the street, how much the plough has thrown there, how much lies, and how high above the land.
vec4 townMap(vec2 p) { return texture2D(uTownMap, p / ${TOWN_SPAN.toFixed(1)}); }
// Whether the map still knows of a place.
float townKnown(vec2 p) { return 1.0 - smoothstep(0.86, 0.97, distance(p, uTownEye.xy) / max(uTownEye.z, 1.0)); }
// Lumps and hollows, 0 to 1.
float townLump(vec2 p, float fine) {
  float lump = vnoise(mat2(0.6, -0.8, 0.8, 0.6) * p * 0.75 + 19.0);
  return vnoise(mat2(0.8, 0.6, -0.6, 0.8) * p * 0.21 + 7.0) * 0.36 + lump * lump * 0.42 + vnoise(p * 1.9 + 31.0) * 0.22 * fine;
}
float townTop(vec2 p, vec4 m, float fine) {
  float lump = townLump(p, fine);
  float bank = smoothstep(-0.9, 0.15, m.r) * (1.0 - smoothstep(0.55, 1.5, m.r)) * m.g;
  float field = m.b * (0.07 + 0.2 * vnoise(p * 0.06) + 0.34 * lump);
  return bank * (0.13 + 0.62 * lump) + field * (1.0 - 0.5 * bank);
}
`;

/** What those shaders read. */
export const TOWN = {
  uTownMap: { value: new DataTexture(new Uint8Array(4), 1, 1) },
  /** Where the eye is, x and z, and how far round it the map is good. */
  uTownEye: { value: new Vector3() },
};
TOWN.uTownMap.value.needsUpdate = true;
