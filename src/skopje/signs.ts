/** Boards by the road that say which street comes next, in the letters used here. */
import { frame, type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { type Lie, Way } from './lie';
import type { Yard } from './raise';
import type { Tile } from './tile';

/** Letters of five dots by seven, one row after the other, each row a number whose bits are the dots. */
export const DOTS: Record<string, string> = {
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
  // And those of the shops that come from elsewhere.
  A: 'ehhvhhh',
  B: 'uhhuhhu',
  C: 'ehggghe',
  D: 'uhhhhhu',
  E: 'vgguggv',
  F: 'vgguggg',
  G: 'ehgnhhf',
  H: 'hhhvhhh',
  I: 'e44444e',
  J: '71111he',
  K: 'hikokih',
  L: 'ggggggv',
  M: 'hrllhhh',
  N: 'hhpljhh',
  O: 'ehhhhhe',
  P: 'uhhuggg',
  Q: 'ehhhlid',
  R: 'uhhukih',
  S: 'fgge11u',
  T: 'v444444',
  U: 'hhhhhhe',
  V: 'hhhhha4',
  W: 'hhhllla',
  X: 'hha4ahh',
  Y: 'hhha444',
  Z: 'v1248gv',
  '&': '8kk8lid',
  '+': '044v440',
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
  // The few small letters that some houses write their name with.
  a: '00e1fhf',
  e: '00ehvge',
  l: 'c44444e',
  m: '00qllhh',
  o: '00ehhhe',
  r: '00mpggg',
  s: '00fge1u',
  t: '88s8896',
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
    const dark = (i: number, j: number): boolean =>
      i >= 0 && i < 5 && j < 7 && !!(parseInt(rows[j]!, 32) & (16 >> i));
    for (let j = 0; j < 7; j++) {
      const bits = parseInt(rows[j]!, 32);
      // Dots that only touch by a corner are drawn together, so that slanting strokes are straight.
      for (let i = 0; i < 5; i++)
        for (const s of [1, -1]) {
          if (!dark(i, j) || !dark(i + s, j + 1) || dark(i + s, j) || dark(i, j + 1)) continue;
          const [m, h] = [u + (s > 0 ? i + 1 : i) * dot, y + (6 - j) * dot];
          const tri = (up: number, side: number): void => {
            const [p, q]: [P3, P3] = [
              [x, h, m + side * dot],
              [x, h + up * dot, m],
            ];
            if (up * side > 0) g.tri([x, h, m], p, q, c);
            else g.tri([x, h, m], q, p, c);
          };
          tri(1, s);
          tri(-1, -s);
        }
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

/** The middle of a wall, which way it runs, and how far out of it something is written. */
export interface Face {
  x: number;
  y: number;
  z: number;
  angle: number;
  out: number;
}

/** Writes a name on a wall as large as there is room for, in two lines if it is long. Returns how high it is. */
export function signOn(
  g: GeoBuilder,
  at: Face,
  text: string,
  wide: number,
  high: number,
  c: Rgb,
  most = 1,
): number {
  let lines = [text];
  if (most > 1 && text.length > 15 && text.includes(' ')) {
    // Broken where both halves come out about as long.
    const cuts = [...text].flatMap((l, i) => (l === ' ' ? [i] : []));
    const cut = cuts.reduce((a, b) =>
      Math.abs(b - text.length / 2) < Math.abs(a - text.length / 2) ? b : a,
    );
    lines = [text.slice(0, cut), text.slice(cut + 1)];
  }
  const dot = Math.min(wide / Math.max(...lines.map((l) => long(l, 1))), high / (lines.length * 9.5));
  g.at = frame(at.x, at.y, at.z, at.angle - Math.PI / 2);
  const y0 = (high - (lines.length * 9.5 - 2.5) * dot) / 2;
  lines.forEach((l, i) =>
    write(g, l, -long(l, dot) / 2, y0 + (lines.length - 1 - i) * 9.5 * dot, dot, -at.out, c),
  );
  g.reset();
  return lines.length * 9.5 * dot;
}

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

/** How far to either side of the street the legs of a large board stand: clear of any slip road. */
function legs(lie: Lie, s: Tile['signs'][number]): number[] {
  const [cos, sin] = [Math.cos(s.angle), Math.sin(s.angle)];
  const least = s.half + 1.5;
  const near: [ax: number, az: number, bx: number, bz: number, half: number][] = [];
  for (const { way, line: l, width } of lie.edges) {
    if (way > Way.Service) continue;
    for (let i = 0; i + 3 < l.length; i += 2) {
      const [ax, az, bx, bz] = [l[i]!, l[i + 1]!, l[i + 2]!, l[i + 3]!];
      const reach = Math.hypot(bx - ax, bz - az) + 30;
      if (Math.abs(ax - s.x) < reach && Math.abs(az - s.z) < reach) near.push([ax, az, bx, bz, width / 2]);
    }
  }
  const clear = (v: number): boolean => {
    const [x, z] = [s.x - sin * v, s.z + cos * v];
    return near.every(([ax, az, bx, bz, half]) => {
      const [dx, dz] = [bx - ax, bz - az];
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      return Math.hypot(x - ax - dx * t, z - az - dz * t) > half + 0.7;
    });
  };
  return [-1, 1].map((side) => {
    for (let v = least; v < least + 12; v += 0.5) if (clear(side * v)) return side * v;
    // It hangs on the other one alone, then.
    return NaN;
  });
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
    const posts = big ? legs(lie, s) : [u + wide * 0.22, u + wide * 0.78];
    for (const v of posts) {
      if (Number.isNaN(v)) continue;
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
        g.box(0.1, e, posts[0]! || -wide / 2, 0.32, e + 0.2, posts[1]! || wide / 2, POST, { bottom: true });
    g.reset();
  }
}
