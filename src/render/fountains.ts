/** Fountains: every drop is thrown up, slows, and falls back, all of it on the GPU; and the water it falls into. */
import {
  type BufferGeometry,
  CircleGeometry,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
  Sphere,
  Vector3,
} from 'three';
import { hash2 } from '../core/math';
import { AIR, SKY_GLSL, skyUniforms, TEXTURE_NOISE_GLSL, uNoise } from './light';
import { shared } from './materials';
import type { Water } from './springs';

const JET = 9;
const PULL = 9.81;

const spray = new ShaderMaterial({
  transparent: true,
  depthWrite: false,
  // Streaks turn whichever way they fall.
  side: DoubleSide,
  uniforms: {
    uTime: shared.uTime,
    uDay: AIR.uDay,
    uLamps: AIR.uLamps,
    uSunLight: AIR.uSunLight,
    uSunDir: skyUniforms()['uSunDir']!,
  },
  vertexShader: /* glsl */ `
    attribute vec4 aFrom;
    attribute vec4 aTo;
    attribute vec4 aLuck;
    attribute float aPlay;
    uniform float uTime;
    varying vec2 vP;
    varying float vStrength;
    void main() {
      vP = position.xy * 2.0;
      float high = aTo.w;
      float thick = aFrom.w;
      float drop = max(high + aFrom.y - aTo.y, 0.02);
      float whole = sqrt(2.0 * high / ${PULL}) + sqrt(2.0 * drop / ${PULL});
      // Some of it is mist, and some what splashes up where it lands.
      bool mist = aLuck.w > 0.86;
      bool splash = aLuck.w < 0.12;
      float turn = uTime / whole + aLuck.x;
      float born = (floor(turn) - aLuck.x) * whole;
      float t = fract(turn) * whole;
      // It plays: higher and lower by turns, each drop as high as it was sent.
      high *= 1.0 - aPlay * (0.5 + 0.5 * sin(born * 0.8 + aFrom.x * 0.45)) - 0.2 * aLuck.y * aLuck.y;
      float up = sqrt(2.0 * ${PULL} * high);
      drop = max(high + aFrom.y - aTo.y, 0.02);
      float life = up / ${PULL} + sqrt(2.0 * drop / ${PULL});
      float way = aLuck.z * 6.2832;
      vec2 out_ = vec2(cos(way), sin(way)) * (0.25 + 0.75 * aLuck.y);
      vec3 at = aFrom.xyz;
      vec3 speed = vec3((aTo.xz - aFrom.xz) / life + out_ * (0.05 * up + thick), up).xzy;
      if (splash) {
        at = aTo.xyz;
        at.xz += out_ * (0.06 * up * life + thick * 2.0);
        speed = vec3(out_ * 0.7, 1.2 + 1.3 * aLuck.y).xzy;
        life = 2.0 * speed.y / ${PULL};
        t = fract(uTime / life + aLuck.x) * life;
      }
      at += speed * t;
      at.y -= 0.5 * ${PULL} * t * t;
      speed.y -= ${PULL} * t;
      float gone = t / life;
      vec4 a = viewMatrix * vec4(at, 1.0);
      vec4 b = viewMatrix * vec4(at - speed * (mist ? 0.05 : 0.045), 1.0);
      float away = max(-a.z, 0.1);
      vec2 along = normalize(b.xy / max(-b.z, 0.1) - a.xy / away + 0.00001);
      // It leaves in one strand, and falls apart on the way.
      float wide = mist ? thick * (2.0 + 5.0 * gone) : thick * mix(0.5, 0.26, smoothstep(0.0, 0.5, gone)) * (0.6 + 0.8 * aLuck.y) * (splash ? 0.6 : 1.0);
      float least = away * 0.0011;
      vec4 v = mix(a, b, position.y + 0.5);
      v.xy += vec2(-along.y, along.x) * position.x * 2.0 * max(wide, least);
      v.xy += along * position.y * max(wide, least);
      vStrength = (mist ? 0.09 : mix(0.75, 0.5, gone)) * min(1.0, wide / least + 0.25);
      vStrength *= step(t, life) * (1.0 - smoothstep(0.93, 1.0, gone) * (splash ? 1.0 : 0.6));
      gl_Position = projectionMatrix * v;
    }`,
  fragmentShader: /* glsl */ `
    varying vec2 vP;
    varying float vStrength;
    uniform vec3 uDay;
    uniform vec3 uSunLight;
    uniform float uLamps;
    void main() {
      float r = dot(vP, vP);
      if (r > 1.0) discard;
      vec3 light = uDay * 0.62 + uSunLight * 0.05 + vec3(0.62, 0.66, 0.7) * uLamps * 0.55;
      gl_FragColor = vec4(min(light, 1.25), (1.0 - r) * vStrength);
    }`,
});

const still = new ShaderMaterial({
  uniforms: { ...skyUniforms(), uTime: shared.uTime, uNoise },
  vertexShader: /* glsl */ `
    attribute vec4 aPool;
    varying vec3 vWorld;
    varying float vRim;
    void main() {
      vWorld = position.xzy * aPool.w + aPool.xyz;
      vRim = length(position.xy);
      gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    varying vec3 vWorld;
    varying float vRim;
    uniform float uTime;
    uniform vec3 uDay;
    uniform vec3 uSunLight;
    uniform float uLamps;
    ${SKY_GLSL}
    ${TEXTURE_NOISE_GLSL}
    float swell(vec2 p) {
      return vnoise(p * 2.1 + uTime * vec2(0.5, 0.36)) + 0.6 * vnoise(p * 4.7 - uTime * vec2(0.7, -0.9)) + 0.3 * vnoise(p * 11.0 + uTime * vec2(-1.4, 1.1));
    }
    void main() {
      vec2 p = vWorld.xz;
      vec3 view = normalize(vWorld - cameraPosition);
      float calm = 0.12 / (1.0 + distance(cameraPosition, vWorld) * 0.03);
      float h = swell(p);
      vec3 n = normalize(vec3(h - swell(p + vec2(0.07, 0.0)), 0.07 / calm * 0.4, h - swell(p + vec2(0.0, 0.07))));
      float facing = max(dot(-view, n), 0.0);
      // Stone under a hand's breadth of water, with the light dancing on it.
      vec3 c = mix(vec3(0.13, 0.2, 0.19), vec3(0.2, 0.27, 0.25), smoothstep(0.6, 1.3, h)) * (0.8 + 0.3 * vRim);
      c *= uDay * 0.8 + vec3(0.5, 0.42, 0.3) * uLamps * 0.5;
      float fresnel = 0.03 + 0.9 * pow(1.0 - facing, 4.5);
      vec3 r = reflect(view, n);
      r.y = abs(r.y) + 0.02;
      r = normalize(r);
      c = c * (1.0 - fresnel) + skyColor(r) * fresnel;
      c += uSunLight * pow(max(dot(r, uSunDir), 0.0), 400.0) * 2.0;
      gl_FragColor = vec4(c, 1.0);
    }`,
});

/** The water of one place: what is in the air, and what it falls into. */
export function createFountains({ jets, pools }: Water): Mesh[] {
  const made: Mesh[] = [];
  const middle = new Vector3();
  const add = (g: InstancedBufferGeometry, material: ShaderMaterial, order: number, reach: number): void => {
    g.boundingSphere = new Sphere(middle.clone(), reach);
    const mesh = new Mesh(g as BufferGeometry, material);
    mesh.renderOrder = order;
    mesh.matrixAutoUpdate = false;
    made.push(mesh);
  };
  const spread = (list: Float32Array, each: number, size: (i: number) => number): number => {
    middle.set(0, 0, 0);
    const n = list.length / each;
    for (let i = 0; i < n; i++) middle.add(new Vector3().fromArray(list, i * each));
    middle.divideScalar(n);
    let reach = 0;
    for (let i = 0; i < n; i++)
      reach = Math.max(reach, middle.distanceTo(new Vector3().fromArray(list, i * each)) + size(i));
    return reach;
  };
  if (pools.length) {
    const disc = new CircleGeometry(1, 40);
    // Its corners go round the other way once it is laid down.
    disc.index!.array.reverse();
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', disc.getAttribute('position'));
    g.setIndex(disc.getIndex());
    g.setAttribute('aPool', new InstancedBufferAttribute(pools, 4));
    g.instanceCount = pools.length / 4;
    add(
      g,
      still,
      3,
      spread(pools, 4, (i) => pools[i * 4 + 3]!),
    );
  }
  if (jets.length) {
    const [from, to, luck, play]: number[][] = [[], [], [], []];
    for (let i = 0; i < jets.length; i += JET) {
      const [x, y, z, tx, ty, tz, high, thick, much] = jets.subarray(i, i + JET) as unknown as number[];
      const n = Math.round(Math.min(260, 34 + 42 * Math.sqrt(high! * (high! + y! - ty!))));
      for (let k = 0; k < n; k++) {
        from!.push(x!, y!, z!, thick!);
        to!.push(tx!, ty!, tz!, high!);
        for (let a = 0; a < 4; a++) luck!.push(hash2(i * 7 + k, a, 51));
        play!.push(much!);
      }
    }
    const quad = new PlaneGeometry(1, 1);
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', quad.getAttribute('position'));
    g.setIndex(quad.getIndex());
    const set = (name: string, list: number[], size: number): void => {
      g.setAttribute(name, new InstancedBufferAttribute(new Float32Array(list), size));
    };
    set('aFrom', from!, 4);
    set('aTo', to!, 4);
    set('aLuck', luck!, 4);
    set('aPlay', play!, 1);
    g.instanceCount = play!.length;
    add(
      g,
      spray,
      1900,
      spread(jets, JET, (i) => jets[i * JET + 6]! + 6),
    );
  }
  return made;
}
