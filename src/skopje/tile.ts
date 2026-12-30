/** One square of the city as it is written down: what lies on the ground, and what stands on it. */
import type { Rgb } from '../render/geo';
import { asSeen, type Look, openFronts } from './looks';
import { Reader } from './read';
import { AREA, Lay, TILE, UNIT } from './lie';

/** An outline and the holes in it, x and z in turn. */
export type Rings = Float32Array[];

export interface House {
  kind: number;
  roof: number;
  /** From the ground to the eaves. */
  top: number;
  /** Whether that was measured from the air, and is not to be guessed again; see `measured` in `looks.ts`. */
  sure?: boolean;
  seed: number;
  /** The number of the landmark it is, or 0. */
  mark: number;
  /** The colour of its roof as seen from above, see `Tint`. */
  tint: number;
  /** What is written on it, if anything. */
  name: string;
  /** Whether there are shops in it; not there if nobody has looked. */
  shops?: boolean;
  /** The colour of its walls, once it has been measured; see `Tones`. */
  wall?: Rgb | null;
  /** What its front is like, where somebody has looked; see `looks.ts`. */
  look?: Look;
  /** The house it is a part of, if it is the part above a lane. */
  host?: House;
  rings: Rings;
}

export interface Spot {
  x: number;
  z: number;
}

export interface Tile {
  tx: number;
  tz: number;
  x0: number;
  z0: number;
  surfaces: { lay: number; rings: Rings }[];
  houses: House[];
  /** What the land is like, one square of four metres after the other. */
  land: Uint8Array;
  stripes: { kind: number; line: Float32Array }[];
  trees: (Spot & { kind: number; size: number })[];
  lamps: (Spot & { angle: number; kind: number })[];
  cars: (Spot & { yaw: number })[];
  things: (Spot & { kind: number; angle: number; r: number })[];
  fences: { kind: number; line: Float32Array }[];
  /** Boards that name the streets ahead: where they stand, half the width of the road, and what they say. */
  signs: {
    x: number;
    z: number;
    angle: number;
    kind: number;
    half: number;
    rows: { turn: number; text: string }[];
  }[];
  /** Names over the doors of shops: the middle of the board, the way of the wall, and how wide and high up it is. */
  boards: (Spot & { angle: number; sort: number; wide: number; high: number; text: string })[];
  /** Where people play: half its length and width, what is played, and on what ground. */
  courts: (Spot & { angle: number; long: number; wide: number; sport: number; ground: number })[];
  /** Roofs over petrol pumps, and the tall sign by the street. */
  pumps: (Spot & {
    angle: number;
    long: number;
    wide: number;
    sign: Spot & { angle: number };
    brand: string;
  })[];
}

/** Sorts of building, in the order of the tools. */
export const Kind = {
  House: 0,
  Flats: 1,
  Tower: 2,
  Office: 3,
  Public: 4,
  Works: 5,
  Shop: 6,
  Bazaar: 7,
  Mosque: 8,
  Church: 9,
  School: 10,
  Shed: 11,
  Landmark: 12,
  Canopy: 13,
  /** Of the City Wall, as the high blocks round the centre are called. */
  Wall: 14,
  /** Of plastic over hoops, for vegetables. */
  Tunnel: 15,
  /** The part of a house that a lane passes below. */
  Over: 16,
  /** For cars, on several storeys. */
  Garage: 17,
  /** Seats round a pitch: `seed` says which way they look. */
  Stand: 18,
} as const;
export const Roof = { Flat: 0, Hip: 1, Gable: 2, Shallow: 3 } as const;
/** Colours of roofs, as far as they can be told from above; 0 is not known. */
export const Tint = { None: 0, Red: 1, Brown: 2, White: 3, Pale: 4, Dark: 5, Green: 6, Blue: 7 } as const;
export const Stripe = {
  Centre: 0,
  Dash: 1,
  Solid: 2,
  Stop: 3,
  Zebra: 4,
  Rails: 5,
  Edge: 6,
  Yellow: 7,
  Yield: 8,
  /** Beside a lane for buses. */ BusLane: 9,
  /** What is written in one, from the feet of the letters to three metres on. */ Buses: 10,
  /** On the pavement, between those on foot and those on bicycles. */ Track: 11,
  /** Where buses stop, from end to end of what is painted there in yellow. */ Bay: 12,
  /** Red across the road, for bicycles, beside where one crosses on foot. */ Bikes: 13,
  /** On a runway: broad and white. What is broader still is several of them side by side. */ Runway: 14,
  /** And more for each way that is allowed: 1 left, 2 ahead, 4 right. */ Arrow: 16,
} as const;
export const Land = {
  Yard: 0,
  Park: 1,
  Wood: 2,
  Scrub: 3,
  Field: 4,
  Meadow: 5,
  Bare: 6,
  Concrete: 7,
  Pitch: 8,
  Graves: 9,
  Orchard: 10,
  Court: 11,
  Sand: 12,
  Vines: 13,
  /** Between blocks of flats. */
  Block: 14,
} as const;
export const ThingKind = {
  Bench: 1,
  BusStop: 2,
  Fountain: 3,
  Artwork: 4,
  Pylon: 5,
  Tap: 6,
  Bollard: 7,
  Bin: 8,
  Silo: 9,
  Tank: 10,
  Bastion: 11,
  Mast: 12,
  Container: 13,
  Billboard: 14,
  Kiosk: 15,
  /** A poster on a foot, a box of wires, and a traffic sign, whose sort is four times its `r`. */
  Panel: 16,
  Cabinet: 17,
  Sign: 18,
  /** What only stands along the streets of America, but for the last. */
  Hydrant: 19,
  Meter: 20,
  Mailbox: 21,
  Rack: 22,
} as const;
/** Fences, in the order of the tools; the first five are in the data of the map. */
export const Fence = {
  Wire: 0,
  Wall: 1,
  City: 2,
  Hedge: 3,
  Guard: 4,
  /** Round gardens: iron on a low wall, plaster, a hedge on a low wall, gates, and what is between neighbours. */
  Rail: 5,
  Plaster: 6,
  Green: 7,
  Gate: 8,
  Side: 9,
  /** From pole to pole, and from a pole to a house. */
  Line: 10,
  Drop: 11,
  /** Walls against the noise of the motorway: blue, of frosted glass, green and grey, and white. */ Screen: 12,
} as const;
/**
 * Lamps: in the lanes of the middle, black ones with bent arms, on poles that carry wires, and anywhere else. Then
 * those along the main roads: at the side, in the middle of a boulevard, and there with two boards below.
 */
export const LampKind = { Bell: 0, Mast: 1, Pole: 2, Post: 3, Arm: 4, Twin: 5, Sign: 6 } as const;
/** What `Tile.trees` says of trees that somebody has planted here on purpose. */
export const PLANTED = {
  Plane: 10,
  Palm: 11,
  Bush: 12,
  Blossom: 13,
  Column: 14,
  Fir: 15,
  Great: 16,
  /** A plum with leaves of dark red. */
  Plum: 17,
  /** A plane beside a street that is still slim. */
  Young: 18,
} as const;

export const LAND_ROW = TILE / 4;

/** What is behind a door with a name over it, in the order of the tools. */
export const Sort = {
  Shop: 0,
  Food: 1,
  Bank: 2,
  Pharmacy: 3,
  School: 5,
  Hospital: 6,
  Office: 7,
  Hotel: 8,
  Public: 9,
  Market: 10,
  Mall: 11,
} as const;
export const Sport = {
  Football: 0,
  Basketball: 1,
  Tennis: 2,
  Volleyball: 3,
  Handball: 4,
  Many: 5,
  Other: 6,
} as const;

const turn = (v: number): number => (v / 256) * Math.PI * 2;
const fine = (v: number): number => (v / 4096) * Math.PI * 2;

function rings(r: Reader, x0: number, z0: number): Rings {
  const out: Rings = [];
  let from: [number, number] = [0, 0];
  for (let n = r.vu(); n > 0; n--) {
    const ring = r.line(x0, z0, UNIT, from);
    if (ring.length) from = [(ring[0]! - x0) * UNIT, (ring[1]! - z0) * UNIT];
    if (ring.length >= 6) out.push(ring);
  }
  return out;
}

export function readTile(tx: number, tz: number, bytes: Uint8Array): Tile {
  const r = new Reader(bytes);
  const [x0, z0] = [AREA.x0 + tx * TILE, AREA.z0 + tz * TILE];
  const list = <T>(one: () => T): T[] => Array.from({ length: r.vu() }, one);
  /** A list of places, each by its way from the last. */
  const spots = <T>(more: () => T): (Spot & T)[] => {
    let [x, z] = [0, 0];
    return list(() => {
      x += r.vs();
      z += r.vs();
      return { x: x0 + x / UNIT, z: z0 + z / UNIT, ...more() };
    });
  };
  const surfaces = list(() => ({ lay: r.u8(), rings: rings(r, x0, z0) })).filter((s) => s.rings.length);
  const houses = list(() => {
    const kind = r.u8();
    const roof = r.u8();
    const [top, seed, mark] = [r.vu() / 10, r.u8(), r.vu()];
    const name = roof & 32 ? r.text() : '';
    const house: House = {
      ...{ kind, roof: roof & 3, tint: (roof >> 2) & 7, top, seed, mark, name },
      rings: rings(r, x0, z0),
    };
    if (roof & 64) house.shops = !!(roof & 128);
    asSeen(house);
    return house;
  }).filter((h) => h.rings.length);
  const land = r.raw(LAND_ROW * LAND_ROW);
  const lines = (): { kind: number; line: Float32Array }[] =>
    list(() => ({ kind: r.u8(), line: r.line(x0, z0, UNIT) })).filter((l) => l.line.length > 2);
  const place = (): Spot => ({ x: x0 + r.vs() / UNIT, z: z0 + r.vs() / UNIT });
  /** Lists that came to be later than the rest. */
  const more = <T>(one: () => T): T[] => (r.at < bytes.length ? list(one) : []);
  const tile: Tile = {
    tx,
    tz,
    x0,
    z0,
    surfaces,
    houses,
    land,
    stripes: lines(),
    trees: spots(() => ({ kind: r.u8(), size: r.u8() / 128 })),
    lamps: spots(() => ({ angle: turn(r.u8()), kind: r.u8() })),
    cars: spots(() => ({ yaw: turn(r.u8()) })),
    things: spots(() => ({ angle: turn(r.u8()), kind: r.u8(), r: r.u8() / 4 })),
    fences: lines(),
    signs: list(() => ({
      x: x0 + r.vs() / UNIT,
      z: z0 + r.vs() / UNIT,
      angle: turn(r.u8()),
      kind: r.u8(),
      half: r.u8() / 8,
      rows: list(() => ({ turn: r.u8(), text: r.text() })),
    })),
    boards: more(() => ({
      ...place(),
      angle: fine(r.vu()),
      sort: r.u8(),
      wide: r.u8() / 10,
      high: r.u8() / 20,
      text: r.text(),
    })),
    courts: more(() => ({
      ...place(),
      angle: fine(r.vu()),
      long: r.vu() / 10,
      wide: r.vu() / 10,
      sport: r.u8(),
      ground: r.u8(),
    })),
    pumps: more(() => ({
      ...place(),
      angle: fine(r.vu()),
      long: r.vu() / 10,
      wide: r.vu() / 10,
      sign: { ...place(), angle: fine(r.vu()) },
      brand: r.text(),
    })),
  };
  openFronts(tile);
  joinOver(tile.houses);
  return tile;
}

/** Finds the house that each part above a lane belongs to: it has the same seed, and touches it. */
function joinOver(houses: readonly House[]): void {
  for (const h of houses) {
    if (h.kind !== Kind.Over) continue;
    const [x, z] = [h.rings[0]![0]!, h.rings[0]![1]!];
    let best = 90;
    for (const o of houses) {
      if (o.seed !== h.seed || o.kind === Kind.Over || o.mark) continue;
      const [r] = o.rings as [Float32Array];
      for (let i = 0; i < r.length; i += 2) {
        const d = Math.hypot(r[i]! - x, r[i + 1]! - z);
        if (d < best) [best, h.host] = [d, o];
      }
    }
    if (h.host) h.top = h.host.top;
  }
}

/** Texels to the side of the picture of what lies where, two to a metre. */
export const LAID = TILE * 2;

/** Marks every texel whose middle lies in an outline, and not in one of its holes. */
export function fill(
  rings: Rings,
  x0: number,
  z0: number,
  per: number,
  size: number,
  put: (from: number, to: number) => void,
): void {
  let lo = Infinity;
  let hi = -Infinity;
  for (const ring of rings)
    for (let i = 1; i < ring.length; i += 2) {
      lo = Math.min(lo, ring[i]!);
      hi = Math.max(hi, ring[i]!);
    }
  const first = Math.max(0, Math.ceil((lo - z0) * per - 0.5));
  const last = Math.min(size - 1, Math.floor((hi - z0) * per - 0.5));
  if (last < first) return;
  // Where each row is crossed.
  const rows: number[][] = Array.from({ length: last - first + 1 }, () => []);
  for (const ring of rings) {
    const n = ring.length;
    let ax = (ring[n - 2]! - x0) * per - 0.5;
    let az = (ring[n - 1]! - z0) * per - 0.5;
    for (let i = 0; i < n; i += 2) {
      const bx = (ring[i]! - x0) * per - 0.5;
      const bz = (ring[i + 1]! - z0) * per - 0.5;
      const from = Math.max(first, Math.ceil(Math.min(az, bz)));
      const to = Math.min(last, Math.ceil(Math.max(az, bz)) - 1);
      for (let j = from; j <= to; j++) rows[j - first]!.push(ax + ((j - az) / (bz - az)) * (bx - ax));
      [ax, az] = [bx, bz];
    }
  }
  rows.forEach((row, k) => {
    row.sort((a, b) => a - b);
    const start = (first + k) * size;
    for (let i = 0; i + 1 < row.length; i += 2) {
      const a = Math.max(0, Math.ceil(row[i]!));
      const b = Math.min(size, Math.floor(row[i + 1]!) + 1);
      if (b > a) put(start + a, start + b);
    }
  });
}

/** What lies where, for wheels and feet. */
export function lay(tile: Tile): Uint8Array {
  const out = new Uint8Array(LAID * LAID);
  // Water first, as whatever is built into it lies above it.
  for (const s of [...tile.surfaces].sort((a, b) => +(b.lay === Lay.Water) - +(a.lay === Lay.Water)))
    fill(s.rings, tile.x0, tile.z0, 2, LAID, (from, to) => out.fill(s.lay, from, to));
  return out;
}
