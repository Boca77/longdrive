/** The Vardar and the lakes: shallow water, brown and olive with what it carries, that mirrors the sky a little. */
import { ShaderMaterial } from 'three';
import { LIGHT, SKY_GLSL, skyUniforms, TEXTURE_NOISE_GLSL, uNoise } from '../render/light';
import { shared } from '../render/materials';

export const waterMaterial = (): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: { ...skyUniforms(), uTime: shared.uTime, uNoise, uSunColor: { value: LIGHT.sun } },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vWorld;
      uniform float uTime;
      uniform vec3 uSunColor;
      uniform vec3 uDay;
      ${SKY_GLSL}
      ${TEXTURE_NOISE_GLSL}
      void main() {
        vec2 p = vWorld.xz;
        float dist = length(cameraPosition - vWorld);
        float calm = 1.0 - smoothstep(60.0, 600.0, dist);
        vec2 q = p * vec2(0.13, 0.4);
        float a = vnoise(q + uTime * vec2(-0.28, 0.06));
        float b = vnoise(q * 2.6 - uTime * vec2(0.42, 0.03) + 9.0);
        float swell = a * 0.6 + b * 0.4;
        vec3 c = mix(vec3(0.085, 0.092, 0.05), vec3(0.2, 0.2, 0.115), 0.3 + 0.6 * swell);
        // Streaks of foam where it runs over stones.
        float streak = vnoise(p * vec2(0.035, 0.6) + uTime * vec2(-0.12, 0.0));
        c = mix(c, vec3(0.62, 0.62, 0.52), smoothstep(0.78, 0.94, streak) * 0.22 * calm);
        c *= uDay;
        vec3 view = normalize(vWorld - cameraPosition);
        vec3 n = normalize(vec3((a - 0.5) * 0.4 * calm, 1.0, (b - 0.5) * 0.4 * calm));
        vec3 r = reflect(view, n);
        r.y = abs(r.y);
        float fresnel = 0.04 + 0.42 * pow(1.0 - max(dot(-view, n), 0.0), 3.5);
        c = mix(c, skyColor(normalize(r)), fresnel);
        float g = pow(max(dot(normalize(r + vec3(0.0, 0.05, 0.0)), uSunDir), 0.0), 110.0);
        c += uSunColor * g * step(0.62, swell + 0.12 * g) * 0.7;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
