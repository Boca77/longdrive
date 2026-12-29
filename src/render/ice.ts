/** The frozen lake: blue where the wind has swept it, cracked right through, and snowed over at the edges. */
import { BufferAttribute, BufferGeometry, Mesh, MeshLambertMaterial } from 'three';
import { TAU } from '../core/math';
import { ICE, LAKE, lakeAt } from '../world/neve';
import { uBrush } from './brush';
import { AIR, TEXTURE_NOISE_GLSL, uNoise } from './light';
import { openAir } from './openAir';

const SPOKES = 96;
const RINGS = 10;

/** How far out the shore is in one direction, and a little way on under the snow. */
function reach(a: number): number {
  let r = 20;
  while (lakeAt(LAKE.x + Math.cos(a) * r, LAKE.z + Math.sin(a) * r) < 1) r += 0.5;
  return r + 5;
}

export function createIce(): Mesh {
  const pos: number[] = [LAKE.x, ICE, LAKE.z];
  const edge: number[] = [0];
  const index: number[] = [];
  for (let k = 0; k < SPOKES; k++) {
    const a = (k / SPOKES) * TAU;
    const r = reach(a);
    for (let i = 1; i <= RINGS; i++) {
      const t = i / RINGS;
      pos.push(LAKE.x + Math.cos(a) * r * t, ICE, LAKE.z + Math.sin(a) * r * t);
      edge.push(t);
    }
  }
  const at = (k: number, i: number): number => (i ? 1 + (k % SPOKES) * RINGS + i - 1 : 0);
  for (let k = 0; k < SPOKES; k++) {
    index.push(0, at(k + 1, 1), at(k, 1));
    for (let i = 1; i < RINGS; i++)
      index.push(at(k, i), at(k + 1, i), at(k, i + 1), at(k + 1, i), at(k + 1, i + 1), at(k, i + 1));
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute(
    'normal',
    new BufferAttribute(
      Float32Array.from(pos, (_, i) => (i % 3 === 1 ? 1 : 0)),
      3,
    ),
  );
  g.setAttribute('aEdge', new BufferAttribute(new Float32Array(edge), 1));
  g.setIndex(index);
  g.computeBoundingSphere();

  const material = new MeshLambertMaterial();
  material.onBeforeCompile = (shader) => {
    shader.uniforms['uNoise'] = uNoise;
    shader.uniforms['uBrush'] = uBrush;
    shader.uniforms['uShade'] = AIR.uShade;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aEdge;\nvarying vec3 vIce;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvIce = vec3(position.xz, aEdge);');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vIce;
        uniform sampler2D uBrush;
        ${TEXTURE_NOISE_GLSL}
        // Thin lines where two washes of noise are level with each other.
        float crack(vec2 p, float wide) {
          float d = abs(vnoise(p) - vnoise(p * 1.13 + 17.0)) + 0.012 * vnoise(p * 9.0);
          return 1.0 - smoothstep(0.0, wide + fwidth(d) * 1.2, d);
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `{
          vec2 p = vIce.xy;
          float wash = texture2D(uBrush, p * 0.011).a;
          float far = smoothstep(40.0, 220.0, length(vViewPosition));
          vec3 c = mix(vec3(0.055, 0.1, 0.145), vec3(0.15, 0.22, 0.28), smoothstep(0.3, 0.72, wash));
          c *= 0.92 + 0.16 * texture2D(uBrush, p * 0.06).r;
          c = mix(c, vec3(0.82, 0.92, 0.97), 0.6 * crack(p * 0.05, 0.0035) * (1.0 - 0.6 * far));
          c = mix(c, vec3(0.75, 0.88, 0.95), 0.38 * crack(p * 0.17 + 5.0, 0.006) * (1.0 - far));
          // Snow blown into tongues, thickest under the banks.
          float blown = vnoise(p * vec2(0.035, 0.09)) * 0.65 + vnoise(p * vec2(0.13, 0.3)) * 0.35;
          float lies = smoothstep(0.62, 0.74, blown + 0.75 * smoothstep(0.55, 1.0, vIce.z));
          diffuseColor.rgb = mix(c, vec3(0.8, 0.85, 0.92), lies * 0.93);
          // Swept clean it is a mirror, but for the cracks and a breath of frost.
          float frost = smoothstep(0.35, 0.8, wash) * 0.3;
          airIce = (1.0 - lies) * (1.0 - frost) * (1.0 - 0.6 * crack(p * 0.05, 0.0035));
        }`,
      );
  };
  material.customProgramCacheKey = () => 'ice';
  const mesh = new Mesh(g, openAir(material, { snow: 0, soak: 0, sheen: true }));
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  return mesh;
}
