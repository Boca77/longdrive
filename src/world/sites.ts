/** Landmarks off the road and the dirt tracks that lead to them. Planned before anything is planted. */
import { AIRFIELD } from './airfield';
import { townDistance } from './city';
import { clamp, clamp01, hash2, lerp, noise2, Rng } from '../core/math';
import { inMap, Land, landAt, type LandInfo } from './land';
import { shoreDistance } from './nature';
import { HEADING, onStraight } from './plain';
import type { Road, RoadNetwork } from './roads';
import type { Terrain } from './terrain';
import { dockDistance, onLanding } from './docks';
import { HILL } from './isle';
import { LAKE, shoreOf } from './neve';
import { SUMMIT } from './vale';
import { type PlanPoint } from './town';

export type PlaceKind =
  | 'windmill'
  | 'castle'
  | 'watchtower'
  | 'chapel'
  | 'station'
  | 'garage'
  | 'chalet'
  | 'kirk'
  | 'square'
  | 'camp'
  | 'aqueduct'
  | 'flock'
  | 'herd'
  | 'tractor'
  | 'hives'
  | 'scarecrow'
  | 'haystacks'
  | 'belvedere'
  | 'airfield'
  | 'lighthouse';

export interface Place {
  kind: PlaceKind;
  x: number;
  y: number;
  z: number;
  /** Direction of the place's own +x axis; its front looks along +z. */
  angle: number;
  /** Radius kept free of trees, crops and boulders. */
  r: number;
  seed: number;
}

export interface Track {
  points: { x: number; z: number }[];
  half: number;
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/** Which way the belvedere lies, so that its front looks south-west. */
const BELVEDERE_ANGLE = 1.12;

/** Hand-picked spots, nudged to the most level ground nearby. */
const FIXED: readonly {
  kind: PlaceKind;
  x: number;
  z: number;
  r: number;
  track?: boolean;
  slack?: number;
}[] = [
  { kind: 'castle', x: 640, z: -195, r: 25, track: true, slack: 14 },
  { kind: 'windmill', x: -258, z: 30, r: 9, track: true },
  { kind: 'windmill', x: 376, z: 352, r: 9, track: true },
  { kind: 'windmill', x: -528, z: -345, r: 9, track: true },
  { kind: 'watchtower', x: 42, z: 447, r: 8, track: true, slack: 6 },
  { kind: 'watchtower', x: -470, z: 446, r: 8, track: true, slack: 6 },
  { kind: 'chapel', x: -90, z: -422, r: 10, track: true },
  { kind: 'chapel', x: 742, z: 44, r: 10, track: true },
  { kind: 'camp', x: 272, z: 292, r: 17, track: true },
];

/** A workshop by the road, where cars are painted and tuned. */
export interface Workshop {
  name: string;
  about: string;
  place: Place;
}

/** Workshops: the road each is on, and roughly where along it. */
const WORKSHOPS: readonly { name: string; about: string; road: string; x: number; z: number }[] = [
  { name: 'Officina Costa', about: 'On the coast road below the old town', road: 'highway', x: -78, z: 403 },
  { name: 'Officina Centro', about: 'Just east of the city centre', road: 'corso', x: -1867, z: 68 },
  { name: 'Officina Lido', about: 'By the sea, south of the city', road: 'riviera', x: -2589, z: 383 },
  { name: 'Officina Colline', about: 'On the hill road', road: 'hills', x: -578, z: -354 },
  { name: 'Officina Bosco', about: 'At the edge of the forest', road: 'bosco', x: 1047, z: -867 },
  { name: 'Officina Volo', about: 'Next to the airfield', road: 'aeroporto', x: 440, z: 992 },
  { name: 'Officina Isola', about: 'On the island', road: 'isola', x: 1821, z: 1101 },
  { name: 'Officina Neve', about: 'Up in the snow, by the frozen lake', road: 'neve', x: -1085, z: -1058 },
];

export class Sites {
  readonly places: Place[] = [];
  readonly workshops: Workshop[] = [];
  readonly tracks: Track[] = [];
  private readonly plan: PlanPoint = { u: 0, v: 0 };
  private readonly land: LandInfo = { land: Land.Meadow, edge: 0, fu: 0, fv: 0, id: 0 };

  constructor(
    private readonly terrain: Terrain,
    private readonly roads: RoadNetwork,
  ) {
    for (const f of FIXED) {
      const p = this.settle(f.x, f.z, f.slack ?? 22, f.r);
      const near = this.closest(p.x, p.z);
      // Fronts look towards the road.
      const angle = Math.atan2(near.z - p.z, near.x - p.x) - Math.PI / 2;
      this.add(f.kind, p.x, p.z, angle, f.r);
      if (f.track) this.lead(p.x, p.z, f.r * 0.62);
    }
    this.placeStation();
    this.placeAqueduct();
    this.placeFarmLife();
    this.placeBelvedere();
    this.placeAirfield();
    this.furnishPlain();
    this.furnishIsle();
    // The workshops before the houses, which would leave them no room.
    const houses = this.placeVillage();
    this.placeWorkshops();
    houses();
  }

  add(kind: PlaceKind, x: number, z: number, angle: number, r: number): void {
    const seed = Math.floor(hash2(Math.round(x), Math.round(z), 401) * 1e9);
    this.places.push({ kind, x, y: this.terrain.height(x, z), z, angle, r, seed });
  }

  of(kind: PlaceKind): Place[] {
    return this.places.filter((p) => p.kind === kind);
  }

  /** Whether a spot is on a track or inside a landmark's grounds, give or take `pad` metres. */
  taken(x: number, z: number, pad: number): boolean {
    return (
      this.placeDistance(x, z) < pad ||
      this.trackDistance(x, z, pad) < pad ||
      this.terrain.paving.distance(x, z) < pad + 0.6 ||
      onLanding(x, z, pad)
    );
  }

  placeDistance(x: number, z: number): number {
    let best = Infinity;
    for (const p of this.places) best = Math.min(best, Math.hypot(p.x - x, p.z - z) - p.r);
    return best;
  }

  /** Distance past the edge of the nearest track; exact only within `range`. */
  trackDistance(x: number, z: number, range = 6): number {
    let best = Infinity;
    for (const t of this.tracks) {
      const pad = t.half + range;
      if (x < t.x0 - pad || x > t.x1 + pad || z < t.z0 - pad || z > t.z1 + pad) continue;
      for (let i = 1; i < t.points.length; i++) {
        const a = t.points[i - 1]!;
        const b = t.points[i]!;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const k = clamp01(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1));
        best = Math.min(best, Math.hypot(a.x + dx * k - x, a.z + dz * k - z) - t.half);
      }
    }
    return best;
  }

  /** Lays a gently bending track from a place to the nearest road. */
  lead(x: number, z: number, stop: number): void {
    const near = this.closest(x, z);
    const { road, i } = near;
    const dx = x - near.x;
    const dz = z - near.z;
    const d = Math.hypot(dx, dz);
    if (road.isBridge(i) || road.isTunnel(i) || d < road.half + stop + 2) return;
    const bend = clamp(d * 0.13, 0, 11) * (hash2(Math.round(x), Math.round(z), 402) < 0.5 ? 1 : -1);
    const from = (road.half - 0.4) / d;
    const to = 1 - stop / d;
    const n = Math.max(3, Math.ceil(d / 7));
    const points = Array.from({ length: n + 1 }, (_, k) => {
      const t = lerp(from, to, k / n);
      const off = Math.sin((k / n) * Math.PI) * bend;
      return { x: near.x + dx * t - (dz / d) * off, z: near.z + dz * t + (dx / d) * off };
    });
    const xs = points.map((p) => p.x);
    const zs = points.map((p) => p.z);
    this.tracks.push({
      points,
      half: 1.75,
      x0: Math.min(...xs),
      x1: Math.max(...xs),
      z0: Math.min(...zs),
      z1: Math.max(...zs),
    });
  }

  private closest(x: number, z: number): { road: Road; i: number; x: number; z: number; d: number } {
    let best = this.roads.roads[0]!;
    let at = 0;
    let least = Infinity;
    for (const road of this.roads.roads) {
      // Tracks turn off ordinary roads, not slip roads, trails, runways or the motorway.
      if (['ramp', 'motorway', 'trail', 'runway'].includes(road.kind)) continue;
      for (let i = 4; i < road.n - 4; i++) {
        const dx = road.x[i]! - x;
        const dz = road.z[i]! - z;
        const d = dx * dx + dz * dz;
        if (d >= least) continue;
        least = d;
        best = road;
        at = i;
      }
    }
    return { road: best, i: at, x: best.x[at]!, z: best.z[at]!, d: Math.sqrt(least) };
  }

  /** Difference between the highest and lowest ground on a circle. */
  private tilt(x: number, z: number, r: number): number {
    let lo = Infinity;
    let hi = -Infinity;
    for (let a = 0; a < 8; a++) {
      const h = this.terrain.height(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
    return hi - lo;
  }

  private settle(x: number, z: number, slack: number, r: number): { x: number; z: number } {
    let best = { x, z };
    let score = Infinity;
    for (let dx = -slack; dx <= slack; dx += 4) {
      for (let dz = -slack; dz <= slack; dz += 4) {
        const px = x + dx;
        const pz = z + dz;
        const near = this.closest(px, pz);
        const any = this.roads.nearest(px, pz);
        if (near.d < near.road.half + r + 5 || (any && any.dist < any.road.half + r + 5)) continue;
        const s = this.tilt(px, pz, r * 0.7) + Math.hypot(dx, dz) * 0.02;
        if (s < score) {
          score = s;
          best = { x: px, z: pz };
        }
      }
    }
    return best;
  }

  /** A filling station on the highway: the most level lay-by east of town. */
  private placeStation(): void {
    const road = this.roads.roads.find((r) => r.id === 'highway')!;
    let best: { i: number; side: number; s: number } | null = null;
    // Either side of the crossing is all slip roads; look for a clear stretch.
    for (let i = 12; i < road.n - 12; i++) {
      if (road.isBridge(i - 6) || road.isBridge(i + 6) || road.isBridge(i)) continue;
      for (const side of [-1, 1]) {
        const p = road.offset(i, side * (road.half + 14));
        if (townDistance(p.x, p.z, this.plan) < 40 || shoreDistance(p.x, p.z) > -45) continue;
        if (this.taken(p.x, p.z, 14)) continue;
        const other = this.roads.nearest(p.x, p.z, (r) => r !== road);
        if (other && other.dist < other.road.half + 20) continue;
        const s =
          this.tilt(p.x, p.z, 11) +
          Math.abs(road.y[i]! - this.terrain.height(p.x, p.z)) +
          Math.abs(road.curvature[i]!) * 120 +
          // Preferably not far out of town.
          Math.min(i, road.n - i) * 0.004;
        if (!best || s < best.s) best = { i, side, s };
      }
    }
    if (!best) return;
    const p = road.offset(best.i, best.side * (road.half + 13));
    const angle = Math.atan2(p.tz, p.tx) + (best.side > 0 ? Math.PI : 0);
    this.add('station', p.x, p.z, angle, 11.5);
    this.layBy(road, best.i, best.side, 8.5);
  }

  /** Drive in at one end and out at the other. */
  private layBy(road: Road, i: number, side: number, deep: number): void {
    for (const k of [-1, 1]) {
      const a = road.offset(i + (k * 21) / road.step, side * (road.half - 0.4));
      const b = road.offset(i + (k * 8) / road.step, side * (road.half + deep));
      this.tracks.push({
        points: [a, b],
        half: 3,
        x0: Math.min(a.x, b.x),
        x1: Math.max(a.x, b.x),
        z0: Math.min(a.z, b.z),
        z1: Math.max(a.z, b.z),
      });
    }
  }

  /** The most level spots beside the road near where each of them is wanted. */
  private placeWorkshops(): void {
    const r = 11.5;
    for (const { name, about, road: id, x, z } of WORKSHOPS) {
      const road = this.roads.roads.find((q) => q.id === id)!;
      let best: { i: number; side: number; s: number } | null = null;
      for (let i = 13; i < road.n - 13; i++) {
        const away = Math.hypot(road.x[i]! - x, road.z[i]! - z);
        if (away > 420 || [-7, 0, 7].some((k) => road.isBridge(i + k) || road.isTunnel(i + k))) continue;
        for (const side of [-1, 1]) {
          const p = road.offset(i, side * (road.half + 14));
          if (townDistance(p.x, p.z, this.plan) < 22 || this.taken(p.x, p.z, r + 1.5)) continue;
          if (this.terrain.height(p.x, p.z) < 2) continue;
          const other = this.roads.nearest(p.x, p.z, (q) => q !== road);
          if (other && other.dist < other.road.half + r + 6) continue;
          const s =
            this.tilt(p.x, p.z, 10) * 1.4 +
            Math.abs(road.y[i]! - this.terrain.height(p.x, p.z)) +
            Math.abs(road.curvature[i]!) * 120 +
            away * 0.002;
          if (!best || s < best.s) best = { i, side, s };
        }
      }
      if (!best) continue;
      const p = road.offset(best.i, best.side * (road.half + 14));
      this.add('garage', p.x, p.z, Math.atan2(p.tz, p.tx) + (best.side > 0 ? Math.PI : 0), r);
      this.workshops.push({ name, about, place: this.places.at(-1)! });
      this.layBy(road, best.i, best.side, 9.5);
    }
  }

  /** Nevola: its square between the road and the ice, and the church across the lake. Returns what puts the houses there. */
  private placeVillage(): () => void {
    const [neve, lago] = ['neve', 'lago'].map((id) => this.roads.roads.find((r) => r.id === id)!);
    const near = (road: Road, x: number, z: number): number => {
      let best = 0;
      for (let i = 1; i < road.n; i++) {
        if (Math.hypot(road.x[i]! - x, road.z[i]! - z) < Math.hypot(road.x[best]! - x, road.z[best]! - z))
          best = i;
      }
      return best;
    };
    /** Beside a road, looking at it. */
    const put = (kind: PlaceKind, road: Road, i: number, side: number, back: number, r: number): boolean => {
      const p = road.offset(i, side * (road.half + back));
      const other = this.roads.nearest(p.x, p.z);
      if (other && other.dist < other.road.half + r) return false;
      if (this.placeDistance(p.x, p.z) < r + 1 || shoreOf(p.x, p.z) < r - 2) return false;
      if (this.tilt(p.x, p.z, r * 0.8) > 2.4 || road.isTunnel(i) || road.isBridge(i)) return false;
      this.add(kind, p.x, p.z, Math.atan2(p.tz, p.tx) + (side > 0 ? Math.PI : 0), r);
      return true;
    };
    const middle = near(neve!, LAKE.x, -1045);
    // Which side of either road the lake is on.
    const towards = (road: Road, i: number): number => {
      const p = road.offset(i, 1);
      const q = road.offset(i, -1);
      return Math.hypot(p.x - LAKE.x, p.z - LAKE.z) < Math.hypot(q.x - LAKE.x, q.z - LAKE.z) ? 1 : -1;
    };
    const lake = towards(neve!, middle);
    put('square', neve!, middle, lake, 14.5, 13);
    const top = near(lago!, LAKE.x - 4, -1240);
    put('kirk', lago!, top, -towards(lago!, top), 16, 10.5);
    // Close together along the road, fewer and further back round the lake.
    return () => {
      for (const side of [-lake, lake]) {
        let next = middle - 38;
        for (let i = next; i <= middle + 34; i++) {
          const h = hash2(i, side, 620);
          // On the water's side they stand further apart, for the view.
          if (i < next || !put('chalet', neve!, i, side, 8.4 + 5 * hash2(i, side, 622), 7.2)) continue;
          next = i + (side === lake ? 5 + Math.floor(h * 7) : h < 0.3 ? 7 : 4);
        }
      }
      for (let i = 14; i < lago!.n - 14; i += 5) {
        put('chalet', lago!, i, -towards(lago!, i), 10 + 5 * hash2(i, 3, 621), 9);
      }
    };
  }

  /** Roman arches striding across the hill road, one of them over the tarmac. */
  private placeAqueduct(): void {
    const road = this.roads.roads.find((r) => r.id === 'hills')!;
    let best: { i: number; s: number } | null = null;
    for (let i = Math.floor(road.n * 0.12); i < road.n * 0.6; i++) {
      if (road.isBridge(i)) continue;
      const p = road.offset(i, 0);
      if (p.x > 470 || this.placeDistance(p.x, p.z) < 70) continue;
      let s = Math.abs(road.curvature[i]!) * 900;
      for (const lat of [-60, -48, -36, -24, -12, 12, 24, 36, 48, 60]) {
        const q = road.offset(i, lat);
        s += Math.abs(this.terrain.height(q.x, q.z) - road.y[i]!) * 0.35;
        const other = this.roads.nearest(q.x, q.z, (r) => r !== road);
        if (other && other.dist < 30) s += 50;
        if (landAt(q.x, q.z, this.land).land === Land.Wood) s += 2;
      }
      if (!best || s < best.s) best = { i, s };
    }
    const p = road.offset(best!.i, 0);
    // The arches run along the place's +x axis, across the road.
    this.add('aqueduct', p.x, p.z, Math.atan2(p.tz, p.tx) + Math.PI / 2, 0);
  }

  /** The car park on the mountain top, facing out over the farmland to the sea. */
  private placeBelvedere(): void {
    const { x, z, r } = SUMMIT;
    this.add('belvedere', x, z, BELVEDERE_ANGLE, r);
    const hit = this.roads.nearest(x + r, z, (q) => q.kind === 'trail')!;
    const from = hit.road.at(hit.t);
    const to = { x: lerp(x, from.x, 0.4), z: lerp(z, from.z, 0.4) };
    this.tracks.push({
      points: [from, to],
      half: 4.5,
      x0: Math.min(from.x, to.x),
      x1: Math.max(from.x, to.x),
      z0: Math.min(from.z, to.z),
      z1: Math.max(from.z, to.z),
    });
  }

  /** The paving takes care of the grounds; the place itself is only the middle of the apron. */
  private placeAirfield(): void {
    this.add('airfield', AIRFIELD.middle.x, AIRFIELD.middle.z, HEADING, 40);
  }

  /** Grazing on the plain, and an old watchtower among the dunes. */
  private furnishPlain(): void {
    for (const [kind, s, lat, r] of [
      ['herd', 620, -66, 13],
      ['flock', 1420, -74, 13],
      ['herd', 2560, -72, 13],
      ['haystacks', 1900, -48, 8],
      ['watchtower', 1720, 104, 8],
      // Round the airfield.
      ['herd', 3286, -118, 13],
      ['windmill', 3930, -262, 9],
      ['haystacks', 4236, -236, 8],
      ['flock', 3420, 62, 13],
      ['tractor', 4262, -150, 6],
      ['herd', 4390, -110, 13],
    ] as const) {
      const p = onStraight(s, lat);
      this.add(kind, p.x, p.z, HEADING + (kind === 'watchtower' ? Math.PI : 0), r);
      if (kind === 'watchtower' || kind === 'windmill') this.lead(p.x, p.z, r * 0.62);
    }
  }

  /** Animals and machinery in fields you can see from the road. */
  private placeFarmLife(): void {
    const rng = new Rng(7788);
    const want: [PlaceKind, readonly Land[], number, number][] = [
      ['flock', [Land.Meadow, Land.Scrub], 6, 13],
      ['herd', [Land.Meadow, Land.Poppies], 5, 13],
      ['tractor', [Land.Fallow, Land.Wheat], 3, 6],
      ['hives', [Land.Lavender, Land.Sunflowers], 5, 4],
      ['scarecrow', [Land.Sunflowers, Land.Wheat, Land.Vines], 8, 1.2],
      ['haystacks', [Land.Fallow, Land.Wheat], 7, 8],
    ];
    for (const [kind, lands, count, r] of want) {
      let left = count;
      for (let attempt = 0; attempt < 2500 && left > 0; attempt++) {
        const road = rng.pick(this.roads.roads.filter((r) => r.kind !== 'ramp' && !r.quiet));
        const i = rng.range(10, road.n - 10);
        const p = road.offset(i, (rng.chance(0.5) ? 1 : -1) * (road.half + r + rng.range(7, 48)));
        if (!inMap(p.x, p.z) || townDistance(p.x, p.z, this.plan) < 24 + r) continue;
        const info = landAt(p.x, p.z, this.land);
        if (!lands.includes(info.land) || info.edge < Math.min(r, 9) + 2) continue;
        const near = this.closest(p.x, p.z);
        const any = this.roads.nearest(p.x, p.z);
        if (any && any.dist < any.road.half + r + 5) continue;
        if (near.d < near.road.half + r + 5 || this.tilt(p.x, p.z, r) > r * 0.32) continue;
        if (this.terrain.height(p.x, p.z) < 6 || this.taken(p.x, p.z, r + 6)) continue;
        if (this.of(kind).some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 150)) continue;
        const angle =
          kind === 'hives' || kind === 'scarecrow'
            ? Math.atan2(near.z - p.z, near.x - p.x) - Math.PI / 2
            : rng.range(0, Math.PI * 2);
        this.add(kind, p.x, p.z, angle, r);
        left--;
      }
    }
  }

  /** The lighthouse on its hill, a windmill, and grazing in the fields between the roads of the island. */
  private furnishIsle(): void {
    for (const [kind, s, lat, r, turn] of [
      ['lighthouse', HILL.s, HILL.lat, 8, 2.4],
      ['windmill', 5296, -126, 9, 0],
      ['herd', 5170, -132, 13, 0],
      ['flock', 5042, -128, 13, 0],
      ['tractor', 5216, -32, 5, 0.4],
      ['haystacks', 5290, 96, 8, 0],
      ['hives', 4984, 70, 5, 0],
    ] as const) {
      const p = onStraight(s, lat);
      this.add(kind, p.x, p.z, HEADING + turn, r);
      if (kind === 'windmill') this.lead(p.x, p.z, r * 0.62);
    }
  }

  /** Whether the ground may be worn anywhere up to `along` metres east or west of a place. */
  trodden(x: number, z: number, along: number): boolean {
    if (this.terrain.paving.distance(x, z) < along + 4) return true;
    // Piers widen towards their ends, so how far they are says less.
    if (dockDistance(x, z) < along * 2 + 40) return true;
    return this.nearby(x - along, z) || this.nearby(x, z) || this.nearby(x + along, z);
  }

  /** How bare the ground is worn, 0..1. */
  worn(x: number, z: number): number {
    const paved = Math.min(this.terrain.paving.distance(x, z), dockDistance(x, z));
    if (paved > 3 && !this.nearby(x, z)) return 0;
    const rough = noise2(x * 0.4, z * 0.4, 403) * 0.5;
    let w = clamp01(0.6 - (Math.min(paved, this.trackDistance(x, z, 3)) + rough) * 0.8);
    for (const p of this.places) {
      if (p.kind === 'flock' || p.kind === 'herd' || p.kind === 'aqueduct' || p.kind === 'airfield') continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < p.r + 3) w = Math.max(w, clamp01((p.r * 0.8 - d) * 0.35 + 0.5 + rough));
    }
    return w;
  }

  /** Coarse squares holding any place or track, so open country costs nothing to ask about. */
  private busy: { cells: Set<number>; count: number } | null = null;

  private nearby(x: number, z: number): boolean {
    const size = 32;
    const key = (i: number, j: number): number => (i + 512) * 1024 + j + 512;
    const count = this.places.length + this.tracks.length;
    if (this.busy?.count !== count) {
      const cells = new Set<number>();
      const mark = (x0: number, z0: number, x1: number, z1: number): void => {
        for (let i = Math.floor(x0 / size); i <= Math.floor(x1 / size); i++) {
          for (let j = Math.floor(z0 / size); j <= Math.floor(z1 / size); j++) cells.add(key(i, j));
        }
      };
      for (const p of this.places) mark(p.x - p.r - 4, p.z - p.r - 4, p.x + p.r + 4, p.z + p.r + 4);
      for (const t of this.tracks) mark(t.x0 - 7, t.z0 - 7, t.x1 + 7, t.z1 + 7);
      this.busy = { cells, count };
    }
    return this.busy.cells.has(key(Math.floor(x / size), Math.floor(z / size)));
  }
}
