/** Everything that stands still: lamps, poles, wires, parasols, benches, stalls, arches, flags. */
import {
  BackSide,
  type BufferGeometry,
  DoubleSide,
  type Group,
  type Material,
  Matrix4,
  type PerspectiveCamera,
  Quaternion,
  Vector3,
} from 'three';
import { clamp, hash2, lerp, noise2, Rng } from '../../core/math';
import {
  type Bale,
  type Bench,
  type Lamp,
  type Parasol,
  type Pole,
  type RoadSign,
  TALL_LAMP,
} from '../../world/scatter';
import type { Stall } from '../../world/dressing';
import type { ThingKind } from '../../world/things';
import type { World } from '../../world/world';
import type { Parked } from '../../skopje/parked';
import { bar, ellipsoid, lathe, lens, roundBox, sheet, steps, torus, unit3 } from '../curves';
import { bake, type Baked } from '../bake';
import {
  blend,
  ChunkedBuilder,
  frame,
  gathered,
  GeoBuilder,
  type P3,
  type Part,
  type Rgb,
  rgb,
  shade,
  type Share,
} from '../geo';
import { type Copy, InstanceField, type Stock } from '../field';
import { DetailGroup } from '../lod';
import { surfaceMaterial } from '../materials';
import { BLOOMS, LEAF, STONE, TERRACOTTA } from '../town/palette';
import { boulderGeometry } from './country';
import { createFestoons } from './festoons';
import { createLaundry } from './hangings';
import { scooterGeometry } from './scooter';

const IRON = rgb(0x5b5460);
const WOOD = rgb(0xa9764e);
const UP: P3 = [0, 1, 0];
const SIZE = 64;

interface Pair {
  /** Drawn at any distance. */
  lasting: ChunkedBuilder;
  /** Drawn until it would be too small to matter. */
  solid: ChunkedBuilder;
  /** Drawn nearby only. */
  fine: ChunkedBuilder;
}

const nothing = (share?: Share): Pair => ({
  lasting: new ChunkedBuilder(SIZE, share),
  solid: new ChunkedBuilder(SIZE, share),
  fine: new ChunkedBuilder(SIZE, share),
});

/** Furnishes the streets in some squares of the map, or in all of them. */
export function layStreets(world: World, part?: Part): Baked {
  const { scatter, dressing } = world;
  const out = nothing(part && { ...part, size: SIZE });
  lamps(scatter.lamps, out);
  poles(scatter.poles, out);
  parasols(scatter.parasols, out);
  benches(scatter.benches, out);
  bales(scatter.bales, out);
  signPosts(scatter.signs, out);
  stalls(dressing.stalls, out);
  arches(world, out);
  bunting(world, out);
  manholes(world, out);
  stoneWalls(world, out);
  return bake([
    { chunks: out.lasting, range: 'full', casts: true, mottle: 0.06, cell: 0.4 },
    { chunks: out.solid, range: 'mid', casts: true, mottle: 0.06 },
    { chunks: out.fine, range: 'near', casts: false, mottle: 0.06 },
  ]);
}

export class StreetFurniture {
  readonly group: Group;
  private readonly detail = new DetailGroup(80, 220, 400);
  private readonly cars = new InstanceField();
  private readonly pots = new InstanceField();

  /** The bodies and the works of the scooters. */
  private readonly rides: Stock[] = [];
  /** Which model each planter is, and which of its kind. */
  private readonly tubs: { stock: Stock; k: number }[] = [];
  private readonly loose = surfaceMaterial({ mottle: 0.06, grain: null });

  constructor(
    private readonly world: World,
    nearCar: Parked,
    farCar: Parked,
  ) {
    // Few, and the only ones that ask what stands around them, which only the finished world can say.
    this.detail.addLayers([
      { chunks: createLaundry(world), range: 'mid', casts: true, mottle: 0.04 },
      { chunks: createFestoons(world), range: 'mid', casts: false, mottle: 0.04 },
    ]);

    const place = (x: number, y: number, z: number, yaw: number, pitch = 0, k = 1): Matrix4 => {
      const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -yaw);
      if (pitch) q.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), pitch));
      return new Matrix4().compose(new Vector3(x, y, z), q, new Vector3(k, k, k));
    };
    const material = surfaceMaterial({ mottle: 0.03 });
    const lacquer = surfaceMaterial({ mottle: 0.03, gloss: 'paint', side: DoubleSide, shadowSide: BackSide });
    const fitted = surfaceMaterial({ mottle: 0.03, gloss: 'glass', side: DoubleSide, shadowSide: BackSide });
    const spread = (
      field: InstanceField,
      copies: readonly Copy[],
      near: BufferGeometry,
      far: BufferGeometry,
      m: Material,
    ): Stock =>
      field.add(copies, [
        { models: [{ geometry: near, material: m }], casts: true },
        { models: [{ geometry: far, material: m }], casts: true },
      ]);
    const { scooters, planters, boulders } = world.dressing;
    const parked = world.scatter.cars.map((c) => ({
      matrix: place(c.x, c.y, c.z, c.yaw, c.pitch),
      color: c.color,
    }));
    spread(this.cars, parked, nearCar.paint, farCar.paint, lacquer);
    spread(
      this.cars,
      parked.map(({ matrix }) => ({ matrix })),
      nearCar.rest,
      farCar.rest,
      fitted,
    );
    const rides = scooters.map((c) => ({ matrix: place(c.x, c.y, c.z, c.yaw), color: c.color }));
    const near = scooterGeometry(0.72);
    const far = scooterGeometry(0.28);
    this.rides.push(
      spread(this.cars, rides, near.paint, far.paint, material),
      spread(
        this.cars,
        rides.map(({ matrix }) => ({ matrix })),
        near.trim,
        far.trim,
        material,
      ),
    );
    for (let kind = 0; kind < 3; kind++) {
      const mine = planters.filter((p) => p.seed % 3 === kind);
      const stock = spread(
        this.pots,
        mine.map((p) => ({ matrix: place(p.x, p.y, p.z, p.seed) })),
        planterGeometry(kind, 1),
        planterGeometry(kind, 0.4),
        material,
      );
      for (const [k, p] of mine.entries()) this.tubs[planters.indexOf(p)] = { stock, k };
      const rocks = boulders.filter((b) => b.shape === kind);
      const rough = surfaceMaterial({ mottle: 0.12, grain: 'rock' });
      spread(
        this.pots,
        rocks.map((b) => ({
          matrix: place(b.x, b.y - b.r * 0.12, b.z, b.rot, 0, b.r),
          color: [0xffffff, 0xf3e4d4, 0xe6dbe0][Math.floor(b.tint * 3)]!,
        })),
        boulderGeometry(kind, 2),
        boulderGeometry(kind, 1),
        rough,
      );
    }
    this.group = this.detail.group;
    this.group.add(this.cars.group, this.pots.group);
  }

  /** Puts up what `layStreets` has made. */
  add(layers: Baked): void {
    this.detail.add(layers);
  }

  /** Takes something from where it stands, and returns it standing at the origin. */
  take(kind: ThingKind, i: number): Group | null {
    const { scatter, dressing } = this.world;
    if (kind === 'scooter') {
      const [body, works] = this.rides.map((s) => s.take(i));
      return body!.add(works!);
    }
    if (kind === 'planter') {
      const { stock, k } = this.tubs[i]!;
      return stock.take(k);
    }
    this.detail.take(`${kind}:${i}`);
    const out = nothing();
    const one = <T extends { x: number; y: number; z: number }>(
      list: readonly T[],
      build: (list: readonly T[], out: Pair) => void,
    ): Group => {
      const it = list[i]!;
      build([it], out);
      return gathered([out.solid, out.fine], it, this.loose);
    };
    switch (kind) {
      case 'lamp':
        return one(scatter.lamps, lamps);
      case 'pole':
        // The wires on both sides come down with it.
        this.detail.take(`wire:${i}`);
        this.detail.take(`wire:${i - 1}`);
        return one(scatter.poles, poles);
      case 'parasol':
        return one(scatter.parasols, parasols);
      case 'bench':
        return one(scatter.benches, benches);
      case 'bale':
        return one(scatter.bales, bales);
      case 'sign':
        return one(scatter.signs, signPosts);
      case 'stall':
        return one(dressing.stalls, stalls);
      default:
        return null;
    }
  }

  /** Puts back all that was taken. */
  restore(): void {
    this.detail.restore();
    this.cars.restore();
    this.pots.restore();
  }

  /** Metres to which fine detail shows, and to which anything small is drawn at all. */
  setDistances(detail: number, reach: number, simple: number, shadows: number): void {
    this.detail.set(detail, reach, simple, shadows);
    this.cars.setLimits([detail * 0.4, reach], shadows);
    this.pots.setLimits([detail, reach], shadows);
  }

  update(camera: PerspectiveCamera): void {
    const { x, z } = camera.position;
    this.detail.update(x, z);
    this.cars.update(camera);
    this.pots.update(camera);
  }
}

/** Swan-neck street lamps on fluted bases. */
function lamps(list: readonly Lamp[], out: Pair): void {
  for (const [i, l] of list.entries()) {
    if (!out.solid.keeps(l.x, l.z)) continue;
    const g = out.solid.for(l.x, l.z);
    const f = out.fine.for(l.x, l.z);
    g.mark(`lamp:${i}`);
    f.mark(`lamp:${i}`);
    g.at = f.at = frame(l.x, l.y, l.z, l.angle);
    if (l.tall) {
      tallLamp(g);
      continue;
    }
    lathe(
      g,
      [0, 0, 0],
      UP,
      [
        [0.17, -0.3],
        [0.17, 0.08],
        [0.13, 0.14],
        [0.145, 0.4],
        [0.1, 0.62],
        [0.115, 0.68],
        [0.066, 0.78],
        [0.05, 4.1],
      ],
      10,
      IRON,
    );
    const neck = [
      [0, 4.05, 0],
      ...steps(0, 1, 10).map((t): P3 => {
        const a = Math.PI * (1 - t * 1.12);
        return [0.52 + 0.52 * Math.cos(a), 4.35 + 0.62 * Math.sin(a), 0];
      }),
    ] as P3[];
    bar(g, neck, 0.034, IRON, 7);
    // Bell shade and glowing globe.
    lathe(
      g,
      [1.04, 4.1, 0],
      UP,
      [
        [0.29, 0],
        [0.27, 0.05],
        [0.19, 0.14],
        [0.09, 0.2],
        [0.05, 0.28],
        [0.03, 0.36],
      ],
      14,
      IRON,
    );
    g.glow = 1;
    ellipsoid(g, [1.04, 4.07, 0], [0.155, 0.17, 0.155], rgb(0xfff0cf), 12, 8);
    g.glow = 0;
    // Scrollwork, collars and a finial.
    bar(
      f,
      steps(0, 1, 16).map((t): P3 => {
        const a = -1.2 + t * 6.6;
        const r = 0.2 * (1 - t * 0.72);
        return [0.24 + Math.cos(a) * r, 4.3 + Math.sin(a) * r, 0];
      }),
      0.015,
      IRON,
      5,
    );
    for (const y of [1.6, 3.9]) torus(f, [0, y, 0], UP, 0.062, 0.02, IRON, 12, 6);
    lathe(
      f,
      [0, 4.0, 0],
      UP,
      [
        [0.05, 0],
        [0.085, 0.05],
        [0.05, 0.1],
        [0.03, 0.16],
      ],
      10,
      IRON,
    );
    torus(f, [1.04, 4.1, 0], UP, 0.29, 0.014, shade(IRON, 1.3), 16, 5);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      bar(
        f,
        [
          [Math.cos(a) * 0.145, 0.16, Math.sin(a) * 0.145],
          [Math.cos(a) * 0.15, 0.4, Math.sin(a) * 0.15],
          [Math.cos(a) * 0.105, 0.6, Math.sin(a) * 0.105],
        ],
        0.013,
        shade(IRON, 1.15),
        4,
      );
    }
  }
}

/** A tapering steel column with an arm over the road. */
function tallLamp(g: GeoBuilder): void {
  const steel = rgb(0x8f8a92);
  lathe(
    g,
    [0, 0, 0],
    UP,
    [
      [0.16, -0.4],
      [0.16, 0.9],
      [0.11, 1],
      [0.07, 7.2],
    ],
    8,
    steel,
  );
  const arm = steps(0, 1, 6).map((t): P3 => [
    TALL_LAMP.reach * t,
    7.2 + 0.75 * Math.sin((t * Math.PI) / 2),
    0,
  ]);
  bar(g, arm, 0.055, steel, 6);
  roundBox(g, TALL_LAMP.reach - 0.35, 7.88, -0.15, TALL_LAMP.reach + 0.45, 8.04, 0.15, 0.07, steel);
  g.glow = 1;
  g.box(TALL_LAMP.reach - 0.25, 7.84, -0.11, TALL_LAMP.reach + 0.36, 7.9, 0.11, rgb(0xfff0cf), {
    bottom: true,
  });
  g.glow = 0;
}

function poles(list: readonly Pole[], out: Pair): void {
  const wood = rgb(0x8c6a57);
  for (const [i, p] of list.entries()) {
    const g = out.solid.for(p.x, p.z);
    const f = out.fine.for(p.x, p.z);
    g.mark(`pole:${i}`);
    f.mark(`pole:${i}`);
    g.at = f.at = frame(p.x, p.y, p.z, p.angle);
    lathe(
      g,
      [0, 0, 0],
      UP,
      [
        [0.17, -1],
        [0.16, 0.4],
        [0.11, 8.1],
        [0.08, 8.25],
        [0, 8.3],
      ],
      10,
      wood,
    );
    bar(
      g,
      [
        [0, 7.38, -1.1],
        [0, 7.38, 1.1],
      ],
      0.062,
      shade(wood, 0.9),
      7,
    );
    for (const z of [-0.95, 0, 0.95]) {
      lathe(
        g,
        [0, 7.43, z],
        UP,
        [
          [0.03, 0],
          [0.03, 0.06],
          [0.065, 0.08],
          [0.06, 0.13],
          [0.035, 0.15],
          [0.052, 0.18],
          [0.045, 0.24],
          [0, 0.26],
        ],
        8,
        rgb(0xe6ddd0),
      );
    }
    for (const z of [-0.6, 0.6])
      bar(
        f,
        [
          [0.07, 7.36, z],
          [0.1, 6.85, 0],
        ],
        0.016,
        IRON,
        5,
      );
    if (i % 3 === 0) {
      bar(
        f,
        [
          [0.13, 5.4, 0],
          [0.2, 5.5, 0],
          [0.2, 6.1, 0],
        ],
        0.02,
        IRON,
        5,
      );
      ellipsoid(f, [0.25, 5.95, 0], [0.16, 0.26, 0.16], rgb(0xa9a3a6), 12, 8);
    }
    const next = list[i + 1];
    if (!p.linked || !next) continue;
    g.reset();
    g.mark(`wire:${i}`);
    const end = (q: typeof p, z: number): P3 => [
      q.x - Math.sin(q.angle) * z,
      q.y + 7.66,
      q.z + Math.cos(q.angle) * z,
    ];
    for (const z of [-0.95, 0, 0.95]) {
      const a = end(p, z);
      const b = end(next, z);
      bar(
        g,
        steps(0, 1, 14).map((t): P3 => [
          lerp(a[0], b[0], t),
          lerp(a[1], b[1], t) - 3.4 * t * (1 - t),
          lerp(a[2], b[2], t),
        ]),
        0.015,
        rgb(0x54495a),
        3,
      );
    }
  }
}

function parasols(list: readonly Parasol[], out: Pair): void {
  const canopies = [
    [0xe2603f, 0xfdf1da],
    [0x3f8a86, 0xfdf1da],
  ] as const;
  for (const [i, p] of list.entries()) {
    const g = out.solid.for(p.x, p.z);
    const f = out.fine.for(p.x, p.z);
    g.mark(`parasol:${i}`);
    f.mark(`parasol:${i}`);
    g.at = f.at = frame(p.x, p.y, p.z);
    lathe(
      g,
      [0, 0, 0],
      UP,
      [
        [0.33, 0],
        [0.33, 0.06],
        [0.28, 0.1],
        [0.08, 0.13],
        [0.05, 0.25],
      ],
      16,
      rgb(0xd8c4a8),
    );
    bar(
      g,
      [
        [0, 0.1, 0],
        [0, 2.86, 0],
      ],
      0.032,
      rgb(0xf4ead8),
      8,
    );
    ellipsoid(g, [0, 2.92, 0], [0.05, 0.075, 0.05], rgb(0xd9b25f), 8, 6);
    const pair = canopies[p.tint]!;
    const n = 12;
    const R = 1.68;
    /** Domed cloth, sagging between its ribs. */
    const dome = (r: number, a: number): P3 => {
      const sag = Math.abs(Math.sin((a * n) / 2)) * 0.05 * r;
      return [Math.cos(a) * r * R, 2.84 - 0.62 * r ** 1.9 - sag, Math.sin(a) * r * R];
    };
    for (let i = 0; i < n; i++) {
      const c = rgb(pair[i % 2]!);
      const a0 = (i / n) * Math.PI * 2;
      const at = (j: number): number => a0 + (j / 4) * ((Math.PI * 2) / n);
      const normal = (r: number, a: number, k: number): P3 =>
        unit3([Math.cos(a) * r * 0.75 * k, k, Math.sin(a) * r * 0.75 * k]);
      for (const k of [1, -1]) {
        sheet(
          g,
          5,
          5,
          (r, j) => {
            const q = dome(r / 4, at(j));
            return { p: k > 0 ? q : [q[0], q[1] - 0.015, q[2]], n: normal(r / 4, at(j), k) };
          },
          k > 0 ? c : shade(c, 0.6),
        );
        // Scalloped valance.
        sheet(
          g,
          2,
          5,
          (r, j) => {
            const q = dome(1, at(j));
            const drop = r ? 0.1 + 0.11 * Math.sin((j / 4) * Math.PI) : 0;
            return {
              p: [q[0] * (1 - (k < 0 ? 0.004 : 0)), q[1] - drop, q[2] * (1 - (k < 0 ? 0.004 : 0))],
              n: [Math.cos(at(j)) * k, 0, Math.sin(at(j)) * k],
            };
          },
          k > 0 ? c : shade(c, 0.6),
        );
      }
      const rib = dome(0.96, a0);
      bar(
        f,
        [
          [0, 2.72, 0],
          [rib[0] * 0.55, 2.52, rib[2] * 0.55],
          [rib[0], rib[1] - 0.03, rib[2]],
        ],
        0.009,
        WOOD,
        4,
      );
      if (i % 2 === 0)
        bar(
          f,
          [
            [0, 2.05, 0],
            [rib[0] * 0.5, 2.5, rib[2] * 0.5],
          ],
          0.008,
          WOOD,
          4,
        );
    }
  }
}

function benches(list: readonly Bench[], out: Pair): void {
  for (const [i, b] of list.entries()) {
    const g = out.solid.for(b.x, b.z);
    const f = out.fine.for(b.x, b.z);
    g.mark(`bench:${i}`);
    f.mark(`bench:${i}`);
    g.at = f.at = frame(b.x, b.y, b.z, b.angle);
    // Seat and back are one continuous curve of slats.
    const line = (t: number): P3 => {
      if (t < 0.55) {
        const k = t / 0.55;
        return [0, 0.43 + 0.05 * (1 - k) ** 2 - 0.03 * Math.sin(k * Math.PI), lerp(0.26, -0.16, k)];
      }
      const k = (t - 0.55) / 0.45;
      return [0, 0.45 + 0.5 * k, -0.2 - 0.12 * k - 0.05 * Math.sin(k * Math.PI)];
    };
    for (const [i, t] of [0.03, 0.17, 0.31, 0.45, 0.68, 0.82, 0.96].entries()) {
      const c = line(t);
      const wide = i < 4 ? 0.055 : 0.02;
      const tall = i < 4 ? 0.02 : 0.055;
      roundBox(
        g,
        -0.94,
        c[1] - tall,
        c[2] - wide,
        0.94,
        c[1] + tall,
        c[2] + wide,
        0.016,
        shade(WOOD, 0.94 + (i % 3) * 0.05),
      );
    }
    for (const x of [-0.72, 0.72]) {
      bar(
        g,
        steps(0, 1, 10).map((t): P3 => {
          const q = line(t);
          return [x, q[1] - 0.03, q[2] - (t > 0.55 ? 0.03 : 0)];
        }),
        0.02,
        IRON,
        6,
      );
      bar(
        g,
        [
          [x, 0.42, 0.2],
          [x, 0.24, 0.13],
          [x, 0.1, 0.19],
          [x, 0, 0.27],
        ],
        0.024,
        IRON,
        6,
      );
      bar(
        g,
        [
          [x, 0.42, -0.14],
          [x, 0.24, -0.1],
          [x, 0.1, -0.18],
          [x, 0, -0.29],
        ],
        0.024,
        IRON,
        6,
      );
      bar(
        f,
        [
          [x, 0.68, -0.27],
          [x, 0.72, -0.1],
          [x, 0.7, 0.12],
          [x, 0.62, 0.22],
          [x, 0.54, 0.18],
          [x, 0.56, 0.11],
        ],
        0.019,
        IRON,
        6,
      );
    }
  }
}

function bales(list: readonly Bale[], out: Pair): void {
  const side = rgb(0xe3b04a);
  const face = rgb(0xf0c96a);
  for (const [i, b] of list.entries()) {
    if (!out.solid.keeps(b.x, b.z)) continue;
    const g = out.solid.for(b.x, b.z);
    const f = out.fine.for(b.x, b.z);
    g.mark(`bale:${i}`);
    f.mark(`bale:${i}`);
    g.at = f.at = frame(b.x, b.y + 0.76, b.z, b.rot);
    lathe(
      g,
      [0, 0, -0.62],
      [0, 0, 1],
      [
        [0, 0.02],
        [0.6, 0],
        [0.76, 0.04],
        [0.82, 0.14],
        [0.83, 0.62],
        [0.82, 1.1],
        [0.76, 1.2],
        [0.6, 1.24],
        [0, 1.22],
      ],
      22,
      [face, face, shade(side, 1.05), side, shade(side, 0.94), side, shade(side, 1.05), face, face],
    );
    for (const z of [-0.35, 0, 0.35]) torus(f, [0, 0, z], [0, 0, 1], 0.832, 0.012, shade(side, 0.8), 22, 4);
    for (const s of [-1, 1]) {
      bar(
        f,
        steps(0, 1, 44).map((t): P3 => {
          const a = t * 6.5 * Math.PI;
          const r = 0.08 + 0.6 * t;
          return [Math.cos(a) * r, Math.sin(a) * r, s * 0.612];
        }),
        0.02,
        shade(face, 0.8),
        3,
      );
    }
    const rng = new Rng(Math.round(b.x * 31 + b.z));
    for (let i = 0; i < 16; i++) {
      const a = rng.range(0, Math.PI * 2);
      const z = rng.range(-0.55, 0.55);
      const p: P3 = [Math.cos(a) * 0.82, Math.sin(a) * 0.82, z];
      bar(f, [p, [p[0] * 1.09, p[1] * 1.09, z + rng.range(-0.12, 0.12)]], 0.008, face, 3);
    }
  }
}

function signPosts(list: readonly RoadSign[], out: Pair): void {
  const metal = rgb(0xa9a3a6);
  for (const [i, s] of list.entries()) {
    const g = out.solid.for(s.x, s.z);
    g.mark(`sign:${i}`);
    g.at = frame(s.x, s.y, s.z, s.angle);
    for (const z of [-0.7, 0.7]) {
      bar(
        g,
        [
          [-0.07, -0.6, z],
          [-0.07, 2.7, z],
        ],
        0.042,
        metal,
        8,
      );
    }
    roundBox(g, -0.05, 1.7, -1.12, 0.018, 2.62, 1.12, 0.03, rgb(0xc9c3c0), 2);
  }
}

/** Market stalls: barrel-vaulted canvas over heaps of fruit. */
function stalls(list: readonly Stall[], out: Pair): void {
  for (const [i, s] of list.entries()) {
    const rng = new Rng(s.seed);
    const g = out.solid.for(s.x, s.z);
    const f = out.fine.for(s.x, s.z);
    g.mark(`stall:${i}`);
    f.mark(`stall:${i}`);
    g.at = f.at = frame(s.x, s.y, s.z, s.angle);
    const hue = rgb(rng.pick([0xd9543f, 0x3b8583, 0xe5a93c, 0x55729b]));
    const pale = rgb(0xfdf3df);
    for (const x of [-1.25, 1.25])
      for (const z of [-0.75, 0.75])
        bar(
          g,
          [
            [x, 0, z],
            [x, 2.1, z],
          ],
          0.035,
          WOOD,
          7,
        );
    const n = 9;
    const arc = (t: number): { p: P3; n: P3 } => {
      const a = Math.PI * (0.08 + 0.84 * t);
      return {
        p: [0, 1.95 + 0.62 * Math.sin(a), -Math.cos(a) * 1.02],
        n: unit3([0, Math.sin(a), -Math.cos(a) * 0.7]),
      };
    };
    for (let i = 0; i < n; i++) {
      const c = i % 2 ? pale : hue;
      const x0 = lerp(-1.42, 1.42, i / n);
      const x1 = lerp(-1.42, 1.42, (i + 1) / n);
      for (const k of [1, -1]) {
        sheet(
          g,
          11,
          2,
          (r, j) => {
            const q = arc(r / 10);
            return { p: [j ? x1 : x0, q.p[1] - (k < 0 ? 0.012 : 0), q.p[2]], n: [0, q.n[1] * k, q.n[2] * k] };
          },
          k > 0 ? c : shade(c, 0.62),
        );
        for (const z of [0, 1]) {
          const q = arc(z).p;
          sheet(
            f,
            2,
            6,
            (r, j) => ({
              p: [
                lerp(x0, x1, j / 5),
                q[1] - (r ? 0.1 + 0.1 * Math.sin((j / 5) * Math.PI) : 0),
                q[2] + (z ? 1 : -1) * k * 0.003,
              ],
              n: [0, 0, (z ? 1 : -1) * k],
            }),
            k > 0 ? c : shade(c, 0.62),
          );
        }
      }
    }
    // Counter with a cloth skirt gathered in folds.
    roundBox(g, -1.3, 0.76, -0.62, 1.3, 0.84, 0.62, 0.03, shade(WOOD, 1.1));
    for (const z of [0.6, -0.6]) {
      sheet(
        g,
        2,
        27,
        (r, j) => {
          const w = Math.sin(j * 1.57);
          return {
            p: [lerp(-1.28, 1.28, j / 26), r ? 0.78 : 0.08, z + Math.sign(z) * (r ? 0 : 0.045) * (1 + w)],
            n: unit3([Math.cos(j * 1.57) * 0.5, 0, Math.sign(z)]),
          };
        },
        (p) => shade(hue, p[1] > 0.5 ? 0.95 : 0.72),
      );
    }
    const fruit = [0xe2583a, 0xf0a83c, 0xb8c04e, 0xd9476a, 0xf3d062, 0x7a4c78, 0x6f8f42];
    for (let i = 0; i < 5; i++) {
      const cx = lerp(-1.02, 1.02, i / 4);
      const c = rgb(rng.pick(fruit));
      roundBox(g, cx - 0.235, 0.84, -0.4, cx + 0.235, 0.95, 0.5, 0.025, shade(WOOD, 0.85));
      ellipsoid(g, [cx, 0.92, 0.05], [0.2, 0.12, 0.42], shade(c, 0.75), 10, 5, 0, Math.PI / 2);
      for (let k = 0; k < 26; k++) {
        const a = k * 2.4;
        const q = Math.sqrt(k / 26);
        const r = rng.range(0.05, 0.062);
        ellipsoid(
          f,
          [cx + Math.cos(a) * q * 0.17, 0.95 + 0.11 * (1 - q * q), 0.05 + Math.sin(a) * q * 0.38],
          [r, r, r],
          shade(c, rng.range(0.85, 1.12)),
          7,
          5,
        );
      }
    }
    // Hanging scales.
    bar(
      f,
      [
        [0.6, 2.3, 0.5],
        [0.6, 1.75, 0.5],
      ],
      0.006,
      IRON,
      3,
    );
    lathe(
      f,
      [0.6, 1.62, 0.5],
      UP,
      [
        [0, 0],
        [0.09, 0.015],
        [0.14, 0.06],
        [0.145, 0.07],
      ],
      12,
      rgb(0xd9b25f),
    );
    for (const a of [0, 2.1, 4.2])
      bar(
        f,
        [
          [0.6, 1.78, 0.5],
          [0.6 + Math.cos(a) * 0.14, 1.69, 0.5 + Math.sin(a) * 0.14],
        ],
        0.004,
        IRON,
        3,
      );
  }
}

/** Buttress arches that brace old houses across an alley. */
function arches(world: World, out: Pair): void {
  const plaster = [0xf4e3c1, 0xecc27f, 0xf0b892, 0xe8cdb0].map(rgb);
  for (const s of world.dressing.arches) {
    const rng = new Rng(s.seed);
    const len = Math.hypot(s.bx - s.ax, s.bz - s.az);
    const x = (s.ax + s.bx) / 2;
    const z = (s.az + s.bz) / 2;
    const g = out.lasting.for(x, z);
    const f = out.fine.for(x, z);
    g.at = f.at = frame(x, s.y, z, Math.atan2(s.bz - s.az, s.bx - s.ax));
    const c = rng.pick(plaster);
    const w = len / 2 + 0.12;
    const spring = rng.range(3.5, 4.1);
    const rise = rng.range(1.2, 1.7);
    const top = spring + rise + 0.55;
    const deep = rng.range(0.24, 0.36);
    const n = 18;
    const under = (j: number): { p: [number, number]; n: [number, number] } => {
      const a = (j / n) * Math.PI;
      return {
        p: [-Math.cos(a) * w, spring + Math.sin(a) * rise],
        n: [Math.cos(a) * rise, -Math.sin(a) * w],
      };
    };
    for (const k of [1, -1]) {
      sheet(
        g,
        2,
        n + 1,
        (i, j) => ({ p: [under(j).p[0], i ? top : under(j).p[1], k * deep], n: [0, 0, k] }),
        (p) => (p[1] === top ? c : shade(c, 0.93)),
      );
    }
    sheet(
      g,
      2,
      n + 1,
      (i, j) => {
        const u = under(j);
        return { p: [u.p[0], u.p[1], (i ? 1 : -1) * deep], n: unit3([u.n[0], u.n[1], 0]) };
      },
      shade(c, 0.78),
    );
    // Rolled tile coping.
    bar(
      g,
      [
        [-w, top + 0.02, 0],
        [w, top + 0.02, 0],
      ],
      (t) => deep * (1.12 + 0 * t),
      rgb(0xc86a44),
      10,
    );
    for (const k of [1, -1]) {
      // Voussoirs.
      const m = 13;
      for (let i = 0; i < m; i++) {
        const quad = (e: number, r: number): P3 => {
          const a = (e / m) * Math.PI;
          return [-Math.cos(a) * (w - 0.1 + r), spring + Math.sin(a) * (rise + r), k * (deep + 0.02)];
        };
        const tall = i === (m - 1) / 2 ? 0.42 : 0.28;
        const a = quad(i + 0.06, 0.01);
        const b = quad(i + 0.94, 0.01);
        const d = quad(i + 0.94, tall);
        const e = quad(i + 0.06, tall);
        const tint = shade(STONE, 0.94 + 0.14 * hash2(i, k, s.seed % 1000));
        if (k > 0) f.quad(b, a, e, d, tint);
        else f.quad(a, b, d, e, tint);
      }
    }
    if (rng.chance(0.6)) {
      for (let i = 0; i < 9; i++) {
        const q = lerp(-0.9, 0.9, i / 8) * w;
        const r = rng.range(0.2, 0.34);
        ellipsoid(
          g,
          [q, top + 0.12 - (i % 2) * 0.25, (i % 3) * 0.15 + deep * 0.6],
          [r * 1.3, r, r * 0.8],
          i % 4 === 1 ? rng.pick(BLOOMS) : shade(LEAF, rng.range(0.7, 1.1)),
          7,
          5,
        );
      }
    }
  }
}

const FLAGS = [0xd9543f, 0xfdf3df, 0x3b8583, 0xf0b13c, 0xe9a7a0, 0x55729b].map(rgb);

function bunting(world: World, out: Pair): void {
  for (const s of world.dressing.bunting) {
    const len = Math.hypot(s.bx - s.ax, s.bz - s.az);
    const x = (s.ax + s.bx) / 2;
    const z = (s.az + s.bz) / 2;
    const f = out.fine.for(x, z);
    f.at = frame(s.ax, s.y, s.az, Math.atan2(s.bz - s.az, s.bx - s.ax));
    const sag = 0.95;
    const at = (d: number): P3 => {
      const t = d / len;
      return [d, -4 * sag * t * (1 - t), 0];
    };
    bar(f, steps(0, len, 18).map(at), 0.009, rgb(0xf4ead8), 4);
    const n = Math.floor(len / 0.42);
    const start = s.seed % FLAGS.length;
    for (let i = 0; i < n; i++) {
      const d = ((i + 0.5) / n) * len;
      if (i % 5 === 4) {
        const p = at(d);
        ellipsoid(f, [p[0], p[1] - 0.09, 0], [0.06, 0.075, 0.06], rgb(0xffe8b0), 8, 6);
        continue;
      }
      // Rounded pennant with a slight billow.
      const c = FLAGS[(start + i) % FLAGS.length]!;
      const billow = 0.05 * Math.sin(i * 2.3 + s.seed);
      for (const k of [1, -1]) {
        sheet(
          f,
          4,
          5,
          (r, j) => {
            const q = lerp(-1, 1, j / 4);
            const v = r / 3;
            const half = 0.15 * Math.sqrt(1 - Math.min(1, v * 0.97) ** 2.4);
            const p = at(d + q * half);
            return {
              p: [p[0], p[1] - v * 0.36, billow * v * v * 2 + k * 0.003],
              n: unit3([0, k * billow * 3, k]),
            };
          },
          k > 0 ? c : shade(c, 0.86),
        );
      }
    }
  }
}

function manholes(world: World, out: Pair): void {
  const metal = rgb(0x6d6472);
  for (const m of world.dressing.manholes) {
    const f = out.fine.for(m.x, m.z);
    f.at = frame(m.x, m.y, m.z, m.angle);
    lathe(
      f,
      [0, 0.012, 0],
      UP,
      [
        [0.4, -0.012],
        [0.38, 0.006],
        [0.34, 0.006],
        [0, 0.004],
      ],
      24,
      metal,
    );
    for (const r of [0.31, 0.21, 0.11])
      lathe(
        f,
        [0, 0.02, 0],
        UP,
        [
          [r, 0],
          [r - 0.03, 0.001],
        ],
        24,
        shade(metal, 0.72),
      );
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      lens(f, [Math.cos(a) * 0.26, 0.018, Math.sin(a) * 0.26], UP, 0.022, 0.006, shade(metal, 1.35), 6, 1);
    }
  }
}

/** Lumpy field walls with a course of round capstones. */
function stoneWalls(world: World, out: Pair): void {
  const pale = rgb(0xdcc3a2);
  const dark = rgb(0xa98f86);
  for (const [index, w] of world.dressing.walls.entries()) {
    const per = 6;
    const n = (w.to - w.from) * per;
    const point = (i: number): { x: number; y: number; z: number; nx: number; nz: number } => {
      const p = w.road.offset(w.from + clamp(i, 0, n) / per, w.lat);
      return { x: p.x, y: world.terrain.height(p.x, p.z), z: p.z, nx: -p.tz, nz: p.tx };
    };
    const section = [
      [-0.27, -0.5],
      [-0.27, 0.12],
      [-0.235, 0.36],
      [-0.2, 0.6],
      [0, 0.68],
      [0.2, 0.6],
      [0.235, 0.36],
      [0.27, 0.12],
      [0.27, -0.5],
    ] as const;
    for (let start = 0; start < n; start += per * 4) {
      const count = Math.min(per * 4, n - start);
      const first = point(start);
      if (!out.solid.keeps(first.x, first.z)) continue;
      const g = out.solid.for(first.x, first.z);
      const f = out.fine.for(first.x, first.z);
      const at = (i: number, j: number): P3 => {
        const p = point(start + i);
        const [o, h] = section[j]!;
        const k = index * 50 + start + i;
        const lump = 0.055 * noise2(k * 0.9, j * 1.7, 41);
        const end = Math.min(1, 0.35 + Math.min(start + i, n - start - i) * 0.25);
        const out1 = o + Math.sign(o) * lump;
        return [p.x + p.nx * out1, p.y + (h > 0 ? (h + lump * 0.8) * end : h), p.z + p.nz * out1];
      };
      sheet(
        g,
        count + 1,
        section.length,
        (i, j) => {
          const a = at(Math.max(0, i - 1), j);
          const b = at(Math.min(count, i + 1), j);
          const c = at(i, Math.max(0, j - 1));
          const d = at(i, Math.min(section.length - 1, j + 1));
          const u: P3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
          const v: P3 = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
          const m = unit3([u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]);
          const p = point(start + i);
          const o = section[j]![0];
          const along = m[0] * p.nx * o + m[2] * p.nz * o + m[1] * (j === 4 ? 1 : 0.05);
          return { p: at(i, j), n: along < 0 ? [-m[0], -m[1], -m[2]] : m };
        },
        (p) => blend(pale, dark, clamp(0.4 + 0.75 * noise2(p[0] * 2.6 + p[1] * 4, p[2] * 2.6, 43), 0, 1)),
      );
      for (let i = 0; i < count; i += 1) {
        const end = Math.min(1, 0.35 + Math.min(start + i, n - start - i) * 0.25);
        const stone = (t: number, side: number, y: number, r: P3, key: number): void => {
          const p = point(start + i + t);
          ellipsoid(
            f,
            [p.x + p.nx * side, p.y + y * end, p.z + p.nz * side],
            r,
            blend(pale, dark, hash2((start + i) * 7 + Math.round(t * 10), index, key)),
            6,
            4,
          );
        };
        for (const t of [0.25, 0.75]) {
          const h = hash2(start + i, index, 44 + t * 4);
          stone(t, 0, 0.66, [0.2 + h * 0.03, 0.09 + h * 0.05, 0.2 + h * 0.03], 40);
          // Courses of face stones, each laid over the joints of the one below.
          for (let row = 0; row < 3; row++) {
            for (const s of [1, -1]) {
              const k = hash2((start + i) * 5 + row, index, 47 + s + t);
              const out = 0.18 - row * 0.027;
              stone(
                t + (row % 2) * 0.25,
                s * out,
                0.12 + row * 0.185,
                [0.18 + k * 0.03, 0.1 + k * 0.02, 0.18 + k * 0.03],
                50 + row * 2 + s,
              );
            }
          }
        }
      }
    }
  }
}

function planterGeometry(kind: number, detail: number): ReturnType<GeoBuilder['build']> {
  const g = new GeoBuilder();
  const n = (c: number): number => Math.max(6, Math.round(c * detail));
  const pot: Rgb = kind === 1 ? STONE : TERRACOTTA;
  lathe(
    g,
    [0, 0, 0],
    UP,
    [
      [0.24, 0],
      [0.28, 0.05],
      [0.26, 0.1],
      [0.36, 0.32],
      [0.41, 0.5],
      [0.4, 0.58],
      [0.44, 0.6],
      [0.45, 0.66],
      [0.42, 0.69],
      [0.36, 0.64],
      [0, 0.63],
    ],
    n(24),
    [
      pot,
      pot,
      pot,
      pot,
      pot,
      pot,
      shade(pot, 1.12),
      shade(pot, 1.12),
      shade(pot, 1.1),
      rgb(0x5b4336),
      rgb(0x5b4336),
    ],
  );
  const green = (p: P3): Rgb =>
    shade(
      LEAF,
      clamp(0.45 + (p[1] - 0.6) * 0.42 + 0.22 * noise2(p[0] * 9 + p[1] * 7, p[2] * 9, 51), 0.35, 1.5),
    );
  const ball = (y: number, r: number): void => {
    ellipsoid(g, [0, y, 0], [r, r, r], green, n(20), n(14));
    if (detail < 0.8) return;
    const rng = new Rng(kind + 60);
    for (let i = 0; i < 40; i++) {
      const e = rng.range(-0.9, 1);
      const a = rng.range(0, Math.PI * 2);
      const q = Math.sqrt(1 - e * e);
      const c: P3 = [Math.cos(a) * q * r, y + e * r, Math.sin(a) * q * r];
      ellipsoid(g, c, [0.045, 0.03, 0.045], shade(green(c), rng.range(1, 1.4)), 5, 3);
    }
  };
  if (kind === 0) {
    bar(
      g,
      [
        [0, 0.6, 0],
        [0, 1.3, 0],
      ],
      0.035,
      WOOD,
      6,
    );
    ball(1.42, 0.38);
  } else if (kind === 1) {
    ball(0.93, 0.4);
    bar(
      g,
      [
        [0, 1.2, 0],
        [0, 1.5, 0],
      ],
      0.03,
      WOOD,
      6,
    );
    ball(1.58, 0.25);
  } else {
    const rng = new Rng(77);
    for (let i = 0; i < n(26); i++) {
      const a = i * 2.4;
      const q = Math.sqrt(i / n(26));
      const r = rng.range(0.09, 0.14) / Math.sqrt(detail);
      const c = i % 3 === 0 ? LEAF : BLOOMS[(i % 2) * 2 + 1]!;
      ellipsoid(
        g,
        [Math.cos(a) * q * 0.4, 0.82 - q * q * 0.2 + rng.range(0, 0.1), Math.sin(a) * q * 0.4],
        [r, r, r],
        shade(c, rng.range(0.8, 1.15)),
        n(8),
        n(6),
      );
    }
  }
  return g.build();
}
