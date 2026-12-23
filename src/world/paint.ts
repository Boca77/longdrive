import { clamp, clamp01, hash2, noise2, smoothstep } from '../core/math';
import { Land, landAt, type LandInfo } from './land';
import { MAP_HALF } from './nature';
import type { RoadNetwork } from './roads';
import type { Terrain } from './terrain';
import { type PlanPoint, townDistance } from './town';

export const PAINT_SIZE = 1024;

type Rgb = readonly [number, number, number];
const hex = (h: number): Rgb => [(h >> 16) & 255, (h >> 8) & 255, h & 255];

const PALETTE = {
  wheat: hex(0xe5ab38),
  wheatDeep: hex(0xd6952e),
  poppies: hex(0xb3b24c),
  meadow: hex(0xa9b04b),
  meadowDry: hex(0xcdb957),
  lavender: hex(0xa088c0),
  olives: hex(0xc8a45a),
  vines: hex(0xc99a5c),
  fallow: hex(0xc58b56),
  wood: hex(0x7f9145),
  scrub: hex(0xb8ab55),
  rock: hex(0xbb9b86),
  rockDark: hex(0x9d8280),
  cliff: hex(0xd9b48c),
  sand: hex(0xf0d6a4),
  seabed: hex(0xc9c190),
  verge: hex(0xcfb169),
  dust: hex(0xd9b98a),
} as const;

/** Colour and vegetation-density maps covering the whole playable area. */
export class GroundPaint {
  /** sRGB ground colour. */
  readonly color = new Uint8Array(PAINT_SIZE * PAINT_SIZE * 4);
  /** R: tall crops, G: grass tufts, B: flowers, A: flower hue (0 poppy .. 255 daisy). */
  readonly mask = new Uint8Array(PAINT_SIZE * PAINT_SIZE * 4);

  constructor(
    private readonly terrain: Terrain,
    private readonly roads: RoadNetwork,
  ) {}

  buildRows(from: number, to: number): void {
    const info: LandInfo = { land: Land.Meadow, edge: 0, fu: 0, fv: 0, id: 0 };
    const plan: PlanPoint = { u: 0, v: 0 };
    const px = (MAP_HALF * 2) / PAINT_SIZE;
    for (let j = from; j < Math.min(to, PAINT_SIZE); j++) {
      const z = (j + 0.5) * px - MAP_HALF;
      for (let i = 0; i < PAINT_SIZE; i++) {
        const x = (i + 0.5) * px - MAP_HALF;
        this.texel((j * PAINT_SIZE + i) * 4, x, z, info, plan);
      }
    }
  }

  private texel(k: number, x: number, z: number, info: LandInfo, plan: PlanPoint): void {
    const h = this.terrain.height(x, z);
    const slope = this.terrain.slope(x, z);
    const n1 = noise2(x * 0.035, z * 0.035, 61);
    const n2 = noise2(x * 0.011, z * 0.011, 62);
    landAt(x, z, info);

    let r = 0;
    let g = 0;
    let b = 0;
    const set = (c: Rgb): void => {
      r = c[0];
      g = c[1];
      b = c[2];
    };
    const mix = (c: Rgb, t: number): void => {
      if (t <= 0) return;
      const u = t > 1 ? 1 : t;
      r += (c[0] - r) * u;
      g += (c[1] - g) * u;
      b += (c[2] - b) * u;
    };

    let tall = 0;
    let tuft = 0;
    let flower = 0;
    let hue = 0;
    const inField = smoothstep(1.5, 5, info.edge);
    switch (info.land) {
      case Land.Wheat:
        set(PALETTE.wheat);
        mix(PALETTE.wheatDeep, clamp01(n1 * 0.6 + 0.2));
        tall = inField;
        flower = 0.05 + clamp01(n2 * 2 - 0.5) * 0.35;
        break;
      case Land.Poppies:
        set(PALETTE.poppies);
        mix(PALETTE.meadowDry, clamp01(n1 * 0.5 + 0.3));
        tuft = 0.75;
        flower = (0.55 + 0.45 * n1) * inField;
        break;
      case Land.Meadow:
        set(PALETTE.meadow);
        mix(PALETTE.meadowDry, clamp01(n1 * 0.8 + 0.35));
        tuft = 0.85;
        flower = clamp01(n2 * 1.4) * 0.5;
        hue = 200;
        break;
      case Land.Lavender:
        set(PALETTE.lavender);
        mix(PALETTE.fallow, clamp01(0.25 + n1 * 0.2));
        tall = inField;
        break;
      case Land.Olives:
        set(PALETTE.olives);
        mix(PALETTE.meadowDry, clamp01(n1 + 0.3));
        tuft = 0.35;
        break;
      case Land.Vines:
        set(PALETTE.vines);
        tuft = 0.2;
        break;
      case Land.Fallow:
        set(PALETTE.fallow);
        mix(PALETTE.wheatDeep, clamp01(n1 * 0.5));
        tuft = 0.08;
        break;
      case Land.Wood:
        set(PALETTE.wood);
        mix(PALETTE.meadow, clamp01(n1 * 0.7 + 0.2));
        tuft = 0.5;
        break;
      case Land.Scrub:
        set(PALETTE.scrub);
        mix(PALETTE.meadow, clamp01(n1 + 0.2));
        tuft = 0.55;
        flower = clamp01(n2) * 0.25;
        hue = 230;
        break;
      case Land.Shore:
        set(PALETTE.meadowDry);
        mix(PALETTE.cliff, 0.3 + n1 * 0.3);
        tuft = 0.4 * smoothstep(3, 7, h);
        break;
      default:
        set(PALETTE.scrub);
        mix(PALETTE.rock, smoothstep(60, 110, h + n1 * 14));
        tuft = 0.3 * smoothstep(70, 40, h);
    }

    // Grassy strips between fields.
    if (info.edge < 5) {
      const w = 1 - inField;
      mix(PALETTE.meadow, w * 0.85);
      tuft = Math.max(tuft, w * 0.9);
      flower = Math.max(flower * inField, w * 0.4 * clamp01(n2 + 0.5));
    }

    const steep = smoothstep(0.42, 0.75, slope + n1 * 0.08);
    if (steep > 0) {
      mix(info.land === Land.Mountain ? PALETTE.rock : PALETTE.cliff, steep);
      mix(PALETTE.rockDark, steep * clamp01(n1 * 0.7));
      tuft *= 1 - steep;
      flower *= 1 - steep;
      tall *= 1 - steep;
    }
    const beach = smoothstep(3.4, 1.6, h + n1 * 0.5);
    if (beach > 0) {
      mix(PALETTE.sand, beach);
      mix(PALETTE.seabed, smoothstep(0, -5, h));
      tuft *= 1 - beach;
      flower *= 1 - beach;
      tall *= 1 - beach;
    }

    const road = this.roads.nearest(x, z);
    if (road && !(road.road.isBridge(road.t) && road.y - h > 2)) {
      const e = road.dist - road.road.half + n1 * 0.5;
      const verge = smoothstep(9, 4.5, e);
      mix(PALETTE.verge, verge * 0.7);
      mix(PALETTE.dust, smoothstep(3.4, 1.6, e));
      const clear = smoothstep(3.2, 5.6, e);
      tall *= clear;
      tuft = tuft * smoothstep(1.6, 3.4, e) + verge * smoothstep(1.4, 3, e) * 0.35;
      flower = flower * smoothstep(1.8, 3.6, e) + verge * clear * 0.25 * clamp01(n2 + 0.4);
    }

    const town = townDistance(x, z, plan);
    if (town < 12) {
      mix(PALETTE.dust, smoothstep(5, 0.5, town + n1));
      const clear = smoothstep(1.5, 5, town);
      tall *= smoothstep(4, 9, town);
      tuft *= clear;
      flower *= clear;
    }

    // Fine value jitter keeps big flat areas from looking computer-perfect.
    const v = 1 + n1 * 0.035 + n2 * 0.045 + (hash2(k, 3, 63) - 0.5) * 0.025;
    const byte = (c: number): number => clamp(Math.round(c * v), 0, 255);
    this.color[k] = byte(r);
    this.color[k + 1] = byte(g);
    this.color[k + 2] = byte(b);
    this.color[k + 3] = 255;
    this.mask[k] = Math.round(clamp01(tall) * 255);
    this.mask[k + 1] = Math.round(clamp01(tuft) * 255);
    this.mask[k + 2] = Math.round(clamp01(flower) * 255);
    this.mask[k + 3] = hue;
  }

  private index(x: number, z: number): number {
    const at = (w: number): number =>
      clamp(Math.floor(((w + MAP_HALF) / (MAP_HALF * 2)) * PAINT_SIZE), 0, PAINT_SIZE - 1);
    return (at(z) * PAINT_SIZE + at(x)) * 4;
  }

  /** Ground colour at a world position as sRGB bytes. */
  colorAt(x: number, z: number): { r: number; g: number; b: number } {
    const k = this.index(x, z);
    return { r: this.color[k]!, g: this.color[k + 1]!, b: this.color[k + 2]! };
  }

  /** Vegetation densities at a world position, nearest texel. */
  sample(x: number, z: number): { tall: number; tuft: number; flower: number } {
    const k = this.index(x, z);
    return {
      tall: this.mask[k]! / 255,
      tuft: this.mask[k + 1]! / 255,
      flower: this.mask[k + 2]! / 255,
    };
  }
}
