/** Clods, pebbles, blades of grass, drops: small things that fly off, fall and come to rest. */
import {
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
} from 'three';
import { AIR, LIGHT } from './light';

export const ROOM = 2400;
/** The clock starts over after this long, so that the shader keeps its precision. */
const LAP = 600;

export interface Flight {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  drag: number;
  fall: number;
}

/** When something in flight meets the ground, which rises by `gx` and `gz` a metre from `floor`. */
export function landing(f: Flight, floor: number, gx: number, gz: number): number {
  const above = (t: number): number => {
    const e = (1 - Math.exp(-f.drag * t)) / f.drag;
    return f.y + f.vy * e - (f.fall / f.drag) * (t - e) - floor - (gx * f.vx + gz * f.vz) * e;
  };
  const step = 0.06;
  let before = above(0);
  for (let t = step; t < 3; t += step) {
    const now = above(t);
    if (now <= 0) return Math.max(0, t - step * (before > now ? -now / (before - now) : 0));
    before = now;
  }
  return 3;
}

/**
 * The flight is worked out once, when a piece sets off; the shader does the rest. Only the pieces that
 * are new in a frame are sent to it.
 */
export class Bits {
  readonly mesh: Mesh;
  private readonly from = new InstancedBufferAttribute(new Float32Array(ROOM * 4).fill(-99), 4);
  private readonly speed = new InstancedBufferAttribute(new Float32Array(ROOM * 4), 4);
  private readonly tint = new InstancedBufferAttribute(new Float32Array(ROOM * 4), 4);
  private readonly kind = new InstancedBufferAttribute(new Float32Array(ROOM * 4), 4);
  private readonly clock = { value: 0 };
  private next = 0;
  private fresh = 0;
  private last = -1;

  constructor() {
    const base = new PlaneGeometry(1, 1);
    const g = new InstancedBufferGeometry();
    g.instanceCount = ROOM;
    g.setAttribute('position', base.getAttribute('position'));
    g.setIndex(base.getIndex());
    for (const [name, a] of [
      ['aFrom', this.from],
      ['aSpeed', this.speed],
      ['aTint', this.tint],
      ['aKind', this.kind],
    ] as const) {
      g.setAttribute(name, a.setUsage(DynamicDrawUsage));
    }
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uClock: this.clock, uDay: AIR.uDay, uSunDir: { value: LIGHT.sunDir } },
      vertexShader: /* glsl */ `
        attribute vec4 aFrom;
        attribute vec4 aSpeed;
        attribute vec4 aTint;
        attribute vec4 aKind;
        uniform float uClock;
        uniform vec3 uSunDir;
        varying vec2 vP;
        varying vec3 vTint;
        varying vec2 vSun;
        varying float vShape;
        varying float vLuck;
        void main() {
          float age = uClock - aFrom.w;
          float land = aSpeed.w;
          float shape = floor(aKind.x);
          float luck = fract(aKind.x) * 1.25;
          float gone = (age - land) / aKind.w;
          if (age < 0.0 || gone > 1.0) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            return;
          }
          float t = min(age, land);
          float k = aKind.y;
          float left = exp(-k * t);
          float e = (1.0 - left) / k;
          vec3 p = aFrom.xyz + aSpeed.xyz * e;
          p.y -= aKind.z / k * (t - e);
          float size = aTint.w * smoothstep(1.0, 0.5, gone);
          vP = position.xy * 2.0;
          vTint = aTint.rgb;
          vShape = shape;
          vLuck = luck;
          vSun = normalize((viewMatrix * vec4(uSunDir, 0.0)).xy + 0.001);
          vec2 q = position.xy * size * 2.0;
          vec4 v = viewMatrix * vec4(p, 1.0);
          float turn = luck * 6.28 + t * (luck - 0.4) * 16.0;
          if (shape > 1.5) {
            // Drops draw out along their way.
            vec3 w = aSpeed.xyz * left;
            w.y -= aKind.z * e;
            vec2 along = (viewMatrix * vec4(w, 0.0)).xy;
            float pace = length(along);
            along = pace > 0.01 ? along / pace : vec2(0.0, 1.0);
            q.y *= 1.0 + pace * 1.1;
            q = along * q.y + vec2(along.y, -along.x) * q.x;
          } else {
            // Blades show their edge now and then as they tumble.
            if (shape > 0.5) q.y *= 0.2 + 0.18 * sin(turn * 1.7);
            float c = cos(turn);
            float s = sin(turn);
            q = vec2(q.x * c - q.y * s, q.x * s + q.y * c);
            vSun = vec2(vSun.x * c + vSun.y * s, vSun.y * c - vSun.x * s);
          }
          v.xy += q;
          v.xyz *= 1.0 - 0.03 / max(-v.z, 0.5);
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP;
        varying vec3 vTint;
        varying vec2 vSun;
        varying float vShape;
        varying float vLuck;
        uniform vec3 uDay;
        void main() {
          float a = 1.0;
          float light;
          if (vShape < 0.5) {
            // A lump with a few corners, lit on one side.
            float way = atan(vP.y, vP.x);
            float edge = 0.8 + 0.13 * sin(way * 3.0 + vLuck * 20.0) + 0.07 * sin(way * 5.0 + vLuck * 47.0);
            if (length(vP) > edge) discard;
            light = 0.62 + 0.5 * smoothstep(-0.25, 0.45, dot(vP, vSun));
          } else if (vShape < 1.5) {
            if (abs(vP.y) > 0.95 * (1.0 - vP.x * vP.x)) discard;
            light = vP.y > 0.0 ? 1.1 : 0.8;
          } else {
            a = 0.85 * smoothstep(1.0, 0.3, dot(vP, vP));
            light = 1.0 + 0.3 * vP.y;
          }
          gl_FragColor = vec4(vTint * light * uDay, a);
        }`,
    });
    this.mesh = new Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1998;
    this.mesh.visible = false;
  }

  /** `floor` is the ground below it, and `gx` and `gz` how that rises. */
  emit(
    f: Flight,
    shape: number,
    color: readonly [number, number, number],
    size: number,
    linger: number,
    floor: number,
    gx: number,
    gz: number,
  ): void {
    const i = this.next;
    this.next = (i + 1) % ROOM;
    const land = landing(f, floor + size * 0.4, gx, gz);
    this.from.setXYZW(i, f.x, f.y, f.z, this.clock.value);
    this.speed.setXYZW(i, f.vx, f.vy, f.vz, land);
    this.tint.setXYZW(i, color[0], color[1], color[2], size);
    this.kind.setXYZW(i, shape + Math.random() * 0.8, f.drag, f.fall, linger);
    this.fresh = Math.min(ROOM, this.fresh + 1);
    this.last = Math.max(this.last, this.clock.value + land + linger);
  }

  update(dt: number): void {
    this.clock.value += dt;
    if (this.last < this.clock.value) {
      // Nothing left to see.
      if (this.clock.value > LAP) {
        this.clock.value = 0;
        this.last = -1;
        (this.from.array as Float32Array).fill(-99);
        this.fresh = ROOM;
      }
    }
    this.mesh.visible = this.last >= this.clock.value;
    if (!this.fresh) return;
    const start = (this.next - this.fresh + ROOM) % ROOM;
    const first = Math.min(this.fresh, ROOM - start);
    for (const a of [this.from, this.speed, this.tint, this.kind]) {
      a.addUpdateRange(start * 4, first * 4);
      if (first < this.fresh) a.addUpdateRange(0, (this.fresh - first) * 4);
      a.needsUpdate = true;
    }
    this.fresh = 0;
  }
}
