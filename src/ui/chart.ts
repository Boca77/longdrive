/** What both maps share: the painted ground, the roads, and everything marked on them. */
import { lengthOf, type Piece, toWorldOf } from '../world/works';
import { airfieldToWorld } from '../world/airfield';
import { DISTRICTS } from '../world/city';
import type { District, Vec2 } from '../world/district';
import { dockOutlines } from '../world/docks';
import { MAP, MAP_W } from '../world/nature';
import { PAINT_H, PAINT_W } from '../world/paint';
import type { World } from '../world/world';

/** Pixels per metre of the painted sheet. */
export const SHEET = PAINT_W / MAP_W;

export const INK = '#2a1f33';
export const PAPER = '#fff3df';
const OUTLINE = '#4a3b55';
const DIRT = '#9a5f38';
const POPPY = '#d8402b';
const SUN = '#f0b140';
const WAY = '#2b59c3';
const TEAL = '#1f7f84';

export interface Spot extends Vec2 {
  /** Picked out by the player. */
  on: boolean;
  /** The best place reached there, if it has been raced. */
  place?: number | undefined;
}

/** A place, found or not. */
export interface Pin extends Vec2 {
  found: boolean;
  on: boolean;
}

/** Whatever is laid over a map. */
export interface Overlay {
  /** The way to go. */
  way: readonly Vec2[];
  /** The race being run or looked at. */
  track: readonly Vec2[];
  gates: readonly (Vec2 & { last: boolean })[];
  spots: readonly Spot[];
  rivals: readonly Vec2[];
  /** Places, on the big map. */
  pins?: readonly Pin[];
  garages?: readonly (Vec2 & { on: boolean })[];
  /** What the player has built. */
  works?: readonly Piece[];
}

interface Stretch {
  line: Path2D;
  width: number;
  under: boolean;
  /** Unpaved, and drawn as a thin brown line. */
  dirt?: boolean;
}

const edge = (d: District, u0: number, v0: number, u1: number, v1: number): Vec2[] =>
  Array.from({ length: 17 }, (_, i) => d.toWorld(u0 + ((u1 - u0) * i) / 16, v0 + ((v1 - v0) * i) / 16));

export function lineOf(points: readonly Vec2[], every = 1): Path2D {
  const p = new Path2D();
  points.forEach((q, i) => {
    if (i % every === 0 || i === points.length - 1) p.lineTo(q.x, q.z);
  });
  return p;
}

export class Chart {
  /** The world painted once, roads and all. */
  readonly sheet = document.createElement('canvas');
  private readonly roads: Stretch[] = [];
  private readonly streets: Stretch[] = [];

  constructor(world: World) {
    for (const r of world.roads.roads) {
      for (let i = 0; i < r.n - 1;) {
        const under = r.isTunnel(i);
        const line = new Path2D();
        line.moveTo(r.x[i]!, r.z[i]!);
        while (i < r.n - 1 && r.isTunnel(i) === under) {
          i++;
          line.lineTo(r.x[i]!, r.z[i]!);
        }
        this.roads.push({ line, width: r.half * 2, under, dirt: r.kind === 'trail' });
      }
    }
    for (const d of DISTRICTS) {
      const { u0, v0, u1, v1 } = d.bounds;
      for (const s of d.streets) {
        const along =
          s.axis === 'u' ? edge(d, s.at, v0 + 5, s.at, v1 - 5) : edge(d, u0 + 5, s.at, u1 - 5, s.at);
        this.streets.push({ line: lineOf(along), width: s.half * 2 + 1, under: false });
      }
    }
    this.sheet.width = PAINT_W;
    this.sheet.height = PAINT_H;
    const c = this.sheet.getContext('2d')!;
    this.paint(c, world);
    c.setTransform(SHEET, 0, 0, SHEET, -MAP.x0 * SHEET, -MAP.z0 * SHEET);
    this.towns(c);
    for (const { corners } of world.terrain.paving.slabs) {
      const slab = lineOf(corners.map(([x, z]) => airfieldToWorld(x, z)));
      slab.closePath();
      c.fillStyle = c.strokeStyle = '#e6d5b8';
      c.lineWidth = 1;
      c.fill(slab);
      c.stroke(slab);
    }
    for (const corners of dockOutlines()) {
      const slab = lineOf(corners);
      slab.closePath();
      c.fillStyle = c.strokeStyle = '#e6d5b8';
      c.lineWidth = 1;
      c.fill(slab);
      c.stroke(slab);
    }
    this.drawRoads(c, 0);
  }

  private paint(c: CanvasRenderingContext2D, world: World): void {
    const image = c.createImageData(PAINT_W, PAINT_H);
    const water = c.createImageData(PAINT_W, PAINT_H);
    const src = world.paint.color;
    const step = 1 / SHEET;
    for (let j = 0; j < PAINT_H; j++) {
      for (let i = 0; i < PAINT_W; i++) {
        const k = (j * PAINT_W + i) * 4;
        const x = (i + 0.5) * step + MAP.x0;
        const z = (j + 0.5) * step + MAP.z0;
        const h = world.terrain.height(x, z);
        if (h < 0 || h < world.river.over(x, z)) {
          water.data.set(h < -3 ? [44, 106, 138, 255] : [78, 158, 160, 255], k);
          continue;
        }
        const lit = Math.max(0.55, Math.min(1.35, 1 + (world.terrain.height(x - 5, z + 5) - h) * -0.045));
        for (let a = 0; a < 3; a++) image.data[k + a] = src[k + a]! * lit;
        image.data[k + 3] = 255;
      }
    }
    c.putImageData(image, 0, 0);
    // From this high up the ground reads better with its small patches run together.
    const soft = document.createElement('canvas');
    const s = soft.getContext('2d')!;
    soft.width = PAINT_W / 16;
    soft.height = PAINT_H / 16;
    s.imageSmoothingQuality = c.imageSmoothingQuality = 'high';
    s.drawImage(this.sheet, 0, 0, soft.width, soft.height);
    c.globalCompositeOperation = 'source-atop';
    c.globalAlpha = 0.6;
    c.drawImage(soft, 0, 0, PAINT_W, PAINT_H);
    c.globalCompositeOperation = 'destination-over';
    c.globalAlpha = 1;
    soft.width = PAINT_W;
    soft.height = PAINT_H;
    s.putImageData(water, 0, 0);
    c.drawImage(soft, 0, 0);
    c.globalCompositeOperation = 'source-over';
  }

  private towns(c: CanvasRenderingContext2D): void {
    c.lineJoin = c.lineCap = 'round';
    for (const d of DISTRICTS) {
      const { u0, v0, u1, v1 } = d.bounds;
      c.fillStyle = d.id === 'town' ? '#c8705a' : d.id === 'centre' ? '#a9808f' : '#d9a878';
      c.fill(
        lineOf([
          ...edge(d, u0, v0, u1, v0),
          ...edge(d, u1, v0, u1, v1),
          ...edge(d, u1, v1, u0, v1),
          ...edge(d, u0, v1, u0, v0),
        ]),
      );
      for (const b of d.blocks) {
        if (b.kind === 'built' || b.kind === 'homes') continue;
        c.fillStyle = b.kind === 'plaza' ? '#f2dcb4' : '#9fb050';
        c.fill(
          lineOf([
            d.toWorld(b.u0, b.v0),
            d.toWorld(b.u1, b.v0),
            d.toWorld(b.u1, b.v1),
            d.toWorld(b.u0, b.v1),
          ]),
        );
      }
      c.strokeStyle = '#e9c39c';
      c.lineWidth = 4.6;
      for (const a of d.blocks.flatMap((b) => b.alleys)) {
        const mu = (a.u0 + a.u1) / 2;
        const mv = (a.v0 + a.v1) / 2;
        c.stroke(lineOf(a.axis === 'u' ? edge(d, mu, a.v0, mu, a.v1) : edge(d, a.u0, mv, a.u1, mv)));
      }
    }
  }

  /** Draws in metres. No road gets thinner than `least`. */
  drawRoads(c: CanvasRenderingContext2D, least: number): void {
    c.lineJoin = c.lineCap = 'round';
    const grow = Math.min(7, Math.max(least * 1.4, 3));
    const rim = least ? grow : 7;
    // Trails go under everything else.
    for (const [color, wide] of [
      [PAPER, true],
      [DIRT, false],
    ] as const) {
      c.strokeStyle = color;
      c.setLineDash(wide ? [] : [Math.max(14, least * 2.4), Math.max(9, least * 1.8)]);
      for (const r of this.roads) {
        if (!r.dirt) continue;
        c.lineWidth = Math.max(r.width, least * 0.62) + (wide ? grow * 0.8 : 0);
        c.stroke(r.line);
      }
    }
    c.setLineDash([]);
    c.strokeStyle = OUTLINE;
    for (const r of this.roads) {
      if (r.under || r.dirt) continue;
      c.lineWidth = Math.max(r.width, least) + rim;
      c.stroke(r.line);
    }
    c.strokeStyle = PAPER;
    for (const r of this.roads) {
      if (r.dirt) continue;
      // Dashed where it runs underground.
      c.setLineDash(r.under ? [2, 26] : []);
      c.lineWidth = Math.max(r.width, least);
      c.stroke(r.line);
    }
    c.setLineDash([]);
    for (const s of this.streets) {
      c.lineWidth = Math.max(s.width, least * 0.6);
      c.stroke(s.line);
    }
  }
}

/** Lays things over a map already set up to draw in metres; `px` is the size of a pixel there. */
/** What the player has built, as it lies. */
export function drawWorks(c: CanvasRenderingContext2D, pieces: readonly Piece[], px: number): void {
  c.lineJoin = 'round';
  for (const p of pieces) {
    // Small ones are drawn a little larger than they are, or they could not be made out.
    const long = Math.max(lengthOf(p), 5 * px);
    const half = Math.max(p.wide / 2, 2 * px);
    const corners = [
      [0, -half],
      [long, -half],
      [long, half],
      [0, half],
    ] as const;
    c.beginPath();
    for (const [u, v] of corners) {
      const w = toWorldOf(p, u, v);
      c.lineTo(w.x, w.z);
    }
    c.closePath();
    c.strokeStyle = PAPER;
    c.lineWidth = 3 * px;
    c.stroke();
    c.fillStyle = POPPY;
    c.fill();
  }
}

export function drawLines(c: CanvasRenderingContext2D, o: Overlay, px: number): void {
  c.lineJoin = c.lineCap = 'round';
  const line = (points: readonly Vec2[], color: string, width: number): void => {
    if (points.length < 2) return;
    const path = lineOf(points);
    c.strokeStyle = PAPER;
    c.lineWidth = (width + 4) * px;
    c.stroke(path);
    c.strokeStyle = color;
    c.lineWidth = width * px;
    c.stroke(path);
  };
  line(o.track, POPPY, 6);
  line(o.way, WAY, 6);
}

const dot = (
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  fill: string,
  rim: string,
): void => {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = rim;
  c.fill();
  c.beginPath();
  c.arc(x, y, r * 0.72, 0, Math.PI * 2);
  c.fillStyle = fill;
  c.fill();
};

export function drawGate(c: CanvasRenderingContext2D, x: number, y: number, k: number, last: boolean): void {
  if (last) drawFlag(c, x, y, k, PAPER, INK);
  else dot(c, x, y, 5 * k, SUN, INK);
}

export const drawRival = (c: CanvasRenderingContext2D, x: number, y: number, k: number): void =>
  dot(c, x, y, 6.5 * k, WAY, PAPER);

/** A round badge with a chequered flag. */
function drawFlag(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  k: number,
  ground: string,
  ink: string,
): void {
  dot(c, x, y, 14 * k, ground, ink);
  c.fillStyle = ink;
  const q = 3.3 * k;
  c.fillRect(x - 2 * q - 0.6 * k, y - 2 * q, 1.4 * k, 4.6 * q);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 3; j++)
      if ((i + j) % 2 === 0) c.fillRect(x - 1.9 * q + i * q, y - 2 * q + j * q, q, q);
}

/** Where a race starts. */
export function drawSpot(c: CanvasRenderingContext2D, x: number, y: number, k: number, s: Spot): void {
  drawFlag(c, x, y, s.on ? k * 1.35 : k, s.on ? PAPER : SUN, s.on ? POPPY : INK);
}

/** A workshop: a square badge with a spanner. */
export function drawGarage(c: CanvasRenderingContext2D, x: number, y: number, k: number, on: boolean): void {
  const r = (on ? 15 : 12) * k;
  c.save();
  c.translate(x, y);
  c.beginPath();
  c.roundRect(-r, -r, r * 2, r * 2, r * 0.5);
  c.fillStyle = on ? POPPY : TEAL;
  c.fill();
  c.lineWidth = 2.6 * k;
  c.strokeStyle = PAPER;
  c.stroke();
  c.rotate(Math.PI / 4);
  c.lineCap = 'butt';
  c.lineWidth = r * 0.3;
  c.beginPath();
  c.moveTo(0, -r * 0.42);
  c.lineTo(0, r * 0.42);
  c.stroke();
  // Open jaws at both ends.
  for (const s of [-1, 1]) {
    const mouth = (s * Math.PI) / 2;
    c.beginPath();
    c.arc(0, s * r * 0.62, r * 0.27, mouth + 0.75, mouth + Math.PI * 2 - 0.75);
    c.stroke();
  }
  c.restore();
}

/** A place: a sun if one has been there, and a question if not. */
export function drawPin(c: CanvasRenderingContext2D, x: number, y: number, k: number, p: Pin): void {
  const r = (p.on ? 13 : 9) * k;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = p.found ? SUN : PAPER;
  c.fill();
  c.lineWidth = 3 * k;
  c.strokeStyle = p.on ? POPPY : INK;
  c.stroke();
  if (p.found) return;
  c.fillStyle = INK;
  c.font = `600 ${r * 1.7}px 'Barlow Condensed', 'Arial Narrow', sans-serif`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText('?', x, y + r * 0.08);
}

/** The player's car, pointing the way it is heading. */
export function drawCar(c: CanvasRenderingContext2D, x: number, y: number, k: number, yaw: number): void {
  c.save();
  c.translate(x, y);
  c.rotate(yaw);
  c.scale(k, k);
  c.beginPath();
  c.moveTo(21, 0);
  c.lineTo(-14, 14);
  c.lineTo(-7, 0);
  c.lineTo(-14, -14);
  c.closePath();
  c.lineWidth = 7;
  c.lineJoin = 'round';
  c.strokeStyle = PAPER;
  c.stroke();
  c.fillStyle = POPPY;
  c.fill();
  c.restore();
}
