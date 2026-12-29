import {
  MeshLambertMaterial,
  type MeshLambertMaterialParameters,
  ShaderChunk,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { uBrush } from './brush';
import { openAir, type OpenAirOptions } from './openAir';
import { GRAIN_GLSL, GRAINS, uGrain } from './grain';
import { AIR, LIGHT, NOISE_GLSL, TEXTURE_NOISE_GLSL, uNoise } from './light';

/** Uniforms advanced once per frame and shared by every animated material. */
export const shared = {
  uTime: { value: 0 },
  /** Multiplier for wind and other ambient motion; 0 with reduced motion. */
  uWind: { value: 1 },
};

/** Light both sides of foliage and cloth as if they faced the viewer's side of the sun. */
export const UNFLIPPED_NORMALS = ShaderChunk.normal_fragment_begin.replace(
  'float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;',
  'float faceDirection = 1.0;',
);

/**
 * What roads and pavements are made of, told apart by how light they are: tar with stones in it,
 * patched, stained and cracked with age, or slabs with joints between them.
 */
const ROAD = /* glsl */ `
          float light = dot(vColor.rgb, vec3(0.3, 0.5, 0.2));
          float tar = 1.0 - smoothstep(0.24, 0.29, light);
          float eyes = distance(cameraPosition, vSurfacePos);
          if (tar > 0.0) {
            vec2 p = vSurfacePos.xz;
            vec4 worn = texture2D(uBrush, p * vec2(0.047, 0.043));
            float old = smoothstep(0.42, 0.7, worn.a);
            // Old tar has gone pale; where it is newest it is nearly black. Tyres have polished it in between.
            vec3 look = mix(vec3(0.74, 0.75, 0.78), vec3(1.16, 1.14, 1.1), smoothstep(0.2, 0.8, worn.a));
            look *= 1.0 + (texture2D(uBrush, p * 0.0113 + 0.7).a - 0.5) * 0.5;
            float close = 1.0 - smoothstep(35.0, 120.0, eyes);
            vec2 at = p * 0.13 + 0.2;
            float crack = texture2D(uBrush, at).b * old * close;
            look *= 1.0 - 0.3 * crack;
            // Longer ones have been filled with fresh tar, black and smooth.
            float seal = smoothstep(0.55, 0.85, texture2D(uBrush, p.yx * 0.043 + 0.61, -0.5).b) * close
                       * smoothstep(0.55, 0.65, texture2D(uBrush, p * 0.0071 + 0.13).a);
            look *= 1.0 - 0.34 * seal;
            // What drips out of cars, and dust that the wind leaves.
            float drip = smoothstep(0.72, 0.95, texture2D(uBrush, p * 0.31 + 0.4).r) * smoothstep(0.5, 0.75, texture2D(uBrush, p * 0.023 + 0.9).a);
            look *= 1.0 - 0.3 * drip * close;
            // Wheels have rubbed the stones smooth in some places, so the light lies on a road in patches.
            float rubbed = smoothstep(0.4, 0.66, texture2D(uBrush, p * 0.0173 + 0.33).a * 0.7 + texture2D(uBrush, p.yx * 0.061 + 0.5).a * 0.3);
            grainRough = mix(grainRough, mix(mix(0.76, 0.5, rubbed) - 0.08 * old, 0.46, max(seal, drip * 0.6)), tar);
            look *= 1.0 - 0.1 * rubbed;
            if (eyes < 30.0) {
              float e = 0.0016;
              vec2 edge = vec2(texture2D(uBrush, at + vec2(e, 0.0)).b, texture2D(uBrush, at + vec2(0.0, e)).b) * old * close - crack;
              grainLean = vec3(edge.x, 0.0, edge.y) * 0.9 * tar * (1.0 - smoothstep(18.0, 30.0, eyes));
            }
            diffuseColor.rgb *= mix(vec3(1.0), look * vec3(0.8, 0.82, 0.85), tar);
            grainLayer = tar > 0.5 ? 0.0 : 4.0;
          }
          if (tar <= 0.5) {
            // Tracks are trodden earth; whatever else one walks on is cast or cut from stone.
            grainLayer = vColor.r > vColor.b * 1.3 ? 3.0 : 4.0;
            // Wheels wear the paint off, more in some places than in others.
            float line = smoothstep(0.62, 0.74, light);
            float bald = texture2D(uBrush, vSurfacePos.xz * 0.31).a * 0.6 + texture2D(uBrush, vSurfacePos.xz * 1.7 + 0.4).a * 0.4;
            diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.52, 0.52, 0.54), vec3(0.88), smoothstep(0.36, 0.56, bald)), line);
            // It only lies on top of the stones: from close by the tar shows in all the hollows between them.
            float hollow = 1.0 - smoothstep(0.3, 0.52, texture(uGrain, vec3(vSurfacePos.xz * grainPer(0.0) * 1.6, 0.0)).z);
            diffuseColor.rgb *= 1.0 - 0.62 * hollow * line * (1.0 - smoothstep(14.0, 45.0, eyes));
          }
          float paved = smoothstep(0.34, 0.42, light) * (1.0 - smoothstep(0.69, 0.73, light))
                      * step(vColor.g, vColor.r) * step(vColor.r * 0.44, vColor.b) * (1.0 - smoothstep(30.0, 75.0, eyes));
          if (paved > 0.0) {
            // Slabs in a running bond, square to the streets of the towns.
            vec2 p = vSurfacePos.xz / vec2(0.92, 0.62);
            p.x += 0.5 * mod(floor(p.y), 2.0);
            vec2 slab = floor(p);
            vec2 d = abs(fract(p) - 0.5);
            vec2 w = fwidth(p);
            vec2 joint = smoothstep(0.5 - vec2(0.018, 0.026) - w, vec2(0.5) - w * 0.3, d);
            float each = hash12(slab) - 0.5;
            float gap = max(joint.x, joint.y);
            diffuseColor.rgb *= mix(vec3(1.0), (1.0 + each * vec3(0.26, 0.23, 0.17)) * (0.84 - 0.36 * gap), paved);
            // The edges are bevelled, and no slab lies quite level.
            vec2 bevel = smoothstep(0.5 - vec2(0.045, 0.06) - w, vec2(0.5) - w * 0.3, d) * sign(fract(p) - 0.5);
            vec2 tilt = (vec2(hash12(slab + 4.7), hash12(slab + 9.1)) - 0.5) * 0.05;
            grainLean += vec3(bevel.x * 0.35 + tilt.x, 0.0, bevel.y * 0.35 + tilt.y) * paved;
            grainRough = mix(grainRough, 0.6 + 0.2 * each + 0.25 * gap, paved);
            // Trodden dark in the middle of the way, spotted with chewing gum, and moss in the joints where it stays damp.
            float trod = texture2D(uBrush, vSurfacePos.xz * 0.031 + 0.77).a;
            float spots = smoothstep(0.8, 0.95, texture2D(uBrush, vSurfacePos.xz * 0.43 + 0.19).r);
            diffuseColor.rgb *= 1.0 - paved * (0.3 * smoothstep(0.35, 0.7, trod) + 0.16 * spots);
            float moss = gap * smoothstep(0.68, 0.9, texture2D(uBrush, vSurfacePos.xz * 0.053 + 0.4).a);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.06, 0.032), moss * paved * 0.65);
          }
`;

/** The same with small square pavers, and with tar that the sun has bleached grey. */
const TOWN = ROAD.replace('vec2(0.92, 0.62)', 'vec2(0.42, 0.42)')
  .replace('smoothstep(0.24, 0.29, light)', 'smoothstep(0.23, 0.29, light)')
  .replace('vec3(0.8, 0.82, 0.85)', 'vec3(0.86, 0.87, 0.87)');

/**
 * Land that nobody has paved. Grass is worn thin where people cut the corner and grows rank where nobody mows;
 * bare land is trodden earth here, gravel there, with weeds that have found a foothold.
 */
const GROUND = /* glsl */ `
          {
            vec2 p = vSurfacePos.xz;
            float leafy = smoothstep(0.27, 0.37, (diffuseColor.g - diffuseColor.b) / max(diffuseColor.g, 0.01));
            float wide = texture2D(uBrush, p * 0.0137 + 0.21).a;
            float mid = texture2D(uBrush, p.yx * 0.071 + 0.57).a;
            float tight = texture2D(uBrush, p * 0.37 + 0.11).a;
            float mixed = wide * 0.5 + mid * 0.34 + tight * 0.16;
            float lum = dot(diffuseColor.rgb, vec3(0.25, 0.65, 0.1));
            // On bare land.
            float weeds = smoothstep(0.56, 0.66, mixed) * 0.6;
            float stony = smoothstep(0.47, 0.53, mid * 0.6 + wide * 0.4 + (tight - 0.5) * 0.35);
            vec3 earth = mix(diffuseColor.rgb, lum * vec3(1.22, 0.98, 0.7), 0.6) * 0.62;
            vec3 gravel = mix(diffuseColor.rgb, vec3(lum) * vec3(1.05, 1.0, 0.92), 0.65) * 0.74;
            vec3 bare = mix(earth, gravel, stony);
            vec3 weedy = lum * vec3(0.52, 0.48, 0.29) * (0.6 + 0.6 * tight);
            // On grass.
            float thin = smoothstep(0.42, 0.34, mixed);
            float rank = smoothstep(0.55, 0.68, mid * 0.55 + tight * 0.45);
            vec3 grass = diffuseColor.rgb * mix(vec3(0.86, 0.85, 0.84), vec3(0.6, 0.69, 0.56), rank);
            grass = mix(grass, lum * vec3(1.16, 0.95, 0.62) * 0.8, thin * 0.75);
            float green = mix(weeds, 1.0 - thin * 0.9, leafy);
            diffuseColor.rgb = mix(mix(bare, weedy, weeds), grass, leafy);
            // A little of each at the edges of the other, by the dot.
            float dice = (tight - 0.5) * 0.9;
            grainLayer = green + dice > 0.62 ? 2.0 : (stony + dice > 0.5 && leafy < 0.5 ? 7.0 : 3.0);
          }`;

export interface SurfaceOptions extends MeshLambertMaterialParameters {
  /** Strength of the soft, large-scale painted variation. */
  mottle?: number;
  /** Tree and bush sway. */
  sway?: number;
  /** Cloth flutter, driven by the vertex colour-free `uv.y` weight. */
  unflipped?: boolean;
  /** See OpenAirOptions. */
  snow?: number;
  sheen?: boolean;
  packed?: OpenAirOptions['packed'];
  drifts?: OpenAirOptions['drifts'];
  gloss?: 'paint' | 'glass' | null;
  /** Slopes are laid with tiles, or with ribbed sheets where they are not red, and what is level with tar in long sheets. */
  roofs?: boolean;
  /** Pavements of small square pavers instead of slabs. */
  pavers?: boolean;
  /** What it is like close up: rough like a wall, grown over like the ground, split like rock, or smooth. Never on what moves. */
  grain?: 'wall' | 'ground' | 'rock' | null;
}

/** Colours are picked by eye on a screen; out in the sun, paint and leaves are duller and darker than that. */
export const NATURAL = /* glsl */ `
vec3 natural(vec3 c) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, 0.84);
  // Nothing outdoors is as light as paper.
  return c * (0.9 - 0.2 * smoothstep(0.35, 0.95, l));
}
vec3 naturalGreen(vec3 c) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float green = smoothstep(0.0, 0.25, (c.g - max(c.r * 0.86, c.b)) / max(c.g, 0.02));
  return mix(natural(c), mix(vec3(l), c, 0.72) * vec3(0.74, 0.72, 0.64), green);
}`;

/** GLSL: how much of a colour is bare metal. Of all that is painted light, only that leans towards blue. */
export const METAL_GLSL = /* glsl */ `
float bareMetal(vec3 c) {
  return smoothstep(1.03, 1.07, c.b / max(c.r, 0.002)) * smoothstep(1.3, 1.2, c.b / max(c.r, 0.002)) * smoothstep(0.2, 0.3, c.g);
}`;

/** Bumps and dots of whatever it is made of, once the normal is known. */
export const GRAIN = /* glsl */ `
  if (grainAt > 0.01) {
    vec3 facing = grainFacing(normal);
    vec3 dx = dFdx(vSurfacePos);
    vec3 dy = dFdy(vSurfacePos);
    vec2 got = grain(vSurfacePos, dx, dy, facing, grainLayer, grainPer(grainLayer), grainDepth(grainLayer).x * grainAt, grainLayer < 0.5 ? 0.1 : 0.45, normal);
    diffuseColor.rgb *= grainDye(got, grainLayer, grainAt);
    // Dead blades among the green ones, and green ones in the shade of others.
    if (grainLayer == 2.0) diffuseColor.rgb *= mix(vec3(0.94, 1.01, 0.86), vec3(1.06, 1.02, 0.98), smoothstep(0.25, 0.75, got.x));
    // What is dark in a photograph lies deep.
    grainOpen = mix(1.0, mix(0.8, 1.0, smoothstep(0.2, 0.5, got.x)), grainAt);
    grainRough = clamp(grainRough + (0.5 - got.x) * 0.35 * grainAt, 0.2, 1.0);
  }
  if (dot(grainLean, grainLean) > 0.0) normal = normalize(normal + mat3(viewMatrix) * grainLean);`;

/** Roofs, by which way they face and what colour they are. After {@link GRAIN}, as the tiles have a shape of their own. */
const ROOFS = /* glsl */ `
  {
    // The face itself, before the grain has bent it: a row of tiles must run straight for its whole length.
    vec3 out_ = normalize((vec4(normalize(vNormal), 0.0) * viewMatrix).xyz);
    vec3 base = vColor.rgb;
    float leafy = step(base.r, base.g * 0.98) * step(base.b * 1.3, base.g);
    float lum = dot(base, vec3(0.3, 0.59, 0.11));
    if (leafy > 0.5 && base.g > base.r * 1.12) {
      // Leaves: small ones that lie every way, some in the light and some behind the others.
      vec3 face = abs(out_);
      vec2 p = face.y > max(face.x, face.z) ? vSurfacePos.xz : vec2(face.x > face.z ? vSurfacePos.z : vSurfacePos.x, vSurfacePos.y);
      float seen = max(length(dFdx(p)), length(dFdy(p)));
      float light = 1.0;
      vec2 lean = vec2(0.0);
      for (int k = 0; k < 2; k++) {
        float size = k == 0 ? 0.055 : 0.19;
        float clear_ = 1.0 - smoothstep(0.25 * size, 0.8 * size, seen);
        if (clear_ <= 0.0) continue;
        vec2 q = p / size;
        float best = 9.0; vec2 whose = vec2(0.0); vec2 off = vec2(0.0);
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec2 c = floor(q) + vec2(float(i), float(j));
          vec2 d = q - c - vec2(hash12(c + 3.1), hash12(c + 8.7));
          float l = dot(d, d);
          if (l < best) { best = l; whose = c; off = d; }
        }
        light *= mix(1.0, (0.62 + 0.62 * hash12(whose + 1.7)) * (1.12 - 0.75 * smoothstep(0.1, 0.75, best)), clear_ * (k == 0 ? 0.8 : 0.55));
        lean += (vec2(hash12(whose + 5.3), hash12(whose + 9.9)) - 0.5 + off * 0.4) * clear_ * 0.7;
      }
      diffuseColor.rgb *= light * 1.12;
      vec3 tip = face.y > max(face.x, face.z) ? vec3(lean.x, 0.0, lean.y) : face.x > face.z ? vec3(0.0, lean.y, lean.x) : vec3(lean, 0.0);
      normal = normalize(normal + mat3(viewMatrix) * tip);
    } else if (out_.y > 0.6 && out_.y < 0.992 && leafy < 0.5 && lum < 0.72) {
      vec2 down = normalize(out_.xz);
      vec2 side = vec2(-down.y, down.x);
      float red = step(base.b * 1.45, base.r);
      // Pans and rolls of clay a hand and a half wide, each row a little over the next; or ribs of tin.
      vec2 unit_ = red > 0.5 ? vec2(0.23, 0.36) : vec2(0.32, 1e3);
      vec2 q = vec2(dot(vSurfacePos.xz, side), dot(vSurfacePos.xz, down) / out_.y) / unit_;
      vec2 w = fwidth(q);
      float fine = 1.0 - smoothstep(0.3, 0.8, max(w.x, red * w.y));
      float mid = 1.0 - smoothstep(0.35, 1.0, red * w.y);
      vec2 cell = floor(q);
      vec2 o = fract(q);
      float each = hash12(cell);
      vec3 tone = vec3(1.0);
      if (red > 0.5) {
        tone *= mix(1.0, 0.8 + 0.34 * each, fine) * mix(vec3(1.0), vec3(0.72, 0.68, 0.7), fine * step(0.9, hash12(cell + 7.0)));
        tone *= 1.0 - 0.5 * mid * smoothstep(0.86, 0.99, o.y);
        tone *= 1.0 - 0.42 * fine * (1.0 - smoothstep(0.0, 0.2, min(o.x, 1.0 - o.x)));
        normal = normalize(normal + mat3(viewMatrix) * vec3(side.x, 0.0, side.y) * sin(o.x * 6.2832) * -0.42 * fine);
      } else {
        float rib = 1.0 - smoothstep(0.0, 0.1 + w.x, min(o.x, 1.0 - o.x));
        tone *= 1.0 - 0.3 * fine * rib;
        normal = normalize(normal + mat3(viewMatrix) * vec3(side.x, 0.0, side.y) * (step(0.5, o.x) - 0.5) * rib * 0.9 * fine);
      }
      // Moss and soot, in streaks down the slope.
      float worn = texture2D(uBrush, vec2(q.x * unit_.x * 0.11, dot(vSurfacePos.xz, down) * 0.03)).r;
      // Clay fades in the sun and greys with dust.
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))) * vec3(1.1, 1.0, 0.92), red * 0.24);
      diffuseColor.rgb *= tone * (0.82 + 0.36 * worn);
    } else if (out_.y >= 0.992 && leafy < 0.5 && lum < 0.36 && lum > 0.04) {
      // Sheets of tar a metre wide with their seams, patches that are newer, and where puddles have dried.
      vec2 p = vSurfacePos.xz;
      vec2 q = vec2(p.x, p.y / 7.5 + 0.37 * floor(p.x));
      vec2 w = fwidth(q);
      vec2 d = min(fract(q), 1.0 - fract(q));
      float fine = 1.0 - smoothstep(0.12, 0.5, w.x);
      float seam = max(1.0 - smoothstep(0.02, 0.035 + w.x, d.x), 1.0 - smoothstep(0.004, 0.006 + w.y, d.y));
      float wash = texture2D(uBrush, p * 0.037 + 0.3).a;
      float each = hash12(floor(q));
      vec3 tone = vec3(1.0 + (each - 0.5) * 0.035 * fine) * (1.0 - 0.1 * seam * fine);
      tone *= mix(0.78, 1.1, smoothstep(0.2, 0.8, wash));
      tone *= mix(vec3(1.0), vec3(0.7, 0.71, 0.73), step(0.975, each) * fine);
      diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))) * vec3(1.0, 0.99, 0.97), base, 0.18) * 0.86;
      float rim = 1.0 - smoothstep(0.0, 0.035, abs(texture2D(uBrush, p * 0.019).a - 0.56));
      diffuseColor.rgb *= tone * (1.0 + 0.08 * rim);
    } else if (out_.y >= 0.992 && leafy < 0.5 && lum >= 0.36) {
      // Pale sheets and slabs: grey where dust has settled, darker where water stands after the rain, with a rim round it.
      vec2 p = vSurfacePos.xz;
      float dust = texture2D(uBrush, p * 0.023 + 0.41).a * 0.65 + texture2D(uBrush, p.yx * 0.11 + 0.17).a * 0.35;
      float pond = texture2D(uBrush, p * 0.0137 + 0.73).a;
      float rim = 1.0 - smoothstep(0.0, 0.03, abs(pond - 0.58));
      diffuseColor.rgb *= mix(vec3(0.66, 0.65, 0.62), vec3(0.94, 0.94, 0.93), smoothstep(0.3, 0.62, dust));
      diffuseColor.rgb *= (1.0 - 0.14 * smoothstep(0.58, 0.7, pond)) * (1.0 - 0.1 * rim);
    }
  }`;

/**
 * The one surface look of the game: matte and vertex-coloured, with the wear, the grain and the unevenness of
 * the real thing, so that big planes never read as flat.
 */
export function surfaceMaterial(options: SurfaceOptions = {}): MeshLambertMaterial {
  const {
    mottle = 0.07,
    sway = 0,
    unflipped = false,
    snow = 1,
    sheen = false,
    packed = false,
    drifts = false,
    gloss = null,
    pavers = false,
    roofs = false,
    grain = mottle >= 0.05 && !sway ? 'wall' : null,
    ...params
  } = options;
  const material = new MeshLambertMaterial({ vertexColors: true, ...params });
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms['uNoise'] = uNoise;
    shader.uniforms['uBrush'] = uBrush;
    if (grain) shader.uniforms['uGrain'] = uGrain;
    shader.uniforms['uShade'] = AIR.uShade;
    shader.uniforms['uTime'] = shared.uTime;
    shader.uniforms['uWind'] = shared.uWind;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vSurfacePos;
        varying float vCloud;
        uniform float uTime;
        uniform float uWind;
        ${NOISE_GLSL}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        ${
          sway > 0
            ? `#ifdef USE_INSTANCING
          vec2 swayAt = instanceMatrix[3].xz;
          float swayH = max(transformed.y - 0.6, 0.0) * ${sway.toFixed(4)} * uWind;
          transformed.x += sin(uTime * 1.3 + swayAt.x * 0.31 + swayAt.y * 0.17) * swayH;
          transformed.z += cos(uTime * 1.1 + swayAt.x * 0.13 - swayAt.y * 0.27) * swayH;
          transformed.y += sin(uTime * 3.1 + transformed.x * 2.0 + swayAt.x) * swayH * 0.35;
        #endif`
            : ''
        }
        vec4 surfacePos = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          surfacePos = instanceMatrix * surfacePos;
        #endif
        vSurfacePos = (modelMatrix * surfacePos).xyz;
        vCloud = cloudShade(vSurfacePos.xz, uTime);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vSurfacePos;\nvarying float vCloud;\nuniform sampler2D uBrush;\n${TEXTURE_NOISE_GLSL}\n${NATURAL}\n${grain ? GRAIN_GLSL : ''}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        ${
          sway > 0
            ? `{
          // Branches that brush the lens dissolve instead of blocking the view.
          float near = smoothstep(2.4, 5.2, distance(cameraPosition, vSurfacePos));
          if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= near) discard;
          #ifdef USE_MAP
            // Leaves far off would thin out as their picture shrinks.
            vec2 texel = vMapUv * vec2(2048.0, 1024.0);
            float shrunk = 0.5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel))));
            diffuseColor.a *= 1.0 + 0.32 * clamp(shrunk, 0.0, 5.0);
            // Their picture blurs to one tone as well, and a crown would look as if it were cast in one piece. So bunches of
            // leaves are light and dark by themselves, as long as a bunch is larger than a dot. The first cell has no leaves.
            vec2 cell = vMapUv * vec2(4.0, 2.0);
            if (cell.x > 1.0 || cell.y > 1.0) {
              vec2 own = cell;
              float dot_ = exp2(shrunk) / 512.0;
              float small = (texture2D(uNoise, own * 0.0586).r - 0.5) * (1.0 - smoothstep(0.03, 0.09, dot_));
              float large = (texture2D(uNoise, own * 0.0234 + 0.4).r - 0.5) * (1.0 - smoothstep(0.08, 0.22, dot_));
              diffuseColor.rgb *= 1.0 + (small * 0.95 + large * 0.7) * smoothstep(0.5, 2.0, shrunk);
            }
          #endif
        }`
            : ''
        }
        {
          // Nothing is the same all over: sun, rain and dirt see to that.
          vec2 q = vSurfacePos.xz + vSurfacePos.y * vec2(0.71, -0.53);
          float wash = texture2D(uBrush, q * 0.021 + 0.37).a - 0.5;
          float stain = texture2D(uBrush, q * 0.17).a - 0.5;
          float tone = (wash * 1.4 + stain * 0.7) * ${(mottle * 2.6).toFixed(3)};
          diffuseColor.rgb = ${sway > 0 || grain === 'ground' ? 'naturalGreen' : 'natural'}(diffuseColor.rgb) * (1.0 + tone) * vCloud;
          ${sheen ? (pavers ? TOWN : ROAD) : ''}
          ${
            packed === true
              ? `if (uBasin > 0.5) {
            // Neither stones nor cracks show through snow that is pressed hard.
            float under = 1.0 - winter(vSurfacePos);
            grainLean *= under;
            grainAt *= 0.12 + 0.88 * under;
          }`
              : packed || drifts === 'town'
                ? `if (uCity > 0.5) {
            grainLean *= 1.0 - 0.8 * uSnow;
            grainAt *= 1.0 - 0.75 * uSnow;
          }`
                : ''
          }
          ${
            grain === 'wall'
              ? `// Bare grey walls are concrete; what has a colour to it is plaster that was painted.
          float palest = max(vColor.r, max(vColor.g, vColor.b));
          float dullest = min(vColor.r, min(vColor.g, vColor.b));
          ${sheen ? '' : 'if (palest < 0.62 && palest - dullest < palest * 0.2) grainLayer = 4.0;'}
          // Hedges, and whatever else is green the way leaves are.
          if (vColor.g > vColor.b * 1.9 && vColor.r > vColor.g * 0.36 && vColor.r < vColor.g * 0.97) {
            grainLayer = 2.0;
            diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.21, 0.72, 0.07))), diffuseColor.rgb, 0.72) * 0.72;
          }`
              : ''
          }
          ${grain === 'ground' ? GROUND : ''}
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>\n${grain ? GRAIN : ''}\n${roofs ? ROOFS : ''}`,
      )
      .replace(
        'void main() {',
        `float grainLayer = ${(grain === 'rock' ? GRAINS.rock : GRAINS.wall).toFixed(1)};\nfloat grainAt = 1.0;\nvoid main() {`,
      );
    if (sway > 0) {
      // Bark: on the part of the sheet that has no leaves on it.
      shader.uniforms['uGrain'] = uGrain;
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', `${GRAIN_GLSL}\nvoid main() {`)
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          #ifdef USE_MAP
          if (vMapUv.x < 0.25 && vMapUv.y < 0.5 && vColor.r > vColor.g && vColor.g > vColor.b) {
            vec2 bark = grain(vSurfacePos, dFdx(vSurfacePos), dFdy(vSurfacePos), grainFacing(normal), 6.0, grainPer(6.0), grainDepth(6.0).x, 0.3, normal);
            diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), diffuseColor.rgb, 0.45) * grainDye(bark, 6.0, 1.0);
          }
          #endif`,
        );
      // Leaves between us and the sun light up from behind.
      shader.uniforms['uSunDir'] = { value: LIGHT.sunDir };
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'uniform vec3 uSunDir;\nuniform vec3 uDay;\nvoid main() {')
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          float through = max(-dot(normalize(vViewPosition), (viewMatrix * vec4(uSunDir, 0.0)).xyz), 0.0);
          #ifdef USE_MAP
            float leaf = max(step(0.25, vMapUv.x), step(0.5, vMapUv.y));
          #else
            float leaf = 1.0;
          #endif
          // Thin as they are, the ones on the far side glow a fresh yellow green wherever the sun is behind them.
          float behind = max(-dot(normal, (viewMatrix * vec4(uSunDir, 0.0)).xyz), 0.0);
          reflectedLight.directDiffuse += diffuseColor.rgb * mix(vec3(1.5, 1.35, 0.4), vec3(0.8), uCity * uSnow) * uDay * leaf * (through * through * 0.8 + behind * 0.3);
          // And some of what falls on the outer ones finds its way in, so that no crown is black underneath.
          reflectedLight.indirectDiffuse += diffuseColor.rgb * mix(vec3(0.95, 1.1, 0.4), vec3(0.72, 0.78, 0.86), uCity * uSnow) * uDay * 0.26;`,
        );
    }
    if (sway > 0 && params.map) {
      // A step sharper than usual, for leaves are all edges.
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `${ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )', 'texture2D( map, vMapUv, -0.7 )')}
        // A spray seen from its edge is no more than a streak of paint: it gives way to those that face us.
        if (vMapUv.x > 0.25 && (vMapUv.y < 0.5 || vMapUv.x > 0.5) || vMapUv.x < 0.25 && vMapUv.y > 0.5) {
          vec3 flat_ = cross(dFdx(vViewPosition), dFdy(vViewPosition));
          float facing = abs(dot(flat_, normalize(vViewPosition))) / max(length(flat_), 1e-9);
          diffuseColor.a *= smoothstep(0.14, 0.55, facing);
        }`,
      );
    }
    if (unflipped) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_begin>',
        UNFLIPPED_NORMALS,
      );
    }
  };
  material.customProgramCacheKey = () =>
    `surface-${mottle}-${sway}-${unflipped}-${sheen}${packed ? `-packed-${packed}` : ''}${drifts ? `-${drifts}` : ''}${pavers ? '-pavers' : ''}${roofs ? '-roofs' : ''}-${grain}-${params.map ? 1 : 0}`;
  return openAir(material, {
    snow,
    sheen,
    packed,
    drifts,
    gloss,
    glows: true,
    rough: grain !== null,
    metal: gloss === 'glass' && !roofs,
    stood: snow > 0 && !sway && (!gloss || roofs),
  });
}
