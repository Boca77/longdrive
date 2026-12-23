import type { Tier } from './settings';

export interface TierSpec {
  /** Upper bound on device pixels per CSS pixel for the 3D scene. */
  maxPixelRatio: number;
  samples: number;
  shadowSize: number;
  shadowDistance: number;
  plants: number;
  leafDistance: number;
  windowDistance: number;
  /** Fine detail on street furniture, and parked cars at two fifths of this. */
  propDistance: number;
  /** How far balconies, street furniture and parked cars are drawn at all. */
  reach: number;
  /** How far they cast shadows. */
  smallShadows: number;
  /** Most vehicles on the move at once. */
  traffic: number;
  bloom: boolean;
  lens: boolean;
}

export const TIERS: Record<Tier, TierSpec> = {
  low: {
    maxPixelRatio: 1,
    samples: 0,
    shadowSize: 1024,
    shadowDistance: 90,
    plants: 0.28,
    leafDistance: 25,
    windowDistance: 8,
    propDistance: 22,
    reach: 130,
    smallShadows: 16,
    traffic: 14,
    bloom: false,
    lens: false,
  },
  medium: {
    maxPixelRatio: 1.25,
    samples: 4,
    shadowSize: 2048,
    shadowDistance: 190,
    plants: 0.62,
    leafDistance: 70,
    windowDistance: 42,
    propDistance: 60,
    reach: 220,
    smallShadows: 45,
    traffic: 28,
    bloom: true,
    lens: true,
  },
  high: {
    maxPixelRatio: 2,
    samples: 4,
    shadowSize: 4096,
    shadowDistance: 280,
    plants: 1,
    leafDistance: 140,
    windowDistance: 85,
    propDistance: 105,
    reach: 330,
    smallShadows: 110,
    traffic: 34,
    bloom: true,
    lens: true,
  },
};

const ORDER: readonly Tier[] = ['low', 'medium', 'high'];

/** First guess from what the browser reveals; the governor corrects it within seconds. */
export function guessTier(renderer: string, touch: boolean, cores: number): Tier {
  const gpu = renderer.toLowerCase();
  if (/swiftshader|llvmpipe|software|basic render/.test(gpu)) return 'low';
  if (/rtx|radeon rx|radeon pro|arc a|apple m\d/.test(gpu)) return 'high';
  if (touch) return /apple gpu|adreno.*[78]\d\d|mali-g7[1-9]|xclipse/.test(gpu) ? 'medium' : 'low';
  return cores >= 8 ? 'medium' : 'low';
}

/**
 * Keeps the frame rate up by trading resolution first and quality tier second.
 *
 * It judges by the median of recent frames, waits after each change, and never steps back up to a
 * tier it has already had to leave, so it settles instead of oscillating.
 */
export class Governor {
  scale = 1;
  tier: Tier;
  private readonly times: number[] = [];
  private cooldown = 2;
  private ceiling: number;

  constructor(
    tier: Tier,
    private readonly auto: boolean,
    private readonly targetMs = 1000 / 60,
  ) {
    this.tier = tier;
    this.ceiling = ORDER.length - 1;
  }

  /** Feeds one frame time in ms. Returns true when `scale` or `tier` changed. */
  sample(ms: number, dt: number): boolean {
    // Tab switches and debugger pauses are not slowness.
    if (ms > 1000) return false;
    this.times.push(ms);
    if (this.times.length > 90) this.times.shift();
    this.cooldown -= dt;
    if (this.cooldown > 0 || this.times.length < 60) return false;
    const median = [...this.times].sort((a, b) => a - b)[this.times.length >> 1]!;
    const slow = median > this.targetMs * 1.28;
    // Vsync hides headroom, so only climb when frames are comfortably on time.
    const quick = median < this.targetMs * 1.06;
    if (slow) {
      if (this.scale > 0.72) return this.change(this.scale - 0.14);
      const i = ORDER.indexOf(this.tier);
      if (this.auto && i > 0) {
        this.ceiling = i - 1;
        this.tier = ORDER[i - 1]!;
        return this.change(0.9);
      }
      if (this.scale > 0.5) return this.change(this.scale - 0.1);
      return false;
    }
    if (quick && this.scale < 1) {
      const next = this.change(Math.min(1, this.scale + 0.07));
      this.cooldown = 6;
      return next;
    }
    if (quick && this.auto && this.scale >= 1) {
      const i = ORDER.indexOf(this.tier);
      if (i < this.ceiling) {
        this.tier = ORDER[i + 1]!;
        const next = this.change(0.86);
        this.cooldown = 5;
        return next;
      }
    }
    return false;
  }

  private change(scale: number): boolean {
    this.scale = Math.max(0.5, Math.min(1, scale));
    this.times.length = 0;
    this.cooldown = 1.6;
    return true;
  }
}
