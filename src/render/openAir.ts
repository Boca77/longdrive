/** What weather and lamplight do to every lit surface: wet, snowed on, or in the beam of a headlight. */
import type { Material, WebGLProgramParametersWithUniforms } from 'three';
import { COLD, NEVE } from '../world/neve';
import { AIR, LIGHT, SKY_GLSL, skyUniforms, UNDER, uNoise } from './light';
import { SNOW, SNOW_GLSL, TOWN, TOWN_GLSL } from './snowLie';

export interface OpenAirOptions {
  /** Share of the snow that stays lying, more than 1 where it sticks to slopes too; and of the rain that soaks in. */
  snow?: number;
  soak?: number;
  /** Puddles that mirror the sky. For roads. */
  sheen?: boolean;
  /** Smooth enough to mirror what is round it: paint, or only the glass among the rest. */
  gloss?: 'paint' | 'glass' | null;
  /** Whether the shader knows `grainRough` and `grainOpen`, how rough a spot is and how open to the sky; see grain.ts. */
  rough?: boolean;
  /** With `glass`: whether pale colours that lean towards blue are bare metal. */
  metal?: boolean;
  /** Whether vertex colours say what glows at night, see GeoBuilder. */
  glows?: boolean;
  /** Whether cars may stand on it, and keep the light off. */
  stood?: boolean;
  /** The land itself, where the snow lies deep enough to have a shape; see snow.ts. Its shader has to know `vnoise`. In a city it lies otherwise. */
  drifts?: boolean | 'town';
  /** A road that is driven on all winter: snow pressed hard, with ruts in it. Needs the same. Or a street or pavement of a city, a bridge, or the paint on one. */
  packed?: boolean | 'street' | 'deck' | 'paint';
}

/** Heights in the lamp map go up this many metres from its floor. */
export const LAMP_RISE = 260;

const DECLARE = /* glsl */ `
uniform float uWet;
uniform float uSnow;
uniform float uCity;
uniform float uLamps;
uniform sampler2D uLampMap;
uniform vec4 uLampBox;
uniform float uLampFloor;
uniform vec3 uBeamAt;
uniform vec3 uBeamDir;
uniform vec3 uSunLight;
uniform float uMirror;
uniform int uUnders;
uniform vec4 uUnderAt[${UNDER}];
uniform vec4 uUnderBox[${UNDER}];
// What of a mirror it is; see Pipeline.
float airMirror = 0.0;
// How much of it is bare ice.
float airIce = 0.0;
// How much of a road is under pressed snow, and the tint of its shade.
float airPacked = 0.0;
vec3 airShade = vec3(1.0);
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
// How much of the light is kept out by the cars that stand here: of the sky, and of the sun.
vec2 underneath(vec3 at) {
  vec2 open = vec2(1.0);
  for (int i = 0; i < uUnders; i++) {
    vec3 d = at - uUnderAt[i].xyz;
    if (d.y > 0.5 || d.y < -1.4 || dot(d.xz, d.xz) > 90.0) continue;
    vec4 box = uUnderBox[i];
    float c = uUnderAt[i].w;
    vec2 q = abs(vec2(d.x * c + d.z * box.z, d.z * c - d.x * box.z)) - box.xy + 0.12;
    float off = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    // The higher it flies, the less it keeps out.
    float down = smoothstep(-1.4, -0.12, d.y);
    open *= 1.0 - down * vec2(0.86 * smoothstep(0.75, -0.3, off), 0.9 * smoothstep(0.02, -0.25, off));
  }
  return open;
}
// Lamplight at a point: pools under the street lamps, and the headlights of the car.
vec3 lamplight(vec3 at, vec3 n, vec3 up) {
  vec4 spot = texture2D(uLampMap, (at.xz - uLampBox.xy) / uLampBox.zw);
  // On the ground, and up on the bridges over it.
  vec2 rise = at.y - (spot.ga * ${LAMP_RISE.toFixed(1)} + uLampFloor);
  vec2 lit = spot.rb * smoothstep(8.5, 2.5, rise) * smoothstep(-4.0, -2.0, rise);
  float pool = (lit.x + lit.y) * (0.62 + 0.38 * dot(n, up));
  vec3 light = vec3(1.0, 0.62, 0.3) * pool * 1.6;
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
    ${
      snow > 1
        ? `// Boughs that have carried it all winter have shaken most of it off again: it lies on them here and there.
    float held = texture2D(uNoise, vec2(airAt.x + airAt.z * 0.7, airAt.y * 1.7) * 0.0052).r * 0.55 + texture2D(uNoise, vec2(airAt.x * 0.8 - airAt.z, airAt.y * 2.0) * 0.0137).r * 0.45;
    lies *= mix(1.0, 0.7 * smoothstep(0.42, 0.66, held), winter(airAt));
    // Boughs in a city that it has just fallen on are white through and through, but for what the wind took.
    lies = mix(lies, max(lies, 0.35 + 0.6 * smoothstep(0.3, 0.55, held)), uCity * uSnow);
    // And nothing on them is as green as in summer.
    diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)) * vec3(1.02, 0.96, 0.88), 0.8 * uCity * uSnow);`
        : ''
    }
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.84, 0.9), lies * white * ${snow < 1 ? '0.8' : '0.94'});
  }`
      : ''
  }
`;

/** Deep snow, instead of the thin cover above. */
const DRIFTS = /* glsl */ `
  float deep = uBasin > 0.5 ? winter(airAt) * smoothstep(0.42, 0.68, airFlat) : 0.0;
  float thin = 0.0;
  if (deep > 0.0) {
    vec2 p = airAt.xz;
    vec2 m = snowMap(p);
    // Slopes that hold no drifts are still not smooth.
    m.y = max(m.y, 0.3 * step(2.0, m.x));
    float eye = length(vViewPosition);
    float fine = 1.0 - smoothstep(25.0, 110.0, eye);
    float e = 0.1 + eye * 0.004;
    float h = snowTop(p, m, fine);
    vec2 lean = vec2(h - snowTop(p + vec2(e, 0.0), m, fine), h - snowTop(p + vec2(0.0, e), m, fine)) / e;
    // Banks fall away from the road, which the map says and the noise does not.
    vec2 beside = vec2(snowMap(p + vec2(0.8, 0.0)).x, snowMap(p + vec2(0.0, 0.8)).x) - m.x;
    if (m.x > -0.2 && m.x < 5.5) lean -= beside / 0.8 * m.y * 0.45 * (smoothstep(-0.2, 0.5, m.x) * (1.0 - smoothstep(0.8, 1.6, m.x)) - 0.4 * smoothstep(2.0, 3.0, m.x) * (1.0 - smoothstep(4.0, 5.5, m.x)));
    // Crumbs and crust, as far as one can make them out.
    float close = 1.0 - smoothstep(6.0, 32.0, eye);
    if (close > 0.0) {
      float c = vnoise(p * 4.1) * 0.03 + vnoise(p * 11.0 + 3.0) * 0.011;
      lean += close * vec2(c - vnoise(p * 4.1 + vec2(0.2, 0.0)) * 0.03 - vnoise(p * 11.0 + vec2(3.54, 3.0)) * 0.011,
                           c - vnoise(p * 4.1 + vec2(0.0, 0.2)) * 0.03 - vnoise(p * 11.0 + vec2(3.0, 3.54)) * 0.011) / 0.049;
    }
    normal = normalize(normal + mat3(viewMatrix) * vec3(lean.x, 0.0, lean.y) * deep);
    // Two whites that hardly differ, so that it is nowhere one flat colour.
    vec3 white_ = mix(vec3(0.74, 0.79, 0.87), vec3(0.87, 0.875, 0.88), smoothstep(0.25, 0.75, vnoise(p * 0.33) * 0.6 + vnoise(p * 1.7 + 5.0) * 0.4));
    diffuseColor.rgb = mix(diffuseColor.rgb, white_ * min(vCloud, 1.0), deep);
    // Crests are thin, and light comes through them.
    thin = deep * m.y * smoothstep(0.3, 0.95, h);
  }
`;

const DRIFTS_LIT = /* glsl */ `
  if (deep > 0.0) {
    vec3 look = normalize(airAt - cameraPosition);
    // Shade on snow has the colour of the sky.
    reflectedLight.indirectDiffuse *= mix(vec3(1.0), vec3(0.62, 0.75, 0.8), deep);
    float into = max(dot(look, uSunDir), 0.0);
    reflectedLight.directDiffuse += uSunLight * vec3(1.0, 0.72, 0.5) * diffuseColor.rgb * thin * into * into * into * 0.055;
    // It glitters towards the sun, all over and softly.
    vec3 toEye = normalize(vViewPosition);
    vec3 between_ = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz + toEye);
    float a2 = 0.2;
    float nh = max(dot(normal, between_), 0.0);
    float lobe = a2 / (3.1416 * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0));
    float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(toEye, between_), 0.0), 5.0);
    totalEmissiveRadiance += min(uSunLight * lobe * fresnel * airOpen * 0.35 * deep, vec3(4.0));
  }
`;

/** Snow on a road, pressed by the wheels, with two ruts to a lane and ice where they have polished it. */
const PACKED = /* glsl */ `
  if (uBasin > 0.5 && white > 0.0) {
    vec2 p = airAt.xz;
    float e = snowMap(p).x;
    if (e < 3.0) {
      vec2 across = (vec2(snowMap(p + vec2(0.7, 0.0)).x, snowMap(p + vec2(0.0, 0.7)).x) - e) / 0.7;
      float wander = (vnoise(p * 0.11) - 0.5) * 0.5;
      vec2 off = (vec2(e) + vec2(0.98, 2.6) + wander) / 0.3;
      vec2 ruts = exp(-off * off);
      float rut = max(ruts.x, ruts.y);
      float grit = vnoise(p * 2.3) * 0.6 + vnoise(p * 7.0 + 2.0) * 0.4;
      float ice = smoothstep(0.6, 0.74, vnoise(p * 0.085 + 11.0) * 0.72 + vnoise(p * 0.5) * 0.28) * smoothstep(-0.3, -1.0, e);
      ice = max(ice, rut * smoothstep(0.35, 0.7, vnoise(p * 0.21 + 3.0)) * 0.7);
      vec3 snow_ = mix(vec3(0.6, 0.66, 0.76), vec3(0.78, 0.8, 0.84), grit);
      snow_ = mix(snow_, vec3(0.3, 0.355, 0.44), rut * 0.72);
      snow_ = mix(snow_, vec3(0.2, 0.27, 0.36), ice * 0.75);
      diffuseColor.rgb = mix(diffuseColor.rgb, snow_ * vCloud, white);
      grainRough = mix(grainRough, mix(mix(0.74, 0.5, rut), 0.24, ice), white);
      grainOpen = mix(grainOpen, 1.0 - 0.3 * rut, white);
      // Down into each rut and up again, and what the tyres have left in between.
      float down = dot(ruts * off, vec2(1.0)) * 0.42;
      float g0 = vnoise(p * 3.1);
      vec2 rough_ = vec2(g0 - vnoise(p * 3.1 + vec2(0.3, 0.0)), g0 - vnoise(p * 3.1 + vec2(0.0, 0.3))) * 0.9 * (1.0 - ice) * (1.0 - smoothstep(15.0, 70.0, length(vViewPosition)));
      vec2 lean = -across * down + rough_;
      normal = normalize(normal + mat3(viewMatrix) * vec3(lean.x, 0.0, lean.y) * white * (1.0 - 0.7 * ice));
      airIce = ice * white;
      airPacked = white;
      airShade = vec3(0.66, 0.78, 0.82);
    }
  }
`;

/** The same in a city, where it is trodden, dug into and thrown about. */
const DRIFTS_TOWN = /* glsl */ `
  float deep = uSnow * smoothstep(0.42, 0.68, airFlat);
  float crest = 0.5;
  float thin = 0.0;
  if (deep > 0.0) {
    vec2 p = airAt.xz;
    float eye = length(vViewPosition);
    float fine = 1.0 - smoothstep(25.0, 90.0, eye);
    float known = townKnown(p);
    vec4 far = vec4(4.0, 0.0, 0.8, 0.0);
    float e = 0.09 + eye * 0.004;
    vec4 m = mix(far, townMap(p), known);
    float h = townTop(p, m, fine);
    vec2 lean = vec2(h - townTop(p + vec2(e, 0.0), mix(far, townMap(p + vec2(e, 0.0)), known), fine),
                     h - townTop(p + vec2(0.0, e), mix(far, townMap(p + vec2(0.0, e)), known), fine)) / e;
    float close = 1.0 - smoothstep(6.0, 28.0, eye);
    if (close > 0.0) {
      float c = vnoise(p * 4.7) * 0.03 + vnoise(p * 12.0 + 3.0) * 0.012;
      lean += close * vec2(c - vnoise(p * 4.7 + vec2(0.23, 0.0)) * 0.03 - vnoise(p * 12.0 + vec2(3.588, 3.0)) * 0.012,
                           c - vnoise(p * 4.7 + vec2(0.0, 0.23)) * 0.03 - vnoise(p * 12.0 + vec2(3.0, 3.588)) * 0.012) / 0.049;
    }
    normal = normalize(normal + mat3(viewMatrix) * vec3(lean.x, 0.0, lean.y) * deep);
    crest = townLump(p, fine);
    vec3 white_ = mix(vec3(0.82, 0.845, 0.88), vec3(0.9, 0.9, 0.9), smoothstep(0.25, 0.75, vnoise(p * 0.33) * 0.6 + vnoise(p * 1.7 + 5.0) * 0.4));
    // What was thrown there from the street brought its dirt along.
    float dirt = (1.0 - smoothstep(0.0, 1.3, m.r)) * m.g * (0.25 + 0.75 * vnoise(p * 1.3 + 9.0));
    white_ = mix(white_, vec3(0.42, 0.4, 0.38), 0.62 * dirt);
    diffuseColor.rgb = mix(diffuseColor.rgb, white_ * min(vCloud, 1.0), deep * smoothstep(0.02, 0.1, m.b + m.g));
    thin = deep * 0.5 * smoothstep(0.4, 0.8, crest);
  }
`;

/** Under a grey sky nothing throws a shadow: only that hollows see less of it tells them from the crests. */
const HOLLOWS =
  'reflectedLight.indirectDiffuse *= mix(1.0, mix(0.76, 1.14, smoothstep(0.12, 0.6, crest)), deep);';

/** A street in the snow: bare and wet where the wheels run, slush between them; and pavements that were shovelled and trodden. */
const STREET = (kind: 'street' | 'deck' | 'paint'): string => /* glsl */ `
  if (uCity * uSnow > 0.0) {
    vec2 p = airAt.xz;
    float eye = length(vViewPosition);
    // The map only says what lies on the ground.
    float known = ${kind === 'deck' ? '0.0' : 'townKnown(p)'};
    float e = ${kind === 'deck' ? '-4.0' : 'townMap(p).r'};
    float tar = ${kind === 'paint' ? '0.0' : '1.0 - smoothstep(0.23, 0.29, dot(vColor.rgb, vec3(0.3, 0.5, 0.2)))'};
    float road = ${kind === 'paint' ? '1.0' : 'max(tar, known * smoothstep(-0.2, -0.7, e))'};
    float grit = vnoise(p * 2.1) * 0.5 + vnoise(p * 6.3 + 2.0) * 0.5;
    float wide = vnoise(p * 0.13 + 5.0) * 0.6 + vnoise(p * 0.55 + 1.0) * 0.4;
    // Two ruts to a lane, counted from the kerb.
    float lane = -e - 0.25 + (vnoise(p * 0.09) - 0.5) * 0.5;
    vec2 off = (vec2(mod(lane, 3.3)) - vec2(0.85, 2.4)) / 0.42;
    vec2 ruts = exp(-off * off) * smoothstep(0.1, 0.6, lane) * (1.0 - smoothstep(8.5, 10.0, lane));
    float rut = max(ruts.x, ruts.y) * known + 0.45 * (1.0 - known);
    float bare = smoothstep(0.34, 0.62, rut * 0.85 + (wide - 0.5) * 0.7 + (grit - 0.5) * 0.35);
    vec3 slush = mix(vec3(0.36, 0.37, 0.39), vec3(0.72, 0.74, 0.78), smoothstep(0.25, 0.75, grit * 0.6 + wide * 0.55 - 0.1));
    // White as it fell along the kerb, where nobody drives.
    slush = mix(slush, vec3(0.8, 0.82, 0.86), smoothstep(-0.9, 0.1, e) * known * 0.7);
    vec3 street = mix(slush, diffuseColor.rgb * mix(0.72, 0.5, tar), bare * mix(0.7, 0.94, tar));
    // Where people walk it is grey and thin, along the walls it is as it fell.
    float trod = smoothstep(0.4, 0.62, vnoise(p * 0.31 + 3.0) * 0.5 + vnoise(p * 1.1) * 0.3 + vnoise(p * 3.4) * 0.2);
    vec3 walked = mix(mix(vec3(0.74, 0.77, 0.82), vec3(0.87, 0.88, 0.9), grit), mix(diffuseColor.rgb * 0.7, vec3(0.55, 0.56, 0.59), 0.45), trod * 0.8);
    float flat_ = smoothstep(0.5, 0.8, airFlat) * uSnow;
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(walked, street, road) * vCloud, flat_);
    float cover = mix(1.0 - 0.8 * trod, 1.0 - bare, road) * flat_;
    grainRough = mix(grainRough, mix(0.85, 0.3, bare * road), flat_);
    grainOpen = mix(grainOpen, 1.0, cover);
    float g0 = vnoise(p * 3.1);
    vec2 lean = vec2(g0 - vnoise(p * 3.1 + vec2(0.3, 0.0)), g0 - vnoise(p * 3.1 + vec2(0.0, 0.3))) * (1.0 - smoothstep(15.0, 60.0, eye));
    normal = normalize(normal + mat3(viewMatrix) * vec3(lean.x, 0.0, lean.y) * cover);
    airIce = bare * road * flat_ * 0.4;
    airPacked = cover;
  }
`;

/** Before lamplight is added: how much of the sun gets here. */
const SUNLIT = /* glsl */ `
  float airOpen = clamp(dot(reflectedLight.directDiffuse, vec3(1.0)) * 3.1416
                        / max(dot(diffuseColor.rgb * uSunLight, vec3(1.0)), 0.01), 0.0, 1.0);`;

/** Little hollows get less light, most of all of that which comes from all round. Then the glint of the sun, as wide as the spot is rough. */
const ROUGH = (glint: boolean): string => /* glsl */ `
  reflectedLight.indirectDiffuse *= grainOpen;
  reflectedLight.directDiffuse *= mix(1.0, grainOpen, 0.45);
  ${
    glint
      ? `{
    vec3 toEye = normalize(vViewPosition);
    vec3 between_ = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz + toEye);
    float a2 = grainRough * grainRough * grainRough * grainRough;
    float nh = max(dot(normal, between_), 0.0);
    float lobe = a2 / (3.1416 * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0));
    float fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(toEye, between_), 0.0), 5.0);
    totalEmissiveRadiance += min(uSunLight * lobe * fresnel * airOpen * grainOpen * 0.3, vec3(4.0));
  }`
      : ''
  }`;

const SHEEN = /* glsl */ `
  {
    vec3 look = normalize(airAt - cameraPosition);
    float graze = pow(1.0 - max(-look.y, 0.0), 5.0);
    vec3 mirror = normalize(vec3(look.x, abs(look.y) + 0.04, look.z));
    // Dry tar still shines when looked along, most of all towards the sun.
    float flat_ = smoothstep(0.7, 0.95, airFlat);
    float still = max(0.07 * graze, airIce * (0.06 + 0.86 * graze)) * flat_;
    float rough = AIR_ROUGH;
    if (uWet > 0.0) {
      float puddle = smoothstep(0.42, 0.66, texture2D(uNoise, airAt.xz * 0.0017).r * 0.65
                                          + texture2D(uNoise, airAt.xz * 0.0075).r * 0.35);
      still = mix(still, (0.04 + 0.72 * graze) * mix(0.3, 0.95, puddle) * flat_, uWet);
      rough = mix(rough, mix(0.34, 0.1, puddle), uWet);
    }
    // The glint of the sun on what is polished.
    vec3 toSun = (viewMatrix * vec4(uSunDir, 0.0)).xyz;
    vec3 toEye = normalize(vViewPosition);
    vec3 between_ = normalize(toSun + toEye);
    float a2 = rough * rough * rough * rough;
    float nh = max(dot(normal, between_), 0.0);
    float lobe = a2 / (3.1416 * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0));
    float fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(toEye, between_), 0.0), 5.0);
    totalEmissiveRadiance += min(uSunLight * lobe * fresnel * airOpen * 0.3, vec3(12.0));
    reflectedLight.directDiffuse *= 1.0 - 0.6 * still;
    reflectedLight.indirectDiffuse *= 1.0 - 0.6 * still;
    if (uMirror > 0.5) airMirror = still;
    else totalEmissiveRadiance += skyColor(mirror) * still * 0.8;
  }
`;

const GLOSS = (only: boolean, metal: boolean): string => /* glsl */ `
  {
    vec3 look = normalize(airAt - cameraPosition);
    // A pane is smooth, whatever it is set in.
    vec3 out_ = normalize((vec4(${only ? 'normalize(vNormal) * faceDirection' : 'normal'}, 0.0) * viewMatrix).xyz);
    vec3 mirror = reflect(look, out_);
    float edge = pow(1.0 - max(dot(-look, out_), 0.0), 5.0);
    // Bare metal takes its look from what is round it, see METAL_GLSL.
    float blue = vColor.b / max(vColor.r, 0.002);
    float metal = ${metal ? 'smoothstep(1.03, 1.07, blue) * smoothstep(1.3, 1.2, blue) * smoothstep(0.2, 0.3, vColor.g)' : '0.0'};
    float shine = ${only ? '(0.13 + 0.8 * edge) * smoothstep(1.3, 1.7, blue) * step(vColor.b, 0.2) + metal * 0.7' : '0.075 + 0.8 * edge'};
    reflectedLight.directDiffuse *= 1.0 - 0.75 * metal;
    reflectedLight.indirectDiffuse *= 1.0 - 0.75 * metal;
    // The sky above, and the street and the houses along it below.
    vec3 seen = skyColor(normalize(vec3(mirror.x, max(mirror.y, 0.0) + 0.02, mirror.z)));
    vec2 drift = mirror.xz / (max(mirror.y, 0.0) + 0.2);
    float cloud = texture2D(uNoise, drift * 0.021).r * 0.65 + texture2D(uNoise, drift * 0.09 + 0.3).r * 0.35;
    seen = mix(seen, vec3(dot(uHorizon, vec3(0.36))), 0.75 * smoothstep(0.5, 0.66, cloud) * smoothstep(0.05, 0.25, mirror.y));
    ${only ? '// Old glass is never as blue as the sky.\n    seen = mix(vec3(dot(seen, vec3(0.33))) * vec3(0.95, 1.03, 1.02), seen, 0.5);' : ''}
    float along = atan(mirror.z, mirror.x) * 5.0 + (airAt.x + airAt.z) * 0.04;
    float house = textureLod(uNoise, vec2(floor(along) * 0.173, 0.37), 0.0).r;
    float leafy = textureLod(uNoise, vec2(along * 0.045, 0.71), 0.0).r;
    vec3 street = mix(vec3(0.1), mix(vec3(0.27, 0.24, 0.2), vec3(0.09, 0.1, 0.07), step(0.52, leafy)) * (0.6 + 0.8 * house), smoothstep(-0.04, 0.03, mirror.y)) * uDay * (0.5 + 0.5 * smoothstep(-0.6, 0.1, mirror.y));
    float over = mirror.y - 0.04 - 0.34 * max(house * house, 0.75 * leafy * leafy);
    totalEmissiveRadiance += mix(street, seen, smoothstep(0.0, 0.07, over)) * shine;
    totalEmissiveRadiance += uSunLight * pow(max(dot(mirror, uSunDir), 0.0), 700.0) * (${only ? 'shine * 14.0' : '1.6'}) * airOpen;
  }
`;

const SOAK = 0.34;

/** Puts a lit material out in the weather. Call after setting its own `onBeforeCompile`. */
export function openAir<T extends Material>(material: T, options: OpenAirOptions = {}): T {
  const {
    snow = 1,
    sheen = false,
    soak = sheen ? 0.5 : SOAK,
    gloss = null,
    glows = false,
    stood = snow > 0,
    rough = false,
    metal = false,
    drifts = false,
    packed = false,
  } = options;
  const [neve, town] = [drifts === true || packed === true, drifts === 'town' || typeof packed === 'string'];
  const own = material.onBeforeCompile.bind(material);
  // Asked for now, while it still tells this material's own changes from another's.
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    own(shader, renderer);
    Object.assign(
      shader.uniforms,
      sheen || gloss ? skyUniforms() : AIR,
      { uNoise },
      rough || drifts ? { uSunDir: { value: LIGHT.sunDir } } : {},
      neve ? SNOW : {},
      town ? TOWN : {},
    );
    const noise = shader.fragmentShader.includes('uniform sampler2D uNoise')
      ? ''
      : 'uniform sampler2D uNoise;\n';
    shader.fragmentShader = shader.fragmentShader
      .replace(
        'void main() {',
        `${noise}${DECLARE}${gloss ? 'uniform vec3 uDay;\n' : ''}${sheen || gloss ? SKY_GLSL : rough || drifts ? 'uniform vec3 uSunDir;\n' : ''}${neve ? SNOW_GLSL : ''}${town ? TOWN_GLSL : ''}\nvoid main() {`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        ${surface(snow, soak)}
        ${drifts ? (town ? DRIFTS_TOWN : DRIFTS) : ''}${packed ? (town ? STREET(packed as 'street') : PACKED) : ''}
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
        ${
          stood
            ? `if (airFlat > 0.35 && uUnders > 0) {
          vec2 open = underneath(airAt);
          reflectedLight.indirectDiffuse *= open.x;
          reflectedLight.directDiffuse *= open.y;
        }`
            : ''
        }
        ${sheen || gloss || rough || drifts ? SUNLIT : ''}
        ${drifts ? DRIFTS_LIT : ''}${drifts && town ? HOLLOWS : ''}${packed ? 'reflectedLight.indirectDiffuse *= mix(vec3(1.0), airShade, airPacked);' : ''}
        ${rough ? ROUGH(!sheen && gloss !== 'paint') : ''}
        if (uLamps > 0.0) {
          reflectedLight.directDiffuse += diffuseColor.rgb * lamplight(airAt, normal, airUp)${drifts ? ' * (1.0 - 0.8 * deep)' : packed ? ' * (1.0 - 0.62 * airPacked)' : ''};
        }
        ${sheen ? SHEEN.replace('AIR_ROUGH', rough ? 'grainRough' : '0.52') : ''}${gloss ? GLOSS(gloss === 'glass', metal) : ''}`,
      )
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
        ${sheen ? 'if (airMirror > 0.01) gl_FragColor.a = -0.5 * airMirror;' : ''}`,
      );
  };
  material.customProgramCacheKey = () =>
    `${key}|air-${snow}-${soak}-${sheen}-${gloss}-${glows}-${stood}-${rough}-${metal}-${drifts}-${packed}`;
  return material;
}
