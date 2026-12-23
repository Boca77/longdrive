import { clamp, lerp, smoothstep } from '../core/math';
import { MAP_HALF, naturalHeight } from './nature';
import type { RoadNetwork } from './roads';
import { type PlanPoint, townBlend, townDistance, townHeight } from './town';

export const GRID_STEP = 4;
export const GRID_SIZE = (MAP_HALF * 2) / GRID_STEP + 1;

/** Ground pulled just below road level so the road mesh always sits on top. */
const ROAD_CLEARANCE = 0.14;

/** Length of the built roof just inside a tunnel, hiding the hole cut for its mouth. */
export const PORTAL_ROOF = 11;

/** Regular-grid heightfield. Physics and rendering read the same triangles. */
export class Terrain {
  readonly heights = new Float32Array(GRID_SIZE * GRID_SIZE);

  /** Grid squares left out of the drawn ground, where a tunnel mouth opens through it. */
  readonly holes = new Set<number>();

  constructor(private readonly roads: RoadNetwork) {}

  /** Finds the squares that would hang across tunnel mouths. Call once the heights are in. */
  openTunnels(): void {
    for (const road of this.roads.roads) {
      for (const { at, dir } of road.portals()) {
        const p = road.at(at);
        const wide = road.half + 2.6;
        const span = wide + 14;
        const ci = Math.round((p.x + MAP_HALF) / GRID_STEP);
        const cj = Math.round((p.z + MAP_HALF) / GRID_STEP);
        const n = Math.ceil(span / GRID_STEP) + 1;
        for (let j = cj - n; j <= cj + n; j++) {
          for (let i = ci - n; i <= ci + n; i++) {
            const dx = (i + 0.5) * GRID_STEP - MAP_HALF - p.x;
            const dz = (j + 0.5) * GRID_STEP - MAP_HALF - p.z;
            // Metres into the hill, and to the side.
            const deep = (dx * p.tx + dz * p.tz) * dir;
            const side = Math.abs(-dx * p.tz + dz * p.tx);
            if (deep < -3 || deep > PORTAL_ROOF - 3 || side > wide + 1.4) continue;
            const k = j * GRID_SIZE + i;
            const top = Math.max(
              this.heights[k]!,
              this.heights[k + 1]!,
              this.heights[k + GRID_SIZE]!,
              this.heights[k + GRID_SIZE + 1]!,
            );
            if (top > p.y + 0.4) this.holes.add(k);
          }
        }
      }
    }
  }

  /** Fills rows [from, to) so generation can be spread over several frames. */
  buildRows(from: number, to: number): void {
    const scratch: PlanPoint = { u: 0, v: 0 };
    for (let j = from; j < Math.min(to, GRID_SIZE); j++) {
      const z = j * GRID_STEP - MAP_HALF;
      for (let i = 0; i < GRID_SIZE; i++) {
        const x = i * GRID_STEP - MAP_HALF;
        this.heights[j * GRID_SIZE + i] = this.shape(x, z, scratch);
      }
    }
  }

  private shape(x: number, z: number, scratch: PlanPoint): number {
    let h = naturalHeight(x, z);
    const town = townDistance(x, z, scratch);
    if (town < 46) {
      h = lerp(townHeight(x, z), h, townBlend(town));
      if (town < 0) h -= 0.6 * smoothstep(0, -7, town);
    }
    if (town > -2) {
      // Nothing may stand proud of a road bed, whatever a neighbouring bank is doing.
      let cap = Infinity;
      // Farthest first, so the road underfoot has the last word on its own bed.
      for (const hit of this.roads.around(x, z)) {
        const { road, t } = hit;
        const edge = hit.dist - road.half;
        if (edge > 36 || road.isTunnel(t)) continue;
        const i = Math.floor(t);
        const j = Math.min(i + 1, road.n - 1);
        // Portals are cut square; bridges ease off their abutments.
        const fill = road.tunnel[i] || road.tunnel[j] ? 1 : lerp(road.fill[i]!, road.fill[j]!, t - i);
        const target = hit.y - ROAD_CLEARANCE;
        // Wider earthworks for taller cuts and embankments, for natural slopes.
        const reach = clamp(8 + Math.abs(target - h) * 2.6, 10, 30);
        const w = smoothstep(4.5 + reach, 4.5, edge) * fill;
        h = lerp(h, target, w);
        if (fill < 1 && edge < 6) h = Math.min(h, target - 1.5 * (1 - fill));
        else if (edge < 4.4) cap = Math.min(cap, target);
      }
      h = Math.min(h, cap);
    }
    return h;
  }

  /** Height on the rendered triangles. */
  height(x: number, z: number): number {
    const gx = clamp((x + MAP_HALF) / GRID_STEP, 0, GRID_SIZE - 1.001);
    const gz = clamp((z + MAP_HALF) / GRID_STEP, 0, GRID_SIZE - 1.001);
    const i = Math.floor(gx);
    const j = Math.floor(gz);
    const fx = gx - i;
    const fz = gz - j;
    const k = j * GRID_SIZE + i;
    const a = this.heights[k]!;
    const b = this.heights[k + 1]!;
    const c = this.heights[k + GRID_SIZE]!;
    const d = this.heights[k + GRID_SIZE + 1]!;
    // Quad is split along the b-c diagonal; see terrainMesh.
    return fx + fz <= 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
  }

  slope(x: number, z: number): number {
    const e = GRID_STEP;
    const dx = this.height(x + e, z) - this.height(x - e, z);
    const dz = this.height(x, z + e) - this.height(x, z - e);
    return Math.hypot(dx, dz) / (2 * e);
  }
}
