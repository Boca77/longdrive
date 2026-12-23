import { Mesh, PlaneGeometry, ShaderMaterial, type Texture } from 'three';
import { MAP } from '../world/nature';
import { GRID_H, GRID_STEP, GRID_W } from '../world/terrain';
import { LIGHT, SKY_GLSL, skyUniforms, TEXTURE_NOISE_GLSL, uNoise } from './light';
import { shared } from './materials';

/** Flat, graphic sea: turquoise shallows, deep blue beyond, drifting foam at the shore. */
export function createWater(height: Texture): Mesh {
  const material = new ShaderMaterial({
    uniforms: {
      ...skyUniforms(),
      uTime: shared.uTime,
      uNoise,
      uHeight: { value: height },
      uSunColor: { value: LIGHT.sun },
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
      uniform vec3 uSunColor;
      uniform vec3 uDay;
      ${SKY_GLSL}
      ${TEXTURE_NOISE_GLSL}
      void main() {
        vec2 p = vWorld.xz;
        vec2 uv = ((p - vec2(${MAP.x0.toFixed(1)}, ${MAP.z0.toFixed(1)})) / ${GRID_STEP.toFixed(1)} + 0.5) / vec2(${GRID_W.toFixed(1)}, ${GRID_H.toFixed(1)});
        vec2 inside = step(vec2(0.0), uv) * step(uv, vec2(1.0));
        float depth = mix(11.0, -texture2D(uHeight, uv).r, inside.x * inside.y);
        depth = max(depth, 0.0);
        float dist = length(cameraPosition - vWorld);

        vec3 shallow = vec3(0.24, 0.62, 0.58);
        vec3 mid = vec3(0.055, 0.34, 0.45);
        vec3 deep = vec3(0.025, 0.16, 0.33);
        vec3 c = mix(shallow, mid, smoothstep(0.2, 3.5, depth));
        c = mix(c, deep, smoothstep(3.0, 11.0, depth));

        // Two drifting noise layers stand in for swell; faded with distance to avoid shimmer.
        float calm = 1.0 - smoothstep(60.0, 700.0, dist);
        vec2 q = p * vec2(0.09, 0.22);
        float a = vnoise(q + uTime * vec2(0.10, 0.16));
        float b = vnoise(q * 2.3 - uTime * vec2(0.13, 0.05) + 9.0);
        float swell = a * 0.6 + b * 0.4;
        c *= 0.9 + 0.2 * swell;

        c *= uDay;

        vec3 view = normalize(vWorld - cameraPosition);
        vec3 n = normalize(vec3((a - 0.5) * 0.35 * calm, 1.0, (b - 0.5) * 0.35 * calm));
        vec3 r = reflect(view, n);
        r.y = abs(r.y);
        float fresnel = 0.03 + 0.75 * pow(1.0 - max(dot(-view, n), 0.0), 4.0);
        c = mix(c, skyColor(normalize(r)), fresnel);
        // Broken glitter path under the sun.
        float g = pow(max(dot(normalize(r + vec3(0.0, 0.06, 0.0)), uSunDir), 0.0), 90.0);
        c += uSunColor * g * step(0.56, swell + 0.12 * g) * 2.4;

        float edge = depth + (vnoise(p * 0.45 + uTime * 0.12) - 0.5) * 0.5;
        float lap = 0.38 + 0.16 * sin(uTime * 0.8 + vnoise(p * 0.05) * 9.0);
        float foam = 1.0 - smoothstep(lap, lap + 0.12, edge);
        float line = smoothstep(0.10, 0.0, abs(edge - 1.15 - 0.2 * sin(uTime * 0.5 + p.x * 0.05)));
        c = mix(c, vec3(1.0, 0.95, 0.86) * uDay, max(foam, line * 0.4 * step(0.4, vnoise(p * 0.3))) * 0.9);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const mesh = new Mesh(new PlaneGeometry(12000, 12000), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();
  return mesh;
}
