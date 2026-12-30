/** The city round about: squares are fetched, built and put up as one gets near, and cleared away behind. */
import {
  BackSide,
  type BufferAttribute,
  BufferGeometry,
  DataTexture,
  DoubleSide,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  type Material,
  Mesh,
  MeshBasicMaterial,
  type MeshLambertMaterial,
  Sphere,
  SRGBColorSpace,
} from 'three';
import type { TierSpec } from '../game/quality';
import { type Bare, dress } from '../render/bake';
import { facadeMaterial } from '../render/city/facade';
import { leafMaterial, treeLevels, type Trees } from '../render/foliage';
import { createFountains } from '../render/fountains';
import { handOver } from '../render/lod';
import { surfaceMaterial } from '../render/materials';
import { type Lot, lotOf } from '../render/parcel';
import { TREE_KINDS, type TreeKind } from '../world/scatter';
import { Foundry } from './casts';
import type { Crew } from './crew';
import { Crowd } from './crowd';
import type { Distance } from './distance';
import { AREA, Lay, SHEET, TILE, TILES_X, TILES_Z } from './lie';
import { smallModels } from './models';
import { CARS, parkedCar } from './parked';
import type { Batch } from './plant';
import { Land } from './tile';
import { Reader, unpack } from './read';
import { lengthOn } from './turf';
import { waterMaterial } from './water';
import { type Body, CELLS, COARSE, FINE, inArea, PLAN, type Skin } from './work';

/** For awnings, roofs over platforms and all else that is but one sheet thick: they are seen from below as well. */
const BOTH = { side: DoubleSide, shadowSide: BackSide } as const;
import { FOLDER } from './where';
import type { SkopjeWorld } from './world';

export interface Square {
  id: number;
  tx: number;
  tz: number;
  x: number;
  z: number;
  body: Part | null;
  skin: Part | null;
  plants: readonly Batch[];
  /** A piece of the map, once it has been asked for. */
  plan: HTMLCanvasElement | Uint8ClampedArray<ArrayBuffer> | null;
  busy: { body: boolean; skin: boolean };
  /** How often it could not be built. */
  failed: number;
  changed: number;
}

/** Everything that was put up at once. */
interface Part {
  group: Group;
  /** Whether the graphics card has all of it, so that it can be seen. */
  up: boolean;
  ground: Mesh;
  paint: DataTexture;
  /** What only shows from close by, in small squares: each with its number, its middle, and whether it is walls. */
  cells: { mesh: Mesh; i: number; x: number; z: number; walls: boolean }[];
  /** Large meshes that are drawn in small squares from close by. */
  masses: Mass[];
}

/**
 * A mesh as large as the square: whole from afar, for then it is all in view or none of it, and from close by as one
 * for each small square, so that nothing is drawn of what is behind one's back. All of them share their numbers.
 */
interface Mass {
  whole: Mesh;
  /** All corners, and how many there are without what is too small to be seen from afar. */
  all: number;
  large: number;
  /** Each with the number of its small square, and whether walls with real windows take its place. */
  lots: { mesh: Mesh; i: number; x: number; z: number; walls: boolean }[];
}

/** From colours as they are on a screen to amounts of light. */
const FLAT = Float32Array.from({ length: 256 }, (_, i) =>
  i < 11 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4,
);
const LOW: readonly TreeKind[] = ['bush', 'vine', 'oleander'];
/** Metres past where it is wanted at which a square is cleared away. */
const LINGER = 220;
/** Added to the number of a square for the statues that come with its skin. */
const SKINS = 1e6;
/** Fetched files kept for when one comes back. */
const SHEETS = 48;

/** Bytes handed to the graphics card in one frame. A square has up to twenty million, too many for one. */
const LOAD = 2.5e6;
/** Something on its way there: a list of numbers, or what to do once all before it have arrived. */
type Freight = { part: Part; goods: BufferAttribute | (() => void) };
/** Nothing is drawn with it, but whatever is meant to be is sent over. */
const UNSEEN = new MeshBasicMaterial({ visible: false });
const NOWHERE = new Sphere();

/** Metres from a place to the edge of a square, 0 inside it. */
const away = (s: { x: number; z: number }, x: number, z: number): number =>
  Math.hypot(Math.max(0, Math.abs(s.x - x) - TILE / 2), Math.max(0, Math.abs(s.z - z) - TILE / 2));

/** The middle of a small square. */
const middle = (s: Square, i: number): { x: number; z: number } => {
  const at = (n: number): number => ((n + 0.5) / CELLS - 0.5) * TILE;
  return { x: s.x + at(i % CELLS), z: s.z + at(Math.floor(i / CELLS)) };
};

export class City {
  readonly group = new Group();
  readonly squares = new Map<number, Square>();
  readonly crowd = new Crowd();
  private readonly foundry = new Foundry(this.crowd);
  private casting = 0;
  /** Goes up whenever a square comes or goes. */
  version = 0;
  private near = 220;
  private far = 1100;
  private shade = 190;
  /** From how far on what is smaller than a dot is left out. */
  private plain = 300;
  /** And from how far on squares are drawn whole. */
  private whole = 260;
  /** From how far balconies, garden walls and wires are drawn. */
  private fine = 180;
  private readonly sheets = new Map<string, Promise<Uint8Array[]>>();
  /** What has been built, and waits for its turn to be put up. */
  private readonly due: (() => void)[] = [];
  /** What is on its way to the graphics card, and what goes there with the next picture. */
  private freight: Freight[] = [];
  private readonly van = new Group();
  /** Left behind, to be cleared away one at a time. */
  private readonly gone: { square: Square; which: 'body' | 'skin' }[] = [];
  private running = 0;
  private readonly eye = { x: Infinity, z: Infinity };
  private wanted: { square: Square; task: 'body' | 'skin'; first: number }[] = [];
  private readonly paints = {
    panes: facadeMaterial(),
    solid: surfaceMaterial({ mottle: 0.05, roofs: true, gloss: 'glass', ...BOTH }),
    decks: surfaceMaterial({ mottle: 0.05, roofs: true, gloss: 'glass', packed: 'deck', ...BOTH }),
    paved: surfaceMaterial({
      mottle: 0.05,
      snow: 0.45,
      sheen: true,
      packed: 'street',
      pavers: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    }),
    painted: surfaceMaterial({
      mottle: 0.05,
      snow: 0.45,
      packed: 'paint',
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    }),
    water: waterMaterial(),
  };
  /** Grounds that are free to be painted anew. */
  private readonly grounds: MeshLambertMaterial[] = [];

  constructor(
    private readonly world: SkopjeWorld,
    private readonly crew: Crew,
    private readonly distance: Distance,
    trees: Trees,
  ) {
    this.group.matrixAutoUpdate = false;
    this.group.add(this.crowd.group, this.van);
    const leaf = leafMaterial();
    for (const [kind, models] of Object.entries(trees) as [TreeKind, readonly Bare[]][]) {
      this.crowd.define(kind, treeLevels(models, leaf), true);
    }
    const plain = surfaceMaterial({ mottle: 0.05, ...BOTH });
    for (const [kind, models] of Object.entries(smallModels()) as [
      keyof ReturnType<typeof smallModels>,
      readonly BufferGeometry[],
    ][]) {
      this.crowd.define(
        kind,
        models.map((geometry, i) => ({ models: [{ geometry, material: plain }], casts: i === 0 })),
        false,
      );
    }
    const lacquer = surfaceMaterial({ mottle: 0.03, gloss: 'paint', ...BOTH });
    const trim = surfaceMaterial({ mottle: 0.03, gloss: 'glass', ...BOTH });
    for (const kind of CARS) {
      const levels = [true, false].map((fine) => parkedCar(kind, fine));
      this.crowd.define(
        kind,
        levels.map(({ paint, rest }, i) => ({
          models: [
            { geometry: paint, material: lacquer },
            { geometry: rest, material: trim, plain: true },
          ],
          casts: i === 0,
        })),
        true,
      );
    }
  }

  setTier(t: TierSpec): void {
    this.near = t.reach < 100 ? 110 : t.reach < 250 ? 200 : 330;
    this.far = t.horizon * 0.72;
    this.shade = t.shadowDistance;
    this.whole = Math.max(260, this.near);
    this.plain = Math.max(180, t.simple * 0.75);
    this.fine = this.near * 0.85;
    const { crowd } = this;
    this.foundry.setTier(t);
    for (const kind of TREE_KINDS) {
      const k = LOW.includes(kind) ? 0.6 : 1;
      crowd.setLimits(
        kind,
        [...t.trees.map((d) => d * k), t.horizon * (k < 1 ? 0.3 : 0.8)],
        t.treeShadows,
        t.forest,
      );
    }
    const { propDistance: fine, reach, smallShadows: s } = t;
    crowd.setLimits('lamp', [fine, reach * 1.5], s);
    for (const kind of ['mast', 'arm', 'twin', 'sign'] as const)
      crowd.setLimits(kind, [fine, reach * 2.4], s);
    crowd.setLimits('post', [fine, reach * 1.8], s);
    crowd.setLimits('pole', [fine, reach * 1.8], s);
    crowd.setLimits('container', [fine * 0.6, reach * 0.8], s);
    for (const kind of CARS) crowd.setLimits(kind, [fine * 0.7, reach * 1.1], s);
    crowd.setLimits('bench', [fine * 0.5, reach * 0.6], s);
    crowd.setLimits('stop', [reach], s);
    for (const kind of ['tap', 'bollard', 'greenpost', 'bin'] as const) crowd.setLimits(kind, [fine], s);
    this.eye.x = Infinity;
  }

  // --- Which squares there have to be --------------------------------------------------------

  private square(tx: number, tz: number): Square {
    const id = tz * TILES_X + tx;
    let s = this.squares.get(id);
    if (!s) {
      s = {
        id,
        tx,
        tz,
        x: AREA.x0 + (tx + 0.5) * TILE,
        z: AREA.z0 + (tz + 0.5) * TILE,
        body: null,
        skin: null,
        plants: [],
        plan: null,
        busy: { body: false, skin: false },
        failed: 0,
        changed: 0,
      };
      this.squares.set(id, s);
    }
    return s;
  }

  /** Takes stock of what is missing about a place, and of what no longer has to be there. */
  private survey(x: number, z: number): void {
    const { far, near } = this;
    this.wanted = [];
    const reach = Math.ceil(far / TILE) + 1;
    const [cx, cz] = [Math.floor((x - AREA.x0) / TILE), Math.floor((z - AREA.z0) / TILE)];
    for (let tz = Math.max(0, cz - reach); tz <= Math.min(TILES_Z - 1, cz + reach); tz++) {
      for (let tx = Math.max(0, cx - reach); tx <= Math.min(TILES_X - 1, cx + reach); tx++) {
        if (!inArea(tx, tz)) continue;
        const spot = { x: AREA.x0 + (tx + 0.5) * TILE, z: AREA.z0 + (tz + 0.5) * TILE };
        const d = away(spot, x, z);
        if (d > far) continue;
        const s = this.square(tx, tz);
        if (s.failed > 3) continue;
        if (!s.body && !s.busy.body) this.wanted.push({ square: s, task: 'body', first: d });
        // The ground under one's wheels comes before all else.
        if (d < near && !s.skin && !s.busy.skin)
          this.wanted.push({ square: s, task: 'skin', first: d < 40 ? d - 50 : d + 60 });
      }
    }
    this.wanted.sort((a, b) => a.first - b.first);
    for (const s of this.squares.values()) {
      const d = away(s, x, z);
      if (s.skin && d > near + LINGER) this.leave(s, 'skin');
      if (s.body && d > far + LINGER) this.leave(s, 'body');
      if (!s.body && !s.skin && !s.busy.body && !s.busy.skin && d > far + LINGER) this.squares.delete(s.id);
    }
  }

  /** Whether nothing is on its way. */
  get idle(): boolean {
    return !this.running && !this.due.length && !this.wanted.length && !this.freight.length;
  }

  /** Whether everything stands within so many metres of a place. */
  stands(x: number, z: number, reach: number, skin = Math.min(reach, 60)): boolean {
    const [cx, cz] = [Math.floor((x - AREA.x0) / TILE), Math.floor((z - AREA.z0) / TILE)];
    const n = Math.ceil(reach / TILE);
    for (let tz = cz - n; tz <= cz + n; tz++) {
      for (let tx = cx - n; tx <= cx + n; tx++) {
        if (!inArea(tx, tz)) continue;
        const d = away({ x: AREA.x0 + (tx + 0.5) * TILE, z: AREA.z0 + (tz + 0.5) * TILE }, x, z);
        const s = this.squares.get(tz * TILES_X + tx);
        if (s && s.failed > 3) continue;
        if (d < reach && !s?.body?.up) return false;
        if (d < skin && !s?.skin?.up) return false;
      }
    }
    return true;
  }

  /**
   * Sees to whatever is missing about a place. Once there are pictures to be drawn it does so a little at a
   * time; before that, so many squares at once.
   */
  update(x: number, z: number, most = 0): void {
    if (Math.hypot(x - this.eye.x, z - this.eye.z) > 24) {
      Object.assign(this.eye, { x, z });
      this.survey(x, z);
      for (const s of this.squares.values()) this.dim(s);
    }
    if (most) for (let i = 0; i < most && this.due.length; i++) this.due.shift()!();
    else if (this.freight.length < 60 && this.due.length) this.due.shift()!();
    else this.tidy();
    // With nothing there yet to stand on it is dark, and nobody minds a long frame.
    this.send(most ? Infinity : this.stands(x, z, 60, 40) ? LOAD : LOAD * 10);
    this.cast();
    while (this.wanted.length && this.crew.free > 0 && this.due.length < 6) {
      const { square, task } = this.wanted.shift()!;
      void this.begin(square, task);
      if (this.crew.alone) break;
    }
  }

  /** Sends over so many bytes with the next picture. What was sent with the last one has arrived. */
  private send(most: number): void {
    const { van } = this;
    van.clear();
    let bytes = 0;
    let n = 0;
    for (; n < this.freight.length && bytes < most; n++) {
      const { goods } = this.freight[n]!;
      if (typeof goods === 'function') {
        // Nothing can be shown in the very picture that brings the last of it.
        if (van.children.length && most < Infinity) break;
        goods();
      } else if (goods.array) {
        const geometry = new BufferGeometry().setAttribute('position', goods);
        geometry.boundingSphere = NOWHERE;
        const mesh = new Mesh(geometry, UNSEEN);
        mesh.frustumCulled = mesh.matrixAutoUpdate = false;
        if (most < Infinity) van.add(mesh);
        bytes += goods.array.byteLength;
      }
    }
    this.freight.splice(0, n);
  }

  /** Sends over whatever stands already but has not been in view, or it would all go when one turns round. */
  forward(): void {
    for (const s of this.squares.values()) for (const part of [s.body, s.skin]) if (part) this.pack(part);
  }

  private pack(part: Part): void {
    // Some of them share theirs.
    const all = new Set(
      part.group.children.flatMap((o) => Object.values((o as Mesh).geometry.attributes) as BufferAttribute[]),
    );
    for (const goods of all) this.freight.push({ part, goods });
  }

  /** Has a part sent to the graphics card and then shown. */
  private dispatch(part: Part, show: () => void): void {
    part.group.visible = false;
    this.pack(part);
    this.freight.push({
      part,
      goods: () => {
        part.up = part.group.visible = true;
        show();
      },
    });
  }

  private leave(square: Square, which: 'body' | 'skin'): void {
    if (!this.gone.some((g) => g.square === square && g.which === which)) this.gone.push({ square, which });
  }

  /** Clears away one of those left behind, unless somebody has come back to it. */
  private tidy(): void {
    const next = this.gone.shift();
    if (!next) return;
    const { square: s, which } = next;
    const reach = which === 'body' ? this.far : this.near;
    if (s[which] && away(s, this.eye.x, this.eye.z) > reach + LINGER) this.clear(s, which);
  }

  /** Has the next statues modelled. Houses come first. */
  private cast(): void {
    while (this.crew.free > (this.wanted.length ? 2 : 0) && this.casting < (this.wanted.length ? 1 : 4)) {
      const mould = this.foundry.next(this.eye.x, this.eye.z);
      if (!mould) break;
      this.casting++;
      this.crew
        .ask('cast', () => Promise.resolve(mould))
        .then((levels) => this.due.push(() => this.foundry.arrive(mould, levels)))
        .catch((error: unknown) => console.warn(`${mould.name} is not to be had:`, error))
        .finally(() => this.casting--);
      if (this.crew.alone) break;
    }
  }

  /** Lets only what is close by cast a shadow. */
  private dim(s: Square): void {
    const { x, z } = this.eye;
    const far = away(s, x, z);
    const half = TILE / CELLS / 2;
    const off = (c: { x: number; z: number }): number =>
      Math.hypot(Math.max(0, Math.abs(c.x - x) - half), Math.max(0, Math.abs(c.z - z) - half));
    for (const part of [s.body, s.skin])
      for (const m of part?.masses ?? []) {
        // What lies flat on the ground throws no shadow.
        const casts = part === s.body;
        m.whole.visible = far >= this.whole;
        m.whole.castShadow = casts && far < this.shade;
        m.whole.geometry.setDrawRange(0, far > this.plain ? m.large : m.all);
        for (const c of m.lots) c.mesh.castShadow = casts && off(c) < this.shade;
      }
    for (const c of s.skin?.cells ?? []) {
      const d = off(c);
      c.mesh.visible = d < this.fine;
      // Walls take the place of others that would.
      c.mesh.castShadow = d < (c.walls ? this.shade : Math.min(this.shade, this.fine * 0.5));
    }
    this.swap(s);
  }

  /** Takes away the plain walls of houses wherever those with real windows are to be seen. */
  private swap(s: Square): void {
    const near = new Set(
      (s.skin?.up ? s.skin.cells : []).filter((c) => c.walls && c.mesh.visible).map((c) => c.i),
    );
    for (const { whole, lots } of [s.body, s.skin].flatMap((part) => part?.masses ?? []))
      for (const c of lots) c.mesh.visible = !whole.visible && !(c.walls && near.has(c.i));
  }

  private async begin(s: Square, task: 'body' | 'skin'): Promise<void> {
    s.busy[task] = true;
    this.running++;
    const { tx, tz } = s;
    try {
      const made = await this.crew.ask(task, async () => ({ tx, tz, bytes: await this.bytes(tx, tz) }));
      this.due.push(() => {
        s.busy[task] = false;
        // It may have been left behind meanwhile.
        if (away(s, this.eye.x, this.eye.z) > (task === 'body' ? this.far : this.near) + LINGER) return;
        if (task === 'body') this.raise(s, made as Body);
        else this.pave(s, made as Skin);
        this.version++;
      });
    } catch (error) {
      console.warn(`Square ${tx},${tz} is not to be had:`, error);
      s.busy[task] = false;
      s.failed++;
      this.eye.x = Infinity;
    } finally {
      this.running--;
    }
  }

  private async bytes(tx: number, tz: number): Promise<Uint8Array> {
    const n = SHEET / TILE;
    const name = `${Math.floor(tx / n)}-${Math.floor(tz / n)}`;
    let sheet = this.sheets.get(name);
    if (sheet) this.sheets.delete(name);
    else {
      sheet = (async () => {
        const answer = await fetch(`${import.meta.env.BASE_URL}${FOLDER}${name}.sk`);
        if (!answer.ok) throw new Error(`${answer.status} for ${name}`);
        const r = new Reader(await unpack(await answer.arrayBuffer()));
        return Array.from({ length: n * n }, () => r.raw(r.vu()).slice());
      })();
      sheet.catch(() => this.sheets.delete(name));
    }
    this.sheets.set(name, sheet);
    if (this.sheets.size > SHEETS) this.sheets.delete(this.sheets.keys().next().value!);
    return (await sheet)[(tz % n) * n + (tx % n)]!;
  }

  // --- Putting up and clearing away ----------------------------------------------------------

  private mesh(part: Group, bare: Bare | null, material: Material, order = 0): Mesh | null {
    if (!bare) return null;
    const mesh = new Mesh(handOver(dress(bare)), material);
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.renderOrder = order;
    part.add(mesh);
    return mesh;
  }

  /** `lots` has one for each small square, and then another for each; with `walls` those are the ones that go. */
  private mass(
    s: Square,
    part: Group,
    bare: Bare | null,
    material: Material,
    lots: readonly Lot[] = [],
    large = Infinity,
    walls = false,
    order = 0,
  ): Mass | null {
    const whole = this.mesh(part, bare, material, order);
    if (!whole) return null;
    const all = whole.geometry.index!.count;
    return {
      whole,
      all,
      large: Math.min(all, large),
      lots: lots.flatMap((lot, n) => {
        if (!lot.count) return [];
        const geometry = lotOf(whole.geometry, lot);
        const mesh = new Mesh(geometry, material);
        mesh.receiveShadow = true;
        mesh.matrixAutoUpdate = false;
        mesh.renderOrder = order;
        part.add(mesh);
        const i = n % (CELLS * CELLS);
        return [{ mesh, i, ...middle(s, i), walls: walls && n >= CELLS * CELLS }];
      }),
    };
  }

  private ground(
    part: Group,
    bare: Bare,
    dots: Uint8Array,
    size: number,
  ): { ground: Mesh; paint: DataTexture } {
    const paint = new DataTexture(dots as Uint8Array<ArrayBuffer>, size, size);
    paint.colorSpace = SRGBColorSpace;
    paint.generateMipmaps = true;
    paint.magFilter = LinearFilter;
    paint.minFilter = LinearMipmapLinearFilter;
    paint.anisotropy = 4;
    paint.needsUpdate = true;
    const material =
      this.grounds.pop() ??
      surfaceMaterial({ mottle: 0.09, vertexColors: false, map: paint, grain: 'ground', drifts: 'town' });
    material.map = paint;
    return { ground: this.mesh(part, bare, material)!, paint };
  }

  private raise(s: Square, b: Body): void {
    const group = still(new Group());
    const { ground, paint } = this.ground(group, b.ground, b.paint, COARSE);
    const { panes, solid, decks } = this.paints;
    const masses = [
      this.mass(s, group, b.panes, panes, b.lots, Infinity, true),
      this.mass(s, group, b.solid, solid, b.sorted.solid?.lots, b.sorted.solid?.small),
      this.mass(s, group, b.decks, decks, b.sorted.decks?.lots, b.sorted.decks?.small),
    ].filter((m) => m !== null);
    this.mesh(group, b.water, this.paints.water);
    for (const w of b.springs) for (const m of createFountains(w)) group.add(m);
    ground.visible = !s.skin?.up;
    s.body = { group, up: false, ground, paint, masses, cells: [] };
    s.plants = b.plants;
    s.plan = b.plan;
    this.group.add(group);
    this.foundry.expect(b.casts);
    this.crowd.put(s.id, [...b.plants, ...b.casts]);
    this.world.settle(s.id, b.hard, b.plants);
    this.dispatch(s.body, () => this.distance.show(s.id, true));
    this.dim(s);
  }

  private pave(s: Square, k: Skin): void {
    const group = still(new Group());
    const { ground, paint } = this.ground(group, k.ground, k.paint, FINE);
    const { paved, painted } = this.paints;
    const masses = [
      this.mass(s, group, k.paved, paved, k.sorted.paved, Infinity, false, 1),
      this.mass(s, group, k.painted, painted, k.sorted.painted, Infinity, false, 2),
      this.mass(s, group, k.marks, painted, k.sorted.marks, Infinity, false, 2),
    ].filter((m) => m !== null);
    const cells = [k.trim, k.walls].flatMap((parts, walls) =>
      parts.flatMap((bare, i) => {
        const mesh = this.mesh(group, bare, walls ? this.paints.panes : this.paints.solid);
        return mesh ? [{ mesh, i, ...middle(s, i), walls: walls > 0 }] : [];
      }),
    );
    s.skin = { group, up: false, ground, paint, masses, cells };
    this.foundry.expect(k.casts);
    this.crowd.put(s.id + SKINS, k.casts);
    this.group.add(group);
    this.world.lay(s.id, k, k.hard);
    this.dispatch(s.skin, () => {
      if (s.body) s.body.ground.visible = false;
      this.swap(s);
      this.distance.show(s.id, true);
    });
    this.dim(s);
  }

  private clear(s: Square, which: 'body' | 'skin'): void {
    const part = s[which]!;
    s[which] = null;
    this.freight = this.freight.filter((f) => f.part !== part);
    this.version++;
    this.group.remove(part.group);
    for (const o of part.group.children) (o as Mesh).geometry.dispose();
    part.paint.dispose();
    this.grounds.push(part.ground.material as MeshLambertMaterial);
    if (which === 'skin') {
      this.world.lift(s.id);
      this.crowd.drop(s.id + SKINS);
      if (s.body) s.body.ground.visible = true;
      this.swap(s);
    } else {
      this.world.unsettle(s.id);
      this.crowd.drop(s.id);
      s.plants = [];
      s.plan = null;
    }
    if (!s.body && !s.skin) this.distance.show(s.id, false);
  }

  /** The colour of the ground where grass grows, and how long it is there; nothing where none does. */
  green(x: number, z: number, out: [number, number, number]): number | null {
    const [tx, tz] = [Math.floor((x - AREA.x0) / TILE), Math.floor((z - AREA.z0) / TILE)];
    const s = this.squares.get(tz * TILES_X + tx);
    if (!s?.skin) return null;
    const on = this.world.layAt(x, z);
    if (on !== Lay.None && on !== Lay.Verge) return null;
    const { data, width } = s.skin.paint.image as { data: Uint8Array; width: number };
    const i = Math.floor(((x - AREA.x0) / TILE - tx) * width);
    const j = Math.floor(((z - AREA.z0) / TILE - tz) * width);
    const [r, g, b] = [0, 1, 2].map((k) => FLAT[data[(j * width + i) * 4 + k]!]!) as [number, number, number];
    // As `naturalGreen` in the shaders has it, so that blades and ground are of one colour.
    const l = r * 0.2126 + g * 0.7152 + b * 0.0722;
    const land = this.world.landAt(x, z);
    // Dry grass on open land is as good as green; elsewhere what is not green is earth.
    const wild = land === Land.Field || land === Land.Meadow || land === Land.Scrub;
    if ((g - b) / Math.max(g, 0.01) < (wild ? 0.2 : 0.36) || g < r * (wild ? 0.7 : 0.8)) return null;
    [r, g, b].forEach((v, k) => (out[k] = (l + (v - l) * 0.72) * [0.74, 0.72, 0.64][k]!));
    // Where a bridge lies this low over it, it would grow through the road.
    const h = this.world.lie.height(x, z);
    const deck = this.world.decks.over(x, h + 0.6, z);
    if (deck && deck.y > h - 0.2) return null;
    return on === Lay.Verge ? 0.1 : lengthOn(land);
  }

  /** A square of the map, if there is one. */
  sheet(id: number): HTMLCanvasElement | null {
    const s = this.squares.get(id);
    if (!s?.plan) return null;
    if (!(s.plan instanceof HTMLCanvasElement)) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = PLAN;
      canvas.getContext('2d')!.putImageData(new ImageData(s.plan, PLAN, PLAN), 0, 0);
      s.plan = canvas;
    }
    return s.plan;
  }
}

function still(g: Group): Group {
  g.matrixAutoUpdate = false;
  g.updateMatrixWorld = () => undefined;
  return g;
}
