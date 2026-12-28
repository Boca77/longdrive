import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  type Group,
  IcosahedronGeometry,
  Matrix4,
  type MeshLambertMaterial,
  type PerspectiveCamera,
  Quaternion,
  Vector3,
} from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp01, lerp, noise2, Rng } from '../core/math';
import type { Tree, TreeKind } from '../world/scatter';
import { type Bare, dress, strip } from './bake';
import { type Copy, InstanceField, type Level, type Stock } from './field';
import { rgb, GeoBuilder, type P3, type Rgb, shade } from './geo';
import { HORIZON } from './lod';
import { leafSheet, onSheet, type Spray } from './leaves';
import { surfaceMaterial } from './materials';

interface Blob {
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  /** Drawn in to a point at the top. */
  cone?: boolean;
}

interface Species {
  blobs: Blob[];
  trunk: { height: number; r0: number; r1: number; color: number } | null;
  /** Shadowed and sunlit leaf colours. */
  low: number;
  high: number;
  /** The leaves that cover the crown, and half the width of one spray of them in metres. */
  spray: Spray;
  size: number;
  /** Instance tint range. */
  tints: readonly [number, number];
  /** Fruit or blossom scattered over the crown. */
  dots?: { colors: readonly number[]; count: number; size: number };
  /** Whether its trunk forks into limbs, and those into boughs, with the sky between them. */
  forks?: boolean;
  /** A palm's feathered head instead of a rounded crown. */
  fronds?: boolean;
}

const blob = (x: number, y: number, z: number, rx: number, ry = rx, rz = rx): Blob => ({
  x,
  y,
  z,
  rx,
  ry,
  rz,
});

const cone = (y: number, r: number, h: number): Blob => ({ ...blob(0, y, 0, r, h), cone: true });

export const SPECIES: Record<TreeKind, Species> = {
  round: {
    blobs: [
      blob(0.1, 5.5, 0, 1.6, 1.3),
      blob(1.45, 4.75, 0.55, 1.35, 1.05),
      blob(-1.35, 4.9, -0.75, 1.4, 1.05),
      blob(0.15, 4.45, -1.5, 1.3, 0.95),
      blob(-0.5, 4.55, 1.5, 1.35, 1.0),
    ],
    trunk: { height: 2.7, r0: 0.21, r1: 0.16, color: 0x7d6252 },
    forks: true,
    low: 0x5a7d2e,
    high: 0x9cbc4a,
    spray: 'broad',
    size: 0.6,
    tints: [0xf0f7d8, 0xffefc2],
  },
  cypress: {
    blobs: [blob(0, 1.9, 0, 0.78, 1.7), blob(0, 4.1, 0, 0.72, 2.3), blob(0, 6.3, 0, 0.42, 1.9)],
    trunk: { height: 1, r0: 0.16, r1: 0.14, color: 0x7d5844 },
    low: 0x2f4a30,
    high: 0x5f7a3c,
    spray: 'tuft',
    size: 0.5,
    tints: [0xe9f5e4, 0xfff4d4],
  },
  pine: {
    blobs: [
      blob(0, 7.0, 0, 2.7, 0.95),
      blob(1.7, 6.5, 0.6, 1.5, 0.7),
      blob(-1.6, 6.6, -0.6, 1.6, 0.7),
      blob(0.2, 6.5, -1.7, 1.4, 0.65),
      blob(-0.3, 6.5, 1.7, 1.45, 0.65),
    ],
    trunk: { height: 6.6, r0: 0.27, r1: 0.16, color: 0xa2694c },
    low: 0x3c5c38,
    high: 0x748f48,
    spray: 'needle',
    size: 0.72,
    tints: [0xeef6dd, 0xfff2cf],
  },
  olive: {
    blobs: [blob(0, 2.6, 0, 1.3, 1.0), blob(0.8, 2.2, 0.4, 0.85, 0.7), blob(-0.75, 2.3, -0.4, 0.9, 0.72)],
    trunk: { height: 1.1, r0: 0.21, r1: 0.13, color: 0x85695a },
    forks: true,
    low: 0x6b7c5a,
    high: 0xa4ae84,
    spray: 'narrow',
    size: 0.55,
    tints: [0xf2f7ea, 0xfff6dd],
  },
  bush: {
    blobs: [blob(0, 0.55, 0, 0.95, 0.7), blob(0.7, 0.4, 0.3, 0.6, 0.5), blob(-0.6, 0.42, -0.3, 0.65, 0.52)],
    trunk: null,
    low: 0x4d6a30,
    high: 0x8c9f48,
    spray: 'small',
    size: 0.42,
    tints: [0xf0f7d8, 0xffe9b5],
  },
  vine: {
    blobs: [blob(0, 0.95, 0, 1.5, 0.42, 0.42)],
    trunk: null,
    low: 0x547032,
    high: 0x90a546,
    spray: 'big',
    size: 0.36,
    tints: [0xf4f8dc, 0xffe7ae],
  },
  oak: {
    blobs: [
      blob(0, 6.0, 0, 2.9, 2.2),
      blob(2.3, 5.0, 0.8, 1.9, 1.5),
      blob(-2.1, 5.2, -1.0, 2.0, 1.6),
      blob(0.5, 4.8, -2.3, 1.9, 1.4),
      blob(-0.7, 4.9, 2.3, 1.95, 1.5),
      blob(1.1, 7.3, -0.6, 1.7, 1.3),
    ],
    trunk: { height: 2.9, r0: 0.42, r1: 0.32, color: 0x75594a },
    forks: true,
    low: 0x52742c,
    high: 0x93b246,
    spray: 'broad',
    size: 0.78,
    tints: [0xf0f6dc, 0xffe6b0],
  },
  poplar: {
    blobs: [
      blob(0, 3.4, 0, 1.0, 1.9),
      blob(0.12, 6.0, 0.1, 1.05, 2.6),
      blob(-0.08, 8.8, 0, 0.82, 2.5),
      blob(0, 11.0, 0, 0.45, 1.7),
    ],
    trunk: { height: 2.4, r0: 0.21, r1: 0.17, color: 0xb09a80 },
    low: 0x5c7836,
    high: 0xa0ad50,
    spray: 'small',
    size: 0.6,
    tints: [0xf6f8d8, 0xffeaa8],
  },
  fir: {
    blobs: [cone(2.9, 2.35, 1.9), cone(5.1, 1.85, 1.9), cone(7.2, 1.35, 1.8), cone(9.3, 0.85, 1.8)],
    trunk: { height: 2.2, r0: 0.25, r1: 0.2, color: 0x7a5646 },
    low: 0x38563c,
    high: 0x6c8a4c,
    spray: 'tuft',
    size: 0.8,
    tints: [0xe6f3ea, 0xfff2cc],
  },
  // As they grow where it snows: tall and narrow, with boughs right down to the ground.
  spruce: {
    blobs: Array.from({ length: 8 }, (_, i) => cone(1.75 + i * 1.62, 2.25 * (1 - i / 8.8) ** 0.9, 1.45)),
    trunk: { height: 2, r0: 0.24, r1: 0.18, color: 0x5d4438 },
    low: 0x2b4334,
    high: 0x587048,
    spray: 'tuft',
    size: 0.82,
    tints: [0xe2efe8, 0xf6f0d4],
  },
  citrus: {
    blobs: [blob(0, 2.1, 0, 1.3, 1.15), blob(0.55, 1.9, 0.45, 0.85, 0.8), blob(-0.5, 1.95, -0.5, 0.9, 0.8)],
    trunk: { height: 1.3, r0: 0.12, r1: 0.1, color: 0x8a6550 },
    low: 0x3a6231,
    high: 0x789a3e,
    spray: 'small',
    size: 0.5,
    tints: [0xf0f8dc, 0xfff2c4],
    dots: { colors: [0xf59a23, 0xf7b733, 0xee7f22], count: 34, size: 0.12 },
  },
  almond: {
    blobs: [blob(0, 2.7, 0, 1.4, 1.05), blob(0.9, 2.4, 0.5, 0.95, 0.75), blob(-0.85, 2.5, -0.5, 1.0, 0.8)],
    trunk: { height: 1.1, r0: 0.16, r1: 0.12, color: 0x6e4f48 },
    forks: true,
    low: 0xd9b0b4,
    high: 0xf6e6e4,
    spray: 'small',
    size: 0.52,
    tints: [0xffffff, 0xffeef2],
  },
  oleander: {
    blobs: [blob(0, 1.1, 0, 1.0, 1.1), blob(0.65, 0.9, 0.3, 0.7, 0.85), blob(-0.6, 0.95, -0.3, 0.7, 0.9)],
    trunk: null,
    low: 0x4a6c3a,
    high: 0x849c4e,
    spray: 'narrow',
    size: 0.48,
    tints: [0xf4f8e2, 0xfff2cc],
    dots: { colors: [0xf26d8d, 0xf9a3b4, 0xfde8e4], count: 46, size: 0.15 },
  },
  palm: {
    blobs: [blob(0, 7.4, 0, 0.5, 0.45)],
    trunk: { height: 7.3, r0: 0.27, r1: 0.19, color: 0xa88565 },
    low: 0x46693a,
    high: 0x8ba04a,
    spray: 'solid',
    size: 0,
    tints: [0xf4f8dc, 0xffefc0],
    fronds: true,
  },
};

/** Point on a blob in a unit direction, `k` times its radius out. */
const onBlob = (b: Blob, x: number, y: number, z: number, k: number): [number, number, number] => {
  const t = (y + 1) / 2;
  // Skirts flare below and draw in to a tip.
  const w = b.cone ? Math.max(0.04, 1.32 * (1 - t) ** 0.8) : 1;
  return [b.x + x * b.rx * k * w, b.y + y * b.ry * k, b.z + z * b.rz * k * w];
};

/** How many clumps of leaves each big part of a crown falls apart into, and how big they are next to it. */
const CLUMPS = { count: 6, size: 0.6 } as const;

/**
 * The crown as it is drawn: every round part of it broken up into clumps on the ends of its boughs, uneven and
 * with gaps between them. Trees that grow close and tall stay in one piece.
 */
const crowns = new Map<Species, Clump[]>();
interface Clump extends Blob {
  /** Which of the big parts it belongs to. */
  of: number;
}
function crown(s: Species): Clump[] {
  const had = crowns.get(s);
  if (had) return had;
  const rng = new Rng(911 + s.blobs.length * 7 + Math.round(s.size * 100));
  const whole = s.fronds || s.spray === 'tuft' || s.blobs.length === 1;
  const out = whole
    ? s.blobs.map((b, of) => ({ ...b, of }))
    : s.blobs.flatMap((b, bi) =>
        Array.from({ length: CLUMPS.count }, (_, i): Clump => {
          const y = 1 - (2 * (i + 0.5)) / CLUMPS.count;
          const r = Math.sqrt(1 - y * y);
          const a = i * 2.39996 + bi * 1.3 + rng.range(-0.5, 0.5);
          const far = s.forks ? rng.range(0.5, 0.86) : rng.range(0.42, 0.74);
          const k = (s.forks ? 0.46 : CLUMPS.size) * rng.range(0.74, 1.14);
          return {
            x: b.x + Math.cos(a) * r * b.rx * far,
            y: b.y + y * b.ry * far,
            z: b.z + Math.sin(a) * r * b.rz * far,
            rx: b.rx * k,
            // Leaves lie in layers, one bough over the other.
            ry: b.ry * k * (s.forks ? 0.68 : 0.92),
            rz: b.rz * k,
            of: bi,
          };
        }),
      );
  crowns.set(s, out);
  return out;
}

/** Small eight-sided beads on the sunny side of the crown. */
function dotGeometry(s: Species, every: number): BufferGeometry {
  const g = new GeoBuilder(false);
  const { colors, count, size } = s.dots!;
  const rng = new Rng(77);
  for (let i = 0; i < count; i++) {
    const b = s.blobs[i % s.blobs.length]!;
    const y = rng.range(-0.55, 0.95);
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.39996;
    const n: [number, number, number] = [Math.cos(a) * r, y, Math.sin(a) * r];
    if (i % every) continue;
    const p = onBlob(b, n[0], n[1], n[2], 1.07);
    const c = rgb(colors[i % colors.length]!);
    const e = size * (every > 1 ? 1.7 : 1) * (0.8 + 0.4 * rng.next());
    const at = (x: number, u: number, z: number): number =>
      g.vertex([p[0] + x * e, p[1] + u * e, p[2] + z * e], [x, u, z], c);
    const top = at(0, 1, 0);
    const low = at(0, -1, 0);
    const ring = [at(1, 0, 0), at(0, 0, 1), at(-1, 0, 0), at(0, 0, -1)];
    ring.forEach((v, k) => {
      g.face(top, ring[(k + 1) % 4]!, v);
      g.face(low, v, ring[(k + 1) % 4]!);
    });
  }
  return g.build().toNonIndexed();
}

/** Arching feather leaves, in two tiers. */
function frondGeometry(s: Species, coarse: boolean): BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const uvs: number[] = [];
  const rng = new Rng(88);
  const n = 19;
  const cuts = coarse ? 3 : 7;
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996;
    const rise = i < 6 ? 1.35 : i < 12 ? 0.6 : -0.3;
    const length = rng.range(2.8, 3.5);
    const at = (t: number): P3 => [
      Math.cos(a) * length * (t - 0.12 * t * t),
      7.45 + rise * Math.sin(t * 2.0) - 1.85 * t * t,
      Math.sin(a) * length * (t - 0.12 * t * t),
    ];
    const width = (t: number): number => 0.95 * Math.sin(Math.PI * Math.min(1, 0.14 + t * 0.84)) ** 0.6;
    for (let k = 0; k < cuts; k++) {
      for (const side of [-1, 1]) {
        // The rib, and the tips of the blades that hang to one side of it.
        const put = (t: number, out: number): void => {
          const p = at(t);
          const w = width(t) * out;
          pos.push(p[0] - Math.sin(a) * w * side, p[1] - w * 0.5, p[2] + Math.cos(a) * w * side);
          nor.push(-Math.sin(a) * side * 0.4, 0.85, Math.cos(a) * side * 0.4);
          const c = blendTint(s, 0.3 + 0.65 * t + 0.15 * out);
          col.push(c[0] * 1.15, c[1] * 1.15, c[2] * 1.15);
          uvs.push(...onSheet('frond', t, out));
        };
        const [t0, t1] = [k / cuts, (k + 1) / cuts];
        for (const [t, out] of [
          [t0, 0],
          [t1, 0],
          [t1, 1],
          [t0, 0],
          [t1, 1],
          [t0, 1],
        ] as const)
          put(t, out);
      }
    }
  }
  const g = new BufferGeometry();
  for (const [name, list, size] of [
    ['position', pos, 3],
    ['normal', nor, 3],
    ['color', col, 3],
    ['uv', uvs, 2],
  ] as const) {
    g.setAttribute(name, new BufferAttribute(new Float32Array(list), size));
  }
  return g;
}

const blendTint = (s: Species, t: number): Rgb => {
  const a = rgb(s.low);
  const b = rgb(s.high);
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
};

const bounds = (s: Species): { lo: number; hi: number } => ({
  lo: Math.min(...s.blobs.map((b) => b.y - b.ry)),
  hi: Math.max(...s.blobs.map((b) => b.y + b.ry)),
});

/** Leaf colour from height in the crown: cool and deep below, warm and bright on top. */
function crownColor(s: Species, y: number, jitter: number, out: number[]): void {
  const { lo, hi } = bounds(s);
  const t = clamp01((y - lo) / (hi - lo) + jitter);
  const a = rgb(s.low);
  const b = rgb(s.high);
  for (let i = 0; i < 3; i++) out.push(lerp(a[i]!, b[i]!, t * t * 0.55 + t * 0.45));
}

/** How a tree is drawn at some distance. */
interface Cut {
  /** Share of the sprays, and how much bigger they are to make up for it. */
  share: number;
  grow: number;
  /** Subdivisions of what is under them. */
  detail: number;
}
const CUTS: readonly Cut[] = [
  { share: 1, grow: 1, detail: 1 },
  { share: 0.55, grow: 1.3, detail: 0 },
  { share: 0.24, grow: 1.8, detail: 0 },
];
/** And how it is drawn into the shadows close by: a solid crown, with some leaves round its edge. */
const SHADE: Cut = { share: 0.09, grow: 1.7, detail: 0 };

/** Where a crown lets the sun through, what lies below is dappled. */
const DAPPLED: Cut = { share: 0.3, grow: 1.25, detail: 0 };

/** Gives geometry without leaves a place on the leaf sheet where there are none. */
function plain(g: BufferGeometry): BufferGeometry {
  const n = g.getAttribute('position').count;
  const uv = new Float32Array(n * 2);
  const [u, v] = onSheet('solid', 0.5, 0.5);
  for (let i = 0; i < n; i++) uv.set([u, v], i * 2);
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  return g;
}

/** The dark inside of the crown, that shows between the leaves; or, for `bare`, all there is of it. */
function core(s: Species, detail: number, bare: boolean, close = false): BufferGeometry[] {
  // From further off, the gaps between the clumps are for the leaves alone to show.
  const blobs = close ? crown(s) : s.blobs;
  const cy = blobs.reduce((a, b) => a + b.y, 0) / blobs.length;
  const deep = bare ? 1.15 : 0.8;
  const rng = new Rng(77 + blobs.length);
  return blobs.map((b, n) => {
    const g = new IcosahedronGeometry(1, detail && blobs.length > 9 ? detail - 1 : detail);
    g.deleteAttribute('uv');
    const pos = g.getAttribute('position') as BufferAttribute;
    const nor = new Float32Array(pos.count * 3);
    const col: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const bump =
        (bare ? 1 : s.forks ? (close ? 0.36 : 0.5) : 0.7) +
        0.13 * noise2(px * 2.3 + n * 5, pz * 2.3 + py * 1.9, 80 + n);
      const [x, y, z] = onBlob(b, px, py, pz, bump);
      pos.setXYZ(i, x, y, z);
      // Blend blob and whole-crown normals so the crown shades as one soft mass.
      const nx = px * 0.6 + x * 0.28;
      const ny = py * 0.6 + (y - cy) * 0.28 + 0.12;
      const nz = pz * 0.6 + z * 0.28;
      const l = Math.hypot(nx, ny, nz) || 1;
      nor.set([nx / l, ny / l, nz / l], i * 3);
      crownColor(s, y, 0.04, col);
    }
    g.setAttribute('normal', new BufferAttribute(nor, 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(col.map((c) => c * deep)), 3));
    // The leaves on it cannot be told from further off, and without them its corners are shared.
    return close ? leafy(g, s, rng) : plain(g);
  });
}

/** Covers each face with a piece from the thick of a spray, so that no smooth shape shows between the leaves. */
function leafy(g: BufferGeometry, s: Species, rng: Rng): BufferGeometry {
  const pos = g.getAttribute('position');
  const uv = new Float32Array(pos.count * 2);
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1).sub(a);
    c.fromBufferAttribute(pos, i + 2).sub(a);
    // The face laid flat, as big as it is, but never so big that it reaches past the leaves.
    const long = b.length();
    const along = c.dot(b) / (long || 1);
    const off = Math.sqrt(Math.max(c.lengthSq() - along * along, 0));
    const k = Math.min(1 / (2 * s.size), 0.52 / Math.max(long, off, along, 1e-3));
    const turn = rng.range(0, Math.PI * 2);
    const [x, y] = [0.5 + rng.range(-0.07, 0.07), (s.spray === 'tuft' ? 0.62 : 0.5) + rng.range(-0.07, 0.07)];
    for (const [j, p, q] of [
      [0, -(long + along) / 3, -off / 3],
      [1, (2 * long - along) / 3, -off / 3],
      [2, (2 * along - long) / 3, (2 * off) / 3],
    ] as const) {
      const u = clamp01(x + (p * Math.cos(turn) - q * Math.sin(turn)) * k);
      const v = clamp01(y + (p * Math.sin(turn) + q * Math.cos(turn)) * k);
      uv.set(onSheet(s.spray, u, v), (i + j) * 2);
    }
  }
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  return g;
}

/** Sprays of leaves standing off the crown every which way, but shaded as if it were one round thing. */
function sprays(kind: TreeKind, cut: Cut): BufferGeometry {
  const s = SPECIES[kind];
  const rng = new Rng(300 + kind.length * 17 + kind.charCodeAt(0));
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const uvs: number[] = [];
  const n = new Vector3();
  const t = new Vector3();
  const u = new Vector3();
  const f = new Vector3();
  const upright = s.spray === 'tuft';
  const blobs = crown(s);
  const cy = blobs.reduce((a, b) => a + b.y, 0) / blobs.length;
  const size = s.size * cut.grow;
  blobs.forEach((b, bi) => {
    const area = (4 * Math.PI * (b.rx * b.rz + b.rx * b.ry + b.ry * b.rz)) / 3;
    const count = Math.max(
      4,
      Math.round(((area / (4 * s.size * s.size)) * (upright ? 2.5 : s.forks ? 1.75 : 2.3) + 4) * cut.share),
    );
    for (let k = 0; k < count; k++) {
      const y = 1 - 2 * ((k + 0.5) / count);
      const r = Math.sqrt(1 - y * y);
      const a = k * 2.39996 + bi;
      n.set(Math.cos(a) * r, y, Math.sin(a) * r);
      const [cx, cyy, cz] = onBlob(b, n.x, n.y, n.z, rng.range(0.74, 1.26));
      // Leaves inside a neighbouring blob are never seen.
      const buried = blobs.some(
        (o) =>
          o !== b &&
          !o.cone &&
          ((cx - o.x) / o.rx) ** 2 + ((cyy - o.y) / o.ry) ** 2 + ((cz - o.z) / o.rz) ** 2 < 0.62,
      );
      const luck = [rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1), rng.range(0.82, 1.2)] as const;
      const jitter = rng.range(-0.1, 0.13);
      if (buried) continue;
      f.set(luck[0], luck[1], luck[2]).multiplyScalar(0.62).add(n).normalize();
      // Leaves hold their flat side up to the light.
      if (s.forks) f.set(f.x * 0.75, f.y * 0.6 + 0.62, f.z * 0.75).normalize();
      if (b.cone) {
        // Boughs that reach out and hang a little, one over the other.
        t.set(Math.cos(a), -0.45 + 0.5 * luck[0], Math.sin(a)).normalize();
        u.set(-t.z, luck[1] * 0.35, t.x).normalize();
      } else if (upright) {
        t.set(luck[0] * 0.25 + n.x * 0.2, 1, luck[2] * 0.25 + n.z * 0.2).normalize();
        u.crossVectors(t, n).normalize();
      } else {
        t.set(luck[2], luck[0], luck[1]);
        u.crossVectors(f, t).normalize();
        t.crossVectors(u, f).normalize();
      }
      const e = size * luck[3];
      const corner = (i: number, j: number): void => {
        const p = [
          cx + (u.x * i + t.x * j) * e,
          cyy + (u.y * i + t.y * j) * e,
          cz + (u.z * i + t.z * j) * e,
        ] as const;
        pos.push(...p);
        // The way out of the whole crown and of this part of it, with some light from above.
        const o = new Vector3(p[0] * 0.3, (p[1] - cy) * 0.3 + 0.25, p[2] * 0.3).add(n).normalize();
        nor.push(o.x, o.y, o.z);
        crownColor(s, p[1], jitter, col);
        uvs.push(...onSheet(s.spray, (i + 1) / 2, (1 - j) / 2));
      };
      for (const [i, j] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, -1],
        [1, 1],
        [-1, 1],
      ] as const)
        corner(i, j);
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  // The sheet is a little darker than white.
  g.setAttribute('color', new BufferAttribute(new Float32Array(col.map((c) => c * 1.45)), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  return g;
}

function joined(parts: BufferGeometry[]): BufferGeometry {
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error('Tree parts have mismatched attributes');
  return mergeVertices(merged, 1e-4);
}

/** Wood that bends on its way and gets thinner: a row of rings, each square to where it is going. */
function wood(
  g: GeoBuilder,
  path: readonly P3[],
  radii: readonly number[],
  sides: number,
  c: Rgb,
  to: Rgb,
): void {
  const along = new Vector3();
  const side = new Vector3();
  const over = new Vector3();
  let last: number[] | null = null;
  path.forEach((p, i) => {
    const a = path[Math.max(0, i - 1)]!;
    const b = path[Math.min(path.length - 1, i + 1)]!;
    along.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
    // Always squared off the same way, or the bark would twist.
    side.set(1, 0, 0.01).addScaledVector(along, -along.x).normalize();
    over.crossVectors(along, side);
    const k = i / (path.length - 1);
    const tone: Rgb = [lerp(c[0], to[0], k), lerp(c[1], to[1], k), lerp(c[2], to[2], k)];
    const ring = Array.from({ length: sides + 1 }, (_, j) => {
      const q = (j / sides) * Math.PI * 2;
      const [x, y] = [Math.cos(q), Math.sin(q)];
      const n: P3 = [side.x * x + over.x * y, side.y * x + over.y * y, side.z * x + over.z * y];
      const r = radii[i]!;
      return g.vertex([p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r], n, tone);
    });
    if (last)
      for (let j = 0; j < sides; j++) {
        g.face(last[j]!, last[j + 1]!, ring[j + 1]!);
        g.face(last[j]!, ring[j + 1]!, ring[j]!);
      }
    last = ring;
  });
}

/** A trunk that spreads into its roots, and is nowhere quite round or straight. */
function rooted(g: GeoBuilder, trunk: NonNullable<Species['trunk']>, sides: number, c: Rgb): void {
  const { height, r0, r1 } = trunk;
  const heights = [-0.5, 0, 0.1, 0.25, 0.55, height * 0.5, height];
  let last: number[] | null = null;
  heights.forEach((y, i) => {
    const flare = Math.exp(-Math.max(y, 0) * 5.5);
    const r = lerp(r0, r1, clamp01(y / height));
    const lean = 0.05 * Math.sin((y / height) * Math.PI);
    const ring = Array.from({ length: sides + 1 }, (_, j) => {
      const a = (j / sides) * Math.PI * 2;
      const root = Math.max(0, Math.sin(a * 5 + 0.8) * 0.6 + Math.sin(a * 2 + 2) * 0.4);
      const k = r * (1 + flare * (0.45 + 0.75 * root) + 0.05 * Math.sin(a * 3 + y * 2));
      const n: P3 = [Math.cos(a), 0.35 * flare, Math.sin(a)];
      return g.vertex([lean + n[0] * k, y, n[2] * k], n, shade(c, i < 2 ? 0.7 : 1));
    });
    if (last)
      for (let j = 0; j < sides; j++) {
        g.face(last[j]!, ring[j + 1]!, last[j + 1]!);
        g.face(last[j]!, ring[j]!, ring[j + 1]!);
      }
    last = ring;
  });
}

/** From the top of the trunk a limb for each big part of the crown, and from that a bough for each of its clumps. */
function limbs(g: GeoBuilder, s: Species, level: number, c: Rgb, dark: Rgb): void {
  const { height, r1 } = s.trunk!;
  const rng = new Rng(411 + s.blobs.length);
  const parts = crown(s);
  s.blobs.forEach((b, i) => {
    // They leave the trunk at a steep angle, bend outwards, and never all at one height.
    const from: P3 = [0, height - (i ? rng.range(0, 0.22) * height : 0.02), 0];
    const to: P3 = [b.x * 0.86, b.y - b.ry * 0.2, b.z * 0.86];
    const steps = level === 0 ? 6 : level === 1 ? 3 : 2;
    const [wx, wz] = [rng.range(-0.12, 0.12), rng.range(-0.12, 0.12)];
    const spot = (t: number): P3 => {
      const out = t ** 1.35;
      const sway = Math.sin(t * Math.PI * 1.6);
      return [
        lerp(from[0], to[0], out) + wx * sway,
        lerp(from[1], to[1], t),
        lerp(from[2], to[2], out) + wz * sway,
      ];
    };
    const thick = r1 * (i ? 0.62 : 0.78);
    const at = Array.from({ length: steps + 1 }, (_, k) => k / steps);
    const mid: Rgb = [lerp(c[0], dark[0], 0.4), lerp(c[1], dark[1], 0.4), lerp(c[2], dark[2], 0.4)];
    wood(
      g,
      at.map(spot),
      at.map((t) => thick * (1 - 0.72 * t)),
      level === 0 ? 8 : level === 1 ? 5 : 3,
      c,
      mid,
    );
    if (level > 1) return;
    parts.forEach((p, k) => {
      if (p.of !== i || (level && k % 2)) return;
      const t = 0.42 + 0.5 * rng.next();
      const a = spot(t);
      const e: P3 = [p.x, p.y, p.z];
      const bend: P3 = [lerp(a[0], e[0], 0.5), lerp(a[1], e[1], 0.5) - 0.06 * b.ry, lerp(a[2], e[2], 0.5)];
      const r = thick * (1 - 0.72 * t) * 0.55;
      wood(
        g,
        level ? [a, e] : [a, bend, e],
        level ? [r, r * 0.3] : [r, r * 0.66, r * 0.28],
        level ? 3 : 5,
        mid,
        dark,
      );
      if (level) return;
      // Twigs, out to where the leaves are.
      for (let q = 0; q < 3; q++) {
        const [dx, dy, dz] = [rng.range(-1, 1), rng.range(-0.2, 0.9), rng.range(-1, 1)];
        const tip: P3 = [e[0] + dx * p.rx * 0.8, e[1] + dy * p.ry * 0.8, e[2] + dz * p.rz * 0.8];
        wood(g, [bend, tip], [r * 0.4, r * 0.1], 3, dark, dark);
      }
    });
  });
}

/** A tree at one of the first three distances. */
function treeGeometry(kind: TreeKind, level: number, cut = CUTS[level]!): BufferGeometry {
  const s = SPECIES[kind];
  const parts = s.size
    ? [...core(s, cut.detail, false, level === 0), sprays(kind, cut)]
    : core(s, cut.detail, true);
  if (s.trunk) {
    const t = new GeoBuilder(false);
    const c = rgb(s.trunk.color);
    const top: Rgb = [c[0] * 0.55, c[1] * 0.55, c[2] * 0.6];
    const sides = level > 1 ? 5 : 9;
    if (s.forks && level < 2) rooted(t, s.trunk, level ? 7 : 14, c);
    else {
      if (level < 2) t.cylinder(0, -0.6, 0, s.trunk.r0 * 1.7, 0.35, s.trunk.r0, sides, c, { cap: false });
      t.cylinder(0, level < 2 ? 0.35 : -0.6, 0, s.trunk.r0, s.trunk.height, s.trunk.r1, sides, c, {
        cap: false,
        top: s.fronds || s.forks ? c : top,
      });
    }
    if (s.forks) limbs(t, s, level, c, top);
    // Boughs reaching up into the crown.
    else if (level < 2 && !s.fronds && s.blobs.length > 2 && !s.blobs[0]!.cone) {
      for (const b of s.blobs.slice(1, 5)) {
        const y = Math.min(s.trunk.height * 0.72, b.y - b.ry * 0.6);
        if (Math.hypot(b.x, b.z) < 0.3) continue;
        t.beam([0, y, 0], [b.x * 0.8, b.y - b.ry * 0.25, b.z * 0.8], s.trunk.r1 * 0.55, top);
      }
    }
    parts.push(plain(t.build().toNonIndexed()));
  }
  if (s.dots) parts.push(plain(dotGeometry(s, level + 1)));
  if (s.fronds) parts.push(frondGeometry(s, level > 1));
  return joined(parts);
}

/** The whole crown as one shape, for trees on the horizon. */
function speckGeometry(kind: TreeKind): BufferGeometry {
  const s = SPECIES[kind];
  if (s.fronds) return treeGeometry(kind, 2);
  const { lo, hi } = bounds(s);
  const pointed = s.blobs.every((b) => b.cone);
  const wide = Math.max(...s.blobs.map((b) => Math.hypot(b.x, b.z) + Math.max(b.rx, b.rz))) * 0.96;
  // A vine is long rather than round.
  const deep = s.blobs.length === 1 ? s.blobs[0]!.rz : wide;
  if (pointed) return joined([spire(s, lo, hi, wide), stem(s)]);
  const g: BufferGeometry = new IcosahedronGeometry(1, 1);
  g.deleteAttribute('uv');
  const pos = g.getAttribute('position') as BufferAttribute;
  const nor = new Float32Array(pos.count * 3);
  const col: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    const bump = 1 + 0.3 * noise2(x * 2.1 + 3, z * 2.1 + y * 1.7, 87);
    const k = bump;
    const up = lerp(lo, hi, (y * bump + 1) / 2);
    pos.setXYZ(i, x * wide * k, up, z * deep * k);
    nor.set([x, y, z], i * 3);
    crownColor(s, up, 0.04, col);
  }
  g.setAttribute('normal', new BufferAttribute(nor, 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col.map((c) => c * 1.1)), 3));
  plain(g);
  if (!s.trunk || lo < 1.2) return joined([g]);
  return joined([g, stem(s)]);
}

/** What little can be seen of a trunk from there. */
function stem(s: Species): BufferGeometry {
  const t = new GeoBuilder(false);
  const { height, r0, r1, color } = s.trunk!;
  t.cylinder(0, -0.6, 0, r0, height, r1, 3, rgb(color), { cap: false });
  return plain(t.build().toNonIndexed());
}

/** Two skirts one over the other, which is all that is left of a fir. */
function spire(s: Species, lo: number, hi: number, wide: number): BufferGeometry {
  const g = new GeoBuilder(false);
  const tint = (y: number): Rgb => {
    const c: number[] = [];
    crownColor(s, y, 0.04, c);
    return [c[0]! * 1.1, c[1]! * 1.1, c[2]! * 1.1];
  };
  const skirts = [
    [lo, lerp(lo, hi, 0.68), wide],
    [lerp(lo, hi, 0.4), hi, wide * 0.68],
  ] as const;
  for (const [y0, y1, r] of skirts) {
    g.cylinder(0, y0, 0, r, y1, 0.02, 7, tint(y0), { cap: false, top: tint(y1) });
  }
  return plain(g.build().toNonIndexed());
}

/** The same in little more than half the room: there are millions of corners to fetch in every frame. */
function packed(bare: Bare): Bare {
  const attributes = bare.attributes.map((a) => {
    const n = a.array.length / a.size;
    const small = (array: Int8Array | Uint16Array, size: number, most: number): typeof a => {
      for (let i = 0; i < n; i++)
        for (let k = 0; k < a.size; k++)
          array[i * size + k] = Math.round(Math.max(-1, Math.min(1, a.array[i * a.size + k]!)) * most);
      return { ...a, array, size, normalized: true };
    };
    if (a.name === 'normal') return small(new Int8Array(n * 4), 4, 127);
    if (a.name === 'uv') return small(new Uint16Array(n * 2), 2, 65535);
    return a;
  });
  return { ...bare, attributes };
}

/** Every kind of tree at each of its distances, the nearest first; and then what throws its shadow. */
export type Trees = Record<TreeKind, Bare[]>;

export const layTrees = (): Trees =>
  Object.fromEntries(
    (Object.keys(SPECIES) as TreeKind[]).map((kind) => [
      kind,
      [
        ...CUTS.map((_, level) => treeGeometry(kind, level)),
        speckGeometry(kind),
        treeGeometry(kind, 2, SPECIES[kind].forks ? DAPPLED : SHADE),
      ].map((g) => packed(strip(g))),
    ]),
  ) as Trees;

/** What trees are made of, trunks and leaves alike. */
export const leafMaterial = (): MeshLambertMaterial =>
  surfaceMaterial({
    mottle: 0.05,
    // Boughs catch more of it than walls do.
    snow: 1.3,
    sway: 0.006,
    unflipped: true,
    side: DoubleSide,
    map: leafSheet(),
    alphaTest: 0.5,
    alphaToCoverage: true,
  });

/**
 * One kind of tree at all its distances. The leaves are drawn twice over into the shadows, where nobody can tell
 * one from another, so what throws those is the tree as it looks from afar.
 */
export function treeLevels(models: readonly Bare[], material: MeshLambertMaterial): Level[] {
  const shapes = models.map(dress);
  const shade = { near: shapes.pop()!, far: shapes.at(-1)! };
  return shapes.map((geometry, i) => ({ models: [{ geometry, material }], casts: i < 2, shade }));
}

/** All trees, with leaves and roundness lost by distance. */
export class Foliage {
  private readonly field = new InstanceField();
  readonly group = this.field.group;
  private readonly stocks = new Map<TreeKind, Stock>();
  /** Which of its kind each tree is. */
  private readonly nth: number[] = [];

  constructor(
    private readonly trees: readonly Tree[],
    models: Trees,
  ) {
    const material = leafMaterial();
    const kinds = new Map<TreeKind, Copy[]>();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const other = new Color();
    for (const t of trees) {
      const [lo, hi] = SPECIES[t.kind].tints;
      q.setFromAxisAngle(up, t.rot);
      const h = t.scale * (0.92 + ((t.tint * 7.3) % 1) * 0.2);
      const matrix = new Matrix4().compose(new Vector3(t.x, t.y, t.z), q, new Vector3(t.scale, h, t.scale));
      const color = new Color(lo).lerp(other.setHex(hi), t.tint);
      color.multiplyScalar(0.9 + ((t.tint * 13.7) % 1) * 0.22);
      const list = kinds.get(t.kind) ?? [];
      this.nth.push(list.length);
      list.push({ matrix, color });
      kinds.set(t.kind, list);
    }
    for (const [kind, copies] of kinds) {
      this.stocks.set(kind, this.field.add(copies, treeLevels(models[kind], material)));
    }
  }

  /** Fells one of the trees, and returns it standing at the origin. */
  take(i: number): Group {
    return this.stocks.get(this.trees[i]!.kind)!.take(this.nth[i]!);
  }

  restore(): void {
    this.field.restore();
  }

  /** How far loose leaves, round crowns and simple crowns carry, and the share of trees far off. */
  setDistances(crowns: readonly [number, number, number], forest: number, shadows: number): void {
    this.field.setLimits([...crowns, HORIZON.value * 1.2], shadows, forest);
  }

  update(camera: PerspectiveCamera): void {
    this.field.update(camera);
  }
}
