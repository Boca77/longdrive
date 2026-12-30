import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { strip } from '../src/render/bake';
import { GeoBuilder } from '../src/render/geo';
import { SKOPJE_COURSES } from '../src/race/courses';
import { Track } from '../src/race/track';
import { WALL, WIDE } from '../src/skopje/bank';
import { Decks, isHung, layDecks } from '../src/skopje/deck';
import { enclose } from '../src/skopje/garden';
import { HOMES } from '../src/skopje/homes';
import { LOOKS, measured } from '../src/skopje/looks';
import { NOTABLE } from '../src/skopje/notable';
import { Lay, Lie, TILES_X, TILES_Z, Way } from '../src/skopje/lie';
import { over as raiseOver } from '../src/skopje/levels';
import { isMark } from '../src/skopje/marks';
import { layStreets } from '../src/skopje/pave';
import { PARK } from '../src/skopje/park';
import { FLIGHT, ofPlateau, raised, RISE, SIDE } from '../src/skopje/plateau';
import { FROM, SIGHTS } from '../src/skopje/places';
import { buildQuay, trimQuay } from '../src/skopje/quay';
import { measure, raise, type Shell, trim, Yard } from '../src/skopje/raise';
import { Reader } from '../src/skopje/read';
import { putStation, trimStation } from '../src/skopje/station';
import { putPosts, SIGNS } from '../src/skopje/signpost';
import { DOTS } from '../src/skopje/signs';
import { CityStreets, latsOf } from '../src/skopje/streets';
import {
  Fence,
  fill,
  type House,
  Land,
  LAID,
  Kind,
  LampKind,
  lay,
  readTile,
  Stripe,
  PLANTED,
  ThingKind,
  type Tile,
} from '../src/skopje/tile';
import { SkopjeWorld } from '../src/skopje/world';
import { GATES, PENS, WALLS, ZOO } from '../src/skopje/zoo';
import { BEFORE, FRONT, PASSAGES, zooHouse } from '../src/skopje/zoofront';
import { mapOf, SKOPJE_SPAWNS } from '../src/world/which';
import { Drape } from '../src/skopje/pave';
import { inlay } from '../src/skopje/inlay';
import { PIECES, sun } from '../src/skopje/square';
import { clearSites, onSite, putSites } from '../src/skopje/sites';
import { STATUES } from '../src/skopje/statues';
import { putNets, STADIUMS } from '../src/skopje/stadiums';
import { ofSquare } from '../src/skopje/terrace';

const FILES = 'public/skopje/';
const load = (name: string): Uint8Array => new Uint8Array(gunzipSync(readFileSync(FILES + name)));
const lie = new Lie(load('city.sk'));
const world = new SkopjeWorld(lie);
const streets = new CityStreets(world);

/** All the squares, four to a file. */
const tiles: Tile[] = [];
for (const name of readdirSync(FILES)) {
  const at = /^(\d+)-(\d+)\.sk$/.exec(name);
  if (!at) continue;
  const r = new Reader(load(name));
  for (let k = 0; k < 4; k++)
    tiles.push(readTile(+at[1]! * 2 + (k % 2), +at[2]! * 2 + (k >> 1), r.raw(r.vu())));
}
/** The square a place lies in. */
const around = (x: number, z: number): Tile =>
  tiles.find((t) => x >= t.x0 && x < t.x0 + 512 && z >= t.z0 && z < t.z0 + 512)!;

const sound = (shell: Pick<Shell, 'solid'>['solid']): boolean =>
  !shell || (shell.attributes[0]!.array as Float32Array).every(Number.isFinite);

describe('Skopje', () => {
  it('has every square, with houses all over the city', () => {
    expect(tiles).toHaveLength(TILES_X * TILES_Z);
    expect(tiles.reduce((n, t) => n + t.houses.length, 0)).toBeGreaterThan(50000);
    for (const t of tiles)
      for (const h of t.houses) {
        expect(h.top).toBeGreaterThan(1);
        expect(h.top).toBeLessThan(200);
      }
  });

  it('has petrol stations, names and wires in the villages round the city as well', () => {
    const out = tiles.filter((t) => t.x0 < -9216 || t.x0 >= 9216 || t.z0 < -6656 || t.z0 >= 7168);
    expect(out.flatMap((t) => t.lamps).filter((l) => l.kind === LampKind.Pole).length).toBeGreaterThan(3500);
    expect(out.flatMap((t) => t.boards).length).toBeGreaterThan(150);
    expect(out.flatMap((t) => t.pumps).length).toBeGreaterThan(10);
    expect(out.flatMap((t) => t.courts).length).toBeGreaterThan(20);
  });

  it('has the airport, with a level runway, a terminal and somewhere for the aircraft to stand', () => {
    const [a, b] = [
      [15267, 2760],
      [16008, 5621],
    ] as const;
    const at = (t: number, off = 0): [number, number] => [
      a[0] + (b[0] - a[0]) * t - 0.968 * off,
      a[1] + (b[1] - a[1]) * t + 0.251 * off,
    ];
    let last = lie.height(...at(0));
    for (let i = 0; i <= 60; i++) {
      const [x, z] = at(i / 60);
      const h = lie.height(x, z);
      // Fifty metres on it is hardly higher or lower, and the same from side to side.
      expect(Math.abs(h - last)).toBeLessThan(0.5);
      expect(Math.abs(lie.height(...at(i / 60, 20)) - h)).toBeLessThan(0.1);
      last = h;
      const t = around(x, z);
      expect(lay(t)[Math.floor((z - t.z0) * 2) * LAID + Math.floor((x - t.x0) * 2)]).toBe(Lay.Road);
      for (const q of [...t.trees, ...t.cars, ...t.lamps])
        expect(Math.hypot(q.x - x, q.z - z)).toBeGreaterThan(25);
    }
    expect(tiles.flatMap((t) => t.stripes).filter((s) => s.kind === Stripe.Runway).length).toBeGreaterThan(
      150,
    );
    for (const m of [141, 142]) {
      const home = tiles.filter((t) => t.houses.some((h) => h.mark === m));
      expect(home).toHaveLength(1);
      expect(isMark(m)).toBe(true);
      expect(sound(raise(lie, home[0]!).solid)).toBe(true);
    }
  });

  it('reaches out to the last villages of all ten municipalities, with streets that lead there', () => {
    const near = (x: number, z: number): number =>
      tiles
        .filter((t) => Math.abs(t.x0 + 256 - x) < 800 && Math.abs(t.z0 + 256 - z) < 800)
        .reduce((n, t) => n + t.houses.length, 0);
    // All that can be driven to from the middle of the city.
    const next = new Map<number, number[]>();
    for (const e of lie.edges)
      if (e.way <= Way.Track)
        for (const [a, b] of [
          [e.a, e.b],
          [e.b, e.a],
        ] as const)
          next.set(a, [...(next.get(a) ?? []), b]);
    const at = (x: number, z: number): number => {
      let [best, far] = [-1, Infinity];
      for (const n of next.keys()) {
        const d = Math.hypot(lie.nodes[n * 2]! - x, lie.nodes[n * 2 + 1]! - z);
        if (d < far) [best, far] = [n, d];
      }
      return best;
    };
    const seen = new Set([at(150, 620)]);
    for (const n of seen) for (const m of next.get(n)!) seen.add(m);
    for (const [name, x, z, least] of [
      ['Centar', 150, 620, 300],
      ['Čair', 650, -1900, 300],
      ['Karpoš', -3150, -830, 300],
      ['Aerodrom', 2890, 1220, 200],
      ['Kisela Voda: Dračevo', 7270, 6300, 500],
      ['Gazi Baba: Jurumleri', 10190, 3381, 700],
      ['Gazi Baba: Bulačani', 5633, -8086, 250],
      ['Butel: Ljuboten', 3076, -10862, 500],
      ['Butel: Ljubanci', 1798, -12063, 300],
      ['Šuto Orizari', -710, -4830, 500],
      ['Gjorče Petrov: Kučkovo', -10509, -6717, 120],
      ['Saraj: Kondovo', -9896, -1622, 400],
      ['Saraj: Bojane', -19920, -326, 300],
      ['Saraj: Raduša', -18409, -9628, 250],
      ['Saraj: Rogle', -22100, 3198, 150],
      ['Petrovec', 15127, 6495, 250],
      ['Skopje Airport', 16085, 4000, 5],
    ] as const) {
      expect(near(x, z), name).toBeGreaterThan(least);
      expect(seen.has(at(x, z)), `the way to ${name}`).toBe(true);
    }
  });

  it('says so when a file ends too soon, instead of reading on for ever', () => {
    expect(() => new Reader(new Uint8Array([200])).vu()).toThrow(/too soon/);
  });

  it('has each landmark that is built by hand once', () => {
    const marks = tiles.flatMap((t) => t.houses.map((h) => h.mark)).filter((m) => m > 0);
    for (const m of [3, 4, 5, 6, 8, 9, 12, 17, 18, 37, 38, 42, 44, 48, 51, 57, 58, 59, 60])
      expect(marks.filter((v) => v === m).length, `landmark ${m}`).toBeGreaterThan(0);
  });

  it('has the malls, Cevahir Sky City, Porta Vlae and the post office, each built by hand', () => {
    const marks = new Set(tiles.flatMap((t) => t.houses.map((h) => h.mark)));
    for (const m of [
      ...[19, 20, 21, 22, 63, 64, 65, 66, 67, 68, 70, 71, 72, 73, 74, 75, 78, 79, 80],
      ...[93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105],
      ...[106, 107, 108, 109, 110],
      // The houses of the zoo, and in the park what is left of the Kermes and the stage called the fan.
      ...[111, 112, 113, 114, 115],
      // Along Saints Cyril and Methodius: the two towers, the dark mall, Forza, and the garage below Ragusa.
      ...[116, 117, 118, 119],
    ]) {
      expect(marks.has(m), `landmark ${m}`).toBe(true);
      expect(isMark(m), `landmark ${m}`).toBe(true);
    }
  });

  it('has the golden cross, Pabau, the large petrol station and Silbo where they are', () => {
    // Somewhere within a few metres there is something that high, and nothing much higher.
    for (const [name, x, z, high] of [
      ['cross', 2596.4, 2155.3, 51],
      ['Pabau', 2268.1, 2059, 8.6],
      ['station', -2420.8, -589.7, 6.6],
      ['Silbo', -1307.2, -341.8, 15.6],
    ] as const) {
      const at = raise(lie, around(x, z)).solid!.attributes[0]!.array as Float32Array;
      let top = -Infinity;
      for (let i = 0; i < at.length; i += 3)
        if (Math.hypot(at[i]! - x, at[i + 2]! - z) < 4.5) top = Math.max(top, at[i + 1]!);
      expect(top - lie.height(x, z), name).toBeGreaterThan(high - 1);
      expect(top - lie.height(x, z), name).toBeLessThan(high + 4);
    }
    const paint = (x: number, z: number, kind: number): number =>
      around(x, z).stripes.filter((s) => s.kind === kind && Math.hypot(s.line[0]! - x, s.line[1]! - z) < 60)
        .length;
    expect(paint(2300, 2030, Stripe.Bay)).toBe(2);
    expect(paint(-1311, -312, Stripe.Bikes)).toBeGreaterThan(3);
  });

  it('has low houses with gardens from Kisela Voda to Aerodrom', () => {
    const tops = tiles
      .flatMap((t) => t.houses)
      .filter((h) => h.kind === Kind.House && !h.mark)
      .filter(({ rings: [r] }) => r![0]! > 1300 && r![0]! < 3300 && r![1]! > 2300 && r![1]! < 3400)
      .map((h) => h.top);
    expect(tops.length).toBeGreaterThan(1500);
    expect(Math.max(...tops)).toBeLessThan(10.5);
    expect(tops.filter((v) => v < 7).length / tops.length).toBeGreaterThan(0.5);
  });

  it('puts up the malls and towers without a hole in them', () => {
    const known = tiles.filter((t) => t.houses.some((h) => h.mark >= 63 || (h.mark >= 19 && h.mark <= 22)));
    expect(known.length).toBeGreaterThan(8);
    for (const t of known) {
      const shell = raise(lie, t);
      expect(sound(shell.solid)).toBe(true);
      expect(shell.hard.every(Number.isFinite)).toBe(true);
    }
  });

  it('has the garages, halls and stands that gave way to lanes, and floors above those', () => {
    const near = (x: number, z: number, kind: number): House[] =>
      tiles
        .flatMap((t) => t.houses)
        .filter((h) => h.kind === kind && Math.hypot(h.rings[0]![0]! - x, h.rings[0]![1]! - z) < 90);
    for (const [name, x, z] of [
      ['Beko', -394, 408],
      ['Razlovečko Vostanie', 241, 407],
      ['Judicial Palace', 857, -110],
      ['Ilinden', 2636, 1286],
    ] as const)
      expect(near(x, z, Kind.Garage), name).toHaveLength(1);
    // The arena is one house, with seats all round.
    const arena = tiles.flatMap((t) => t.houses).filter((h) => h.mark === 120);
    expect(arena.map((h) => [h.kind, h.rings.length])).toEqual([[Kind.Stand, 2]]);
    const over = tiles.flatMap((t) => t.houses).filter((h) => h.kind === Kind.Over);
    expect(over.length).toBeGreaterThan(25);
    for (const h of over) {
      const y = new Yard(lie);
      const p = measure(lie, h);
      raiseOver(y, p, { storey: 3, style: 2, wall: [1, 1, 1], roof: [1, 1, 1] });
      for (let i = 0; i < y.hard.length; i += 8)
        expect(y.hard[i + 5]! - p.high, `room below ${p.x}, ${p.z}`).toBeGreaterThan(3.3);
    }
  });

  it('writes the names of shops, schools and hotels on them, in letters it has', () => {
    const names = tiles.flatMap((t) => t.houses.map((h) => h.name)).filter(Boolean);
    expect(names.length).toBeGreaterThan(400);
    const letters = new Set(names.join(''));
    letters.delete(' ');
    expect([...letters].filter((l) => !DOTS[l])).toEqual([]);
  });

  it('has trees as high as they are, and shelters that look at the street', () => {
    const tall = tiles.flatMap((t) => t.trees.map((v) => (v.size * 128) / 9)).sort((a, b) => a - b);
    expect(tall.length).toBeGreaterThan(200000);
    expect(tall[tall.length >> 1]).toBeLessThan(8);
    expect(tall[Math.floor(tall.length * 0.98)]).toBeLessThan(18);
    const roads = lie.edges.filter((e) => e.way <= Way.Service);
    const stops = tiles.flatMap((t) => t.things).filter((t) => t.kind === ThingKind.BusStop);
    expect(stops.length).toBeGreaterThan(300);
    let square = 0;
    for (const s of stops) {
      let best = [Infinity, 0, 0];
      for (const { line } of roads) {
        if (Math.abs(line[0]! - s.x) > 1500 || Math.abs(line[1]! - s.z) > 1500) continue;
        for (let i = 0; i + 3 < line.length; i += 2) {
          const [ax, az, bx, bz] = [line[i]!, line[i + 1]!, line[i + 2]!, line[i + 3]!];
          const [dx, dz] = [bx - ax, bz - az];
          const l2 = dx * dx + dz * dz || 1;
          const u = Math.min(1, Math.max(0, ((s.x - ax) * dx + (s.z - az) * dz) / l2));
          const [ex, ez] = [ax + dx * u - s.x, az + dz * u - s.z];
          const d = Math.hypot(ex, ez);
          if (d < best[0]!) best = [d, ex / (d || 1), ez / (d || 1)];
        }
      }
      if (Math.cos(s.angle) * best[1]! + Math.sin(s.angle) * best[2]! > 0.9) square++;
    }
    expect(square / stops.length).toBeGreaterThan(0.9);
  });

  it('has bridges over the Vardar that lie low, as they do', () => {
    const decks = new Decks(lie);
    const over = decks.runs.filter((r) => /^(Камен мост|Мост )/.test(r.edge.name) && r.s[r.n - 1]! > 60);
    expect(over.length).toBeGreaterThan(5);
    for (const r of over) {
      const top = Math.max(...r.y);
      expect(top - Math.max(r.y[0]!, r.y[r.n - 1]!), r.edge.name).toBeLessThan(5);
    }
    expect(decks.runs.filter((r) => r.bed)).toHaveLength(7);
  });

  it('shows its bridges from outside, with room to walk on them', () => {
    const decks = new Decks(lie);
    for (const [x, z] of [
      [3421, 677],
      [628, 238],
      [-190, -231],
      [3060, -620],
      [10, 10],
    ] as const) {
      const t = around(x, z);
      const mesh = layDecks(lie, decks, t.x0, t.z0, () => Lay.None).mesh!;
      const p = mesh.attributes[0]!.array as Float32Array;
      const at = mesh.index!;
      let [out, all] = [0, 0];
      for (let i = 0; i < at.length; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => at[i + k]! * 3) as [number, number, number];
        const [ux, uy, uz] = [0, 1, 2].map((k) => p[b + k]! - p[a + k]!) as [number, number, number];
        const [vx, vy, vz] = [0, 1, 2].map((k) => p[c + k]! - p[a + k]!) as [number, number, number];
        const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
        const size = Math.hypot(nx, ny, nz);
        // Only the large upright faces at the very edge.
        if (size < 1.2 || Math.abs(ny) > size * 0.3) continue;
        const [mx, my, mz] = [0, 1, 2].map((k) => (p[a + k]! + p[b + k]! + p[c + k]!) / 3) as [
          number,
          number,
          number,
        ];
        const o = decks.over(mx, my + 1.2, mz, 0.7);
        if (!o || o.run.plain) continue;
        const { half, walk, ax, az } = o.run;
        if (Math.abs(o.lat) < half + walk[o.lat > 0 ? 1 : 0] + 0.2) continue;
        all += size;
        if (Math.sign(o.lat) * (nx * ax[o.i]! + nz * az[o.i]!) > 0) out += size;
      }
      expect(all, `${x}, ${z}`).toBeGreaterThan(40);
      expect(out / all, `${x}, ${z}`).toBeGreaterThan(0.8);
    }
    const roomy = decks.runs.filter(
      (r) => r.edge.way === Way.Secondary && !r.edge.link && r.s[r.n - 1]! > 40,
    );
    expect(
      roomy.filter((r) => r.on || r.bed || Math.max(...r.walk) > 1).length / roomy.length,
    ).toBeGreaterThan(0.6);
  });

  it('keeps the ground below its bridges, and kerbs off their lanes', () => {
    const decks = new Decks(lie);
    for (const r of decks.runs) {
      const all = r.s[r.n - 1]!;
      // Outside the map the land is not known.
      if (r.plain || all > 5000) continue;
      for (let i = 0; i < r.n; i++) {
        const [x, z] = [r.x[i]!, r.z[i]!];
        if (r.s[i]! < 2.6 || all - r.s[i]! < 2.6 || Math.abs(x) > 9000 || z < -6500 || z > 7500) continue;
        for (const u of [-0.9, 0, 0.9]) {
          const [px, pz] = [x + r.ax[i]! * r.half * u, z + r.az[i]! * r.half * u];
          const above = lie.height(px, pz) - r.y[i]!;
          if (above < 3) expect(above, `${r.id} at ${x}, ${z}`).toBeLessThan(0.02);
        }
      }
    }
    expect(decks.runs.filter((r) => r.fork).length).toBeGreaterThan(20);
  });

  it('leads streets over the river, not along its bed, and its bridges to both banks', () => {
    const { runs } = new Decks(lie);
    for (const [x, z] of [
      [-4636, -483],
      [-4263, -1804],
      [-8296, -1008],
      [-7554, -177],
      [-5878, -404],
      // Both ends of the bridge of the civilizations.
      [80, 50],
      [36, 109],
    ] as const) {
      const near = runs.some((r) =>
        Array.from(r.x).some(
          (u, i) => i < r.n && Math.hypot(u - x, r.z[i]! - z) < 6 && r.y[i]! > lie.height(x, z) + 1,
        ),
      );
      expect(near, `${x}, ${z}`).toBe(true);
    }
  });

  it('has what the map has got since: a bridge, tracks up Vodno, halls and roofs over the toll', () => {
    const { runs } = new Decks(lie);
    const deck = runs.some((r) =>
      Array.from(r.x).some(
        (u, i) => i < r.n && Math.hypot(u - 5691, r.z[i]! - 2288) < 6 && r.y[i]! > lie.height(5691, 2288) + 4,
      ),
    );
    expect(deck).toBe(true);
    const by = (x: number, z: number): number => {
      let least = Infinity;
      for (const { way, line } of lie.edges) {
        if (way > Way.Track) continue;
        for (let i = 2; i < line.length; i += 2) {
          const [ax, az] = [line[i - 2]!, line[i - 1]!];
          const [dx, dz] = [line[i]! - ax, line[i + 1]! - az];
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
          least = Math.min(least, Math.hypot(ax + dx * t - x, az + dz * t - z));
        }
      }
      return least;
    };
    for (const [x, z] of [
      [-2262, 1135],
      [-2093, 1616],
      [-5222, -7127],
      [814, 9423],
    ] as const)
      expect(by(x, z), `${x}, ${z}`).toBeLessThan(5);
    const at = (x: number, z: number): House[] =>
      around(x, z).houses.filter((h) => {
        const p = measure(lie, h);
        return Math.hypot(p.x - x, p.z - z) < 12;
      });
    expect(at(8982, 133).filter((h) => h.kind === Kind.Works)).toHaveLength(1);
    expect(at(8838, 190).filter((h) => h.kind === Kind.Works)).toHaveLength(1);
    expect(at(-11627, 957).filter((h) => h.kind === Kind.Canopy)).toHaveLength(1);
  });

  it('has houses in the centre as high as the laser of the land registry says', () => {
    for (const [x, z, top] of [
      [-105, 410, 10.3],
      [431, 26, 6.6],
      [-526, 33, 43.5],
      [116, 201, 36.5],
      [-39, 114, 35.9],
      [102, 30, 31.2],
    ] as const) {
      const near = around(x, z).houses.map((h) => ({ h, p: measure(lie, h) }));
      const { p } = near.reduce((a, b) =>
        Math.hypot(a.p.x - x, a.p.z - z) < Math.hypot(b.p.x - x, b.p.z - z) ? a : b,
      );
      expect(p.top - (p.low + p.high) / 2, `${x}, ${z}`).toBeGreaterThan(top - 1);
      expect(p.top - (p.low + p.high) / 2, `${x}, ${z}`).toBeLessThan(top + 1);
    }
    // Fronts that somebody looked at have as many floors as there is room for, and nobody else is told that they were measured.
    const houses = tiles.flatMap((t) => t.houses);
    const sure = houses.filter((h) => h.sure);
    expect(sure.length).toBeGreaterThan(900);
    expect(sure.length).toBeLessThan(1200);
    const fronts = sure.filter((h) => h.look && h.look.floors > 1);
    expect(fronts.length).toBeGreaterThan(150);
    for (const { look, top } of fronts) {
      const step = (top - look!.high) / look!.floors;
      expect(step).toBeGreaterThan(1.9);
      expect(step).toBeLessThan(5);
    }
  });

  it('has no plain house where a monument stands, and no hedge between the pumps', () => {
    const plain = tiles.flatMap((t) => t.houses).filter((h) => !h.mark);
    for (const [x, z] of [
      [-65, 291],
      [-132, 47],
      [50, -24],
      [109, -68],
      [-1283, -325],
      [-1124, -1338],
    ] as const) {
      const on = plain.filter(({ rings: [r] }) => {
        const n = r!.length / 2;
        const mean = (k: number): number => r!.reduce((s, v, i) => (i % 2 === k ? s + v : s), 0) / n;
        return Math.hypot(mean(0) - x, mean(1) - z) < 3;
      });
      expect(on, `${x}, ${z}`).toHaveLength(0);
    }
    for (const t of tiles)
      for (const p of t.pumps)
        for (const { kind, line } of t.fences) {
          if (kind > Fence.Side) continue;
          for (let i = 0; i < line.length; i += 2) {
            const [dx, dz] = [line[i]! - p.x, line[i + 1]! - p.z];
            const u = dx * Math.cos(p.angle) + dz * Math.sin(p.angle);
            const v = dz * Math.cos(p.angle) - dx * Math.sin(p.angle);
            expect(Math.abs(u) < p.long && Math.abs(v) < p.wide, `${p.brand} ${p.x}, ${p.z}`).toBe(false);
          }
        }
  });

  it('hangs two of its footbridges from cables', () => {
    expect(new Decks(lie).runs.filter(isHung)).toHaveLength(2);
  });

  it('has a station up on its viaduct, and the buses below', () => {
    const v = lie.viaduct!;
    expect(v.platforms).toHaveLength(5);
    expect(v.top.s[v.top.n - 1]).toBeGreaterThan(1300);
    const decks = new Decks(lie);
    for (let i = 4; i < v.top.n - 4; i++) {
      const [x, z, y] = [v.top.x[i]!, v.top.z[i]!, v.top.y[i]!];
      expect(y - lie.height(x, z)).toBeGreaterThan(1.5);
      expect(decks.over(x, y + 1, z)).not.toBeNull();
    }
    const t = around(1048, 679);
    const yard = new Yard(lie);
    putStation(lie, t, yard, () => Lay.None);
    trimStation(lie, t, () => yard);
    expect(sound(strip(yard.solid.build()))).toBe(true);
    expect(yard.hard.every(Number.isFinite)).toBe(true);
  });

  it('puts up the centre without a hole in it', () => {
    for (const [x, z] of [
      [-100, 100],
      [150, 60],
      [250, -450],
      [-527, 100],
      [700, -60],
    ] as const) {
      const t = around(x, z);
      const shell = raise(lie, t);
      expect(sound(shell.solid)).toBe(true);
      expect(shell.panes!.index!.length).toBeGreaterThan(500);
      expect(shell.hard.every(Number.isFinite)).toBe(true);
      const g = new GeoBuilder();
      trim(lie, t, () => g);
      expect(sound(strip(g.build()))).toBe(true);
      expect(sound(layStreets(lie, t, lay(t)).paved)).toBe(true);
    }
  });

  it('has gardens with gates, wires over the lanes, and none of it on the road', () => {
    const count = (kind: number): number =>
      tiles.reduce((n, t) => n + t.fences.filter((f) => f.kind === kind).length, 0);
    expect(count(Fence.Gate)).toBeGreaterThan(15000);
    expect(count(Fence.Side)).toBeGreaterThan(15000);
    expect(count(Fence.Line)).toBeGreaterThan(1000);
    expect(tiles.flatMap((t) => t.lamps).filter((l) => l.kind === LampKind.Pole).length).toBeGreaterThan(
      5000,
    );
    expect(tiles.some((t) => t.land.includes(Land.Block))).toBe(true);
    let [all, bad] = [0, 0];
    for (const [x, z] of [
      [301, 1895],
      [812, -1490],
      [-4305, -879],
    ] as const) {
      const t = around(x, z);
      const laid = lay(t);
      for (const { kind, line } of t.fences) {
        if (kind < Fence.Rail || kind > Fence.Side) continue;
        for (let i = 0; i + 3 < line.length; i += 2)
          for (const u of [0.1, 0.5, 0.9]) {
            const [px, pz] = [0, 1].map((k) => line[i + k]! + (line[i + 2 + k]! - line[i + k]!) * u);
            const [a, b] = [Math.floor((px! - t.x0) * 2), Math.floor((pz! - t.z0) * 2)];
            if (a < 0 || b < 0 || a >= LAID || b >= LAID) continue;
            all++;
            if (laid[b * LAID + a] === Lay.Road) bad++;
          }
      }
      const yard = new Yard(lie);
      enclose(lie, t, () => yard);
      expect((yard.solid.build().getAttribute('position').array as Float32Array).every(Number.isFinite)).toBe(
        true,
      );
      expect(yard.hard.every(Number.isFinite)).toBe(true);
    }
    expect(all).toBeGreaterThan(1000);
    expect(bad / all).toBeLessThan(0.002);
  });

  it('has containers, posters and kiosks about its streets', () => {
    const things = tiles.flatMap((t) => t.things);
    for (const [kind, least] of [
      [ThingKind.Container, 1000],
      [ThingKind.Billboard, 150],
      [ThingKind.Kiosk, 50],
    ] as const)
      expect(things.filter((t) => t.kind === kind).length, `kind ${kind}`).toBeGreaterThan(least);
  });

  it('has what was seen along its streets: signs, posters, boxes of wires, and shops', () => {
    const things = tiles.flatMap((t) => t.things);
    for (const [kind, least] of [
      [ThingKind.Sign, 2000],
      [ThingKind.Panel, 300],
      [ThingKind.Cabinet, 1500],
    ] as const)
      expect(things.filter((t) => t.kind === kind).length, `kind ${kind}`).toBeGreaterThan(least);
    for (const t of things) if (t.kind === ThingKind.Sign) expect(SIGNS[Math.round(t.r * 4)]).toBeDefined();
    const houses = tiles.flatMap((t) => t.houses);
    expect(houses.filter((h) => h.shops).length).toBeGreaterThan(2000);
    expect(houses.filter((h) => h.shops === false).length).toBeGreaterThan(20000);
    const t = around(301, 420);
    const yard = new Yard(lie);
    putPosts(lie, t, () => yard);
    expect(sound(strip(yard.solid.build()))).toBe(true);
    expect(yard.hard.every(Number.isFinite)).toBe(true);
  });

  it('has greenhouses among the fields by Saraj, and family houses in Shuto Orizari', () => {
    const near = (x0: number, z0: number, x1: number, z1: number): House[] =>
      tiles
        .flatMap((t) => t.houses)
        .filter(({ rings: [r] }) => r![0]! > x0 && r![0]! < x1 && r![1]! > z0 && r![1]! < z1);
    const plastic = tiles.flatMap((t) => t.houses).filter((h) => h.kind === Kind.Tunnel);
    expect(plastic.length).toBeGreaterThan(1500);
    // None in the city itself.
    expect(near(-3000, -2000, 3000, 2000).some((h) => h.kind === Kind.Tunnel)).toBe(false);
    const shuto = near(-1500, -5200, -300, -4200);
    expect(shuto.filter((h) => h.kind === Kind.House).length).toBeGreaterThan(1000);
    const shell = raise(lie, around(-764, -4770));
    expect(sound(shell.solid!)).toBe(true);
    expect(shell.hard.every(Number.isFinite)).toBe(true);
  });

  it('has the houses of the middle as somebody saw them', () => {
    const houses = tiles.flatMap((t) => t.houses);
    // Counted once for all of them, as there are very many houses.
    const seen = new Map<House['look'], number>();
    for (const { look } of houses) seen.set(look, (seen.get(look) ?? 0) + 1);
    for (const { x, z, look } of LOOKS) expect(seen.get(look), `the house at ${x}, ${z}`).toBe(1);
    // Small ones are as high as that many storeys.
    const middle = (h: House): [number, number] => {
      const r = h.rings[0]!;
      const mean = (o: number): number =>
        r.reduce((sum, v, i) => (i % 2 === o ? sum + v : sum), 0) / (r.length / 2);
      return [mean(0), mean(1)];
    };
    const small = new Map<number, [number, number][]>();
    for (const h of houses) {
      if (h.look) continue;
      const list = small.get(h.top);
      if (list) list.push(middle(h));
      else small.set(h.top, [middle(h)]);
    }
    for (const [x, z, storeys] of HOMES)
      // In the middle of the city they were measured since.
      if (!measured(x, z))
        expect(
          small.get(storeys * 2.9 + 0.5)?.some(([mx, mz]) => Math.hypot(mx - x, mz - z) < 25),
          `the small house at ${x}, ${z}`,
        ).toBe(true);
    // Schools have a front of their own, also those that nobody has written down.
    expect(houses.filter((h) => h.look?.order === 'school').length).toBeGreaterThan(150);
    // The City Wall goes on all the way round, also where nobody has been.
    expect(houses.filter((h) => h.look?.order === 'city').length).toBeGreaterThan(25);
    const t = around(-196, 211);
    const near = new GeoBuilder();
    trim(lie, t, () => near);
    const shell = raise(lie, t);
    for (const g of [shell.panes!, shell.solid!, strip(near.build())]) expect(sound(g)).toBe(true);
    // Nobody has a garden wall before a shop window.
    const [x, z] = [-173, 267];
    const walled = t.fences.filter(({ kind }) => kind >= Fence.Rail && kind < Fence.Line);
    for (const { line } of walled)
      for (let i = 0; i < line.length; i += 2)
        expect(Math.hypot(line[i]! - x, line[i + 1]! - z)).toBeGreaterThan(8);
  });

  it('paints houses in the colours of their neighbourhood', () => {
    const tones = lie.tones!;
    expect(tones.size).toBeGreaterThan(1000);
    expect(tones.at(-9000, 7600, 1)).toBeNull();
    let [seen, blue] = [0, 0];
    for (let x = -3000; x < 4000; x += 90)
      for (let z = -2000; z < 2500; z += 90) {
        const c = tones.at(x, z, x + z);
        if (!c) continue;
        seen++;
        expect(c.every((v) => v > 0 && v <= 1)).toBe(true);
        if (c[2] > c[0] * 1.25) blue++;
      }
    expect(seen).toBeGreaterThan(1500);
    expect(blue / seen).toBeLessThan(0.02);
  });

  it('has a quay on both banks of the Vardar: a walk by the water, a wall, and the city above', () => {
    const quay = lie.quay!;
    expect(quay.banks).toHaveLength(2);
    for (const b of quay.banks) {
      expect(b.stairs.length).toBeGreaterThan(5);
      let walled = 0;
      for (let s = 40; s < (b.n - 2) * b.step; s += 17) {
        if (b.mix(b.wall, s) < 1 || b.mix(b.fade, s) < 1 || b.bridged(s, 12) || b.stair(s, 6)) continue;
        // Before the main square there are stairs instead, and the wall next to them is lower.
        if (b.toOpen(s) < 60) continue;
        const h = (d: number): number => lie.height(...b.at(s, d));
        const water = lie.level(...b.at(s, 0));
        expect(h(5) - water).toBeGreaterThan(1);
        expect(h(12) - h(5)).toBeGreaterThan(2);
        expect(h(-8)).toBeLessThan(water);
        walled++;
      }
      expect(walled).toBeGreaterThan(20);
      // One can walk all the way down each of the stairs.
      for (const t of b.stairs) {
        const [top, foot] = [t.from + 0.1, t.to - 0.1].map((s) => lie.height(...b.at(s, WALL - WIDE / 2)));
        expect(top! - foot!).toBeGreaterThan(2);
        for (let s = t.from; s < t.to - 0.5; s += 0.5) {
          const [p, q] = [s, s + 0.5].map((v) => lie.height(...b.at(v, WALL - WIDE / 2)));
          expect(Math.abs(p! - q!)).toBeLessThan(0.45);
        }
      }
    }
    const t = around(-150, -200);
    const yard = new Yard(lie);
    buildQuay(lie, t, yard);
    trimQuay(lie, t, () => yard);
    expect(yard.solid.empty).toBe(false);
    expect(sound(strip(yard.solid.build()))).toBe(true);
  });

  it('lays out Macedonia Square, with stairs down to the river on both sides of the bridge', () => {
    const at = (a: number, v: number): number => lie.height(...ofSquare(a, v));
    // Level enough to walk over, fountains and all.
    for (let v = -20; v <= 20; v += 5)
      for (let a = -40; a < 60; a += 2) expect(Math.abs(at(a + 2, v) - at(a, v))).toBeLessThan(0.12);
    for (const v of [-20, 20]) {
      expect(at(-46, v) - at(-80, v)).toBeGreaterThan(1.4);
      expect(at(-82, v) - lie.level(...ofSquare(-100, v))).toBeGreaterThan(1);
      for (let a = -40; a > -82; a -= 0.5) expect(Math.abs(at(a, v) - at(a - 0.5, v))).toBeLessThan(0.25);
    }
    // The bridge comes in over them.
    expect(at(-65, -1.2) - at(-65, 10)).toBeGreaterThan(2);

    const t = around(-110, 96);
    // The avenue under the trees is free from end to end.
    const { hard } = raise(lie, t);
    for (let a = -30; a < 25; a += 1) {
      const [x, z] = ofSquare(a, 29.6);
      for (let i = 0; i < hard.length; i += 8)
        expect(Math.hypot(hard[i]! - x, hard[i + 1]! - z)).toBeGreaterThan(Math.min(hard[i + 2]!, 1));
    }
    expect(t.trees.filter((q) => q.kind === PLANTED.Blossom)).toHaveLength(32);
    const yard = new Yard(lie);
    for (const p of PIECES) p.build(yard, p, lie.height(p.x, p.z));
    expect(sound(strip(yard.solid.build()))).toBe(true);
    const paint = new GeoBuilder();
    inlay(new Drape(lie, paint), 0.17);
    expect(sound(strip(paint.build()))).toBe(true);
    // A sun with eight rays.
    expect(sun(0, 0)).toBe(true);
    expect(sun(0.31, 0)).toBe(false);
    for (let i = 0; i < 8; i++) {
      const [c, s] = [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)];
      expect(sun(c * 0.8, s * 0.8)).toBe(true);
      const [e, f] = [Math.cos(((i + 0.5) * Math.PI) / 4), Math.sin(((i + 0.5) * Math.PI) / 4)];
      expect(sun(e * 0.8, f * 0.8)).toBe(false);
    }
  });

  it('gives the boulevards the lanes they have', () => {
    const wide = lie.edges.filter(
      (e) => /Партизански одреди|Булевар Србија/.test(e.name) && e.oneway && e.way <= Way.Tertiary,
    );
    expect(wide.length).toBeGreaterThan(40);
    expect(wide.filter((e) => latsOf(e).length >= 2).length / wide.length).toBeGreaterThan(0.9);
    /** How many lanes there are both ways together, over most of the length of a street within a box. */
    const most = (name: string, x0: number, z0: number, x1: number, z1: number): number => {
      const long = new Map<number, number>();
      for (const e of lie.edges) {
        const [x, z] = [e.line[0]!, e.line[1]!];
        if (!e.name.includes(name) || e.link || x < x0 || x > x1 || z < z0 || z > z1) continue;
        const l = e.line;
        let far = 0;
        for (let i = 2; i < l.length; i += 2) far += Math.hypot(l[i]! - l[i - 2]!, l[i + 1]! - l[i - 1]!);
        const n = e.lanes[0] + e.lanes[1];
        long.set(n, (long.get(n) ?? 0) + far);
      }
      return [...long].sort((a, b) => b[1] - a[1])[0]![0];
    };
    expect(most('Партизански одреди', -1700, -600, -500, 0)).toBe(3);
    expect(most('Методија Андонов Ченто', 5000, -1600, 6400, -700)).toBe(2);
    expect(most('Борис Трајковски', 2600, 2900, 4800, 5000)).toBe(4);
    // With more lanes one way than the other they still lie side by side, within the kerbs.
    const uneven = lie.edges.filter((e) => e.lanes[1] && e.lanes[0] !== e.lanes[1]);
    expect(uneven.length).toBeGreaterThan(20);
    for (const e of uneven) {
      const all = [...latsOf(e), ...latsOf(e, true).map((l) => -l)].sort((a, b) => a - b);
      expect(all[0]!).toBeGreaterThan(-e.width / 2 + 1);
      expect(all[all.length - 1]!).toBeLessThan(e.width / 2 - 1);
      for (let i = 1; i < all.length; i++) expect(all[i]! - all[i - 1]!).toBeGreaterThan(2.4);
    }
  });

  it('has bus lanes, and lamps, hedges and posts along its boulevards, none of them on the road', () => {
    const paint = tiles.flatMap((t) => t.stripes);
    expect(paint.filter((s) => s.kind === Stripe.BusLane).length).toBeGreaterThan(50);
    expect(paint.filter((s) => s.kind === Stripe.Buses).length).toBeGreaterThan(30);
    const lamps = tiles.flatMap((t) => t.lamps);
    expect(lamps.filter((l) => l.kind === LampKind.Twin || l.kind === LampKind.Sign).length).toBeGreaterThan(
      700,
    );
    expect(tiles.flatMap((t) => t.fences).filter((f) => f.kind >= Fence.Screen).length).toBeGreaterThan(20);
    let [all, bad] = [0, 0];
    for (const [x, z] of [
      [-1500, -360],
      [580, -330],
      [850, 468],
      [2790, 2000],
    ] as const) {
      const t = around(x, z);
      const laid = lay(t);
      for (const { x, z } of [
        ...t.lamps.filter((l) => l.kind >= LampKind.Arm),
        ...t.things.filter((b) => b.kind === ThingKind.Bollard),
      ]) {
        all++;
        const [a, b] = [Math.floor((x - t.x0) * 2), Math.floor((z - t.z0) * 2)];
        if (laid[b * LAID + a] === Lay.Road) bad++;
      }
      const yard = new Yard(lie);
      enclose(lie, t, () => yard);
      expect(yard.hard.every(Number.isFinite)).toBe(true);
    }
    expect(all).toBeGreaterThan(200);
    expect(bad / all).toBeLessThan(0.02);
  });

  it('tells drivers at crossings where to stop, which lane to take and what is ahead', () => {
    const paint = tiles.flatMap((t) => t.stripes);
    const many = (ok: (kind: number) => boolean): number => paint.filter((s) => ok(s.kind)).length;
    expect(many((k) => k === Stripe.Stop)).toBeGreaterThan(300);
    expect(many((k) => k === Stripe.Yield)).toBeGreaterThan(300);
    expect(many((k) => k > Stripe.Arrow && k <= Stripe.Arrow + 7)).toBeGreaterThan(800);
    const signs = tiles.flatMap((t) => t.signs);
    expect(signs.length).toBeGreaterThan(100);
    for (const s of signs) {
      expect(s.rows.length).toBeGreaterThan(0);
      for (const r of s.rows) expect(r.text.length).toBeGreaterThan(0);
    }
  });

  it('starts out in the open, not in a house', () => {
    for (const id of SKOPJE_SPAWNS) {
      if (!FROM[id].free) continue;
      const { x, z } = world.spawn(id);
      const t = around(x, z);
      const size = 1024;
      const built = new Uint8Array(size * size);
      for (const h of t.houses) fill(h.rings, t.x0, t.z0, 2, size, (a, b) => built.fill(1, a, b));
      for (let dx = -4; dx <= 4; dx++)
        for (let dz = -4; dz <= 4; dz++) {
          const [i, j] = [Math.floor((x + dx - t.x0) * 2), Math.floor((z + dz - t.z0) * 2)];
          if (i >= 0 && j >= 0 && i < size && j < size) expect(built[j * size + i], id).toBe(0);
        }
    }
  });

  it('starts on solid ground, and has places that can be driven to', () => {
    for (const id of SKOPJE_SPAWNS) {
      expect(mapOf(id)).toBe('skopje');
      expect(Number.isFinite(lie.height(FROM[id].x, FROM[id].z))).toBe(true);
    }
    const drive = lie.edges.filter((e) => e.way <= Way.Service);
    for (const s of SIGHTS) {
      let near = Infinity;
      for (const e of drive)
        for (let i = 0; i < e.line.length; i += 2)
          near = Math.min(near, Math.hypot(e.line[i]! - s.x, e.line[i + 1]! - s.z));
      expect(near, s.id).toBeLessThan(s.r + 10);
    }
  });

  it.each(SKOPJE_COURSES)('has a way round for the race $id', (course) => {
    expect(streets.route(course.via)).not.toBeNull();
    const track = new Track(course, streets);
    expect(track.length).toBeGreaterThan(3000);
    expect([...track.bend].every(Number.isFinite)).toBe(true);
  });

  it('has the zoo and the city park, with their animals behind fences and their lakes below the grass', () => {
    const within = (ring: readonly (readonly [number, number])[], x: number, z: number): boolean =>
      ring.reduce((inside, [ax, az], i) => {
        const [bx, bz] = ring[(i + 1) % ring.length]!;
        return az > z !== bz > z && x < ax + ((bx - ax) * (z - az)) / (bz - az) ? !inside : inside;
      }, false);
    expect(PENS.length).toBe(30);
    for (const p of PENS) {
      expect(p.who.length).toBeGreaterThan(0);
      for (const [[x, z]] of p.who) expect(within(p.ring, x, z), `animal at ${x}, ${z}`).toBe(true);
    }
    for (const m of [...ZOO, ...PARK]) {
      const [yard, near] = [new Yard(lie), new GeoBuilder()];
      const h = lie.height(m.x, m.z);
      m.build(yard, m, h);
      m.detail?.(near, m, h, lie);
      for (const g of [yard.solid, near])
        if (!g.empty) expect(sound(strip(g.build())), `${m.x}, ${m.z}`).toBe(true);
    }
    // A step down from the grass, and nothing grows in it.
    for (const [x, z] of [
      [-1221, -1338],
      [-1459, -1549],
      [-1135, -1264],
    ] as const) {
      expect(lie.level(x, z)).toBeGreaterThan(lie.height(x, z) + 0.8);
      const t = around(x, z);
      expect(lay(t)[Math.floor((z - t.z0) * 2) * LAID + Math.floor((x - t.x0) * 2)]).toBe(Lay.Water);
      for (const q of t.trees)
        if (Math.hypot(q.x - x, q.z - z) < 60)
          expect(lie.height(q.x, q.z)).toBeGreaterThan(lie.level(x, z) - 0.6);
    }
    expect(lie.height(-1135, -1240) - lie.level(-1135, -1264)).toBeLessThan(3.2);
    // The alley of planes is higher than any other trees.
    const planes = around(-900, -930).trees.filter((q) => q.kind === PLANTED.Great);
    expect(planes.length).toBeGreaterThan(30);
  });

  it('has the square with the fountain a flight of steps above the street, and nothing in the way up', () => {
    expect(raised(...ofPlateau(20, -11))).toBeCloseTo(RISE, 5);
    for (const w of [-30, -15, FLIGHT.w, 0, 10])
      expect(raised(...ofPlateau(-10, w)), `street at ${w}`).toBeLessThan(0.1);
    // A car gets up the steps, and nowhere is there a cliff.
    for (let u = -12; u < 84; u += 0.5)
      for (let w = -46; w < 28; w += 0.5) {
        const h = raised(...ofPlateau(u, w));
        for (const next of [ofPlateau(u + 0.5, w), ofPlateau(u, w + 0.5)])
          expect(Math.abs(raised(...next) - h)).toBeLessThan(0.75);
      }
    const yard = new Yard(lie);
    for (const m of PARK) m.build(yard, m, lie.height(m.x, m.z));
    for (let u = -9; u < 6; u += 0.5) {
      const [x, z] = ofPlateau(u, FLIGHT.w);
      for (let i = 0; i < yard.hard.length; i += 8) {
        const [hx, hz, wide, deep] = yard.hard.slice(i, i + 4) as [number, number, number, number];
        expect(Math.hypot(x - hx, z - hz)).toBeGreaterThan(Math.min(wide, deep) + 1);
      }
    }
    // And up the wide steps from the lane of the taxis, all the way across.
    for (let u = SIDE.u - 6; u <= SIDE.u + 6; u += 1)
      for (let w = SIDE.w - 5; w < SIDE.w + 5; w += 0.5) {
        const [x, z] = ofPlateau(u, w);
        for (let i = 0; i < yard.hard.length; i += 8) {
          const [hx, hz, wide, deep] = yard.hard.slice(i, i + 4) as [number, number, number, number];
          expect(Math.hypot(x - hx, z - hz)).toBeGreaterThan(Math.min(wide, deep) + 1);
        }
      }
  });

  it('lets cars into the zoo by its gates, and nowhere else through the wall', () => {
    const yard = new Yard(lie);
    for (const m of [...ZOO, ...PARK, ...BEFORE]) m.build(yard, m, lie.height(m.x, m.z));
    const gate = around(-1346, -986).houses.find((h) => h.mark === 104)!;
    zooHouse(yard, measure(lie, gate));
    const [x0, z0, step, wide, deep] = [-1600, -1340, 0.5, 1200, 1040];
    const shut = new Uint8Array(wide * deep);
    /** All that is closer to a box than half the width of a car. */
    const bar = (x: number, z: number, hx: number, hz: number, angle: number): void => {
      const [c, s, pad] = [Math.cos(angle), Math.sin(angle), 1.1];
      const r = Math.hypot(hx, hz) + pad;
      for (let j = Math.max(0, Math.ceil((z - r - z0) / step)); j < deep && z0 + j * step < z + r; j++)
        for (let i = Math.max(0, Math.ceil((x - r - x0) / step)); i < wide && x0 + i * step < x + r; i++) {
          const [dx, dz] = [x0 + i * step - x, z0 + j * step - z];
          if (Math.abs(dx * c + dz * s) < hx + pad && Math.abs(dz * c - dx * s) < hz + pad)
            shut[j * wide + i] = 1;
        }
    };
    for (let i = 0; i < yard.hard.length; i += 8) {
      const at = yard.hard.slice(i, i + 5) as [number, number, number, number, number];
      // A car goes below what begins higher up than its roof.
      if (yard.hard[i + 5]! < lie.height(at[0], at[1]) + 2.4) bar(...at);
    }
    const seen = new Set<Tile>();
    for (const [x, z] of [
      [-1590, -1300],
      [-1590, -900],
      [-1300, -1300],
      [-1300, -900],
      [-1010, -1300],
      [-1010, -900],
    ] as const)
      seen.add(around(x, z));
    for (const t of seen)
      // The house at the gate has two ways through, and says itself where it is solid.
      for (const h of t.houses.filter((h) => h.mark !== 104))
        for (const r of h.rings)
          for (let i = 0; i < r.length; i += 2) {
            const [ax, az, bx, bz] = [r[i]!, r[i + 1]!, r[(i + 2) % r.length]!, r[(i + 3) % r.length]!];
            const l = Math.hypot(bx - ax, bz - az);
            bar((ax + bx) / 2, (az + bz) / 2, l / 2, 0.2, Math.atan2(bz - az, bx - ax));
          }
    const cell = (x: number, z: number): number =>
      Math.round((z - z0) / step) * wide + Math.round((x - x0) / step);
    const reached = (from: number): Uint8Array => {
      const got = new Uint8Array(wide * deep);
      const todo = [from];
      got[from] = 1;
      while (todo.length) {
        const at = todo.pop()!;
        const i = at % wide;
        for (const n of [i ? at - 1 : -1, i < wide - 1 ? at + 1 : -1, at - wide, at + wide])
          if (n >= 0 && n < got.length && !got[n] && !shut[n]) {
            got[n] = 1;
            todo.push(n);
          }
      }
      return got;
    };
    const place = (g: (typeof GATES)[number], v: number): number =>
      cell(g.x - v * Math.sin(g.angle), g.z + v * Math.cos(g.angle));
    const street = cell(-1240, -900);
    // By the lake, by the giraffe, and by the lions.
    const inside = [cell(-1310, -1040), cell(-1165, -1075), cell(-1222, -938)];
    const open = reached(street);
    for (const g of GATES) for (const v of [-3, 0, 3]) expect(shut[place(g, v)], `gate at ${g.x}`).toBe(0);
    for (const at of inside) expect(open[at]).toBe(1);
    // One can drive in below the house with the sign too, when the gates are closed.
    for (const g of GATES) bar(g.x, g.z, g.half, 0.15, g.angle);
    const below = reached(street);
    for (const at of inside) expect(below[at]).toBe(1);
    // With that shut as well nobody gets in: the wall goes all the way round.
    for (const [u0, u1] of PASSAGES) {
      const [u, c, s] = [(u0 + u1) / 2, Math.cos(FRONT.angle), Math.sin(FRONT.angle)];
      bar(FRONT.x + u * c, FRONT.z + u * s, (u1 - u0) / 2, 0.15, FRONT.angle);
    }
    const closed = reached(street);
    for (const at of inside) expect(closed[at]).toBe(0);
    expect(WALLS.length).toBeGreaterThan(8);
  });

  it('has building sites behind hoardings, and statues, none of them on a street', () => {
    const roads = new Set<number>([Lay.Road, Lay.Lot]);
    const on = (t: Tile, laid: Uint8Array, x: number, z: number): number =>
      laid[Math.floor((z - t.z0) * 2) * LAID + Math.floor((x - t.x0) * 2)]!;
    let sites = 0;
    for (const old of tiles) {
      const tile = { ...old, land: old.land.slice() };
      clearSites(tile);
      const yard = new Yard(lie);
      putSites(tile, yard);
      if (yard.solid.empty) continue;
      sites++;
      expect(sound(strip(yard.solid.build()))).toBe(true);
      const laid = lay(tile);
      for (let i = 0; i < yard.hard.length; i += 8) {
        const [x, z, hx, hz, angle] = yard.hard.slice(i, i + 5) as [number, number, number, number, number];
        for (const u of [-1, 0, 1])
          for (const v of [-1, 0, 1]) {
            const [a, b] = [hx * u * 0.9, hz * v * 0.9];
            const px = x + a * Math.cos(angle) - b * Math.sin(angle);
            const pz = z + a * Math.sin(angle) + b * Math.cos(angle);
            if (around(px, pz) !== old) continue;
            expect(roads.has(on(tile, laid, px, pz)), `in the way at ${px}, ${pz}: ${hx} by ${hz}`).toBe(
              false,
            );
          }
      }
      for (const q of tile.trees) expect(onSite(q.x, q.z)).toBe(false);
    }
    expect(sites).toBeGreaterThan(30);
    for (const m of STATUES) {
      const yard = new Yard(lie);
      m.build(yard, m, lie.height(m.x, m.z));
      expect(sound(strip(yard.solid.build())), `${m.x}, ${m.z}`).toBe(true);
      const t = around(m.x, m.z);
      expect(roads.has(on(t, lay(t), m.x, m.z)), `statue at ${m.x}, ${m.z}`).toBe(false);
    }
  });

  it('has every stadium once and whole, and nothing on the pitch of the national arena', () => {
    const count: Record<number, number> = { 124: 2 };
    for (const m of Object.keys(STADIUMS).map(Number)) {
      const at = tiles.flatMap((t) => t.houses.filter((h) => h.mark === m));
      expect(at.length, `stand ${m}`).toBe(count[m] ?? 1);
      for (const h of at) {
        const yard = new Yard(lie);
        const plot = measure(lie, h);
        STADIUMS[m]!(yard, plot);
        expect(sound(strip(yard.solid.build())), `stand ${m}`).toBe(true);
        expect(yard.hard.length).toBeGreaterThan(0);
        if (m !== 120) continue;
        for (let i = 0; i < yard.hard.length; i += 8)
          expect(Math.hypot(yard.hard[i]! + 634, yard.hard[i + 1]! + 960)).toBeGreaterThan(50);
      }
    }
    // The forty slices that the arena was cut into before.
    const left = tiles.flatMap((t) => t.houses.filter((h) => h.kind === Kind.Stand && !h.mark));
    for (const h of left) {
      const { x, z } = measure(lie, h);
      expect(Math.hypot(x + 634, z + 960)).toBeGreaterThan(130);
    }
    let nets = 0;
    for (const t of tiles) {
      const yard = new Yard(lie);
      putNets(t, yard);
      if (!yard.solid.empty) nets++;
    }
    expect(nets).toBe(3);
  });

  it('has each notable house once and whole, as high as in photographs and with walls that stop a car', () => {
    const high: Record<number, [number, number]> = {
      ...{ 76: [13, 16], 77: [20, 25], 81: [50, 64], 87: [22, 28], 129: [32, 37], 130: [41, 48] },
      ...{ 131: [12, 14], 132: [31, 36], 133: [10, 15], 134: [29, 32], 135: [8, 13] },
    };
    expect(Object.keys(high)).toEqual(Object.keys(NOTABLE));
    for (const m of Object.keys(NOTABLE).map(Number)) {
      const at = tiles.flatMap((t) => t.houses.filter((h) => h.mark === m));
      expect(at.length, `house ${m}`).toBe(1);
      const yard = new Yard(lie);
      const plot = measure(lie, at[0]!);
      NOTABLE[m]!(yard, plot);
      const shell = strip(yard.solid.build());
      expect(sound(shell), `house ${m}`).toBe(true);
      expect(yard.hard.length).toBeGreaterThan(0);
      expect(yard.hard.every(Number.isFinite)).toBe(true);
      const points = shell.attributes[0]!.array as Float32Array;
      let top = -Infinity;
      for (let i = 1; i < points.length; i += 3) top = Math.max(top, points[i]!);
      expect(top - plot.high, `house ${m}`).toBeGreaterThan(high[m]![0]);
      expect(top - plot.high, `house ${m}`).toBeLessThan(high[m]![1]);
    }
  });
});
