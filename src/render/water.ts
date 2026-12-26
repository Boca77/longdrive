import { Mesh, PlaneGeometry, ShaderMaterial, type Texture } from 'three';
import { MAP } from '../world/nature';
import { GRID_H, GRID_STEP, GRID_W } from '../world/terrain';
import { SKY_GLSL, skyUniforms, TEXTURE_NOISE_GLSL, uNoise, WAVES_GLSL } from './light';
import { shared } from './materials';

/** The sea: clear over the sand, deep blue beyond, with swell, the sky mirrored in it and foam at the shore. */
export function createWater(height: Texture): Mesh {
  const material = new ShaderMaterial({
    uniforms: {
      ...skyUniforms(),
      uTime: shared.uTime,
      uNoise,
      uHeight: { value: height },
    },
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
      uniform sampler2D uHeight;
      uniform vec3 uSunLight;
      uniform float uMirror;
      uniform vec3 uDay;
      ${SKY_GLSL}
      ${TEXTURE_NOISE_GLSL}
      ${WAVES_GLSL}
      void main() {
        vec2 p = vWorld.xz;
        vec2 uv = ((p - vec2(${MAP.x0.toFixed(1)}, ${MAP.z0.toFixed(1)})) / ${GRID_STEP.toFixed(1)} + 0.5) / vec2(${GRID_W.toFixed(1)}, ${GRID_H.toFixed(1)});
        vec2 inside = step(vec2(0.0), uv) * step(uv, vec2(1.0));
        float depth = mix(11.0, -texture2D(uHeight, uv).r, inside.x * inside.y);
        depth = max(depth, 0.0);
        float dist = length(cameraPosition - vWorld);

        vec3 view = normalize(vWorld - cameraPosition);
        vec3 n = waves(p, uTime, dist);
        float facing = max(dot(-view, n), 0.0);
        // Light goes further through shallow water: sand, then turquoise, then the blue of the deep.
        vec3 c = mix(vec3(0.3, 0.33, 0.24), vec3(0.075, 0.27, 0.25), smoothstep(0.0, 1.3, depth));
        c = mix(c, vec3(0.018, 0.12, 0.16), smoothstep(1.0, 4.5, depth));
        c = mix(c, vec3(0.008, 0.04, 0.075), smoothstep(3.5, 11.0, depth));
        // Patches of weed and wind, and the light in the backs of the waves.
        c *= 0.78 + 0.44 * vnoise(p * 0.018 + uTime * 0.01);
        c *= 0.8 + 0.35 * facing + 1.4 * (1.0 - n.y);
        c *= uDay;
        float fresnel = 0.025 + 0.9 * pow(1.0 - facing, 4.2);
        c *= 1.0 - fresnel;
        vec3 r = reflect(view, n);
        r.y = abs(r.y);
        if (uMirror < 0.5) c += skyColor(normalize(r)) * fresnel;
        float g = max(dot(normalize(r), uSunDir), 0.0);
        c += uSunLight * (pow(g, 900.0) * 9.0 + pow(g, 90.0) * 0.16) * (0.1 + fresnel);

        float edge = depth + (vnoise(p * 0.45 + uTime * 0.12) - 0.5) * 0.5;
        float lap = 0.38 + 0.16 * sin(uTime * 0.8 + vnoise(p * 0.05) * 9.0);
        float foam = 1.0 - smoothstep(lap, lap + 0.12, edge);
        float line = smoothstep(0.10, 0.0, abs(edge - 1.15 - 0.2 * sin(uTime * 0.5 + p.x * 0.05)));
        float lace = smoothstep(0.35, 0.7, vnoise(p * 1.7 + uTime * 0.2) * 0.6 + vnoise(p * 4.1 - uTime * 0.3) * 0.4);
        foam = max(foam * (0.45 + 0.55 * lace), line * 0.45 * lace * step(0.4, vnoise(p * 0.3))) * 0.85;
        c = mix(c, vec3(0.8, 0.82, 0.8) * uDay, foam);
        // Below nought says how much is to be mirrored, and below a half that it is water. See Pipeline.
        gl_FragColor = vec4(c, uMirror > 0.5 ? -0.5 - 0.5 * fresnel * (1.0 - foam) : 1.0);
      }`,
  });
  const mesh = new Mesh(new PlaneGeometry(12000, 12000), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return mesh;
}
