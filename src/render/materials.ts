import {
  MeshLambertMaterial,
  type MeshLambertMaterialParameters,
  ShaderChunk,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { uBrush } from './brush';
import { openAir } from './openAir';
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
          float tar = 1.0 - smoothstep(0.17, 0.23, light);
          float eyes = distance(cameraPosition, vSurfacePos);
          if (tar > 0.0) {
            vec2 p = vSurfacePos.xz;
            vec4 worn = texture2D(uBrush, p * vec2(0.047, 0.043));
            float stones = texture2D(uBrush, p * 0.83).g - 0.5;
            float grit = texture2D(uBrush, p * 0.21 + 0.5).g - 0.5;
            float old = smoothstep(0.42, 0.7, worn.a);
            vec3 look = 1.0 + vec3(1.05, 1.0, 0.92) * (stones * 0.62 * (1.0 - smoothstep(5.0, 26.0, eyes))
                      + grit * 0.36 * (1.0 - smoothstep(24.0, 90.0, eyes)));
            // Old tar has gone pale; where it is newest it is nearly black.
            look *= mix(vec3(0.86, 0.86, 0.89), vec3(1.28, 1.24, 1.16), smoothstep(0.24, 0.76, worn.a));
            float crack = texture2D(uBrush, p * 0.13 + 0.2).b;
            look *= 1.0 - 0.34 * crack * old * (1.0 - smoothstep(35.0, 120.0, eyes));
            diffuseColor.rgb *= mix(vec3(1.0), look * vec3(1.07, 1.02, 0.94), tar);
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
            diffuseColor.rgb *= mix(vec3(1.0), (1.0 + each * vec3(0.2, 0.18, 0.13)) * (1.0 - 0.32 * max(joint.x, joint.y)), paved);
          }
`;

/** The same with small square pavers, and with tar that the sun has bleached grey. */
const TOWN = ROAD.replace('vec2(0.92, 0.62)', 'vec2(0.42, 0.42)')
  .replace('smoothstep(0.17, 0.23, light)', 'smoothstep(0.23, 0.29, light)')
  .replace('vec3(1.07, 1.02, 0.94)', 'vec3(1.02, 1.01, 0.99)');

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
  /** Pavements of small square pavers instead of slabs. */
  pavers?: boolean;
}

/**
 * The one surface look of the game: matte, vertex-coloured, with a hint of hand-painted
 * variation so big planes never read as flat CGI.
 */
export function surfaceMaterial(options: SurfaceOptions = {}): MeshLambertMaterial {
  const {
    mottle = 0.07,
    sway = 0,
    unflipped = false,
    snow = 1,
    sheen = false,
    pavers = false,
    ...params
  } = options;
  const material = new MeshLambertMaterial({ vertexColors: true, ...params });
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms['uNoise'] = uNoise;
    shader.uniforms['uBrush'] = uBrush;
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
        `#include <common>\nvarying vec3 vSurfacePos;\nvarying float vCloud;\nuniform sampler2D uBrush;\n${TEXTURE_NOISE_GLSL}`,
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
            vec2 texel = vMapUv * vec2(1024.0, 512.0);
            float shrunk = 0.5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel))));
            diffuseColor.a *= 1.0 + 0.32 * clamp(shrunk, 0.0, 5.0);
          #endif
        }`
            : ''
        }
        {
          // Laid on by hand: broad strokes over big uneven washes, warmer where they are lighter.
          vec2 q = vSurfacePos.xz + vSurfacePos.y * vec2(0.71, -0.53);
          vec4 brushed = texture2D(uBrush, q * 0.17);
          float wash = texture2D(uBrush, q * 0.021 + 0.37).a - 0.5;
          float stroke = brushed.r - 0.5;
          float tone = (wash * 1.5 + stroke) * ${(mottle * 2.6).toFixed(3)};
          diffuseColor.rgb *= (1.0 + tone * vec3(1.12, 1.0, 0.8)) * vCloud;
          ${sheen ? (pavers ? TOWN : ROAD) : ''}
        }`,
      );
    if (sway > 0) {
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
    `surface-${mottle}-${sway}-${unflipped}-${sheen}${pavers ? '-pavers' : ''}-${params.map ? 1 : 0}`;
  return openAir(material, { snow, sheen, glows: true });
}
