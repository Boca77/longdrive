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
import { rgb, GeoBuilder, type P3, type Rgb } from './geo';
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
      blob(0, 4.5, 0, 1.95, 1.75),
      blob(1.25, 3.9, 0.5, 1.3, 1.1),
      blob(-1.1, 4.0, -0.7, 1.35, 1.15),
      blob(0.1, 3.7, -1.25, 1.2, 1.0),
      blob(-0.4, 3.75, 1.3, 1.25, 1.05),
    ],
    trunk: { height: 3.6, r0: 0.24, r1: 0.15, color: 0x8a6048 },
    low: 0x5c7d38,
    high: 0xa9bf4c,
    spray: 'broad',
    size: 0.72,
    tints: [0xf0f7d8, 0xffefc2],
  },
  cypress: {
    blobs: [blob(0, 1.9, 0, 0.78, 1.7), blob(0, 4.1, 0, 0.72, 2.3), blob(0, 6.3, 0, 0.42, 1.9)],
    trunk: { height: 1, r0: 0.16, r1: 0.14, color: 0x7d5844 },
    low: 0x3c5f3f,
    high: 0x7c9a4c,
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
    low: 0x466b40,
    high: 0x8fae4f,
    spray: 'needle',
    size: 0.72,
    tints: [0xeef6dd, 0xfff2cf],
  },
  olive: {
    blobs: [blob(0, 2.6, 0, 1.3, 1.0), blob(0.8, 2.2, 0.4, 0.85, 0.7), blob(-0.75, 2.3, -0.4, 0.9, 0.72)],
    trunk: { height: 2, r0: 0.21, r1: 0.13, color: 0x85695a },
    low: 0x758a5e,
    high: 0xbcc58a,
    spray: 'narrow',
    size: 0.55,
    tints: [0xf2f7ea, 0xfff6dd],
  },
  bush: {
    blobs: [blob(0, 0.55, 0, 0.95, 0.7), blob(0.7, 0.4, 0.3, 0.6, 0.5), blob(-0.6, 0.42, -0.3, 0.65, 0.52)],
    trunk: null,
    low: 0x5f7c3a,
    high: 0xb0bd50,
    spray: 'small',
    size: 0.42,
    tints: [0xf0f7d8, 0xffe9b5],
  },
  vine: {
    blobs: [blob(0, 0.95, 0, 1.5, 0.42, 0.42)],
    trunk: null,
    low: 0x5d7b34,
    high: 0xaec04a,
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
    trunk: { height: 4.6, r0: 0.46, r1: 0.26, color: 0x7f5b48 },
    low: 0x4f6c33,
    high: 0x9cb048,
    spray: 'broad',
    size: 0.95,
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
    low: 0x6d8a3c,
    high: 0xc9ca55,
    spray: 'small',
    size: 0.6,
    tints: [0xf6f8d8, 0xffeaa8],
  },
  fir: {
    blobs: [cone(2.9, 2.35, 1.9), cone(5.1, 1.85, 1.9), cone(7.2, 1.35, 1.8), cone(9.3, 0.85, 1.8)],
    trunk: { height: 2.2, r0: 0.25, r1: 0.2, color: 0x7a5646 },
    low: 0x2f5245,
    high: 0x7b9a55,
    spray: 'tuft',
    size: 0.8,
    tints: [0xe6f3ea, 0xfff2cc],
  },
  citrus: {
    blobs: [blob(0, 2.1, 0, 1.3, 1.15), blob(0.55, 1.9, 0.45, 0.85, 0.8), blob(-0.5, 1.95, -0.5, 0.9, 0.8)],
    trunk: { height: 1.3, r0: 0.12, r1: 0.1, color: 0x8a6550 },
    low: 0x44703a,
    high: 0x96b448,
    spray: 'small',
    size: 0.5,
    tints: [0xf0f8dc, 0xfff2c4],
    dots: { colors: [0xf59a23, 0xf7b733, 0xee7f22], count: 34, size: 0.12 },
  },
  almond: {
    blobs: [blob(0, 2.7, 0, 1.4, 1.05), blob(0.9, 2.4, 0.5, 0.95, 0.75), blob(-0.85, 2.5, -0.5, 1.0, 0.8)],
    trunk: { height: 2, r0: 0.16, r1: 0.12, color: 0x6e4f48 },
    low: 0xd98f9d,
    high: 0xfde3dc,
    spray: 'small',
    size: 0.52,
    tints: [0xffffff, 0xffeef2],
  },
  oleander: {
    blobs: [blob(0, 1.1, 0, 1.0, 1.1), blob(0.65, 0.9, 0.3, 0.7, 0.85), blob(-0.6, 0.95, -0.3, 0.7, 0.9)],
    trunk: null,
    low: 0x54783f,
    high: 0x9fb557,
    spray: 'narrow',
    size: 0.48,
    tints: [0xf4f8e2, 0xfff2cc],
    dots: { colors: [0xf26d8d, 0xf9a3b4, 0xfde8e4], count: 46, size: 0.15 },
  },
  palm: {
    blobs: [blob(0, 7.4, 0, 0.5, 0.45)],
    trunk: { height: 7.3, r0: 0.27, r1: 0.19, color: 0xa88565 },
    low: 0x4f7a3c,
    high: 0xa9bd50,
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
  { share: 0.52, grow: 1.32, detail: 1 },
  { share: 0.2, grow: 1.95, detail: 1 },
];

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
function core(s: Species, detail: number, bare: boolean): BufferGeometry[] {
  const cy = s.blobs.reduce((a, b) => a + b.y, 0) / s.blobs.length;
  const deep = bare ? 1.15 : 0.72;
  return s.blobs.map((b, n) => {
    const g = new IcosahedronGeometry(1, detail);
    g.deleteAttribute('uv');
    const pos = g.getAttribute('position') as BufferAttribute;
    const nor = new Float32Array(pos.count * 3);
    const col: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const bump = (bare ? 1 : 0.84) + 0.13 * noise2(px * 2.3 + n * 5, pz * 2.3 + py * 1.9, 80 + n);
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
    return plain(g);
  });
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
  const cy = s.blobs.reduce((a, b) => a + b.y, 0) / s.blobs.length;
  const size = s.size * cut.grow;
  s.blobs.forEach((b, bi) => {
    const area = (4 * Math.PI * (b.rx * b.rz + b.rx * b.ry + b.ry * b.rz)) / 3;
    const count = Math.max(4, Math.round(((area / (4 * s.size * s.size)) * 1.9 + 3) * cut.share));
    for (let k = 0; k < count; k++) {
      const y = 1 - 2 * ((k + 0.5) / count);
      const r = Math.sqrt(1 - y * y);
      const a = k * 2.39996 + bi;
      n.set(Math.cos(a) * r, y, Math.sin(a) * r);
      const [cx, cyy, cz] = onBlob(b, n.x, n.y, n.z, rng.range(0.88, 1.02));
      // Leaves inside a neighbouring blob are never seen.
      const buried = s.blobs.some(
        (o) =>
          o !== b &&
          !o.cone &&
          ((cx - o.x) / o.rx) ** 2 + ((cyy - o.y) / o.ry) ** 2 + ((cz - o.z) / o.rz) ** 2 < 0.62,
      );
      const luck = [rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1), rng.range(0.82, 1.2)] as const;
      const jitter = rng.range(-0.2, 0.26);
      if (buried) continue;
      f.set(luck[0], luck[1], luck[2]).multiplyScalar(0.62).add(n).normalize();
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

/** A tree at one of the first three distances. */
function treeGeometry(kind: TreeKind, level: number): BufferGeometry {
  const s = SPECIES[kind];
  const cut = CUTS[level]!;
  const parts = s.size ? [...core(s, cut.detail, false), sprays(kind, cut)] : core(s, cut.detail, true);
  if (s.trunk) {
    const t = new GeoBuilder(false);
    const c = rgb(s.trunk.color);
    const top: Rgb = [c[0] * 0.55, c[1] * 0.55, c[2] * 0.6];
    const sides = level > 1 ? 5 : 9;
    if (level < 2) t.cylinder(0, -0.6, 0, s.trunk.r0 * 1.7, 0.35, s.trunk.r0, sides, c, { cap: false });
    t.cylinder(0, level < 2 ? 0.35 : -0.6, 0, s.trunk.r0, s.trunk.height, s.trunk.r1, sides, c, {
      cap: false,
      top: s.fronds ? c : top,
    });
    // Boughs reaching up into the crown.
    if (level < 2 && !s.fronds && s.blobs.length > 2 && !s.blobs[0]!.cone) {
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

/** Every kind of tree at each of its distances, the nearest first. */
export type Trees = Record<TreeKind, Bare[]>;

export const layTrees = (): Trees =>
  Object.fromEntries(
    (Object.keys(SPECIES) as TreeKind[]).map((kind) => [
      kind,
      [...CUTS.map((_, level) => treeGeometry(kind, level)), speckGeometry(kind)].map(strip),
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
      const levels = models[kind].map((model, i): Level => ({
        models: [{ geometry: dress(model), material }],
        casts: i < 2,
      }));
      this.stocks.set(kind, this.field.add(copies, levels));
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
