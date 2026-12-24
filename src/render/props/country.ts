/** Boulders, balloons and birds. */
import {
  BufferAttribute,
  type BufferGeometry,
  Color,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  Quaternion,
  Vector3,
} from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, damp, noise2, Rng, TAU } from '../../core/math';
import type { World } from '../../world/world';
import { bar, ellipsoid, lathe, sheet, unit3 } from '../curves';
import { blend, GeoBuilder, rgb, shade } from '../geo';
import { surfaceMaterial } from '../materials';

/** Water-worn rock of about unit radius. */
export function boulderGeometry(shape: number, level: number): BufferGeometry {
  const ico = new IcosahedronGeometry(1, level);
  ico.deleteAttribute('uv');
  ico.deleteAttribute('normal');
  const g = mergeVertices(ico);
  const pos = g.getAttribute('position') as BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const pale = rgb(0xd8bda0);
  const dark = rgb(0x9a8388);
  const moss = rgb(0x93984f);
  const squash = [0.72, 0.95, 0.58][shape]!;
  const stretch = [1.15, 0.9, 1.35][shape]!;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const k =
      1 +
      0.2 * noise2(x * 1.4 + y * 1.1 + shape * 9, z * 1.4 - y * 0.8, 31) +
      0.05 * noise2(x * 4 + y * 3, z * 4 - y * 2, 32);
    pos.setXYZ(i, x * k * stretch, y * k * squash + 0.18, z * k);
    const t = clamp(0.5 + 0.5 * noise2(x * 2.2 + y * 2, z * 2.2, 33), 0, 1);
    const stone = blend(dark, pale, clamp(0.25 + 0.45 * t + 0.35 * y, 0, 1));
    col.set(blend(stone, moss, clamp((y - 0.55) * 1.8, 0, 1) * (t > 0.45 ? 0.55 : 0.15)), i * 3);
  }
  g.setAttribute('color', new BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

const GORES = [
  [0xe2583a, 0xfdf1da, 0xf0a83c],
  [0x3f8a86, 0xfdf1da, 0x7fb7a8],
  [0x55729b, 0xf3d062, 0xfdf1da],
  [0xd9476a, 0xf6b7a0, 0xfdf1da],
].map((g) => g.map(rgb));

function balloonGeometry(tint: number): BufferGeometry {
  const g = new GeoBuilder();
  const colors = GORES[tint]!;
  const gores = 18;
  const profile = [
    [1.15, 0],
    [1.7, 1.1],
    [3.4, 3.6],
    [5.1, 6.4],
    [6.1, 9.2],
    [6.25, 11.4],
    [5.6, 13.9],
    [4.1, 15.8],
    [2.1, 16.9],
    [0, 17.2],
  ] as const;
  // One wedge at a time, each belling out between its seams.
  for (let i = 0; i < gores; i++) {
    const c = colors[i % colors.length]!;
    sheet(
      g,
      profile.length,
      5,
      (r, j) => {
        const a = ((i + j / 4) / gores) * TAU;
        const [q, h] = profile[r]!;
        const puff = 1 + 0.035 * Math.sin((j / 4) * Math.PI);
        const [q0, h0] = profile[Math.max(0, r - 1)]!;
        const [q1, h1] = profile[Math.min(profile.length - 1, r + 1)]!;
        const lean = (j / 4 - 0.5) * 0.35;
        return {
          p: [Math.cos(a) * q * puff, h, Math.sin(a) * q * puff],
          n: unit3([Math.cos(a + lean) * (h1 - h0), q0 - q1, Math.sin(a + lean) * (h1 - h0)]),
        };
      },
      (p) => (p[1] > 8.8 && p[1] < 11.6 ? colors[(i + 1) % colors.length]! : c),
    );
  }
  lathe(
    g,
    [0, -0.1, 0],
    [0, 1, 0],
    [
      [1.0, 0],
      [1.18, 0.05],
      [1.18, 0.25],
    ],
    18,
    shade(colors[0]!, 0.7),
  );
  const wicker = rgb(0xa9764e);
  lathe(
    g,
    [0, -3.6, 0],
    [0, 1, 0],
    [
      [0, 0],
      [0.62, 0],
      [0.72, 0.1],
      [0.78, 1.05],
      [0.86, 1.1],
      [0.86, 1.22],
      [0.74, 1.22],
      [0.7, 0.2],
    ],
    16,
    wicker,
  );
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    bar(
      g,
      [
        [Math.cos(a) * 0.78, -2.4, Math.sin(a) * 0.78],
        [Math.cos(a) * 1.08, 0, Math.sin(a) * 1.08],
      ],
      0.025,
      rgb(0x54495a),
      4,
    );
  }
  for (const x of [-0.25, 0.28]) {
    ellipsoid(g, [x, -2.0, 0], [0.2, 0.4, 0.2], rgb(x < 0 ? 0x55729b : 0xd9543f), 10, 7);
    ellipsoid(g, [x, -1.5, 0], [0.15, 0.17, 0.15], rgb(0xe9b48f), 10, 7);
  }
  return g.build();
}

/** Hot-air balloons, drifting and bobbing. */
export class Balloons {
  readonly group = new Group();
  private readonly items: { mesh: Mesh; x: number; y: number; z: number }[] = [];
  private time = 0;

  constructor(world: World) {
    const material = surfaceMaterial({ mottle: 0.03 });
    for (const b of world.dressing.balloons) {
      const mesh = new Mesh(balloonGeometry(b.tint), material);
      mesh.position.set(b.x, b.y, b.z);
      this.group.add(mesh);
      this.items.push({ mesh, ...b });
    }
  }

  update(dt: number): void {
    this.time += dt;
    for (const [i, b] of this.items.entries()) {
      const t = this.time * 0.05 + i * 2.1;
      b.mesh.position.set(
        b.x + Math.sin(t) * 26,
        b.y + Math.sin(t * 3.1) * 2.4,
        b.z + Math.cos(t * 0.8) * 20,
      );
      b.mesh.rotation.y = t * 0.7;
    }
  }
}

interface Bird {
  /** Circles on the wing and never lands. */
  gull: boolean;
  /** Dark, and wheeling wide over the mountains. */
  kite: boolean;
  home: Vector3;
  position: Vector3;
  yaw: number;
  scale: number;
  phase: number;
  /** Seconds left in the air; 0 when pecking about on the ground. */
  flight: number;
  height: number;
}

export function birdBody(): BufferGeometry {
  const g = new GeoBuilder();
  ellipsoid(g, [0, 0.13, 0], [0.15, 0.075, 0.07], rgb(0xffffff), 10, 7);
  ellipsoid(g, [0.14, 0.215, 0], [0.045, 0.045, 0.038], shade(rgb(0xffffff), 0.8), 8, 6);
  bar(
    g,
    [
      [0.09, 0.16, 0],
      [0.13, 0.2, 0],
    ],
    0.034,
    shade(rgb(0xffffff), 0.75),
    6,
  );
  bar(
    g,
    [
      [0.17, 0.212, 0],
      [0.215, 0.203, 0],
    ],
    (t) => 0.012 - 0.008 * t,
    rgb(0xe09a45),
    4,
  );
  sheet(
    g,
    2,
    3,
    (i, j) => ({ p: [-0.1 - i * 0.14, 0.14 - i * 0.02, (j - 1) * (0.03 + i * 0.03)], n: [0, 1, 0] }),
    shade(rgb(0xffffff), 0.6),
  );
  for (const z of [-0.03, 0.03])
    bar(
      g,
      [
        [0.01, 0.07, z],
        [0.015, 0, z],
      ],
      0.006,
      rgb(0xd9745a),
      3,
    );
  // Wings at rest along the flanks.
  for (const z of [-1, 1]) {
    ellipsoid(g, [-0.045, 0.147, z * 0.05], [0.155, 0.05, 0.026], shade(rgb(0xffffff), 0.72), 9, 5);
  }
  return g.build();
}

/** One wing, hinged at the origin and reaching along +z. */
export function wingGeometry(): BufferGeometry {
  const g = new GeoBuilder();
  for (const k of [1, -1]) {
    sheet(
      g,
      6,
      3,
      (i, j) => {
        const t = i / 5;
        const chord = 0.085 * (1 - t ** 2.4) + 0.012;
        const x = 0.035 - 0.07 * t * t + (1 - j) * chord;
        return { p: [x, 0.03 * Math.sin(t * Math.PI) + k * 0.002, t * 0.3], n: [0, k, 0] };
      },
      (p) => shade(rgb(0xffffff), p[2] > 0.22 ? 0.35 : 0.85),
    );
  }
  return g.build();
}

/** Thermals the kites ride. */
const KITES = [
  [-120, -1130],
  [180, -960],
  [-450, -1010],
  [-280, -560],
  [560, -400],
  [-760, -120],
] as const;

/** Pigeons that scatter from the car, and gulls wheeling over the coast. */
export class Birds {
  readonly group = new Group();
  private readonly birds: Bird[] = [];
  private readonly body: InstancedMesh;
  private readonly wings: InstancedMesh;
  private readonly m = new Matrix4();
  private readonly w = new Matrix4();
  private readonly q = new Quaternion();
  private readonly s = new Vector3();
  private readonly lift = new Vector3();
  private readonly colors: Color[] = [];
  private time = 0;
  /** Something loud has just happened. */
  private alarm = false;

  constructor(world: World) {
    const rng = new Rng(4545);
    const add = (x: number, y: number, z: number, yaw: number, gull: boolean, kite = false): void => {
      const home = new Vector3(x, y, z);
      this.birds.push({
        gull,
        kite,
        home,
        position: home.clone(),
        yaw,
        scale: kite ? 4.4 : gull ? 2.6 : rng.range(1.15, 1.4),
        phase: rng.range(0, 100),
        flight: 0,
        height: 0,
      });
    };
    for (const p of world.dressing.pigeons) add(p.x, p.y, p.z, p.yaw, false);
    const coast = world.spawn('coast');
    for (let i = 0; i < 12; i++) {
      add(coast.x + rng.range(-160, 160), 26 + rng.range(0, 16), coast.z + rng.range(30, 130), 0, true);
    }
    for (const [x, z] of KITES) {
      const y = world.terrain.height(x, z);
      for (let i = 0; i < 2; i++) add(x + i * 22, y + rng.range(26, 44), z - i * 15, 0, true, true);
    }
    const material = surfaceMaterial({ mottle: 0.02 });
    this.body = new InstancedMesh(birdBody(), material, this.birds.length);
    this.wings = new InstancedMesh(
      wingGeometry(),
      surfaceMaterial({ mottle: 0.02, side: 2, unflipped: true }),
      this.birds.length * 2,
    );
    const tint = [0xb9b4c4, 0x9a96aa, 0xd9d2cc, 0x8d86a0].map(rgb);
    this.birds.forEach((b, i) => {
      this.colors.push(
        new Color(...(b.kite ? rgb(0x7a5440) : b.gull ? ([1, 1, 0.97] as const) : tint[i % 4]!)),
      );
    });
    // Makes room for the colours, which go along with whichever birds are near.
    this.body.setColorAt(0, this.colors[0]!);
    this.wings.setColorAt(0, this.colors[0]!);
    for (const mesh of [this.body, this.wings]) {
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      this.group.add(mesh);
    }
    this.update(0, 1e6, 1e6, 0);
  }

  /** Everything that sits near takes off. */
  scare(): void {
    this.alarm = true;
  }

  /** Returns how many birds took off this step. */
  update(dt: number, x: number, z: number, speed: number): number {
    this.time += dt;
    let startled = 0;
    let shown = 0;
    this.birds.forEach((b, n) => {
      const far = Math.hypot(b.home.x - x, b.home.z - z);
      if (far > (b.gull ? 700 : 140) && b.flight <= 0) return;
      const i = shown++;
      let flap = 0;
      let fold = 0;
      let bank = 0;
      if (b.gull) {
        const t = this.time * (b.kite ? 0.16 : 0.22) + b.phase;
        const r = 24 + (b.phase % 18);
        b.position.set(
          b.home.x + Math.cos(t) * r,
          b.home.y + Math.sin(t * 0.7) * 3,
          b.home.z + Math.sin(t) * r,
        );
        b.yaw = t + Math.PI / 2;
        // Glide, with a few beats now and then.
        flap =
          Math.sin(this.time * 9 + b.phase) * (Math.sin(this.time * 0.6 + b.phase) > 0.45 ? 0.5 : 0.06) +
          0.12;
        fold = 1;
        bank = 0.3;
      } else {
        const d = Math.hypot(b.position.x - x, b.position.z - z);
        if (b.flight <= 0 && ((d < 5 + Math.min(9, speed * 0.6) && speed > 1.5) || (this.alarm && d < 32))) {
          b.flight = 9 + (b.phase % 4);
          b.yaw = Math.atan2(b.position.z - z, b.position.x - x) + (b.phase % 1.2) - 0.6;
          startled++;
        }
        if (b.flight > 0) {
          b.flight -= dt;
          // Out in a loop and home again once the street is quiet.
          if (b.flight <= 0 && Math.hypot(b.home.x - x, b.home.z - z) < 16) b.flight = 2;
          const landing = b.flight < 2.4;
          b.height = damp(b.height, landing ? 0 : 7 + (b.phase % 4), landing ? 1.9 : 1.1, dt);
          const tx = landing ? b.home.x : b.home.x + Math.cos(this.time * 0.7 + b.phase * 0.1) * 13;
          const tz = landing ? b.home.z : b.home.z + Math.sin(this.time * 0.7 + b.phase * 0.1) * 13;
          const px = b.position.x;
          const pz = b.position.z;
          b.position.x = damp(px, tx, landing ? 2 : 0.8, dt);
          b.position.z = damp(pz, tz, landing ? 2 : 0.8, dt);
          if (dt > 0 && Math.hypot(b.position.x - px, b.position.z - pz) > dt * 0.4) {
            b.yaw = Math.atan2(b.position.z - pz, b.position.x - px);
          }
          b.position.y = b.home.y + b.height;
          flap = Math.sin(this.time * 26 + b.phase) * 0.85 + 0.2;
          fold = Math.min(1, b.height * 2);
        } else {
          b.height = 0;
          b.position.y = b.home.y;
          // Pecking.
          bank = 0;
        }
      }
      const peck =
        !b.gull && b.flight <= 0 ? Math.max(0, Math.sin(this.time * 2.2 + b.phase * 5)) ** 6 * 0.55 : 0;
      this.q.setFromAxisAngle(this.lift.set(0, 1, 0), -b.yaw);
      if (bank) this.q.multiply(new Quaternion().setFromAxisAngle(this.lift.set(1, 0, 0), bank));
      if (peck) this.q.multiply(new Quaternion().setFromAxisAngle(this.lift.set(0, 0, 1), -peck));
      this.m.compose(b.position, this.q, this.s.setScalar(b.scale));
      this.body.setMatrixAt(i, this.m);
      this.body.setColorAt(i, this.colors[n]!);
      for (const side of [1, -1]) {
        this.q.setFromAxisAngle(this.lift.set(1, 0, 0), side * -flap);
        this.w.compose(
          this.lift.set(0, 0.165, side * 0.045),
          this.q,
          this.s.set(Math.max(0.01, fold), 1, side * Math.max(0.01, fold)),
        );
        this.wings.setMatrixAt(i * 2 + (side > 0 ? 0 : 1), this.w.premultiply(this.m));
        this.wings.setColorAt(i * 2 + (side > 0 ? 0 : 1), this.colors[n]!);
      }
    });
    this.alarm = false;
    this.body.count = shown;
    this.wings.count = shown * 2;
    for (const mesh of [this.body, this.wings]) {
      mesh.visible = shown > 0;
      mesh.instanceColor!.needsUpdate = true;
    }
    this.body.instanceMatrix.needsUpdate = true;
    this.wings.instanceMatrix.needsUpdate = true;
    return startled;
  }
}
