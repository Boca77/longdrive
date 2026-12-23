/** Smoke from chimneys and campfires. Runs entirely on the graphics card. */
import {
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
} from 'three';
import { hash2 } from '../../core/math';
import { shared } from '../materials';
import { AIR, LIGHT } from '../light';

const PUFFS = 9;

export interface Plume {
  x: number;
  y: number;
  z: number;
  /** 1 for a chimney. */
  size: number;
}

export function createSmoke(plumes: readonly Plume[]): Mesh {
  const base = new PlaneGeometry(1, 1);
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', base.getAttribute('position'));
  g.setIndex(base.getIndex());
  const from = new Float32Array(plumes.length * PUFFS * 4);
  const seed = new Float32Array(plumes.length * PUFFS * 2);
  plumes.forEach((p, i) => {
    for (let k = 0; k < PUFFS; k++) {
      const n = i * PUFFS + k;
      from.set([p.x, p.y, p.z, p.size], n * 4);
      seed.set([k / PUFFS + hash2(i, 0, 31), hash2(i, k, 32)], n * 2);
    }
  });
  g.setAttribute('aFrom', new InstancedBufferAttribute(from, 4));
  g.setAttribute('aSeed', new InstancedBufferAttribute(seed, 2));
  g.instanceCount = plumes.length * PUFFS;
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: shared.uTime, uSunDir: { value: LIGHT.sunDir }, uDay: AIR.uDay },
    vertexShader: /* glsl */ `
      attribute vec4 aFrom;
      attribute vec2 aSeed;
      uniform float uTime;
      uniform vec3 uSunDir;
      varying vec2 vP;
      varying float vFade;
      varying vec3 vSun;
      void main() {
        float t = fract(aSeed.x + uTime * 0.085);
        vec3 at = aFrom.xyz;
        at.y += t * 5.2 * aFrom.w * (1.0 - 0.3 * t);
        // Carried off downwind, wavering as it goes.
        float sway = sin(uTime * 0.6 + aFrom.x + t * 5.0) * 0.35 * t;
        at.x += (t * t * 4.4 + sway + (aSeed.y - 0.5) * 0.5 * t) * aFrom.w;
        at.z += (t * t * 1.4 - sway * 0.6) * aFrom.w;
        vP = position.xy * 2.0;
        vSun = (viewMatrix * vec4(uSunDir, 0.0)).xyz;
        vec4 v = viewMatrix * vec4(at, 1.0);
        float far = smoothstep(420.0, 240.0, -v.z) * smoothstep(1.5, 6.0, -v.z);
        vFade = smoothstep(0.0, 0.12, t) * pow(1.0 - t, 1.5) * far * 0.62;
        v.xy += position.xy * (0.4 + t * 2.1) * aFrom.w * (0.85 + 0.3 * aSeed.y);
        gl_Position = vFade < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * v;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vP;
      varying float vFade;
      varying vec3 vSun;
      uniform vec3 uDay;
      void main() {
        float r2 = dot(vP, vP);
        if (r2 > 1.0) discard;
        float a = 1.0 - r2;
        vec3 n = vec3(vP, sqrt(a));
        float light = 0.7 + 0.45 * max(dot(n, normalize(vSun)), 0.0);
        gl_FragColor = vec4(vec3(0.86, 0.8, 0.78) * uDay * light, vFade * a * a);
      }`,
  });
  const mesh = new Mesh(g, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1999;
  return mesh;
}
