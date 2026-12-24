/** Stickers for the flanks of a car, drawn when somebody first wants them. */
import { CanvasTexture, SRGBColorSpace } from 'three';
import type { StickerId } from '../../game/garage';

const W = 1024;
const H = 256;
const CREAM = '#fff3df';
const INK = '#2f2838';
const POPPY = '#d8402b';
const SUN = '#f0b140';

type Pen = CanvasRenderingContext2D;

function star(c: Pen, x: number, y: number, r: number, turn: number): void {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = turn + (i * Math.PI) / 5 - Math.PI / 2;
    const k = i % 2 ? r * 0.46 : r;
    c.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k);
  }
  c.closePath();
  c.fill();
}

function flower(c: Pen, x: number, y: number, r: number, turn: number, petals: string): void {
  c.fillStyle = petals;
  for (let i = 0; i < 6; i++) {
    const a = turn + (i * Math.PI) / 3;
    c.beginPath();
    c.ellipse(x + Math.cos(a) * r * 0.58, y + Math.sin(a) * r * 0.58, r * 0.44, r * 0.3, a, 0, Math.PI * 2);
    c.fill();
  }
  c.fillStyle = petals === SUN ? CREAM : SUN;
  c.beginPath();
  c.arc(x, y, r * 0.3, 0, Math.PI * 2);
  c.fill();
}

/** Tongues of flame from the front wheel backwards. The front is on the right. */
function flames(c: Pen, color: string, k: number): void {
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(W, 20);
  const tips = [
    [250, 52],
    [90, 118],
    [330, 168],
    [170, 222],
  ] as const;
  let y = 20;
  tips.forEach(([x, at], i) => {
    const tip = W - (W - x) * k;
    const mid = lerpTo(W, tip, 0.45);
    c.bezierCurveTo(mid + 120, y - 8, mid, at + 14, tip, at);
    y = at + 30;
    const back = W - (i === tips.length - 1 ? 0 : 330 - i * 30) * k;
    c.bezierCurveTo(mid, at + 22, back - 130, y + 14, back, y);
  });
  c.lineTo(W, 250);
  c.closePath();
  c.fill();
}

const lerpTo = (a: number, b: number, t: number): number => a + (b - a) * t;

const DRAW: Record<Exclude<StickerId, 'none'>, (c: Pen) => void> = {
  checks(c) {
    const n = 32;
    const s = W / n;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < 3; j++) {
        c.fillStyle = (i + j) % 2 ? INK : CREAM;
        c.fillRect(i * s, 90 + j * s, s + 0.5, s + 0.5);
      }
    }
  },
  flowers(c) {
    const all = [
      [80, 170, 62, 0.2, CREAM],
      [215, 80, 46, 0.9, SUN],
      [330, 186, 54, 0.5, CREAM],
      [470, 90, 66, 0.1, CREAM],
      [610, 190, 48, 0.7, SUN],
      [735, 84, 52, 0.35, CREAM],
      [850, 178, 64, 0.8, CREAM],
      [962, 76, 44, 0.15, SUN],
    ] as const;
    for (const [x, y, r, turn, petals] of all) flower(c, x, y, r, turn, petals);
  },
  flames(c) {
    flames(c, POPPY, 1);
    flames(c, SUN, 0.78);
    flames(c, CREAM, 0.42);
  },
  waves(c) {
    [CREAM, '#6fb7d9', '#1f8a8c'].forEach((color, k) => {
      c.fillStyle = color;
      c.beginPath();
      c.moveTo(0, H);
      for (let x = 0; x <= W; x += 8) {
        // Steeper on one side than on the other, like the real thing.
        const a = (x / W) * Math.PI * 10 + k * 1.9;
        c.lineTo(x, 112 + k * 46 + 24 * Math.sin(a + 0.55 * Math.sin(a)));
      }
      c.lineTo(W, H);
      c.fill();
    });
  },
  bolt(c) {
    const zig = [
      [1010, 60],
      [560, 96],
      [610, 134],
      [20, 214],
      [470, 176],
      [424, 140],
    ] as const;
    for (const [color, wide] of [
      [INK, 26],
      [SUN, 0],
    ] as const) {
      c.beginPath();
      for (const [x, y] of zig) c.lineTo(x, y);
      c.closePath();
      c.fillStyle = c.strokeStyle = color;
      c.lineWidth = wide;
      c.lineJoin = 'round';
      c.fill();
      if (wide) c.stroke();
    }
  },
  stars(c) {
    c.fillStyle = CREAM;
    for (let i = 0; i < 9; i++) {
      // Big ones at the front, trailing off towards the back.
      const k = i / 8;
      star(c, W * (0.045 + 0.89 * k ** 0.85), 140 - 34 * Math.sin(i * 1.9), 16 + 58 * k, i * 0.5);
    }
  },
};

const made = new Map<string, CanvasTexture>();

export function stickerTexture(id: Exclude<StickerId, 'none'>): CanvasTexture {
  let t = made.get(id);
  if (!t) {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    DRAW[id](canvas.getContext('2d')!);
    t = new CanvasTexture(canvas);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    made.set(id, t);
  }
  return t;
}
