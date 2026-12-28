/**
 * Building sites: a hoarding of tin round bare ground, the bones of a house, a crane. Where they are comes from
 * OpenStreetMap, see `tools/skopje/sites.py`; how far each house has got is a guess, but for the tower by the river.
 */
import { SKOPJE } from './where';
import { hash2 } from '../core/math';
import { frame, type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { rod } from './kit';
import { Lay, TILE } from './lie';
import { from, type Spot, stop, within } from './masonry';
import { clear } from './monuments';
import type { Yard } from './raise';
import plots from './sites.json';
import { fill, Land, LAND_ROW, lay, LAID, type Tile } from './tile';

const CONCRETE = rgb(0xa9a59c);
const FRESH = rgb(0xb9b5ab);
const BRICKS = [0xa8654c, 0x9c5a45, 0xb07a5e].map(rgb);
/** Blocks of light concrete, which most tall houses are walled up with. */
const BLOCKS = rgb(0x99958c);
const TINS = [0xb4b8b8, 0xc3c5c2, 0x8f999c, 0x47708f, 0xd8d6cf, 0x5d7a62].map(rgb);
const FEET = rgb(0x9b978e);
const POLE = rgb(0x8c8f90);
const PLANK = rgb(0xa88a5c);
const PROP = rgb(0xd9a52b);
const RUST = rgb(0x7a4a34);
const CRANES = [0xe3ab2a, 0xe3ab2a, 0xc94a2e].map(rgb);
const CABIN = rgb(0xe3e2dc);
const GRAVEL = rgb(0xa79d8c);

type Ring = readonly number[];
interface Site {
  /** What is fenced in. */
  ring: Ring;
  houses: readonly Ring[];
  /** Bounds of the ring. */
  box: readonly [number, number, number, number];
  /** Its middle. */
  x: number;
  z: number;
}
/** A house that is going up: a rectangle, and how many floors there are. */
interface Frame extends Spot {
  long: number;
  wide: number;
  floors: number;
  seed: number;
}

/** Somebody has looked at this one: a tower in its scaffolding, and the first floors of what goes beside it. */
const KNOWN: { x: number; z: number; frames: readonly Omit<Frame, 'seed'>[] }[] = [
  {
    x: 369,
    z: 364,
    frames: [
      { x: 389, z: 371, angle: 0.29, long: 15, wide: 11, floors: 22 },
      { x: 351, z: 328, angle: 0.29, long: 22, wide: 15, floors: 2 },
    ],
  },
];

/** A ring moved out by some metres, for houses round which nobody has drawn a fence. */
function wider(r: Ring, d: number): number[] {
  const n = r.length / 2;
  const at = (i: number): [number, number] => [r[((i + n) % n) * 2]!, r[((i + n) % n) * 2 + 1]!];
  let sum = 0;
  for (let i = 0; i < n; i++) sum += at(i)[0] * at(i + 1)[1] - at(i + 1)[0] * at(i)[1];
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const side = (a: [number, number], b: [number, number]): [number, number] => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [((b[1] - a[1]) / l) * Math.sign(sum), (-(b[0] - a[0]) / l) * Math.sign(sum)];
    };
    const [p, q] = [side(at(i - 1), at(i)), side(at(i), at(i + 1))];
    const k = d / Math.max(0.4, 1 + p[0] * q[0] + p[1] * q[1]);
    out.push(at(i)[0] + (p[0] + q[0]) * k, at(i)[1] + (p[1] + q[1]) * k);
  }
  return out;
}

const SITES: readonly Site[] = (plots as { ring: number[] | null; houses: number[][] }[]).map((s) => {
  const ring = s.ring ?? wider(s.houses[0]!, 5);
  const xs = ring.filter((_, i) => !(i & 1));
  const zs = ring.filter((_, i) => i & 1);
  const box = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] as const;
  const mean = (l: number[]): number => l.reduce((a, b) => a + b, 0) / l.length;
  return { ring, houses: s.houses, box, x: mean(xs), z: mean(zs) };
});

function inside(r: Ring | Float32Array, x: number, z: number): boolean {
  let odd = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const [ax, az, bx, bz] = [r[j]!, r[j + 1]!, r[i]!, r[i + 1]!];
    if (az > z !== bz > z && x < ax + ((bx - ax) * (z - az)) / (bz - az)) odd = !odd;
  }
  return odd;
}

const about = (tile: Tile): Site[] =>
  SITES.filter(
    ({ box }) =>
      box[2] > tile.x0 - 4 &&
      box[3] > tile.z0 - 4 &&
      box[0] < tile.x0 + TILE + 4 &&
      box[1] < tile.z0 + TILE + 4,
  );
const holds = (tile: Tile, x: number, z: number): boolean =>
  x >= tile.x0 && z >= tile.z0 && x < tile.x0 + TILE && z < tile.z0 + TILE;

/** Takes away what grew and stood there before, and leaves bare ground. */
export function clearSites(tile: Tile): void {
  if (!SKOPJE) return;
  for (const s of about(tile)) {
    clear(tile, (x, z) => inside(s.ring, x, z));
    fill([new Float32Array(s.ring)], tile.x0, tile.z0, LAND_ROW / TILE, LAND_ROW, (a, b) =>
      tile.land.fill(Land.Bare, a, b),
    );
    // The map draws a house as if it were finished.
    tile.houses = tile.houses.filter(({ rings: [r], mark, look }) => {
      if (mark || look) return true;
      return !s.houses.some((h) => {
        const reach = wider(h, 1.5);
        let within = 0;
        for (let i = 0; i < r!.length; i += 2) within += +inside(reach, r![i]!, r![i + 1]!);
        return within > r!.length * 0.35;
      });
    });
  }
}

/** Whether a place in a square is free of streets and houses. */
function freeIn(tile: Tile, laid: Uint8Array): (x: number, z: number) => boolean {
  return (x, z) => {
    if (!holds(tile, x, z)) return false;
    const on = laid[Math.floor((z - tile.z0) * 2) * LAID + Math.floor((x - tile.x0) * 2)]!;
    if (on !== Lay.None && on !== Lay.Verge) return false;
    return !tile.houses.some((h) => inside(h.rings[0]!, x, z));
  };
}

/** Half lengths and half widths of what is built, from the largest down. */
const SIZES = [
  [34, 17],
  [26, 13],
  [20, 11],
  [15, 9],
  [11, 8],
  [8, 6],
] as const;

/** The largest house that has room in a ring, as near to its middle as can be. */
function fit(ring: Ring, pad: number, ok: (x: number, z: number) => boolean, from0 = 0): Frame | null {
  let angle = 0;
  let most = 0;
  let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const [dx, dz] = [ring[i]! - ring[j]!, ring[i + 1]! - ring[j + 1]!];
    if (Math.hypot(dx, dz) > most) [most, angle] = [Math.hypot(dx, dz), Math.atan2(dz, dx)];
    [x0, z0] = [Math.min(x0, ring[i]!), Math.min(z0, ring[i + 1]!)];
    [x1, z1] = [Math.max(x1, ring[i]!), Math.max(z1, ring[i + 1]!)];
  }
  const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  const step = Math.max(2, Math.max(x1 - x0, z1 - z0) / 14);
  for (const [long, wide] of SIZES.slice(from0)) {
    let best: Frame | null = null;
    let near = Infinity;
    for (let x = x0; x <= x1; x += step)
      for (let z = z0; z <= z1; z += step)
        for (const turn of [0, Math.PI / 2]) {
          const far = Math.hypot(x - mx, z - mz);
          if (far >= near) continue;
          const p = { x, z, angle: angle + turn };
          let fits = true;
          const [a, b] = [long + pad, wide + pad];
          // Close enough together that no lane slips through between.
          const [du, dv] = [a, b].map((s) => (s * 2) / Math.ceil(s));
          for (let u = -a; fits && u <= a + 0.1; u += du!)
            for (let v = -b; fits && v <= b + 0.1; v += dv!) {
              const q = from(p, u, v);
              fits = inside(ring, q[0], q[1]) && ok(q[0], q[1]);
            }
          if (fits) [best, near] = [{ ...p, long, wide, floors: 0, seed: 0 }, far];
        }
    if (best) return best;
  }
  return null;
}

/** A house with wings is put together from up to three. */
function parts(ring: Ring, built: (x: number, z: number) => boolean): Frame[] {
  const list: Frame[] = [];
  const taken = (x: number, z: number): boolean =>
    list.some((f) => {
      const [dx, dz] = [x - f.x, z - f.z];
      const [c, s] = [Math.cos(f.angle), Math.sin(f.angle)];
      return Math.abs(dx * c + dz * s) < f.long + 0.6 && Math.abs(dz * c - dx * s) < f.wide + 0.6;
    });
  while (list.length < 3) {
    const f = fit(ring, 0, (x, z) => !built(x, z) && !taken(x, z));
    if (!f) break;
    list.push(f);
  }
  return list;
}

function framesOf(
  s: Site,
  free: (x: number, z: number) => boolean,
  built: (x: number, z: number) => boolean,
): Frame[] {
  const seed = Math.abs(Math.round(s.x) * 3 + Math.round(s.z));
  const known = KNOWN.find((k) => Math.hypot(k.x - s.x, k.z - s.z) < 30);
  if (known) return known.frames.map((f, i) => ({ ...f, seed: seed + i }));
  const found = s.houses.length
    ? s.houses.flatMap((h) => parts(h, built))
    : [fit(s.ring, 4, free, 1 + (seed & 1))];
  return found
    .filter((f) => f !== null)
    .map((f, i) => {
      const luck = hash2(seed, 0, 41);
      // Halls are one floor high, and the smallest houses few.
      const most = f.long > 30 ? 3 : f.long < 12 ? 4 : 9;
      return { ...f, seed: seed + i, floors: 1 + Math.floor(luck * most) };
    });
}

const HIGH = 3.05;
const BAY = 5;

/** Slabs on columns, walled up from below, with props and bare steel at the top. */
function bones(y: Yard, f: Frame): void {
  const luck = (n: number): number => hash2(f.seed, n, 43);
  const { long: l, wide: w, floors } = f;
  const h = y.lie.height(f.x, f.z);
  const low = Math.min(...[-1, 1].flatMap((s) => [-1, 1].map((t) => y.lie.height(...from(f, l * s, w * t)))));
  const [nu, nv] = [Math.round((l * 2) / BAY), Math.round((w * 2) / BAY)];
  const [du, dv] = [((l - 0.3) * 2) / nu, ((w - 0.3) * 2) / nv];
  const walled = floors > 12 ? floors - 2 : Math.max(0, floors - 1 - Math.floor(luck(1) * 3));
  const brick = floors > 6 ? BLOCKS : BRICKS[Math.floor(luck(2) * BRICKS.length)]!;
  const base = Math.max(h, low) + 0.25;
  const top = base + floors * HIGH;
  within(y, f, 0, (g) => {
    g.box(-l - 0.2, low - 1, -w - 0.2, l + 0.2, base, w + 0.2, CONCRETE);
    for (let k = 1; k <= floors; k++) {
      const at = base + k * HIGH;
      g.box(-l - 0.5, at - 0.24, -w - 0.5, l + 0.5, at, w + 0.5, k === floors ? FRESH : CONCRETE, {
        bottom: true,
      });
    }
    for (let i = 0; i <= nu; i++)
      for (let j = 0; j <= nv; j++) {
        if (i % nu && j % nv && (i + j) % 2) continue;
        const [u, v] = [-l + 0.3 + i * du, -w + 0.3 + j * dv];
        g.box(u - 0.2, base, v - 0.2, u + 0.2, top + 0.02, v + 0.2, CONCRETE);
        // Steel that waits for the next floor.
        if (i % nu === 0 || j % nv === 0)
          for (const e of [-1, 1])
            rod(g, [u + 0.12 * e, top, v + 0.1 * e], [u + 0.12 * e, top + 1.1, v + 0.1 * e], 0.025, RUST);
      }
    // The stairs go ahead of the rest.
    g.box(-1.8, base, -1.6, 1.8, top + 2.6, 1.6, shade(CONCRETE, 0.94));
    for (let k = 0; k < walled; k++) {
      const [a, b] = [base + k * HIGH, base + (k + 1) * HIGH - 0.24];
      const c = shade(brick, 0.92 + 0.16 * luck(k + 5));
      const wall = (
        n: number,
        d: number,
        put: (from: number, to: number, lo: number, hi: number) => void,
      ): void => {
        for (let i = 0; i < n; i++) {
          const s = -((n * d) / 2) + i * d;
          put(s, s + d, a, a + 0.9);
          put(s, s + d * 0.3, a + 0.9, b);
          put(s + d * 0.75, s + d, a + 0.9, b);
        }
      };
      for (const e of [-1, 1]) {
        wall(nu, du, (p, q, lo, hi) =>
          g.box(p, lo, e * w - 0.12 * (1 + e), q, hi, e * w + 0.12 * (1 - e), c),
        );
        wall(nv, dv, (p, q, lo, hi) =>
          g.box(e * l - 0.12 * (1 + e), lo, p, e * l + 0.12 * (1 - e), hi, q, c),
        );
      }
    }
    // Props under the slab that was poured last.
    for (let i = 0; i < nu * 2; i++)
      for (const v of [-w + 0.9, -w / 3, w / 3, w - 0.9]) {
        const u = -l + ((i + 0.5) * l) / nu;
        rod(g, [u, top - HIGH, v], [u, top - 0.24, v], 0.045, PROP);
      }
    if (floors > 3 && (floors > 12 || luck(3) < 0.55)) scaffold(g, l + 1.3, w + 1.3, low, base, floors);
  });
  stop(y, f, -l, -w, l, w, low - 2, top);
}

/** Poles and planks, all round. */
function scaffold(g: GeoBuilder, l: number, w: number, low: number, base: number, floors: number): void {
  const top = base + floors * HIGH + 1;
  const pole = (u: number, v: number): void =>
    g.box(u - 0.035, low - 0.5, v - 0.035, u + 0.035, top, v + 0.035, POLE);
  const [nu, nv] = [Math.round((l * 2) / 2.8), Math.round((w * 2) / 2.8)];
  for (const e of [-1, 1]) {
    for (let i = 0; i <= nu; i++) pole(-l + (i * l * 2) / nu, e * w);
    for (let i = 1; i < nv; i++) pole(e * l, -w + (i * w * 2) / nv);
    for (let k = 1; k <= floors; k++) {
      const at = base + k * HIGH - 0.7;
      g.box(-l, at, Math.min(e * w, e * (w - 0.7)), l, at + 0.05, Math.max(e * w, e * (w - 0.7)), PLANK, {
        bottom: true,
      });
      g.box(Math.min(e * l, e * (l - 0.7)), at, -w, Math.max(e * l, e * (l - 0.7)), at + 0.05, w, PLANK, {
        bottom: true,
      });
      g.box(-l, at + 0.95, e * w - 0.025, l, at + 1, e * w + 0.025, POLE, { bottom: true });
      g.box(e * l - 0.025, at + 0.95, -w, e * l + 0.025, at + 1, w, POLE, { bottom: true });
    }
  }
}

/** A crane on a mast of lattice, with its arm wherever the wind has turned it. */
function crane(y: Yard, x: number, z: number, high: number, seed: number): void {
  const h = y.lie.height(x, z);
  const c = CRANES[seed % CRANES.length]!;
  const half = 0.8;
  within(y, { x, z, angle: hash2(seed, 1, 47) * 6.28 }, h, (g) => {
    g.box(-2.4, -1, -2.4, 2.4, 0.7, 2.4, CONCRETE);
    const corner = (k: number, up: number): P3 => [
      k === 0 || k === 3 ? -half : half,
      up,
      k < 2 ? -half : half,
    ];
    for (let k = 0; k < 4; k++) {
      g.beam(corner(k, 0.6), corner(k, high), 0.09, c);
      const n = Math.round(high / 2);
      for (let i = 0; i < n; i++) {
        const [a, b] = [(i * high) / n + 0.6, ((i + 1) * high) / n];
        const next = (k + 1) % 4;
        rod(g, corner(i % 2 ? k : next, a), corner(i % 2 ? next : k, b), 0.05, c);
      }
    }
    const reach = 26 + hash2(seed, 2, 47) * 14;
    // The arm has three edges, one of them on top.
    for (const [v, up] of [
      [-0.6, 0],
      [0.6, 0],
      [0, 1.1],
    ] as const)
      g.beam([-11, high + up, v], [up ? reach - 1 : reach, high + up, v], 0.07, c);
    for (let i = 0; i < reach / 1.5; i++)
      for (const v of [-0.6, 0.6]) {
        rod(g, [i * 1.5, high, v], [i * 1.5 + 0.75, high + 1.1, 0], 0.04, c);
        rod(g, [i * 1.5 + 0.75, high + 1.1, 0], [i * 1.5 + 1.5, high, v], 0.04, c);
      }
    g.box(-11, high - 2, -0.9, -8.4, high + 0.3, 0.9, FEET, { bottom: true });
    g.beam([0, high, 0], [0, high + 5.5, 0], 0.16, c);
    rod(g, [0, high + 5.5, 0], [reach * 0.66, high + 1.1, 0], 0.045, POLE);
    rod(g, [0, high + 5.5, 0], [-10, high + 0.3, 0], 0.045, POLE);
    g.box(0.9, high - 2, 0.5, 2.3, high - 0.2, 1.8, CABIN, { bottom: true });
    g.box(2.3, high - 1.5, 0.6, 2.34, high - 0.4, 1.7, rgb(0x4a5a63), { bottom: true });
    const hook = reach * (0.35 + 0.4 * hash2(seed, 3, 47));
    rod(g, [hook, high, 0], [hook, high * 0.62, 0], 0.03, POLE);
    g.box(hook - 0.3, high * 0.62 - 0.7, -0.3, hook + 0.3, high * 0.62, 0.3, c, { bottom: true });
  });
  y.block(x, z, 1.2, 1.2, 0, h - 1, h + high);
}

/** Sheets of tin on posts, whose feet are blocks of concrete; a gap is left for lorries. */
function hoarding(y: Yard, tile: Tile, s: Site, free: (x: number, z: number) => boolean): void {
  const c = TINS[Math.floor(hash2(Math.round(s.x), Math.round(s.z), 48) * TINS.length)]!;
  const { ring } = s;
  const g = y.solid;
  let total = 0;
  for (let i = 0; i < ring.length; i += 2) {
    const j = (i + 2) % ring.length;
    const [ax, az, bx, bz] = [ring[i]!, ring[i + 1]!, ring[j]!, ring[j + 1]!];
    const long = Math.hypot(bx - ax, bz - az);
    if (long < 0.5) continue;
    const n = Math.max(1, Math.round(long / 2.5));
    const angle = Math.atan2(bz - az, bx - ax);
    // Which side is in.
    const turn = inside(ring, (ax + bx) / 2 - Math.sin(angle) * 0.4, (az + bz) / 2 + Math.cos(angle) * 0.4);
    const [ix, iz] = [-Math.sin(angle) * (turn ? 1 : -1), Math.cos(angle) * (turn ? 1 : -1)];
    for (let k = 0; k < n; k++, total++) {
      const [x, z] = [ax + ((bx - ax) * (k + 0.5)) / n, az + ((bz - az) * (k + 0.5)) / n];
      if (!holds(tile, x, z) || total % 46 === 7 || total % 46 === 8) continue;
      // Within the line, and never on a street.
      const reach = long / n / 2;
      const d = [0.4, 1.4, 2.4, 3.4].find((q) =>
        [-1, -0.6, -0.2, 0.2, 0.6, 1].every((e) =>
          [q - 0.3, q, q + 0.3].every((o) =>
            free(x + ix * o + Math.cos(angle) * reach * e, z + iz * o + Math.sin(angle) * reach * e),
          ),
        ),
      );
      if (d === undefined) continue;
      const [px, pz] = [x + ix * d, z + iz * d];
      const half = long / n / 2 + 0.02;
      const [ux, uz] = [Math.cos(angle) * half, Math.sin(angle) * half];
      const [ya, yb] = [y.lie.height(px - ux, pz - uz), y.lie.height(px + ux, pz + uz)];
      const tint = shade(c, 0.88 + 0.2 * hash2(total, Math.round(s.x), 49));
      const at = (e: number, up: number, out: number): P3 => [
        px + ux * e + ix * out,
        (e < 0 ? ya : yb) + up,
        pz + uz * e + iz * out,
      ];
      // In ridges, light above and dark below.
      for (let q = 0; q < 4; q++) {
        const [lo, hi] = [0.08 + q * 0.5, 0.58 + q * 0.5];
        const dark = shade(tint, 0.78);
        const [a, b, e, f] = [at(-1, lo, 0), at(1, lo, 0), at(1, hi, 0), at(-1, hi, 0)];
        if (turn) {
          g.quad(b, a, f, e, dark, tint);
          g.quad(a, b, e, f, shade(dark, 0.8), shade(tint, 0.8));
        } else {
          g.quad(a, b, e, f, dark, tint);
          g.quad(b, a, f, e, shade(dark, 0.8), shade(tint, 0.8));
        }
      }
      g.beam(at(-1, -0.2, 0.06), at(-1, 2.2, 0.06), 0.035, POLE);
      g.beam(at(-1, 1.7, 0.08), at(-1, 0.1, 0.9), 0.03, POLE);
      const foot = at(-1, 0, 0.9);
      g.at = frame(foot[0], foot[1], foot[2], angle);
      g.box(-0.45, -0.3, -0.25, 0.45, 0.28, 0.25, FEET);
      g.reset();
      y.block(px, pz, half, 0.12, angle, Math.min(ya, yb) - 1, Math.max(ya, yb) + 2.1, false);
    }
  }
}

/** Where people change, a heap of gravel, and bricks on pallets. */
function litter(y: Yard, s: Site, free: (x: number, z: number) => boolean, taken: Frame[]): void {
  const seed = Math.abs(Math.round(s.x) + Math.round(s.z) * 5);
  const spot = (n: number, r: number): [number, number] | null => {
    for (let t = 0; t < 30; t++) {
      const x = s.box[0] + (s.box[2] - s.box[0]) * hash2(seed + t, n, 50);
      const z = s.box[1] + (s.box[3] - s.box[1]) * hash2(seed + t, n, 51);
      const clear = [0, 1, 2, 3, 4, 5].every((k) => {
        const [px, pz] = [x + Math.cos(k * 1.05) * r, z + Math.sin(k * 1.05) * r];
        return inside(s.ring, px, pz) && free(px, pz);
      });
      if (!clear) continue;
      if (taken.every((f) => Math.hypot(f.x - x, f.z - z) > Math.hypot(f.long, f.wide) + r + 1))
        return [x, z];
    }
    return null;
  };
  const cabin = spot(1, 5);
  if (cabin) {
    const [x, z] = cabin;
    const h = y.lie.height(x, z);
    const angle = hash2(seed, 5, 52) * Math.PI;
    within(y, { x, z, angle }, h, (g) => {
      for (let k = 0; k < (seed % 2 ? 2 : 1); k++) {
        const a = k * 2.65;
        g.box(-3, a - (k ? 0 : 0.4), -1.2, 3, a + 2.6, 1.2, CABIN, { base: shade(CABIN, 0.86) });
        for (const e of [-1, 1]) {
          const pane = (u0: number, u1: number, lo: number, hi: number, c: Rgb): void => {
            const at = (u: number, up: number): P3 => [u, a + up, 1.22 * e];
            if (e > 0) g.quad(at(u0, lo), at(u1, lo), at(u1, hi), at(u0, hi), c);
            else g.quad(at(u1, lo), at(u0, lo), at(u0, hi), at(u1, hi), c);
          };
          pane(-2.3, -1.1, 1, 2, rgb(0x4a5a63));
          pane(0.9, 1.75, 0.1, 2.1, rgb(0x6f8596));
        }
      }
    });
    y.block(x, z, 3, 1.2, angle, h - 1, h + 2.6 * (seed % 2 ? 2 : 1));
  }
  const heap = spot(2, 4);
  if (heap) {
    const [x, z] = heap;
    const h = y.lie.height(x, z);
    y.solid.cylinder(x, h - 0.4, z, 3.4, h + 1.7, 0.4, 9, GRAVEL);
    y.solid.cylinder(x + 2.1, h - 0.4, z + 1.2, 2.2, h + 0.9, 0.3, 8, shade(GRAVEL, 0.93));
    y.block(x, z, 1.8, 1.8, 0, h - 1, h + 1.2, false);
  }
  const bricks = spot(3, 2.5);
  if (bricks) {
    const [x, z] = bricks;
    const h = y.lie.height(x, z);
    within(y, { x, z, angle: hash2(seed, 6, 52) * 3 }, h, (g) => {
      for (const [u, v, up] of [
        [-0.8, 0, 1],
        [0.6, 0.1, 1.15],
        [-0.7, 1.4, 0.7],
      ] as const) {
        g.box(u - 0.6, -0.2, v - 0.5, u + 0.6, 0.14, v + 0.5, PLANK);
        g.box(u - 0.55, 0.14, v - 0.45, u + 0.55, up, v + 0.45, BRICKS[seed % 3]!);
      }
    });
    y.block(x, z, 1.3, 1.3, 0, h - 1, h + 1, false);
  }
}

export function putSites(tile: Tile, y: Yard): void {
  if (!SKOPJE) return;
  const list = about(tile);
  if (!list.length) return;
  const laid = lay(tile);
  const free = freeIn(tile, laid);
  /** For a house whose place is known, only another house or a street is in the way. */
  const built = (x: number, z: number): boolean => {
    if (!holds(tile, x, z)) return false;
    const on = laid[Math.floor((z - tile.z0) * 2) * LAID + Math.floor((x - tile.x0) * 2)]!;
    return (
      on === Lay.Road ||
      on === Lay.Lot ||
      on === Lay.Path ||
      tile.houses.some((h) => inside(h.rings[0]!, x, z))
    );
  };
  for (const s of list) {
    hoarding(y, tile, s, free);
    // All else is up to the square that has the middle of it.
    if (!holds(tile, s.x, s.z)) continue;
    const frames = framesOf(s, free, built);
    for (const f of frames) bones(y, f);
    const main = frames[0];
    if (main && (main.floors > 3 || main.long > 18)) {
      const high = Math.max(20, main.floors * HIGH + 12);
      const side = [1, -1].map((e) => from(main, main.long * 0.3, e * (main.wide + 4.5)));
      const [x, z] = side.find(
        ([a, b]) =>
          inside(s.ring, a, b) && [-1.3, 1.3].every((d) => free(a + d, b + d) && free(a + d, b - d)),
      ) ?? [NaN, NaN];
      if (!Number.isNaN(x)) crane(y, x, z, high, main.seed);
    }
    litter(y, s, free, frames);
  }
}

/** Whether a place is on one of them. */
export const onSite = (x: number, z: number): boolean => SKOPJE && SITES.some((s) => inside(s.ring, x, z));
