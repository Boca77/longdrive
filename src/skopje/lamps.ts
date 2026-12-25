/** The street lamps of Skopje: those round about, moving on with the player. */
import { AIR } from '../render/light';
import { type Bulb, Lamplight, type Lamps, PALE, type Pool, WARM } from '../render/lamplight';
import type { City } from './city';
import { GLOW } from './models';
import type { SkopjeWorld } from './world';

/** The light on the ground is known within this square, moved on in steps. */
const SPAN = 1536;
const STEP = 256;
/** How far off lamps can be seen to shine. */
const SEEN = 1100;

export class CityLamps {
  readonly light: Lamplight;
  private readonly numbers = new Map<string, number>();
  private at = { x: NaN, z: NaN, version: -1 };
  private wait = 0;
  private dark: number[] = [];

  constructor(
    private readonly world: SkopjeWorld,
    private readonly city: City,
  ) {
    this.light = new Lamplight(world, { bulbs: [], pools: [] }, this.sheet(0, 0));
  }

  private sheet(x: number, z: number): ConstructorParameters<typeof Lamplight>[2] {
    const y = this.world.lie.height(x, z);
    return { x0: x - SPAN / 2, z0: z - SPAN / 2, w: SPAN, d: SPAN, across: 1024, down: 1024, floor: y - 110 };
  }

  private gather(x: number, z: number): Lamps {
    const bulbs: Bulb[] = [];
    const pools: Pool[] = [];
    this.numbers.clear();
    for (const s of this.city.squares.values()) {
      if (Math.hypot(s.x - x, s.z - z) > SEEN + 362) continue;
      for (const b of s.plants) {
        if (b.kind !== 'lamp' && b.kind !== 'mast') continue;
        const { reach, up, r } = GLOW[b.kind];
        const m = b.matrices;
        for (let i = 0; i * 16 < m.length; i++) {
          const o = i * 16;
          const [px, py, pz] = [m[o + 12]! + m[o]! * reach, m[o + 13]!, m[o + 14]! + m[o + 2]! * reach];
          if (Math.hypot(px - x, pz - z) > SEEN) continue;
          this.numbers.set(`${s.id} ${b.kind} ${i}`, bulbs.length);
          bulbs.push({
            x: px,
            y: py + up,
            z: pz,
            up,
            size: b.kind === 'mast' ? 2.6 : 2.1,
            color: b.kind === 'mast' ? PALE : WARM,
          });
          pools.push({ x: px, z: pz, y: py, r, raised: false });
        }
      }
    }
    return { bulbs, pools };
  }

  update(x: number, z: number, dt: number): void {
    if (AIR.uLamps.value <= 0.02) return;
    this.wait -= dt;
    const [cx, cz] = [Math.round(x / STEP) * STEP, Math.round(z / STEP) * STEP];
    const { at } = this;
    const moved = at.x !== cx || at.z !== cz;
    if (!moved && at.version === this.city.version) return;
    // Not for every single square that goes up.
    if (this.wait > 0 && !(Math.hypot(at.x - x, at.z - z) > SPAN / 3)) return;
    this.wait = 1.5;
    this.at = { x: cx, z: cz, version: this.city.version };
    this.light.lay(this.gather(cx, cz), this.sheet(cx, cz)!);
    for (const id of this.dark) this.put(id);
  }

  private put(id: number): void {
    const l = this.world.looseAt(id);
    const n = l && this.numbers.get(`${l.square} ${l.kind} ${l.i}`);
    if (n !== undefined) this.light.douse(n);
  }

  douse(id: number): void {
    this.dark.push(id);
    this.put(id);
  }

  restore(): void {
    this.dark = [];
    this.light.restore();
  }
}
