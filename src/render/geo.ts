import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  type Material,
  Mesh,
  Sphere,
  Vector3,
} from 'three';
import { clamp01 } from '../core/math';

export type Rgb = readonly [number, number, number];

const cache = new Map<number, Rgb>();
const scratch = new Color();

/** sRGB hex to linear working-space RGB, cached. */
export function rgb(hex: number): Rgb {
  let c = cache.get(hex);
  if (!c) {
    scratch.setHex(hex);
    c = [scratch.r, scratch.g, scratch.b];
    cache.set(hex, c);
  }
  return c;
}

export const shade = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];
export const blend = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

export type P3 = readonly [number, number, number];

/** Rigid transform: rotate about y (x towards z), then translate. */
export interface Frame {
  x: number;
  y: number;
  z: number;
  cos: number;
  sin: number;
}

export const frame = (x: number, y: number, z: number, angle = 0): Frame => ({
  x,
  y,
  z,
  cos: Math.cos(angle),
  sin: Math.sin(angle),
});

const IDENTITY = frame(0, 0, 0);

/** Twice the room, with everything still in its place. */
function grown<T extends Float32Array | Int8Array | Uint16Array | Uint32Array>(old: T): T {
  const next = new (old.constructor as new (n: number) => T)(old.length * 2);
  next.set(old);
  return next;
}

/** A statue that is asked for by name: where its feet are, which way it looks, how large it is and of what colour. */
export interface Cast {
  name: string;
  x: number;
  y: number;
  z: number;
  turn: number;
  size: number;
  c: Rgb;
}

/** Points a builder has room for at first. */
const ROOM = 64;

/**
 * Accumulates flat-shaded, vertex-coloured triangles.
 *
 * Millions of points go through here while the world is being built, so they are written straight
 * into the form the graphics card takes: normals in bytes and colours in 16 bits, four to a point.
 */
export class GeoBuilder {
  private pos = new Float32Array(ROOM * 3);
  private nor = new Int8Array(ROOM * 4);
  private col = new Uint16Array(ROOM * 4);
  private idx = new Uint32Array(ROOM * 3);
  /** Points and corners so far. */
  private points = 0;
  private corners = 0;
  /** Normals and colours in full, for a builder made to be merged with other geometry. */
  private readonly full: { nor: Float32Array; col: Float32Array } | null;
  /** Which corners belong to things that can be taken away again: `[from, count]` by name. */
  private readonly pieces = new Map<string, [number, number]>();
  private open: { name: string; from: number } | null = null;
  /** What stands among all that, but is made elsewhere. */
  readonly casts: Cast[] = [];
  /** Current transform applied to incoming points. */
  at: Frame = IDENTITY;
  /** How strongly incoming points shine once the lamps are on, 0..1. */
  glow = 0;

  /** `packed` off keeps normals and colours in floats, which merging needs, and then nothing glows. */
  constructor(packed = true) {
    this.full = packed ? null : { nor: new Float32Array(ROOM * 3), col: new Float32Array(ROOM * 3) };
  }

  get empty(): boolean {
    return this.corners === 0;
  }

  /** Starts all over again. */
  clear(): void {
    this.points = this.corners = 0;
    this.open = null;
    this.pieces.clear();
    this.casts.length = 0;
    this.reset();
  }

  reset(): void {
    this.at = IDENTITY;
    this.glow = 0;
    this.mark(null);
  }

  /** Everything from here to the next mark or reset can be taken away by this name. */
  mark(name: string | null): void {
    const { open } = this;
    if (open && this.corners > open.from) {
      this.pieces.set(open.name, [open.from, this.corners - open.from]);
    }
    this.open = name === null ? null : { name, from: this.corners };
  }

  vertex(p: P3, n: P3, c: Rgb): number {
    const { x, y, z, cos, sin } = this.at;
    const i = this.points++;
    if (i * 4 === this.nor.length) this.enlarge();
    const { pos, nor, col, full } = this;
    const px = p[0];
    const pz = p[2];
    pos[i * 3] = x + px * cos - pz * sin;
    pos[i * 3 + 1] = y + p[1];
    pos[i * 3 + 2] = z + px * sin + pz * cos;
    let nx = n[0] * cos - n[2] * sin;
    let ny = n[1];
    let nz = n[0] * sin + n[2] * cos;
    // Where a shape is pinched to a point it faces no way at all, which shaders cannot cope with.
    if (!(nx * nx + ny * ny + nz * nz > 1e-6)) {
      nx = nz = 0;
      ny = 1;
    }
    nor[i * 4] = Math.round(nx * 127);
    nor[i * 4 + 1] = Math.round(ny * 127);
    nor[i * 4 + 2] = Math.round(nz * 127);
    col[i * 4] = Math.round(clamp01(c[0]) * 65535);
    col[i * 4 + 1] = Math.round(clamp01(c[1]) * 65535);
    col[i * 4 + 2] = Math.round(clamp01(c[2]) * 65535);
    col[i * 4 + 3] = Math.round(clamp01(1 - this.glow) * 65535);
    if (full) {
      full.nor[i * 3] = nx;
      full.nor[i * 3 + 1] = ny;
      full.nor[i * 3 + 2] = nz;
      full.col.set(c, i * 3);
    }
    return i;
  }

  private enlarge(): void {
    this.pos = grown(this.pos);
    this.nor = grown(this.nor);
    this.col = grown(this.col);
    if (!this.full) return;
    this.full.nor = grown(this.full.nor);
    this.full.col = grown(this.full.col);
  }

  face(a: number, b: number, c: number): void {
    const k = this.corners;
    if (k + 3 > this.idx.length) this.idx = grown(this.idx);
    this.idx[k] = a;
    this.idx[k + 1] = b;
    this.idx[k + 2] = c;
    this.corners = k + 3;
  }

  /** Counter-clockwise quad. `bottom` colours a and b, `top` colours c and d. */
  quad(a: P3, b: P3, c: P3, d: P3, bottom: Rgb, top: Rgb = bottom): void {
    const n = normalOf(a, b, c, d);
    const i = this.vertex(a, n, bottom);
    this.vertex(b, n, bottom);
    this.vertex(c, n, top);
    this.vertex(d, n, top);
    this.face(i, i + 1, i + 2);
    this.face(i, i + 2, i + 3);
  }

  tri(a: P3, b: P3, c: P3, color: Rgb, apex: Rgb = color): void {
    const n = normalOf(a, b, c, c);
    const i = this.vertex(a, n, color);
    this.vertex(b, n, color);
    this.vertex(c, n, apex);
    this.face(i, i + 1, i + 2);
  }

  /** Axis-aligned box in the current frame. Omits the bottom unless asked. */
  box(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    color: Rgb,
    opts: { bottom?: boolean; top?: Rgb; base?: Rgb } = {},
  ): void {
    const base = opts.base ?? color;
    const top = opts.top ?? color;
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], base, color);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], base, color);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], base, color);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], base, color);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], top);
    if (opts.bottom) {
      this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], shade(base, 0.8));
    }
  }

  /** Vertical tapered cylinder with smooth sides. */
  cylinder(
    x: number,
    y0: number,
    z: number,
    r0: number,
    y1: number,
    r1: number,
    sides: number,
    color: Rgb,
    opts: { cap?: boolean; top?: Rgb; capColor?: Rgb } = {},
  ): void {
    const top = opts.top ?? color;
    const slope = (r0 - r1) / Math.max(1e-4, y1 - y0);
    const l = Math.hypot(1, slope);
    const start = this.points;
    for (let i = 0; i <= sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const n: P3 = [c / l, slope / l, s / l];
      this.vertex([x + c * r0, y0, z + s * r0], n, color);
      this.vertex([x + c * r1, y1, z + s * r1], n, top);
    }
    for (let i = 0; i < sides; i++) {
      const k = start + i * 2;
      this.face(k, k + 1, k + 3);
      this.face(k, k + 3, k + 2);
    }
    if (opts.cap !== false && r1 > 1e-3) {
      const cc = opts.capColor ?? top;
      const up: P3 = [0, 1, 0];
      const m = this.vertex([x, y1, z], up, cc);
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * Math.PI * 2;
        this.vertex([x + Math.cos(a) * r1, y1, z + Math.sin(a) * r1], up, cc);
      }
      for (let i = 0; i < sides; i++) this.face(m, m + i + 2, m + i + 1);
    }
  }

  /** Square beam between two points. */
  beam(a: P3, b: P3, half: number, color: Rgb): void {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const l = Math.hypot(dx, dy, dz) || 1;
    const flat = Math.hypot(dx, dz);
    const sx = flat > 1e-4 ? -dz / flat : 1;
    const sz = flat > 1e-4 ? dx / flat : 0;
    // Second axis: direction x side.
    const ux = (dy * sz) / l;
    const uy = (dz * sx - dx * sz) / l;
    const uz = (-dy * sx) / l;
    const corner = (p: P3, i: number, j: number): P3 => [
      p[0] + (sx * i + ux * j) * half,
      p[1] + uy * j * half,
      p[2] + (sz * i + uz * j) * half,
    ];
    const ring = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const;
    for (let k = 0; k < 4; k++) {
      const [i0, j0] = ring[k]!;
      const [i1, j1] = ring[(k + 1) % 4]!;
      this.quad(corner(a, i0, j0), corner(a, i1, j1), corner(b, i1, j1), corner(b, i0, j0), color);
    }
    this.quad(corner(a, -1, -1), corner(a, -1, 1), corner(a, 1, 1), corner(a, 1, -1), color);
    this.quad(corner(b, -1, -1), corner(b, 1, -1), corner(b, 1, 1), corner(b, -1, 1), color);
  }

  /** Asks for a statue, see `src/skopje/figures.ts`. */
  cast(name: string, x: number, y: number, z: number, turn: number, size: number, c: Rgb): void {
    const { at } = this;
    this.casts.push({
      name,
      x: at.x + x * at.cos - z * at.sin,
      y: at.y + y,
      z: at.z + x * at.sin + z * at.cos,
      turn: turn + Math.atan2(at.sin, at.cos),
      size,
      c,
    });
  }

  /** Copies in everything from another builder, with its colours multiplied by `tint`. */
  append(o: GeoBuilder, tint: Rgb = [1, 1, 1]): void {
    this.casts.push(...o.casts);
    const base = this.points;
    this.points += o.points;
    while (this.points * 4 > this.nor.length) this.enlarge();
    this.pos.set(o.pos.subarray(0, o.points * 3), base * 3);
    this.nor.set(o.nor.subarray(0, o.points * 4), base * 4);
    for (let i = 0; i < o.points * 4; i++) {
      const v = o.col[i]!;
      this.col[base * 4 + i] = i % 4 === 3 ? v : Math.min(65535, Math.round(v * tint[(i % 4) as 0 | 1 | 2]));
    }
    for (let i = 0; i < o.corners; i += 3) {
      this.face(base + o.idx[i]!, base + o.idx[i + 1]!, base + o.idx[i + 2]!);
    }
  }

  build(): BufferGeometry {
    this.mark(null);
    const { points, corners, full } = this;
    const g = new BufferGeometry();
    if (this.pieces.size) g.userData['pieces'] = this.pieces;
    const pos = this.pos.slice(0, points * 3);
    g.setAttribute('position', new BufferAttribute(pos, 3));
    if (full) {
      g.setAttribute('normal', new BufferAttribute(full.nor.slice(0, points * 3), 3));
      g.setAttribute('color', new BufferAttribute(full.col.slice(0, points * 3), 3));
    } else {
      g.setAttribute('normal', new BufferAttribute(this.nor.slice(0, points * 4), 4, true));
      g.setAttribute('color', new BufferAttribute(this.col.slice(0, points * 4), 4, true));
    }
    const idx = this.idx.subarray(0, corners);
    g.setIndex(new BufferAttribute(points > 65535 ? idx.slice() : new Uint16Array(idx), 1));
    enclose(g, pos);
    return g;
  }
}

/** Works out the box and the sphere round a geometry, as three.js would, only much faster. */
export function enclose(g: BufferGeometry, pos: Float32Array): void {
  let [x0, y0, z0, x1, y1, z1] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i]!;
    const y = pos[i + 1]!;
    const z = pos[i + 2]!;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  const box = new Box3(new Vector3(x0, y0, z0), new Vector3(x1, y1, z1));
  const centre = box.getCenter(new Vector3());
  let most = 0;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i]! - centre.x;
    const y = pos[i + 1]! - centre.y;
    const z = pos[i + 2]! - centre.z;
    most = Math.max(most, x * x + y * y + z * z);
  }
  g.boundingBox = box;
  g.boundingSphere = new Sphere(centre, Math.sqrt(most));
}

function normalOf(a: P3, b: P3, c: P3, d: P3): P3 {
  // Diagonals give a stable normal even for slightly bent or degenerate quads.
  const ux = c[0] - a[0];
  const uy = c[1] - a[1];
  const uz = c[2] - a[2];
  let vx = d[0] - b[0];
  let vy = d[1] - b[1];
  let vz = d[2] - b[2];
  if (c === d) {
    vx = c[0] - b[0];
    vy = c[1] - b[1];
    vz = c[2] - b[2];
  }
  const x = uy * vz - uz * vy;
  const y = uz * vx - ux * vz;
  const z = ux * vy - uy * vx;
  const l = Math.sqrt(x * x + y * y + z * z) || 1;
  return [x / l, y / l, z / l];
}

/** What a few builders hold, drawn as one thing with its origin at a point of the map. */
export function gathered(
  chunks: readonly ChunkedBuilder[],
  at: { x: number; y: number; z: number },
  material: Material,
): Group {
  const out = new Group();
  for (const geometry of chunks.flatMap((c) => c.build())) {
    geometry.userData['own'] = true;
    const mesh = new Mesh(geometry, material);
    mesh.position.set(-at.x, -at.y, -at.z);
    mesh.castShadow = mesh.receiveShadow = true;
    out.add(mesh);
  }
  return out;
}

/** A part of the map, for sharing work out: its squares are dealt to `of` hands, and this is number `k`. */
export interface Part {
  k: number;
  of: number;
  /** Only the squares about a place, or only those that are not. */
  round?: { x: number; z: number; r: number; inside: boolean };
}

/** A part of the map, and the size of the squares it is made of. */
export interface Share extends Part {
  size: number;
}

/** Everything put in here is gone at once. */
class Nowhere extends GeoBuilder {
  override vertex(): number {
    return 0;
  }
  override face(): void {
    // Not kept.
  }
  override quad(): void {
    // Nor this.
  }
  override tri(): void {
    // Nor this.
  }
}

/** One builder per square of the map, so the GPU only sees what is near the view. */
export class ChunkedBuilder {
  readonly chunks = new Map<number, GeoBuilder>();
  /** Takes what belongs to somebody else's share. */
  private readonly bin = new Nowhere();

  constructor(
    readonly size: number,
    /** Which squares to keep, all of them if not given. */
    private readonly share?: Share,
  ) {}

  /** Whether anything within `pad` metres of a place would be kept. */
  keeps(x: number, z: number, pad = 0): boolean {
    if (!this.share) return true;
    const { k, of, size, round } = this.share;
    for (let i = Math.floor((x - pad) / size); i <= Math.floor((x + pad) / size); i++) {
      for (let j = Math.floor((z - pad) / size); j <= Math.floor((z + pad) / size); j++) {
        // Next to each other in turn, as what there is to do comes in patches.
        if ((((i + j * 2) % of) + of) % of !== k) continue;
        if (!round) return true;
        const [dx, dz] = [(i + 0.5) * size - round.x, (j + 0.5) * size - round.z];
        if (dx * dx + dz * dz < round.r * round.r === round.inside) return true;
      }
    }
    return false;
  }

  for(x: number, z: number): GeoBuilder {
    if (!this.keeps(x, z)) {
      this.bin.reset();
      return this.bin;
    }
    const key = (Math.floor(x / this.size) + 512) * 4096 + Math.floor(z / this.size) + 512;
    let b = this.chunks.get(key);
    if (!b) {
      b = new GeoBuilder();
      this.chunks.set(key, b);
    }
    b.reset();
    return b;
  }

  build(): BufferGeometry[] {
    return this.buildPlaced().map((c) => c.geometry);
  }

  /** Geometry with the centre of each chunk, for distance checks. */
  buildPlaced(): { x: number; z: number; geometry: BufferGeometry }[] {
    return [...this.chunks]
      .filter(([, b]) => !b.empty)
      .map(([key, b]) => ({
        x: (Math.floor(key / 4096) - 512 + 0.5) * this.size,
        z: ((key % 4096) - 512 + 0.5) * this.size,
        geometry: b.build(),
      }));
  }
}
