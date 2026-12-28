import {
  MeshLambertMaterial,
  type MeshLambertMaterialParameters,
  ShaderChunk,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { uBrush } from './brush';
import { openAir } from './openAir';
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
            float crack = texture2D(uBrush, p * 0.13 + 0.2).b;
            look *= 1.0 - 0.13 * crack * old * (1.0 - smoothstep(35.0, 120.0, eyes));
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
            diffuseColor.rgb *= mix(vec3(1.0), (1.0 + each * vec3(0.2, 0.18, 0.13)) * (0.84 - 0.3 * max(joint.x, joint.y)), paved);
          }
`;

/** The same with small square pavers, and with tar that the sun has bleached grey. */
const TOWN = ROAD.replace('vec2(0.92, 0.62)', 'vec2(0.42, 0.42)')
  .replace('smoothstep(0.24, 0.29, light)', 'smoothstep(0.23, 0.29, light)')
  .replace('vec3(0.8, 0.82, 0.85)', 'vec3(1.12, 1.07, 0.98)');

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
  gloss?: 'paint' | 'glass' | null;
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
    gloss = null,
    pavers = false,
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
          ${grain === 'ground' ? 'grainLayer = (diffuseColor.g - diffuseColor.b) / max(diffuseColor.g, 0.01) > 0.36 ? 2.0 : 3.0;' : ''}
        }`,
      )
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${grain ? GRAIN : ''}`)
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
          reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.3, 1.15, 0.45) * uDay * through * through * 0.55;`,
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
    `surface-${mottle}-${sway}-${unflipped}-${sheen}${pavers ? '-pavers' : ''}-${grain}-${params.map ? 1 : 0}`;
  return openAir(material, { snow, sheen, gloss, glows: true, stood: snow > 0 && !sway && !gloss });
}
