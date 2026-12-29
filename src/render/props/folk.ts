/** Little jointed people: walking, sitting, riding, waving, lying in the sun. */
import { type BufferGeometry, Color, Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { clamp, lerp } from '../../core/math';
import type { Outfit, Person } from '../../life/people';
import { bar, ellipsoid, lathe, sheet, steps, torus } from '../curves';
import { GeoBuilder, type Rgb, rgb, shade, type P3 } from '../geo';
import { surfaceMaterial } from '../materials';

const WHITE: Rgb = [1, 1, 1];

export const HIP = 0.84;
const THIGH = 0.41;
const SHIN = 0.4;
const SHOULDER = 0.5;
const NECK = 0.55;

/** Oval tube following a list of [height, half width, half depth, forward shift]. */
function tube(
  g: GeoBuilder,
  rings: readonly (readonly [number, number, number, number?])[],
  color: Rgb,
  sides = 12,
): void {
  sheet(
    g,
    rings.length,
    sides + 1,
    (i, j) => {
      const [y, w, d, x = 0] = rings[i]!;
      const a = (j / sides) * Math.PI * 2;
      const up = rings[Math.min(rings.length - 1, i + 1)]!;
      const down = rings[Math.max(0, i - 1)]!;
      const slope = -(up[1] - down[1]) / (up[0] - down[0] || 1);
      return {
        p: [x + Math.cos(a) * d, y, Math.sin(a) * w],
        n: [Math.cos(a) * w, slope * w * 0.9, Math.sin(a) * d],
      };
    },
    color,
  );
}

const PARTS = {
  head(g: GeoBuilder): void {
    tube(
      g,
      [
        [-0.06, 0.055, 0.052],
        [0.07, 0.048, 0.046, 0.008],
      ],
      shade(WHITE, 0.92),
      8,
    );
    ellipsoid(g, [0.012, 0.165, 0], [0.118, 0.135, 0.108], WHITE, 14, 10);
    ellipsoid(g, [0.132, 0.15, 0], [0.024, 0.022, 0.018], shade(WHITE, 0.94), 6, 5);
    for (const z of [-1, 1]) {
      ellipsoid(g, [0.012, 0.16, z * 0.11], [0.02, 0.03, 0.014], shade(WHITE, 0.9), 6, 4);
      ellipsoid(g, [0.117, 0.185, z * 0.042], [0.0085, 0.0085, 0.013], [0.05, 0.035, 0.035], 6, 4);
    }
  },
  /** Short back and sides. */
  hair0(g: GeoBuilder): void {
    ellipsoid(g, [-0.012, 0.196, 0], [0.126, 0.125, 0.12], WHITE, 14, 8, 0, Math.PI * 0.56);
    ellipsoid(g, [-0.045, 0.15, 0], [0.09, 0.1, 0.108], WHITE, 12, 8);
  },
  /** Shoulder length. */
  hair1(g: GeoBuilder): void {
    ellipsoid(g, [-0.014, 0.2, 0], [0.132, 0.125, 0.126], WHITE, 14, 8, 0, Math.PI * 0.56);
    ellipsoid(g, [-0.06, 0.09, 0], [0.085, 0.17, 0.122], WHITE, 14, 9);
  },
  /** In a bun. */
  hair2(g: GeoBuilder): void {
    ellipsoid(g, [-0.012, 0.2, 0], [0.13, 0.122, 0.122], WHITE, 14, 8, 0, Math.PI * 0.56);
    ellipsoid(g, [-0.045, 0.16, 0], [0.09, 0.09, 0.108], WHITE, 12, 8);
    ellipsoid(g, [-0.13, 0.28, 0], [0.06, 0.06, 0.062], WHITE, 10, 7);
  },
  /** Straw hat. */
  hair3(g: GeoBuilder): void {
    lathe(
      g,
      [0.005, 0.215, 0],
      [0, 1, 0],
      [
        [0.235, -0.02],
        [0.235, -0.008],
        [0.135, 0.015],
        [0.128, 0.03],
        [0.118, 0.105],
        [0.07, 0.125],
        [0, 0.118],
      ],
      18,
      WHITE,
    );
    lathe(
      g,
      [0.005, 0.215, 0],
      [0, 1, 0],
      [
        [0.133, 0.018],
        [0.13, 0.05],
      ],
      18,
      [0.42, 0.13, 0.1],
    );
    ellipsoid(g, [-0.045, 0.13, 0], [0.085, 0.09, 0.106], [0.16, 0.09, 0.07], 10, 7);
  },
  /** Flat cap or helmet. */
  hair4(g: GeoBuilder): void {
    ellipsoid(g, [0.0, 0.2, 0], [0.142, 0.115, 0.13], WHITE, 14, 8, 0, Math.PI * 0.54);
    ellipsoid(g, [0.11, 0.21, 0], [0.085, 0.018, 0.088], shade(WHITE, 0.85), 12, 5);
    ellipsoid(g, [-0.045, 0.145, 0], [0.085, 0.08, 0.106], [0.16, 0.09, 0.07], 10, 7);
  },
  torso(g: GeoBuilder): void {
    tube(
      g,
      [
        [-0.09, 0.03, 0.03],
        [-0.07, 0.135, 0.1],
        [0.02, 0.155, 0.112],
        [0.16, 0.142, 0.1, 0.006],
        [0.3, 0.168, 0.112, 0.012],
        [0.42, 0.185, 0.108, 0.004],
        [0.5, 0.165, 0.085, -0.004],
        [0.55, 0.075, 0.06, -0.002],
        [0.565, 0.045, 0.045],
      ],
      WHITE,
      14,
    );
  },
  /** The skirt of somebody sitting down, along the thighs and over the knees. */
  lap(g: GeoBuilder): void {
    sheet(
      g,
      9,
      15,
      (i, j) => {
        const t = i / 8;
        const a = (j / 14 - 0.5) * Math.PI * 1.5;
        const over = Math.max(0, t - 0.75) * 4;
        const w = 0.16 + 0.05 * t + 0.012 * Math.sin(j * 1.9) * t;
        return {
          p: [
            -0.13 + 0.62 * Math.min(t, 0.82) + 0.05 * over,
            0.085 * Math.cos(a) - 0.2 * over,
            Math.sin(a) * w,
          ],
          n: [over, Math.cos(a) * (1 - 0.7 * over), Math.sin(a)],
        };
      },
      WHITE,
    );
  },
  skirt(g: GeoBuilder): void {
    const folds = 9;
    sheet(
      g,
      6,
      37,
      (i, j) => {
        const t = i / 5;
        const a = (j / 36) * Math.PI * 2;
        const r = lerp(0.145, 0.27, t ** 0.85) * (1 + 0.06 * t * Math.cos(a * folds));
        return {
          p: [Math.cos(a) * r * 0.88, 0.1 - t * 0.52, Math.sin(a) * r],
          n: [Math.cos(a), 0.25 - 0.1 * Math.sin(a * folds), Math.sin(a)],
        };
      },
      WHITE,
    );
  },
  arm(g: GeoBuilder): void {
    bar(
      g,
      [
        [0, -0.02, 0],
        [0.004, -0.24, 0],
        [0.045, -0.45, 0],
      ],
      (t) => 0.042 - 0.012 * t,
      WHITE,
      8,
    );
    ellipsoid(g, [0.056, -0.5, 0], [0.034, 0.052, 0.024], WHITE, 8, 6);
  },
  sleeve(g: GeoBuilder): void {
    bar(
      g,
      [
        [0, 0.01, 0],
        [0.002, -0.17, 0],
      ],
      (t) => 0.06 - 0.006 * t,
      WHITE,
      9,
    );
    ellipsoid(g, [0, 0.008, 0], [0.06, 0.05, 0.058], WHITE, 9, 6);
  },
  thigh(g: GeoBuilder): void {
    bar(
      g,
      [
        [0, 0.03, 0],
        [0.008, -0.2, 0],
        [0, -THIGH, 0],
      ],
      (t) => 0.083 - 0.024 * t,
      WHITE,
      9,
    );
    ellipsoid(g, [0, -THIGH, 0], [0.06, 0.06, 0.057], WHITE, 8, 6);
  },
  shin(g: GeoBuilder): void {
    bar(
      g,
      [
        [0, 0, 0],
        [-0.008, -0.16, 0],
        [0, -SHIN + 0.05, 0],
      ],
      (t) => 0.056 - 0.016 * t,
      WHITE,
      8,
    );
  },
  shoe(g: GeoBuilder): void {
    ellipsoid(g, [0.045, -SHIN + 0.012, 0], [0.12, 0.05, 0.05], WHITE, 10, 7);
  },
  /** A shopping bag, a fishing rod and a ball: things to hold or kick. */
  bag(g: GeoBuilder): void {
    lathe(
      g,
      [0.05, -0.82, 0],
      [0, 1, 0],
      [
        [0, 0],
        [0.1, 0.005],
        [0.13, 0.13],
        [0.14, 0.2],
        [0.12, 0.2],
      ],
      12,
      rgb(0xd9b070),
    );
    torus(g, [0.05, -0.6, 0], [0, 0, 1], 0.09, 0.01, rgb(0xb98a52), 12, 4);
    ellipsoid(g, [0.08, -0.6, 0.03], [0.07, 0.07, 0.06], rgb(0x7fa04a), 8, 6);
    ellipsoid(g, [0.0, -0.61, -0.03], [0.05, 0.05, 0.05], rgb(0xd9553c), 8, 6);
  },
  rod(g: GeoBuilder): void {
    bar(
      g,
      [
        [-0.1, -0.56, 0],
        [0.9, 0.2, 0],
        [2.1, 0.75, 0],
      ],
      (t) => 0.014 - 0.01 * t,
      rgb(0x9a6b48),
      5,
    );
  },
  guitar(g: GeoBuilder): void {
    // Held across the body: strings facing out, the neck up to the left hand.
    const wood = rgb(0xc98a4a);
    const c: P3 = [0.17, 0.12, 0.06];
    const along = (k: number, up: number): P3 => [c[0], c[1] - k * 0.32 + up, c[2] + k * 0.95];
    ellipsoid(g, along(0.13, 0), [0.045, 0.16, 0.16], wood, 12, 6);
    ellipsoid(g, along(-0.08, 0), [0.045, 0.125, 0.125], wood, 12, 6);
    ellipsoid(g, [c[0] + 0.036, c[1], c[2]], [0.014, 0.045, 0.045], rgb(0x4a3230), 8, 4);
    bar(g, [along(-0.1, 0), along(-0.72, 0)], 0.022, rgb(0x6b4332), 5);
    ellipsoid(g, along(-0.76, 0), [0.018, 0.04, 0.06], rgb(0x4a3230), 6, 4);
  },
  rake(g: GeoBuilder): void {
    bar(
      g,
      [
        [0.02, 0.2, 0],
        [0.14, -1.0, 0],
      ],
      0.014,
      rgb(0xb98a5c),
      5,
    );
    bar(
      g,
      [
        [0.14, -1.0, -0.2],
        [0.14, -1.0, 0.2],
      ],
      0.016,
      rgb(0x8d8488),
      4,
    );
    for (const z of steps(-0.18, 0.18, 6)) {
      bar(
        g,
        [
          [0.14, -1.0, z],
          [0.19, -1.09, z],
        ],
        0.007,
        rgb(0x8d8488),
        3,
      );
    }
  },
} as const;
export type FolkPart = keyof typeof PARTS;
export const FOLK_PARTS = Object.keys(PARTS) as FolkPart[];

export function folkGeometry(part: FolkPart): BufferGeometry {
  const g = new GeoBuilder();
  PARTS[part](g);
  return g.build();
}

/** Joint angles in radians; forward is positive for hips and shoulders. */
export interface Stance {
  /** Height of the hips. */
  hip: number;
  /** Lean of the trunk, and of the whole body when lying. */
  lean: number;
  legs: [number, number];
  knees: [number, number];
  arms: [number, number];
  /** Arms out to the side. */
  spread: [number, number];
  look: number;
  nod: number;
  bob: number;
}

const stance = (): Stance => ({
  hip: HIP,
  lean: 0,
  legs: [0, 0],
  knees: [0, 0],
  arms: [0, 0],
  spread: [0.12, 0.12],
  look: 0,
  nod: 0,
  bob: 0,
});

/** Works out how somebody holds themselves from what they are up to. */
export function strike(p: Person, time: number, s: Stance): Stance {
  s.hip = HIP;
  s.lean = s.nod = s.bob = 0;
  s.look = p.glance;
  s.legs[0] = s.legs[1] = s.knees[0] = s.knees[1] = 0;
  s.arms[0] = s.arms[1] = 0;
  s.spread[0] = s.spread[1] = 0.12;
  const t = time + p.phase;
  const act = p.up ? 'stand' : p.act;
  const set = (a: [number, number], l: number, r: number): void => {
    a[0] = l;
    a[1] = r;
  };
  if (p.gait > 0.12) {
    // Stride and arm swing grow with speed.
    const run = clamp((p.gait - 1.8) / 2, 0, 1);
    const w = p.stride;
    const reach = 0.24 + 0.17 * Math.min(p.gait, 1.8) + 0.3 * run;
    const a = Math.sin(w);
    set(s.legs, a * reach, -a * reach);
    set(
      s.knees,
      (0.12 + 0.5 * reach + run * 0.7) * Math.max(0, Math.cos(w)) + 0.05,
      (0.12 + 0.5 * reach + run * 0.7) * Math.max(0, -Math.cos(w)) + 0.05,
    );
    set(s.arms, -a * reach * 0.95 + run * 0.5, a * reach * 0.95 + run * 0.5);
    s.lean = 0.03 + run * 0.2;
    s.bob = Math.abs(Math.cos(w)) * 0.03 * (1 + run) - reach * 0.05;
  } else if (act === 'sit' || act === 'fish') {
    s.hip = p.seat;
    set(s.legs, 1.5, 1.42);
    set(s.knees, 1.4, 1.2 + 0.15 * Math.sin(p.phase));
    const sip = Math.max(0, Math.sin(t * 0.37)) ** 10;
    set(s.arms, 0.65, act === 'fish' ? 0.9 : 0.6 + sip * 1.5);
    s.lean = act === 'fish' ? 0.1 : -0.06;
    s.look += Math.sin(t * 0.31) * 0.4;
  } else if (act === 'lie') {
    s.hip = p.seat;
    s.lean = -0.95;
    set(s.legs, 1.5, 1.5);
    set(s.knees, 0.05, p.phase % 2 > 1 ? 0.9 : 0.1);
    if (p.phase % 2 > 1) s.legs[1] = 2.05;
    set(s.arms, 0.1, 0.4);
    s.nod = 0.35;
  } else if (act === 'swim') {
    s.hip = -0.42;
    s.lean = 0.2;
    set(s.arms, 1.3 + Math.sin(t * 1.4) * 0.5, 1.3 - Math.sin(t * 1.4) * 0.5);
    set(s.spread, 0.7, 0.7);
    s.bob = Math.sin(t * 1.1) * 0.05;
  } else if (act === 'play') {
    // One hand along the neck, the other on the strings, and a foot keeping time.
    set(s.legs, 0.04, -0.03);
    set(s.arms, 0.95 + 0.06 * Math.sin(t * 1.9), 0.62 + 0.13 * Math.sin(t * 8.4));
    set(s.spread, 0.55 + 0.12 * Math.sin(t * 1.1), -0.12);
    s.knees[1] = 0.12 + 0.1 * Math.max(0, Math.sin(t * 8.4));
    s.legs[1] = s.knees[1] * 0.6;
    s.lean = 0.03 + 0.04 * Math.sin(t * 2.1);
    s.nod = -0.12 + 0.07 * Math.sin(t * 4.2);
    s.bob = 0.012 * Math.sin(t * 4.2);
  } else if (act === 'dance') {
    const k = Math.sin(t * 4.2);
    set(s.legs, 0.28 * k, -0.28 * k);
    set(s.knees, 0.1 + 0.3 * Math.max(0, k), 0.1 + 0.3 * Math.max(0, -k));
    set(s.arms, 1.25 + 0.15 * k, 1.05 - 0.15 * k);
    set(s.spread, 0.3, 0.2);
    s.lean = 0.02;
    s.bob = 0.05 * Math.abs(Math.cos(t * 4.2));
  } else if (act === 'work') {
    const k = Math.sin(t * 2.1);
    s.lean = 0.42 + 0.1 * k;
    set(s.legs, -0.1, 0.25);
    set(s.knees, 0.12, 0.18);
    set(s.arms, 0.95 + 0.25 * k, 0.8 + 0.25 * k);
    set(s.spread, -0.1, 0.05);
    s.nod = -0.2;
  } else {
    // Standing about: weight on one leg, a hand moving with the talk.
    const talk = Math.max(0, Math.sin(t * 0.7)) * Math.sin(t * 3.1);
    set(s.legs, 0.03, -0.05);
    set(s.arms, 0.1 + 0.05 * Math.sin(t * 0.8), 0.25 + 0.4 * Math.max(0, talk));
    s.look += Math.sin(t * 0.43) * 0.35;
    s.bob = Math.sin(t * 1.2) * 0.004;
  }
  if (p.cheer > 0) {
    // Both arms up and bouncing.
    const k = Math.min(1, p.cheer * 2);
    set(
      s.arms,
      lerp(s.arms[0], 2.7 + 0.25 * Math.sin(t * 9), k),
      lerp(s.arms[1], 2.7 - 0.25 * Math.sin(t * 9), k),
    );
    set(s.spread, 0.35, 0.35);
    if (act === 'stand') s.bob += Math.abs(Math.sin(t * 7)) * 0.14 * k;
  } else if (p.wave > 0 && act !== 'swim') {
    const k = Math.min(1, p.wave * 3);
    s.arms[1] = lerp(s.arms[1], 2.75, k);
    s.spread[1] = lerp(s.spread[1], 0.3 + 0.35 * Math.sin(t * 8), k);
  }
  return s;
}

const UP = new Vector3(0, 1, 0);
const AHEAD = new Vector3(1, 0, 0);
/** Eight heads to a grown body, near enough. */
const HEAD_SIZE = new Vector3(0.88, 0.9, 0.88);
const ACROSS = new Vector3(0, 0, 1);
const LIMIT = 150;

export class FolkModels {
  readonly group = new Group();
  private readonly meshes = new Map<FolkPart, InstancedMesh>();
  private readonly base = new Matrix4();
  private readonly trunk = new Matrix4();
  private readonly joint = new Matrix4();
  private readonly tip = new Matrix4();
  private readonly q = new Quaternion();
  private readonly r = new Quaternion();
  private readonly p = new Vector3();
  private readonly s = new Vector3();
  private readonly one = new Vector3(1, 1, 1);
  private readonly color = new Color();
  private readonly stance = stance();

  constructor() {
    const material = surfaceMaterial({ mottle: 0.03 });
    for (const part of FOLK_PARTS) {
      const paired = ['arm', 'sleeve', 'thigh', 'shin', 'shoe'].includes(part);
      const mesh = new InstancedMesh(folkGeometry(part), material, paired ? LIMIT * 2 : LIMIT);
      mesh.setColorAt(0, new Color(1, 1, 1));
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      this.meshes.set(part, mesh);
      this.group.add(mesh);
    }
  }

  begin(): void {
    for (const m of this.meshes.values()) m.count = 0;
  }

  end(): void {
    for (const m of this.meshes.values()) {
      m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = m.instanceColor!.needsUpdate = m.visible;
    }
  }

  private put(part: FolkPart, m: Matrix4, color: number): void {
    const mesh = this.meshes.get(part)!;
    if (mesh.count >= mesh.instanceMatrix.count) return;
    mesh.setMatrixAt(mesh.count, m);
    mesh.setColorAt(mesh.count++, this.color.setHex(color));
  }

  draw(p: Person, time: number): void {
    const k = p.outfit.scale;
    // Dancers turn about each other.
    const spin = p.act === 'dance' && !p.up ? time * 0.9 : 0;
    // `yaw` points at the partner, who is 0.36 m beyond the middle between them.
    const dx = spin ? 0.36 * (Math.cos(p.yaw) - Math.cos(p.yaw + spin)) : 0;
    const dz = spin ? 0.36 * (Math.sin(p.yaw) - Math.sin(p.yaw + spin)) : 0;
    this.q.setFromAxisAngle(UP, -p.yaw - spin);
    this.base.compose(this.p.set(p.x + dx, p.y + p.hop, p.z + dz), this.q, this.s.set(k, k, k));
    this.body(this.base, p.outfit, strike(p, time, this.stance), p.carry);
  }

  /** Somebody astride: `base` is the vehicle, with the saddle at `x`, `y`. */
  ride(base: Matrix4, look: Outfit, x: number, y: number, pedal: number | null): void {
    const s = this.stance;
    s.hip = 0;
    s.look = s.nod = s.bob = 0;
    s.lean = pedal === null ? 0.12 : 0.42;
    for (const i of [0, 1] as const) {
      const a = pedal === null ? 0 : pedal + i * Math.PI;
      s.legs[i] = pedal === null ? 1.2 : 0.72 + 0.42 * Math.sin(a);
      s.knees[i] = pedal === null ? 1.25 : 0.95 + 0.42 * Math.sin(a - 0.7);
      s.arms[i] = pedal === null ? 1.05 : 0.95;
      s.spread[i] = 0.16;
    }
    this.base.makeTranslation(x, y, 0).premultiply(base);
    this.body(this.base, look, s, null);
  }

  private hinge(parent: Matrix4, x: number, y: number, z: number, swing: number, spread: number): Matrix4 {
    this.r.setFromAxisAngle(AHEAD, spread);
    this.r.multiply(this.q.setFromAxisAngle(ACROSS, swing));
    this.joint.compose(this.p.set(x, y, z), this.r, this.one);
    return this.joint.premultiply(parent);
  }

  private body(base: Matrix4, look: Outfit, s: Stance, carry: FolkPart | null): void {
    this.r.setFromAxisAngle(ACROSS, -s.lean);
    this.trunk.compose(this.p.set(0, s.hip + s.bob, 0), this.r, this.one).premultiply(base);
    this.put('torso', this.trunk, look.top);
    if (look.skirt) {
      // Seated, the skirt lies along the thighs.
      const lap = Math.max(0, Math.min(s.legs[0], s.legs[1])) * 0.62;
      this.r.setFromAxisAngle(ACROSS, lap > 0.55 ? lap / 0.62 - Math.PI / 2 : lap);
      this.joint.compose(this.p.set(0, s.hip + s.bob, 0), this.r, this.one).premultiply(base);
      this.put(lap > 0.55 ? 'lap' : 'skirt', this.joint, look.bottom);
    }
    this.r.setFromAxisAngle(UP, -s.look);
    this.r.multiply(this.q.setFromAxisAngle(ACROSS, s.nod + s.lean * 0.7));
    this.joint.compose(this.p.set(0.005, NECK, 0), this.r, HEAD_SIZE).premultiply(this.trunk);
    this.put('head', this.joint, look.skin);
    this.put(`hair${look.style}` as FolkPart, this.joint, look.hair);
    for (const i of [0, 1] as const) {
      const side = i ? 1 : -1;
      const arm = this.hinge(this.trunk, 0, SHOULDER - 0.05, side * 0.19, s.arms[i], -side * s.spread[i]);
      this.put('arm', arm, look.skin);
      if (look.sleeves) this.put('sleeve', arm, look.top);
      if (carry && i === 1) this.put(carry, carry === 'guitar' ? this.trunk : arm, 0xffffff);
      const leg = this.hinge(base, 0, s.hip + s.bob, side * 0.082, s.legs[i], -side * 0.03);
      const trousers = look.skirt || look.shorts ? look.skin : look.bottom;
      this.put('thigh', leg, look.shorts && !look.skirt ? look.bottom : trousers);
      this.r.setFromAxisAngle(ACROSS, -s.knees[i]);
      this.tip.compose(this.p.set(0, -THIGH, 0), this.r, this.one).premultiply(leg);
      this.put('shin', this.tip, trousers);
      this.put('shoe', this.tip, look.barefoot ? look.skin : look.shoes);
    }
  }
}
