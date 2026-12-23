import { BackSide, Mesh, ShaderMaterial, SphereGeometry } from 'three';
import { shared } from './materials';
import { SKY_GLSL, skyUniforms, TEXTURE_NOISE_GLSL, uNoise } from './light';

/** Gradient sky with thin, brushed clouds. Follows the camera. */
export function createSky(): Mesh {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: { ...skyUniforms(), uTime: shared.uTime, uNoise },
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
      uniform float uStars;
      uniform vec3 uCloudLit;
      uniform vec3 uCloudDim;
      uniform vec3 uDisc;
      uniform vec2 uDiscEdge;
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
          vec2 p = dir.xz / (dir.y + 0.22);
          // Long streaks, as if pulled out with a dry brush.
          p = mat2(0.86, 0.5, -0.5, 0.86) * p * vec2(0.62, 2.0) + vec2(uTime * 0.0022, 0.0);
          float n = brushed(p * 1.5 + brushed(p * 0.7) * 1.1);
          float cloud = smoothstep(0.56 - 0.5 * uCover, 0.95 - 0.35 * uCover, n);
          cloud *= smoothstep(0.015, mix(0.2, 0.09, uCover), dir.y) * mix(0.62, 0.94, uCover);
          vec3 lit = mix(uCloudDim, uCloudLit, 0.25 + 0.75 * pow(max(s, 0.0), 3.0));
          // Under closed cloud, the thick parts are the dark ones.
          lit *= 1.0 - 0.3 * uCover * smoothstep(0.35, 0.8, n);
          c = mix(c, lit, cloud);
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const sky = new Mesh(new SphereGeometry(1, 48, 24), material);
  sky.frustumCulled = false;
  sky.renderOrder = 1000;
  return sky;
}
