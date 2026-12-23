import {
  type BufferGeometry,
  CanvasTexture,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { Rng } from '../core/math';
import type { PropKind, RoadSign } from '../world/scatter';
import type { World } from '../world/world';
import { ChunkedBuilder, frame, GeoBuilder, type P3, rgb, shade } from './geo';
import { surfaceMaterial } from './materials';

const IRON = rgb(0x5b5460);
const WOOD = rgb(0xa9764e);

/** Everything that stands still: lamps, poles, wires, parasols, benches, bales, washing. */
export function createStaticProps(world: World): Group {
  const s = world.scatter;
  const group = new Group();
  const chunks = new ChunkedBuilder(140);

  for (const l of s.lamps) {
    const g = chunks.for(l.x, l.z);
    g.at = frame(l.x, l.y, l.z, l.angle);
    g.cylinder(0, -0.3, 0, 0.13, 0.7, 0.11, 8, IRON);
    g.cylinder(0, 0.7, 0, 0.065, 4.6, 0.05, 8, IRON);
    g.beam([0, 4.3, 0], [0.55, 4.85, 0], 0.028, IRON);
    g.beam([0.55, 4.85, 0], [1.05, 4.85, 0], 0.028, IRON);
    g.cylinder(1.05, 4.42, 0, 0.1, 4.72, 0.19, 8, rgb(0xfff0cf));
    g.cylinder(1.05, 4.7, 0, 0.27, 4.88, 0.05, 10, IRON);
  }

  for (let i = 0; i < s.poles.length; i++) {
    const p = s.poles[i]!;
    const g = chunks.for(p.x, p.z);
    g.at = frame(p.x, p.y, p.z, p.angle);
    g.cylinder(0, -1, 0, 0.16, 8.2, 0.11, 8, rgb(0x8c6a57));
    g.box(-0.06, 7.3, -1.1, 0.06, 7.46, 1.1, rgb(0x7d5d4d), { bottom: true });
    for (const z of [-0.95, 0, 0.95]) {
      g.cylinder(0, 7.45, z, 0.05, 7.68, 0.04, 6, rgb(0xe6ddd0));
    }
    const next = s.poles[i + 1];
    if (!p.linked || !next) continue;
    g.reset();
    const end = (q: typeof p, z: number): P3 => [
      q.x - Math.sin(q.angle) * z,
      q.y + 7.68,
      q.z + Math.cos(q.angle) * z,
    ];
    for (const z of [-0.95, 0, 0.95]) {
      const a = end(p, z);
      const b = end(next, z);
      const point = (t: number): P3 => [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t - 3.4 * t * (1 - t),
        a[2] + (b[2] - a[2]) * t,
      ];
      for (let k = 0; k < 8; k++) g.beam(point(k / 8), point((k + 1) / 8), 0.014, rgb(0x54495a));
    }
  }

  const canopies = [
    [0xe2603f, 0xfdf1da],
    [0x3f8a86, 0xfdf1da],
  ] as const;
  for (const p of s.parasols) {
    const g = chunks.for(p.x, p.z);
    g.at = frame(p.x, p.y, p.z);
    g.cylinder(0, 0, 0, 0.3, 0.09, 0.28, 12, rgb(0xd8c4a8));
    g.cylinder(0, 0.05, 0, 0.035, 2.75, 0.03, 6, rgb(0xf4ead8));
    const pair = canopies[p.tint]!;
    const n = 8;
    const R = 1.65;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const b = ((i + 1) / n) * Math.PI * 2;
      const c = rgb(pair[i % 2]!);
      const A: P3 = [Math.cos(a) * R, 2.22, Math.sin(a) * R];
      const B: P3 = [Math.cos(b) * R, 2.22, Math.sin(b) * R];
      g.tri(B, A, [0, 2.8, 0], c, shade(c, 1.05));
      g.tri(A, B, [0, 2.78, 0], shade(c, 0.6));
      const drop = (q: P3): P3 => [q[0], q[1] - 0.2, q[2]];
      g.quad(drop(B), drop(A), A, B, c);
      g.quad(drop(A), drop(B), B, A, shade(c, 0.6));
    }
  }

  for (const b of s.benches) {
    const g = chunks.for(b.x, b.z);
    g.at = frame(b.x, b.y, b.z, b.angle);
    for (const x of [-0.7, 0.7]) {
      g.box(x - 0.04, 0, -0.22, x + 0.04, 0.42, 0.22, IRON);
      g.box(x - 0.04, 0.42, -0.26, x + 0.04, 0.86, -0.2, IRON);
    }
    for (const z of [-0.16, 0, 0.16])
      g.box(-0.92, 0.42, z - 0.065, 0.92, 0.47, z + 0.065, WOOD, { bottom: true });
    for (const y of [0.58, 0.74]) g.box(-0.92, y, -0.2, 0.92, y + 0.12, -0.16, WOOD, { bottom: true });
  }

  for (const b of s.bales) addBale(chunks.for(b.x, b.z), b.x, b.y, b.z, b.rot);

  for (const g of s.signs) {
    const b = chunks.for(g.x, g.z);
    b.at = frame(g.x, g.y, g.z, g.angle);
    for (const z of [-0.7, 0.7]) b.cylinder(-0.05, -0.6, z, 0.04, 2.5, 0.04, 6, rgb(0xa9a3a6));
    b.box(-0.05, 1.7, -1.12, 0.02, 2.62, 1.12, rgb(0xc9c3c0), { bottom: true });
  }

  const material = surfaceMaterial({ mottle: 0.06 });
  for (const geometry of chunks.build()) {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }

  group.add(createLaundry(world), createSigns(s.signs));
  return group;
}

function addBale(g: GeoBuilder, x: number, y: number, z: number, rot: number): void {
  g.at = frame(x, y + 0.72, z, rot);
  const r = 0.8;
  const w = 0.62;
  const n = 16;
  const side = rgb(0xe3b04a);
  const face = rgb(0xf0c96a);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const b = ((i + 1) / n) * Math.PI * 2;
    const A = [Math.cos(a) * r, Math.sin(a) * r] as const;
    const B = [Math.cos(b) * r, Math.sin(b) * r] as const;
    g.quad(
      [A[0], A[1], w],
      [A[0], A[1], -w],
      [B[0], B[1], -w],
      [B[0], B[1], w],
      i % 4 ? side : shade(side, 0.88),
    );
    for (const [k, c] of [
      [1, face],
      [0.72, shade(face, 0.86)],
      [0.42, face],
    ] as const) {
      const o = w + (1 - k) * 0.02;
      g.tri([0, 0, o], [A[0] * k, A[1] * k, o], [B[0] * k, B[1] * k, o], c);
      g.tri([0, 0, -o], [B[0] * k, B[1] * k, -o], [A[0] * k, A[1] * k, -o], c);
    }
  }
}

const CLOTH = [0xfdf5e6, 0xe4694a, 0x6fa3a8, 0xf0c063, 0x7f94bd, 0xf3b6a0, 0xfdf5e6, 0xb7c27a] as const;

function createLaundry(world: World): Mesh {
  const g = new GeoBuilder();
  for (const l of world.scatter.laundry) {
    const rng = new Rng(l.seed);
    const len = Math.hypot(l.bx - l.ax, l.bz - l.az);
    const dx = (l.bx - l.ax) / len;
    const dz = (l.bz - l.az) / len;
    const sag = 0.22;
    const at = (d: number): P3 => {
      const t = d / len;
      return [l.ax + dx * d, l.y - 4 * sag * t * (1 - t), l.az + dz * d];
    };
    for (let k = 0; k < 6; k++) g.beam(at((k / 6) * len), at(((k + 1) / 6) * len), 0.011, rgb(0xf4ead8));
    let d = 0.35;
    while (d < len - 0.6) {
      const w = rng.range(0.38, 0.72);
      const h = rng.range(0.5, 1.05);
      if (d + w > len - 0.2) break;
      const c = rgb(rng.pick(CLOTH));
      const a = at(d);
      const b = at(d + w);
      // Slight billow: the hem hangs off the plane of the rope.
      const out = rng.range(-0.14, 0.14);
      const hem = (p: P3, k: number): P3 => [p[0] - dz * out * k, p[1] - h, p[2] + dx * out * k];
      g.quad(hem(a, 1), hem(b, 0.6), b, a, shade(c, 0.9), c);
      g.quad(hem(b, 0.6), hem(a, 1), a, b, shade(c, 0.72), shade(c, 0.85));
      d += w + rng.range(0.06, 0.2);
    }
  }
  const mesh = new Mesh(g.build(), surfaceMaterial({ mottle: 0.04 }));
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  return mesh;
}

const SIGN_COLORS = {
  blue: ['#2d6197', '#fff7e8'],
  green: ['#3d7a55', '#fff7e8'],
  white: ['#fdf5e4', '#3a3344'],
} as const;

function createSigns(signs: readonly RoadSign[]): Group {
  const group = new Group();
  const cache = new Map<string, MeshLambertMaterial>();
  const plane = new PlaneGeometry(2.16, 0.84);
  for (const s of signs) {
    const key = `${s.text}|${s.arrow}|${s.color}`;
    let material = cache.get(key);
    if (!material) {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 200;
      const c = canvas.getContext('2d')!;
      const [back, ink] = SIGN_COLORS[s.color];
      c.fillStyle = back;
      c.fillRect(0, 0, 512, 200);
      c.strokeStyle = ink;
      c.lineWidth = 9;
      c.strokeRect(12, 12, 488, 176);
      c.fillStyle = ink;
      c.textBaseline = 'middle';
      c.textAlign = 'center';
      c.font = '600 118px "Barlow Condensed", "Arial Narrow", sans-serif';
      const left = s.arrow === 'left';
      c.fillText(s.text, left ? 304 : 208, 106, 350);
      c.save();
      c.translate(left ? 82 : 430, 100);
      c.rotate(s.arrow === 'up' ? 0 : left ? -Math.PI / 2 : Math.PI / 2);
      c.beginPath();
      for (const [x, y] of [
        [0, -56],
        [42, -8],
        [14, -8],
        [14, 54],
        [-14, 54],
        [-14, -8],
        [-42, -8],
      ] as const) {
        c.lineTo(x, y);
      }
      c.fill();
      c.restore();
      const map = new CanvasTexture(canvas);
      map.colorSpace = SRGBColorSpace;
      map.anisotropy = 8;
      material = new MeshLambertMaterial({ map });
      cache.set(key, material);
    }
    const mesh = new Mesh(plane, material);
    mesh.position.set(s.x + Math.cos(s.angle) * 0.03, s.y + 2.16, s.z + Math.sin(s.angle) * 0.03);
    mesh.rotation.y = Math.PI / 2 - s.angle;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

/** Light objects the car can send flying. Origin at the base centre. */
export function propGeometry(kind: PropKind): BufferGeometry {
  const g = new GeoBuilder();
  switch (kind) {
    case 'crate': {
      const c = rgb(0xd0935a);
      g.box(-0.36, 0, -0.29, 0.36, 0.58, 0.29, c, { bottom: true, top: shade(c, 0.55) });
      for (const y of [0.02, 0.21, 0.4]) {
        g.box(-0.38, y, -0.31, 0.38, y + 0.15, 0.31, shade(c, 1.12), { top: shade(c, 0.7) });
      }
      for (const [k, x] of [-0.2, 0, 0.2].entries()) {
        const f = rgb([0xe2583a, 0xf0a83c, 0xb8c04e][k]!);
        for (const z of [-0.12, 0.12]) g.box(x - 0.09, 0.5, z - 0.1, x + 0.09, 0.66, z + 0.1, f);
      }
      break;
    }
    case 'bin': {
      const c = rgb(0x4e7c6c);
      g.cylinder(0, 0, 0, 0.27, 0.86, 0.32, 12, c);
      g.cylinder(0, 0.86, 0, 0.35, 0.93, 0.33, 12, shade(c, 0.75));
      g.box(-0.1, 0.93, -0.03, 0.1, 0.98, 0.03, shade(c, 0.6));
      break;
    }
    case 'cone': {
      const c = rgb(0xf0703a);
      const w = rgb(0xfff3df);
      g.box(-0.22, 0, -0.22, 0.22, 0.04, 0.22, shade(c, 0.75), { bottom: true });
      g.cylinder(0, 0.04, 0, 0.165, 0.27, 0.115, 12, c, { cap: false });
      g.cylinder(0, 0.27, 0, 0.117, 0.45, 0.076, 12, w, { cap: false });
      g.cylinder(0, 0.45, 0, 0.076, 0.68, 0.03, 12, c);
      break;
    }
    case 'table': {
      const c = rgb(0xfaf0dc);
      g.cylinder(0, 0, 0, 0.24, 0.05, 0.22, 12, IRON);
      g.cylinder(0, 0.05, 0, 0.035, 0.72, 0.035, 6, IRON);
      g.cylinder(0, 0.7, 0, 0.42, 0.75, 0.42, 18, c);
      break;
    }
    case 'chair': {
      const c = rgb(0x4f8b87);
      g.box(-0.2, 0.42, -0.2, 0.2, 0.47, 0.2, c, { bottom: true });
      for (const x of [-0.18, 0.18])
        for (const z of [-0.18, 0.18]) g.box(x - 0.018, 0, z - 0.018, x + 0.018, 0.42, z + 0.018, c);
      for (const z of [-0.18, 0.18]) g.box(0.16, 0.47, z - 0.018, 0.2, 0.9, z + 0.018, c);
      for (const y of [0.6, 0.78]) g.box(0.165, y, -0.18, 0.195, y + 0.1, 0.18, c, { bottom: true });
      break;
    }
    case 'pot': {
      const c = rgb(0xc7683f);
      g.cylinder(0, 0, 0, 0.17, 0.4, 0.26, 12, c, { cap: false });
      g.cylinder(0, 0.4, 0, 0.3, 0.48, 0.3, 12, shade(c, 1.1), { capColor: rgb(0x7a5a45) });
      const rng = new Rng(6);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const r = rng.range(0.05, 0.24);
        const s = rng.range(0.08, 0.13);
        const y = rng.range(0.5, 0.85) - r * 0.4;
        const col = i % 4 === 0 ? rgb(0xe85a5a) : rgb(i % 2 ? 0x7f9d44 : 0x65853b);
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        g.box(x - s, y - s, z - s, x + s, y + s, z + s, col, { bottom: true, top: shade(col, 1.2) });
      }
      break;
    }
    case 'barrel': {
      const c = rgb(0xa8704a);
      g.cylinder(0, 0, 0, 0.27, 0.42, 0.34, 14, c, { cap: false });
      g.cylinder(0, 0.42, 0, 0.34, 0.84, 0.27, 14, c, { capColor: shade(c, 0.75) });
      for (const [y, r] of [
        [0.12, 0.3],
        [0.62, 0.318],
      ] as const) {
        g.cylinder(0, y, 0, r + 0.012, y + 0.07, r + (y < 0.4 ? 0.024 : 0), 14, IRON, { cap: false });
      }
      break;
    }
    case 'bollard': {
      // Squat roadside marker: pale base, warm painted cap.
      const base = rgb(0xf3e7d2);
      const cap = rgb(0xd4633d);
      g.box(-0.12, -0.35, -0.12, 0.12, 0.5, 0.12, base, { base: shade(base, 0.72) });
      g.box(-0.125, 0.5, -0.125, 0.125, 0.82, 0.125, cap, { top: shade(cap, 1.15), bottom: true });
      break;
    }
  }
  return g.build();
}

/** Lighthouse, islets and sailing boats: something to look at from the coast road. */
export function createSeascape(): Group {
  const g = new GeoBuilder();
  const rock = rgb(0xc9a287);
  const dark = rgb(0x9b8080);
  const islet = (x: number, z: number, r: number, h: number, seed: number): void => {
    const rng = new Rng(seed);
    const n = 11;
    g.at = frame(x, -3, z, seed);
    const ring = (k: number, y: number): P3[] =>
      Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2;
        const q = r * k * rng.range(0.82, 1.16);
        return [Math.cos(a) * q, y + rng.range(-0.3, 0.3), Math.sin(a) * q] as const;
      });
    const rings = [ring(1.12, 0), ring(1, 3.4), ring(0.76, 3 + h * 0.7), ring(0.55, 3 + h)];
    for (let j = 0; j < rings.length - 1; j++) {
      for (let i = 0; i < n; i++) {
        const a = rings[j]![i]!;
        const b = rings[j]![(i + 1) % n]!;
        const c = rings[j + 1]![(i + 1) % n]!;
        const d = rings[j + 1]![i]!;
        g.quad(b, a, d, c, i % 3 ? rock : dark);
      }
    }
    const last = rings[rings.length - 1]!;
    for (let i = 0; i < n; i++) g.tri(last[(i + 1) % n]!, last[i]!, [0, 3 + h, 0], rgb(0xa7ae52));
  };
  islet(-250, 640, 20, 5, 3);
  islet(330, 800, 34, 12, 5);
  islet(372, 838, 20, 8, 6);
  islet(-700, 860, 46, 20, 8);
  islet(120, 1120, 60, 26, 9);

  // Lighthouse on the nearest islet.
  g.at = frame(-250, 4.6, 640);
  const white = rgb(0xfdf4e3);
  const red = rgb(0xdb5a3f);
  let y = 0;
  let r = 2.3;
  for (let i = 0; i < 6; i++) {
    g.cylinder(0, y, 0, r, y + 3, r - 0.2, 18, i % 2 ? red : white, { cap: false });
    y += 3;
    r -= 0.2;
  }
  g.cylinder(0, y, 0, r + 0.7, y + 0.35, r + 0.7, 18, white);
  g.cylinder(0, y + 0.35, 0, 0.85, y + 2, 0.85, 12, rgb(0xffe9b0));
  g.cylinder(0, y + 2, 0, 1.15, y + 3.1, 0.05, 14, red);
  g.box(2.4, 0, -2, 7.4, 3, 2, white);
  g.quad([2.1, 2.9, 2.3], [7.7, 2.9, 2.3], [7.7, 4.4, 0], [2.1, 4.4, 0], red);
  g.quad([7.7, 2.9, -2.3], [2.1, 2.9, -2.3], [2.1, 4.4, 0], [7.7, 4.4, 0], red);

  const boats = new Rng(17);
  for (let i = 0; i < 9; i++) {
    g.at = frame(boats.range(-800, 800), 0.1, boats.range(610, 960), boats.range(0, 6));
    const hull = rgb(boats.pick([0xfaf0dc, 0x4f7f9b, 0xd9593f]));
    g.quad([-3, 0, 1], [2.4, 0, 1], [2.8, 1, 1.25], [-3.2, 1, 1.25], hull);
    g.quad([2.4, 0, -1], [-3, 0, -1], [-3.2, 1, -1.25], [2.8, 1, -1.25], hull);
    g.tri([2.4, 0, 1], [4.4, 0.9, 0], [2.8, 1, 1.25], hull);
    g.tri([4.4, 0.9, 0], [2.4, 0, -1], [2.8, 1, -1.25], hull);
    g.quad([-3, 0, -1], [-3, 0, 1], [-3.2, 1, 1.25], [-3.2, 1, -1.25], hull);
    g.quad([-3.2, 0.95, 1.2], [2.8, 0.95, 1.2], [2.8, 0.95, -1.2], [-3.2, 0.95, -1.2], WOOD);
    g.box(0.5, 1, -0.05, 0.6, 8.6, 0.05, WOOD);
    const sail = rgb(0xfdf4e3);
    for (const [a, b, c] of [
      [
        [0.4, 1.7, 0],
        [-3, 1.9, 0.3],
        [0.4, 8.3, 0],
      ],
      [
        [0.7, 1.6, 0],
        [4.1, 1.3, -0.2],
        [0.7, 7.4, 0],
      ],
    ] as [P3, P3, P3][]) {
      g.tri(a, b, c, sail);
      g.tri(b, a, c, shade(sail, 0.86));
    }
  }
  const group = new Group();
  const mesh = new Mesh(g.build(), surfaceMaterial({ mottle: 0.08 }));
  mesh.receiveShadow = true;
  group.add(mesh);
  return group;
}

/** Parked cars, sharing the player's bodywork. */
export function createParkedCars(world: World, paint: BufferGeometry, trim: BufferGeometry): Group {
  const group = new Group();
  const material = surfaceMaterial({ mottle: 0.03 });
  const m = new Matrix4();
  const q = new Quaternion();
  const tilt = new Quaternion();
  const one = new Vector3(1, 1, 1);
  const color = new Color();
  // Batched by neighbourhood so that streets out of view cost nothing.
  const blocks = new Map<string, typeof world.scatter.cars>();
  for (const c of world.scatter.cars) {
    const key = `${Math.floor(c.x / 90)},${Math.floor(c.z / 90)}`;
    const list = blocks.get(key);
    if (list) list.push(c);
    else blocks.set(key, [c]);
  }
  for (const cars of blocks.values()) {
    const a = new InstancedMesh(paint, material, cars.length);
    const b = new InstancedMesh(trim, material, cars.length);
    cars.forEach((c, i) => {
      q.setFromAxisAngle(new Vector3(0, 1, 0), -c.yaw);
      q.multiply(tilt.setFromAxisAngle(new Vector3(0, 0, 1), c.pitch));
      m.compose(new Vector3(c.x, c.y, c.z), q, one);
      a.setMatrixAt(i, m);
      b.setMatrixAt(i, m);
      a.setColorAt(i, color.setHex(c.color));
    });
    for (const mesh of [a, b]) {
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
  }
  return group;
}
