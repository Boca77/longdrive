import type { Tier } from './settings';

export interface TierSpec {
  /** Upper bound on device pixels per CSS pixel for the 3D scene. */
  maxPixelRatio: number;
  samples: number;
  shadowSize: number;
  shadowDistance: number;
  /** One stretch of shadows close by, or two reaching the full distance. Each draws the scene again. */
  cascades: 1 | 2;
  /** Share of the ground plants to draw, and of the usual distance to draw them to. */
  plants: number;
  plantSpread: number;
  /** How far leaves, rounded crowns and simple crowns are drawn on trees. */
  trees: readonly [number, number, number];
  /** Share of the trees far off to draw. */
  forest: number;
  windowDistance: number;
  /** Fine detail on street furniture, and parked cars at two fifths of this. */
  propDistance: number;
  /** How far balconies, street furniture and parked cars are drawn at all. */
  reach: number;
  /** Where houses, roads and landmarks lose all but their bulk. */
  simple: number;
  /** Where houses and trees are left out altogether. */
  horizon: number;
  /** How much of the land is drawn in full. */
  land: number;
  /** How far they cast shadows. */
  smallShadows: number;
  treeShadows: number;
  /** Most vehicles on the move at once, and how far their fine models carry. */
  traffic: number;
  vehicleDistance: number;
  /** Raindrops or snowflakes in the air around the camera. */
  drops: number;
  /** Share of the leaves, pollen and fireflies in the air. */
  drift: number;
  /** Share of the dust, clods and spray off the tyres. */
  kick: number;
  /** Cars to race against. */
  rivals: number;
  /** Cars of other drivers to draw, the nearest first. */
  others: number;
  /** Without either, the picture needs only a single pass. */
  bloom: boolean;
  lens: boolean;
  /** Soft shade in corners, and shafts of light. */
  shade: boolean;
  /** Dots along each side of the picture that the car mirrors of its surroundings; none, and it mirrors made-up ones. */
  mirror: number;
}

export const TIERS: Record<Tier, TierSpec> = {
  low: {
    maxPixelRatio: 1.35,
    samples: 0,
    shadowSize: 1024,
    shadowDistance: 50,
    cascades: 1,
    plants: 0.24,
    plantSpread: 0.45,
    trees: [4, 26, 90],
    forest: 0.5,
    windowDistance: 6,
    propDistance: 14,
    reach: 55,
    simple: 60,
    horizon: 850,
    land: 160,
    smallShadows: 14,
    treeShadows: 40,
    traffic: 12,
    vehicleDistance: 14,
    drops: 800,
    drift: 0.35,
    kick: 0.45,
    rivals: 3,
    others: 4,
    bloom: false,
    lens: false,
    shade: false,
    mirror: 0,
  },
  medium: {
    maxPixelRatio: 1.25,
    samples: 4,
    shadowSize: 2048,
    shadowDistance: 190,
    cascades: 2,
    plants: 0.55,
    plantSpread: 0.85,
    trees: [40, 110, 240],
    forest: 0.8,
    windowDistance: 34,
    propDistance: 50,
    reach: 200,
    simple: 220,
    horizon: 1500,
    land: 320,
    smallShadows: 40,
    treeShadows: 130,
    traffic: 26,
    vehicleDistance: 45,
    drops: 2000,
    drift: 0.75,
    kick: 0.8,
    rivals: 3,
    others: 6,
    bloom: true,
    lens: true,
    shade: true,
    mirror: 0,
  },
  high: {
    maxPixelRatio: 2,
    samples: 4,
    shadowSize: 3072,
    shadowDistance: 280,
    cascades: 2,
    plants: 1,
    plantSpread: 1,
    trees: [105, 210, 420],
    forest: 1,
    windowDistance: 85,
    propDistance: 105,
    reach: 330,
    simple: 420,
    horizon: 2300,
    land: 380,
    smallShadows: 110,
    treeShadows: 260,
    traffic: 34,
    vehicleDistance: 105,
    drops: 3600,
    drift: 1,
    kick: 1,
    rivals: 3,
    others: 8,
    bloom: true,
    lens: true,
    shade: true,
    mirror: 128,
  },
  // For strong graphics cards, and for pictures. It has to be chosen: nothing moves up to it by itself.
  ultra: {
    maxPixelRatio: 2,
    samples: 4,
    shadowSize: 4096,
    shadowDistance: 340,
    cascades: 2,
    plants: 1,
    plantSpread: 1.25,
    trees: [170, 340, 700],
    forest: 1,
    windowDistance: 130,
    propDistance: 160,
    reach: 480,
    simple: 640,
    horizon: 3000,
    land: 480,
    smallShadows: 170,
    treeShadows: 340,
    traffic: 34,
    vehicleDistance: 160,
    drops: 4200,
    drift: 1,
    kick: 1,
    rivals: 3,
    others: 10,
    bloom: true,
    lens: true,
    shade: true,
    mirror: 256,
  },
};

/** Seconds after which it first tries again what was too much. */
const PATIENCE = 45;

/** Milliseconds between frames at 30 a second. */
const HALF_RATE = 1000 / 30;

const ORDER: readonly Tier[] = ['low', 'medium', 'high', 'ultra'];

/** Whether there is no graphics card to draw with, and the processor has to do it. */
export const unaided = (renderer: string): boolean =>
  /swiftshader|llvmpipe|software|basic render/i.test(renderer);

/** First guess from what the browser reveals; the governor corrects it within seconds. */
export function guessTier(renderer: string, touch: boolean, cores: number): Tier {
  const gpu = renderer.toLowerCase();
  if (unaided(gpu)) return 'low';
  if (/rtx|radeon rx|radeon pro|arc a|apple m\d/.test(gpu)) return 'high';
  // Phones get what they can keep up for an hour without running hot.
  if (touch) return 'low';
  return cores >= 8 ? 'medium' : 'low';
}

/**
 * Keeps the frame rate up by trading resolution first and quality tier second.
 *
 * It judges by the median of recent frames, waits after each change, and never steps back up to a
 * tier it has already had to leave, so it settles instead of oscillating.
 *
 * The same goes for the scale: what was too much is not tried again for a while, and for twice as long each
 * time it turns out to be too much still. Or it would stutter every few seconds for good.
 *
 * Some screens hold every page to 30 frames a second, for one to save the battery. If frames come at
 * that pace no matter how little there is to draw, it takes that as the best there is.
 */
export class Governor {
  scale = 1;
  tier: Tier;
  private readonly times: number[] = [];
  private cooldown = 2;
  /** How many frames in a row took more than a second. */
  private long = 0;
  private ceiling: number;
  private capped = false;
  /** The scale that was too much, and for how many more seconds that is taken to be so. */
  private tooMuch = Infinity;
  private wait = 0;
  private patience = PATIENCE;

  constructor(
    tier: Tier,
    private readonly auto: boolean,
    /** The best it may move up to. */
    most: Tier = 'high',
    private targetMs = 1000 / 60,
  ) {
    this.tier = tier;
    this.ceiling = ORDER.indexOf(most);
  }

  /** Feeds one frame time in ms. Returns true when `scale` or `tier` changed. */
  sample(ms: number, dt: number): boolean {
    // Tab switches and debugger pauses are not slowness. One long frame after another is.
    this.long = ms > 1000 ? this.long + 1 : 0;
    if (ms > 1000 && this.long < 3) return false;
    this.times.push(ms);
    if (this.times.length > 90) this.times.shift();
    this.cooldown -= dt;
    this.wait -= dt;
    // Where every frame takes an age, nobody can wait for sixty of them.
    const enough = this.times.length >= 60 || (this.times.length >= 6 && this.times.every((t) => t > 250));
    if (this.cooldown > 0 || !enough) return false;
    const median = [...this.times].sort((a, b) => a - b)[this.times.length >> 1]!;
    const slow = median > this.targetMs * 1.28;
    // Vsync hides headroom, so only climb when frames are comfortably on time.
    const quick = median < this.targetMs * 1.06;
    if (slow) {
      if (this.scale > 0.72) {
        this.tooMuch = this.scale;
        this.wait = this.patience;
        this.patience = Math.min(PATIENCE * 16, this.patience * 2);
        return this.change(this.scale - 0.14);
      }
      const i = ORDER.indexOf(this.tier);
      if (this.auto && i > 0) {
        this.ceiling = i - 1;
        this.tier = ORDER[i - 1]!;
        this.forget();
        return this.change(0.9);
      }
      if (this.scale > 0.5) return this.change(this.scale - 0.1);
      const even = this.times.filter((t) => Math.abs(t - HALF_RATE) < 3).length > this.times.length * 0.85;
      if (even && !this.capped) {
        this.capped = true;
        this.targetMs = HALF_RATE;
        this.ceiling = ORDER.indexOf(this.tier);
        return this.change(1);
      }
      return false;
    }
    if (quick && this.scale < 1) {
      const more = Math.min(1, this.scale + 0.07);
      if (this.wait > 0 && more > this.tooMuch - 0.01) return false;
      const next = this.change(more);
      this.cooldown = 6;
      return next;
    }
    if (quick && this.auto && this.scale >= 1) {
      const i = ORDER.indexOf(this.tier);
      if (i < this.ceiling) {
        this.tier = ORDER[i + 1]!;
        this.forget();
        const next = this.change(0.86);
        this.cooldown = 5;
        return next;
      }
    }
    return false;
  }

  /** Of another tier it is not known yet what is too much. */
  private forget(): void {
    this.wait = 0;
    this.patience = PATIENCE;
  }

  private change(scale: number): boolean {
    this.scale = Math.max(0.5, Math.min(1, scale));
    this.times.length = 0;
    this.cooldown = 1.6;
    return true;
  }
}
