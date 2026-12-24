/** The centre of the city: towers, shopfronts at their feet, and what stands on their roofs. */
import { Group, Mesh } from 'three';
import { lerp, Rng } from '../../core/math';
import { CENTRE, OBELISK, STOREY, type Tier, type Tower } from '../../world/city';
import type { Settled } from '../../world/world';
import { bake, type Baked, type Bare, dress, type Slab, strip } from '../bake';
import { ellipsoid, moulding, roundBox, type Spot, unit3 } from '../curves';
import {
  blend,
  ChunkedBuilder,
  frame,
  type Frame,
  type GeoBuilder,
  type P3,
  type Rgb,
  rgb,
  shade,
} from '../geo';
import { DetailGroup, handOver } from '../lod';
import { AWNINGS, BLOOMS, FRAME, GLASS, GLASS_LIT, IRON, LEAF, STONE } from '../town/palette';
import { hang, SHOPS as SIGNS, signColor, SignPainter } from '../town/signs';
import { clump, dome, garden, glassCrown, hat, mansard, parapet, ROOF } from './crowns';
import { BAYS, BLANK, facadeMaterial, FacadeBuilder, SHOPS } from './facade';
import { BLADE_KINDS, lightUp, Neon, ROOF_KINDS } from './neon';
import { drawn, lid, loft, type Radii, ringOf, stretches } from './plan';

const CHUNK = 160;
const PLANT = rgb(0xcfc9c2);
const WOOD = rgb(0x9a6b4a);
const DARK = rgb(0x3b3a46);
const LIT = rgb(0xffe2b0);
const BEACON = rgb(0xff5a3c);

export interface LaidTowers {
  walls: Slab[];
  tops: Baked;
  street: Baked[];
  signs: Bare;
  neon: Bare;
}

export function layTowers(world: Settled): LaidTowers {
  const walls = new Map<string, { builder: FacadeBuilder; x: number; z: number }>();
  const solid = new ChunkedBuilder(CHUNK);
  const mid = new ChunkedBuilder(64);
  const fine = new ChunkedBuilder(32);
  const signs = new SignPainter();
  const neon = new Neon();
  for (const t of world.towers) {
    const x = Math.floor(t.x / CHUNK);
    const z = Math.floor(t.z / CHUNK);
    let chunk = walls.get(`${x},${z}`);
    if (!chunk) {
      chunk = { builder: new FacadeBuilder(), x: (x + 0.5) * CHUNK, z: (z + 0.5) * CHUNK };
      walls.set(`${x},${z}`, chunk);
    }
    raise(t, {
      walls: chunk.builder,
      solid: solid.for(t.x, t.z),
      mid: mid.for(t.x, t.z),
      fine: fine.for(t.x, t.z),
      signs,
      neon,
    });
  }
  obelisk(solid);
  return {
    walls: [...walls.values()].map(({ builder, x, z }) => ({ x, z, geometry: strip(builder.build()) })),
    tops: bake([{ chunks: solid, range: 'full', casts: true, cell: 1.7, mottle: 0.06 }]),
    street: [
      bake([{ chunks: mid, range: 'mid', casts: true }]),
      bake([{ chunks: fine, range: 'near', casts: false }]),
    ],
    signs: signs.build(),
    neon: neon.build(),
  };
}

export class Towers {
  readonly group = new Group();
  private readonly street = new DetailGroup(90, 260);
  /** Roofs, domes and everything else on the skyline that is not a wall. */
  private readonly tops = new DetailGroup(0, Infinity, 420, 200, Infinity);
  private readonly bulk: { mesh: Mesh; x: number; z: number }[] = [];
  private shadows = 200;

  constructor() {
    this.group.add(this.tops.group, this.street.group);
  }

  add({ walls, tops, street, signs, neon }: LaidTowers): void {
    const add = (mesh: Mesh, x: number, z: number): void => {
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      this.bulk.push({ mesh, x, z });
      this.group.add(mesh);
    };
    const glass = facadeMaterial();
    for (const { x, z, geometry } of walls) add(new Mesh(handOver(dress(geometry)), glass), x, z);
    this.tops.add(tops);
    for (const l of street) this.street.add(l);
    this.group.add(hang([signs]), lightUp(neon));
  }

  /** The skyline shows from anywhere; its shopfronts and balconies within `reach`. */
  setDistances(detail: number, reach: number, simple: number, shadows: number, smallShadows: number): void {
    this.tops.set(0, Infinity, simple, shadows);
    this.street.set(detail, reach, Infinity, smallShadows);
    this.shadows = shadows;
  }

  update(x: number, z: number): void {
    this.street.update(x, z);
    this.tops.update(x, z);
    for (const b of this.bulk) {
      // High buildings throw their shadows a long way.
      b.mesh.castShadow = Math.hypot(b.x - x, b.z - z) < this.shadows + CHUNK * 1.1;
    }
  }
}

/** How round the corners of a building are, by its style and the luck of its architect. */
function rounding(t: Tower, rng: Rng): number {
  if (t.style === 3) return rng.pick([3, 4.5, 6]);
  if (t.style === 0) return rng.pick([1.6, 3, 5]);
  return t.style === 4 ? 1.4 : rng.pick([1, 1.8, 2.6]);
}

/** Corners that lean on another part of the building stay square. */
function radiiOf(t: Tower, tier: Tier, r: number): Radii {
  const most = Math.min(tier.x1 - tier.x0, tier.z1 - tier.z0) / 2 - 0.05;
  const { x0, x1, z0, z1, y0, y1 } = tier;
  const corners = [
    [x0, z1],
    [x1, z1],
    [x1, z0],
    [x0, z0],
  ] as const;
  return corners.map(([x, z]) => {
    const joined = t.tiers.some(
      (o) =>
        o !== tier &&
        o.y0 < y1 - 1 &&
        o.y1 > y0 + 1 &&
        x > o.x0 - 0.5 &&
        x < o.x1 + 0.5 &&
        z > o.z0 - 3 &&
        z < o.z1 + 3,
    );
    return joined ? 0 : Math.min(r, most);
  }) as unknown as Radii;
}

/** Order of the sides: front, right, back, left. */
const FRONT = [0, 2, 1, 3] as const;
const TURN = [0, -Math.PI / 2, Math.PI, Math.PI / 2] as const;

const rise = (path: readonly Spot[], y: number): Spot[] =>
  path.map(({ p, n }) => ({ p: [p[0], y, p[2]], n }));

interface Works {
  walls: FacadeBuilder;
  solid: GeoBuilder;
  mid: GeoBuilder;
  fine: GeoBuilder;
  signs: SignPainter;
  neon: Neon;
}

function raise(t: Tower, works: Works): void {
  const { walls, solid, mid, fine, signs } = works;
  const rng = new Rng(t.seed);
  const at = frame(t.x, t.base, t.z, t.angle);
  const seed = t.seed % 97;
  const wall = rgb(t.wall);
  const trim = rgb(t.trim);
  const storey = (y: number): number => (y - t.foot) / STOREY;
  const round = rounding(t, rng);
  // Some of the slender ones are round altogether.
  const drum = t.tiers.length > 1 && (t.style === 0 || t.style === 3 || t.style === 4) && rng.chance(0.42);
  // Darker towards the street, where less of the sky gets in.
  const lit = (y: number): Rgb => shade(wall, lerp(0.86, 1.05, Math.min(1, y / 60)));
  const main = t.fronts.indexOf(true);
  solid.at = mid.at = fine.at = at;

  for (const [i, tier] of t.tiers.entries()) {
    const r = radiiOf(t, tier, i > 0 && drum ? 99 : round);
    const ring = ringOf(tier, r, 0);
    const parts = stretches(tier, r);
    let y0 = tier.y0;
    const open = t.tiers.some((o) => o !== tier && o.y0 >= tier.y1 - 0.1 && overlaps(o, tier));
    parts.forEach((part, k) => {
      const { spots, arc, side } = part;
      const shift = seed + (k + i * 8) * 101;
      if (i === 0) {
        const front = t.fronts[FRONT[side]]! || (arc && t.fronts[FRONT[(side + 3) % 4]!]!);
        walls.band(at, rise(spots, -1.5), rise(spots, 0), -1, 0, BLANK, seed, shade(trim, 0.7));
        const foot = shade(front ? trim : wall, 0.8);
        walls.band(at, rise(spots, 0), rise(spots, t.foot), 0, 1, front ? SHOPS : BLANK, seed + k, foot);
        y0 = t.foot;
      }
      walls.band(
        at,
        rise(spots, y0),
        rise(spots, tier.y1),
        storey(y0),
        storey(tier.y1),
        t.style,
        shift,
        lit(y0),
        lit(tier.y1),
      );
    });
    if (i === 0) {
      // A swelling band over the shops, and a step at the foot of the wall.
      moulding(solid, rise(ring, t.foot - 0.8), FASCIA, trim);
      moulding(
        mid,
        rise(ring, 0),
        [
          [0.02, -0.4],
          [0.16, -0.4],
          [0.16, 0.12],
          [0.02, 0.2],
        ],
        shade(trim, 0.6),
      );
    }
    lid(solid, rise(ring, tier.y1 + 0.2), ROOF);
    const y = finish(t, works, tier, ring, r, open, { seed, wall, trim, at }, rng);
    if (!open && y !== null) clutter(mid, tier, y, t, rng);
    relief(t, mid, fine, tier, r, y0, wall, trim, at);
  }

  const base = t.tiers[0]!;
  const r = radiiOf(t, base, round);
  const sides = TURN.map((angle, k) => {
    const wide = k % 2 ? base.z1 : base.x1;
    const off = k % 2 ? base.x1 : base.z1;
    return { at: turned(at, angle, off), from: -wide + r[k as 0]!, to: wide - r[((k + 1) % 4) as 0]! };
  });
  sides.forEach((side, k) => {
    if (!t.fronts[FRONT[k as 0]]) return;
    mid.at = fine.at = side.at;
    shops(
      mid,
      fine,
      signs,
      side.at,
      side.from,
      side.to,
      t.foot,
      trim,
      FRONT[k as 0] === main && t.top > 24,
      rng,
    );
    const low = base.y1 < 40;
    if ((t.style === 2 || t.style === 3) && low) balconies(mid, fine, side.from, side.to, t, wall, trim, rng);
    if ((t.style === 1 || t.style === 2) && base.y1 > t.foot + STOREY * 2.5) {
      bows(works, side.at, side.from, side.to, t, wall, trim, seed + k * 13, rng);
    }
    if (rng.chance(0.32) && base.y1 > 13) {
      // A sign standing out from the wall, near one end of it.
      const x = rng.chance(0.5) ? side.from + 0.5 : side.to - 0.5;
      const top = Math.min(base.y1 - 0.8, t.foot + rng.range(5.5, 8.5));
      works.neon.blade(side.at, x, t.foot + 0.7, top, 0.35, 1.45, rng.int(0, BLADE_KINDS - 1));
      mid.box(x - 0.12, t.foot + 0.62, 0.28, x + 0.12, top + 0.08, 1.52, IRON, { bottom: true });
      for (const y of [t.foot + 1.2, top - 0.5]) mid.beam([x, y, 0], [x, y, 0.4], 0.05, IRON);
    }
  });
  turrets(t, works, base, { seed, wall, trim, at }, rng);
}

const FASCIA = [
  [0, 0],
  [0.24, 0.03],
  [0.3, 0.1],
  [0.3, 0.62],
  [0.36, 0.7],
  [0.46, 0.84],
  [0.46, 0.94],
  [0, 1],
] as const;

interface Look {
  seed: number;
  wall: Rgb;
  trim: Rgb;
  at: Frame;
}

/** What a part of a building ends in. Returns the height of a flat roof left free, if there is one. */
function finish(
  t: Tower,
  { walls, solid, mid, neon }: Works,
  tier: Tier,
  ring: Spot[],
  r: Radii,
  built: boolean,
  look: Look,
  rng: Rng,
): number | null {
  const { wall, trim, at } = look;
  const y = tier.y1 + 0.2;
  const half = Math.min(tier.x1 - tier.x0, tier.z1 - tier.z0) / 2;
  const top = rise(ring, tier.y1);
  const luck = rng.next();
  const x = (tier.x0 + tier.x1) / 2;
  const z = (tier.z0 + tier.z1) / 2;
  const highest = tier.y1 >= t.top - 0.1;
  if (built) {
    // A terrace round the foot of the part above.
    parapet(solid, top, trim, t.style === 1 ? 0.55 : 0.3);
    return null;
  }
  if (t.style === 0 && t.tiers.length > 1 && r.every((k) => k > 0) && luck < 0.6) {
    glassCrown(walls, solid, at, tier, top, (tier.y1 - t.foot) / STOREY, t.style, look.seed, wall, rng);
    return null;
  }
  parapet(solid, top, trim, t.style === 1 ? 0.7 : t.style === 2 ? 0.55 : 0.28);
  if (t.style === 1 && t.tiers.length > 1) {
    // Steps up to a dome.
    let level = y;
    for (const k of [0.8, 0.64]) {
      const step = drawn(ring, tier, k, level);
      loft(solid, [step, drawn(ring, tier, k, level + 1.5)], () => shade(wall, 1.04));
      lid(solid, drawn(ring, tier, k, level + 1.5), shade(trim, 0.95));
      level += 1.5;
    }
    dome(solid, x, level, z, half * 0.56, wall, rng);
    return null;
  }
  if ((t.style === 1 || t.style === 2) && tier.y1 < 32 && half > 5 && luck < 0.62) {
    const sides = TURN.map((angle, k) => {
      const wide = (k % 2 ? tier.z1 - tier.z0 : tier.x1 - tier.x0) / 2;
      const off = (k % 2 ? tier.x1 - tier.x0 : tier.z1 - tier.z0) / 2;
      const home = frame(at.x + x * at.cos - z * at.sin, at.y, at.z + x * at.sin + z * at.cos, 0);
      const middle: Frame = { ...home, cos: at.cos, sin: at.sin };
      return { at: turned(middle, angle, off), from: -wide + r[k as 0]!, to: wide - r[((k + 1) % 4) as 0]! };
    });
    mansard(solid, tier, ring, wall, sides, rng);
    solid.at = at;
    return null;
  }
  if (t.style === 4 && highest) {
    // Fins run on past the roof and draw together round a needle.
    const n = 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const p = (k: number, h: number): P3 => [x + Math.cos(a) * half * k, y + h, z + Math.sin(a) * half * k];
      solid.beam(p(0.8, 0), p(0.52, half * 0.8), 0.22, trim);
      solid.beam(p(0.52, half * 0.8), p(0.1, half * 1.25), 0.18, trim);
    }
    solid.cylinder(x, y, z, half * 0.42, y + half * 0.7, half * 0.36, 18, shade(wall, 1.05));
    solid.cylinder(x, y + half * 0.7, z, half * 0.12, y + half * 2.6, 0.06, 8, trim);
    solid.glow = 1;
    ellipsoid(solid, [x, y + half * 2.6, z], [0.3, 0.3, 0.3], BEACON, 7, 4);
    solid.glow = 0;
    return null;
  }
  if (tier.y1 > 14 && tier.y1 < 70 && half > 6 && rng.chance(0.3)) {
    // Its name in letters on a frame, facing whichever way there is most street.
    const front = t.fronts[0] || t.fronts[1];
    const side = turned(
      { ...at },
      front ? (t.fronts[0] ? 0 : Math.PI) : t.fronts[2] ? -Math.PI / 2 : Math.PI / 2,
      0,
    );
    const wide = Math.min(front ? tier.x1 - tier.x0 : tier.z1 - tier.z0, 26) * 0.36;
    const off = (front ? tier.z1 - tier.z0 : tier.x1 - tier.x0) / 2 - 1.2;
    const tall = wide * 0.52;
    neon.roof(side, -wide, wide, y + 1.7, y + 1.7 + tall, off, rng.int(0, ROOF_KINDS - 1));
    solid.at = side;
    for (const e of [y + 1.7, y + 1.7 + tall])
      solid.beam([-wide, e, off - 0.2], [wide, e, off - 0.2], 0.07, IRON);
    for (let i = 0; i <= 5; i++) {
      const u = lerp(-wide, wide, i / 5);
      solid.beam([u, y, off - 0.2], [u, y + 1.7 + tall, off - 0.2], 0.07, IRON);
      solid.beam([u, y, off - 2.2], [u, y + 1.7 + tall * 0.8, off - 0.2], 0.05, IRON);
    }
    solid.at = at;
  }
  if (tier.y1 < 60 && rng.chance(0.5)) {
    garden(mid, tier, y, rng);
    return null;
  }
  return y;
}

/** What stands proud of the walls: ledges, pilasters and fins, seen from the streets around. */
function relief(
  t: Tower,
  g: GeoBuilder,
  fine: GeoBuilder,
  tier: Tier,
  r: Radii,
  y0: number,
  wall: Rgb,
  trim: Rgb,
  at: Frame,
): void {
  g.at = fine.at = at;
  const ring = ringOf(tier, r, 0);
  const course = (y: number, out: number, tall: number, c: Rgb): void =>
    moulding(
      g,
      rise(ring, y),
      [
        [0, -tall],
        [out * 0.9, -tall * 0.7],
        [out, tall * 0.4],
        [0, tall * 0.6],
      ],
      c,
    );
  const floors = Math.round((tier.y1 - y0) / STOREY);
  if (t.style === 3) {
    for (let f = 1; f < floors; f++) course(y0 + f * STOREY + 0.2, 0.42, 0.24, trim);
    return;
  }
  if (t.style === 0) {
    for (let f = 4; f < floors; f += 4) course(y0 + f * STOREY, 0.16, 0.14, shade(trim, 0.92));
    return;
  }
  const pale = blend(wall, trim, 0.7);
  if (t.style === 1 || t.style === 2) {
    for (let f = t.style; f < floors; f += t.style === 1 ? 4 : 3) course(y0 + f * STOREY, 0.2, 0.2, pale);
    if (tier.y1 - y0 > 4) {
      // Brackets under the cornice.
      for (const { spots, arc } of stretches(tier, r)) {
        if (arc) continue;
        const [a, b] = [spots[0]!, spots[1]!];
        const l = Math.hypot(b.p[0] - a.p[0], b.p[2] - a.p[2]);
        const n = Math.round(l / 1.35);
        for (let i = 0; i <= n; i++) {
          const x = lerp(a.p[0], b.p[0], i / n);
          const z = lerp(a.p[2], b.p[2], i / n);
          const y = tier.y1 - 0.95;
          fine.beam(
            [x + a.n[0] * 0.05, y, z + a.n[2] * 0.05],
            [x + a.n[0] * 0.42, y + 0.55, z + a.n[2] * 0.42],
            0.11,
            pale,
          );
        }
      }
    }
  }
  if (t.style === 2) return;
  const out = t.style === 4 ? 0.55 : 0.2;
  const half = t.style === 4 ? 0.13 : 0.24;
  for (const { spots, arc } of stretches(tier, r)) {
    if (arc) continue;
    const [a, b] = [spots[0]!, spots[1]!];
    const dx = b.p[0] - a.p[0];
    const dz = b.p[2] - a.p[2];
    const l = Math.hypot(dx, dz);
    const n = Math.max(1, Math.round(l / BAYS[t.style]!));
    const top = tier.y1 - (t.style === 4 ? 0 : 1);
    for (let i = 0; i <= n; i++) {
      const at2 = (s: number, o: number, y: number): P3 => {
        const k = i / n;
        return [a.p[0] + dx * k + (dx / l) * s + a.n[0] * o, y, a.p[2] + dz * k + (dz / l) * s + a.n[2] * o];
      };
      const low = shade(pale, 0.9);
      // Bevelled edges, so that they catch the light.
      const e = half * 0.45;
      g.quad(
        at2(-half + e, out, y0),
        at2(half - e, out, y0),
        at2(half - e, out, top),
        at2(-half + e, out, top),
        low,
        pale,
      );
      g.quad(
        at2(-half, 0, y0),
        at2(-half + e, out, y0),
        at2(-half + e, out, top),
        at2(-half, 0, top),
        low,
        pale,
      );
      g.quad(at2(half - e, out, y0), at2(half, 0, y0), at2(half, 0, top), at2(half - e, out, top), low, pale);
    }
  }
}

/** Three-sided windows that stand out from the wall, one above the other. */
function bows(
  { walls, solid }: Works,
  at: Frame,
  from: number,
  to: number,
  t: Tower,
  wall: Rgb,
  trim: Rgb,
  seed: number,
  rng: Rng,
): void {
  const n = Math.max(1, Math.round((to - from) / BAYS[t.style]!));
  const pitch = (to - from) / n;
  const every = rng.pick([3, 4, 5]);
  const base = t.tiers[0]!;
  const floors = Math.round((base.y1 - t.foot) / STOREY);
  const f1 = Math.max(2, floors - 1);
  const y0 = t.foot + 0.35;
  const y1 = t.foot + f1 * STOREY - 0.4;
  const s = Math.SQRT1_2;
  solid.at = at;
  for (let i = Math.floor(every / 2); i < n; i += every) {
    const x = from + (i + 0.5) * pitch;
    const w = pitch * 0.52;
    const deep = 0.95;
    const path: [number, number][] = [
      [x - w - 0.35, 0],
      [x - w + 0.25, deep],
      [x + w - 0.25, deep],
      [x + w + 0.35, 0],
    ];
    const normals: P3[] = [
      [-s, 0, s],
      [0, 0, 1],
      [s, 0, s],
    ];
    const c = shade(wall, 1.1);
    for (let k = 0; k < 3; k++) {
      const spots = [path[k]!, path[k + 1]!].map(([a, b]): Spot => ({ p: [a, 0, b], n: normals[k]! }));
      walls.band(at, rise(spots, y0), rise(spots, y1), 0, f1, t.style, seed + i * 7 + k, c, c, 1);
    }
    const edge = path.map(([a, b], k): Spot => ({ p: [a, 0, b], n: normals[k < 2 ? 0 : 2]! }));
    for (const y of [y0, y1]) {
      moulding(
        solid,
        rise(edge, y),
        [
          [0, -0.16],
          [0.12, -0.1],
          [0.14, 0.06],
          [0, 0.12],
        ],
        trim,
      );
    }
    // Corbelled out below, and a little lead roof on top.
    const roof: P3 = [x, y1 + 0.75, 0.05];
    const foot: P3 = [x, y0 - 0.95, 0.02];
    for (let k = 0; k < 3; k++) {
      const [a, b] = [path[k]!, path[k + 1]!];
      solid.tri([a[0], y1 + 0.08, a[1]], [b[0], y1 + 0.08, b[1]], roof, rgb(0x5fa893));
      solid.tri([b[0], y0 - 0.08, b[1]], [a[0], y0 - 0.08, a[1]], foot, shade(trim, 0.85));
    }
  }
}

/** Round turrets on corners between two streets. */
function turrets(t: Tower, { walls, solid }: Works, base: Tier, look: Look, rng: Rng): void {
  if ((t.style !== 1 && t.style !== 2) || base.y1 < 14 || base.y1 > 46) return;
  const { wall, trim, at, seed } = look;
  const corners = [
    [base.x0, base.z1],
    [base.x1, base.z1],
    [base.x1, base.z0],
    [base.x0, base.z0],
  ] as const;
  corners.forEach(([cx, cz], k) => {
    const streets = t.fronts[FRONT[k as 0]]! && t.fronts[FRONT[((k + 3) % 4) as 0]]!;
    if (!streets || !rng.chance(0.7)) return;
    const r = 2.7;
    const x = cx - Math.sign(cx) * 1.9;
    const z = cz - Math.sign(cz) * 1.9;
    const n = 20;
    const circle = (y: number, k2 = 1): Spot[] =>
      Array.from({ length: n + 1 }, (_, i) => {
        const a = -(i / n) * Math.PI * 2;
        return {
          p: [x + Math.cos(a) * r * k2, y, z + Math.sin(a) * r * k2],
          n: [Math.cos(a), 0, Math.sin(a)],
        };
      });
    const y0 = t.foot + 0.4;
    const floors = Math.round((base.y1 - t.foot) / STOREY) + 1;
    const y1 = t.foot + floors * STOREY;
    walls.band(
      at,
      circle(y0),
      circle(y1),
      0,
      floors,
      t.style,
      seed + k * 31,
      shade(wall, 1.02),
      shade(wall, 1.1),
      7,
    );
    solid.at = at;
    loft(
      solid,
      [circle(y0 - 1.1, 0.3), circle(y0 - 0.6, 0.72), circle(y0 - 0.1, 1.02), circle(y0 + 0.02, 1.05)],
      () => trim,
    );
    for (const y of [y1 - 0.1, y0 + (floors - 1) * STOREY]) {
      moulding(
        solid,
        circle(y),
        [
          [0, -0.4],
          [0.12, -0.3],
          [0.3, 0],
          [0.3, 0.14],
          [0, 0.2],
        ],
        trim,
      );
    }
    hat(solid, x, y1 + 0.1, z, r, rng);
  });
}

const overlaps = (a: Tier, b: Tier): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;

/** The frame of one side: +x along it, +z out of it. */
function turned(at: Frame, angle: number, off: number): Frame {
  const lx = -Math.sin(angle) * off;
  const lz = Math.cos(angle) * off;
  const whole = Math.atan2(at.sin, at.cos) + angle;
  return frame(at.x + lx * at.cos - lz * at.sin, at.y, at.z + lx * at.sin + lz * at.cos, whole);
}

/** Lift houses, cooling plant, water tanks and masts. */
function clutter(g: GeoBuilder, r: Tier, y: number, t: Tower, rng: Rng): void {
  const w = (r.x1 - r.x0) / 2 - 1.6;
  const d = (r.z1 - r.z0) / 2 - 1.6;
  const cx = (r.x0 + r.x1) / 2;
  const cz = (r.z0 + r.z1) / 2;
  if (w < 1.5 || d < 1.5) return;
  const spot = (hx: number, hz: number): [number, number] => [
    cx + rng.range(-1, 1) * Math.max(0, w - hx),
    cz + rng.range(-1, 1) * Math.max(0, d - hz),
  ];
  const hx = Math.min(w, rng.range(1.8, 3.6));
  const hz = Math.min(d, rng.range(1.6, 2.6));
  const [hox, hoz] = spot(hx, hz);
  const tall = rng.range(2.6, 4);
  roundBox(g, hox - hx, y - 0.5, hoz - hz, hox + hx, y + tall, hoz + hz, 0.45, shade(rgb(t.wall), 0.95), 2);
  for (let i = rng.int(1, 4); i > 0; i--) {
    const [x, z] = spot(1.1, 0.8);
    roundBox(g, x - 1, y - 0.3, z - 0.7, x + 1, y + rng.range(0.9, 1.4), z + 0.7, 0.18, PLANT);
  }
  if ((t.style === 1 || t.style === 2) && rng.chance(0.65)) {
    // A water tank on legs, with a conical lid.
    const [x, z] = spot(1.6, 1.6);
    for (const a of [-1, 1])
      for (const b of [-1, 1]) g.beam([x + a, y, z + b], [x + a, y + 2, z + b], 0.08, DARK);
    g.cylinder(x, y + 2, z, 1.5, y + 4.6, 1.42, 14, WOOD, { cap: false });
    g.cylinder(x, y + 4.6, z, 1.65, y + 5.6, 0.05, 14, DARK, { cap: false });
  }
  if (r.y1 > 48 && r.y1 >= t.top - 0.1) {
    const h = rng.range(9, 19);
    g.cylinder(hox, y + tall, hoz, 0.32, y + tall + h, 0.09, 8, PLANT);
    for (const k of [0.35, 0.62]) {
      g.beam([hox - 0.9, y + tall + h * k, hoz], [hox + 0.9, y + tall + h * k, hoz], 0.05, PLANT);
    }
    g.glow = 1;
    g.cylinder(hox, y + tall + h, hoz, 0.24, y + tall + h + 0.45, 0.2, 8, BEACON);
    g.glow = 0;
  }
}

/** The ground floor towards a street: piers, a fascia, awnings and the way in. */
function shops(
  mid: GeoBuilder,
  fine: GeoBuilder,
  signs: SignPainter,
  at: Frame,
  from: number,
  to: number,
  foot: number,
  trim: Rgb,
  lobby: boolean,
  rng: Rng,
): void {
  const n = Math.max(1, Math.round((to - from) / BAYS[SHOPS]!));
  const pitch = (to - from) / n;
  const top = foot - 0.82;
  for (let i = 0; i <= n; i++) {
    // Half columns between the shops, with a foot and a head.
    const x = from + i * pitch;
    const c = shade(trim, 0.96);
    mid.cylinder(x, 0.5, 0.04, 0.27, top - 0.3, 0.23, 10, c, { cap: false });
    mid.cylinder(x, -0.2, 0.05, 0.36, 0.42, 0.34, 10, shade(trim, 0.74), { cap: false });
    mid.cylinder(x, 0.42, 0.05, 0.34, 0.52, 0.27, 10, shade(trim, 0.8), { cap: false });
    mid.cylinder(x, top - 0.36, 0.05, 0.24, top - 0.2, 0.34, 10, c, { cap: false });
    mid.cylinder(x, top - 0.2, 0.05, 0.34, top + 0.04, 0.36, 10, c, { cap: false });
  }
  const door = lobby ? Math.floor(n / 2) : rng.int(0, n - 1);
  if (lobby) {
    // A canopy over the main door, lit from beneath.
    const x = from + (door + 0.5) * pitch;
    roundBox(mid, x - pitch * 0.62, 3.1, -0.2, x + pitch * 0.62, 3.42, 2.1, 0.14, IRON, 2);
    mid.glow = 1;
    mid.quad(
      [x - pitch * 0.5, 3.09, 0.3],
      [x + pitch * 0.5, 3.09, 0.3],
      [x + pitch * 0.5, 3.09, 1.9],
      [x - pitch * 0.5, 3.09, 1.9],
      LIT,
    );
    mid.glow = 0;
  }
  let left = 0;
  let cloth: readonly [Rgb, Rgb] = AWNINGS[0]!;
  let canopied = false;
  for (let i = 0; i < n; i++) {
    const x0 = from + i * pitch + 0.24;
    const x1 = x0 + pitch - 0.48;
    const x = (x0 + x1) / 2;
    if (left-- <= 0) {
      // Each shop takes a bay or two.
      left = rng.int(0, 1);
      cloth = rng.pick(AWNINGS);
      canopied = rng.chance(0.55);
      const kind = rng.int(0, SIGNS - 1);
      const wide = Math.min(3.2, x1 - x0);
      if (!(lobby && i === door)) {
        fine.box(
          x - wide / 2 + 0.2,
          top + 0.17,
          0.28,
          x + wide / 2 - 0.2,
          top + 0.72,
          0.39,
          rgb(signColor(kind)),
        );
        signs.board(at, x, top + 0.445, 0.4, wide, 0.55, kind);
      }
    }
    if (canopied && !(lobby && i === door)) awning(mid, x0, x1, top - 0.02, cloth);
    // Stall risers and door frames.
    fine.box(x0, 0, 0, x1, 0.42, 0.09, shade(cloth[0], 0.75));
    if (i === door || rng.chance(0.4)) {
      fine.box(x - 0.68, 0, 0, x + 0.68, 2.6, 0.11, FRAME);
      fine.box(x - 0.58, 0.06, 0.05, x + 0.58, 2.5, 0.13, shade(cloth[0], 0.85));
      for (const s of [-1, 1]) {
        fine.glow = 0.7;
        fine.quad(
          [x + s * 0.29 - 0.2, 0.75, 0.14],
          [x + s * 0.29 + 0.2, 0.75, 0.14],
          [x + s * 0.29 + 0.2, 2.35, 0.14],
          [x + s * 0.29 - 0.2, 2.35, 0.14],
          GLASS,
          GLASS_LIT,
        );
        fine.glow = 0;
        fine.box(x + s * 0.05 - 0.02, 1, 0.13, x + s * 0.05 + 0.02, 1.5, 0.18, LIT);
      }
      fine.box(x - 0.012, 0.06, 0.1, x + 0.012, 2.5, 0.145, DARK);
    }
    fine.box(x0, 2.72, 0, x1, 2.82, 0.1, FRAME);
  }
}

/** Striped cloth that swells before it hangs, with a scalloped edge. */
function awning(g: GeoBuilder, x0: number, x1: number, y: number, [cloth, pale]: readonly [Rgb, Rgb]): void {
  const n = 7;
  const deep = 1.45;
  const cuts = 4;
  const at = (x: number, k: number, dy = 0): P3 => {
    const a = k * (Math.PI / 2) * 0.92;
    return [x, y - 0.95 * (1 - Math.cos(a)) + dy, 0.05 + deep * Math.sin(a)];
  };
  for (let i = 0; i < n; i++) {
    const a = lerp(x0, x1, i / n);
    const b = lerp(x0, x1, (i + 1) / n);
    const c = i % 2 ? pale : cloth;
    for (let k = 0; k < cuts; k++) {
      const [t0, t1] = [k / cuts, (k + 1) / cuts];
      g.quad(
        at(a, t1),
        at(b, t1),
        at(b, t0),
        at(a, t0),
        shade(c, 1.06 - 0.12 * t1),
        shade(c, 1.06 - 0.12 * t0),
      );
      g.quad(at(b, t1, -0.03), at(a, t1, -0.03), at(a, t0, -0.03), at(b, t0, -0.03), shade(c, 0.6));
    }
    const m = (a + b) / 2;
    const [p, q] = [at(a, 1), at(b, 1)];
    const drop = (x: number, d: number): P3 => [x, p[1] - d, p[2]];
    g.quad(drop(a, 0.14), drop(b, 0.14), q, p, shade(c, 0.94));
    g.quad(drop(a + 0.06, 0.24), drop(b - 0.06, 0.24), drop(b, 0.14), drop(a, 0.14), shade(c, 0.94));
    g.tri(drop(m - 0.12, 0.24), drop(m, 0.3), drop(m + 0.12, 0.24), shade(c, 0.94));
  }
}

/** Rounded slabs with railings in front of some of the flats, many of them full of plants. */
function balconies(
  g: GeoBuilder,
  fine: GeoBuilder,
  from: number,
  to: number,
  t: Tower,
  wall: Rgb,
  trim: Rgb,
  rng: Rng,
): void {
  const n = Math.max(1, Math.round((to - from) / BAYS[t.style]!));
  const pitch = (to - from) / n;
  const every = rng.pick([2, 2, 3]);
  const shift = rng.int(0, 1);
  const floors = Math.round((t.tiers[0]!.y1 - t.foot) / STOREY);
  const rail = rng.chance(0.6) ? shade(wall, 0.86) : blend(IRON, trim, 0.45);
  const w = pitch * 0.48;
  const deep = 1.3;
  const steps = 6;
  const path = Array.from({ length: steps + 1 }, (_, i): Spot => {
    // Straight in the middle and round at the ends.
    const a = Math.PI - (i / steps) * Math.PI;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const q = (v: number): number => Math.sign(v) * Math.abs(v) ** 0.55;
    return { p: [q(c) * w, 0, q(s) * deep], n: unit3([c, 0, s]) };
  });
  const closed = [...path, path[0]!];
  const home = g.at;
  for (let i = shift; i < n; i += every) {
    const x = from + (i + 0.5) * pitch;
    for (let f = 1; f < floors; f++) {
      const y = t.foot + f * STOREY + 0.1;
      g.at = fine.at = { ...home, x: home.x + x * home.cos, y: home.y + y, z: home.z + x * home.sin };
      moulding(
        g,
        path,
        [
          [-0.12, -0.24],
          [0.02, -0.16],
          [0.06, -0.06],
          [0.02, 0.02],
          [-0.02, 0.02],
        ],
        trim,
      );
      lid(g, rise(closed, 0.02), trim, false);
      lid(g, rise(closed, -0.2), shade(trim, 0.7), true);
      moulding(
        g,
        path,
        [
          [-0.02, 0.1],
          [0, 0.1],
          [0, 0.94],
          [0.04, 0.98],
          [-0.05, 1.04],
          [-0.06, 0.12],
        ],
        rail,
      );
      if (rng.chance(0.55)) {
        for (let k = rng.int(2, 4); k > 0; k--) {
          const e = rng.range(-0.8, 0.8);
          const c = rng.chance(0.3) ? rng.pick(BLOOMS) : shade(LEAF, rng.range(0.8, 1.2));
          clump(fine, [e * w, 1.02 + rng.range(-0.1, 0.2), deep * 0.86], rng.range(0.22, 0.42), c);
        }
      }
    }
  }
  g.at = fine.at = home;
}

/** The monument in the square: steps, a plinth and a needle of stone. */
function obelisk(out: ChunkedBuilder): void {
  const s = CENTRE.spot(OBELISK.u, OBELISK.v);
  const g = out.for(s.x, s.z);
  g.at = frame(s.x, s.y + 0.07, s.z, s.angle);
  for (const [half, y0, y1] of [
    [4, -0.3, 0.22],
    [3.2, 0.22, 0.44],
    [2.4, 0.44, 0.9],
    [1.7, 0.9, 3.4],
    [1.95, 3.4, 3.8],
  ] as const) {
    g.box(-half, y0, -half, half, y1, half, STONE, { base: shade(STONE, 0.8), bottom: true });
  }
  const ring = (r: number, y: number): P3[] => [
    [-r, y, r],
    [r, y, r],
    [r, y, -r],
    [-r, y, -r],
  ];
  const a = ring(1.05, 3.8);
  const b = ring(0.62, 16.4);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    g.quad(a[i]!, a[j]!, b[j]!, b[i]!, shade(STONE, 0.95), shade(STONE, 1.12));
    g.tri(b[i]!, b[j]!, [0, 17.8, 0], rgb(0xe0b45c));
  }
}
