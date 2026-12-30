/** The ground of one square of the city: the land itself, and streets and squares draped over it. */
import { ShapeUtils, Vector2 } from 'three';
import { clamp, hash2, noise2 } from '../core/math';
import type { Bare } from '../render/bake';
import { strip } from '../render/bake';
import { GeoBuilder, type P3, type Rgb, rgb, shade } from '../render/geo';
import { inBazaar, SANDY } from './bazaar';
import { GROWN, KERB, LINE, PAVED, PAVED_RGB, SLEEPER, STEEL } from './look';
import { Lay, LIFT, type Lie, TILE } from './lie';
import { fineness, hasPlateau } from './plateau';
import { COBBLES, inlaid, inlay, onSquare } from './inlay';
import { SAN_FRANCISCO } from './where';
import { LAID, LAND_ROW, type Rings, Stripe, type Tile } from './tile';

/** How deep the edge of a square goes down, so that nobody sees between it and a coarser one. */
const HEM = 7;

/** The land as a grid of so many metres, with a hem round it. */
export function layGround(lie: Lie, x0: number, z0: number, step: number, hem = HEM): Bare {
  const quay = lie.quay?.touches(x0, z0, TILE) ? lie.quay : null;
  // The quay has edges that nothing coarser would follow.
  if (quay) step = Math.min(step, 4);
  const plateau = step <= 8 && hasPlateau(x0, z0, TILE);
  if (plateau) step = 4;
  const n = TILE / step + 1;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const put = (x: number, z: number, down: number): void => {
    const [sx, sz] = lie.slope(x, z);
    const l = Math.hypot(sx, 1, sz);
    pos.push(x, lie.height(x, z) - down, z);
    nor.push(Math.round((-sx / l) * 127), Math.round(127 / l), Math.round((-sz / l) * 127), 0);
    uv.push((x - x0) / TILE, (z - z0) / TILE);
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) put(x0 + i * step, z0 + j * step, 0);
  /** Squares that are cut into smaller ones: across, down, and into how many. */
  const cut: [number, number, number][] = [];
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i;
      const parts = plateau ? fineness(x0 + (i + 0.5) * step, z0 + (j + 0.5) * step) : 1;
      if (parts > 1) {
        cut.push([x0 + i * step, z0 + j * step, parts]);
        continue;
      }
      for (const f of [
        [a, a + n, a + 1],
        [a + 1, a + n, a + n + 1],
      ])
        if (!quay?.hides(f.flatMap((v) => [pos[v * 3]!, pos[v * 3 + 2]!]))) index.push(...f);
    }
  // Once round, seen from outside.
  const rim: number[] = [];
  for (let i = 0; i < n; i++) rim.push(i);
  for (let j = 1; j < n; j++) rim.push(j * n + n - 1);
  for (let i = n - 2; i >= 0; i--) rim.push((n - 1) * n + i);
  for (let j = n - 2; j >= 0; j--) rim.push(j * n);
  let count = n * n;
  for (let k = 0; k + 1 < rim.length; k++) {
    const [a, b] = [rim[k]!, rim[k + 1]!];
    for (const v of [a, b]) put(x0 + (v % n) * step, z0 + Math.floor(v / n) * step, hem);
    index.push(a, b, count + 1, a, count + 1, count);
    count += 2;
  }
  for (const [x, z, parts] of cut) {
    const m = parts + 1;
    for (let j = 0; j < m; j++)
      for (let i = 0; i < m; i++) put(x + (i * step) / parts, z + (j * step) / parts, 0);
    for (let j = 0; j < parts; j++)
      for (let i = 0; i < parts; i++) {
        const a = count + j * m + i;
        index.push(a, a + m, a + 1, a + 1, a + m, a + m + 1);
      }
    count += m * m;
  }
  const p = new Float32Array(pos);
  let [lo, hi] = [Infinity, -Infinity];
  for (let i = 1; i < p.length; i += 3) {
    lo = Math.min(lo, p[i]!);
    hi = Math.max(hi, p[i]!);
  }
  return {
    attributes: [
      { name: 'position', array: p, size: 3, normalized: false },
      { name: 'normal', array: new Int8Array(nor), size: 4, normalized: true },
      { name: 'uv', array: new Float32Array(uv), size: 2, normalized: false },
    ],
    index: count > 65535 ? new Uint32Array(index) : new Uint16Array(index),
    box: null,
    sphere: [x0 + TILE / 2, (lo + hi) / 2, z0 + TILE / 2, Math.hypot(TILE * 0.71, (hi - lo) / 2)],
  };
}

/** The largest step whose straight edges stay close enough to the land for what is draped over it. */
export function stepFor(lie: Lie, x0: number, z0: number): number {
  if (lie.quay?.touches(x0, z0, TILE) || hasPlateau(x0, z0, TILE)) return 4;
  for (let x = x0; x < x0 + TILE; x += 16) {
    for (let z = z0; z < z0 + TILE; z += 16) {
      for (const [dx, dz] of [
        [8, 0],
        [0, 8],
      ] as const) {
        const sag = lie.height(x + dx / 2, z + dz / 2) - (lie.height(x, z) + lie.height(x + dx, z + dz)) / 2;
        if (Math.abs(sag) > 0.024) return 4;
      }
    }
  }
  return 8;
}

/** The crooked block of Lombard Street in San Francisco is paved with red bricks. */
const crooked = (x: number, z: number): boolean =>
  SAN_FRANCISCO && x > -1060 && x < -926 && z > -1592 && z < -1551;

const BRICKS = rgb(0x955544);

/** The ground from above, in so many dots to the side. */
export function picture(
  tile: Tile,
  laid: Uint8Array,
  size: number,
  /** Colours for more than what lies on the ground. */
  more: Partial<Record<number, number>> = {},
): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const per = LAID / size;
  const metres = TILE / size;
  const some = Math.min(per, 8);
  const jump = per / some;
  const white = inlaid(tile.x0, tile.z0, TILE);
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = tile.x0 + (i + 0.5) * metres;
      const z = tile.z0 + (j + 0.5) * metres;
      // The land is told in squares of four metres. Their borders are blurred by looking a little to the side.
      const [wx, wz] = [noise2(x * 0.21, z * 0.21, 5) * 5, noise2(x * 0.21, z * 0.21, 9) * 5];
      const li = clamp(Math.floor((x + wx - tile.x0) / 4), 0, LAND_ROW - 1);
      const lj = clamp(Math.floor((z + wz - tile.z0) / 4), 0, LAND_ROW - 1);
      const [a, b] = GROWN[tile.land[lj * LAND_ROW + li]!] ?? GROWN[0]!;
      const t = clamp(0.5 + noise2(x * 0.035, z * 0.035, 3) * 0.7 + noise2(x * 0.4, z * 0.4, 4) * 0.3, 0, 1);
      const k = 1 + (hash2(i, j, tile.tx * 64 + tile.tz) - 0.5) * 0.06;
      let [r, g, bl] = [0, 0, 0];
      for (let v = 0; v < some; v++) {
        for (let u = 0; u < some; u++) {
          const on =
            laid[Math.floor(j * per + (v + 0.5) * jump) * LAID + Math.floor(i * per + (u + 0.5) * jump)]!;
          if (on) {
            const c =
              white && on === Lay.Plaza && onSquare(x, z)
                ? 0xc6c2b9
                : on === Lay.Road && crooked(x, z)
                  ? 0x955544
                  : (PAVED[on] ?? more[on]!);
            r += c >> 16;
            g += (c >> 8) & 255;
            bl += c & 255;
          } else {
            r += ((a >> 16) * (1 - t) + (b >> 16) * t) * k;
            g += (((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t) * k;
            bl += ((a & 255) * (1 - t) + (b & 255) * t) * k;
          }
        }
      }
      const o = (j * size + i) * 4;
      const all = some * some;
      out[o] = r / all;
      out[o + 1] = g / all;
      out[o + 2] = bl / all;
    }
  }
  return out;
}

/** How often a triangle is cut up at most: at a cliff there would be no end to it. */
const DEEPEST = 12;

/** Puts flat shapes onto uneven land. */
export class Drape {
  constructor(
    readonly lie: Lie,
    readonly out: GeoBuilder,
  ) {}

  /** Whether a bridge takes over here from what lies on the ground. */
  private under(x: number, z: number): boolean {
    return !!this.lie.cuttings?.lane(x, z, this.lie.paving(x, z), 0.8);
  }

  private spot(x: number, z: number, lift: number, c: Rgb): number {
    const [sx, sz] = this.lie.slope(x, z);
    const l = Math.hypot(sx, 1, sz);
    if (this.under(x, z)) lift = -0.2;
    if (c === PAVED_RGB[Lay.Road] && crooked(x, z)) c = BRICKS;
    return this.out.vertex([x, this.lie.paving(x, z) + lift, z], [-sx / l, 1 / l, -sz / l], c);
  }

  /** Whether the land between two places is too far from straight. Says the same of both ways round. */
  private bent(ax: number, az: number, bx: number, bz: number): boolean {
    const far = Math.hypot(bx - ax, bz - az);
    if (far > 40 || (far > 0.7 && this.under(ax, az) !== this.under(bx, bz))) return true;
    if (far < 5) return false;
    const { lie } = this;
    const [a, b] = [lie.paving(ax, az), lie.paving(bx, bz)];
    for (const t of far > 16 ? [0.25, 0.5, 0.75] : [0.5]) {
      const h = lie.paving(ax + (bx - ax) * t, az + (bz - az) * t);
      if (Math.abs(h - a - (b - a) * t) > 0.022) return true;
    }
    return false;
  }

  private apart(p: readonly [number, number], q: readonly [number, number]): number {
    return Math.hypot(p[0] - q[0], p[1] - q[1]);
  }

  /** An outline with holes. */
  shape(rings: Rings, lift: number, c: Rgb): void {
    const outline = rings.map((r) =>
      Array.from({ length: r.length / 2 }, (_, i) => new Vector2(r[i * 2], r[i * 2 + 1])),
    );
    const points = outline.flat();
    const faces = ShapeUtils.triangulateShape(outline[0]!, outline.slice(1));
    const at = points.map((p) => this.spot(p.x, p.y, lift, c));
    const place: [number, number][] = points.map((p) => [p.x, p.y]);
    const halves = new Map<number, number>();
    /** The middle of an edge, if it has to have a corner of its own. */
    const half = (a: number, b: number): number => {
      const key = Math.min(a, b) * 1048576 + Math.max(a, b);
      let m = halves.get(key);
      if (m === undefined) {
        const [p, q] = [place[a]!, place[b]!];
        m = -1;
        if (this.bent(p[0], p[1], q[0], q[1])) {
          const mid: [number, number] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
          m = place.push(mid) - 1;
          at.push(this.spot(mid[0], mid[1], lift, c));
        }
        halves.set(key, m);
      }
      return m;
    };
    // With how often each has been cut up already.
    const todo: [number, number, number, number][] = [];
    for (const [a, b, d] of faces as [number, number, number][]) {
      const [p, q, r] = [place[a]!, place[b]!, place[d]!];
      const up = (q[1] - p[1]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[1] - p[1]);
      if (Math.abs(up) < 1e-4) continue;
      todo.push(up > 0 ? [a, b, d, 0] : [a, d, b, 0]);
    }
    while (todo.length) {
      const [a, b, d, times] = todo.pop()!;
      const more = times + 1;
      // Even the thinnest are cut up: between a long straight edge and land that is not, they would stand upright.
      const [ab, bd, da] = times < DEEPEST ? [half(a, b), half(b, d), half(d, a)] : [-1, -1, -1];
      const n = +(ab >= 0) + +(bd >= 0) + +(da >= 0);
      if (!n) this.out.face(at[a]!, at[b]!, at[d]!);
      else if (n === 3)
        todo.push([a, ab, da, more], [ab, b, bd, more], [da, bd, d, more], [ab, bd, da, more]);
      else if (n === 1) {
        if (ab >= 0) todo.push([a, ab, d, more], [ab, b, d, more]);
        else if (bd >= 0) todo.push([b, bd, a, more], [bd, d, a, more]);
        else todo.push([d, da, b, more], [da, a, b, more]);
      } else {
        // One corner off, and the rest across its shorter diagonal.
        const [p, q, r, m, n] = ab < 0 ? [d, a, b, da, bd] : bd < 0 ? [a, b, d, ab, da] : [b, d, a, bd, ab];
        todo.push([p, m, n, more]);
        if (this.apart(place[m]!, place[r]!) < this.apart(place[q]!, place[n]!))
          todo.push([m, q, r, more], [m, r, n, more]);
        else todo.push([m, q, n, more], [q, r, n, more]);
      }
    }
  }

  /** Points along a line, close enough together to follow the land. */
  trace(line: Float32Array, closed = false): [number, number][] {
    const n = line.length / 2;
    const out: [number, number][] = [];
    const go = (ax: number, az: number, bx: number, bz: number): void => {
      if (this.bent(ax, az, bx, bz)) {
        const [mx, mz] = [(ax + bx) / 2, (az + bz) / 2];
        go(ax, az, mx, mz);
        go(mx, mz, bx, bz);
      } else out.push([bx, bz]);
    };
    out.push([line[0]!, line[1]!]);
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const j = (i + 1) % n;
      go(line[i * 2]!, line[i * 2 + 1]!, line[j * 2]!, line[j * 2 + 1]!);
    }
    return out;
  }

  /** The upright side of something that lies higher than what is round it. */
  side(
    ring: Float32Array,
    hole: boolean,
    lift: number,
    foot: number,
    c: Rgb,
    keep: (x: number, z: number) => boolean,
  ): void {
    let area = 0;
    const n = ring.length;
    for (let i = 0; i < n; i += 2) {
      const j = (i + 2) % n;
      area += ring[i]! * ring[j + 1]! - ring[j]! * ring[i + 1]!;
    }
    const points = this.trace(ring, true);
    const out = area > 0 !== hole ? 1 : -1;
    for (let i = 1; i < points.length; i++) {
      const [p, q] = out > 0 ? [points[i]!, points[i - 1]!] : [points[i - 1]!, points[i]!];
      if (!keep((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)) continue;
      const [y, w] = [this.lie.paving(p[0], p[1]), this.lie.paving(q[0], q[1])];
      this.out.quad(
        [p[0], y + foot, p[1]],
        [q[0], w + foot, q[1]],
        [q[0], w + lift, q[1]],
        [p[0], y + lift, p[1]],
        c,
      );
    }
  }

  /**
   * Kerbstones along an outline, painted by turns where `paint` says so. Next to a road, as told by `gutter`,
   * they stand `high` over what they hold up, dark with dirt below, and a strip of concrete runs along the foot.
   */
  kerb(
    ring: Float32Array,
    hole: boolean,
    lift: number,
    paint: (x: number, z: number) => readonly [Rgb, Rgb] | null,
    keep: (x: number, z: number) => boolean,
    gutter: (x: number, z: number) => boolean = () => false,
    high = 0.02,
  ): void {
    let area = 0;
    const n = ring.length;
    for (let i = 0; i < n; i += 2) area += ring[i]! * ring[(i + 3) % n]! - ring[(i + 2) % n]! * ring[i + 1]!;
    const s = area > 0 !== hole ? 1 : -1;
    let due = 0;
    for (let i = 0; i < n; i += 2) {
      const [ax, az, bx, bz] = [ring[i]!, ring[i + 1]!, ring[(i + 2) % n]!, ring[(i + 3) % n]!];
      const l = Math.hypot(bx - ax, bz - az);
      if (l < 0.05) continue;
      const [ux, uz] = [(bx - ax) / l, (bz - az) / l];
      // Into the pavement, and out onto the road.
      const [vx, vz] = [-uz * s, ux * s];
      for (let a = 0; a < l - 0.02;) {
        const b = Math.min(l, (Math.floor(due + a + 1.001) || 1) - due);
        const m = (a + b) / 2;
        const [x, z] = [ax + ux * m, az + uz * m];
        const tones = keep(x, z) ? paint(x, z) : null;
        if (tones) {
          const c = tones[Math.floor(due + m) % 2]!;
          const at = (t: number, off: number, up: number): P3 => {
            const [px, pz] = [ax + ux * t + vx * off, az + uz * t + vz * off];
            return [px, this.lie.paving(px, pz) + up, pz];
          };
          const [p, q] = s > 0 ? [b, a] : [a, b];
          const wet = gutter(x - vx * 0.7, z - vz * 0.7);
          const top = lift + (wet ? high : 0.02);
          // Tyres and rain have left the lower half of it nearly black.
          const foot = shade(c, wet ? 0.42 : 1);
          const deep = wet && high > 0.05 ? 0.26 : 0.17;
          this.out.quad(
            at(p, -0.02, -0.04),
            at(q, -0.02, -0.04),
            at(q, -0.02, top),
            at(p, -0.02, top),
            foot,
            shade(c, wet ? 0.74 : 1),
          );
          this.out.quad(
            at(p, -0.02, top),
            at(q, -0.02, top),
            at(q, deep, top),
            at(p, deep, top),
            wet ? shade(c, 1.1) : c,
          );
          if (wet && high > 0.05)
            this.out.quad(
              at(q, deep, lift - 0.06),
              at(p, deep, lift - 0.06),
              at(p, deep, top),
              at(q, deep, top),
              shade(c, 0.9),
            );
          if (wet) {
            const up = LIFT[Lay.Road]! + 0.009;
            const wide = high > 0.05 ? 0.44 : 0.26;
            this.out.quad(
              at(p, -wide, up),
              at(q, -wide, up),
              at(q, -0.02, up),
              at(p, -0.02, up),
              shade(c, 0.8),
            );
          }
        }
        a = b;
      }
      due = (due + l) % 2;
    }
  }

  /** A strip of paint along a line; `on` and `off` for a broken one. */
  stripe(line: Float32Array, wide: number, lift: number, c: Rgb, on = Infinity, off = 0): void {
    const points = this.trace(line);
    let left = on === Infinity ? Infinity : on * 0.5;
    let drawn = true;
    for (let i = 1; i < points.length; i++) {
      let [ax, az] = points[i - 1]!;
      const [bx, bz] = points[i]!;
      for (;;) {
        const rest = Math.hypot(bx - ax, bz - az);
        if (rest < 0.01) break;
        const go = Math.min(rest, left);
        const [cx, cz] = [ax + ((bx - ax) * go) / rest, az + ((bz - az) * go) / rest];
        if (drawn) this.strip(ax, az, cx, cz, wide / 2, lift, c);
        [ax, az] = [cx, cz];
        left -= go;
        if (left < 0.001) {
          drawn = !drawn;
          left = drawn ? on : off;
        }
      }
    }
  }

  /** Three corners, whichever way round. */
  wedge(
    p: readonly [number, number],
    q: readonly [number, number],
    r: readonly [number, number],
    lift: number,
    c: Rgb,
  ): void {
    const [a, b, d] = [p, q, r].map(([x, z]) => this.spot(x, z, lift, c)) as [number, number, number];
    const up = (q[1] - p[1]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[1] - p[1]);
    if (up > 0) this.out.face(a, b, d);
    else this.out.face(a, d, b);
  }

  strip(ax: number, az: number, bx: number, bz: number, half: number, lift: number, c: Rgb): void {
    const l = Math.hypot(bx - ax, bz - az) || 1;
    const [nx, nz] = [(-(bz - az) / l) * half, ((bx - ax) / l) * half];
    const a = this.spot(ax - nx, az - nz, lift, c);
    const b = this.spot(bx - nx, bz - nz, lift, c);
    const d = this.spot(bx + nx, bz + nz, lift, c);
    const e = this.spot(ax + nx, az + nz, lift, c);
    this.out.face(a, d, b);
    this.out.face(a, e, d);
  }
}

const YELLOW = rgb(0xe0b23c);
const CROSSING = rgb(0xa5493d);
const STONES = [rgb(0xb5b1a9), rgb(0xaaa69e)] as const;

const PATCHES = [rgb(0x63625f), rgb(0x6c6a67), rgb(0x868480)] as const;
const IRON = rgb(0x55534f);
const RIM = rgb(0x918d86);

/** Which way the street runs at a place, as far as what stands beside it and is painted on it tells. */
function runs(tile: Tile): (x: number, z: number) => number | null {
  const known: number[] = [];
  for (const { kind, line } of tile.stripes) {
    if (kind !== Stripe.Centre && kind !== Stripe.Dash) continue;
    for (let i = 0; i + 3 < line.length; i += 2) {
      const [ax, az, bx, bz] = [line[i]!, line[i + 1]!, line[i + 2]!, line[i + 3]!];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 12));
      for (let k = 0; k <= n; k++)
        known.push(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, Math.atan2(bz - az, bx - ax));
    }
  }
  for (const l of tile.lamps) known.push(l.x, l.z, l.angle + Math.PI / 2);
  return (x, z) => {
    let [best, angle]: [number, number | null] = [16, null];
    for (let i = 0; i < known.length; i += 3) {
      const d = Math.hypot(known[i]! - x, known[i + 1]! - z);
      if (d < best) [best, angle] = [d, known[i + 2]!];
    }
    return angle;
  };
}

/** Where the street has been dug up and closed again, and the lids of what runs below it. */
function mend(tile: Tile, laid: Uint8Array, tar: Drape, paint: Drape): void {
  const along = runs(tile);
  const lift = LIFT[Lay.Road]!;
  const road = (x: number, z: number): boolean => {
    const [i, j] = [Math.floor((x - tile.x0) * 2), Math.floor((z - tile.z0) * 2)];
    return i >= 0 && j >= 0 && i < LAID && j < LAID && laid[j * LAID + i] === Lay.Road;
  };
  const STEP = 11;
  const n = Math.floor(TILE / STEP);
  const seed = tile.tx * 64 + tile.tz;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const luck = (k: number): number => hash2(i + j * n, k, seed);
      const x = tile.x0 + (i + luck(1)) * STEP;
      const z = tile.z0 + (j + luck(2)) * STEP;
      if (!road(x, z) || luck(3) > 0.62) continue;
      if (luck(3) < 0.24) {
        const disc = (r: number, up: number, c: Rgb): void => {
          for (let k = 0; k < 10; k++) {
            const [a, b] = [(k / 10) * Math.PI * 2, ((k + 1) / 10) * Math.PI * 2];
            paint.wedge(
              [x, z],
              [x + Math.cos(a) * r, z + Math.sin(a) * r],
              [x + Math.cos(b) * r, z + Math.sin(b) * r],
              lift + up,
              c,
            );
          }
        };
        if (![0, 1, 2, 3].every((k) => road(x + Math.cos(k * 1.57) * 0.8, z + Math.sin(k * 1.57) * 0.8)))
          continue;
        disc(0.44, 0.008, RIM);
        disc(0.32, 0.012, IRON);
        continue;
      }
      const angle = along(x, z);
      if (angle === null) continue;
      // Most follow the street, some cross it.
      const cross = luck(4) < 0.3;
      const [long, half] = cross
        ? [1.6 + luck(5), 0.35 + luck(6) * 0.3]
        : [1.2 + luck(5) * 3.4, 0.5 + luck(6) * 0.7];
      const turn = angle + (cross ? Math.PI / 2 : 0);
      const [ux, uz] = [Math.cos(turn), Math.sin(turn)];
      const corners = [-1, 1].flatMap((s) =>
        [-1, 1].map((t) => [x + ux * long * s - uz * half * t, z + uz * long * s + ux * half * t] as const),
      );
      if (!corners.every(([px, pz]) => road(px, pz))) continue;
      tar.stripe(
        new Float32Array([x - ux * long, z - uz * long, x + ux * long, z + uz * long]),
        half * 2,
        lift + 0.007,
        PATCHES[Math.floor(luck(7) * PATCHES.length)]!,
      );
    }
  }
}

/** The middle of the corners of an outline. */
function middleOf(r: Float32Array): [number, number] {
  let [x, z] = [0, 0];
  for (let i = 0; i < r.length; i += 2) [x, z] = [x + r[i]!, z + r[i + 1]!];
  return [(x * 2) / r.length, (z * 2) / r.length];
}

/** Everything that lies on the ground of a square, and the paint on it. */
export function layStreets(
  lie: Lie,
  tile: Tile,
  /** What lies where, for all the wear and tear that only shows from close by. */
  laid?: Uint8Array,
): { paved: Bare; painted: Bare | null; water: Bare | null } {
  const paved = new GeoBuilder();
  const painted = new GeoBuilder();
  const wet = new GeoBuilder();
  const on = new Drape(lie, paved);
  const { x0, z0 } = tile;
  // The edge of the square is no edge of the pavement.
  const keep = (x: number, z: number): boolean =>
    x > x0 + 0.05 && x < x0 + TILE - 0.05 && z > z0 + 0.05 && z < z0 + TILE - 0.05;
  // Nor is the end of a street where a bridge takes over from it.
  const kerbed = (x: number, z: number): boolean => keep(x, z) && !lie.cuttings?.lane(x, z, lie.paving(x, z));
  const beside = (x: number, z: number): boolean => {
    const [i, j] = [Math.floor((x - x0) * 2), Math.floor((z - z0) * 2)];
    return !!laid && i >= 0 && j >= 0 && i < LAID && j < LAID && laid[j * LAID + i] === Lay.Road;
  };
  for (const { lay, rings } of tile.surfaces) {
    if (lay === Lay.Water) {
      const outline = rings.map((r) =>
        Array.from({ length: r.length / 2 }, (_, i) => new Vector2(r[i * 2], r[i * 2 + 1])),
      );
      const points = outline.flat();
      const at = points.map((p) => wet.vertex([p.x, lie.level(p.x, p.y), p.y], [0, 1, 0], [1, 1, 1]));
      for (const [a, b, c] of ShapeUtils.triangulateShape(outline[0]!, outline.slice(1)) as number[][]) {
        const [p, q, r] = [points[a!]!, points[b!]!, points[c!]!];
        const up = (q.y - p.y) * (r.x - p.x) - (q.x - p.x) * (r.y - p.y);
        if (up > 0) wet.face(at[a!]!, at[b!]!, at[c!]!);
        else wet.face(at[a!]!, at[c!]!, at[b!]!);
      }
      continue;
    }
    const lift = LIFT[lay]!;
    const [px, pz] = middleOf(rings[0]!);
    const old = (lay === Lay.Plaza || lay === Lay.Walk || lay === Lay.Path) && inBazaar(px, pz);
    on.shape(rings, lift, old ? SANDY : lay === Lay.Plaza && onSquare(px, pz) ? COBBLES : PAVED_RGB[lay]!);
    if (lay === Lay.Walk || lay === Lay.Plaza || lay === Lay.Verge)
      rings.forEach((r, i) => {
        on.side(r, i > 0, lift, -0.06, KERB, kerbed);
        // Kerbstones of grey concrete, a little lighter where the last ones were put in, and high round grass.
        if (lay !== Lay.Plaza)
          on.kerb(r, i > 0, lift, () => STONES, kerbed, beside, lay === Lay.Verge ? 0.13 : 0.02);
      });
  }
  const paint = new Drape(lie, painted);
  if (laid) mend(tile, laid, on, paint);
  if (inlaid(x0, z0, TILE)) inlay(paint, LIFT[Lay.Plaza]! + 0.045);
  const over = LIFT[Lay.Road]! + 0.012;
  for (const { kind, line } of tile.stripes) {
    if (kind === Stripe.Rails) {
      sleep(lie, on, paved, line);
      continue;
    }
    if (kind === Stripe.Zebra) {
      const [ax, az, bx, bz] = [line[0]!, line[1]!, line[2]!, line[3]!];
      const l = Math.hypot(bx - ax, bz - az);
      const [ux, uz] = [(bx - ax) / l, (bz - az) / l];
      for (let s = 0.35; s < l - 0.2; s += 1) {
        const [x, z] = [ax + ux * (s + 0.05), az + uz * (s + 0.05)];
        paint.strip(x + uz * 1.7, z - ux * 1.7, x - uz * 1.7, z + ux * 1.7, 0.25, over, LINE);
        // Beside it, between rows of squares, bicycles cross as well.
        if (l > 9)
          for (const o of [2.3, 4.1])
            paint.strip(x + uz * o, z - ux * o, x + uz * (o + 0.45), z - ux * (o + 0.45), 0.23, over, LINE);
      }
      continue;
    }
    if (kind === Stripe.Buses) {
      buses(paint, line, over);
      continue;
    }
    if (kind === Stripe.Bay) {
      halt(paint, line, over);
      continue;
    }
    if (kind === Stripe.Bikes) {
      paint.stripe(line, 1.8, over - 0.004, CROSSING);
      const [dx, dz] = [line[2]! - line[0]!, line[3]! - line[1]!];
      const l = Math.hypot(dx, dz) || 1;
      for (const o of l > 9 ? [] : [-0.98, 0.98]) {
        const [ox, oz] = [(-dz / l) * o, (dx / l) * o];
        const beside = new Float32Array([line[0]! + ox, line[1]! + oz, line[2]! + ox, line[3]! + oz]);
        paint.stripe(beside, 0.22, over + 0.003, LINE, 0.5, 0.5);
      }
      continue;
    }
    if (kind >= Stripe.Arrow) {
      point(paint, line, kind - Stripe.Arrow, over);
      continue;
    }
    if (kind === Stripe.Runway) paint.stripe(line, 0.9, over, LINE);
    else if (kind === Stripe.Stop) paint.stripe(line, 0.45, over, LINE);
    else if (kind === Stripe.Yield) paint.stripe(line, 0.42, over, LINE, 0.55, 0.4);
    else if (kind === Stripe.Yellow) paint.stripe(line, 0.14, over, YELLOW);
    else if (kind === Stripe.Track) paint.stripe(line, 0.12, LIFT[Lay.Walk]! + 0.014, LINE);
    else if (kind === Stripe.BusLane) paint.stripe(line, 0.15, over, YELLOW, 3, 6);
    else if (kind === Stripe.Centre) paint.stripe(line, 0.13, over, LINE, 3, 4.5);
    else if (kind === Stripe.Dash) paint.stripe(line, 0.13, over, LINE, 3, 6);
    else paint.stripe(line, 0.13, over, LINE);
  }
  return {
    paved: strip(paved.build()),
    painted: painted.empty ? null : strip(painted.build()),
    water: wet.empty ? null : strip(wet.build()),
  };
}

/** The letters BUS as strokes: so far to the right and so far up, both from 0 to 1. */
const BUS = [
  [0, 0, 0, 1, 0.75, 1, 0.75, 0.55, 0, 0.5, 1, 0.45, 1, 0, 0, 0],
  [0, 1, 0, 0, 1, 0, 1, 1],
  [1, 1, 0, 1, 0, 0.5, 1, 0.5, 1, 0, 0, 0],
] as const;

/** What is written in a lane for buses, in yellow, drawn out so that it can be read from behind a wheel. */
function buses(on: Drape, line: Float32Array, lift: number): void {
  const [ax, az, bx, bz] = [line[0]!, line[1]!, line[2]!, line[3]!];
  const l = Math.hypot(bx - ax, bz - az) || 1;
  const [ux, uz] = [(bx - ax) / l, (bz - az) / l];
  const [wide, apart] = [0.56, 0.82];
  BUS.forEach((path, i) => {
    const at = (k: number): [number, number] => {
      const r = (i - 1) * apart + (path[k]! - 0.5) * wide;
      const s = path[k + 1]! * l;
      return [ax + ux * s - uz * r, az + uz * s + ux * r];
    };
    for (let k = 0; k + 3 < path.length; k += 2) {
      const [p, q] = [at(k), at(k + 2)];
      // Strokes across are thicker than those along, as they are on the road.
      const across = Math.abs(path[k + 3]! - path[k + 1]!) < 0.2;
      on.strip(p[0], p[1], q[0], q[1], across ? 0.14 : 0.07, lift, YELLOW);
    }
  });
}

/** All along a stop: BUS on both sides of a large X, to be read from the shelter, and a zigzag at either end. */
function halt(on: Drape, line: Float32Array, lift: number): void {
  const [ax, az, bx, bz] = [line[0]!, line[1]!, line[2]!, line[3]!];
  const l = Math.hypot(bx - ax, bz - az) || 1;
  const [ux, uz] = [(bx - ax) / l, (bz - az) / l];
  const [mx, mz] = [(ax + bx) / 2, (az + bz) / 2];
  // So far on from the middle, and so far out from the kerb.
  const at = (s: number, v: number): [number, number] => [mx + ux * s + uz * v, mz + uz * s - ux * v];
  const draw = (p: [number, number], q: [number, number], half = 0.08): void =>
    on.strip(p[0], p[1], q[0], q[1], half, lift, YELLOW);
  for (const s of [-5.8, 5.8])
    BUS.forEach((path, i) => {
      const p = (k: number): [number, number] =>
        at(s + (i - 1) * 1.45 + (path[k]! - 0.5) * 1.05, (path[k + 1]! - 0.5) * 1.7);
      for (let k = 0; k + 3 < path.length; k += 2) draw(p(k), p(k + 2));
    });
  draw(at(-2.4, -1), at(2.4, 1));
  draw(at(-2.4, 1), at(2.4, -1));
  for (const e of [-1, 1])
    for (let s = 9.4, up = 1; s < l / 2 - 1; s += 1.9, up = -up) draw(at(e * s, up), at(e * (s + 1.9), -up));
}

/** An arrow in a lane, from its tail to where it ends ahead. */
function point(on: Drape, line: Float32Array, ways: number, lift: number): void {
  const [ax, az, bx, bz] = [line[0]!, line[1]!, line[2]!, line[3]!];
  const l = Math.hypot(bx - ax, bz - az) || 1;
  const [ux, uz] = [(bx - ax) / l, (bz - az) / l];
  /** So far along, and so far to the right. */
  const at = (s: number, r: number): [number, number] => [ax + ux * s - uz * r, az + uz * s + ux * r];
  const leg = (s0: number, r0: number, s1: number, r1: number): void => {
    const [p, q] = [at(s0, r0), at(s1, r1)];
    on.strip(p[0], p[1], q[0], q[1], 0.08, lift, LINE);
  };
  const head = (s: number, r: number, ds: number, dr: number): void =>
    on.wedge(
      at(s + dr * 0.34, r - ds * 0.34),
      at(s - dr * 0.34, r + ds * 0.34),
      at(s + ds * 1.15, r + dr * 1.15),
      lift,
      LINE,
    );
  const ahead = ways & 2;
  leg(0, 0, ahead ? l - 1.1 : l * 0.62, 0);
  if (ahead) head(l - 1.15, 0, 1, 0);
  for (const [bit, side] of [
    [1, -1],
    [4, 1],
  ] as const) {
    if (!(ways & bit)) continue;
    const s = ahead ? l * 0.36 : l * 0.6;
    leg(s, 0, s + 0.62, 0.42 * side);
    head(s + 0.62, 0.4 * side, 0.32, 0.95 * side);
  }
}

/** Sleepers and rails. */
function sleep(lie: Lie, on: Drape, g: GeoBuilder, line: Float32Array): void {
  const points = on.trace(line);
  let due = 0;
  const lift = LIFT[Lay.Ballast]!;
  for (let i = 1; i < points.length; i++) {
    const [[ax, az], [bx, bz]] = [points[i - 1]!, points[i]!];
    const l = Math.hypot(bx - ax, bz - az);
    if (l < 0.01) continue;
    const [ux, uz] = [(bx - ax) / l, (bz - az) / l];
    for (; due < l; due += 0.9) {
      const [x, z] = [ax + ux * due, az + uz * due];
      on.strip(x + uz * 1.25, z - ux * 1.25, x - uz * 1.25, z + ux * 1.25, 0.13, lift + 0.05, SLEEPER);
    }
    due -= l;
    for (const s of [-0.75, 0.75]) {
      const p = (x: number, z: number): P3 => [x - uz * s, lie.height(x, z) + lift + 0.11, z + ux * s];
      g.beam(p(ax, az), p(bx, bz), 0.045, STEEL);
    }
  }
}
