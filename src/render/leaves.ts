/**
 * Sprays of leaves on one small sheet, which the crowns of all trees are covered with. They are made of leaves
 * that were photographed, see `skins.ts`, or painted here if those are missing.
 */
import { LinearFilter, LinearMipmapLinearFilter, NoColorSpace, Texture } from 'three';
import { Rng, TAU } from '../core/math';

export type Spray = 'solid' | 'broad' | 'needle' | 'narrow' | 'small' | 'frond' | 'big' | 'tuft';

const ORDER: readonly Spray[] = ['solid', 'broad', 'needle', 'narrow', 'small', 'frond', 'big', 'tuft'];
const CELL = 512;
const COLUMNS = 4;
const ROWS = 2;

/** Where on the sheet a point of a spray lies: `u` runs across it and `v` down it, from 0 to 1. */
export function onSheet(spray: Spray, u: number, v: number): [number, number] {
  const i = ORDER.indexOf(spray);
  const e = 0.012;
  const x = (i % COLUMNS) + e + (1 - 2 * e) * u;
  const y = Math.floor(i / COLUMNS) + e + (1 - 2 * e) * v;
  return [x / COLUMNS, y / ROWS];
}

/** Lightness goes in the colours; the tree gives the hue. */
const tone = (v: number): string => {
  const k = Math.round(Math.min(1, Math.max(0, v)) * 255);
  return `rgb(${k},${k},${k})`;
};

function leaf(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  long: number,
  wide: number,
  light: number,
): void {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.fillStyle = tone(light);
  c.beginPath();
  c.moveTo(-long, 0);
  c.quadraticCurveTo(-long * 0.1, -wide * 1.5, long, 0);
  c.quadraticCurveTo(-long * 0.1, wide * 1.5, -long, 0);
  c.fill();
  // One half a touch lighter, as if folded along the rib.
  c.fillStyle = tone(light + 0.09);
  c.beginPath();
  c.moveTo(-long, 0);
  c.quadraticCurveTo(-long * 0.1, -wide * 1.5, long, 0);
  c.closePath();
  c.fill();
  c.restore();
}

function draw(c: CanvasRenderingContext2D, spray: Spray, rng: Rng): void {
  const m = CELL / 2;
  /** Leaves in bunches at the ends of twigs, with gaps between them; the darkest are at the back. */
  const scatter = (count: number, long: number, wide: number, reach: number, outwards: number): void => {
    const ends = Array.from({ length: 30 }, (_, i) => {
      const [a, r] = [i * 2.39996 + rng.range(-0.3, 0.3), Math.sqrt((i + 0.5) / 30) * reach * 0.86];
      return {
        x: m + Math.cos(a) * r,
        y: m + Math.sin(a) * r,
        light: rng.range(-0.1, 0.12),
        order: rng.next(),
      };
    }).sort((p, q) => p.order - q.order);
    for (let i = 0; i < count; i++) {
      const t = i / count;
      // Half of them bunch by bunch, one lying over the other, and before that a thin layer all over.
      const e = ends[i < count * 0.4 ? i % ends.length : Math.floor(((t - 0.4) / 0.6) * ends.length)]!;
      const a = rng.range(0, TAU);
      const r = Math.sqrt(rng.next()) * reach * (t < 0.4 ? 0.3 : 0.2);
      const [x, y] = [e.x + Math.cos(a) * r, e.y + Math.sin(a) * r];
      const turn = Math.atan2(y - m, x - m) * outwards + a * (1 - outwards) + rng.range(-1, 1);
      const s = rng.range(0.75, 1.25);
      const light = t < 0.4 ? 0.36 : 0.6 + e.light;
      leaf(c, x, y, turn, long * s, wide * s, light + rng.range(-0.15, 0.2));
    }
  };
  /** Thin wood that shows where the leaves leave gaps. */
  const twigs = (r: Rng, n: number): void => {
    c.strokeStyle = tone(0.24);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + r.range(-0.2, 0.2);
      c.lineWidth = r.range(2, 4.5);
      c.beginPath();
      c.moveTo(m, m);
      c.quadraticCurveTo(
        m + Math.cos(a + 0.4) * 90,
        m + Math.sin(a + 0.4) * 90,
        m + Math.cos(a) * 200,
        m + Math.sin(a) * 200,
      );
      c.stroke();
    }
  };
  switch (spray) {
    case 'solid':
      c.fillStyle = tone(0.86);
      c.fillRect(0, 0, CELL, CELL);
      break;
    case 'broad':
      twigs(rng, 13);
      scatter(760, 15.5, 7.6, 196, 0.6);
      break;
    case 'small':
      twigs(rng, 11);
      scatter(900, 12, 6.4, 202, 0.3);
      break;
    case 'big':
      twigs(rng, 9);
      scatter(300, 25, 13, 184, 0.6);
      break;
    case 'narrow':
      twigs(rng, 12);
      scatter(430, 27, 5, 180, 1.1);
      break;
    case 'needle':
      for (let i = 0; i < 46; i++) {
        const a = i * 2.39996;
        const r = 166 * Math.sqrt(1 - i / 46);
        const [x, y] = [m + Math.cos(a) * r, m + Math.sin(a) * r];
        for (let k = 0; k < 22; k++) {
          const b = (k / 22) * TAU + rng.range(-0.12, 0.12);
          const l = rng.range(30, 48);
          const light = 0.48 + (i / 46) * 0.36 + rng.range(-0.08, 0.1);
          leaf(c, x + Math.cos(b) * l * 0.5, y + Math.sin(b) * l * 0.5, b, l * 0.55, 2.6, light);
        }
      }
      break;
    case 'tuft':
      // Upright flames, for trees that grow close and tall.
      for (let i = 0; i < 380; i++) {
        const t = i / 380;
        const x = m + rng.range(-1, 1) * 190 * (1 - 0.35 * t);
        const y = CELL - 70 - t * 80 - rng.next() * 270;
        const s = rng.range(0.8, 1.25);
        leaf(
          c,
          x,
          y,
          -Math.PI / 2 + ((x - m) / m) * 0.55 + rng.range(-0.25, 0.25),
          27 * s,
          5.5 * s,
          0.5 + 0.34 * t + rng.range(-0.12, 0.12),
        );
      }
      break;
    case 'frond':
      // Half of a feather leaf: the rib along the top edge, blades hanging off it.
      c.fillStyle = tone(0.8);
      c.fillRect(0, 0, CELL, 22);
      for (let i = 0; i < 44; i++) {
        const x = ((i + 0.5) / 44) * CELL;
        c.fillStyle = tone(0.55 + 0.32 * ((i * 7) % 5) * 0.25);
        c.beginPath();
        c.moveTo(x - 5, 0);
        c.lineTo(x + 5, 0);
        c.quadraticCurveTo(x + 18, CELL * 0.6, x + 44, CELL * rng.range(0.86, 0.97));
        c.quadraticCurveTo(x + 8, CELL * 0.6, x - 5, 0);
        c.fill();
      }
      break;
  }
}

function painting(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = CELL * COLUMNS;
  canvas.height = CELL * ROWS;
  const c = canvas.getContext('2d')!;
  ORDER.forEach((spray, i) => {
    c.save();
    c.translate((i % COLUMNS) * CELL, Math.floor(i / COLUMNS) * CELL);
    c.beginPath();
    c.rect(0, 0, CELL, CELL);
    c.clip();
    draw(c, spray, new Rng(640 + i));
    c.restore();
  });
  return canvas;
}

function sheet(): Texture {
  const t = new Texture();
  // Rows count from the top, as on the sheet.
  t.flipY = false;
  t.premultiplyAlpha = false;
  t.colorSpace = NoColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  return t;
}

let own: Texture | null = null;
/** Empty until {@link layLeaves} has been called. */
export const leafSheet = (): Texture => (own ??= sheet());

/** Puts the photographed leaves on it, or painted ones. */
export function layLeaves(photo: ImageBitmap | null): void {
  const t = leafSheet();
  t.image = photo ?? painting();
  t.needsUpdate = true;
}
