/** The Vardar and the lakes: shallow water, olive and brown with what it carries, that mirrors the banks and the sky. */
import { ShaderMaterial } from 'three';
import { SKY_GLSL, skyUniforms, TEXTURE_NOISE_GLSL, uNoise, WAVES_GLSL } from '../render/light';
import { shared } from '../render/materials';

export const waterMaterial = (): ShaderMaterial =>
  new ShaderMaterial({
    uniforms: { ...skyUniforms(), uTime: shared.uTime, uNoise },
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
      uniform vec3 uDay;
      uniform vec3 uSunLight;
      uniform float uMirror;
      ${SKY_GLSL}
      ${TEXTURE_NOISE_GLSL}
      ${WAVES_GLSL}
      void main() {
        vec2 p = vWorld.xz;
        float dist = length(cameraPosition - vWorld);
        vec3 view = normalize(vWorld - cameraPosition);
        vec3 n = waves(p, uTime, dist);
        float facing = max(dot(-view, n), 0.0);
        // Silt and weed: green where one looks down into it, browner in the shallows and the eddies.
        float eddy = vnoise(p * vec2(0.02, 0.055) + uTime * vec2(-0.03, 0.0)) * 0.65 + vnoise(p * vec2(0.09, 0.2) + uTime * vec2(-0.1, 0.0)) * 0.35;
        vec3 c = mix(vec3(0.052, 0.064, 0.034), vec3(0.115, 0.108, 0.062), smoothstep(0.3, 0.75, eddy));
        c *= 0.75 + 0.5 * facing;
        // Broken water over stones.
        float streak = vnoise(p * vec2(0.05, 0.8) + uTime * vec2(-0.16, 0.0)) * 0.7 + vnoise(p * vec2(0.4, 1.9) + uTime * vec2(-0.7, 0.0)) * 0.3;
        c = mix(c, vec3(0.5, 0.51, 0.47), smoothstep(0.76, 0.95, streak) * 0.1 * (1.0 - smoothstep(60.0, 400.0, dist)));
        c *= uDay;
        float fresnel = 0.025 + 0.9 * pow(1.0 - facing, 4.2);
        c *= 1.0 - fresnel;
        vec3 r = reflect(view, n);
        r.y = abs(r.y);
        if (uMirror < 0.5) c += skyColor(normalize(r)) * fresnel;
        float g = max(dot(normalize(r), uSunDir), 0.0);
        c += uSunLight * (pow(g, 900.0) * 9.0 + pow(g, 90.0) * 0.16) * (0.1 + fresnel);
        // Below nought says how much is to be mirrored, and below a half that it is water. See Pipeline.
        gl_FragColor = vec4(c, uMirror > 0.5 ? -0.5 - 0.5 * fresnel : 1.0);
      }`,
  });
