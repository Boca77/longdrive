import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Quaternion,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp01, lerp, noise2, Rng } from '../core/math';
import type { Tree, TreeKind } from '../world/scatter';
import { rgb, GeoBuilder, type Rgb } from './geo';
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
  leaves: number;
  leafSize: number;
  /** Instance tint range. */
  tints: readonly [number, number];
  /** Detail of the solid core. */
  detail: number;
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

const SPECIES: Record<TreeKind, Species> = {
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
    leaves: 330,
    leafSize: 0.34,
    tints: [0xf0f7d8, 0xffefc2],
    detail: 2,
  },
  cypress: {
    blobs: [blob(0, 1.9, 0, 0.78, 1.7), blob(0, 4.1, 0, 0.72, 2.3), blob(0, 6.3, 0, 0.42, 1.9)],
    trunk: { height: 1, r0: 0.16, r1: 0.14, color: 0x7d5844 },
    low: 0x3c5f3f,
    high: 0x7c9a4c,
    leaves: 210,
    leafSize: 0.27,
    tints: [0xe9f5e4, 0xfff4d4],
    detail: 2,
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
    leaves: 330,
    leafSize: 0.34,
    tints: [0xeef6dd, 0xfff2cf],
    detail: 2,
  },
  olive: {
    blobs: [blob(0, 2.6, 0, 1.3, 1.0), blob(0.8, 2.2, 0.4, 0.85, 0.7), blob(-0.75, 2.3, -0.4, 0.9, 0.72)],
    trunk: { height: 2, r0: 0.21, r1: 0.13, color: 0x85695a },
    low: 0x758a5e,
    high: 0xbcc58a,
    leaves: 170,
    leafSize: 0.25,
    tints: [0xf2f7ea, 0xfff6dd],
    detail: 1,
  },
  bush: {
    blobs: [blob(0, 0.55, 0, 0.95, 0.7), blob(0.7, 0.4, 0.3, 0.6, 0.5), blob(-0.6, 0.42, -0.3, 0.65, 0.52)],
    trunk: null,
    low: 0x5f7c3a,
    high: 0xb0bd50,
    leaves: 110,
    leafSize: 0.24,
    tints: [0xf0f7d8, 0xffe9b5],
    detail: 1,
  },
  vine: {
    blobs: [blob(0, 0.95, 0, 1.5, 0.42, 0.42)],
    trunk: null,
    low: 0x5d7b34,
    high: 0xaec04a,
    leaves: 44,
    leafSize: 0.27,
    tints: [0xf4f8dc, 0xffe7ae],
    detail: 1,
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
    leaves: 460,
    leafSize: 0.42,
    tints: [0xf0f6dc, 0xffe6b0],
    detail: 2,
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
    leaves: 330,
    leafSize: 0.29,
    tints: [0xf6f8d8, 0xffeaa8],
    detail: 2,
  },
  fir: {
    blobs: [cone(2.9, 2.35, 1.9), cone(5.1, 1.85, 1.9), cone(7.2, 1.35, 1.8), cone(9.3, 0.85, 1.8)],
    trunk: { height: 2.2, r0: 0.25, r1: 0.2, color: 0x7a5646 },
    low: 0x2f5245,
    high: 0x7b9a55,
    leaves: 300,
    leafSize: 0.34,
    tints: [0xe6f3ea, 0xfff2cc],
    detail: 2,
  },
  citrus: {
    blobs: [blob(0, 2.1, 0, 1.3, 1.15), blob(0.55, 1.9, 0.45, 0.85, 0.8), blob(-0.5, 1.95, -0.5, 0.9, 0.8)],
    trunk: { height: 1.3, r0: 0.12, r1: 0.1, color: 0x8a6550 },
    low: 0x44703a,
    high: 0x96b448,
    leaves: 190,
    leafSize: 0.24,
    tints: [0xf0f8dc, 0xfff2c4],
    detail: 1,
    dots: { colors: [0xf59a23, 0xf7b733, 0xee7f22], count: 34, size: 0.12 },
  },
  almond: {
    blobs: [blob(0, 2.7, 0, 1.4, 1.05), blob(0.9, 2.4, 0.5, 0.95, 0.75), blob(-0.85, 2.5, -0.5, 1.0, 0.8)],
    trunk: { height: 2, r0: 0.16, r1: 0.12, color: 0x6e4f48 },
    low: 0xd98f9d,
    high: 0xfde3dc,
    leaves: 210,
    leafSize: 0.2,
    tints: [0xffffff, 0xffeef2],
    detail: 1,
  },
  oleander: {
    blobs: [blob(0, 1.1, 0, 1.0, 1.1), blob(0.65, 0.9, 0.3, 0.7, 0.85), blob(-0.6, 0.95, -0.3, 0.7, 0.9)],
    trunk: null,
    low: 0x54783f,
    high: 0x9fb557,
    leaves: 120,
    leafSize: 0.27,
    tints: [0xf4f8e2, 0xfff2cc],
    detail: 1,
    dots: { colors: [0xf26d8d, 0xf9a3b4, 0xfde8e4], count: 46, size: 0.15 },
  },
  palm: {
    blobs: [blob(0, 7.4, 0, 0.5, 0.45)],
    trunk: { height: 7.3, r0: 0.27, r1: 0.19, color: 0xa88565 },
    low: 0x4f7a3c,
    high: 0xa9bd50,
    leaves: 0,
    leafSize: 0.3,
    tints: [0xf4f8dc, 0xffefc0],
    detail: 1,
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
  const g = new GeoBuilder();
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
  return g.build(false).toNonIndexed();
}

/** Arching feather leaves, in two tiers. */
function frondGeometry(s: Species, coarse: boolean): BufferGeometry {
  const g = new GeoBuilder();
  const rng = new Rng(88);
  const n = 17;
  const cuts = coarse ? 3 : 6;
  for (let i = 0; i < n; i++) {
    const a = i * 2.39996;
    const rise = i < 6 ? 1.25 : i < 12 ? 0.55 : -0.25;
    const length = rng.range(2.5, 3.1);
    const at = (t: number): [number, number, number] => [
      Math.cos(a) * length * (t - 0.12 * t * t),
      7.45 + rise * Math.sin(t * 2.0) - 1.75 * t * t,
      Math.sin(a) * length * (t - 0.12 * t * t),
    ];
    const width = (t: number): number => 0.42 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.9)) ** 0.7;
    for (let k = 0; k < cuts; k++) {
      const t0 = k / cuts;
      const t1 = (k + 1) / cuts;
      const p0 = at(t0);
      const p1 = at(t1);
      for (const side of [-1, 1]) {
        const edge = (p: [number, number, number], t: number): [number, number, number] => [
          p[0] - Math.sin(a) * width(t) * side,
          p[1] - width(t) * 0.55,
          p[2] + Math.cos(a) * width(t) * side,
        ];
        const lit = (t: number): Rgb => blendTint(s, 0.35 + 0.6 * t);
        const q0 = edge(p0, t0);
        const q1 = edge(p1, t1);
        const up: [number, number, number] = [-Math.sin(a) * side * 0.5, 0.85, Math.cos(a) * side * 0.5];
        for (const face of [1, -1]) {
          const nn: [number, number, number] = [up[0], up[1], up[2]];
          const c0 = lit(t0);
          const c1 = lit(t1);
          const v = g.vertex(p0, nn, c0);
          g.vertex(p1, nn, c1);
          g.vertex(q1, nn, c1);
          g.vertex(q0, nn, c0);
          if (face > 0) {
            g.face(v, v + 1, v + 2);
            g.face(v, v + 2, v + 3);
          } else {
            g.face(v, v + 2, v + 1);
            g.face(v, v + 3, v + 2);
          }
        }
      }
    }
  }
  return g.build(false).toNonIndexed();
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

/** Solid crown and trunk; the whole tree at a distance. `level` drops that many subdivisions. */
function coreGeometry(kind: TreeKind, level = 0): BufferGeometry {
  const s = SPECIES[kind];
  const parts: BufferGeometry[] = [];
  const cy = s.blobs.reduce((a, b) => a + b.y, 0) / s.blobs.length;
  for (const [n, b] of s.blobs.entries()) {
    const g = new IcosahedronGeometry(1, Math.max(0, s.detail - level));
    g.deleteAttribute('uv');
    const pos = g.getAttribute('position') as BufferAttribute;
    const nor = new Float32Array(pos.count * 3);
    const col: number[] = [];
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const bump = 1 + 0.13 * noise2(px * 2.3 + n * 5, pz * 2.3 + py * 1.9, 80 + n);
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
    g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
    parts.push(g);
  }
  if (s.trunk) {
    const t = new GeoBuilder();
    const c = rgb(s.trunk.color);
    const top: Rgb = [c[0] * 0.55, c[1] * 0.55, c[2] * 0.6];
    const sides = level > 1 ? 4 : 7;
    if (level < 2) t.cylinder(0, -0.6, 0, s.trunk.r0 * 1.25, 0.4, s.trunk.r0, sides, c, { cap: false });
    t.cylinder(0, level < 2 ? 0.4 : -0.6, 0, s.trunk.r0, s.trunk.height, s.trunk.r1, sides, c, {
      cap: false,
      top: s.fronds ? c : top,
    });
    parts.push(t.build(false).toNonIndexed());
  }
  if (s.dots) parts.push(dotGeometry(s, level + 1));
  if (s.fronds) parts.push(frondGeometry(s, level > 0));
  const merged = mergeGeometries(parts);
  if (!merged) throw new Error('Tree parts have mismatched attributes');
  return merged;
}

/** Loose leaves hugging the crown, only drawn nearby. */
function leafGeometry(kind: TreeKind): BufferGeometry {
  const s = SPECIES[kind];
  const rng = new Rng(300 + kind.length * 17 + kind.charCodeAt(0));
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const area = s.blobs.map((b) => b.rx * b.rz + b.rx * b.ry + b.ry * b.rz);
  const total = area.reduce((a, b) => a + b, 0);
  const n = new Vector3();
  const t = new Vector3();
  const u = new Vector3();
  s.blobs.forEach((b, bi) => {
    const count = Math.round((area[bi]! / total) * s.leaves);
    for (let k = 0; k < count; k++) {
      const y = 1 - 2 * ((k + 0.5) / count);
      const r = Math.sqrt(1 - y * y);
      const a = k * 2.39996 + bi;
      n.set(Math.cos(a) * r, y, Math.sin(a) * r);
      const [cx, cy, cz] = onBlob(b, n.x, n.y, n.z, rng.range(0.96, 1.1));
      // Leaves inside a neighbouring blob are never seen.
      const buried = s.blobs.some(
        (o) =>
          o !== b &&
          !o.cone &&
          ((cx - o.x) / o.rx) ** 2 + ((cy - o.y) / o.ry) ** 2 + ((cz - o.z) / o.rz) ** 2 < 0.8,
      );
      if (buried) continue;
      t.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize();
      u.crossVectors(n, t).normalize();
      t.crossVectors(u, n).addScaledVector(n, rng.range(0.25, 0.9)).normalize();
      const len = s.leafSize * rng.range(0.75, 1.3);
      const wid = len * 0.46;
      const base = pos.length / 3;
      // Pointed leaf: base, two shoulders, tip.
      const at = (l: number, w: number): void => {
        pos.push(cx + t.x * l + u.x * w, cy + t.y * l + u.y * w, cz + t.z * l + u.z * w);
      };
      at(-len, 0);
      at(0, wid);
      at(len, 0);
      at(0, -wid);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      const jitter = rng.range(-0.12, 0.26);
      for (let v = 0; v < 4; v++) {
        nor.push(n.x * 0.8, n.y * 0.8 + 0.2, n.z * 0.8);
        crownColor(s, cy, jitter, col);
      }
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setIndex(idx);
  return g;
}

const CHUNK = 128;
/** Past this, crowns are reduced to their simplest shape. */
const DISTANT = 230;

interface FoliageChunk {
  x: number;
  z: number;
  near: InstancedMesh[];
  far: InstancedMesh[];
  distant: InstancedMesh[];
}

/** All trees, instanced per species and map chunk, with leaf detail switched by distance. */
export class Foliage {
  readonly group = new Group();
  private readonly chunks: FoliageChunk[] = [];
  /** Distance at which loose leaves and rounder crowns appear. */
  detailDistance = 150;

  constructor(trees: readonly Tree[]) {
    const coreMaterial = surfaceMaterial({ mottle: 0.1, sway: 0.006 });
    const leafMaterial = surfaceMaterial({ mottle: 0.1, sway: 0.006, unflipped: true, side: 2 });
    const cores = new Map<TreeKind, BufferGeometry>();
    const coarse = new Map<TreeKind, BufferGeometry>();
    const plain = new Map<TreeKind, BufferGeometry>();
    const leaves = new Map<TreeKind, BufferGeometry>();
    const buckets = new Map<string, Tree[]>();
    for (const t of trees) {
      const key = `${Math.floor(t.x / CHUNK)},${Math.floor(t.z / CHUNK)},${t.kind}`;
      const list = buckets.get(key);
      if (list) list.push(t);
      else buckets.set(key, [t]);
    }
    const byCell = new Map<string, FoliageChunk>();
    const m = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    const p = new Vector3();
    const sc = new Vector3();
    const color = new Color();
    const other = new Color();
    for (const [key, list] of buckets) {
      const kind = list[0]!.kind;
      if (!cores.has(kind)) {
        cores.set(kind, coreGeometry(kind));
        coarse.set(kind, coreGeometry(kind, 1));
        plain.set(kind, coreGeometry(kind, 2));
        leaves.set(kind, leafGeometry(kind));
      }
      const core = new InstancedMesh(cores.get(kind), coreMaterial, list.length);
      const leaf = new InstancedMesh(leaves.get(kind), leafMaterial, list.length);
      const [lo, hi] = SPECIES[kind].tints;
      list.forEach((t, i) => {
        q.setFromAxisAngle(up, t.rot);
        const h = t.scale * (0.92 + ((t.tint * 7.3) % 1) * 0.2);
        m.compose(p.set(t.x, t.y, t.z), q, sc.set(t.scale, h, t.scale));
        core.setMatrixAt(i, m);
        color.setHex(lo).lerp(other.setHex(hi), t.tint);
        color.multiplyScalar(0.9 + ((t.tint * 13.7) % 1) * 0.22);
        core.setColorAt(i, color);
      });
      const far = new InstancedMesh(coarse.get(kind), coreMaterial, 0);
      const distant = new InstancedMesh(plain.get(kind), coreMaterial, 0);
      far.count = distant.count = list.length;
      distant.instanceMatrix = core.instanceMatrix;
      distant.instanceColor = core.instanceColor;
      far.instanceMatrix = leaf.instanceMatrix = core.instanceMatrix;
      far.instanceColor = leaf.instanceColor = core.instanceColor;
      core.computeBoundingSphere();
      distant.boundingSphere = far.boundingSphere = leaf.boundingSphere = core.boundingSphere;
      for (const mesh of [core, far]) mesh.castShadow = true;
      const layers = SPECIES[kind].leaves ? [core, far, distant, leaf] : [core, far, distant];
      for (const mesh of layers) {
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        this.group.add(mesh);
      }
      const cell = key.slice(0, key.lastIndexOf(','));
      let chunk = byCell.get(cell);
      if (!chunk) {
        const [cx, cz] = cell.split(',').map(Number) as [number, number];
        chunk = { x: (cx + 0.5) * CHUNK, z: (cz + 0.5) * CHUNK, near: [], far: [], distant: [] };
        byCell.set(cell, chunk);
        this.chunks.push(chunk);
      }
      chunk.near.push(core);
      if (SPECIES[kind].leaves) chunk.near.push(leaf);
      chunk.far.push(far);
      chunk.distant.push(distant);
    }
  }

  update(x: number, z: number): void {
    for (const c of this.chunks) {
      const dx = Math.max(0, Math.abs(c.x - x) - CHUNK / 2);
      const dz = Math.max(0, Math.abs(c.z - z) - CHUNK / 2);
      const d = Math.hypot(dx, dz);
      const near = d < this.detailDistance;
      const distant = d > DISTANT;
      for (const mesh of c.near) mesh.visible = near;
      for (const mesh of c.far) mesh.visible = !near && !distant;
      for (const mesh of c.distant) mesh.visible = !near && distant;
    }
  }
}
