import { Mesh } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { type Built, buildWorld, type Delivery } from '../src/build/build';
import { Crew } from '../src/build/crew';
import { type Hire, spare } from '../src/build/hire';
import { type Message, perform, Place, type Reply } from '../src/build/jobs';
import type { Baked } from '../src/render/bake';
import { layBuildings } from '../src/render/buildingMesh';
import { laySuburbs } from '../src/render/city/homes';
import { GeoBuilder } from '../src/render/geo';
import { DetailGroup } from '../src/render/lod';
import { layCountryside } from '../src/render/props/countryside';
import { layStreets } from '../src/render/props/street';
import { layRoads } from '../src/render/roadMesh';
import { World } from '../src/world/world';

/** Every array in something that has been laid out, and how many numbers are in each kind. */
const tally = (laid: unknown, out: Record<string, number> = {}): Record<string, number> => {
  if (ArrayBuffer.isView(laid)) {
    const kind = laid.constructor.name;
    out[kind] = (out[kind] ?? 0) + laid.byteLength;
  } else if (Array.isArray(laid) || laid instanceof Map) for (const v of laid.values()) tally(v, out);
  else if (laid && typeof laid === 'object') for (const v of Object.values(laid)) tally(v, out);
  return out;
};

describe('building the world', () => {
  let built: Built;
  let whole: World;
  beforeAll(async () => {
    whole = World.create();
    // Nobody to help, as in a browser that will not have it.
    built = await buildWorld(new Crew([]), 'coast', () => undefined);
    await built.wait(built.painted);
  }, 180_000);

  it('comes to the same world piece by piece as in one go', () => {
    const { terrain, paint, buildings, scatter, dressing, colliders } = built.world;
    expect(Buffer.from(terrain.heights.buffer).equals(Buffer.from(whole.terrain.heights.buffer))).toBe(true);
    for (const sheet of ['color', 'mask', 'flora', 'wear'] as const) {
      expect(Buffer.from(paint[sheet].buffer).equals(Buffer.from(whole.paint[sheet].buffer)), sheet).toBe(
        true,
      );
    }
    expect(buildings).toEqual(whole.buildings);
    expect(scatter).toEqual(whole.scatter);
    expect(dressing).toEqual(whole.dressing);
    expect(Object.keys(colliders)).toEqual(Object.keys(whole.colliders));
  });

  it('leaves nothing out between what comes first and what comes later, and brings nothing twice', async () => {
    const all = {
      roads: layRoads(whole),
      buildings: layBuildings(whole),
      suburbs: laySuburbs(whole),
      streets: layStreets(whole),
      country: layCountryside(whole),
    };
    for (const task of Object.keys(all) as (keyof typeof all)[]) {
      const goods = ({ near, far }: Record<'near' | 'far', Delivery>): Promise<unknown>[] => [
        ...near[task],
        ...far[task],
      ];
      const parts = await built.wait(Promise.all(goods(built)));
      expect(tally(parts), task).toEqual(tally(all[task]));
    }
  }, 180_000);
});

describe('the crew', () => {
  const place = new Place();
  /** Does its work like the real one, until it has had enough. */
  const helper = (jobs: number): Hire & { did: number } => {
    let gone = false;
    const worker = {
      onmessage: null as ((e: { data: Reply }) => void) | null,
      onerror: null as ((e: Event) => void) | null,
      terminate: () => (gone = true),
      postMessage: (m: Message) => {
        if (m.say !== 'do') return;
        setTimeout(() => {
          if (gone) return;
          if (hire.did === jobs) return worker.onerror?.(new Event('error'));
          hire.did++;
          worker.onmessage?.({ data: { id: m.id, made: perform(place, m.task, m.order) } });
        });
      },
    };
    const hire = { worker: worker as unknown as Worker, lost: false, did: 0 };
    return hire;
  };

  it('gets everything done, also when helpers leave halfway or never came', async () => {
    vi.stubGlobal('ErrorEvent', class extends Event {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const [good, bad] = [helper(Infinity), helper(1)];
    const crew = new Crew([good, bad, { ...helper(0), lost: true }]);
    const rows = Array.from({ length: 12 }, (_, i) => ({ from: i, to: i + 1 }));
    const made = await crew.help(place, Promise.all(rows.map((r) => crew.ask('heights', r))));
    expect(made).toEqual(rows.map((r) => perform(place, 'heights', r)));
    expect(good.did).toBeGreaterThan(1);
    expect(bad.did).toBe(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(crew.alone).toBe(false);
    vi.unstubAllGlobals();
    warn.mockRestore();
  });

  it('leaves what can wait to the helpers, unless there are none', async () => {
    const [one, two] = [
      { from: 0, to: 1 },
      { from: 1, to: 2 },
    ];
    const alone = new Crew([]);
    const later = alone.ask('heights', one, true);
    expect(await alone.help(place, later)).toEqual(perform(place, 'heights', one));

    const hand = helper(Infinity);
    const crew = new Crew([hand]);
    crew.ahead = 1;
    const goods = [crew.ask('heights', one, true), crew.ask('heights', two, true)];
    await crew.help(place, Promise.all(goods));
    expect(hand.did).toBe(2);
  });

  it('leaves a core to the page, and does not ask for more than it can use', () => {
    expect(spare(8, false)).toBe(6);
    expect(spare(8, true)).toBe(4);
    expect(spare(4, true)).toBe(3);
    expect(spare(undefined, false)).toBe(3);
    expect(spare(1, false)).toBe(1);
  });
});

describe('things that come in late', () => {
  const crate = (): Baked => {
    const g = new GeoBuilder();
    g.box(0, 0, 0, 10, 1, 10, [1, 1, 1]);
    g.mark('crate');
    g.box(2, 1, 2, 3, 2, 3, [1, 0, 0]);
    g.reset();
    const geometry = g.build();
    return {
      layers: [
        {
          size: 32,
          range: 'full',
          casts: false,
          slabs: [
            {
              x: 16,
              z: 16,
              geometry: {
                attributes: Object.entries(geometry.attributes).map(([name, a]) => ({
                  name,
                  array: a.array as Float32Array,
                  size: a.itemSize,
                  normalized: a.normalized,
                })),
                index: geometry.index!.array as Uint16Array,
                box: null,
                sphere: null,
                pieces: geometry.userData['pieces'] as Map<string, [number, number]>,
              },
            },
          ],
        },
      ],
      simple: [],
      size: 32,
      road: false,
    };
  };
  const corners = (group: DetailGroup): number => {
    let n = 0;
    group.group.traverse((o) => {
      if (o instanceof Mesh) n += new Set(o.geometry.index.array as Uint16Array).size;
    });
    return n;
  };

  it('stay knocked over if they were before they got there, until they are put back', () => {
    const [before, after] = [new DetailGroup(50, 100), new DetailGroup(50, 100)];
    before.take('crate');
    before.add(crate());
    after.add(crate());
    const all = corners(after);
    after.take('crate');
    expect(corners(before)).toBeLessThan(all);
    expect(corners(before)).toBe(corners(after));
    before.restore();
    after.restore();
    expect([corners(before), corners(after)]).toEqual([all, all]);
  });
});
