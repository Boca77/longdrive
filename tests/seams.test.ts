import { Mesh, type BufferGeometry } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { createLinings } from '../src/render/motorway';
import { createRoads, layRoads } from '../src/render/roadMesh';
import { MAP } from '../src/world/nature';
import { Surface } from '../src/world/surfaces';
import { GRID_STEP, GRID_W } from '../src/world/terrain';
import { World } from '../src/world/world';

/** Looks straight down on what is really drawn, to find where it leaves a hole or sticks out. */
class Drawn {
  private static readonly CELL = 3;
  private readonly cells = new Map<number, number[]>();
  private readonly corners: number[] = [];

  private static key(a: number, b: number): number {
    return (a + 4096) * 8192 + b + 4096;
  }

  constructor(private readonly world: World) {
    const roads = createRoads();
    roads.add(layRoads(world));
    // Hides the coarse version that stands in for all of it from far away.
    roads.set(1e6, 1e6, 1e6, 1e6);
    roads.update(0, 0);
    roads.group.traverse((o) => {
      if (o instanceof Mesh && o.visible) this.add(o.geometry as BufferGeometry);
    });
    createLinings(world).forEach((g) => this.add(g));
  }

  private add(geometry: BufferGeometry): void {
    const p = geometry.getAttribute('position').array;
    const index = geometry.getIndex()!.array;
    const { CELL } = Drawn;
    for (let i = 0; i < index.length; i += 3) {
      const [a, b, c] = [index[i]! * 3, index[i + 1]! * 3, index[i + 2]! * 3];
      const [ax, az, bx, bz, cx, cz] = [p[a]!, p[a + 2]!, p[b]!, p[b + 2]!, p[c]!, p[c + 2]!];
      // Upright faces are never met from above.
      if (Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) < 1e-4) continue;
      const id = this.corners.length;
      this.corners.push(ax, p[a + 1]!, az, bx, p[b + 1]!, bz, cx, p[c + 1]!, cz);
      const [u1, w1] = [Math.floor(Math.max(ax, bx, cx) / CELL), Math.floor(Math.max(az, bz, cz) / CELL)];
      for (let u = Math.floor(Math.min(ax, bx, cx) / CELL); u <= u1; u++) {
        for (let w = Math.floor(Math.min(az, bz, cz) / CELL); w <= w1; w++) {
          const list = this.cells.get(Drawn.key(u, w));
          if (list) list.push(id);
          else this.cells.set(Drawn.key(u, w), [id]);
        }
      }
    }
  }

  /** The highest thing no higher than `below`, or -Infinity over a hole. */
  top(x: number, z: number, below: number): number {
    const t = this.corners;
    let best = -Infinity;
    for (const i of this.cells.get(Drawn.key(Math.floor(x / Drawn.CELL), Math.floor(z / Drawn.CELL))) ?? []) {
      const [ax, ay, az] = [t[i]!, t[i + 1]!, t[i + 2]!];
      const [bx, by, bz] = [t[i + 3]! - ax, t[i + 4]! - ay, t[i + 5]! - az];
      const [cx, cy, cz] = [t[i + 6]! - ax, t[i + 7]! - ay, t[i + 8]! - az];
      const d = bx * cz - bz * cx;
      const u = ((x - ax) * cz - (z - az) * cx) / d;
      const w = (bx * (z - az) - bz * (x - ax)) / d;
      if (u < -1e-6 || w < -1e-6 || u + w > 1 + 1e-6) continue;
      const y = ay + u * by + w * cy;
      if (y < below) best = Math.max(best, y);
    }
    const cell = (v: number, from: number): number => Math.floor((v - from) / GRID_STEP);
    if (!this.world.terrain.holes.has(cell(z, MAP.z0) * GRID_W + cell(x, MAP.x0))) {
      const y = this.world.terrain.height(x, z);
      if (y < below) best = Math.max(best, y);
    }
    return best;
  }
}

describe('where the roads meet what is round them', () => {
  let world: World;
  let drawn: Drawn;
  beforeAll(() => {
    world = World.create();
    drawn = new Drawn(world);
  }, 60_000);

  /** Drawn height over the road's own, at some distances out from its edge, all along every road. */
  function along(
    outs: readonly number[],
    where: (road: World['roads']['roads'][number], t: number) => boolean,
    wrong: (over: number) => boolean,
  ): string[] {
    const bad: string[] = [];
    for (const road of world.roads.roads) {
      if (road.kind === 'trail') continue;
      for (let t = 2; t < road.n - 2; t += 0.5) {
        if (!where(road, t)) continue;
        for (const side of [-1, 1]) {
          for (const out of outs) {
            const p = road.offset(t, side * (road.half + out));
            const over = drawn.top(p.x, p.z, p.y + 1.7) - p.y;
            if (wrong(over)) bad.push(`${road.id}@${t} side ${side} out ${out}: ${over.toFixed(2)}`);
          }
        }
      }
    }
    return bad;
  }

  it('has a floor in every tunnel right up to the wall', () => {
    const floor = along(
      [0.05, 0.3, 0.7, 1.2],
      (road, t) => road.isTunnel(t),
      (over) => over < -0.2,
    );
    expect(floor).toEqual([]);
  });

  it('has a deck up to the parapets, and paving where a slip road parts from it', () => {
    const gaps = along(
      [0.05, 0.3, 0.6],
      (road, t) => road.isDeck(t),
      (over) => over < -0.75,
    );
    expect(gaps).toEqual([]);
  });

  it('has no kerb, wall or bank standing on the tarmac', () => {
    const proud = along(
      [-0.8, -1.5, -2.6],
      () => true,
      (over) => over > 0.4,
    );
    expect(proud).toEqual([]);
  });

  it('carries a wheel beside the lane at the mouth of a tunnel, instead of up on the hill', () => {
    const sample = { y: 0, surface: Surface.Asphalt };
    const bad: string[] = [];
    for (const road of world.roads.roads) {
      for (const { at } of road.portals()) {
        for (let t = at - 4; t <= at + 4; t += 0.125) {
          for (const lat of [-road.half - 0.9, -road.half - 0.4, road.half + 0.4, road.half + 0.9]) {
            const p = road.offset(t, lat);
            const { y } = world.ground(p.x, p.y + 0.4, p.z, sample);
            if (Math.abs(y - p.y) > 0.4) bad.push(`${road.id}@${t} lat ${lat}: ${(y - p.y).toFixed(1)}`);
          }
        }
      }
    }
    expect(bad).toEqual([]);
  });
});
