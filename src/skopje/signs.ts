/** Boards by the road that say which street comes next, in the letters used here. */
import { frame, type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import type { Lie } from './lie';
import type { Yard } from './raise';
import type { Tile } from './tile';

/** Letters of five dots by seven, one row after the other, each row a number whose bits are the dots. */
const DOTS: Record<string, string> = {
  А: 'ehhvhhh',
  Б: 'vgguhhu',
  В: 'uhhuhhu',
  Г: 'vgggggg',
  Д: 'eaaaavh',
  Ѓ: '4vggggg',
  Е: 'vgguggv',
  Ж: 'lle4ell',
  З: 'eh161he',
  Ѕ: 'ehge1he',
  И: 'hhjlphh',
  Ј: '71111he',
  К: 'hikokih',
  Л: '7999999',
  Љ: 'ckkmlll',
  М: 'hrllhhh',
  Н: 'hhhvhhh',
  Њ: 'kkkumlu',
  О: 'ehhhhhe',
  П: 'vhhhhhh',
  Р: 'uhhuggg',
  С: 'ehggghe',
  Т: 'v444444',
  Ќ: '4hikokh',
  У: 'hhhf1he',
  Ф: '4ellle4',
  Х: 'hha4ahh',
  Ц: 'iiiiiv1',
  Ч: 'hhhf111',
  Џ: 'hhhhhv4',
  Ш: 'lllllll',
  '0': 'ehjlphe',
  '1': '4c4444e',
  '2': 'eh1248v',
  '3': 'eh161he',
  '4': '26aiv22',
  '5': 'vgu11he',
  '6': '68guhhe',
  '7': 'v124444',
  '8': 'ehhehhe',
  '9': 'ehhf12c',
  '-': '000e000',
  '.': '0000044',
};

const BLUE = rgb(0x24549a);
const GREEN = rgb(0x1f7a4a);
const PALE = rgb(0xf6f4ec);
const POST = rgb(0x8d9294);

/** Writes from `u` on along z, on the side of a board that looks back along x. */
export function write(
  g: GeoBuilder,
  text: string,
  u: number,
  y: number,
  dot: number,
  x: number,
  c: Rgb,
): number {
  for (const letter of text) {
    const rows = DOTS[letter];
    if (!rows) {
      u += dot * 3;
      continue;
    }
    for (let j = 0; j < 7; j++) {
      const bits = parseInt(rows[j]!, 32);
      for (let i = 0; i < 5; i++) {
        if (!(bits & (16 >> i))) continue;
        let k = i;
        while (k < 4 && bits & (16 >> (k + 1))) k++;
        const [a, b, lo] = [u + i * dot, u + (k + 1) * dot, y + (6 - j) * dot];
        g.quad([x, lo, a], [x, lo, b], [x, lo + dot * 1.04, b], [x, lo + dot * 1.04, a], c);
        i = k;
      }
    }
    u += dot * 6;
  }
  return u;
}

/** How far to the right a line of writing goes. */
export const long = (text: string, dot: number): number =>
  [...text].reduce((n, l) => n + dot * (DOTS[l] ? 6 : 3), 0) - dot;

/** An arrow, turned by quarters: 1 to the left, 2 ahead, 4 to the right. */
function arrow(g: GeoBuilder, turn: number, u: number, y: number, size: number, x: number, c: Rgb): void {
  const a = turn === 1 ? Math.PI / 2 : turn === 4 ? -Math.PI / 2 : 0;
  const [cos, sin] = [Math.cos(a), Math.sin(a)];
  const at = (p: number, q: number): P3 => [
    x,
    y + size / 2 + (p * sin + q * cos) * size,
    u + size / 2 + (p * cos - q * sin) * size,
  ];
  g.quad(at(-0.09, -0.5), at(0.09, -0.5), at(0.09, 0.1), at(-0.09, 0.1), c);
  g.tri(at(-0.32, 0.06), at(0.32, 0.06), at(0, 0.5), c);
}

export function putSigns(lie: Lie, tile: Tile, y: Yard): void {
  const g = y.solid;
  for (const s of tile.signs) {
    const h = lie.height(s.x, s.z);
    const big = s.kind === 1;
    const [dot, line] = big ? [0.085, 0.95] : [0.052, 0.6];
    const c = big ? GREEN : BLUE;
    const wide = Math.max(...s.rows.map((r) => long(r.text, dot))) + line * 1.35 + 0.3;
    const high = s.rows.length * line + 0.3;
    // Those by the road stand on its right; those of the motorway hang over it.
    const [u, foot] = big ? [-wide / 2, 5.9] : [s.half + 0.9, 2.5];
    g.at = frame(s.x, h, s.z, s.angle);
    g.box(-0.04, foot, u, 0.06, foot + high, u + wide, shade(c, 0.8), { bottom: true });
    const x = -0.05;
    g.quad([x, foot, u], [x, foot, u + wide], [x, foot + high, u + wide], [x, foot + high, u], PALE);
    const m = big ? 0.07 : 0.045;
    g.quad(
      [x - 0.01, foot + m, u + m],
      [x - 0.01, foot + m, u + wide - m],
      [x - 0.01, foot + high - m, u + wide - m],
      [x - 0.01, foot + high - m, u + m],
      c,
    );
    s.rows.forEach((r, i) => {
      const at = foot + 0.15 + (s.rows.length - 1 - i) * line;
      arrow(g, r.turn, u + 0.16, at + line * 0.12, line * 0.76, x - 0.02, PALE);
      write(g, r.text, u + 0.16 + line * 1.1, at + (line - dot * 7) / 2, dot, x - 0.02, PALE);
    });
    const posts = big ? [-s.half - 1.5, s.half + 1.5] : [u + wide * 0.22, u + wide * 0.78];
    for (const v of posts) {
      g.box(
        0.06,
        -0.6,
        v - (big ? 0.16 : 0.05),
        big ? 0.38 : 0.16,
        foot + (big ? 1.4 : high * 0.9),
        v + (big ? 0.16 : 0.05),
        POST,
      );
      const [cos, sin] = [Math.cos(s.angle), Math.sin(s.angle)];
      y.block(
        s.x - sin * v + cos * 0.2,
        s.z + cos * v + sin * 0.2,
        0.18,
        0.18,
        s.angle,
        h - 1,
        h + foot,
        false,
      );
    }
    if (big)
      for (const e of [foot + 0.25, foot + 1.15])
        g.box(0.1, e, -s.half - 1.5, 0.32, e + 0.2, s.half + 1.5, POST, { bottom: true });
    g.reset();
  }
}
