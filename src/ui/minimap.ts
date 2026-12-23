import { MAP_HALF } from '../world/nature';
import { PAINT_SIZE } from '../world/paint';
import type { World } from '../world/world';
import { BLOCKS, planToWorld, STREETS, TOWN } from '../world/town';

const SIZE = 1408;
const SCALE = SIZE / (MAP_HALF * 2);

/** Round, north-up map centred on the car. The world is painted once and then only panned. */
export class Minimap {
  private readonly sheet: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    world: World,
  ) {
    this.ctx = canvas.getContext('2d')!;
    this.sheet = document.createElement('canvas');
    this.sheet.width = this.sheet.height = SIZE;
    this.paint(this.sheet.getContext('2d')!, world);
  }

  private paint(c: CanvasRenderingContext2D, world: World): void {
    const image = c.createImageData(PAINT_SIZE, PAINT_SIZE);
    const src = world.paint.color;
    const step = (MAP_HALF * 2) / PAINT_SIZE;
    for (let j = 0; j < PAINT_SIZE; j++) {
      for (let i = 0; i < PAINT_SIZE; i++) {
        const k = (j * PAINT_SIZE + i) * 4;
        const x = (i + 0.5) * step - MAP_HALF;
        const z = (j + 0.5) * step - MAP_HALF;
        const h = world.terrain.height(x, z);
        if (h < 0 || h < world.river.over(x, z)) {
          image.data.set(h < -3 ? [44, 106, 138, 255] : [78, 158, 160, 255], k);
          continue;
        }
        const lit = Math.max(0.55, Math.min(1.35, 1 + (world.terrain.height(x - 5, z + 5) - h) * -0.045));
        for (let a = 0; a < 3; a++) image.data[k + a] = src[k + a]! * lit;
        image.data[k + 3] = 255;
      }
    }
    const base = document.createElement('canvas');
    base.width = base.height = PAINT_SIZE;
    base.getContext('2d')!.putImageData(image, 0, 0);
    c.drawImage(base, 0, 0, SIZE, SIZE);

    c.save();
    c.scale(SCALE, SCALE);
    c.translate(MAP_HALF, MAP_HALF);
    c.lineJoin = c.lineCap = 'round';
    const outline = (points: { x: number; z: number }[]): void => {
      c.beginPath();
      for (const p of points) c.lineTo(p.x, p.z);
    };
    const edge = (u0: number, v0: number, u1: number, v1: number) =>
      Array.from({ length: 17 }, (_, i) => planToWorld(u0 + ((u1 - u0) * i) / 16, v0 + ((v1 - v0) * i) / 16));
    c.fillStyle = '#c8705a';
    outline([
      ...edge(TOWN.u0, TOWN.v0, TOWN.u1, TOWN.v0),
      ...edge(TOWN.u1, TOWN.v0, TOWN.u1, TOWN.v1),
      ...edge(TOWN.u1, TOWN.v1, TOWN.u0, TOWN.v1),
      ...edge(TOWN.u0, TOWN.v1, TOWN.u0, TOWN.v0),
    ]);
    c.fill();
    for (const b of BLOCKS) {
      if (b.kind === 'built') continue;
      c.fillStyle = b.kind === 'plaza' ? '#f2dcb4' : '#9fb050';
      outline([
        planToWorld(b.u0, b.v0),
        planToWorld(b.u1, b.v0),
        planToWorld(b.u1, b.v1),
        planToWorld(b.u0, b.v1),
      ]);
      c.fill();
    }
    c.strokeStyle = '#e9c39c';
    c.lineWidth = 4.6;
    for (const b of BLOCKS) {
      for (const a of b.alleys) {
        const mu = (a.u0 + a.u1) / 2;
        const mv = (a.v0 + a.v1) / 2;
        outline(a.axis === 'u' ? edge(mu, a.v0, mu, a.v1) : edge(a.u0, mv, a.u1, mv));
        c.stroke();
      }
    }
    const stroke = (width: number, color: string, draw: () => void): void => {
      c.lineWidth = width;
      c.strokeStyle = color;
      draw();
    };
    for (const [grow, color] of [
      [7, '#4a3b55'],
      [0, '#fff3df'],
    ] as const) {
      for (const r of world.roads.roads) {
        stroke(r.half * 2 + grow, color, () => {
          // Dashed where it runs underground.
          for (let i = 0; i < r.n - 1;) {
            const under = r.isTunnel(i);
            c.setLineDash(under ? [2, 26] : []);
            c.beginPath();
            c.moveTo(r.x[i]!, r.z[i]!);
            while (i < r.n - 1 && r.isTunnel(i) === under) {
              i++;
              c.lineTo(r.x[i]!, r.z[i]!);
            }
            if (!under || grow === 0) c.stroke();
          }
          c.setLineDash([]);
        });
      }
    }
    for (const s of STREETS) {
      stroke(s.half * 2 + 1, '#fff3df', () => {
        outline(
          s.axis === 'u'
            ? edge(s.at, TOWN.v0 + 5, s.at, TOWN.v1 - 5)
            : edge(TOWN.u0 + 5, s.at, TOWN.u1 - 5, s.at),
        );
        c.stroke();
      });
    }
    c.restore();
  }

  draw(x: number, z: number, yaw: number, speed: number): void {
    const c = this.ctx;
    const { width: w, height: h } = this.canvas;
    // Show more of the road ahead at speed.
    const span = 330 + Math.min(speed, 50) * 5;
    const k = w / span / SCALE;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#2c6a8a';
    c.fillRect(0, 0, w, h);
    c.translate(w / 2, h / 2);
    c.scale(k, k);
    c.drawImage(this.sheet, -(x + MAP_HALF) * SCALE, -(z + MAP_HALF) * SCALE);
    c.setTransform(1, 0, 0, 1, w / 2, h / 2);
    c.rotate(yaw);
    c.beginPath();
    c.moveTo(21, 0);
    c.lineTo(-14, 14);
    c.lineTo(-7, 0);
    c.lineTo(-14, -14);
    c.closePath();
    c.lineWidth = 7;
    c.lineJoin = 'round';
    c.strokeStyle = '#fff3df';
    c.stroke();
    c.fillStyle = '#d8402b';
    c.fill();
  }
}
