import { townDistance, townNear } from './city';
import { clamp, clamp01, hash2, noise2, smoothstep } from '../core/math';
import { coldAt } from './neve';
import { Land, landAt, type LandInfo } from './land';
import { BEYOND, MAP, MAP_D, MAP_W } from './nature';
import type { River } from './river';
import type { RoadNetwork } from './roads';
import type { Sites } from './sites';
import type { Terrain } from './terrain';
import { type PlanPoint } from './town';

/** Two metres to a texel. */
const TEXEL = 2;
/** Texels that are asked together whether there is a town about. */
const STRETCH = 16;
export const PAINT_W = MAP_W / TEXEL;
export const PAINT_H = MAP_D / TEXEL;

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
  wheatPale: hex(0xeec764),
  wheatGreen: hex(0xc9b04a),
  sunflowers: hex(0xd9b43a),
  orchard: hex(0x9fae4b),
  hedge: hex(0x7c9040),
  fallow: hex(0xc58b56),
  wood: hex(0x7f9145),
  floor: hex(0x8a7d46),
  alpine: hex(0x9aa953),
  limestone: hex(0xdcc7ae),
  snow: hex(0xf6efe6),
  shadow: hex(0xcfd9ea),
  gravel: hex(0xcdbba4),
  scrub: hex(0xb8ab55),
  rock: hex(0xbb9b86),
  rockDark: hex(0x9d8280),
  cliff: hex(0xd9b48c),
  sand: hex(0xf0d6a4),
  seabed: hex(0xc9c190),
  verge: hex(0xcfb169),
  dust: hex(0xd9b98a),
} as const;

/** Some rows of each map. */
export interface PaintRows {
  color: Uint8Array;
  mask: Uint8Array;
  flora: Uint8Array;
  wear: Uint8Array;
}

/** Colour and vegetation-density maps covering the whole playable area. */
export class GroundPaint {
  /** sRGB ground colour, with the strength of drilled crop rows in alpha. */
  readonly color: Uint8Array;
  /** R: tall crops, G: grass tufts, B: flowers, A: flower hue (0 poppy .. 255 daisy). */
  readonly mask: Uint8Array;
  /** R: lavender, G: sunflowers, B: ferns, A: reeds and dune grass. */
  readonly flora: Uint8Array;

  private readonly wear: Uint8Array;
  /** Where the first row there is room for would begin on the whole map. */
  private readonly start: number;

  constructor(
    private readonly terrain: Terrain,
    private readonly roads: RoadNetwork,
    private readonly sites: Sites,
    private readonly river: River,
    /** The only rows to paint, for doing it a part at a time. */
    first = 0,
    last = PAINT_H,
  ) {
    const size = PAINT_W * (Math.min(last, PAINT_H) - first);
    this.start = first * PAINT_W * 4;
    this.color = new Uint8Array(size * 4);
    this.mask = new Uint8Array(size * 4);
    this.flora = new Uint8Array(size * 4);
    this.wear = new Uint8Array(size);
  }

  get rows(): PaintRows {
    const { color, mask, flora, wear } = this;
    return { color, mask, flora, wear };
  }

  /** Takes over rows from `first` on that were painted elsewhere. */
  fill(first: number, { color, mask, flora, wear }: PaintRows): void {
    this.color.set(color, first * PAINT_W * 4);
    this.mask.set(mask, first * PAINT_W * 4);
    this.flora.set(flora, first * PAINT_W * 4);
    this.wear.set(wear, first * PAINT_W);
  }

  buildRows(from: number, to: number): void {
    const info: LandInfo = { land: Land.Meadow, edge: 0, fu: 0, fv: 0, id: 0 };
    const plan: PlanPoint = { u: 0, v: 0 };
    for (let j = from; j < Math.min(to, PAINT_H); j++) {
      const z = (j + 0.5) * TEXEL + MAP.z0;
      let town = false;
      let road = false;
      let bare = false;
      for (let i = 0; i < PAINT_W; i++) {
        const x = (i + 0.5) * TEXEL + MAP.x0;
        // Towns are asked about once for every stretch of the row.
        if (i % STRETCH === 0) {
          const middle = x + (STRETCH / 2) * TEXEL;
          town = townNear(middle, z, STRETCH * TEXEL + 30);
          road = this.roads.close(middle, z, STRETCH);
          bare = this.sites.trodden(middle, z, STRETCH);
        }
        // Out where nobody comes, one in sixteen will do for the map.
        if (x > BEYOND.x + 16 && z < BEYOND.z - 16 && (i % 4 || j % 4)) {
          const from = ((j - (j % 4)) * PAINT_W + i - (i % 4)) * 4 - this.start;
          this.color.copyWithin((j * PAINT_W + i) * 4 - this.start, from, from + 4);
          continue;
        }
        this.texel((j * PAINT_W + i) * 4, x, z, info, town ? plan : null, road, bare);
      }
    }
  }

  /**
   * `at` is the place of a texel on the whole map. The rest tells what may be close by: a town, if
   * there is a `plan`, a road, and ground that people walk on.
   */
  private texel(
    at: number,
    x: number,
    z: number,
    info: LandInfo,
    plan: PlanPoint | null,
    nearRoad: boolean,
    trodden: boolean,
  ): void {
    const k = at - this.start;
    const h = this.terrain.height(x, z);
    if (h < -8) {
      this.color.set([...PALETTE.seabed, 0], k);
      return;
    }
    // Under the paving nobody sees it.
    const town = plan ? townDistance(x, z, plan) : 200;
    if (town < -5) {
      this.color.set([...PALETTE.dust, 0], k);
      return;
    }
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
    let rows = 0;
    let lavender = 0;
    let sunflower = 0;
    let fern = 0;
    let reed = 0;
    const inField = smoothstep(1.5, 5, info.edge);
    switch (info.land) {
      case Land.Wheat:
        set(PALETTE.wheat);
        mix(info.id < 0.1 ? PALETTE.wheatPale : info.id > 0.27 ? PALETTE.wheatGreen : PALETTE.wheat, 0.7);
        mix(PALETTE.wheatDeep, clamp01(n1 * 0.6 + 0.2));
        tall = inField;
        rows = 0.35 * inField;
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
        mix(PALETTE.fallow, clamp01(0.2 + n1 * 0.2));
        lavender = inField;
        rows = inField;
        break;
      case Land.Sunflowers:
        set(PALETTE.sunflowers);
        mix(PALETTE.meadow, clamp01(0.3 + n1 * 0.3));
        sunflower = inField;
        rows = 0.6 * inField;
        break;
      case Land.Orchard:
        set(PALETTE.orchard);
        mix(PALETTE.meadowDry, clamp01(n1 * 0.6 + 0.15));
        tuft = 0.75;
        flower = clamp01(n2 + 0.3) * 0.35;
        hue = 220;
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
        rows = inField;
        break;
      case Land.Wood:
        set(PALETTE.wood);
        mix(PALETTE.floor, clamp01(n2 * 0.8 + 0.3));
        mix(PALETTE.meadow, clamp01(n1 * 0.7));
        tuft = 0.42;
        fern = clamp01(0.5 + n1 * 0.7);
        flower = clamp01(n2 - 0.1) * 0.3;
        hue = 240;
        break;
      case Land.Forest:
        // Needles and leaf mould under the trees, moss in the hollows, then stone and old snow.
        set(PALETTE.wood);
        mix(PALETTE.floor, clamp01(n2 * 0.7 + 0.55));
        mix(PALETTE.scrub, clamp01(n1 * 0.6) * 0.4);
        mix(PALETTE.alpine, smoothstep(140, 180, h + n1 * 14));
        mix(PALETTE.limestone, smoothstep(172, 212, h + n1 * 22) * 0.75);
        mix(PALETTE.snow, smoothstep(222, 244, h + n1 * 16 - slope * 14));
        tuft = 0.5 * smoothstep(212, 150, h);
        fern = clamp01(0.75 + n1 * 0.6) * smoothstep(170, 110, h);
        flower = clamp01(n2 - 0.05) * 0.35 * smoothstep(214, 170, h);
        hue = 235;
        break;
      case Land.Snow:
        set(PALETTE.snow);
        mix(PALETTE.shadow, clamp01(n1 * 0.5 + n2 * 0.4 + 0.1) * 0.5);
        break;
      case Land.Scrub:
        set(PALETTE.scrub);
        mix(PALETTE.meadow, clamp01(n1 + 0.2));
        tuft = 0.55;
        flower = clamp01(n2) * 0.25;
        hue = 230;
        break;
      case Land.Plain:
        // Dry grass, bleached and golden by turns, tall enough to ripple where nothing has grazed it.
        set(PALETTE.meadowDry);
        mix(PALETTE.wheat, clamp01(n2 * 1.1 + 0.25) * 0.7);
        mix(PALETTE.meadow, clamp01(n1 * 0.9 - 0.05) * 0.55);
        tuft = 0.8;
        tall = smoothstep(0.02, 0.4, n2 + n1 * 0.3) * 0.75;
        flower = clamp01(0.3 - n2 + n1 * 0.4) * 0.45;
        hue = n1 > 0 ? 30 : 215;
        break;
      case Land.Shore:
        set(PALETTE.meadowDry);
        mix(PALETTE.cliff, 0.3 + n1 * 0.3);
        tuft = 0.4 * smoothstep(3, 7, h);
        flower = clamp01(n2) * 0.2 * smoothstep(4, 8, h);
        hue = 210;
        reed = clamp01(0.35 + n1 * 0.6) * smoothstep(1.3, 2.4, h) * smoothstep(7.5, 4.5, h);
        break;
      default:
        // Meadows and ferny woods low down, then thin pasture, bare stone and old snow.
        set(PALETTE.alpine);
        mix(PALETTE.meadowDry, clamp01(n1 * 0.6 + n2 * 0.4 + 0.1));
        mix(PALETTE.scrub, smoothstep(70, 130, h));
        mix(PALETTE.limestone, smoothstep(150, 205, h + n1 * 22) * 0.8);
        mix(PALETTE.snow, smoothstep(214, 236, h + n1 * 16 - slope * 14));
        tuft = 0.6 * smoothstep(190, 90, h);
        flower = clamp01(n2 + 0.15) * 0.5 * smoothstep(180, 110, h);
        hue = 205;
        fern = clamp01(n1) * 0.6 * smoothstep(120, 70, h);
    }

    // Grassy strips between fields.
    if (info.edge < 5) {
      const w = 1 - inField;
      mix(PALETTE.meadow, w * 0.85);
      mix(PALETTE.hedge, smoothstep(2.6, 0.6, info.edge) * 0.55);
      tuft = Math.max(tuft, w * 0.9);
      flower = Math.max(flower * inField, w * 0.4 * clamp01(n2 + 0.5));
    }

    const alpine = [Land.Mountain, Land.Forest, Land.Snow].some((l) => l === info.land);
    const wall = alpine ? 0.3 : 0;
    const steep = smoothstep(0.42 + wall, 0.75 + wall * 1.4, slope + n1 * 0.08);
    if (steep > 0) {
      mix(alpine ? PALETTE.rock : PALETTE.cliff, steep);
      mix(PALETTE.rockDark, steep * clamp01(n1 * 0.7));
      tuft *= 1 - steep;
      flower *= 1 - steep;
      tall *= 1 - steep;
      fern *= 1 - steep;
    }
    // Winter: white all over but for the cliffs, and nothing comes up through it.
    const cold = coldAt(x, z, h + n1 * 9);
    if (cold > 0) {
      mix(PALETTE.snow, cold * (1 - 0.75 * steep));
      const left = 1 - smoothstep(0.1, 0.7, cold);
      tuft *= left;
      flower *= left;
      fern *= left;
    }
    const beach = smoothstep(3.4, 1.6, h + n1 * 0.5);
    if (beach > 0) {
      mix(PALETTE.sand, beach);
      mix(PALETTE.seabed, smoothstep(0, -5, h));
      tuft *= 1 - beach;
      flower *= 1 - beach;
      tall *= 1 - beach;
    }

    // Shingle, then reeds, along the stream.
    const wet = this.river.over(x, z);
    if (wet > -Infinity) {
      mix(PALETTE.gravel, smoothstep(1.5, 0.3, h - wet + n1 * 0.4));
      const bank = smoothstep(-0.25, 0.1, h - wet) * smoothstep(1.9, 0.9, h - wet);
      reed = Math.max(reed, bank * clamp01(0.7 + n1));
      tuft *= smoothstep(-0.1, 0.5, h - wet);
      fern *= smoothstep(0.1, 0.8, h - wet);
      flower *= smoothstep(0.1, 0.8, h - wet);
    }

    let clear = 1;
    for (const road of nearRoad && this.roads.close(x, z) ? this.roads.around(x, z, 10) : []) {
      const e = road.dist - road.road.half + n1 * 0.5;
      if (e > 9) continue;
      if (road.road.kind === 'trail') {
        // Hardly wider than the wheels that made it, with grass up to its edge and down its middle.
        mix(PALETTE.dust, smoothstep(1.5, 0.1, e) * 0.92);
        const open = smoothstep(0.2, 1.8, e);
        clear = Math.min(clear, open);
        tuft *= smoothstep(-0.3, 0.9, e);
        flower *= open;
        continue;
      }
      if (road.road.isTunnel(road.t)) {
        // Nothing grows where the hillside is opened up for a tunnel mouth.
        const mouth = !road.road.isTunnel(Math.max(0, road.t - 5)) || !road.road.isTunnel(road.t + 5);
        if (mouth && e < 7) clear = 0;
        continue;
      }
      if (road.road.isBridge(road.t) && road.y - h > 2) continue;
      const verge = smoothstep(9, 4.5, e) * (1 - cold);
      mix(PALETTE.verge, verge * 0.7);
      mix(PALETTE.dust, smoothstep(3.4, 1.6, e) * (1 - 0.8 * cold));
      const open = smoothstep(3.2, 5.6, e);
      clear = Math.min(clear, open);
      tuft = tuft * smoothstep(1.6, 3.4, e) + verge * smoothstep(1.4, 3, e) * 0.35;
      flower = flower * smoothstep(1.8, 3.6, e) + verge * open * 0.25 * clamp01(n2 + 0.4);
    }
    const bare = trodden ? this.sites.worn(x, z) : 0;
    if (bare > 0) {
      mix(PALETTE.dust, bare * 0.95 * (1 - 0.8 * cold));
      const left = 1 - smoothstep(0.1, 0.6, bare);
      clear = Math.min(clear, left);
      tuft *= left;
      flower *= left;
      this.wear[k / 4] = Math.round(bare * 255);
    }
    tall *= clear;
    if (clear === 0) tuft = flower = 0;
    lavender *= clear;
    sunflower *= clear;
    fern *= clear;
    reed *= clear;
    rows *= clear;

    if (town < 12) {
      mix(PALETTE.dust, smoothstep(5, 0.5, town + n1));
      const open = smoothstep(1.5, 5, town);
      const far = smoothstep(4, 9, town);
      tall *= far;
      lavender *= far;
      sunflower *= far;
      rows *= far;
      tuft *= open;
      flower *= open;
    }

    // Fine value jitter keeps big flat areas from looking computer-perfect.
    const v = 1 + n1 * 0.035 + n2 * 0.045 + (hash2(at, 3, 63) - 0.5) * 0.025;
    const byte = (c: number): number => clamp(Math.round(c * v), 0, 255);
    this.color[k] = byte(r);
    this.color[k + 1] = byte(g);
    this.color[k + 2] = byte(b);
    this.color[k + 3] = Math.round(rows * 255);
    this.mask[k] = Math.round(clamp01(tall) * 255);
    this.mask[k + 1] = Math.round(clamp01(tuft) * 255);
    this.mask[k + 2] = Math.round(clamp01(flower) * 255);
    this.mask[k + 3] = hue;
    this.flora[k] = Math.round(clamp01(lavender) * 255);
    this.flora[k + 1] = Math.round(clamp01(sunflower) * 255);
    this.flora[k + 2] = Math.round(clamp01(fern) * 255);
    this.flora[k + 3] = Math.round(clamp01(reed) * 255);
  }

  private index(x: number, z: number): number {
    const i = clamp(Math.floor((x - MAP.x0) / TEXEL), 0, PAINT_W - 1);
    const j = clamp(Math.floor((z - MAP.z0) / TEXEL), 0, PAINT_H - 1);
    return (j * PAINT_W + i) * 4;
  }

  /** Ground colour at a world position as sRGB bytes. */
  colorAt(x: number, z: number): { r: number; g: number; b: number } {
    const k = this.index(x, z);
    return { r: this.color[k]!, g: this.color[k + 1]!, b: this.color[k + 2]! };
  }

  /** How worn the ground is by feet and tyres, 0..1. */
  worn(x: number, z: number): number {
    return this.wear[this.index(x, z) / 4]! / 255;
  }

  /** Vegetation densities at a world position, nearest texel. */
  sample(x: number, z: number): { tall: number; tuft: number; flower: number } {
    const k = this.index(x, z);
    return {
      tall: Math.max(this.mask[k]!, this.flora[k]!, this.flora[k + 1]!) / 255,
      tuft: this.mask[k + 1]! / 255,
      flower: this.mask[k + 2]! / 255,
    };
  }
}
