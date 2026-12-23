import {
  MeshLambertMaterial,
  type MeshLambertMaterialParameters,
  ShaderChunk,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import { openAir } from './openAir';
import { AIR, NOISE_GLSL, TEXTURE_NOISE_GLSL, uNoise } from './light';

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
}

/**
 * The one surface look of the game: matte, vertex-coloured, with a hint of hand-painted
 * variation so big planes never read as flat CGI.
 */
export function surfaceMaterial(options: SurfaceOptions = {}): MeshLambertMaterial {
  const { mottle = 0.07, sway = 0, unflipped = false, snow = 1, sheen = false, ...params } = options;
  const material = new MeshLambertMaterial({ vertexColors: true, ...params });
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms['uNoise'] = uNoise;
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
        `#include <common>\nvarying vec3 vSurfacePos;\nvarying float vCloud;\n${TEXTURE_NOISE_GLSL}`,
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
        }`
            : ''
        }
        {
          vec2 q = vSurfacePos.xz + vSurfacePos.y * vec2(0.71, -0.53);
          float n = vnoise(q * 0.23) * 0.6 + vnoise(q * 1.1 + 7.0) * 0.4;
          diffuseColor.rgb *= (1.0 + (n - 0.5) * ${(mottle * 2).toFixed(3)}) * vCloud;
        }`,
      );
    if (unflipped) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_begin>',
        UNFLIPPED_NORMALS,
      );
    }
  };
  material.customProgramCacheKey = () => `surface-${mottle}-${sway}-${unflipped}`;
  return openAir(material, { snow, sheen, glows: true });
}
