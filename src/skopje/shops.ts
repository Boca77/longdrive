/** Workshops in Skopje. The city has none in its data, so they stand on empty lots along its streets. */
import { frame } from '../render/geo';
import { workshop } from '../render/props/workshop';
import { GARAGE, toWorld } from '../world/landmarks';
import type { Place, Workshop } from '../world/sites';
import { AREA, Lay, type Lie, TILE } from './lie';
import type { Yard } from './raise';
import type { Tile } from './tile';

const LOTS: readonly { name: string; about: string; x: number; z: number; angle: number }[] = [
  { name: 'Servis Centar', about: 'South of the parliament', x: 477.3, z: 863.4, angle: -0.716 },
  { name: 'Servis Karpoš', about: 'Among the blocks of Karpoš', x: -2603.6, z: -670.9, angle: -4.534 },
  { name: 'Servis Čair', about: 'North of the Old Bazaar', x: 925.2, z: -1575.1, angle: -1.263 },
  { name: 'Servis Lisiče', about: 'Where Aerodrom ends', x: 4426.8, z: 1978.4, angle: -0.689 },
  { name: 'Servis Gjorče', about: 'Out west, by the Lepenec', x: -5985.4, z: -1096.1, angle: -0.017 },
  { name: 'Servis Vodno', about: 'Last stop before the climb', x: -994.3, z: 1552.1, angle: 0.587 },
  { name: 'Servis Butel', about: 'On the way out to the north', x: 1182.3, z: -3343.1, angle: 0.572 },
];

/** The yard about a workshop, out to the pavement. */
const YARD = { x0: -8.2, x1: 11, z0: -10, z1: 10.5 } as const;

export function workshops(lie: Lie): Workshop[] {
  return LOTS.map(({ name, about, x, z, angle }, seed) => {
    const place: Place = { kind: 'garage', x, y: lie.height(x, z) + 0.04, z, angle, r: 12, seed };
    return { name, about, place };
  });
}

const inside = (p: Place, x: number, z: number, pad = 0): boolean => {
  const [dx, dz] = [x - p.x, z - p.z];
  const u = dx * Math.cos(p.angle) + dz * Math.sin(p.angle);
  const v = dz * Math.cos(p.angle) - dx * Math.sin(p.angle);
  return u > YARD.x0 - pad && u < YARD.x1 + pad && v > YARD.z0 - pad && v < YARD.z1 + pad;
};

/** Clears the lots that lie in a square, and paves them. */
export function clearLots(lie: Lie, tile: Tile): void {
  for (const { place: p } of workshops(lie)) {
    if (
      Math.abs(p.x - tile.x0 - TILE / 2) > TILE / 2 + 20 ||
      Math.abs(p.z - tile.z0 - TILE / 2) > TILE / 2 + 20
    )
      continue;
    const free = <T extends { x: number; z: number }>(list: T[], pad: number): T[] =>
      list.filter((t) => !inside(p, t.x, t.z, pad));
    tile.trees = free(tile.trees, 2);
    tile.cars = free(tile.cars, 2.5);
    tile.lamps = free(tile.lamps, 0.5);
    tile.things = free(tile.things, 1);
    tile.fences = tile.fences.filter(({ line }) => {
      for (let i = 0; i < line.length; i += 2) if (inside(p, line[i]!, line[i + 1]!, 1)) return false;
      return true;
    });
    const { x0, x1, z0, z1 } = YARD;
    const ring = [
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1],
    ].flatMap(([x, z]) => {
      const w = toWorld(p, x!, z!);
      return [w.x, w.z];
    });
    tile.surfaces.push({ lay: Lay.Lot, rings: [new Float32Array(ring)] });
  }
}

/** Puts up the workshops whose middle lies in a square. */
export function putWorkshops(lie: Lie, tile: Tile, y: Yard): void {
  for (const { place: p } of workshops(lie)) {
    if (Math.floor((p.x - AREA.x0) / TILE) !== tile.tx || Math.floor((p.z - AREA.z0) / TILE) !== tile.tz)
      continue;
    y.solid.at = frame(p.x, p.y, p.z, p.angle);
    workshop(
      y.solid,
      y.solid,
      (x, z) => {
        const w = toWorld(p, x, z);
        return lie.height(w.x, w.z) - p.y + 0.02;
      },
      p.seed,
    );
    y.solid.reset();
    const { back, front, left, middle, right, wall, sign, drums, height } = GARAGE;
    const box = (x: number, z: number, hx: number, hz: number, tall: number): void => {
      const w = toWorld(p, x, z);
      y.block(w.x, w.z, hx, hz, p.angle, p.y - 3, p.y + tall);
    };
    const [z, deep] = [(back + front) / 2, (front - back) / 2];
    box(left + wall / 2, z, wall / 2, deep, height);
    box((left + middle) / 2, back + wall / 2, (middle - left) / 2, wall / 2, height);
    box((middle + right) / 2, z, (right - middle) / 2, deep, height);
    box(sign.x, sign.z, 0.15, 0.15, 6);
    box(drums[0], drums[1], 0.45, 0.45, 1);
  }
}
