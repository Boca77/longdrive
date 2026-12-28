/** The shape of deep snow, for every shader that draws it or is buried in it; see snow.ts. */
import { DataTexture } from 'three';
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
