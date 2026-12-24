import { MAP } from '../world/nature';
import {
  type Chart,
  drawCar,
  drawGarage,
  drawGate,
  drawLines,
  drawRival,
  drawSpot,
  drawWorks,
  type Overlay,
  SHEET,
} from './chart';

/** Roughly where the land ends in the south. */
const SHORE = 492;

/** Round, north-up map centred on the car. The world is painted once and then only panned. */
export class Minimap {
  private readonly ctx: CanvasRenderingContext2D;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly chart: Chart,
  ) {
    this.ctx = canvas.getContext('2d')!;
  }

  draw(x: number, z: number, yaw: number, speed: number, over: Overlay): void {
    const c = this.ctx;
    const { width: w, height: h } = this.canvas;
    // Show more of the road ahead at speed.
    const span = 330 + Math.min(speed, 50) * 5;
    const k = w / span;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#2c6a8a';
    c.fillRect(0, 0, w, h);
    // The mountains go on beyond the top and the sides of the sheet, down to the shore.
    c.fillStyle = '#c2a384';
    c.fillRect(0, 0, w, h / 2 - (z - MAP.z0) * k + 1);
    const shore = h / 2 - (z - SHORE) * k;
    c.fillRect(0, 0, w / 2 - (x - MAP.x0) * k + 1, shore);
    c.fillRect(w / 2 - (x - MAP.x1) * k - 1, 0, w, shore);
    c.setTransform(k / SHEET, 0, 0, k / SHEET, w / 2 - (x - MAP.x0) * k, h / 2 - (z - MAP.z0) * k);
    c.drawImage(this.chart.sheet, 0, 0);
    c.setTransform(k, 0, 0, k, w / 2 - x * k, h / 2 - z * k);
    drawWorks(c, over.works ?? [], 1.5 / k);
    drawLines(c, over, 1.5 / k);
    c.setTransform(1, 0, 0, 1, w / 2, h / 2);
    const rim = w / 2 - 30;
    /** Things off the edge stay at the rim if they matter. */
    const at = (p: { x: number; z: number }, keep: boolean): [number, number] | null => {
      const dx = (p.x - x) * k;
      const dy = (p.z - z) * k;
      const d = Math.hypot(dx, dy);
      if (d < rim) return [dx, dy];
      return keep ? [(dx / d) * rim, (dy / d) * rim] : d < rim + 60 ? [dx, dy] : null;
    };
    for (const g of over.gates) {
      const p = at(g, g === over.gates[0]);
      if (p) drawGate(c, ...p, 1.7, g.last);
    }
    for (const g of over.garages ?? []) {
      const p = at(g, g.on);
      if (p) drawGarage(c, ...p, 1.45, g.on);
    }
    for (const s of over.spots) {
      const p = at(s, s.on);
      if (p) drawSpot(c, ...p, 1.5, s);
    }
    for (const r of over.rivals) {
      const p = at(r, false);
      if (p) drawRival(c, ...p, 1.7);
    }
    drawCar(c, 0, 0, 1, yaw);
  }
}
