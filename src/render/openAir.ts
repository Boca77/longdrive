/** What weather and lamplight do to every lit surface: wet, snowed on, or in the beam of a headlight. */
import type { Material, WebGLProgramParametersWithUniforms } from 'three';
import { MAP, MAP_D, MAP_W } from '../world/nature';
import { COLD, NEVE } from '../world/neve';
import { AIR, SKY_GLSL, skyUniforms, uNoise } from './light';

export interface OpenAirOptions {
  /** Share of the snow that stays lying, more than 1 where it sticks to slopes too; and of the rain that soaks in. */
  snow?: number;
  soak?: number;
  /** Puddles that mirror the sky. For roads. */
  sheen?: boolean;
  /** Whether vertex colours say what glows at night, see GeoBuilder. */
  glows?: boolean;
}

/** Heights in the lamp map run from here, in metres, with this much to a unit. */
export const LAMP_FLOOR = -10;
export const LAMP_RISE = 260;

const DECLARE = /* glsl */ `
uniform float uWet;
uniform float uSnow;
uniform float uLamps;
uniform sampler2D uLampMap;
uniform vec3 uBeamAt;
uniform vec3 uBeamDir;
// The high basin where winter stays, as coldAt has it, with a ragged edge to it.
float winter(vec3 at) {
  float away = distance(at.xz, vec2(${NEVE.x.toFixed(1)}, ${NEVE.z.toFixed(1)}));
  if (away > 1500.0) return 0.0;
  float ragged = texture2D(uNoise, at.xz * 0.006).r - 0.5;
  float basin = smoothstep(${COLD.far.toFixed(1)}, ${COLD.near.toFixed(1)}, away + ragged * 60.0)
              * smoothstep(${COLD.low.toFixed(1)}, ${COLD.high.toFixed(1)}, at.y + ragged * 26.0);
  // The peaks round about have some too.
  return max(basin, smoothstep(205.0, 262.0, at.y + ragged * 70.0) * smoothstep(1500.0, 1200.0, away));
}
// Lamplight at a point: pools under the street lamps, and the headlights of the car.
vec3 lamplight(vec3 at, vec3 n, vec3 up) {
  vec4 spot = texture2D(uLampMap, (at.xz - vec2(${MAP.x0.toFixed(1)}, ${MAP.z0.toFixed(1)})) / vec2(${MAP_W.toFixed(1)}, ${MAP_D.toFixed(1)}));
  // On the ground, and up on the bridges over it.
  vec2 rise = at.y - (spot.ga * ${LAMP_RISE.toFixed(1)} + ${LAMP_FLOOR.toFixed(1)});
  vec2 lit = spot.rb * smoothstep(8.5, 2.5, rise) * smoothstep(-4.0, -2.0, rise);
  float pool = (lit.x + lit.y) * (0.62 + 0.38 * dot(n, up));
  vec3 light = vec3(1.0, 0.6, 0.27) * pool * 2.1;
  vec3 d = at - uBeamAt;
  float ahead = dot(d, uBeamDir);
  if (ahead > 0.0 && ahead < 95.0) {
    vec3 side = normalize(vec3(-uBeamDir.z, 0.0, uBeamDir.x));
    float across = dot(d, side) / (ahead + 0.6);
    float over = dot(d, cross(side, uBeamDir)) / (ahead + 0.6);
    // Two lobes side by side, cut off at the top as dipped lights are.
    float a = abs(across) - 0.13;
    float beam = (exp(-a * a * 22.0) + 0.35 * exp(-across * across * 5.0)) * smoothstep(0.16, -0.02, over);
    float facing = 0.45 + 0.55 * max(dot(n, normalize((viewMatrix * vec4(-d, 0.0)).xyz)), 0.0);
    light += vec3(1.0, 0.86, 0.62) * beam * facing * smoothstep(0.0, 2.2, ahead)
           * (1.0 - smoothstep(35.0, 95.0, ahead)) * 11.0 / (1.0 + ahead * ahead * 0.005);
  }
  return light * uLamps;
}
`;

/** After the base colour and the normal are known. */
const surface = (snow: number, soak: number): string => /* glsl */ `
  // Works on any lit material, as they all know where the eye is from the surface.
  vec3 airAt = cameraPosition - vViewPosition * mat3(viewMatrix);
  vec3 airUp = viewMatrix[1].xyz;
  float airFlat = dot(normal, airUp);
  ${
    soak > 0
      ? `if (uWet > 0.0) diffuseColor.rgb *= 1.0 - uWet * ${soak.toFixed(2)} * (0.35 + 0.65 * smoothstep(0.0, 0.8, airFlat));`
      : ''
  }
  ${
    snow > 0
      ? `float white = max(uSnow, winter(airAt));
  if (white > 0.0) {
    float drift = texture2D(uNoise, airAt.xz * 0.0031).r * 0.6 + texture2D(uNoise, airAt.xz * 0.017).r * 0.4;
    float lies = smoothstep(0.3, 0.62, airFlat${snow > 1 ? ` + ${(snow - 1).toFixed(2)}` : ''} + (drift - 0.5) * 0.7) * ${snow < 1 ? `smoothstep(${(0.62 - snow).toFixed(2)}, ${(1.5 - snow).toFixed(2)}, drift * 0.7 + texture2D(uNoise, airAt.xz * 0.08).r * 0.3)` : '1.0'};
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.84, 0.9), lies * white * ${snow < 1 ? '0.8' : '0.94'});
  }`
      : ''
  }
`;

const SHEEN = /* glsl */ `
  {
    vec3 look = normalize(airAt - cameraPosition);
    float graze = pow(1.0 - max(-look.y, 0.0), 4.0);
    vec3 mirror = normalize(vec3(look.x, abs(look.y) + 0.04, look.z));
    // Dry tar still shines when looked along, most of all towards the sun.
    float still = 0.2 * graze * smoothstep(0.7, 0.95, airFlat);
    if (uWet > 0.0) {
      float puddle = smoothstep(0.42, 0.66, texture2D(uNoise, airAt.xz * 0.0017).r * 0.65
                                          + texture2D(uNoise, airAt.xz * 0.0075).r * 0.35);
      still = mix(still, (0.04 + 0.66 * graze) * mix(0.32, 0.92, puddle) * smoothstep(0.7, 0.95, airFlat), uWet);
    }
    reflectedLight.directDiffuse *= 1.0 - 0.6 * still;
    reflectedLight.indirectDiffuse *= 1.0 - 0.6 * still;
    totalEmissiveRadiance += skyColor(mirror) * still * 0.72;
  }
`;

const SOAK = 0.34;

/** Puts a lit material out in the weather. Call after setting its own `onBeforeCompile`. */
export function openAir<T extends Material>(material: T, options: OpenAirOptions = {}): T {
  const { snow = 1, soak = SOAK, sheen = false, glows = false } = options;
  const own = material.onBeforeCompile.bind(material);
  // Asked for now, while it still tells this material's own changes from another's.
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    own(shader, renderer);
    Object.assign(shader.uniforms, sheen ? skyUniforms() : AIR, { uNoise });
    const noise = shader.fragmentShader.includes('uniform sampler2D uNoise')
      ? ''
      : 'uniform sampler2D uNoise;\n';
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${noise}${DECLARE}${sheen ? SKY_GLSL : ''}\nvoid main() {`)
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        ${surface(snow, soak)}
        ${
          glows
            ? `#ifdef USE_COLOR_ALPHA
          totalEmissiveRadiance += vec3(1.0, 0.6, 0.26) * (1.0 - vColor.a) * uLamps * 1.7;
        #endif`
            : ''
        }`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        if (uLamps > 0.0) {
          reflectedLight.directDiffuse += diffuseColor.rgb * lamplight(airAt, normal, airUp);
        }
        ${sheen ? SHEEN : ''}`,
      );
  };
  material.customProgramCacheKey = () => `${key}|air-${snow}-${soak}-${sheen}-${glows}`;
  return material;
}
