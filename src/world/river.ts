import { clamp, lerp } from '../core/math';
import { gorgeX, STREAM } from './nature';
import type { Terrain } from './terrain';

const STEP = 2;
/** Half the width searched for the lowest point of the bed. */
const BED = 8;
const DEPTH = 0.75;

/** The mountain stream: still pools stepping down the gorge to the sea. */
export class River {
  /** Water level every `STEP` metres from the spring down. */
  private readonly levels: Float64Array;
  /** Furthest the water can reach from the middle of the gorge. */
  readonly half = 15;

  constructor(terrain: Terrain) {
    const n = Math.floor((STREAM.to - STREAM.from) / STEP) + 1;
    this.levels = new Float64Array(n);
    let level = 0;
    // Upstream from the sea, never dropping, so every pool is held by the lip below it.
    for (let i = n - 1; i >= 0; i--) {
      const z = STREAM.from + i * STEP;
      let bed = Infinity;
      for (let d = -BED; d <= BED; d += 2) bed = Math.min(bed, terrain.height(gorgeX(z) + d, z));
      level = Math.max(level, bed + DEPTH);
      this.levels[i] = level;
    }
  }

  /** Surface height at a point along the gorge. Zero, sea level, below the last pool. */
  level(z: number): number {
    if (z >= STREAM.to || z < STREAM.from) return 0;
    const t = clamp((z - STREAM.from) / STEP, 0, this.levels.length - 1.001);
    const i = Math.floor(t);
    return lerp(this.levels[i]!, this.levels[i + 1]!, t - i);
  }

  /** Water surface over a place, or -Infinity where the stream never reaches. */
  over(x: number, z: number): number {
    if (z >= STREAM.to || z < STREAM.from || Math.abs(x - gorgeX(z)) > this.half) return -Infinity;
    return this.level(z);
  }
}
