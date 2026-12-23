import { DISTRICTS } from '../world/city';
import type { District } from '../world/district';
import { MAP, MAP_W } from '../world/nature';
import { PAINT_H, PAINT_W } from '../world/paint';
import type { World } from '../world/world';

/** The sheet has the resolution of the painted ground. */
const SCALE = PAINT_W / MAP_W;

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
    this.sheet.width = PAINT_W;
    this.sheet.height = PAINT_H;
    this.paint(this.sheet.getContext('2d')!, world);
  }

  private paint(c: CanvasRenderingContext2D, world: World): void {
    const image = c.createImageData(PAINT_W, PAINT_H);
    const src = world.paint.color;
    const step = 1 / SCALE;
    for (let j = 0; j < PAINT_H; j++) {
      for (let i = 0; i < PAINT_W; i++) {
        const k = (j * PAINT_W + i) * 4;
        const x = (i + 0.5) * step + MAP.x0;
        const z = (j + 0.5) * step + MAP.z0;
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
    c.putImageData(image, 0, 0);

    c.save();
    c.scale(SCALE, SCALE);
    c.translate(-MAP.x0, -MAP.z0);
    c.lineJoin = c.lineCap = 'round';
    const outline = (points: { x: number; z: number }[]): void => {
      c.beginPath();
      for (const p of points) c.lineTo(p.x, p.z);
    };
    const edge = (d: District, u0: number, v0: number, u1: number, v1: number) =>
      Array.from({ length: 17 }, (_, i) => d.toWorld(u0 + ((u1 - u0) * i) / 16, v0 + ((v1 - v0) * i) / 16));
    for (const d of DISTRICTS) {
      const { u0, v0, u1, v1 } = d.bounds;
      c.fillStyle = d.id === 'town' ? '#c8705a' : d.id === 'centre' ? '#a9808f' : '#d9a878';
      outline([
        ...edge(d, u0, v0, u1, v0),
        ...edge(d, u1, v0, u1, v1),
        ...edge(d, u1, v1, u0, v1),
        ...edge(d, u0, v1, u0, v0),
      ]);
      c.fill();
      for (const b of d.blocks) {
        if (b.kind === 'built' || b.kind === 'homes') continue;
        c.fillStyle = b.kind === 'plaza' ? '#f2dcb4' : '#9fb050';
        outline([d.toWorld(b.u0, b.v0), d.toWorld(b.u1, b.v0), d.toWorld(b.u1, b.v1), d.toWorld(b.u0, b.v1)]);
        c.fill();
      }
      c.strokeStyle = '#e9c39c';
      c.lineWidth = 4.6;
      for (const a of d.blocks.flatMap((b) => b.alleys)) {
        const mu = (a.u0 + a.u1) / 2;
        const mv = (a.v0 + a.v1) / 2;
        outline(a.axis === 'u' ? edge(d, mu, a.v0, mu, a.v1) : edge(d, a.u0, mv, a.u1, mv));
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
    for (const d of DISTRICTS) {
      const { u0, v0, u1, v1 } = d.bounds;
      for (const s of d.streets) {
        stroke(s.half * 2 + 1, '#fff3df', () => {
          outline(s.axis === 'u' ? edge(d, s.at, v0 + 5, s.at, v1 - 5) : edge(d, u0 + 5, s.at, u1 - 5, s.at));
          c.stroke();
        });
      }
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
    c.drawImage(this.sheet, -(x - MAP.x0) * SCALE, -(z - MAP.z0) * SCALE);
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
