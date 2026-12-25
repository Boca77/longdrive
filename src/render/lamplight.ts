/** Light after dark: pools under the lamps, halos round every bulb, and their streaks on wet roads. */
import {
  DoubleSide,
  AdditiveBlending,
  DataTexture,
  DynamicDrawUsage,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Matrix4,
  Mesh,
  PlaneGeometry,
  RGBAFormat,
  ShaderMaterial,
  Vector3,
} from 'three';
import { type Vehicle, type VehicleKind, WRECKED } from '../life/traffic';
import { airfieldToWorld, fieldLamps } from '../world/airfield';
import { MAP, MAP_D, MAP_W } from '../world/nature';
import { TALL_LAMP } from '../world/scatter';
import type { World } from '../world/world';
import { AIR } from './light';
import { LAMP_RISE } from './openAir';
import { vehicleMatrix } from './props/vehicles';

type Rgb = readonly [number, number, number];

export interface Bulb {
  x: number;
  y: number;
  z: number;
  /** Height above the ground. */
  up: number;
  size: number;
  color: Rgb;
}

export const WARM: Rgb = [1, 0.62, 0.28];
export const PALE: Rgb = [1, 0.84, 0.6];
const RED: Rgb = [1, 0.09, 0.05];

/** Light on the ground round the foot of a lamp. */
export interface Pool {
  x: number;
  z: number;
  y: number;
  r: number;
  /** Up on a bridge, with room for others below. */
  raised: boolean;
}

/** Every lamp that stands still. */
export interface Lamps {
  bulbs: Bulb[];
  /** Those in the streets come first, in the order of their bulbs. */
  pools: Pool[];
}

function lampsIn(world: World): Lamps {
  const out: Bulb[] = [];
  const pools: Pool[] = [];
  const raised = (x: number, y: number, z: number): boolean => y - world.terrain.height(x, z) > 3;
  for (const l of world.scatter.lamps) {
    const reach = l.tall ? TALL_LAMP.reach : 1.04;
    const up = l.tall ? TALL_LAMP.height : 4.05;
    const x = l.x + Math.cos(l.angle) * reach;
    const z = l.z + Math.sin(l.angle) * reach;
    out.push({ x, y: l.y + up, z, up, size: l.tall ? 2.6 : 2.1, color: l.tall ? PALE : WARM });
    pools.push({ x, z, y: l.y, r: l.tall ? 18 : 13, raised: raised(l.x, l.y, l.z) });
  }
  for (const m of world.dressing.masts) {
    for (const s of [-1, 1]) {
      const x = m.x - Math.sin(m.angle) * 2.9 * s;
      const z = m.z + Math.cos(m.angle) * 2.9 * s;
      out.push({ x, y: m.y + 11.5, z, up: 11.5, size: 3, color: PALE });
    }
    pools.push({ x: m.x, z: m.z, y: m.y, r: 25, raised: raised(m.x, m.y, m.z) });
  }
  // In the ground at the airfield.
  const marks = { edge: PALE, end: RED, taxiway: [0.35, 0.6, 1] } as const;
  for (const l of fieldLamps()) {
    const p = airfieldToWorld(l.x, l.z);
    const y = world.terrain.height(p.x, p.z) + 0.3;
    out.push({ ...p, y, up: 0.3, size: 1.9, color: marks[l.marks] });
  }
  // The lighthouse, see seascape.ts.
  out.push({ x: -250, y: 23.8, z: 640, up: 23.8, size: 11, color: PALE });
  return { bulbs: out, pools };
}

/** The stretch of land that the light on the ground is known for. */
export interface Sheet {
  x0: number;
  z0: number;
  w: number;
  d: number;
  across: number;
  down: number;
  floor: number;
}

/** About 2.8 m to a texel. */
const WHOLE: Sheet = { x0: MAP.x0, z0: MAP.z0, w: MAP_W, d: MAP_D, across: 1856, down: 1024, floor: -10 };

/** Adds the light of one lamp to the map of them all, or takes it out again. */
function shine(data: Uint8Array, on: Sheet, pool: Pool, sign: 1 | -1, nearest?: Float32Array): void {
  const { x, z, y, r, raised } = pool;
  const { x0, z0, across, down } = on;
  const cx = on.w / across;
  const cz = on.d / down;
  // The height reaches a little further than the light, so that it is right up to the edge.
  const reach = r + cx * 2;
  const i1 = Math.min(across - 1, Math.ceil((x + reach - x0) / cx));
  const j1 = Math.min(down - 1, Math.ceil((z + reach - z0) / cz));
  for (let j = Math.max(0, Math.floor((z - reach - z0) / cz)); j <= j1; j++) {
    for (let i = Math.max(0, Math.floor((x - reach - x0) / cx)); i <= i1; i++) {
      const d = Math.hypot((i + 0.5) * cx + x0 - x, (j + 0.5) * cz + z0 - z);
      if (d > reach) continue;
      const k = (j * across + i) * 2 + (raised ? 1 : 0);
      const t = Math.max(0, 1 - (d / r) ** 2);
      const more = t * t * (r > 14 ? 140 : 215);
      data[k * 2] = Math.max(0, Math.min(255, data[k * 2]! + sign * more));
      if (!nearest || d >= nearest[k]!) continue;
      nearest[k] = d;
      data[k * 2 + 1] = Math.max(0, Math.min(255, ((y - on.floor) / LAMP_RISE) * 255));
    }
  }
}

/**
 * Lamplight on the ground, seen from above: strength in red, height of that ground in green. The same
 * for what is up on bridges in blue and alpha, as one road may well be lit right above another.
 */
export function lampMap(pools: readonly Pool[], on = WHOLE): DataTexture {
  const data = new Uint8Array(on.across * on.down * 4);
  const nearest = new Float32Array(on.across * on.down * 2).fill(Infinity);
  for (const pool of pools) shine(data, on, pool, 1, nearest);
  const t = new DataTexture(data, on.across, on.down, RGBAFormat);
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

const FRAGMENT = /* glsl */ `
varying vec2 vP;
varying vec3 vColor;
void main() {
  float r = length(vP);
  if (r > 1.0) discard;
  float soft = (1.0 - r) * (1.0 - r);
  gl_FragColor = vec4(vColor * (soft * 0.42 + CORE * pow(1.0 - r, 14.0) * 1.6), 1.0);
}`;

/** One set of lights, each drawn as a halo that faces the eye and a streak on the wet ground. */
class Halos {
  readonly group = new Group();
  private readonly at: InstancedBufferAttribute;
  private readonly look: InstancedBufferAttribute;
  private readonly geometry = new InstancedBufferGeometry();
  private readonly halos: Mesh;
  private readonly streaks: Mesh;
  private count = 0;

  constructor(readonly most: number) {
    const quad = new PlaneGeometry(2, 2);
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    this.geometry.setIndex(quad.getIndex());
    // Place and height above the ground; colour and size.
    this.at = new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(DynamicDrawUsage);
    this.look = new InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(DynamicDrawUsage);
    this.geometry.setAttribute('aAt', this.at);
    this.geometry.setAttribute('aLook', this.look);
    const make = (core: string, place: string): Mesh => {
      const material = new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
        uniforms: { uLamps: AIR.uLamps, uWet: AIR.uWet, uHaze: AIR.uHaze },
        vertexShader: /* glsl */ `
          attribute vec4 aAt;
          attribute vec4 aLook;
          uniform float uLamps;
          uniform float uWet;
          uniform float uHaze;
          varying vec2 vP;
          varying vec3 vColor;
          void main() {
            vP = position.xy;
            float away = distance(cameraPosition, aAt.xyz);
            float seen = exp(-away * 0.0011 * uHaze) * uLamps * step(0.001, aLook.a);
            vColor = aLook.rgb * seen;
            ${place}
            if (seen < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          }`,
        fragmentShader: `#define CORE ${core}\n${FRAGMENT}`,
      });
      const mesh = new Mesh(this.geometry, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = 1990;
      this.group.add(mesh);
      return mesh;
    };
    this.halos = make(
      '1.0',
      /* glsl */ `
            // Not right in front of the lens, as with a car close behind.
            vColor *= smoothstep(1.5, 3.6, away);
            vec4 v = viewMatrix * vec4(aAt.xyz, 1.0);
            // Thick air carries the light further. Kept from shrinking to nothing far off.
            float size = aLook.a * (1.0 + 0.09 * min(uHaze, 12.0)) * (1.0 + away * 0.0035);
            // A little nearer than the bulb, so that its own glass does not cut into it.
            v.xyz *= 1.0 - min(0.4 / max(away, 0.5), 0.5);
            v.xy += position.xy * size * 0.5;
            gl_Position = projectionMatrix * v;`,
    );
    this.streaks = make(
      '0.0',
      /* glsl */ `
            // Where the road mirrors the lamp, drawn out towards the eye.
            float ground = aAt.y - aAt.w + 0.05;
            float eye = max(cameraPosition.y - ground, 0.3);
            vec2 to = cameraPosition.xz - aAt.xz;
            vec2 foot = aAt.xz + to * (aAt.w / (aAt.w + eye));
            float off = distance(foot, cameraPosition.xz);
            vec2 along = normalize(to + 0.0001);
            vec2 p = foot + along * position.y * min(1.2 + away * 0.2, off * 0.5)
                   + vec2(-along.y, along.x) * position.x * (0.13 + away * 0.009);
            vColor *= uWet * 2.6 * smoothstep(0.3, 0.9, cameraPosition.y - ground) * smoothstep(5.0, 11.0, off) * smoothstep(150.0, 90.0, away);
            gl_Position = projectionMatrix * viewMatrix * vec4(p.x, ground, p.y, 1.0);
            gl_Position.z -= 0.0004 * gl_Position.w;`,
    );
  }

  /** Puts out the light added at a place in the list. */
  douse(i: number): void {
    this.look.array[i * 4 + 3] = 0;
    this.look.needsUpdate = true;
  }

  begin(): void {
    this.count = 0;
  }

  add(x: number, y: number, z: number, up: number, color: Rgb, strength: number, size: number): void {
    if (this.count >= this.most) return;
    const i = this.count++ * 4;
    this.at.array.set([x, y, z, up], i);
    this.look.array.set([color[0] * strength, color[1] * strength, color[2] * strength, size], i);
  }

  end(): void {
    this.geometry.instanceCount = this.count;
    this.at.needsUpdate = this.look.needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
    for (const m of [this.halos, this.streaks]) (m.material as ShaderMaterial).dispose();
  }

  show(): void {
    this.halos.visible = this.count > 0;
    this.streaks.visible = this.count > 0 && AIR.uWet.value > 0;
  }
}

/** Half the distance between the lamps of a vehicle, their height, and where it starts and ends. */
const LAMPS: Partial<Record<VehicleKind, { side: number; front: number; back: number; y: number }>> = {};
function lampsOf(v: Vehicle): { side: number; front: number; back: number; y: number } {
  return (LAMPS[v.kind] ??= {
    side: v.spec.width < 1 ? 0 : v.spec.width * 0.33,
    front: v.spec.length * 0.48,
    back: -v.spec.length * 0.48,
    y: v.spec.width < 1 ? 0.72 : v.spec.big ? 0.95 : 0.66,
  });
}

export interface LitCar {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  /** Brake lamps on. */
  braking: boolean;
  /** Where its lamps are, up from the body's origin. */
  glow: { front: number; back: number; low: number; high: number; side: number };
}

export class Lamplight {
  readonly group = new Group();
  private fixed!: Halos;
  private readonly moving = new Halos(200);
  private readonly m = new Matrix4();
  private readonly p = new Vector3();

  private lamps!: Lamps;
  private sheet!: Sheet;
  private map!: DataTexture;
  /** The light on the ground as it was before any lamp went out. */
  private whole: Uint8Array | null = null;

  constructor(world: World, lamps = lampsIn(world), sheet = WHOLE) {
    this.group.add(this.moving.group);
    this.lay(lamps, sheet);
  }

  /** Puts up another lot of lamps in place of those there are. */
  lay(lamps: Lamps, sheet: Sheet): void {
    Object.assign(this, { lamps, sheet });
    this.whole = null;
    this.map?.dispose();
    this.map = lampMap(lamps.pools, sheet);
    AIR.uLampMap.value = this.map;
    AIR.uLampBox.value.set(sheet.x0, sheet.z0, sheet.w, sheet.d);
    AIR.uLampFloor.value = sheet.floor;
    if (!this.fixed || this.fixed.most < lamps.bulbs.length) {
      if (this.fixed) {
        this.group.remove(this.fixed.group);
        this.fixed.dispose();
      }
      this.fixed = new Halos(lamps.bulbs.length);
      this.group.add(this.fixed.group);
    }
    this.light();
  }

  private light(): void {
    this.fixed.begin();
    for (const b of this.lamps.bulbs) this.fixed.add(b.x, b.y, b.z, b.up, b.color, 1, b.size);
    this.fixed.end();
  }

  /** Puts out one of the lamps in the streets. */
  douse(lamp: number): void {
    const data = this.map.image.data as Uint8Array;
    this.whole ??= data.slice();
    this.fixed.douse(lamp);
    shine(data, this.sheet, this.lamps.pools[lamp]!, -1);
    this.map.needsUpdate = true;
  }

  restore(): void {
    if (!this.whole) return;
    (this.map.image.data as Uint8Array).set(this.whole);
    this.whole = null;
    this.map.needsUpdate = true;
    this.light();
  }

  /** The four lamps of a car. */
  private glow(car: LitCar): void {
    const { moving } = this;
    const c = Math.cos(car.yaw);
    const s = Math.sin(car.yaw);
    const slope = Math.sin(car.pitch);
    const { front, back, low, high } = car.glow;
    for (const side of [-car.glow.side, car.glow.side]) {
      const x = car.x + c * front - s * side;
      const z = car.z + s * front + c * side;
      moving.add(x, car.y + low + slope * front, z, 0.6, PALE, 0.55, 1.1);
      const bx = car.x - c * back - s * side;
      const bz = car.z - s * back + c * side;
      moving.add(bx, car.y + high - slope * back, bz, 0.62, RED, car.braking ? 1.1 : 0.32, 1.1);
    }
  }

  /** `reach` is how far the lights of traffic carry. */
  update(
    car: LitCar,
    vehicles: readonly Vehicle[],
    eye: { x: number; z: number },
    reach: number,
    racers: readonly LitCar[] = [],
    dark = false,
  ): void {
    const on = AIR.uLamps.value > 0.02;
    this.group.visible = on;
    if (!on) return;
    const { moving } = this;
    moving.begin();
    for (const r of racers) if (Math.hypot(r.x - eye.x, r.z - eye.z) < reach) this.glow(r);
    if (!dark) this.glow(car);
    const c = Math.cos(car.yaw);
    const s = Math.sin(car.yaw);
    const slope = Math.sin(car.pitch);
    const { front } = car.glow;
    // A burnt-out one lights up nothing but the inside of the earth.
    const y = dark ? -999 : car.y + 0.12 + slope * front;
    AIR.uBeamAt.value.set(car.x + c * front, y, car.z + s * front);
    AIR.uBeamDir.value.set(c, slope - 0.02, s).normalize();
    for (const v of vehicles) {
      const d = Math.hypot(v.x - eye.x, v.z - eye.z);
      if (d > reach || v.harm > WRECKED) continue;
      const l = lampsOf(v);
      vehicleMatrix(v, this.m);
      const bright = 1 - (d / reach) ** 3;
      for (const side of l.side ? [-l.side, l.side] : [0]) {
        this.p.set(l.front + 0.1, l.y, side).applyMatrix4(this.m);
        moving.add(this.p.x, this.p.y, this.p.z, l.y, PALE, 0.8 * bright, 1.3);
        this.p.set(l.back - 0.1, l.y, side).applyMatrix4(this.m);
        moving.add(this.p.x, this.p.y, this.p.z, l.y, RED, (v.braking ? 1.1 : 0.4) * bright, 1);
      }
    }
    moving.end();
    moving.show();
    this.fixed.show();
  }
}
