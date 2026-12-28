/** Small things in the air: leaves and petals, pollen in the sun, butterflies, and fireflies at night. */
import {
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  type PerspectiveCamera,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  Vector4,
} from 'three';
import { clamp01, damp, Rng } from '../core/math';
import { AIR, LIGHT } from './light';

/** Side of the square of air that travels with the camera, metres. */
const BOX = 44;
/** Where in the list each kind ends: leaves, pollen, fireflies, butterflies. */
const SHARES = [0.36, 0.72, 0.92, 1] as const;

export interface Air {
  /** 0..1 how much is growing round about, and how much of that is out in the country. */
  green: number;
  country: number;
  wind: number;
  /** 0..1 of daylight, dark and rain or snow. */
  day: number;
  dark: number;
  foul: number;
  snow: number;
}

/** How much there is of each kind. */
export function mixOf(a: Air): readonly [number, number, number, number] {
  const fair = 1 - clamp01(a.foul * 2.5);
  const bare = 1 - clamp01(a.snow);
  return [
    clamp01(a.green * (0.3 + 0.4 * Math.min(a.wind, 2))) * bare,
    clamp01(0.25 + 0.75 * a.green) * a.day * fair * bare,
    clamp01(a.green * (0.3 + 0.7 * a.country)) * a.dark * fair * bare,
    clamp01(a.green) * a.day * fair * bare,
  ];
}

export class Drift {
  readonly mesh: Mesh;
  private readonly geometry = new InstancedBufferGeometry();
  private readonly amount = new Vector4();
  private readonly moved = new Vector2();
  private readonly ground = { value: 0 };
  private readonly gust = { value: 1 };
  private total: number;

  constructor(
    time: { value: number },
    private readonly room = 520,
  ) {
    this.total = room;
    const quad = new PlaneGeometry(1, 1, 2, 1);
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    this.geometry.setIndex(quad.getIndex());
    const rng = new Rng(4711);
    const seed = Float32Array.from({ length: room * 4 }, () => rng.next());
    // The kinds are shuffled, so that any first part of the list has all of them.
    for (let i = 0; i < room; i++) seed[i * 4 + 3] = (i * 0.618034) % 1;
    this.geometry.setAttribute('aSeed', new InstancedBufferAttribute(seed, 4));
    const [leaf, dust, fly] = SHARES.map((s) => s.toFixed(3));
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        uTime: time,
        uAmount: { value: this.amount },
        uMoved: { value: this.moved },
        uGround: this.ground,
        uGust: this.gust,
        uDay: AIR.uDay,
        uSunDir: { value: LIGHT.sunDir },
        uSun: { value: LIGHT.sun },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        uniform vec4 uAmount;
        uniform vec2 uMoved;
        uniform vec3 uSunDir;
        uniform float uTime;
        uniform float uGround;
        uniform float uGust;
        varying vec2 vP;
        varying vec4 vTint;
        varying float vKind;
        varying float vFade;
        void main() {
          vP = position.xy * 2.0;
          float pick = aSeed.w;
          vKind = pick < ${leaf} ? 0.0 : pick < ${dust} ? 1.0 : pick < ${fly} ? 2.0 : 3.0;
          float amount = vKind < 0.5 ? uAmount.x : vKind < 1.5 ? uAmount.y : vKind < 2.5 ? uAmount.z : uAmount.w;
          float luck = fract(aSeed.w * 91.7);
          float t = uTime + aSeed.x * 60.0;
          vec3 at;
          float blown = vKind < 1.5 ? 1.0 : 0.0;
          vec2 wander = vKind < 0.5
            ? vec2(sin(t * 1.3), cos(t * 1.1)) * 0.6
            : vKind > 2.5
              ? vec2(sin(t * 0.5) + 0.5 * sin(t * 1.7), cos(t * 0.43) + 0.5 * cos(t * 1.9)) * 2.0
              : vec2(sin(t * 0.37), cos(t * 0.31)) * 1.4;
          at.xz = mod(aSeed.xy * ${BOX.toFixed(1)} + uMoved * blown + wander - cameraPosition.xz, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)};
          float high = vKind < 0.5
            ? mod(aSeed.z * 9.0 - uTime * (0.55 + 0.5 * luck), 9.0) + 0.1 * sin(t * 2.6)
            : vKind < 1.5
              ? 0.3 + 6.0 * aSeed.z + 0.4 * sin(t * 0.4)
              : vKind < 2.5
                ? 0.3 + 2.0 * aSeed.z * aSeed.z + 0.35 * sin(t * 0.8)
                : 0.7 + 1.5 * aSeed.z + 0.3 * sin(t * 2.3);
          at.y = uGround + high - cameraPosition.y;
          float away = length(at);
          vFade = smoothstep(${(BOX / 2).toFixed(1)}, ${(BOX / 2 - 8).toFixed(1)}, length(at.xz)) * smoothstep(0.6, 2.2, away);
          if (vKind < 0.5) vFade *= smoothstep(0.0, 0.5, high) * smoothstep(9.0, 7.5, high);
          vFade *= step(luck, amount);
          at += cameraPosition;
          vec4 v;
          if (vKind < 0.5 || vKind > 2.5) {
            // Leaves tumble; wings beat about the body between them.
            float turn = vKind < 0.5 ? t * (1.2 + luck * 1.6) : atan(cos(t * 0.5), sin(t * 0.43)) + 0.4 * sin(t * 1.7);
            float size = vKind < 0.5 ? 0.07 + 0.06 * luck : 0.055;
            vec3 p = vec3(position.x, 0.0, position.y * 0.72) * size;
            if (vKind < 0.5) {
              float k = t * (1.7 + luck);
              p = vec3(p.x, p.x * sin(k) + p.z * cos(k), p.z * sin(k * 0.7) + p.x * 0.3 * cos(k));
            } else {
              float beat = 0.25 + 1.0 * abs(sin(t * 13.0));
              p = vec3(p.x * cos(beat), abs(p.x) * sin(beat), p.z * 1.2);
            }
            float c = cos(turn);
            float s = sin(turn);
            p.xz = vec2(p.x * c - p.z * s, p.x * s + p.z * c);
            v = viewMatrix * vec4(at + p, 1.0);
          } else {
            v = viewMatrix * vec4(at, 1.0);
            float size = vKind < 1.5 ? 0.022 + 0.03 * luck + away * 0.0011 : 0.16 + away * 0.006;
            v.xy += position.xy * size;
          }
          if (vKind < 0.5) {
            float h = fract(aSeed.x * 37.0);
            vTint.rgb = h < 0.4 ? vec3(0.42, 0.5, 0.08) : h < 0.62 ? vec3(0.85, 0.5, 0.08) : h < 0.78 ? vec3(0.7, 0.2, 0.06) : vec3(0.95, 0.5, 0.55);
            vTint.rgb *= 0.8 + 0.4 * luck;
          } else if (vKind < 1.5) {
            // Dust shows best towards the sun.
            float glint = pow(max(dot(normalize(at - cameraPosition), uSunDir), 0.0), 3.0);
            vTint.rgb = vec3(1.0, 0.86, 0.55);
            vFade *= 0.16 + 0.85 * glint;
          } else if (vKind < 2.5) {
            vTint.rgb = vec3(0.85, 1.0, 0.25);
            vFade *= smoothstep(0.1, 0.9, sin(t * (0.9 + luck)));
          } else {
            float h = fract(aSeed.y * 53.0);
            vTint.rgb = h < 0.35 ? vec3(1.0, 0.72, 0.12) : h < 0.65 ? vec3(0.95, 0.95, 0.88) : h < 0.85 ? vec3(0.25, 0.5, 0.95) : vec3(0.95, 0.35, 0.12);
          }
          vTint.a = 1.0;
          gl_Position = vFade < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP;
        varying vec4 vTint;
        varying float vKind;
        varying float vFade;
        uniform vec3 uDay;
        uniform vec3 uSun;
        void main() {
          float r = dot(vP, vP);
          vec3 c = vTint.rgb;
          float a;
          if (vKind < 0.5) {
            a = step(abs(vP.y), 0.85 * (1.0 - vP.x * vP.x));
            c *= uDay * (1.0 - 0.3 * step(0.0, vP.y));
          } else if (vKind < 1.5) {
            a = max(1.0 - r, 0.0);
            c *= uDay * (0.6 + uSun);
          } else if (vKind < 2.5) {
            float glow = max(1.0 - r, 0.0);
            a = pow(glow, 3.0);
            c *= 1.0 + 3.0 * pow(glow, 14.0);
          } else {
            // Two rounded wings to a side, dark along the edge.
            vec2 q = vec2(abs(vP.x), vP.y);
            float fore = length((q - vec2(0.52, 0.34)) / vec2(0.46, 0.58));
            float hind = length((q - vec2(0.4, -0.45)) / vec2(0.36, 0.45));
            float wing = min(fore, hind);
            a = step(wing, 1.0);
            c = mix(c, c * 0.18, smoothstep(0.72, 0.86, wing)) * uDay;
          }
          a *= vFade;
          if (a < 0.01) discard;
          gl_FragColor = vec4(c, a);
        }`,
    });
    this.mesh = new Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2050;
  }

  /** Share of everything there could be, for slower machines. */
  set share(k: number) {
    this.total = Math.round(this.room * k);
  }

  /** `ground` is the height of the ground near the camera. */
  update(dt: number, air: Air, camera: PerspectiveCamera, ground: number, sheltered: boolean): void {
    const { amount, moved } = this;
    const want = mixOf(air);
    const k = sheltered ? 0 : 1;
    amount.set(
      damp(amount.x, want[0] * k, 1.2, dt),
      damp(amount.y, want[1] * k, 1.2, dt),
      damp(amount.z, want[2] * k, 1.2, dt),
      damp(amount.w, want[3] * k, 1.2, dt),
    );
    moved.x = (moved.x + dt * 0.9 * air.wind) % BOX;
    moved.y = (moved.y + dt * 0.35 * air.wind) % BOX;
    this.gust.value = air.wind;
    // Up in a tower or a balloon there is nothing but air round the camera.
    const near = Math.abs(camera.position.y - ground) < 25;
    this.ground.value = this.ground.value + (ground - this.ground.value) * (dt > 0 ? Math.min(1, dt * 6) : 1);
    if (Math.abs(this.ground.value - ground) > 12) this.ground.value = ground;
    this.geometry.instanceCount = this.total;
    this.mesh.visible = near && amount.x + amount.y + amount.z + amount.w > 0.02;
  }
}
