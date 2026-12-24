import { airfieldPaving } from './apron';
import { quayPaving } from './props/harbour';
import { clamp, hash2, lerp, TAU } from '../core/math';
import { GORE_END, type Road } from '../world/roads';
import { FOUNTAIN } from '../world/scatter';
import { coldAt } from '../world/neve';
import { Surface } from '../world/surfaces';
import { DISTRICTS } from '../world/city';
import { type Block, type Corner, CURB, type District, surfaceLift } from '../world/district';
import { JUNCTIONS, junctionOf, stopShort, zebraAt } from '../world/signals';
import { AVENUE, BLOCKS, OLD_TOWN, pavingTint, planToWorld, townHeight } from '../world/town';
import { DECK_LEDGE, type World } from '../world/world';
import { lathe, roundBox } from './curves';
import { bake, type Baked } from './bake';
import { blend, ChunkedBuilder, type GeoBuilder, type P3, type Rgb, rgb, shade, type Part } from './geo';
import { DetailGroup } from './lod';
import { motorwayWorks, underLamps } from './motorway';

const ASPHALT = rgb(0x746c66);
const ASPHALT_WORN = rgb(0x877d76);
const COUNTRY = rgb(0x877b73);
const RUNWAY = rgb(0x9a9088);
const LINE = rgb(0xf7ecd8);
const COBBLE = rgb(0xb08f7f);
const COBBLE_DARK = rgb(0x94786f);
const PAVEMENT = rgb(0xd9c3a3);
const CITY_PAVEMENT = rgb(0xcfc3b4);
const KERB = rgb(0xeee0c6);
const PLAZA = rgb(0xe9cfa6);
const PLAZA_DARK = rgb(0xc98f6b);
const PARK = rgb(0xa4b04c);
const CONCRETE = rgb(0xd8c4a8);
const CONCRETE_DARK = rgb(0xb39f92);
const STEEL = rgb(0xd5d3cf);
const STEEL_DARK = rgb(0x8c8790);

const LINE_LIFT = 0.025;

/** Where surfaces overlap, the more important road is laid a touch higher and wins. */
const LIFT: Record<Road['kind'], number> = {
  motorway: 0.04,
  highway: 0.028,
  country: 0.014,
  pass: 0.007,
  ramp: 0,
  trail: -0.02,
  straight: 0.021,
  runway: 0.032,
};

/** Every road and its works, with markings and railings left out of the distance. */
/** Shows what `layRoads` lays. */
export const createRoads = (): DetailGroup => new DetailGroup(400, 400, 400, 400, 1.6);

const SQUARE = 180;
/** No part of a road reaches further than this from the sample it belongs to. */
const REACH = 45;

/** Lays the roads in some squares of the map, or in all of them. */
export function layRoads(world: World, part?: Part): Baked {
  const mine = part && { ...part, size: SQUARE };
  const deck = new ChunkedBuilder(SQUARE, mine);
  const lines = new ChunkedBuilder(SQUARE, mine);
  const solid = new ChunkedBuilder(SQUARE, mine);
  // Road and markings underground take the light of the lamps instead of the sun.
  const lamplit = new ChunkedBuilder(SQUARE, mine);
  for (const road of world.roads.roads) {
    if (road.kind === 'trail') {
      trailSurface(road, world, deck);
      continue;
    }
    roadSurface(road, world, deck, solid, lamplit);
    roadLines(road, world, lines, lamplit);
  }
  railings(world, solid);
  motorwayWorks(world, solid, lamplit);
  piers(world, solid);
  for (const d of DISTRICTS) {
    townGround(d, deck);
    streetLines(d, lines);
  }
  for (const b of BLOCKS) if (b.kind === 'plaza') plazaPaving(deck, b);
  airfieldPaving(world, deck, lines);
  quayPaving(deck);
  avenueCrossings(lines);
  junctionLines(lines);
  return bake([
    { chunks: deck, range: 'full', casts: false, mottle: 0.09, cell: 2.6, road: true },
    { chunks: solid, range: 'full', casts: true, mottle: 0.07, cell: 0.7 },
    { chunks: lines, range: 'near', casts: false, mottle: 0.1, road: true },
    // Only ever seen from inside a tunnel.
    { chunks: lamplit, range: 'near', casts: false, unlit: true },
  ]);
}

function roadSurface(
  road: Road,
  world: World,
  deck: ChunkedBuilder,
  solid: ChunkedBuilder,
  lamplit: ChunkedBuilder,
): void {
  const light = underLamps(road);
  const lift = LIFT[road.kind];
  const base =
    road.kind === 'runway' ? RUNWAY : road.kind === 'motorway' || road.kind === 'highway' ? ASPHALT : COUNTRY;
  // Cross-section from left to right, with subtly polished wheel tracks.
  const h = road.half;
  const lanes = {
    motorway: [-6.65, -2.93, 2.93, 6.65],
    highway: [-5.1, -1.75, 1.75, 5.1],
    country: [-h * 0.5, h * 0.5],
    pass: [-h * 0.5, h * 0.5],
    ramp: [0],
    trail: [0],
    straight: [-h * 0.5, h * 0.5],
    runway: [-9, -4, 0, 4, 9],
  }[road.kind];
  const cuts = new Set<number>([-h, h, 0]);
  for (const l of lanes) for (const o of [-1.25, -0.8, -0.4, 0.4, 0.8, 1.25]) cuts.add(l + o);
  const lats = [...cuts].filter((l) => l >= -h && l <= h).sort((a, b) => a - b);
  const worn = (lat: number): number => {
    let w = 0;
    for (const l of lanes) {
      const d = Math.abs(Math.abs(lat - l) - 0.8);
      w = Math.max(w, 1 - d / 0.42);
    }
    return clamp(w, 0, 1) * 0.55;
  };
  const colors = lats.map((l) => blend(base, ASPHALT_WORN, worn(l)));
  const edge = shade(base, 1.12);

  /** What has been found out already about each side of a sample, as both segments ask. */
  const joins = new Map<number, boolean>();
  const rooms = new Map<number, number | null>();
  for (let i = 0; i < road.n - 1; i++) {
    if (!deck.keeps(road.x[i]!, road.z[i]!, REACH)) continue;
    const glow = light(i + 0.5);
    const g = (glow ? lamplit : deck).for(road.x[i]!, road.z[i]!);
    const plain = (c: Rgb): Rgb => c;
    const near = glow ? (light(i) ?? glow) : plain;
    const next = glow ? (light(i + 1) ?? glow) : plain;
    const at = (s: number, lat: number, dy = 0): P3 => {
      const p = road.offset(Math.min(s, road.n - 1), lat);
      return [p.x, p.y + dy + lift, p.z];
    };
    for (let k = 0; k < lats.length - 1; k++) {
      const a = lats[k]!;
      const b = lats[k + 1]!;
      const n = upAt(road, i);
      const c0 = k === 0 ? edge : colors[k]!;
      const c1 = k === lats.length - 2 ? edge : colors[k + 1]!;
      const v0 = g.vertex(at(i, a), n, near(c0));
      g.vertex(at(i, b), n, near(c1));
      g.vertex(at(i + 1, b), n, next(c1));
      g.vertex(at(i + 1, a), n, next(c0));
      g.face(v0, v0 + 1, v0 + 2);
      g.face(v0, v0 + 2, v0 + 3);
    }
    /** Whether another carriageway carries on from this one on a side. */
    const joined = (t: number, side: number): boolean => {
      const k = t * 2 + (side > 0 ? 1 : 0);
      let yes = joins.get(k);
      if (yes === undefined) {
        const p = road.offset(t, side * (h + 0.7));
        const other = world.roads.beside(road, p.x, p.y, p.z);
        yes = other !== null && other.dist < other.road.half + 0.3 && Math.abs(other.y - p.y) < 0.6;
        joins.set(k, yes);
      }
      return yes;
    };
    const paved = [-1, 1].map((side) => !road.isTunnel(i) && paveGore(road, i, side as 1 | -1, world, g));
    /** Whether there is a kerb along one side from sample `k` to the next. */
    const kerbed = (k: number, side: 1 | -1): boolean => {
      if (k === i ? paved[side > 0 ? 1 : 0] : goreAt(road, k, side, world) !== null) return false;
      if (joined(k, side) || joined(k + 1, side)) return false;
      return !(world.roads.gore(road, k, side) && world.roads.gore(road, k + 1, side));
    };
    const isDeck = (k: number): boolean => road.isDeck(k + 0.5);
    if (isDeck(i)) {
      // Concrete deck with a parapet kerb on each side.
      const s = solid.for(road.x[i]!, road.z[i]!);
      const o = h + DECK_LEDGE;
      /** Where it is close above the ground it stands on an abutment, not on air. */
      const foot = (t: number, lat: number): number => {
        const p = road.offset(t, lat);
        const under = world.terrain.height(p.x, p.z) - p.y;
        return under > -3.4 ? Math.min(-1.1, under - 0.5) : -1.1;
      };
      for (const side of [-1, 1] as const) {
        if (!kerbed(i, side)) continue;
        const A = (t: number, l: number, dy: number): P3 => at(t, side * l, dy);
        const q = (a: P3, b: P3, c: P3, d: P3, col: Rgb): void =>
          side > 0 ? s.quad(a, b, c, d, col) : s.quad(b, a, d, c, col);
        const [f0, f1] = [foot(i, side * o), foot(i + 1, side * o)];
        q(A(i, o, f0), A(i + 1, o, f1), A(i + 1, o, 0.26), A(i, o, 0.26), CONCRETE);
        q(A(i, h, 0.26), A(i, o, 0.26), A(i + 1, o, 0.26), A(i + 1, h, 0.26), KERB);
        q(A(i, h, -0.02), A(i, h, 0.26), A(i + 1, h, 0.26), A(i + 1, h, -0.02), CONCRETE_DARK);
        for (const [t, dir] of [
          [i, -1],
          [i + 1, 1],
        ] as const) {
          const on = dir < 0 ? i - 1 : i + 1;
          if (on >= 0 && on < road.n - 1 && isDeck(on) && kerbed(on, side)) continue;
          // The kerb runs out in a ramp down to the ground, not in a blunt end.
          const e = t + (dir * 1.5) / road.step;
          const low = Math.min(-0.45, foot(t, side * o));
          const tip = (l: number, dy: number): P3 => A(e, l, dy);
          const w = dir * side > 0 ? 1 : -1;
          const face = (a: P3, b: P3, c: P3, d: P3, col: Rgb): void =>
            w > 0 ? s.quad(a, b, c, d, col) : s.quad(b, a, d, c, col);
          face(A(t, h, 0.26), A(t, o, 0.26), tip(o, -0.04), tip(h, -0.04), KERB);
          face(A(t, o, low), tip(o, low), tip(o, -0.04), A(t, o, 0.26), CONCRETE);
          face(tip(h, low), A(t, h, low), A(t, h, 0.26), tip(h, -0.04), CONCRETE_DARK);
          face(tip(o, low), tip(h, low), tip(h, -0.04), tip(o, -0.04), CONCRETE);
        }
      }
      s.quad(at(i, o, -1.1), at(i, -o, -1.1), at(i + 1, -o, -1.1), at(i + 1, o, -1.1), CONCRETE_DARK);
      // The face of the abutment, under the first and the last of the deck.
      for (const [t, on] of [
        [i, i - 1],
        [i + 1, i + 1],
      ] as const) {
        if (on >= 0 && on < road.n - 1 && isDeck(on)) continue;
        const [l, r] = [Math.min(-1.4, foot(t, -o)), Math.min(-1.4, foot(t, o))];
        s.quad(at(t, -o, l), at(t, o, r), at(t, o, -0.04), at(t, -o, -0.04), CONCRETE);
        s.quad(at(t, o, r), at(t, -o, l), at(t, -o, -0.04), at(t, o, -0.04), CONCRETE);
      }
    }
    if (road.isTunnel(i)) continue;
    // Skirts tuck the road edge into the verge.
    const { x: ex, y: ey, z: ez } = road.offset(i, 0);
    const dirt = blend(rgb(0xcdb083), rgb(0xe9edf4), 0.92 * coldAt(ex, ez, ey));
    const isPaved = (t: number, side: number): boolean => {
      const p = road.offset(t, side * (h + 0.4));
      return world.terrain.paving.distance(p.x, p.z) < 0;
    };
    const room = (t: number, side: number): number | null => {
      const k = t * 2 + (side > 0 ? 1 : 0);
      let wide = rooms.get(k);
      if (wide === undefined) rooms.set(k, (wide = roomBeside(road, t, side, world)));
      return wide;
    };
    const verge = (t: number, side: number, wide: number): P3 => {
      const p = road.offset(t, side * (h + wide));
      return [p.x, p.y - 0.28 * wide + lift, p.z];
    };
    /** Where the ground falls away right beside the verge, a dry stone wall holds it up. */
    const foot = ([x, y, z]: P3): P3 => [x, Math.min(y, world.terrain.height(x, z) - 0.3), z];
    for (const side of [-1, 1] as const) {
      if (paved[side > 0 ? 1 : 0]) continue;
      // Nor any beside a taxiway, which comes right up to the road.
      if (isPaved(i, side) && isPaved(i + 1, side)) continue;
      const [w0, w1] = [room(i, side), room(i + 1, side)];
      if (w0 === null && w1 === null) continue;
      const a = at(i, side * h);
      const b = at(i + 1, side * h);
      const c = verge(i + 1, side, w1 ?? 0.05);
      const d = verge(i, side, w0 ?? 0.05);
      const [e, f] = [foot(c), foot(d)];
      // A bridge has kerbs instead, except where a track comes up to it.
      if (isDeck(i) && (kerbed(i, side) || Math.max(c[1] - e[1], d[1] - f[1]) > 2.5)) continue;
      if (side > 0) g.quad(d, c, b, a, dirt);
      else g.quad(a, b, c, d, dirt);
      if (c[1] - e[1] < 0.35 && d[1] - f[1] < 0.35) continue;
      const wall = solid.for(d[0], d[2]);
      if (side > 0) wall.quad(f, e, c, d, WALL);
      else wall.quad(d, c, e, f, WALL);
    }
  }
}

/** How far the verge reaches: up to the edge of another road, if that is closer. Null on top of one. */
function roomBeside(road: Road, t: number, side: number, world: World): number | null {
  const p = road.offset(t, side * road.half);
  let wide = 1.5;
  for (const o of world.roads.levels(p.x, p.z)) {
    const gap = o.dist - o.road.half;
    if (o.road === road || Math.abs(o.y - p.y) > 1.5 || gap > wide) continue;
    if (gap < 0.05) return null;
    wide = gap;
  }
  return wide;
}

interface GoreEnd {
  other: Road;
  width: number;
  y: number;
}

/** The wedge to pave between a road and one that leaves it or joins it, at both ends of one segment. */
function goreAt(road: Road, i: number, side: 1 | -1, world: World): [GoreEnd, GoreEnd] | null {
  if (!world.roads.gore(road, i, side) && !world.roads.gore(road, i + 1, side)) return null;
  // A little further than the parapets need, so that it ends under them.
  const a = world.roads.gore(road, i, side, GORE_END);
  const b = world.roads.gore(road, i + 1, side, GORE_END);
  if (!a || !b || a.other !== b.other || (a.width < 0.02 && b.width < 0.02)) return null;
  // On solid ground the verges meet in the middle, but for the very tip.
  if (!road.isDeck(i + 0.5) && Math.max(a.width, b.width) > 1.2) return null;
  return [a, b];
}

/** Paves that wedge along a segment, and tells whether there was one. */
function paveGore(road: Road, i: number, side: 1 | -1, world: World, g: GeoBuilder): boolean {
  const gore = goreAt(road, i, side, world);
  if (!gore) return false;
  const [a, b] = gore;
  const [mine, its] = [LIFT[road.kind], LIFT[a.other.kind]];
  const near = (t: number): P3 => {
    const p = road.offset(t, side * (road.half - 0.05));
    return [p.x, p.y + mine - 0.004, p.z];
  };
  const far = (t: number, w: { width: number; y: number }): P3 => {
    const p = road.offset(t, side * (road.half + w.width + 0.1));
    return [p.x, w.y + its - 0.012, p.z];
  };
  const [p, q, r, s] = [near(i), near(i + 1), far(i + 1, b), far(i, a)];
  const under = ([x, y, z]: P3): P3 => [x, y - 0.5, z];
  if (side > 0) {
    g.quad(s, r, q, p, ASPHALT);
    g.quad(under(p), under(q), under(r), under(s), CONCRETE_DARK);
  } else {
    g.quad(p, q, r, s, ASPHALT);
    g.quad(under(s), under(r), under(q), under(p), CONCRETE_DARK);
  }
  return true;
}

const WALL = rgb(0xc7a980);
const EARTH = rgb(0xb4906a);
const EARTH_WORN = rgb(0xd3b284);
const EARTH_DARK = rgb(0x8d7152);
const TURF = rgb(0x8f9150);

/** Two ruts in the earth with grass between them, crumbling away into the ground either side. */
function trailSurface(road: Road, world: World, deck: ChunkedBuilder): void {
  const h = road.half;
  /** Across the trail: how far off the middle, how high, and what it is made of. */
  const section: readonly (readonly [number, number, Rgb])[] = [
    [-h - 1.3, -0.3, EARTH_DARK],
    [-h, 0.02, EARTH],
    [-1.35, -0.015, EARTH],
    [-0.85, -0.05, EARTH_WORN],
    [-0.4, 0.015, EARTH],
    [0, 0.04, TURF],
    [0.4, 0.015, EARTH],
    [0.85, -0.05, EARTH_WORN],
    [1.35, -0.015, EARTH],
    [h, 0.02, EARTH],
    [h + 1.3, -0.3, EARTH_DARK],
  ];
  const lift = LIFT.trail;
  const point = (i: number, k: number): { p: P3; c: Rgb } => {
    const [lat, up, c] = section[k]!;
    const outer = k === 0 || k === section.length - 1;
    // The edges wander, and every stretch is a little lighter or darker.
    const stray = outer
      ? 0
      : (hash2(i, k, road.n) - 0.5) * (k === 1 || k === section.length - 2 ? 0.7 : 0.16);
    const q = road.offset(i, lat + stray);
    // Another road underfoot has the better surface.
    const other = world.roads.beside(road, q.x, q.y, q.z);
    const under = other && other.dist < other.road.half + 0.2 && other.road.kind !== 'trail' ? 0.25 : 0;
    const tone = 0.9 + 0.2 * hash2(i, k, 611);
    const tuft = k === 5 ? hash2(i, 5, 612) : 1;
    return {
      p: [q.x, q.y + up + lift - under, q.z],
      c: shade(tuft < 0.4 ? EARTH : c, tone),
    };
  };
  for (let i = 0; i < road.n - 1; i++) {
    if (!deck.keeps(road.x[i]!, road.z[i]!)) continue;
    const g = deck.for(road.x[i]!, road.z[i]!);
    const n0 = upAt(road, i);
    const n1 = upAt(road, i + 1);
    for (let k = 0; k < section.length - 1; k++) {
      const [a, b, c, d] = [point(i, k), point(i, k + 1), point(i + 1, k + 1), point(i + 1, k)];
      const v = g.vertex(a.p, n0, a.c);
      g.vertex(b.p, n0, b.c);
      g.vertex(c.p, n1, c.c);
      g.vertex(d.p, n1, d.c);
      g.face(v, v + 1, v + 2);
      g.face(v, v + 2, v + 3);
    }
  }
}

function upAt(road: Road, i: number): P3 {
  const grade = (road.y[Math.min(i + 1, road.n - 1)]! - road.y[Math.max(i - 1, 0)]!) / (2 * road.step);
  const cross = road.cross[i]!;
  const nx = -grade * road.tx[i]! + cross * road.tz[i]!;
  const nz = -grade * road.tz[i]! - cross * road.tx[i]!;
  const l = Math.hypot(nx, 1, nz);
  return [nx / l, 1 / l, nz / l];
}

function roadLines(road: Road, world: World, lines: ChunkedBuilder, lamplit: ChunkedBuilder): void {
  const light = underLamps(road);
  const stripe = (from: number, to: number, lat: number, half: number): void => {
    // Follow the road's own segments so paint never sinks into the surface.
    let t = from;
    while (t < to - 1e-6) {
      const next = Math.min(to, Math.floor(t + 1 + 1e-6));
      const start = t;
      t = next;
      const a = road.offset(start, lat - half);
      if (!lines.keeps(a.x, a.z)) continue;
      const b = road.offset(start, lat + half);
      const c = road.offset(next, lat + half);
      const d = road.offset(next, lat - half);
      const other = world.roads.beside(road, a.x, a.y, a.z);
      const main = LIFT[road.kind];
      const gives = other !== null && LIFT[other.road.kind] > main;
      const crossing =
        other !== null &&
        other.dist < other.road.half + (gives ? 0.6 : -0.6) &&
        // Slip roads do not interrupt the main carriageway, only break its edge line.
        !(other.road.kind === 'ramp' && road.kind !== 'ramp' && Math.floor(start) % 2 === 0);
      if (!crossing) {
        const y = LINE_LIFT + main * 0.7 + 0.004;
        const glow = light((start + next) / 2);
        (glow ? lamplit : lines)
          .for(a.x, a.z)
          .quad(
            [a.x, a.y + y, a.z],
            [b.x, b.y + y, b.z],
            [c.x, c.y + y, c.z],
            [d.x, d.y + y, d.z],
            glow ? glow(LINE) : LINE,
          );
      }
    }
  };
  const end = road.n - 1;
  if (road.kind === 'motorway') {
    for (const s of [-1, 1]) {
      stripe(0, end, s * 8.55, 0.1);
      stripe(10, end - 10, s * 1.05, 0.09);
    }
    for (let i = 1; i < end - 2; i += 3) for (const s of [-4.8, 4.8]) stripe(i, i + 1, s, 0.07);
  } else if (road.kind === 'ramp') {
    for (const side of [-1, 1]) stripe(0, end, side * (road.half - 0.3), 0.07);
  } else if (road.kind === 'highway') {
    for (const side of [-1, 1]) stripe(0, end, side * (road.half - 0.35), 0.075);
    for (const side of [-0.16, 0.16]) stripe(0, end, side, 0.06);
    for (let i = 1; i < end - 2; i += 3) for (const s of [-3.42, 3.42]) stripe(i, i + 1, s, 0.07);
  } else if (road.kind === 'runway') {
    runwayLines(road, stripe, lines);
  } else if (road.kind === 'straight') {
    for (const side of [-1, 1]) stripe(0, end, side * (road.half - 0.5), 0.07);
    for (let i = 3; i < end - 2; i += 3) stripe(i, i + 1.1, 0, 0.07);
  } else {
    for (const side of [-1, 1]) stripe(0, end, side * (road.half - 0.28), 0.05);
    for (let i = 2; i < end - 2; i += 2.5) stripe(i, i + 0.9, 0, 0.055);
  }
}

/** Paint of the runway: keys at both ends, the number it goes by, a broken middle line and its edges. */
function runwayLines(
  road: Road,
  stripe: (from: number, to: number, lat: number, half: number) => void,
  lines: ChunkedBuilder,
): void {
  const end = road.n - 1;
  const m = (metres: number): number => metres / road.step;
  for (const side of [-1, 1]) {
    stripe(m(4), end - m(4), side * (road.half - 1.1), 0.22);
    for (let k = 0; k < 6; k++) {
      const lat = side * (1.7 + k * 2);
      stripe(m(8), m(34), lat, 0.55);
      stripe(end - m(34), end - m(8), lat, 0.55);
    }
  }
  for (let t = m(80); t < end - m(90); t += m(44)) stripe(t, t + m(24), 0, 0.22);
  // Seven bars make any figure: across the top, the middle and the foot, and the four uprights.
  const BARS: Record<string, string> = { '0': 'tfabcd', '9': 'tmfabd', '2': 'tmfbc', '7': 'tbd' };
  const figure = (text: string, at: number, ahead: 1 | -1, lat0: number): void => {
    const w = 1.5;
    const h = 4.4;
    const quad = (u0: number, u1: number, v0: number, v1: number): void => {
      const p = (u: number, v: number): P3 => {
        const q = road.offset(at + ahead * m(v), ahead * (lat0 + u));
        return [q.x, q.y + 0.062, q.z];
      };
      const a = p(0, 0);
      lines.for(a[0], a[2]).quad(p(u0, v0), p(u1, v0), p(u1, v1), p(u0, v1), LINE);
    };
    for (const bar of BARS[text]!) {
      if (bar === 't') quad(-w, w, 2 * h - 0.9, 2 * h);
      else if (bar === 'm') quad(-w, w, h - 0.45, h + 0.45);
      else if (bar === 'f') quad(-w, w, 0, 0.9);
      else {
        const left = bar === 'a' || bar === 'c';
        const high = bar === 'a' || bar === 'b';
        quad(left ? -w : w - 0.7, left ? -w + 0.7 : w, high ? h : 0, high ? 2 * h : h);
      }
    }
  };
  figure('0', m(44), 1, -2.6);
  figure('9', m(44), 1, 2.6);
  figure('2', end - m(44), -1, -2.6);
  figure('7', end - m(44), -1, 2.6);
}

function railings(world: World, solid: ChunkedBuilder): void {
  for (const r of world.rails) {
    const lat = r.side * (r.road.half + 0.72);
    for (let i = r.from; i < r.to; i++) {
      const a = r.road.offset(i, lat);
      if (!solid.keeps(a.x, a.z)) continue;
      const b = r.road.offset(i + 1, lat);
      const g = solid.for(a.x, a.z);
      if (r.bridge) {
        // Low stone parapet, crenellated by posts.
        for (const [y0, y1, w, c] of [
          [0.2, 0.86, 0.11, CONCRETE],
          [0.86, 1, 0.19, KERB],
        ] as const) {
          const nx = -a.tz;
          const nz = a.tx;
          const p = (q: { x: number; y: number; z: number }, s: number, y: number): P3 => [
            q.x + nx * w * s,
            q.y + y,
            q.z + nz * w * s,
          ];
          g.quad(p(a, 1, y0), p(b, 1, y0), p(b, 1, y1), p(a, 1, y1), c);
          g.quad(p(b, -1, y0), p(a, -1, y0), p(a, -1, y1), p(b, -1, y1), c);
          g.quad(p(a, 1, y1), p(b, 1, y1), p(b, -1, y1), p(a, -1, y1), c);
        }
        for (const [t, on] of [
          [r.from, i === r.from],
          [r.to, i === r.to - 1],
        ] as const) {
          if (!on) continue;
          // A stout pillar at either end, right down to the ground.
          const e = r.road.offset(t, lat);
          g.at = { x: e.x, y: e.y, z: e.z, cos: e.tx, sin: e.tz };
          g.box(-0.34, -0.5, -0.24, 0.34, 1.22, 0.24, CONCRETE);
          g.box(-0.4, 1.22, -0.3, 0.4, 1.36, 0.3, KERB);
          g.reset();
        }
        if ((i - r.from) % 2 === 0) {
          g.at = { x: a.x, y: a.y, z: a.z, cos: a.tx, sin: a.tz };
          g.box(-0.2, 0.2, -0.2, 0.2, 1.12, 0.2, KERB);
        }
        continue;
      }
      const inward = -r.side;
      const nx = -a.tz * inward;
      const nz = a.tx * inward;
      // W-beam: two bright ribs with a dark fold between.
      const rib = (y0: number, y1: number, out0: number, out1: number, c: Rgb): void => {
        const p = (q: { x: number; y: number; z: number }, y: number, o: number): P3 => [
          q.x + nx * o,
          q.y + y,
          q.z + nz * o,
        ];
        const A = p(a, y0, out0);
        const B = p(b, y0, out0);
        const C = p(b, y1, out1);
        const D = p(a, y1, out1);
        g.quad(A, B, C, D, c);
        g.quad(B, A, D, C, shade(c, 0.7));
      };
      rib(0.42, 0.5, 0.03, 0.09, STEEL_DARK);
      rib(0.5, 0.57, 0.09, 0.05, STEEL);
      rib(0.57, 0.64, 0.05, 0.09, STEEL_DARK);
      rib(0.64, 0.74, 0.09, 0.03, STEEL);
      g.at = { x: a.x, y: a.y, z: a.z, cos: a.tx, sin: a.tz };
      g.box(-0.05, -0.7, -0.06, 0.05, 0.68, 0.06, STEEL_DARK);
    }
  }
  // Rounded walls where two parapets part, banded so that they are seen in time.
  for (const { points } of world.noses) {
    if (!solid.keeps(points[0]!.x, points[0]!.z)) continue;
    const g = solid.for(points[0]!.x, points[0]!.z);
    g.reset();
    const mid = points[points.length >> 1]!;
    const a = points[0]!;
    const b = points.at(-1)!;
    // Out towards whoever is coming.
    const [ox, oz] = [mid.x - (a.x + b.x) / 2, mid.z - (a.z + b.z) / 2];
    const l = Math.hypot(ox, oz) || 1;
    const normal = (k: number): { x: number; z: number } => {
      const p = points[Math.max(0, k - 1)]!;
      const q = points[Math.min(points.length - 1, k + 1)]!;
      const d = Math.hypot(q.x - p.x, q.z - p.z) || 1;
      const n = { x: -(q.z - p.z) / d, z: (q.x - p.x) / d };
      const s = n.x * ox + n.z * oz < 0 ? -1 : 1;
      return { x: n.x * s, z: n.z * s };
    };
    const rows = [
      [-0.5, 0.11, CONCRETE],
      [0.4, 0.11, rgb(0xd9543f)],
      [0.7, 0.11, rgb(0xfdf4e3)],
      [0.86, 0.19, KERB],
      [1, 0.19, KERB],
    ] as const;
    for (const out of [1, -1]) {
      for (let j = 0; j < rows.length - 1; j++) {
        const [y0, , c] = rows[j]!;
        const [y1, w] = [rows[j + 1]![0], rows[j]![1]];
        for (let k = 1; k < points.length; k++) {
          const at = (i: number, y: number): P3 => {
            const n = normal(i);
            const p = points[i]!;
            return [p.x + n.x * w * out, p.y + y, p.z + n.z * w * out];
          };
          const quad: [P3, P3, P3, P3] = [at(k - 1, y0), at(k, y0), at(k, y1), at(k - 1, y1)];
          const turned =
            (points[k]!.x - points[k - 1]!.x) * -(oz / l) + (points[k]!.z - points[k - 1]!.z) * (ox / l);
          if (turned * out > 0) g.quad(...quad, c);
          else g.quad(quad[1], quad[0], quad[3], quad[2], c);
        }
      }
    }
    for (let k = 1; k < points.length; k++) {
      const at = (i: number, w: number): P3 => {
        const n = normal(i);
        const p = points[i]!;
        return [p.x + n.x * w, p.y + 1, p.z + n.z * w];
      };
      const quad: [P3, P3, P3, P3] = [at(k - 1, 0.19), at(k, 0.19), at(k, -0.19), at(k - 1, -0.19)];
      g.quad(...quad, KERB);
      g.quad(quad[3], quad[2], quad[1], quad[0], KERB);
    }
  }
}

function piers(world: World, solid: ChunkedBuilder): void {
  for (const p of world.bridgePiers()) {
    if (!solid.keeps(p.x, p.z)) continue;
    const g = solid.for(p.x, p.z);
    g.at = { x: p.x, y: 0, z: p.z, cos: Math.cos(p.angle), sin: Math.sin(p.angle) };
    const w = p.half * 0.62;
    const top = p.top - 0.9;
    // Two round columns flaring into the crosshead.
    for (const z of p.half < 4 ? [0] : [-w, w]) {
      lathe(
        g,
        [0, 0, z],
        [0, 1, 0],
        [
          [1.35, p.bottom],
          [1.3, p.bottom + 0.8],
          [0.85, p.bottom + 1.5],
          [0.78, top - 1.6],
          [0.95, top - 0.7],
          [1.25, top + 0.05],
        ],
        18,
        [CONCRETE_DARK, CONCRETE_DARK, CONCRETE_DARK, CONCRETE, CONCRETE, KERB],
      );
    }
    roundBox(g, -1.3, top, -p.half - 0.5, 1.3, p.top + 0.1, p.half + 0.5, 0.35, KERB, 3);
  }
}

/** Sorted plan coordinates covering every edge, subdivided to follow the curved plan. */
function planCuts(d: District, axis: 'u' | 'v'): number[] {
  const { bounds } = d;
  const [lo, hi] = axis === 'u' ? [bounds.u0, bounds.u1] : [bounds.v0, bounds.v1];
  const cuts = new Set<number>([lo, hi]);
  const add = (c: number): void => {
    if (c > lo && c < hi) cuts.add(Math.round(c * 1000) / 1000);
  };
  for (const s of axis === 'u' ? d.uStreets : d.vStreets) {
    for (const e of [s.half, s.half + s.walk]) {
      add(s.at - e);
      add(s.at + e);
    }
  }
  for (const b of d.blocks) {
    for (const a of b.alleys) {
      add(axis === 'u' ? a.u0 : a.v0);
      add(axis === 'u' ? a.u1 : a.v1);
    }
  }
  const sorted = [...cuts].sort((a, b) => a - b).filter((c, i, all) => i === 0 || c - all[i - 1]! > 0.02);
  const out: number[] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i]!;
    const b = sorted[i + 1]!;
    const n = Math.max(1, Math.ceil((b - a) / d.cell));
    for (let k = 0; k < n; k++) out.push(lerp(a, b, k / n));
  }
  out.push(sorted[sorted.length - 1]!);
  return out;
}

function townGround(d: District, out: ChunkedBuilder): void {
  const us = planCuts(d, 'u');
  const vs = planCuts(d, 'v');
  /** What each patch is, once known, as its neighbours ask as well. */
  const known: (Surface | null | undefined)[] = [];
  const surface = (i: number, j: number): Surface | null => {
    if (i < 0 || j < 0 || i >= us.length - 1 || j >= vs.length - 1) return null;
    const k = i * vs.length + j;
    if (known[k] !== undefined) return known[k];
    const [u, v] = [(us[i]! + us[i + 1]!) / 2, (vs[j]! + vs[j + 1]!) / 2];
    return (known[k] = d.cornerAt(u, v) ? Surface.Pavement : d.classify(u, v));
  };
  const at = (u: number, v: number, dy: number): P3 => {
    const p = d.toWorld(u, v);
    return [p.x, d.height(p.x, p.z) + dy, p.z];
  };
  const colorOf = (s: Surface, u: number, v: number): Rgb => {
    const t = pavingTint(u, v);
    switch (s) {
      case Surface.Asphalt:
        return shade(ASPHALT, 1.06 + t * 0.05);
      case Surface.Cobble:
        return blend(COBBLE, COBBLE_DARK, clamp(0.4 + t * 0.7, 0, 1));
      case Surface.Grass:
        return shade(PARK, 1 + t * 0.1);
      case Surface.Plaza:
        return Math.round(u / d.cell + v / d.cell) % 2 ? PLAZA : blend(PLAZA, PLAZA_DARK, 0.3);
      default:
        return shade(d.id === 'centre' ? CITY_PAVEMENT : PAVEMENT, 1 + t * 0.09);
    }
  };
  for (let i = 0; i < us.length - 1; i++) {
    for (let j = 0; j < vs.length - 1; j++) {
      const u0 = us[i]!;
      const u1 = us[i + 1]!;
      const v0 = vs[j]!;
      const v1 = vs[j + 1]!;
      const c = d.toWorld((u0 + u1) / 2, (v0 + v1) / 2);
      if (!out.keeps(c.x, c.z)) continue;
      const s = surface(i, j);
      if (s === null) continue;
      const lift = surfaceLift(s);
      const g = out.for(c.x, c.z);
      const color = colorOf(s, (u0 + u1) / 2, (v0 + v1) / 2);
      const corner = d.cornerAt((u0 + u1) / 2, (v0 + v1) / 2);
      if (corner) {
        kerbCorner(g, corner, at, color, colorOf(Surface.Asphalt, corner.u, corner.v));
        continue;
      }
      if (s !== Surface.Plaza || d.id !== 'town') {
        g.quad(at(u0, v1, lift), at(u1, v1, lift), at(u1, v0, lift), at(u0, v0, lift), color);
      }
      // Kerb faces wherever a neighbour is lower.
      const face = (n: Surface | null, a: [number, number], b: [number, number]): void => {
        const low = n === null ? -1.2 : surfaceLift(n);
        if (lift - low < 0.03) return;
        g.quad(at(...a, low), at(...b, low), at(...b, lift), at(...a, lift), n === null ? PAVEMENT : KERB);
      };
      face(surface(i, j + 1), [u0, v1], [u1, v1]);
      face(surface(i, j - 1), [u1, v0], [u0, v0]);
      face(surface(i + 1, j), [u1, v1], [u1, v0]);
      face(surface(i - 1, j), [u0, v0], [u0, v1]);
      // Pale kerb stones along the pavement edge.
      if (s === Surface.Pavement) {
        const w = 0.22;
        const rim = (n: Surface | null, a0: number, b0: number, a1: number, b1: number): void => {
          if (n !== Surface.Asphalt && n !== Surface.Cobble) return;
          const y = CURB + 0.006;
          g.quad(at(a0, b1, y), at(a1, b1, y), at(a1, b0, y), at(a0, b0, y), KERB);
        };
        rim(surface(i, j + 1), u0, v1 - w, u1, v1);
        rim(surface(i, j - 1), u0, v0, u1, v0 + w);
        rim(surface(i + 1, j), u1 - w, v0, u1, v1);
        rim(surface(i - 1, j), u0, v0, u0 + w, v1);
      }
    }
  }
}

type PlanMap = (u: number, v: number, dy: number) => P3;

/** Pavement corner with a swept kerb. */
function kerbCorner(g: GeoBuilder, c: Corner, at: PlanMap, pavement: Rgb, asphalt: Rgb): void {
  const n = 9;
  // The arc runs around the far corner of the cell; `k` moves it inwards.
  const arc = (i: number, dy: number, k = 1): P3 => {
    const a = (i / n) * (Math.PI / 2);
    return at(c.u + c.su * c.wu * (1 - k * Math.cos(a)), c.v + c.sv * c.wv * (1 - k * Math.sin(a)), dy);
  };
  const inner = at(c.u + c.su * c.wu, c.v + c.sv * c.wv, CURB);
  const outer = at(c.u, c.v, 0);
  const quad = (a: P3, b: P3, d: P3, e: P3, color: Rgb): void =>
    c.su * c.sv > 0 ? g.quad(a, b, d, e, color) : g.quad(e, d, b, a, color);
  for (let i = 0; i < n; i++) {
    quad(inner, arc(i + 1, CURB, 0.93), arc(i, CURB, 0.93), inner, pavement);
    quad(arc(i, CURB, 0.93), arc(i + 1, CURB, 0.93), arc(i + 1, CURB), arc(i, CURB), KERB);
    quad(arc(i, CURB), arc(i + 1, CURB), arc(i + 1, 0), arc(i, 0), KERB);
    quad(arc(i, 0), arc(i + 1, 0), outer, outer, asphalt);
  }
}

/** Plaza paving: scalloped rings spreading from the fountain, cut off at the edges of the square. */
function plazaPaving(out: ChunkedBuilder, b: Block): void {
  const { u, v } = FOUNTAIN;
  const corners = [
    [b.u0, b.v0],
    [b.u1, b.v0],
    [b.u1, b.v1],
    [b.u0, b.v1],
  ].map(([x, y]) => Math.atan2(y! - v, x! - u));
  const angles = [...Array.from({ length: 192 }, (_, i) => -Math.PI + (i / 192) * TAU), ...corners].sort(
    (p, q) => p - q,
  );
  /** Distance to the edge of the square. */
  const edge = (a: number): number => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    return Math.min(
      c > 1e-9 ? (b.u1 - u) / c : c < -1e-9 ? (b.u0 - u) / c : Infinity,
      s > 1e-9 ? (b.v1 - v) / s : s < -1e-9 ? (b.v0 - v) / s : Infinity,
    );
  };
  const step = 1.25;
  const rings = Math.ceil(Math.max(...corners.map(edge)) / step) + 2;
  const ring = (k: number, a: number): number => {
    // More scallops further out, so they stay about the same size.
    const petals = 12 * 2 ** Math.max(0, Math.min(2, Math.floor(k / 9)));
    const wave = k % 9 === 4 || k % 9 === 7 ? 0.62 * Math.abs(Math.sin((a * petals) / 2)) : 0;
    return k * step + wave;
  };
  const lift = surfaceLift(Surface.Plaza);
  for (let i = 0; i < angles.length; i++) {
    const a = angles[i]!;
    const next = i + 1 < angles.length ? angles[i + 1]! : angles[0]! + TAU;
    if (next - a < 1e-6) continue;
    const ea = edge(a);
    const eb = edge(next);
    const mid = (a + next) / 2;
    for (let k = 0; k < rings; k++) {
      const p0 = Math.min(ea, ring(k, a));
      const p1 = Math.min(ea, ring(k + 1, a));
      const q0 = Math.min(eb, ring(k, next));
      const q1 = Math.min(eb, ring(k + 1, next));
      if (p1 - p0 < 1e-4 && q1 - q0 < 1e-4) break;
      const at = (r: number, t: number): P3 => {
        const w = planToWorld(u + Math.cos(t) * r, v + Math.sin(t) * r);
        return [w.x, townHeight(w.x, w.z) + lift, w.z];
      };
      const t = 0.05 * pavingTint(u + Math.cos(mid) * p1, v + Math.sin(mid) * p1);
      const band = k % 9;
      const color =
        band >= 4 && band < 7
          ? blend(PLAZA, PLAZA_DARK, band === 5 ? 0.62 : 0.42)
          : shade(PLAZA, (band === 1 ? 0.93 : 1) + t);
      const c = planToWorld(u + Math.cos(mid) * p1, v + Math.sin(mid) * p1);
      out.for(c.x, c.z).quad(at(q0, next), at(q1, next), at(p1, a), at(p0, a), color);
    }
  }
}

/** Paints a rectangle of the plan. */
const painter =
  (d: District, lines: ChunkedBuilder) =>
  (u0: number, v0: number, u1: number, v1: number, color = LINE): void => {
    const nu = Math.max(1, Math.ceil((u1 - u0) / 2.5));
    const nv = Math.max(1, Math.ceil((v1 - v0) / 2.5));
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const at = (u: number, v: number): P3 => {
          const p = d.toWorld(u, v);
          return [p.x, d.height(p.x, p.z) + LINE_LIFT, p.z];
        };
        const a0 = lerp(u0, u1, i / nu);
        const a1 = lerp(u0, u1, (i + 1) / nu);
        const b0 = lerp(v0, v1, j / nv);
        const b1 = lerp(v0, v1, (j + 1) / nv);
        const p = d.toWorld(a0, b0);
        lines.for(p.x, p.z).quad(at(a0, b1), at(a1, b1), at(a1, b0), at(a0, b0), color);
      }
    }
  };

/** Lines along each street, broken where others cross. */
function streetLines(d: District, lines: ChunkedBuilder): void {
  const paint = painter(d, lines);
  const { u0, u1, v0, v1 } = d.bounds;
  for (const s of d.streets) {
    const [lo, hi] = s.axis === 'u' ? [v0, v1] : [u0, u1];
    const others = s.axis === 'u' ? d.vStreets : d.uStreets;
    /** From `a` to `b` along the street, at `across` from its middle. */
    const dash = (a: number, b: number, across: number, half: number): void => {
      const e = s.at + across;
      if (s.axis === 'u') paint(e - half, a, e + half, b);
      else paint(a, e - half, b, e + half);
    };
    const clear = (a: number, pad: number): boolean =>
      others.every((o) => {
        const end = junctionOf(d, s, o) ? stopShort(o) + pad - 3.5 : o.half + o.walk + pad;
        return Math.abs(a - o.at) > end;
      });
    if (s.main) {
      // Double centre line and dashed lane dividers.
      for (let a = lo; a < hi - 1; a += 2) {
        if (clear(a + 1, 4)) for (const e of [-0.16, 0.16]) dash(a, a + 2, e, 0.06);
      }
      for (let a = lo + 2; a < hi - 4; a += 8) {
        if (clear(a + 1.5, 4.5)) for (const e of [-3.42, 3.42]) dash(a, a + 3, e, 0.06);
      }
      continue;
    }
    // Minor streets: short centre dashes.
    for (let a = lo + 4; a < hi - 4; a += 6) {
      if (!clear(a + 0.9, d.id === 'centre' ? 4 : 1.5)) continue;
      if (d.id !== 'centre' && hash2(Math.round(a), Math.round(s.at), 5) < 0.12) continue;
      dash(a, a + 1.8, 0, 0.05);
    }
    // Bays for parking on both sides.
    if (d.id !== 'centre') continue;
    for (let a = lo + 13; a < hi - 13; a += 6.3) {
      if (!clear(a, 5) || !clear(a + 6.3, 5)) continue;
      for (const side of [-1, 1]) dash(a - 0.05, a + 0.05, side * (s.half - 1.05), 0.95);
    }
  }
}

/** Zebra crossings where the avenue of the old town meets each street. */
function avenueCrossings(lines: ChunkedBuilder): void {
  const paint = painter(OLD_TOWN, lines);
  for (const { at: c } of OLD_TOWN.uStreets) {
    if (Math.abs(c) > 190) continue;
    for (const side of [-1, 1]) {
      const at = c + side * 7.4;
      for (let v = -AVENUE.half + 0.7; v < AVENUE.half - 0.5; v += 1.05) {
        paint(at - 1.25, v, at + 1.25, v + 0.52);
      }
      for (let u = c - 3; u < c + 3; u += 1.05) {
        const v = side * (AVENUE.half + 1.7);
        paint(u, v - 1.1, u + 0.52, v + 1.1);
      }
    }
  }
}

/** Zebras and stop lines round every crossing that has traffic lights. */
function junctionLines(lines: ChunkedBuilder): void {
  for (const { district: d, u, v } of JUNCTIONS) {
    const paint = painter(d, lines);
    for (const [s, crossed] of [
      [u, v],
      [v, u],
    ] as const) {
      const box = (a0: number, a1: number, c0: number, c1: number): void => {
        const [p, q] = [Math.min(a0, a1), Math.max(a0, a1)];
        const [l, m] = [s.at + Math.min(c0, c1), s.at + Math.max(c0, c1)];
        if (s.axis === 'u') paint(l, p, m, q);
        else paint(p, l, q, m);
      };
      for (const side of [-1, 1]) {
        const at = crossed.at + side * zebraAt(crossed);
        for (let c = -s.half + 0.6; c < s.half - 0.6; c += 1.05) box(at - 1.4, at + 1.4, c, c + 0.52);
        // Traffic coming from this side keeps right.
        const stop = crossed.at + side * (stopShort(crossed) - 0.4);
        const right = (s.axis === 'v' ? -1 : 1) * side;
        box(stop - 0.2, stop + 0.2, right * 0.15, right * (s.half - 0.3));
      }
    }
  }
}
