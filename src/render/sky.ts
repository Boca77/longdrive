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
      void main() {
        vec3 dir = normalize(vDir);
        vec3 c = skyColor(dir);
        if (dir.y > 0.01) {
          vec2 p = dir.xz / (dir.y + 0.22);
          // Long streaks, as if pulled out with a dry brush.
          p = mat2(0.86, 0.5, -0.5, 0.86) * p * vec2(0.62, 2.0) + vec2(uTime * 0.0022, 0.0);
          float n = brushed(p * 1.5 + brushed(p * 0.7) * 1.1);
          float cloud = smoothstep(0.56, 0.95, n) * smoothstep(0.015, 0.2, dir.y);
          float s = max(dot(dir, uSunDir), 0.0);
          vec3 lit = mix(vec3(0.95, 0.90, 0.92), vec3(1.25, 1.05, 0.82), 0.25 + 0.75 * pow(s, 3.0));
          c = mix(c, lit, cloud * 0.62);
        }
        float s = dot(dir, uSunDir);
        c += vec3(9.0, 6.4, 3.6) * smoothstep(0.99935, 0.99965, s);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const sky = new Mesh(new SphereGeometry(1, 48, 24), material);
  sky.frustumCulled = false;
  sky.renderOrder = 1000;
  return sky;
}
