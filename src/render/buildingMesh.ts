/** Assembles the town and the farmhouses from walls, roofs and openings. */
import type { Group } from 'three';
import { Rng } from '../core/math';
import { CHURCH } from '../world/scatter';
import { type Building, planToWorld } from '../world/town';
import type { Settled } from '../world/world';
import { bake, type Baked, type Bare } from './bake';
import { ChunkedBuilder, frame, type P3, type Part, rgb, type Rgb, shade } from './geo';
import { DetailGroup } from './lod';
import { climber } from './town/climbers';
import { addChurch, addFountain } from './town/landmarks';
import {
  balcony,
  door,
  hangingSign,
  lantern,
  pot,
  shopFront,
  window,
  type WindowStyle,
} from './town/openings';
import { AWNINGS, DOORS, FRAME, type Layers } from './town/palette';
import { cornersOf, quoins, roof, walls } from './town/shell';
import { hang, SHOPS, signColor, SignPainter } from './town/signs';

const CHUNK = 64;
const FLOOR = 3.05;

export interface LaidBuildings {
  layers: Baked[];
  signs: Bare;
  /** Where smoke may rise, by the number of the house. */
  chimneys: { house: number; tops: P3[] }[];
}

/** Builds the houses in some squares of the map, or in all of them. */
export function layBuildings(world: Settled, part?: Part): LaidBuildings {
  const mine = part && { ...part, size: CHUNK };
  const chimneys: LaidBuildings['chimneys'] = [];
  const shell = new ChunkedBuilder(CHUNK, mine);
  const fine = new ChunkedBuilder(32, mine);
  const plain = new ChunkedBuilder(32, mine);
  const mid = new ChunkedBuilder(CHUNK, mine);
  const signs = new SignPainter();
  for (const [house, b] of [...world.buildings, ...world.scatter.farms].entries()) {
    if (!shell.keeps(b.x, b.z)) continue;
    const tops: P3[] = [];
    const fitted = { shell: mid.for(b.x, b.z), fine: fine.for(b.x, b.z), plain: plain.for(b.x, b.z) };
    const layers = { ...fitted, shell: shell.for(b.x, b.z), chimneys: tops };
    addBuilding(layers, fitted, b, signs);
    if (tops.length) chimneys.push({ house, tops });
  }
  const c = planToWorld(CHURCH.u, CHURCH.v);
  if (shell.keeps(c.x, c.z)) {
    const g = shell.for(c.x, c.z);
    addChurch(g, c.x, c.z);
    addFountain(g);
  }
  const layers = [
    bake([
      { chunks: shell, range: 'full', casts: true, cell: 1.1 },
      { chunks: plain, range: 'beyond', casts: false, cell: 0.65 },
      { chunks: mid, range: 'mid', casts: true },
    ]),
    bake([{ chunks: fine, range: 'near', casts: false }]),
  ];
  return { layers, signs: signs.build(), chimneys };
}

export class Buildings {
  private readonly detail = new DetailGroup(110, 300, 400);
  readonly group: Group = this.detail.group;
  private readonly tops: LaidBuildings['chimneys'] = [];

  add(parts: readonly LaidBuildings[]): void {
    for (const { layers, chimneys } of parts) {
      for (const l of layers) this.detail.add(l);
      this.tops.push(...chimneys);
    }
    this.group.add(hang(parts.map((p) => p.signs)));
  }

  /** In the same order however the houses were shared out. */
  get chimneys(): P3[] {
    return this.tops.sort((a, b) => a.house - b.house).flatMap((c) => c.tops);
  }

  /**
   * Buildings lose their mouldings, tiles and ironwork beyond `detail` metres, and their balconies
   * and climbing plants beyond `reach`. Past `simple` metres only their bulk is left.
   */
  setDistances(detail: number, reach: number, simple: number, shadows: number): void {
    this.detail.set(detail, reach, simple, shadows);
  }

  update(x: number, z: number): void {
    this.detail.update(x, z);
  }
}

interface FacadeSpec {
  /** Usable stretch of wall, clear of rounded corners. */
  from: number;
  to: number;
  floors: number;
  shop: boolean;
  door: boolean;
  seed: number;
  color: Rgb;
  windows: WindowStyle;
  doorRise: number;
}

/** Openings on one facade. The current frame has +x along it and +z out of it, origin centred. */
function facade(layers: Layers, f: FacadeSpec, signs: SignPainter): void {
  const rng = new Rng(f.seed);
  const width = f.to - f.from;
  const bays = Math.max(1, Math.floor((width - 0.8) / 2.55));
  const pitch = width / bays;
  const at = (bay: number): number => f.from + (bay + 0.5) * pitch;
  const doorBay = f.door ? rng.int(0, bays - 1) : -1;
  const awning = rng.pick(AWNINGS);
  const balconies = new Set<string>();
  if (f.floors > 1 && rng.chance(0.55)) {
    const floor = rng.int(1, f.floors - 1);
    balconies.add(`${floor},${rng.int(0, bays - 1)}`);
    if (rng.chance(0.4)) balconies.add(`${floor},${rng.int(0, bays - 1)}`);
  }
  for (let floor = 0; floor < f.floors; floor++) {
    const y = floor * FLOOR;
    for (let bay = 0; bay < bays; bay++) {
      const x = at(bay);
      if (floor === 0 && bay === doorBay) {
        door(layers, x, rng.pick(DOORS), f.doorRise);
        if (rng.chance(0.45)) pot(layers.fine, x - 1.02, 0, 0.32, 0.95, rng);
        continue;
      }
      if (floor === 0 && f.shop) {
        shopFront(layers, x, Math.min(pitch * 0.42, 1.9), awning, rng);
        continue;
      }
      const out = balconies.has(`${floor},${bay}`);
      if (!out && rng.chance(0.06)) continue;
      // A balcony gets a full-height window to step out of.
      if (out) {
        window(layers, x, y + 0.86, 1.72, f.windows, rng);
        balcony(layers, x, y + 0.82, Math.min(1.25, pitch * 0.46), rng);
      } else {
        window(layers, x, y + (floor === 0 ? 1.15 : 1), floor === 0 ? 1.2 : 1.46, f.windows, rng);
      }
    }
  }

  if (f.shop && bays > 1) {
    const kind = rng.int(0, SHOPS - 1);
    const g = layers.fine;
    const w = Math.min(3, width - 1.6);
    const mid = (f.from + f.to) / 2;
    const y = 3.44;
    signs.board(g.at, mid, y, 0.075, w, 0.5, kind);
    layers.shell.box(
      mid - w / 2 + 0.22,
      y - 0.25,
      0,
      mid + w / 2 - 0.22,
      y + 0.25,
      0.066,
      shade(FRAME, 0.8),
      {
        bottom: true,
      },
    );
    const s = rng.chance(0.5) ? 1 : -1;
    const x = s > 0 ? f.to - 0.1 : f.from + 0.1;
    hangingSign(g, x, 3.35, rgb(signColor(kind)));
    signs.disc(g.at, x, 3.35, 0.56, 0.29, kind);
  } else if (!f.door && width > 6 && rng.chance(0.4)) {
    lantern(layers.fine, at(0) + pitch * 0.5, 2.7, 0, 1.15);
  }
  if (!f.shop && rng.chance(0.24)) {
    // Between two windows, or at the end of the wall.
    const x = bays > 1 ? at(rng.int(0, bays - 2)) + pitch * 0.5 : f.from + 0.3;
    if (Math.abs(x - (doorBay < 0 ? 1e9 : at(doorBay))) > 1) {
      climber(layers, x, Math.min(f.floors, 3) * 2.5 * rng.range(0.75, 1.1), rng.range(0.9, 1.7), rng);
    }
  }
}

/** `layers` takes the building itself, `fitted` what is attached to its walls. */
function addBuilding(layers: Layers, fitted: Layers, b: Building, signs: SignPainter): void {
  const rng = new Rng(b.seed);
  const base = frame(b.x, b.base, b.z, b.angle);
  const home = (): void => {
    layers.shell.at = layers.fine.at = layers.plain.at = base;
  };
  home();
  const color = rgb(b.wall);
  const ends = b.open.left || b.open.right;
  const hipped = b.roof === 'hip' || (b.roof === 'gable' && ends && rng.chance(0.55));
  const corners = cornersOf(b, rng, hipped);
  walls(layers, b, corners, color, rng.chance(0.55));
  roof(layers, b, corners, hipped, rng);
  if (rng.chance(0.5)) quoins(layers.fine, b, corners);

  // One hand drew each house: the same arch over every window.
  const windows: WindowStyle = {
    rise: rng.pick([0.03, 0.14, 0.14, 0.24, 0.46, 0.46]),
    shutter: rgb(b.shutter),
    trim: rng.chance(0.75) ? FRAME : shade(color, 1.12),
  };
  const doorRise = rng.pick([0.3, 0.62, 0.62]);
  const side = (angle: number, off: number, width: number, front: boolean, l: number, r: number): void => {
    // Compose the building frame with a facade frame pushed out to the wall plane.
    const lx = -Math.sin(angle) * off;
    const lz = Math.cos(angle) * off;
    fitted.shell.at =
      fitted.fine.at =
      fitted.plain.at =
        frame(
          b.x + lx * base.cos - lz * base.sin,
          b.base,
          b.z + lx * base.sin + lz * base.cos,
          b.angle + angle,
        );
    facade(
      fitted,
      {
        from: -width / 2 + Math.max(0, l - 0.3),
        to: width / 2 - Math.max(0, r - 0.3),
        floors: b.floors,
        shop: front && b.shop,
        door: front,
        seed: b.seed + 1 + Math.round(angle * 10),
        color,
        windows,
        doorRise,
      },
      signs,
    );
    home();
  };
  const [fl, fr, br, bl] = corners;
  const w = b.width / 2;
  const d = b.depth / 2;
  side(0, d, b.width, true, fl, fr);
  if (b.open.back) side(Math.PI, d, b.width, false, br, bl);
  if (b.open.right) side(-Math.PI / 2, w, b.depth, false, fr, br);
  if (b.open.left) side(Math.PI / 2, w, b.depth, false, bl, fl);
}
