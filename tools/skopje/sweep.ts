import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { layDecks } from '../../src/skopje/deck';
import { enclose } from '../../src/skopje/garden';
import { AREA, Lay, Lie, TILE, TILES_X, TILES_Z, Way } from '../../src/skopje/lie';
import { clearMonuments, putMonuments } from '../../src/skopje/monuments';
import { erect, fence, plant } from '../../src/skopje/plant';
import { raise, Yard } from '../../src/skopje/raise';
import { Reader } from '../../src/skopje/read';
import { clearLots, putWorkshops } from '../../src/skopje/shops';
import { putSigns } from '../../src/skopje/signs';
import { CityStreets, latsOf } from '../../src/skopje/streets';
import { LAID, lay, readTile } from '../../src/skopje/tile';
import { FOLDER } from '../../src/skopje/where';
import { SkopjeWorld } from '../../src/skopje/world';
import { boxCollider, circleContact, type Collider, ColliderGrid } from '../../src/world/colliders';
import { Surface } from '../../src/world/surfaces';

/** Half of what a car needs, how high it is, and how high a van or a bus is. */
const [HALF, LOW, HIGH, ROOF] = [0.95, 0.32, 1.45, 3.1];
/** Cars at the kerb may stick out this far into where one drives: there is room to go round them. */
const ROUND = 0.05;
/** What wheels climb without a jolt, over one step of half a metre. */
const [STEP, KERB] = [0.5, 0.13];

const CARS = ['hatch', 'small', 'estate', 'van'];

/** Something in the way, for a stretch of a lane. */
export interface Trouble {
  what: string;
  /** By how much, in metres. */
  by: number;
  x: number;
  z: number;
  from: number;
  to: number;
  way: number;
  name: string;
  width: number;
}

const open = (name: string): Uint8Array =>
  new Uint8Array(gunzipSync(readFileSync(`public/${FOLDER}${name}.sk`)));

/**
 * Drives down every lane of the streets in a strip of the city, from north to south, and between two
 * columns of squares. Says what is in the way there, and how many metres of lanes there are.
 */
export function sweep(from: number, to: number): { found: Trouble[]; metres: number } {
  const lie = new Lie(open('city'));
  const world = new SkopjeWorld(lie);
  const grid = new ColliderGrid();
  const names = new Map<Collider, string>();
  const add = (what: string, c: Collider): void => {
    names.set(c, what);
    grid.add(c);
  };
  const boxes = (what: string, hard: ArrayLike<number>): void => {
    for (let i = 0; i + 7 < hard.length; i += 8)
      add(
        what,
        boxCollider(
          hard[i]!,
          hard[i + 1]!,
          hard[i + 2]!,
          hard[i + 3]!,
          hard[i + 4]!,
          hard[i + 5]!,
          hard[i + 6]!,
        ),
      );
  };
  const nothing = new Float32Array();
  // With what stands a little to either side of it.
  for (let sx = Math.max(0, (from >> 1) - 1); sx < Math.min(TILES_X / 2, (to >> 1) + 1); sx++)
    for (let sz = 0; sz < TILES_Z / 2; sz++) {
      if (!existsSync(`public/${FOLDER}${sx}-${sz}.sk`)) continue;
      const r = new Reader(open(`${sx}-${sz}`));
      for (let k = 0; k < 4; k++) {
        const [tx, tz] = [sx * 2 + (k % 2), sz * 2 + (k >> 1)];
        const bytes = r.raw(r.vu());
        if (tx < from - 1 || tx > to) continue;
        const tile = readTile(tx, tz, bytes);
        clearLots(lie, tile);
        clearMonuments(tile);
        const laid = lay(tile);
        const yard = (what: string, put: (y: Yard) => void): void => {
          const y = new Yard(lie);
          put(y);
          boxes(what, y.hard);
        };
        boxes('house', raise(lie, tile).hard);
        yard('fortress', (y) => fence(lie, tile, () => y, true));
        yard('fence', (y) => fence(lie, tile, () => y, false));
        yard('garden wall', (y) => enclose(lie, tile, () => y));
        yard('large thing', (y) => erect(lie, tile, y));
        yard('monument', (y) => putMonuments(lie, tile, y));
        yard('workshop', (y) => putWorkshops(lie, tile, y));
        yard('board', (y) => putSigns(lie, tile, y));
        const on = (x: number, z: number): number =>
          laid[
            Math.min(LAID - 1, Math.max(0, Math.floor((z - tile.z0) * 2))) * LAID +
              Math.min(LAID - 1, Math.max(0, Math.floor((x - tile.x0) * 2)))
          ]!;
        boxes('bridge', layDecks(lie, world.decks, tile.x0, tile.z0, on).hard);
        for (const b of plant(lie, tile, laid)) for (const c of world.solids(-1, [b])) add(b.kind, c);
        world.lay(tz * TILES_X + tx, { laid, land: tile.land }, nothing);
      }
    }
  for (const p of new CityStreets(world).posts)
    add('traffic light', boxCollider(p.x, p.z, 0.14, 0.14, 0, p.y - 1, p.y + 5));

  const [x0, x1] = [AREA.x0 + from * TILE, AREA.x0 + to * TILE];
  const found: Trouble[] = [];
  let metres = 0;
  const ground = { y: 0, surface: Surface.Asphalt };
  for (const e of lie.edges) {
    if (e.way > Way.Service) continue;
    const l = e.line;
    const n = l.length / 2;
    const s = [0];
    for (let i = 1; i < n; i++)
      s.push(s[i - 1]! + Math.hypot(l[i * 2]! - l[i * 2 - 2]!, l[i * 2 + 1]! - l[i * 2 - 1]!));
    const all = s[n - 1]!;
    const lats = e.way === Way.Service || e.width < 4.4 ? [0] : latsOf(e);
    for (const lat of e.oneway || lats[0] === 0 ? lats : [...lats, ...lats.map((v) => -v)]) {
      let [was, wasLow, px, pz] = [NaN, 0, 0, 0];
      let last: Trouble | null = null;
      // Where streets meet there are corners to be cut, which are not looked at here.
      const rim = Math.min(all / 3, lat ? e.width / 2 + 2 : 1);
      for (let d = rim, i = 0; d < all - rim; d += STEP) {
        while (i < n - 2 && s[i + 1]! < d) i++;
        const [ux, uz] = [l[i * 2 + 2]! - l[i * 2]!, l[i * 2 + 3]! - l[i * 2 + 1]!];
        const long = Math.hypot(ux, uz) || 1;
        const t = (d - s[i]!) / long;
        const x = l[i * 2]! + ux * t - (uz / long) * lat;
        const z = l[i * 2 + 1]! + uz * t + (ux / long) * lat;
        if (x < x0 || x >= x1 || !lie.inside(x, z, 60)) {
          was = NaN;
          continue;
        }
        metres += STEP;
        const say = (what: string, by: number): void => {
          if (last?.what === what && d - last.to < 4) {
            last.to = d;
            last.by = Math.max(last.by, by);
            return;
          }
          last = { what, by, x, z, from: d, to: d, way: e.way, name: e.name, width: e.width };
          found.push(last);
        };
        const y = world.streetHeight(e, i, t, x, z);
        const low = lie.height(x, z);
        world.bare(x, y + 0.6, z, ground);
        if (Math.abs(ground.y - y) > 0.45) say('gap', Math.abs(ground.y - y));
        else {
          // In a bend one lane goes further than the middle of the street does, and up or down a hill with it.
          const far = Math.max(1, Math.hypot(x - px, z - pz) / STEP);
          const jolt = Math.min(Math.abs(ground.y - was - (low - wasLow)), Math.abs(ground.y - was) / far);
          if (jolt > KERB + STEP * 0.12) say('kerb', jolt);
        }
        [was, wasLow, px, pz] = [ground.y, low, x, z];
        // Paving, grass and gardens have no place in a lane.
        const decked =
          world.decks.over(x, y + 0.6, z, 0.25)?.y === ground.y || Math.abs(ground.y - low) > 0.25;
        const lies: number = world.layAt(x, z);
        if (!decked && (lies === Lay.None || lies === Lay.Walk || lies === Lay.Verge)) say('paving', HALF);
        const over = world.ceiling(x, ground.y, z) - ground.y;
        if (over < ROOF) say('low bridge', ROOF - over);
        grid.query(x, z, HALF, (c) => {
          if (c.y0 > ground.y + HIGH || c.y1 < ground.y + LOW) return;
          const hit = circleContact(c, x, z, HALF);
          const what = names.get(c)!;
          const car = CARS.includes(what);
          if (hit && hit.depth > (car ? ROUND : 0.03)) say(car ? 'parked car' : what, hit.depth);
        });
      }
    }
  }
  return { found, metres };
}
