/** Hand-painted shop names and hanging pictograms, all from one small texture. */
import { CanvasTexture, Mesh, MeshLambertMaterial, SRGBColorSpace } from 'three';
import { type Bare, dress, join } from '../bake';
import type { Frame, P3 } from '../geo';
import { openAir } from '../openAir';

const NAMES = [
  'BAR CENTRALE',
  'PANIFICIO',
  'GELATERIA',
  'FIORI',
  'LIBRERIA',
  'TRATTORIA',
  'OTTICA',
  'PESCHERIA',
];
const INKS = ['#fff3dc', '#fff3dc', '#3a3344', '#fff3dc', '#fff3dc', '#3a3344', '#fff3dc', '#fff3dc'];
const BACKS = ['#a83f32', '#8a5a34', '#f3d9b0', '#4d7048', '#3f5b80', '#f0c063', '#3b7a78', '#46688f'];
export const SHOPS = NAMES.length;
export const signColor = (kind: number): number => parseInt(BACKS[kind]!.slice(1), 16);

const W = 512;
const ROW = 96;
const ICON = 96;

function picture(c: CanvasRenderingContext2D, kind: number): void {
  c.lineWidth = 6;
  c.lineCap = c.lineJoin = 'round';
  const path = (draw: () => void, fill = true): void => {
    c.beginPath();
    draw();
    if (fill) c.fill();
    else c.stroke();
  };
  switch (kind) {
    case 0: // Cup.
      path(() => {
        c.moveTo(-22, -8);
        c.lineTo(16, -8);
        c.quadraticCurveTo(14, 22, -3, 22);
        c.quadraticCurveTo(-20, 22, -22, -8);
      });
      path(() => c.ellipse(20, 2, 9, 8, 0, 0, Math.PI * 2), false);
      path(() => {
        c.moveTo(-10, -16);
        c.quadraticCurveTo(-16, -24, -8, -30);
        c.moveTo(4, -16);
        c.quadraticCurveTo(-2, -24, 6, -30);
      }, false);
      break;
    case 1: // Pretzel.
      path(() => {
        c.ellipse(-11, 0, 13, 15, 0.4, 0, Math.PI * 2);
        c.moveTo(25, 0);
        c.ellipse(11, 0, 13, 15, -0.4, 0, Math.PI * 2);
      }, false);
      break;
    case 2: // Cone.
      path(() => {
        c.arc(0, -12, 17, Math.PI, 0);
        c.lineTo(0, 30);
      });
      break;
    case 3: // Flower.
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        path(() => c.arc(Math.cos(a) * 15, Math.sin(a) * 15, 10, 0, Math.PI * 2));
      }
      break;
    case 4: // Open book.
      path(() => {
        c.moveTo(0, 18);
        c.quadraticCurveTo(-14, 8, -28, 14);
        c.lineTo(-28, -14);
        c.quadraticCurveTo(-14, -20, 0, -10);
        c.quadraticCurveTo(14, -20, 28, -14);
        c.lineTo(28, 14);
        c.quadraticCurveTo(14, 8, 0, 18);
      });
      break;
    case 5: // Wine glass.
      path(() => {
        c.moveTo(-15, -26);
        c.lineTo(15, -26);
        c.quadraticCurveTo(16, 2, 0, 4);
        c.quadraticCurveTo(-16, 2, -15, -26);
      });
      path(() => {
        c.moveTo(0, 2);
        c.lineTo(0, 24);
        c.moveTo(-12, 25);
        c.lineTo(12, 25);
      }, false);
      break;
    case 6: // Spectacles.
      path(() => {
        c.arc(-15, 2, 12, 0, Math.PI * 2);
        c.moveTo(27, 2);
        c.arc(15, 2, 12, 0, Math.PI * 2);
        c.moveTo(-4, -2);
        c.quadraticCurveTo(0, -7, 4, -2);
      }, false);
      break;
    default: // Fish.
      path(() => {
        c.moveTo(-26, 0);
        c.quadraticCurveTo(0, -24, 16, 0);
        c.lineTo(28, -13);
        c.lineTo(28, 13);
        c.lineTo(16, 0);
        c.quadraticCurveTo(0, 24, -26, 0);
      });
  }
}

function texture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = ROW * SHOPS;
  const c = canvas.getContext('2d')!;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (let i = 0; i < SHOPS; i++) {
    c.fillStyle = BACKS[i]!;
    c.fillRect(0, i * ROW, W, ROW);
    c.fillStyle = c.strokeStyle = INKS[i]!;
    c.lineWidth = 3;
    c.beginPath();
    c.roundRect(8, i * ROW + 8, W - ICON - 20, ROW - 16, 30);
    c.stroke();
    c.font = '600 60px "Barlow Condensed", "Arial Narrow", sans-serif';
    c.fillText(NAMES[i]!, (W - ICON) / 2 - 2, i * ROW + ROW / 2 + 4, W - ICON - 60);
    c.save();
    c.translate(W - ICON / 2, i * ROW + ROW / 2);
    picture(c, i);
    c.restore();
  }
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export class SignPainter {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly uv: number[] = [];

  private point(at: Frame, p: P3, n: P3, u: number, v: number): void {
    this.pos.push(at.x + p[0] * at.cos - p[2] * at.sin, at.y + p[1], at.z + p[0] * at.sin + p[2] * at.cos);
    this.nor.push(n[0] * at.cos - n[2] * at.sin, n[1], n[0] * at.sin + n[2] * at.cos);
    this.uv.push(u, 1 - v);
  }

  /** Name board on a facade, with a rounded outline. */
  board(at: Frame, x: number, y: number, z: number, w: number, h: number, kind: number): void {
    const r = h / 2;
    const n = 6;
    const rim: [number, number][] = [];
    for (let i = 0; i <= n; i++) {
      const a = Math.PI / 2 + (i / n) * Math.PI;
      rim.push([-w / 2 + r + Math.cos(a) * r, Math.sin(a) * r]);
    }
    for (let i = 0; i <= n; i++) {
      const a = -Math.PI / 2 + (i / n) * Math.PI;
      rim.push([w / 2 - r + Math.cos(a) * r, Math.sin(a) * r]);
    }
    const put = ([a, b]: readonly [number, number]): void =>
      this.point(
        at,
        [x + a, y + b, z],
        [0, 0, 1],
        ((a / w + 0.5) * (W - ICON)) / W,
        (kind + 0.5 - (b / h) * 0.98) / SHOPS,
      );
    for (let i = 0; i < rim.length; i++) {
      put([0, 0]);
      put(rim[i]!);
      put(rim[(i + 1) % rim.length]!);
    }
  }

  /** Pictogram on both faces of a hanging disc, whose axis runs along the facade. */
  disc(at: Frame, x: number, y: number, z: number, r: number, kind: number): void {
    const n = 16;
    for (const f of [1, -1]) {
      const put = (k: number, a: number): void => {
        const c = Math.cos(a) * k;
        const s = Math.sin(a) * k;
        this.point(
          at,
          [x + f * 0.024, y + s * r, z - f * c * r],
          [f, 0, 0],
          (W - ICON / 2 + c * ICON * 0.42) / W,
          (kind + 0.5 - s * 0.42) / SHOPS,
        );
      };
      for (let i = 0; i < n; i++) {
        put(0, 0);
        put(1, (i / n) * Math.PI * 2);
        put(1, ((i + 1) / n) * Math.PI * 2);
      }
    }
  }

  /** Everything painted so far, to be hung up by `hang`. */
  build(): Bare {
    const part = (name: string, list: readonly number[], size: number): Bare['attributes'][number] => ({
      name,
      array: new Float32Array(list),
      size,
      normalized: false,
    });
    const attributes = [part('position', this.pos, 3), part('normal', this.nor, 3), part('uv', this.uv, 2)];
    return { attributes, index: null, box: null, sphere: null };
  }
}

export function hang(signs: readonly Bare[]): Mesh {
  const mesh = new Mesh(dress(join(signs)), openAir(new MeshLambertMaterial({ map: texture() })));
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  return mesh;
}
