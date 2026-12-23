/** Sprays of leaves painted on one small sheet, which the crowns of all trees are covered with. */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, type Texture } from 'three';
import { Rng, TAU } from '../core/math';

export type Spray = 'solid' | 'broad' | 'needle' | 'narrow' | 'small' | 'frond' | 'big' | 'tuft';

const ORDER: readonly Spray[] = ['solid', 'broad', 'needle', 'narrow', 'small', 'frond', 'big', 'tuft'];
const CELL = 256;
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
  c.fillStyle = tone(light + 0.07);
  c.beginPath();
  c.moveTo(-long, 0);
  c.quadraticCurveTo(-long * 0.1, -wide * 1.5, long, 0);
  c.closePath();
  c.fill();
  c.restore();
}

function draw(c: CanvasRenderingContext2D, spray: Spray, rng: Rng): void {
  const m = CELL / 2;
  /** Leaves in a rough disc, darkest and biggest at the back. */
  const scatter = (count: number, long: number, wide: number, reach: number, outwards: number): void => {
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const a = i * 2.39996;
      const r = Math.sqrt(1 - t) * reach * rng.range(0.8, 1.1);
      const x = m + Math.cos(a) * r;
      const y = m + Math.sin(a) * r;
      const turn = a + rng.range(-1, 1) * (1.6 - outwards);
      const s = rng.range(0.8, 1.2);
      leaf(c, x, y, turn, long * s, wide * s, 0.5 + 0.38 * t + rng.range(-0.1, 0.12));
    }
  };
  switch (spray) {
    case 'solid':
      c.fillStyle = tone(0.86);
      c.fillRect(0, 0, CELL, CELL);
      break;
    case 'broad':
      scatter(78, 27, 11.5, 92, 0.7);
      break;
    case 'small':
      scatter(120, 16, 9.5, 102, 0.3);
      break;
    case 'big':
      scatter(44, 33, 17, 84, 0.6);
      break;
    case 'narrow':
      scatter(130, 26, 4.6, 92, 1.1);
      break;
    case 'needle':
      for (let i = 0; i < 17; i++) {
        const a = i * 2.39996;
        const r = 78 * Math.sqrt(1 - i / 17);
        const [x, y] = [m + Math.cos(a) * r, m + Math.sin(a) * r];
        for (let k = 0; k < 22; k++) {
          const b = (k / 22) * TAU + rng.range(-0.12, 0.12);
          const l = rng.range(30, 48);
          const light = 0.48 + (i / 17) * 0.36 + rng.range(-0.08, 0.1);
          leaf(c, x + Math.cos(b) * l * 0.5, y + Math.sin(b) * l * 0.5, b, l * 0.55, 3.4, light);
        }
      }
      break;
    case 'tuft':
      // Upright flames, for trees that grow close and tall.
      for (let i = 0; i < 120; i++) {
        const t = i / 120;
        const x = m + rng.range(-1, 1) * 88 * (1 - 0.35 * t);
        const y = CELL - 40 - t * 40 - rng.next() * 130;
        const s = rng.range(0.8, 1.25);
        leaf(
          c,
          x,
          y,
          -Math.PI / 2 + ((x - m) / m) * 0.55 + rng.range(-0.25, 0.25),
          25 * s,
          6 * s,
          0.62 + 0.28 * t,
        );
      }
      break;
    case 'frond':
      // Half of a feather leaf: the rib along the top edge, blades hanging off it.
      c.fillStyle = tone(0.8);
      c.fillRect(0, 0, CELL, 14);
      for (let i = 0; i < 30; i++) {
        const x = ((i + 0.5) / 30) * CELL;
        c.fillStyle = tone(0.55 + 0.32 * ((i * 7) % 5) * 0.25);
        c.beginPath();
        c.moveTo(x - 3.4, 0);
        c.lineTo(x + 3.4, 0);
        c.quadraticCurveTo(x + 11, CELL * 0.6, x + 24, CELL * rng.range(0.86, 0.97));
        c.quadraticCurveTo(x + 5, CELL * 0.6, x - 3.4, 0);
        c.fill();
      }
      break;
  }
}

function sheet(): Texture {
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
  // See-through pixels take the middle tone, or they would draw dark seams round every leaf.
  const image = c.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < image.data.length; i += 4) {
    if (image.data[i + 3]! < 8) image.data[i] = image.data[i + 1] = image.data[i + 2] = 185;
  }
  const t = new DataTexture(new Uint8Array(image.data.buffer), canvas.width, canvas.height);
  t.colorSpace = NoColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

let painted: Texture | null = null;
export const leafSheet = (): Texture => (painted ??= sheet());
