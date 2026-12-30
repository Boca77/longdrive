/** What the helpers do for Skopje: from a square as it is written down to all there is to draw of it. */
import { SAN_FRANCISCO, SKOPJE } from './where';
import type { Bare } from '../render/bake';
import { ballOf, type Lot, parcel, type Parcels } from '../render/parcel';
import type { Water } from '../render/springs';
import { layTrees, type Trees } from '../render/foliage';
import { Decks, layDecks } from './deck';
import { AREA, cellOf, CELLS, Lay, type Lie, TILE } from './lie';
import { fire } from './clay';
import { gather } from './gather';
import type { Mould } from './casts';
import { mould } from './sculptures';
import { enclose } from './garden';
import { layGround, layStreets, picture, stepFor } from './pave';
import { type Batch, crowded, erect, fence, plant, TAKEN } from './plant';
import { clearMonuments, furnishLotos, furnishZoo } from './monuments';
import { clearGolden } from './golden';
import { closeUp } from './block';
import { buildQuay, furnishQuay, trimQuay } from './quay';
import { raise, trim, Yard } from './raise';
import { fillRiver } from './river';
import { putBoards } from './boards';
import { putCourts, trimCourts } from './courts';
import { putStation, trimStation } from './station';
import { putPumps } from './fuel';
import { clearLots, putWorkshops } from './shops';
import { clearSites } from './sites';
import { putPosts } from './signpost';
import { putSigns } from './signs';
import { furnishStadiums } from './stadiums';
import { strip } from '../render/bake';
import { lay, LAID, Land, LAND_ROW, readTile, type Tile } from './tile';

/** The body of a square: how it looks from any distance but the furthest. */
export interface Body {
  ground: Bare;
  /** Its ground from above, {@link COARSE} dots to the side. */
  paint: Uint8Array;
  panes: Bare | null;
  /** See `Shell.cuts`. */
  cuts: Uint32Array;
  /** The same for each of the small squares: first what is always there, then what comes and goes. */
  lots: Lot[];
  solid: Bare | null;
  decks: Bare | null;
  /** How `solid` and `decks` are sorted, by small squares. */
  sorted: { solid: Parcels | null; decks: Parcels | null };
  water: Bare | null;
  plants: Batch[];
  /** See `Yard.hard`. */
  hard: Float32Array;
  /** Fountains, by the yard they were built in. */
  springs: Water[];
  /** Statues, see `casts.ts`. */
  casts: Batch[];
  /** For the map in the corner, {@link PLAN} dots to the side. */
  plan: Uint8ClampedArray<ArrayBuffer>;
}

/** What only shows from close by, and what wheels need to know. */
export interface Skin {
  ground: Bare;
  paint: Uint8Array;
  paved: Bare;
  painted: Bare | null;
  marks: Bare | null;
  /** How those three are sorted, by small squares. */
  sorted: { paved: Lot[]; painted: Lot[]; marks: Lot[] };
  /** In {@link CELLS} times as many small squares, row by row. */
  trim: (Bare | null)[];
  /** Walls with holes in them, that take the place of those between two of `Body.cuts`. Sorted like `trim`. */
  walls: (Bare | null)[];
  /** What lies where, see `lay`. */
  laid: Uint8Array;
  land: Uint8Array;
  hard: Float32Array;
  casts: Batch[];
}

export { CELLS };
export const COARSE = 256;
export const FINE = 512;
export const PLAN = 384;

export interface Makes {
  models: { order: null; made: Trees };
  body: { order: Order; made: Body };
  skin: { order: Order; made: Skin };
  /** The model of a statue, by its name, from close by and from further off. */
  cast: { order: Mould; made: Bare[] };
}
export type Task = keyof Makes;
export interface Order {
  tx: number;
  tz: number;
  bytes: Uint8Array;
}

export type Message =
  { say: 'city'; bytes: Uint8Array } | { say: 'do'; id: number; task: Task; order: Makes[Task]['order'] };
export type Reply = { id: number; made: Makes[Task]['made'] } | { id: number; failed: string };

/** What a helper has to know before it can do anything. */
export class Shop {
  readonly decks: Decks;
  private last: { key: string; tile: Tile; laid: Uint8Array } | null = null;

  constructor(readonly lie: Lie) {
    this.decks = new Decks(lie);
  }

  do<T extends Task>(task: T, order: Makes[T]['order']): Makes[T]['made'] {
    if (task === 'models') return layTrees() as Makes[T]['made'];
    if (task === 'cast') {
      const { name, fine } = order as Mould;
      const clay = mould(name);
      return (fine ? [1] : [2.1, 4.3]).map((coarse) => fire(clay, coarse)) as Makes[T]['made'];
    }
    const o = order as Order;
    return (task === 'body' ? this.body(o) : this.skin(o)) as Makes[T]['made'];
  }

  private open({ tx, tz, bytes }: Order): { tile: Tile; laid: Uint8Array } {
    const key = `${tx},${tz}`;
    if (this.last?.key !== key) {
      const tile = readTile(tx, tz, bytes);
      clearLots(this.lie, tile);
      clearMonuments(tile);
      clearSites(tile);
      furnishQuay(this.lie, tile);
      if (SKOPJE) {
        furnishLotos(tile);
        furnishZoo(tile);
        furnishStadiums(tile);
      } else if (SAN_FRANCISCO) clearGolden(tile);
      this.last = { key, tile, laid: lay(tile) };
    }
    return this.last!;
  }

  private body(order: Order): Body {
    const { lie } = this;
    const { tile, laid } = this.open(order);
    const { x0, z0 } = tile;
    const shell = raise(lie, tile);
    const old = new Yard(lie);
    fence(lie, tile, () => old, true);
    erect(lie, tile, old);
    putWorkshops(lie, tile, old);
    putSigns(lie, tile, old);
    putPumps(lie, tile, old);
    putCourts(lie, tile, old.solid);
    putStation(lie, tile, old, spy(laid, x0, z0));
    buildQuay(lie, tile, old);
    fillRiver(lie, tile, old);
    const decks = layDecks(lie, this.decks, x0, z0, spy(laid, x0, z0));
    const wet = tile.surfaces.some((s) => s.lay === Lay.Water) ? pool(lie, tile) : null;
    const { panes, cuts, solid } = shell;
    const cell = (x: number, z: number): number => cellOf(x - x0, z - z0);
    const deck = joined([decks.mesh, old.solid.empty ? null : strip(old.solid.build())]);
    const n = CELLS * CELLS;
    const lots: Lot[] = [];
    if (panes) {
      lots.push(...parcel(panes, n, cell, { upto: cuts[0]!, sift: false }).lots.slice(0, n));
      const pos = panes.attributes.find((a) => a.name === 'position')!.array;
      for (let i = 0; i < n; i++) {
        const [from, count] = [cuts[i]!, cuts[i + 1]! - cuts[i]!];
        lots.push({ from, count, ball: ballOf(pos, panes.index!, from, count) });
      }
    }
    return {
      ground: layGround(lie, x0, z0, 16, 9),
      paint: picture(tile, laid, COARSE),
      panes,
      cuts,
      lots,
      sorted: { solid: solid && parcel(solid, n, cell), decks: deck && parcel(deck, n, cell) },
      solid,
      decks: deck,
      water: wet,
      plants: plant(lie, tile, laid),
      hard: new Float32Array([...shell.hard, ...old.hard, ...decks.hard]),
      springs: [shell.springs.all, old.springs.all],
      casts: gather([...shell.casts, ...old.solid.casts]),
      plan: chart(tile, laid),
    };
  }

  private skin(order: Order): Skin {
    const { lie } = this;
    const { tile, laid } = this.open(order);
    const { x0, z0 } = tile;
    const streets = layStreets(lie, tile, laid);
    // What is not needed a few streets away is put together in small squares.
    const cells = Array.from({ length: CELLS * CELLS }, () => new Yard(lie));
    const near = (x: number, z: number): Yard => cells[cellOf(x - x0, z - z0)]!;
    fence(lie, tile, near, false);
    enclose(lie, tile, near);
    trim(lie, tile, (x, z) => near(x, z).solid);
    if (SKOPJE) closeUp(lie, tile, near);
    trimQuay(lie, tile, near);
    trimStation(lie, tile, near);
    putPosts(lie, tile, near);
    putBoards(lie, tile, (x, z) => near(x, z).solid);
    trimCourts(lie, tile, near);
    const decks = layDecks(lie, this.decks, x0, z0, spy(laid, x0, z0), (x, z) => near(x, z).solid);
    const sort = (bare: Bare | null): Lot[] =>
      bare?.index ? parcel(bare, CELLS * CELLS, (x, z) => cellOf(x - x0, z - z0), { sift: false }).lots : [];
    return {
      ground: layGround(lie, x0, z0, stepFor(lie, x0, z0)),
      paint: picture(tile, laid, FINE),
      paved: streets.paved,
      painted: streets.painted,
      marks: decks.paint,
      sorted: { paved: sort(streets.paved), painted: sort(streets.painted), marks: sort(decks.paint) },
      trim: cells.map((c) => (c.solid.empty ? null : strip(c.solid.build()))),
      walls: cells.map((c) => (c.panes.empty ? null : strip(c.panes.build()))),
      laid: laid.slice(),
      land: tile.land.slice(),
      hard: new Float32Array(cells.flatMap((c) => c.hard)),
      casts: gather(cells.flatMap((c) => c.solid.casts)),
    };
  }
}

/** What lies at a place. */
const spy =
  (laid: Uint8Array, x0: number, z0: number) =>
  (x: number, z: number): number =>
    laid[
      Math.min(LAID - 1, Math.max(0, Math.floor((z - z0) * 2))) * LAID +
        Math.min(LAID - 1, Math.max(0, Math.floor((x - x0) * 2)))
    ]!;

function pool(lie: Lie, tile: Tile): Bare | null {
  return layStreets(lie, { ...tile, surfaces: tile.surfaces.filter((s) => s.lay === Lay.Water), stripes: [] })
    .water;
}

/** Puts what a `GeoBuilder` has made into one. */
export function joined(parts: readonly (Bare | null)[]): Bare | null {
  const all = parts.filter((p) => p !== null);
  if (all.length < 2) return all[0] ?? null;
  const counts = all.map((p) => p.attributes[0]!.array.length / 3);
  const points = counts.reduce((a, b) => a + b, 0);
  const attributes = all[0]!.attributes.map((a, k) => {
    const Kind = a.array.constructor as new (n: number) => typeof a.array;
    const array = new Kind(points * a.size);
    let at = 0;
    for (const p of all) {
      array.set(p.attributes[k]!.array, at);
      at += p.attributes[k]!.array.length;
    }
    return { ...a, array };
  });
  const corners = all.reduce((n, p) => n + p.index!.length, 0);
  const index = points > 65535 ? new Uint32Array(corners) : new Uint16Array(corners);
  let [at, base] = [0, 0];
  all.forEach((p, i) => {
    for (const v of p.index!) index[at++] = v + base;
    base += counts[i]!;
  });
  return { attributes, index, box: null, sphere: roundOf(attributes[0]!.array as Float32Array) };
}

function roundOf(pos: Float32Array): number[] {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) {
    const v = pos[i]!;
    const a = i % 3;
    if (v < lo[a]!) lo[a] = v;
    if (v > hi[a]!) hi[a] = v;
  }
  const r = Math.hypot(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!) / 2;
  return [...lo.map((v, a) => (v + hi[a]!) / 2), r];
}

/** Colours of the map: by what lies there, and by what the land is like. */
const MAPPED = [
  0, 0xfff3df, 0xead9bd, 0xf2dcb4, 0xe6d5b8, 0xc79a6b, 0xa9b65c, 0xe2cfa9, 0xb7a596, 0x4e9ea0,
] as const;
const LANDS: Partial<Record<number, number>> = {
  [Land.Park]: 0x9fb050,
  [Land.Wood]: 0x7f9145,
  [Land.Scrub]: 0xb0ab58,
  [Land.Field]: 0xd9c070,
  [Land.Meadow]: 0xb9b862,
  [Land.Pitch]: 0x8fb05a,
  [Land.Orchard]: 0xa9b25a,
  [Land.Graves]: 0xa8ad6c,
  [Land.Vines]: 0xb59f5c,
  [Land.Sand]: 0xeed9a8,
};
const PLOT = 0xd5c49c;
const ROOF = 0xc98d70;
const EAVES = 0x8f5f57;

function chart(tile: Tile, laid: Uint8Array): Uint8ClampedArray<ArrayBuffer> {
  const busy = crowded(tile, laid);
  const out = new Uint8ClampedArray(PLAN * PLAN * 4);
  const per = LAID / PLAN;
  for (let j = 0; j < PLAN; j++) {
    for (let i = 0; i < PLAN; i++) {
      const at = Math.floor((j + 0.5) * per) * LAID + Math.floor((i + 0.5) * per);
      const v = busy[at]!;
      let c: number;
      if (v === TAKEN) {
        // Houses throw a thin line of shade to the south-east.
        const beside =
          busy[Math.min(busy.length - 1, at + 3)] !== TAKEN ||
          busy[Math.min(busy.length - 1, at + 3 * LAID)] !== TAKEN;
        c = beside ? EAVES : ROOF;
      } else if (v) c = MAPPED[v]!;
      else {
        const land =
          tile.land[Math.floor(((j + 0.5) * per) / 8) * LAND_ROW + Math.floor(((i + 0.5) * per) / 8)]!;
        c = LANDS[land] ?? PLOT;
      }
      const o = (j * PLAN + i) * 4;
      out[o] = c >> 16;
      out[o + 1] = (c >> 8) & 255;
      out[o + 2] = c & 255;
      out[o + 3] = 255;
    }
  }
  return out;
}

/** Walks along the middle of pavements and squares. */
export const inArea = (tx: number, tz: number): boolean =>
  tx >= 0 && tz >= 0 && tx < (AREA.x1 - AREA.x0) / TILE && tz < (AREA.z1 - AREA.z0) / TILE;
