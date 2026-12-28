/** Bronze and marble that have stood out in the rain: for statues, see `src/skopje/clay.ts`. */
import type { MeshLambertMaterial, WebGLProgramParametersWithUniforms } from 'three';
import { SKY_GLSL, skyUniforms } from './light';
import { surfaceMaterial } from './materials';

/** Which of the two it is shows from its colour. What lies deep, and what rubs off, was worked out with the shape. */
const SKIN = /* glsl */ `
#include <emissivemap_fragment>
vec3 castOut = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
float castMetal = smoothstep(0.18, 0.34, (vColor.r - vColor.b) / max(vColor.r, 0.01));
vec3 castShine;
float castRough;
{
  float open = vCast.x;
  float edge = vCast.y;
  vec3 at = vSurfacePos;
  // Fine unevenness, as of a skin that was poured and beaten.
  vec3 side = abs(castOut);
  vec2 q = side.y > max(side.x, side.z) ? at.xz : side.x > side.z ? at.zy : at.xy;
  float grit = texture2D(uBrush, q * 1.9).a - 0.5;
  float broad = texture2D(uBrush, q * 0.41 + 0.3).a - 0.5;
  float near = 1.0 - smoothstep(8.0, 40.0, distance(cameraPosition, at));
  vec2 e = vec2(0.004, 0.0);
  vec2 lean = vec2(texture2D(uBrush, q * 1.9 + e.xy).a, texture2D(uBrush, q * 1.9 + e.yx).a) - 0.5 - grit;
  normal = normalize(normal + mat3(viewMatrix) * vec3(lean.x, lean.y * 0.4, lean.y) * near * 0.9);
  // Rain runs down in lines, and washes whatever faces up.
  float run = texture2D(uBrush, vec2((at.x + at.z * 0.7) * 0.55, at.y * 0.045)).r;
  float washed = smoothstep(-0.1, 0.75, castOut.y);
  float deep = 1.0 - smoothstep(0.3, 0.92, open + broad * 0.25);

  float green = clamp(deep * 0.55 + smoothstep(0.52, 0.8, run + broad * 0.3) * (0.25 + 0.6 * washed), 0.0, 1.0);
  vec3 dark = vColor.rgb * vec3(0.42, 0.37, 0.33);
  vec3 verdigris = vec3(0.105, 0.175, 0.145) * (0.8 + grit * 0.7);
  vec3 bronze = mix(dark, verdigris, green * 0.72) * mix(0.5, 1.0, open);

  float soot = deep * 0.75 + smoothstep(0.15, -0.7, castOut.y) * 0.45 + smoothstep(0.55, 0.85, run) * 0.3 * (1.0 - washed);
  vec3 pale = natural(vColor.rgb) * (1.0 + grit * 0.1 + broad * 0.12);
  vec3 marble = pale * mix(vec3(1.0), vec3(0.3, 0.285, 0.265), clamp(soot, 0.0, 0.85));

  diffuseColor.rgb = mix(marble, bronze, castMetal);
  // Knees, noses and whatever else sticks out are bright from the hands and the wind.
  vec3 worn = mix(vColor.rgb * 1.5, vec3(0.62, 0.43, 0.22), 0.45);
  castShine = mix(vec3(0.045), mix(vColor.rgb * 1.25, worn, smoothstep(0.35, 0.95, edge) * 0.75) * (1.0 - green * 0.8), castMetal) * open;
  castRough = mix(0.5, 0.36 + 0.3 * green - 0.08 * edge, castMetal);
}`;

const LIGHT_ON = /* glsl */ `
#include <lights_fragment_end>
{
  float sunny = clamp(dot(reflectedLight.directDiffuse, vec3(1.0)) * 3.1416 / max(dot(diffuseColor.rgb * uSunLight, vec3(1.0)), 0.01), 0.0, 1.0);
  vec3 look = normalize(airAt - cameraPosition);
  vec3 n = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
  vec3 mirror = reflect(look, n);
  vec3 sky = skyColor(normalize(vec3(mirror.x, max(mirror.y, 0.0) * 0.8 + 0.12, mirror.z)));
  sky = mix(vec3(dot(sky, vec3(0.33))), sky, 0.45);
  vec3 street = vec3(0.16, 0.15, 0.135) * uDay;
  float graze = pow(1.0 - max(dot(-look, n), 0.0), 5.0);
  vec3 tint = mix(castShine, vec3(max(castShine.r, 0.04) * 1.6), graze);
  // Rough as it is, it only tells above from below.
  totalEmissiveRadiance += mix(street, sky, smoothstep(-0.35, 0.5, mirror.y)) * tint * mix(0.7, 0.85, castMetal);
  // Lamps shine up at them by night.
  totalEmissiveRadiance += vec3(1.0, 0.72, 0.42) * uLamps * (diffuseColor.rgb * 0.24 + tint * 0.09) * (0.3 + 0.7 * smoothstep(0.7, -0.6, n.y)) * (0.35 + 0.65 * vCast.x);
  vec3 between_ = normalize(uSunDir - look);
  float a2 = pow(castRough, 4.0);
  float nh = max(dot(n, between_), 0.0);
  float lobe = a2 / (3.1416 * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0));
  totalEmissiveRadiance += min(uSunLight * lobe * tint * sunny * 0.32, vec3(6.0));
}`;

export function castMaterial(): MeshLambertMaterial {
  const material = surfaceMaterial({ mottle: 0, grain: null, vertexColors: false });
  const own = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms, renderer) => {
    own(shader, renderer);
    Object.assign(shader.uniforms, skyUniforms());
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aCast;\nvarying vec4 vCast;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCast = aCast;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <color_pars_fragment>',
        '#include <color_pars_fragment>\n#if !defined(USE_COLOR) && !defined(USE_COLOR_ALPHA)\n#define vColor vec4(1.0)\n#endif',
      )
      .replace('void main() {', `varying vec4 vCast;\nuniform vec3 uDay;\n${SKY_GLSL}\nvoid main() {`)
      .replace('#include <emissivemap_fragment>', SKIN)
      .replace('#include <lights_fragment_end>', LIGHT_ON);
  };
  material.customProgramCacheKey = () => `${key}|cast`;
  return material;
}
