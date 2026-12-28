import { BackSide, Mesh, ShaderMaterial, SphereGeometry } from 'three';
import { CLOUD_TOP, Clouds } from './clouds';
import { AIR } from './light';
import { shared } from './materials';
import { SKY_GLSL, skyUniforms, TEXTURE_NOISE_GLSL, uNoise } from './light';

/**
 * What shiny things see below the sky: the road, and the trees and houses along it, bright where the sun falls on
 * them. Nobody ever looks at it directly.
 */
export function createStreet(): Mesh {
  const material = new ShaderMaterial({
    side: BackSide,
    uniforms: { ...skyUniforms(), uNoise },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 uDay;
      ${SKY_GLSL}
      ${TEXTURE_NOISE_GLSL}
      void main() {
        vec3 dir = normalize(vDir);
        float round = atan(dir.z, dir.x);
        float house = floor(round * 7.0);
        float high = 0.05 + 0.2 * hash12(vec2(house, 3.0)) * hash12(vec2(house, 8.0)) + 0.05 * vnoise(vec2(round * 26.0, 2.0));
        if (dir.y > high) discard;
        float facing = 0.5 - 0.5 * dot(normalize(dir.xz), normalize(uSunDir.xz));
        vec3 wall = mix(vec3(0.05, 0.065, 0.045), vec3(0.24, 0.21, 0.18), hash12(vec2(house, 5.0))) * (0.35 + 1.3 * facing);
        // Darker under the car than further off.
        vec3 road = vec3(0.16, 0.16, 0.165) * (0.25 + 0.75 * smoothstep(-0.95, -0.1, dir.y));
        gl_FragColor = vec4(mix(road, wall, smoothstep(-0.015, 0.005, dir.y)) * uDay * 1.5, 1.0);
      }`,
  });
  const street = new Mesh(new SphereGeometry(2, 48, 24), material);
  street.frustumCulled = false;
  return street;
}

/** The sky: thin ice clouds high up, and heaped ones below them, see `clouds.ts`. Follows the camera. */
export function createSky(): Mesh {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: {
      ...skyUniforms(),
      uTime: shared.uTime,
      uHaze: AIR.uHaze,
      uNoise,
      uHeaps: Clouds.now,
      uBefore: Clouds.before,
      uBlend: Clouds.blend,
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform float uTime;
      uniform float uCover;
      uniform float uHaze;
      uniform float uStars;
      uniform vec3 uCloudLit;
      uniform vec3 uCloudDim;
      uniform vec3 uDisc;
      uniform vec2 uDiscEdge;
      uniform sampler2D uHeaps;
      uniform sampler2D uBefore;
      uniform float uBlend;
      ${SKY_GLSL}
      ${TEXTURE_NOISE_GLSL}
      float brushed(vec2 p) {
        float v = 0.0;
        float a = 0.55;
        for (int i = 0; i < 5; i++) {
          v += a * vnoise(p);
          p = mat2(1.62, 1.18, -1.18, 1.62) * p + 5.3;
          a *= 0.5;
        }
        return v;
      }
      // Stars on a grid over the dome: at most one to a cell, some brighter, all a little restless.
      float stars(vec3 dir) {
        vec2 at = vec2(atan(dir.z, dir.x) * 46.0 * sqrt(max(1.0 - dir.y, 0.02)), dir.y * 62.0);
        vec2 cell = floor(at);
        float luck = hash12(cell + 7.0);
        vec2 spot = vec2(hash12(cell + 19.0), hash12(cell + 31.0)) * 0.6 + 0.2;
        float size = 0.045 + 0.09 * pow(fract(luck * 47.0), 6.0);
        float lit = smoothstep(size, size * 0.3, distance(at - cell, spot));
        return lit * step(0.62, luck) * (0.8 + 0.2 * sin(uTime * 2.6 + luck * 90.0));
      }
      void main() {
        vec3 dir = normalize(vDir);
        vec3 c = skyColor(dir);
        float s = dot(dir, uSunDir);
        // The disc goes behind the clouds. The moon is big enough to show its seas.
        float disc = smoothstep(uDiscEdge.x, uDiscEdge.y, s);
        if (uStars > 0.0) {
          c += vec3(0.85, 0.92, 1.1) * stars(dir) * uStars * smoothstep(0.02, 0.3, dir.y) * (1.0 - disc);
          disc *= 0.72 + 0.4 * smoothstep(0.35, 0.65, vnoise(dir.xy * 70.0) * 0.7 + vnoise(dir.zy * 160.0) * 0.3);
        }
        c += uDisc * disc;
        if (dir.y > 0.01) {
          vec2 p = dir.xz / (dir.y + 0.16);
          // Ice drawn out by the wind high up, or the underside of closed cloud.
          vec2 q = mat2(0.86, 0.5, -0.5, 0.86) * p * mix(vec2(0.42, 1.5), vec2(0.9, 1.1), uCover) + vec2(uTime * 0.0022, 0.0);
          float n = brushed(q * 1.5 + brushed(q * 0.7) * 1.1);
          float cloud = smoothstep(0.6 - 0.56 * uCover, 1.1 - 0.5 * uCover, n);
          cloud *= smoothstep(0.015, mix(0.35, 0.09, uCover), dir.y) * mix(0.34, 0.96, uCover);
          vec3 lit = mix(uCloudDim, uCloudLit, mix(0.75, 0.3, uCover) + 0.25 * pow(max(s, 0.0), 6.0));
          // Under closed cloud, the thick parts are the dark ones.
          float thick = brushed(q * 2.3 + 11.0) * 0.6 + n * 0.4;
          lit *= 1.0 - 0.42 * uCover * smoothstep(0.35, 0.72, thick);
          c = mix(c, lit, cloud);
        }
        // Heaped clouds of fair weather. Fog hides them.
        float fair = (1.0 - smoothstep(0.1, 0.8, uCover)) * (1.0 - smoothstep(3.0, 7.0, uHaze));
        if (fair > 0.0 && dir.y > 0.0) {
          vec2 at = vec2(atan(dir.z, dir.x) / 6.28319, sqrt(asin(min(dir.y, 1.0)) / ${CLOUD_TOP.toFixed(3)}));
          // The strip closes on itself behind the seam, so mind the jump there.
          vec2 dx = dFdx(at);
          vec2 dy = dFdy(at);
          dx.x -= floor(dx.x + 0.5);
          dy.x -= floor(dy.x + 0.5);
          at.x += uTime * 0.00022;
          vec4 heap = textureGrad(uHeaps, at, dx, dy);
          if (uBlend < 1.0) heap = mix(textureGrad(uBefore, at, dx, dy), heap, uBlend);
          heap *= fair * step(at.y, 1.0);
          if (heap.a > 0.001) {
            // How much of the air in between lies before them.
            float near = clamp(heap.b / heap.a, 0.0, 1.0);
            vec3 paint = uCloudLit * heap.r * 1.15 + uCloudDim * heap.g;
            c = c * (1.0 - heap.a) + mix(skyColor(dir) * heap.a, paint, near * near);
          }
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const sky = new Mesh(new SphereGeometry(1, 48, 24), material);
  sky.frustumCulled = false;
  sky.renderOrder = 1000;
  return sky;
}
