import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import sanFrancisco from '../src/cities/san-francisco.json';
import skopje from '../src/cities/skopje.json';
import type * as Lying from '../src/skopje/lie';
import type * as Reading from '../src/skopje/read';
import type * as Tiling from '../src/skopje/tile';

/** All cities apart from Skopje, which has tests of its own: only what has to hold before any landmark is built. */
describe('The file of each city', () => {
  it.each([skopje, sanFrancisco])('$name has a frame that the squares fit into', ({ area, id }) => {
    expect((area.x1 - area.x0) % 1024).toBe(0);
    expect((area.z1 - area.z0) % 1024).toBe(0);
    expect(Math.abs(area.x0 % 512)).toBe(0);
    expect(Math.abs(area.z0 % 512)).toBe(0);
    expect(existsSync(`public/${id}/city.sk`)).toBe(true);
  });

  it('leaves Skopje where it always was', () => {
    expect(skopje.area).toEqual({ x0: -23552, x1: 17408, z0: -18944, z1: 9728 });
    expect(skopje.town).toEqual({ x0: -9216, x1: 9216, z0: -6656, z1: 7680 });
    expect(skopje.floor).toBe(200);
  });
});

describe('San Francisco', () => {
  const { middle, area, floor } = sanFrancisco;
  const kx = 111320 * Math.cos((middle.lat * Math.PI) / 180);
  const at = (lat: number, lon: number): [number, number] => [
    (lon - middle.lon) * kx,
    -(lat - middle.lat) * 111132,
  ];
  const open = (name: string): Uint8Array =>
    new Uint8Array(gunzipSync(readFileSync(`public/san-francisco/${name}`)));
  let game: typeof Lying & typeof Tiling & typeof Reading;
  let lie: Lying.Lie;

  beforeAll(async () => {
    vi.stubEnv('VITE_CITY', 'san-francisco');
    vi.resetModules();
    const [a, b, c] = await Promise.all([
      import('../src/skopje/lie'),
      import('../src/skopje/tile'),
      import('../src/skopje/read'),
    ]);
    game = { ...a, ...b, ...c };
    lie = new game.Lie(open('city.sk'));
  });
  afterAll(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  /** Metres over the sea. */
  const high = (lat: number, lon: number): number => lie.land(...at(lat, lon)) + floor;

  it('names its own quarters on the map, and none of Skopje', async () => {
    const { LABELS } = await import('../src/skopje/plan');
    expect(LABELS.map((l) => l.text)).toContain('Chinatown');
    expect(LABELS.map((l) => l.text)).not.toContain('Centar');
    for (const { x, z } of LABELS) {
      expect(x > area.x0 && x < area.x1).toBe(true);
      expect(z > area.z0 && z < area.z1).toBe(true);
    }
  });

  it('has the frame of its own file, and every square of it', () => {
    expect(game.AREA).toEqual(area);
    expect(readdirSync('public/san-francisco').filter((f) => /^\d+-\d+\.sk$/.test(f))).toHaveLength(225);
  });

  it('has its hills as high as they were measured', () => {
    // Coit Tower, the top of Nob Hill, and the foot of Market Street, after the survey of 2023.
    expect(high(37.80239, -122.40582)).toBeGreaterThan(75);
    expect(high(37.7925, -122.4115)).toBeGreaterThan(85);
    expect(high(37.7949, -122.3948)).toBeLessThan(6);
    // Twin Peaks, the beach, and the hills of Marin, which come from a coarser source.
    expect(high(37.75158, -122.44771)).toBeGreaterThan(265);
    expect(high(37.7595, -122.5112)).toBeLessThan(12);
    expect(high(37.8275, -122.4995)).toBeGreaterThan(150);
  });

  it('has streets as steep as they are, and none that no car could climb', () => {
    let steepest = 0;
    for (const e of lie.edges) {
      if (e.way > 7 || e.deck) continue;
      const l = e.line;
      const [x0, z0, x1, z1] = [l[0]!, l[1]!, l[l.length - 2]!, l[l.length - 1]!];
      const long = Math.hypot(x1 - x0, z1 - z0);
      if (long < 60 || !lie.inside(x0, z0) || !lie.inside(x1, z1)) continue;
      steepest = Math.max(steepest, Math.abs(lie.land(x1, z1) - lie.land(x0, z0)) / long);
    }
    expect(steepest).toBeGreaterThan(0.2);
    expect(steepest).toBeLessThan(0.36);
  });

  it('has its towers and its landmarks', async () => {
    let [houses, top] = [0, 0];
    const marks: number[] = [];
    for (let sz = 0; sz < game.TILES_Z / 2; sz++)
      for (let sx = 0; sx < game.TILES_X / 2; sx++) {
        const r = new game.Reader(open(`${sx}-${sz}.sk`));
        for (let k = 0; k < 4; k++) {
          const tile = game.readTile(sx * 2 + (k % 2), sz * 2 + (k >> 1), r.raw(r.vu()));
          houses += tile.houses.length;
          for (const h of tile.houses) {
            top = Math.max(top, h.top);
            if (h.mark) marks.push(h.mark);
          }
        }
      }
    expect(houses).toBeGreaterThan(150_000);
    expect(top).toBeCloseTo(326, 0);
    // Each landmark stands here, and every number has something built for it.
    const { GOLDEN } = await import('../src/skopje/golden');
    expect([...new Set(marks)].sort((a, b) => a - b)).toEqual(Object.keys(GOLDEN).map(Number));
  });

  it('has something to show for all that stands by the kerb', async () => {
    const { SIGNS } = await import('../src/skopje/signpost');
    const { ThingKind } = game;
    const seen = new Set<number>();
    for (let sz = 0; sz < game.TILES_Z / 2; sz++)
      for (let sx = 0; sx < game.TILES_X / 2; sx++) {
        const r = new game.Reader(open(`${sx}-${sz}.sk`));
        for (let k = 0; k < 4; k++)
          for (const t of game.readTile(sx * 2 + (k % 2), sz * 2 + (k >> 1), r.raw(r.vu())).things) {
            seen.add(t.kind);
            if (t.kind === ThingKind.Sign) expect(SIGNS[Math.round(t.r * 4)]).toBeDefined();
          }
      }
    for (const kind of [ThingKind.Hydrant, ThingKind.Meter, ThingKind.Mailbox, ThingKind.Sign])
      expect(seen).toContain(kind);
  });

  it('knows the colours of its walls, and has no quay', () => {
    expect(lie.tones!.size).toBeGreaterThan(150);
    expect(lie.quay).toBeNull();
  });

  it('has both decks of the Bay Bridge high over the water, one above the other', () => {
    const over = lie.edges
      .filter((e) => e.deck && e.oneway && e.way === 0)
      .flatMap((e) => {
        for (let i = 0; i < e.deck!.length; i++)
          if (Math.hypot(e.line[i * 2]! - 1890, e.line[i * 2 + 1]! + 290) < 12) return [e.deck![i]! + floor];
        return [];
      })
      .sort((a, b) => a - b);
    expect(over).toHaveLength(2);
    expect(over[0]).toBeGreaterThan(55);
    expect(over[1]! - over[0]!).toBeGreaterThan(5);
  });

  it('has the Golden Gate Bridge as high as it is, from one shore to the other', () => {
    const { a, b } = sanFrancisco.spans.golden;
    const long = Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!);
    expect(long).toBeGreaterThan(1270);
    expect(long).toBeLessThan(1290);
    /** How high its lanes are, so far from the southern tower to the northern one. */
    const road = (t: number): number[] => {
      const [x, z] = [a[0]! + (b[0]! - a[0]!) * t, a[1]! + (b[1]! - a[1]!) * t];
      return lie.edges
        .filter((e) => e.deck && e.way < 4 && e.name === 'Golden Gate Bridge')
        .flatMap((e) => {
          for (let i = 0; i < e.deck!.length; i++)
            if (Math.hypot(e.line[i * 2]! - x, e.line[i * 2 + 1]! - z) < 12) return [e.deck![i]! + floor];
          return [];
        });
    };
    for (const [t, metres] of [
      [0, 75],
      [0.5, 79],
      [1, 75],
    ] as const) {
      expect(road(t)).toHaveLength(2);
      for (const h of road(t)) expect(Math.abs(h - metres)).toBeLessThan(2);
    }
  });

  it('has the names of its streets', () => {
    for (const name of ['Lombard Street', 'Market Street', 'Columbus Avenue', 'California Street'])
      expect(lie.names).toContain(name);
  });
});
