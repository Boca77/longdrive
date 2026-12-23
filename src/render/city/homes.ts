/** The suburbs: houses with their porches and garages, and the gardens round them. */
import { type Group } from 'three';
import { Rng } from '../../core/math';
import type { Yard } from '../../world/city';
import { CURB } from '../../world/district';
import { cityHeight } from '../../world/nature';
import type { Building } from '../../world/town';
import type { World } from '../../world/world';
import { blend, ChunkedBuilder, frame, type GeoBuilder, type P3, type Rgb, rgb, shade } from '../geo';
import { DetailGroup } from '../lod';
import { DOORS, FRAME, GLASS, GLASS_LIT, IRON, LEAF, occlude, STONE } from '../town/palette';

const FLOOR = 3.05;
const DRIVE = rgb(0xc9b7a6);
const PATH = rgb(0xe0cba9);
const DECK = rgb(0xf0e2c8);
const WATER = rgb(0x4fb4bb);
const WATER_LIGHT = rgb(0x8fd6d2);
const CHIMNEY = rgb(0xb9715a);

export class Suburbs {
  readonly group: Group;
  private readonly detail = new DetailGroup(90, 260, 420);

  constructor(world: World) {
    const shell = new ChunkedBuilder(64);
    const plain = new ChunkedBuilder(32);
    const fine = new ChunkedBuilder(32);
    for (const b of world.scatter.homes.houses) {
      house(b, shell.for(b.x, b.z), plain.for(b.x, b.z), fine.for(b.x, b.z));
    }
    for (const y of world.scatter.homes.yards) yard(y, shell.for(y.x, y.z));
    this.detail.addLayers([
      { chunks: shell, range: 'full', casts: true, cell: 0.9 },
      { chunks: plain, range: 'beyond', casts: false, cell: 0.7 },
    ]);
    this.detail.addLayers([{ chunks: fine, range: 'near', casts: false }]);
    this.group = this.detail.group;
  }

  setDistances(detail: number, reach: number, simple: number, shadows: number): void {
    this.detail.set(detail, reach, simple, shadows);
  }

  update(x: number, z: number): void {
    this.detail.update(x, z);
  }
}

function house(b: Building, shell: GeoBuilder, plain: GeoBuilder, fine: GeoBuilder): void {
  const rng = new Rng(b.seed);
  const base = frame(b.x, b.base, b.z, b.angle);
  shell.at = plain.at = fine.at = base;
  const w = b.width / 2;
  const d = b.depth / 2;
  const h = b.height;
  const wall = rgb(b.wall);
  const trim = rng.chance(0.7) ? FRAME : shade(wall, 1.12);
  const garage = b.width < 5;
  shell.box(-w, -1.2, -d, w, h, d, wall, { base: occlude(wall, 0.42) });
  shell.box(-w - 0.07, -1.2, -d - 0.07, w + 0.07, 0.42, d + 0.07, STONE, { base: occlude(STONE, 0.5) });
  roof(shell, w, d, h, b.roof === 'hip' && !garage, rgb(b.roofTint), wall);

  const side = (angle: number, off: number): void => {
    const x = b.x - Math.sin(angle + b.angle) * off;
    const z = b.z + Math.cos(angle + b.angle) * off;
    plain.at = fine.at = frame(x, b.base, z, b.angle + angle);
  };
  if (garage) {
    side(0, d);
    // An up-and-over door in panels.
    plain.box(-1.55, 0, 0, 1.55, 2.35, 0.06, FRAME);
    fine.box(-1.68, 0, 0, 1.68, 2.48, 0.08, trim);
    for (let i = 0; i < 5; i++) {
      fine.box(-1.5, 0.05 + i * 0.46, 0, 1.5, 0.47 + i * 0.46, 0.13, shade(FRAME, i % 2 ? 0.93 : 0.97));
    }
    return;
  }
  const shutter = rgb(b.shutter);
  const front = Math.max(2, Math.round((b.width - 1) / 3));
  const facade = (length: number, bays: number, door: boolean, chance: number): void => {
    const pitch = length / bays;
    for (let f = 0; f < b.floors; f++) {
      for (let i = 0; i < bays; i++) {
        const x = -length / 2 + (i + 0.5) * pitch;
        if (door && f === 0 && Math.abs(x) < 1.4) continue;
        if (!rng.chance(chance)) continue;
        // A big pane for the living room, smaller ones elsewhere.
        const big = f === 0 && rng.chance(0.4);
        pane(
          plain,
          fine,
          x,
          f * FLOOR + (big ? 0.75 : 1.05),
          big ? 1.15 : 0.62,
          big ? 1.65 : 1.3,
          trim,
          shutter,
          rng,
        );
      }
    }
  };
  side(0, d);
  facade(b.width, front, true, 1);
  // The front door under a porch.
  const paint = rng.pick(DOORS);
  plain.box(-0.52, 0, 0, 0.52, 2.2, 0.05, paint);
  fine.box(-0.68, 0, 0, 0.68, 2.36, 0.08, trim);
  fine.box(-0.52, 0.04, 0, 0.52, 2.2, 0.13, paint);
  fine.box(-0.34, 1.35, 0.1, 0.34, 2.0, 0.15, GLASS_LIT);
  shell.at = plain.at;
  shell.box(-1.5, -0.6, 0, 1.5, 0.12, 1.75, STONE);
  shell.box(-1.65, 2.62, 0, 1.65, 2.82, 1.95, trim, { bottom: true, top: rgb(b.roofTint) });
  for (const x of [-1.4, 1.4]) shell.box(x - 0.09, 0.12, 1.55, x + 0.09, 2.62, 1.73, trim);
  fine.glow = 1;
  fine.box(-0.16, 2.44, 0.7, 0.16, 2.6, 1.02, rgb(0xfff0cf), { bottom: true });
  fine.glow = 0;
  shell.at = base;
  side(Math.PI, d);
  facade(b.width, front, false, 0.9);
  for (const s of [-1, 1]) {
    side((s * Math.PI) / 2, w);
    facade(b.depth, 2, false, 0.55);
  }
}

function pane(
  plain: GeoBuilder,
  fine: GeoBuilder,
  x: number,
  y: number,
  w: number,
  h: number,
  trim: Rgb,
  shutter: Rgb,
  rng: Rng,
): void {
  const lit = rng.chance(0.45) ? 0.75 : 0;
  plain.glow = lit;
  plain.quad(
    [x - w, y, 0.03],
    [x + w, y, 0.03],
    [x + w, y + h, 0.03],
    [x - w, y + h, 0.03],
    GLASS,
    GLASS_LIT,
  );
  plain.glow = 0;
  fine.glow = lit;
  fine.quad([x - w, y, 0.03], [x + w, y, 0.03], [x + w, y + h, 0.03], [x - w, y + h, 0.03], GLASS, GLASS_LIT);
  fine.glow = 0;
  const e = 0.09;
  fine.box(x - w - e, y, 0, x - w, y + h, 0.09, trim);
  fine.box(x + w, y, 0, x + w + e, y + h, 0.09, trim);
  fine.box(x - w - e, y + h, 0, x + w + e, y + h + e, 0.1, trim, { bottom: true });
  fine.box(x - w - 0.16, y - 0.1, 0, x + w + 0.16, y, 0.18, STONE, { bottom: true });
  for (const k of w > 1 ? [-0.34, 0.34] : [0])
    fine.box(x + k * w - 0.025, y, 0, x + k * w + 0.025, y + h, 0.06, trim);
  fine.box(x - w, y + h * 0.62, 0, x + w, y + h * 0.62 + 0.05, 0.06, trim);
  if (w > 1) return;
  for (const s of [-1, 1]) {
    const a = x + s * (w + e + 0.26);
    plain.quad(
      [a - 0.24, y, 0.03],
      [a + 0.24, y, 0.03],
      [a + 0.24, y + h, 0.03],
      [a - 0.24, y + h, 0.03],
      shutter,
    );
    fine.box(a - 0.24, y, 0, a + 0.24, y + h, 0.07, shutter);
    for (let i = 0; i < 6; i++) {
      const at = y + 0.1 + (i * (h - 0.2)) / 6;
      fine.box(a - 0.19, at, 0.06, a + 0.19, at + 0.05, 0.1, shade(shutter, 1.15));
    }
  }
}

/** Pitched roof with eaves, a chimney, and courses of tiles hinted at by its colours. */
function roof(g: GeoBuilder, w: number, d: number, h: number, hip: boolean, tint: Rgb, wall: Rgb): void {
  const o = 0.5;
  const rise = d * 0.62;
  const drop = (o / d) * rise;
  const x = w + o;
  const z = d + o;
  const y = h - drop + 0.08;
  const top = h + rise + 0.08;
  const ridge = hip ? Math.max(0.6, w - d * 0.8) : x;
  const dark = shade(tint, 0.82);
  const thick = 0.16;
  const rows = 5;
  for (const s of [1, -1]) {
    // Each course laps over the one below it.
    for (let i = 0; i < rows; i++) {
      const a = i / rows;
      const b = (i + 1) / rows;
      const half = (t: number): number => x + (ridge - x) * t;
      const p = (t: number, e: number, up: number): P3 => [
        s * e * half(t),
        y + (top - y) * t + up,
        s * z * (1 - t),
      ];
      g.quad(p(a, -1, thick), p(a, 1, thick), p(b, 1, thick - 0.03), p(b, -1, thick - 0.03), dark, tint);
      g.quad(
        p(a, -1, i ? thick - 0.05 : 0),
        p(a, 1, i ? thick - 0.05 : 0),
        p(a, 1, thick),
        p(a, -1, thick),
        dark,
      );
    }
    if (hip) {
      const p = (t: number, e: number): P3 => [
        s * (x + (ridge - x) * t),
        y + (top - y) * t + thick,
        -s * e * z * (1 - t),
      ];
      g.quad(p(0, -1), p(0, 1), p(1, 1), p(1, -1), dark, tint);
      g.quad([s * x, y, s * z], [s * x, y, -s * z], p(0, 1), p(0, -1), dark);
    } else {
      // Gable wall, and the board along its edge.
      g.tri([s * w, h, s * d], [s * w, h, -s * d], [s * w, h + rise, 0], wall);
      g.tri([s * x, y, s * z], [s * x, y, -s * z], [s * x, top + thick, 0], blend(wall, FRAME, 0.5));
    }
  }
  // Soffit.
  g.quad([-x, y, -z], [x, y, -z], [x, y, z], [-x, y, z], shade(FRAME, 0.62));
  if (w > 3) {
    const cx = w * 0.45;
    g.box(cx - 0.42, h, -d * 0.35 - 0.36, cx + 0.42, top + 0.75, -d * 0.35 + 0.36, CHIMNEY);
    g.box(cx - 0.52, top + 0.75, -d * 0.35 - 0.46, cx + 0.52, top + 0.92, -d * 0.35 + 0.46, STONE, {
      bottom: true,
    });
  }
}

function yard(y: Yard, g: GeoBuilder): void {
  const cos = Math.cos(y.angle);
  const sin = Math.sin(y.angle);
  /** A point of the garden, lying on the ground. */
  const at = (x: number, z: number, up: number): P3 => {
    const wx = y.x + x * cos - z * sin;
    const wz = y.z + x * sin + z * cos;
    return [wx, cityHeight(wx, wz) + CURB + up, wz];
  };
  const flat = (hx: number, hz: number, up: number, c: Rgb, far = c): void => {
    const n = Math.max(1, Math.round(hz / 1.6));
    for (let i = 0; i < n; i++) {
      const a = -hz + (2 * hz * i) / n;
      const b = -hz + (2 * hz * (i + 1)) / n;
      g.quad(at(-hx, b, up), at(hx, b, up), at(hx, a, up), at(-hx, a, up), c, far);
    }
  };
  if (y.kind === 'drive') return flat(y.hx, y.hz, 0.03, shade(DRIVE, 0.92 + (y.seed % 10) / 60));
  if (y.kind === 'path') return flat(y.hx, y.hz, 0.035, PATH);
  if (y.kind === 'pool') {
    flat(y.hx + 0.9, y.hz + 0.9, 0.03, DECK);
    g.at = frame(y.x, y.y, y.z, y.angle);
    for (const s of [-1, 1]) {
      g.box(-y.hx - 0.25, -0.2, s * y.hz - 0.14, y.hx + 0.25, 0.17, s * y.hz + 0.14, FRAME);
      g.box(s * y.hx - 0.14, -0.2, -y.hz, s * y.hx + 0.14, 0.17, y.hz, FRAME);
      g.beam([y.hx - 0.5, 0.1, s * 0.25], [y.hx - 0.5, 0.75, s * 0.25], 0.025, IRON);
    }
    g.glow = 0.12;
    g.quad(
      [-y.hx, 0.1, y.hz],
      [y.hx, 0.1, y.hz],
      [y.hx, 0.1, -y.hz],
      [-y.hx, 0.1, -y.hz],
      WATER,
      WATER_LIGHT,
    );
    g.glow = 0;
    return;
  }
  // A clipped hedge: broader at the shoulder than at the foot, rounded on top.
  const along = y.hx > y.hz;
  const long = along ? y.hx : y.hz;
  const thin = along ? y.hz : y.hx;
  const tall = 1 + ((y.seed >> 4) % 16) / 100;
  const leaf = shade(LEAF, 0.86 + ((y.seed >> 9) % 20) / 80);
  const section = [
    [-0.92, -0.35],
    [-1.05, tall * 0.7],
    [-0.62, tall],
    [0.62, tall],
    [1.05, tall * 0.7],
    [0.92, -0.35],
  ] as const;
  const p = (i: number, s: number): P3 => {
    const [k, up] = section[i]!;
    return along ? at(s * long, k * thin, up) : at(k * thin, -s * long, up);
  };
  for (let i = 0; i < section.length - 1; i++) {
    const c = i === 2 ? shade(leaf, 1.18) : leaf;
    g.quad(p(i, 1), p(i, -1), p(i + 1, -1), p(i + 1, 1), i === 0 || i === 4 ? shade(leaf, 0.8) : c, c);
  }
  for (const s of [-1, 1]) {
    const face = s > 0 ? [0, 1, 2, 3, 4, 5] : [5, 4, 3, 2, 1, 0];
    const [a, b, c, d, e, f] = face.map((i) => p(i, s)) as [P3, P3, P3, P3, P3, P3];
    g.quad(a, b, e, f, shade(leaf, 0.85));
    g.quad(b, c, d, e, leaf);
  }
}
