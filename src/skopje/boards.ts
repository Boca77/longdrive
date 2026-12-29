/** Names over the doors of Skopje: what is really there, in the colours of whoever it belongs to. */
import { SKOPJE } from './where';
import { hash2 } from '../core/math';
import { frame, type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { dyed } from './balcony';
import type { Lie } from './lie';
import { long, write } from './signs';
import { Sort, type Tile } from './tile';

const WHITE = rgb(0xf6f4ee);
const INK = rgb(0x2b2c30);

/** Names that everybody here knows by their colours: the board, and what is written on it. */
const BRANDS: readonly (readonly [RegExp, number, number])[] = [
  [/СТОПАНСКА|STOPANSKA/, 0x0c6a72, 0xffffff],
  [/КОМЕРЦИЈАЛНА|КОМЕЕЦИЈАЛНА|KOMERCIJALNA/, 0x1c4c97, 0xffffff],
  [/НЛБ|NLB|ТУТУНСКА/, 0x2f1a6e, 0xffffff],
  [/ШПАРКАСЕ|SPARKASSE/, 0xd5281e, 0xffffff],
  [/ХАЛК|HALK/, 0x0b5aa6, 0xffffff],
  [/СИЛК|SILK/, 0x8c1d2b, 0xffffff],
  [/УНИ ?БАНКА|UNIBANK/, 0x17427f, 0xffffff],
  [/ВЕРО|VERO/, 0xd02a26, 0xffffff],
  [/РАМСТОР|RAMSTORE/, 0xe2571f, 0xffffff],
  [/ТИНЕКС|TINEX/, 0xd3232a, 0xffffff],
  [/^КАМ$|KAM/, 0xf2c51c, 0xc3221f],
  [/ЖИТО/, 0xc8262b, 0xffffff],
  [/СТОКОМАК|STOKOMAK/, 0x1d7d3f, 0xffffff],
  [/ЗЕГИН|ZEGIN/, 0x17803f, 0xffffff],
  [/ЕУРОФАРМ|EUROFARM/, 0x15774f, 0xffffff],
  [/ТЕЛЕКОМ|TELEKOM/, 0xd6006d, 0xffffff],
  [/^A1|^А1/, 0xd4251c, 0xffffff],
  [/НЕПТУН|NEPTUN/, 0xe5231d, 0xffffff],
  [/СЕТЕК|SETEC/, 0x1a4d94, 0xffffff],
  [/АНХОЧ|ANHOCH/, 0xe0701c, 0xffffff],
  [/DM|ДМ ДРОГЕРИЕ/, 0xf3efe6, 0x24408e],
  [/JYSK|ЈУСК|ЈИСК/, 0x17375e, 0xffffff],
  [/ПОШТА|POSTA/, 0xf2c31f, 0x1d2f63],
  [/КФЦ|KFC/, 0xb9192b, 0xffffff],
  [/БУРГЕР КИНГ|BURGER KING/, 0xe5d9c3, 0xc8301f],
  [/МАКПЕТРОЛ|MAKPETROL/, 0xf2cf24, 0x20242c],
];
/** What the others have, by what they do. */
const PLAIN: Readonly<Record<number, readonly (readonly [number, number])[]>> = {
  [Sort.Shop]: [
    [0x2d3035, 0xf6f4ee],
    [0xf0ece2, 0x2b2c30],
    [0x8e2f2c, 0xf6f4ee],
    [0x2c4a6b, 0xf6f4ee],
    [0xd9d5ca, 0x7a2b28],
  ],
  [Sort.Food]: [
    [0x3a2b22, 0xf0ddb4],
    [0x23372c, 0xf0e8d2],
    [0xefe5d0, 0x5a2f1e],
    [0x2b2c30, 0xe9b64c],
  ],
  [Sort.Bank]: [[0x24518c, 0xffffff]],
  [Sort.Pharmacy]: [[0x1c8a4b, 0xffffff]],
  [Sort.Market]: [
    [0xcf2f27, 0xffffff],
    [0x23803f, 0xffffff],
  ],
};
const QUIET = [[0xe9e5da, 0x2b3a52]] as const;

export function dress(text: string, sort: number, luck: number): [Rgb, Rgb] {
  const known = BRANDS.find(([name]) => name.test(text));
  if (known) return [rgb(known[1]), rgb(known[2])];
  const list = PLAIN[sort] ?? QUIET;
  const [c, ink] = list[Math.floor(luck * list.length)]!;
  return [rgb(c), rgb(ink)];
}

/** A cross that pharmacies hang out over the pavement. */
function cross(g: GeoBuilder, u: number, y: number, c: Rgb): void {
  g.box(u - 0.03, y + 0.3, 0, u + 0.03, y + 0.36, 0.35, INK, { bottom: true });
  g.box(u - 0.05, y + 0.22, 0.3, u + 0.05, y + 0.46, 1.02, c, { bottom: true });
  g.box(u - 0.05, y - 0.02, 0.54, u + 0.05, y + 0.7, 0.78, c, { bottom: true });
}

/** The machine in the wall of a bank. */
function teller(g: GeoBuilder, u: number, y: number, c: Rgb): void {
  g.box(u - 0.45, y - 0.2, 0, u + 0.45, y + 2.1, 0.16, c);
  const screen = (a: number, b: number, lo: number, hi: number, tone: Rgb): void =>
    g.quad([u + a, y + lo, 0.17], [u + b, y + lo, 0.17], [u + b, y + hi, 0.17], [u + a, y + hi, 0.17], tone);
  screen(-0.3, 0.3, 0.8, 1.5, rgb(0x3b4047));
  screen(-0.2, 0.2, 1.12, 1.42, rgb(0x7fb6d6));
  screen(-0.35, 0.35, 1.68, 1.98, WHITE);
}

export function putBoards(lie: Lie, tile: Tile, near: (x: number, z: number) => GeoBuilder): void {
  if (!SKOPJE) return;
  for (const { x, z, angle, sort, wide, high, text } of tile.boards) {
    const g = near(x, z);
    const luck = hash2(Math.round(x * 3), Math.round(z * 3), 71);
    const [own, ink] = dress(text, sort, luck);
    const c = dyed(own);
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const foot = lie.height(x - sin * 0.6, z + cos * 0.6) + 0.15;
    const y = foot + high;
    const half = wide / 2;
    const tall = 0.72;
    const dot = Math.min(0.066, (wide - 0.35) / long(text, 1));
    // Letters of their own on the wall, or on a board that is lit from behind.
    g.at = frame(x, y, z, angle);
    g.box(-half, 0, 0, half, tall, 0.17, c, { bottom: true, top: shade(c, 0.85), base: shade(c, 0.94) });
    const edge = shade(c, c[0] + c[1] + c[2] > 1.2 ? 0.75 : 1.5);
    for (const [lo, hi] of [
      [0, 0.03],
      [tall - 0.03, tall],
    ] as const) {
      const at = (u: number, v: number): P3 => [u, v, 0.175];
      g.quad(at(-half, lo), at(half, lo), at(half, hi), at(-half, hi), edge);
    }
    if (sort === Sort.Pharmacy) cross(g, half - 0.1, -0.25, c);
    if (sort === Sort.Bank && wide < 9) teller(g, half - 0.7, foot - y, c);
    g.at = frame(x, y, z, angle - Math.PI / 2);
    write(g, text, -long(text, dot) / 2, tall / 2 - dot * 3.5, dot, -0.18, ink);
    g.reset();
  }
}
