/**
 * Clay to model with: soft shapes that run into each other or are cut out of one another, and the way from there to
 * triangles. A shape is known by how far any place is from its skin, which makes it easy to join a nose to a face, and
 * tells how deep in a hollow each spot of the finished skin lies. That is where bronze goes green.
 */
import type { Bare } from '../render/bake';
import type { P3 } from '../render/geo';

/** How far a place is from the skin of something, below nothing inside of it. */
type Far = (x: number, y: number, z: number) => number;

interface Part {
  far: Far;
  /** A ball that holds all of it. */
  x: number;
  y: number;
  z: number;
  r: number;
  /** How softly it runs into what was there before, and whether it is taken away from that. */
  soft: number;
  cut: boolean;
}

/** Where a limb or a head has its own directions: three axes and an origin. */
interface Pose {
  x: P3;
  y: P3;
  z: P3;
  o: P3;
}
const UPRIGHT: Pose = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1], o: [0, 0, 0] };

export const add = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: P3, b: P3): P3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const unit = (a: P3): P3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix = (a: P3, b: P3, t: number): P3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
export const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** One mesh with a grain of its own: faces want a finer one than coats. */
export class Lump {
  readonly parts: Part[] = [];
  constructor(readonly grain: number) {}
}

/** A bar of the same thickness all along, too thin to be modelled: a sword, a rein. */
interface Rod {
  points: P3[];
  r: number;
  end: number;
}

export class Clay {
  readonly lumps = new Map<string, Lump>();
  readonly rods: Rod[] = [];
  private lump: Lump;
  private pose = UPRIGHT;

  constructor(grain: number) {
    this.lump = new Lump(grain);
    this.lumps.set('body', this.lump);
  }

  /** What comes next goes into a mesh of its own. */
  on(name: string, grain: number, make: () => void): void {
    const was = this.lump;
    this.lump = this.lumps.get(name) ?? new Lump(grain);
    this.lumps.set(name, this.lump);
    make();
    this.lump = was;
  }

  /** What comes next has its origin here, and its x and y along these. `flip` makes a left hand of a right one. */
  within(o: P3, x: P3, y: P3, make: () => void, flip = false): void {
    const was = this.pose;
    const ax = unit(x);
    const az = unit(cross(ax, y));
    const ay = cross(az, ax);
    const out = (v: P3): P3 =>
      add(add([was.x[0] * v[0], was.x[1] * v[0], was.x[2] * v[0]], was.y, v[1]), was.z, v[2]);
    this.pose = { x: out(ax), y: out(ay), z: out(flip ? [-az[0], -az[1], -az[2]] : az), o: this.place(o) };
    make();
    this.pose = was;
  }

  /** The same, turned about the axis that goes across by an angle: nodding, or rearing up. */
  tipped(o: P3, angle: number, make: () => void): void {
    this.within(o, [Math.cos(angle), Math.sin(angle), 0], [-Math.sin(angle), Math.cos(angle), 0], make);
  }

  place([a, b, c]: P3): P3 {
    const { x, y, z, o } = this.pose;
    return [
      o[0] + x[0] * a + y[0] * b + z[0] * c,
      o[1] + x[1] * a + y[1] * b + z[1] * c,
      o[2] + x[2] * a + y[2] * b + z[2] * c,
    ];
  }

  /** Any shape at all, in a ball round `m`. */
  shape(m: P3, r: number, far: Far, soft = 0.02, cut = false): void {
    const [x, y, z] = this.place(m);
    const p = this.pose;
    const own: Far =
      p === UPRIGHT
        ? far
        : (a, b, c) => {
            const [u, v, w] = [a - p.o[0], b - p.o[1], c - p.o[2]];
            return far(
              u * p.x[0] + v * p.x[1] + w * p.x[2],
              u * p.y[0] + v * p.y[1] + w * p.y[2],
              u * p.z[0] + v * p.z[1] + w * p.z[2],
            );
          };
    this.lump.parts.push({ far: own, x, y, z, r, soft, cut });
  }

  /** A limb: round, and thicker at one end. `flat` below 1 makes it narrower from side to side. */
  limb(a: P3, b: P3, ra: number, rb: number, soft = 0.02, flat = 1, ripple?: Far): void {
    const d = sub(b, a);
    const l2 = Math.max(1e-9, dot(d, d));
    const k = 1 / flat;
    this.shape(
      mix(a, b, 0.5),
      Math.sqrt(l2) / 2 + Math.max(ra, rb) * Math.max(1, flat) + (ripple ? 0.06 : 0.02),
      (x, y, z) => {
        const [u, v, w] = [x - a[0], y - a[1], z - a[2]];
        const t = clamp((u * d[0] + v * d[1] + w * d[2]) / l2, 0, 1);
        const [p, q, s] = [u - d[0] * t, v - d[1] * t, (w - d[2] * t) * k];
        const far = (Math.sqrt(p * p + q * q + s * s) - (ra + (rb - ra) * t)) * (flat < 1 ? flat : 1);
        return ripple ? (far + ripple(x, y, z)) * 0.8 : far;
      },
      soft,
    );
  }

  /** A string of limbs, each as thick at a joint as the next. */
  chain(points: readonly (readonly [P3, number])[], soft = 0.02, flat = 1): void {
    for (let i = 1; i < points.length; i++)
      this.limb(
        points[i - 1]![0],
        points[i]![0],
        points[i - 1]![1],
        points[i]![1],
        i > 1 ? 0.006 : soft,
        flat,
      );
  }

  /** An egg, by its three half widths. */
  egg(m: P3, [a, b, c]: P3, soft = 0.02, cut = false, ripple?: Far): void {
    const least = Math.min(a, b, c);
    this.shape(
      m,
      Math.max(a, b, c) + (ripple ? 0.06 : 0.02),
      (x, y, z) => {
        const [u, v, w] = [(x - m[0]) / a, (y - m[1]) / b, (z - m[2]) / c];
        const k0 = Math.sqrt(u * u + v * v + w * w);
        if (k0 < 1e-4) return -least;
        const k1 = Math.sqrt((u * u) / (a * a) + (v * v) / (b * b) + (w * w) / (c * c));
        const far = (k0 * (k0 - 1)) / k1;
        // Where it ripples it is steeper, and may be nearer than it seems.
        return ripple ? (far + ripple(x, y, z)) * 0.7 : far;
      },
      soft,
      cut,
    );
  }

  /** A box with rounded edges. */
  slab(m: P3, [a, b, c]: P3, round = 0.01, soft = 0.01, cut = false): void {
    this.shape(
      m,
      Math.hypot(a, b, c) + 0.01,
      (x, y, z) => {
        const u = Math.abs(x - m[0]) - a + round;
        const v = Math.abs(y - m[1]) - b + round;
        const w = Math.abs(z - m[2]) - c + round;
        const [p, q, s] = [Math.max(u, 0), Math.max(v, 0), Math.max(w, 0)];
        return Math.sqrt(p * p + q * q + s * s) + Math.min(Math.max(u, v, w), 0) - round;
      },
      soft,
      cut,
    );
  }

  /** Cloth that hangs round a body: how wide it is at each height, and how deep its folds are there. */
  drape(
    rings: readonly { y: number; x?: number; r: number; w: number; deep: number }[],
    folds: number,
    seed: number,
    soft = 0.015,
    keep?: Far,
  ): void {
    const [low, high] = [rings[0]!, rings.at(-1)!];
    const wide = Math.max(...rings.map((r) => Math.max(r.r, r.w) + Math.abs(r.x ?? 0)));
    const middle = (low.y + high.y) / 2;
    this.shape(
      [0, middle, 0],
      Math.hypot(wide, (high.y - low.y) / 2) + 0.04,
      (x, y, z) => {
        let i = 1;
        while (i < rings.length - 1 && y > rings[i]!.y) i++;
        const [a, b] = [rings[i - 1]!, rings[i]!];
        const t = clamp((y - a.y) / (b.y - a.y), 0, 1);
        const s = t * t * (3 - 2 * t) * 0.5 + t * 0.5;
        const cx = (a.x ?? 0) + ((b.x ?? 0) - (a.x ?? 0)) * s;
        const [r, w] = [a.r + (b.r - a.r) * s, a.w + (b.w - a.w) * s];
        const deep = a.deep + (b.deep - a.deep) * s;
        const [u, v] = [(x - cx) / r, z / w];
        const out = Math.sqrt(u * u + v * v);
        let far = (out - 1) * Math.min(r, w);
        if (deep > 0 && far < deep * 3) {
          const q = Math.atan2(v, u);
          const turn =
            q * folds * 0.5 + 0.9 * Math.sin(q * 2 + seed) + 0.7 * Math.sin(y * 3.1 + q * 1.5 + seed * 2.1);
          // Round on the outside and sharp in between, some deep and some hardly there.
          const each = 0.55 + 0.45 * Math.sin(q * 3 + seed * 1.7);
          far += deep * each * (0.55 - Math.abs(Math.sin(turn)));
        }
        far = Math.max(far, low.y - y, y - high.y);
        if (keep) far = Math.max(far, keep(x, y, z));
        return far * 0.78;
      },
      soft,
    );
  }

  /** A sheet of cloth that hangs down from a line across, with the wind in it. In its own frame: down is -y. */
  sheet(
    top: number,
    long: number,
    half0: number,
    half1: number,
    deep: number,
    seed: number,
    blown = 0,
  ): void {
    this.shape(
      [-blown * 0.4, top - long / 2, 0],
      Math.hypot(long / 2 + 0.05, Math.max(half0, half1) + 0.05, Math.abs(blown) + 0.1),
      (x, y, z) => {
        const t = clamp((top - y) / long, 0, 1);
        const half = half0 + (half1 - half0) * t;
        const wave =
          Math.sin(z * 21 + seed + 1.4 * Math.sin(y * 4 + seed)) * 0.7 +
          Math.sin(z * 37 + seed * 3 + y * 3) * 0.3;
        const at = -blown * t * t + wave * deep * (0.25 + 0.75 * t) - 0.5 * (z / half) ** 2 * -deep;
        // The hem hangs a little uneven.
        const hem = top - long + 0.03 * Math.sin(z * 17 + seed);
        return Math.max((Math.abs(x - at) - 0.021) * 0.6, Math.abs(z) - half, y - top, hem - y);
      },
      0.012,
    );
  }

  rod(points: P3[], r: number, end = r): void {
    this.rods.push({ points: points.map((p) => this.place(p)), r, end });
  }

  /** Where the skin is, coming from the front at that height and that far to the side. */
  front(y: number, z: number, from = 0.6): number {
    let x = from;
    for (let i = 0; i < 60; i++) {
      const [a, b, c] = this.place([x, y, z]);
      const d = farOf(this.lump.parts, a, b, c);
      if (d < 0.0015) break;
      x -= d * 0.8;
      if (x < -1) break;
    }
    return x;
  }
}

/** How far a place is from all parts together. */
function farOf(parts: readonly Part[], x: number, y: number, z: number): number {
  let d = 9;
  for (const p of parts) {
    const k = p.soft;
    // Most are nowhere near. Some of them make themselves out to be at half as far as they are.
    const [a, b, c] = [x - p.x, y - p.y, z - p.z];
    const room = (p.cut ? k - d : d + k) * 2 + p.r;
    if (room <= 0 || a * a + b * b + c * c > room * room) continue;
    const v = p.far(x, y, z);
    if (p.cut) {
      const h = Math.max(k - Math.abs(d + v), 0) / k;
      d = Math.max(d, -v) + h * h * k * 0.25;
    } else {
      const h = Math.max(k - Math.abs(d - v), 0) / k;
      d = Math.min(d, v) - h * h * k * 0.25;
    }
  }
  return d;
}

/** Which way the skin faces near a place. */
function lean(parts: readonly Part[], x: number, y: number, z: number, e: number): P3 {
  const a = farOf(parts, x + e, y - e, z - e);
  const b = farOf(parts, x - e, y - e, z + e);
  const c = farOf(parts, x - e, y + e, z - e);
  const d = farOf(parts, x + e, y + e, z + e);
  return [a - b - c + d, -a - b + c + d, -a + b - c + d];
}

class Skin {
  readonly pos: number[] = [];
  readonly nor: number[] = [];
  readonly own: number[] = [];
  readonly index: number[] = [];
}

/** Finds the skin of a lump on a grid, by surface nets: a point in every cell that it goes through. */
function cast(parts: readonly Part[], grain: number, out: Skin): void {
  /** Dots to the side of the blocks that the grid is looked through in. */
  const BLOCK = grain > 0.035 ? 3 : 5;
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) {
    if (p.cut) continue;
    [p.x, p.y, p.z].forEach((v, i) => {
      lo[i] = Math.min(lo[i]!, v - p.r - grain);
      hi[i] = Math.max(hi[i]!, v + p.r);
    });
  }
  const [nx, ny, nz] = lo.map((v, i) => Math.ceil((hi[i]! - v) / grain / BLOCK + 0.01) * BLOCK + 1) as [
    number,
    number,
    number,
  ];
  const [x0, y0, z0] = lo as [number, number, number];
  const far = new Float32Array(nx * ny * nz).fill(1);
  const at = (i: number, j: number, k: number): number => (k * ny + j) * nx + i;
  const r = (BLOCK / 2) * grain * Math.sqrt(3);
  const blocks: { i: number; j: number; k: number; parts: Part[]; wide: Part[] }[] = [];
  const soft = Math.max(...parts.map((p) => p.soft));
  // Which blocks there can be anything in at all.
  const [bx, by, bz] = [(nx - 1) / BLOCK, (ny - 1) / BLOCK, (nz - 1) / BLOCK];
  const used = new Uint8Array(bx * by * bz);
  const side = BLOCK * grain;
  for (const p of parts) {
    if (p.cut) continue;
    const reach = p.r + r;
    const first = [p.x, p.y, p.z].map((v, a) => Math.max(0, Math.ceil((v - reach - lo[a]!) / side - 0.5)));
    const last = [p.x, p.y, p.z].map((v, a) => Math.floor((v + reach - lo[a]!) / side - 0.5));
    for (let k = first[2]!; k <= Math.min(bz - 1, last[2]!); k++)
      for (let j = first[1]!; j <= Math.min(by - 1, last[1]!); j++) {
        const [y, z] = [y0 + (j + 0.5) * side - p.y, z0 + (k + 0.5) * side - p.z];
        const left = reach * reach - y * y - z * z;
        if (left < 0) continue;
        for (let i = first[0]!; i <= Math.min(bx - 1, last[0]!); i++) {
          const x = x0 + (i + 0.5) * side - p.x;
          if (x * x <= left) used[(k * by + j) * bx + i] = 1;
        }
      }
  }
  for (let k = 0; k < nz - 1; k += BLOCK)
    for (let j = 0; j < ny - 1; j += BLOCK)
      for (let i = 0; i < nx - 1; i += BLOCK) {
        if (!used[((k / BLOCK) * by + j / BLOCK) * bx + i / BLOCK]) continue;
        const half = side / 2;
        const [cx, cy, cz] = [x0 + i * grain + half, y0 + j * grain + half, z0 + k * grain + half];
        const near: Part[] = [];
        const d = farOf(parts, cx, cy, cz);
        if (Math.abs(d) > r * 1.7 + soft) {
          if (d < 0)
            for (let c = 0; c <= BLOCK; c++)
              for (let b = 0; b <= BLOCK; b++)
                far.fill(-1, at(i, j + b, k + c), at(i, j + b, k + c) + BLOCK + 1);
          continue;
        }
        // Whatever may have a say about the skin in here, and about how much light gets to it.
        const wide: Part[] = [];
        for (const p of parts) {
          const [a, b, c] = [p.x - cx, p.y - cy, p.z - cz];
          const room = Math.abs(d) + r * 2 + soft + 0.12 + p.r;
          if (a * a + b * b + c * c > room * room) continue;
          const v = p.far(cx, cy, cz);
          const spare = p.cut ? v - Math.max(0, -d) : v;
          if (spare > Math.abs(d) + r * 2.2 + p.soft + 0.12) continue;
          wide.push(p);
          if (spare < Math.abs(d) + r * 2.2 + p.soft + 0.03) near.push(p);
        }
        blocks.push({ i, j, k, parts: near, wide });
      }
  const seen = new Uint8Array(far.length);
  // Only now, so that no block that is solid paints over the edge of one that is not.
  for (const b of blocks)
    for (let k = b.k; k <= b.k + BLOCK; k++)
      for (let j = b.j; j <= b.j + BLOCK; j++)
        for (let i = b.i; i <= b.i + BLOCK; i++) {
          const o = at(i, j, k);
          if (seen[o]) continue;
          seen[o] = 1;
          far[o] = farOf(b.parts, x0 + i * grain, y0 + j * grain, z0 + k * grain);
        }
  const points = new Map<number, number>();
  const e = grain * 0.35;
  for (const b of blocks)
    for (let k = b.k; k < b.k + BLOCK; k++)
      for (let j = b.j; j < b.j + BLOCK; j++)
        for (let i = b.i; i < b.i + BLOCK; i++) {
          let [n, sx, sy, sz] = [0, 0, 0, 0];
          for (const [a, c] of EDGES) {
            const [u, v] = [far[at(i + a[0], j + a[1], k + a[2])]!, far[at(i + c[0], j + c[1], k + c[2])]!];
            if (u < 0 === v < 0) continue;
            const t = u / (u - v);
            sx += a[0] + (c[0] - a[0]) * t;
            sy += a[1] + (c[1] - a[1]) * t;
            sz += a[2] + (c[2] - a[2]) * t;
            n++;
          }
          if (!n) continue;
          let [x, y, z] = [x0 + (i + sx / n) * grain, y0 + (j + sy / n) * grain, z0 + (k + sz / n) * grain];
          // Onto the skin itself.
          let way = lean(b.parts, x, y, z, e);
          for (let s = 0; s < 2; s++) {
            const l = Math.sqrt(dot(way, way)) || 1;
            const d = clamp(farOf(b.parts, x, y, z), -grain * 0.6, grain * 0.6);
            [x, y, z] = [x - (way[0] / l) * d, y - (way[1] / l) * d, z - (way[2] / l) * d];
          }
          way = lean(b.parts, x, y, z, e);
          const l = Math.sqrt(dot(way, way)) || 1;
          const m: P3 = [way[0] / l, way[1] / l, way[2] / l];
          // How much of the way out is free, close to the skin and further off.
          let open = 1;
          for (const [h, w, who] of [
            [0.018, 0.5, b.parts],
            [0.055, 0.5, b.wide],
            [0.12, 0.4, b.wide],
          ] as const)
            open -= w * clamp((h - farOf(who, x + m[0] * h, y + m[1] * h, z + m[2] * h)) / h, 0, 1);
          // And whether it is an edge, that hands and rain have polished.
          const h = 0.012 + grain * 0.4;
          const edge = clamp(1 + farOf(b.parts, x - m[0] * h, y - m[1] * h, z - m[2] * h) / h, 0, 1);
          points.set(at(i, j, k), out.pos.length / 3);
          out.pos.push(x, y, z);
          out.nor.push(...m);
          out.own.push(clamp(open, 0.05, 1), edge);
        }
  const quad = (a: number, b: number, c: number, d: number, turned: boolean): void => {
    const [p, q, s, t] = [a, b, c, d].map((v) => points.get(v)) as (number | undefined)[];
    if (p === undefined || q === undefined || s === undefined || t === undefined) return;
    if (turned) out.index.push(p, s, q, p, t, s);
    else out.index.push(p, q, s, p, s, t);
  };
  for (const b of blocks)
    for (let k = Math.max(1, b.k); k < b.k + BLOCK; k++)
      for (let j = Math.max(1, b.j); j < b.j + BLOCK; j++)
        for (let i = Math.max(1, b.i); i < b.i + BLOCK; i++) {
          const o = far[at(i, j, k)]! < 0;
          if (o !== far[at(i + 1, j, k)]! < 0)
            quad(at(i, j - 1, k - 1), at(i, j, k - 1), at(i, j, k), at(i, j - 1, k), !o);
          if (o !== far[at(i, j + 1, k)]! < 0)
            quad(at(i - 1, j, k - 1), at(i - 1, j, k), at(i, j, k), at(i, j, k - 1), !o);
          if (o !== far[at(i, j, k + 1)]! < 0)
            quad(at(i - 1, j - 1, k), at(i, j - 1, k), at(i, j, k), at(i - 1, j, k), !o);
        }
}

const CORNERS: P3[] = [0, 1, 2, 3, 4, 5, 6, 7].map((v): P3 => [v & 1, (v >> 1) & 1, v >> 2]);
const EDGES = CORNERS.flatMap((a, i) =>
  CORNERS.slice(i + 1)
    .filter((b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) === 1)
    .map((b) => [a, b] as const),
);

/** A tube along some points. */
function tube({ points, r, end }: Rod, sides: number, out: Skin): void {
  const base = out.pos.length / 3;
  points.forEach((p, i) => {
    const way = unit(sub(points[Math.min(points.length - 1, i + 1)]!, points[Math.max(0, i - 1)]!));
    const side = unit(cross(way, Math.abs(way[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
    const up = cross(side, way);
    const thick = r + ((end - r) * i) / (points.length - 1);
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      const n = add([side[0] * Math.cos(a), side[1] * Math.cos(a), side[2] * Math.cos(a)], up, Math.sin(a));
      out.pos.push(...add(p, n, thick));
      out.nor.push(...n);
      out.own.push(1, 0.6);
      if (!i) continue;
      const [q, s] = [base + (i - 1) * sides + k, base + (i - 1) * sides + ((k + 1) % sides)];
      out.index.push(q, s, s + sides, q, s + sides, q + sides);
    }
  });
}

const STOUT = 0.014;

/** The whole of it as triangles. `coarse` says how many times the grain is as wide as it could be. */
export function fire(clay: Clay, coarse = 1): Bare {
  const out = new Skin();
  if (coarse > 4) {
    // From far off hands and faces are but part of the body, and all is a little stouter, or arms fall through the net.
    const all = [...clay.lumps.values()];
    cast(
      all.flatMap((l) =>
        l.parts.map((p) => (p.cut ? p : { ...p, r: p.r + STOUT, far: (x, y, z) => p.far(x, y, z) - STOUT })),
      ),
      all[0]!.grain * coarse * 0.72,
      out,
    );
  } else for (const { parts, grain } of clay.lumps.values()) cast(parts, grain * coarse, out);
  for (const rod of clay.rods) tube(rod, coarse > 2 ? 3 : 6, out);
  const n = out.pos.length / 3;
  const nor = new Int8Array(n * 4);
  const own = new Uint8Array(n * 4);
  let far = 0;
  const pos = new Float32Array(out.pos);
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < 3; a++) nor[i * 4 + a] = Math.round(out.nor[i * 3 + a]! * 127);
    own[i * 4] = Math.round(out.own[i * 2]! * 255);
    own[i * 4 + 1] = Math.round(out.own[i * 2 + 1]! * 255);
    far = Math.max(far, Math.hypot(pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!));
  }
  return {
    attributes: [
      { name: 'position', array: pos, size: 3, normalized: false },
      { name: 'normal', array: nor, size: 4, normalized: true },
      { name: 'aCast', array: own, size: 4, normalized: true },
    ],
    index: n > 65535 ? new Uint32Array(out.index) : new Uint16Array(out.index),
    box: null,
    sphere: [0, 0, 0, far],
  };
}
