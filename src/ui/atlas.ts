/** The whole map on the whole screen: drag, zoom and pick a race. */
import type { Piece } from '../world/works';
import { clamp, damp } from '../core/math';
import { DISTRICTS } from '../world/city';
import type { Vec2 } from '../world/district';
import { MAP, MAP_D, MAP_W } from '../world/nature';
import {
  type Chart,
  drawCar,
  drawGarage,
  drawGate,
  drawLines,
  drawPin,
  drawSpot,
  drawWorks,
  INK,
  type Overlay,
  PAPER,
  SHEET,
} from './chart';
import { stage } from './stage';

const NAMES: Record<string, string> = {
  town: 'Old Town',
  centre: 'City Centre',
  colle: 'Colle',
  levante: 'Levante',
  lido: 'Lido',
};

const LABELS: readonly (Vec2 & { text: string; big: boolean })[] = [
  // Above each town, clear of its streets.
  ...DISTRICTS.map((d) => ({
    x: d.x,
    z: Math.min(
      ...[d.bounds.u0, d.bounds.u1].flatMap((u) => [
        d.toWorld(u, d.bounds.v0).z,
        d.toWorld(u, d.bounds.v1).z,
      ]),
    ),
    text: NAMES[d.id] ?? d.id,
    big: d.id === 'town' || d.id === 'centre',
  })),
  { x: -60, z: -1040, text: 'Mountain Pass', big: true },
  { x: -960, z: -930, text: 'Nevola', big: true },
  { x: 1000, z: -670, text: 'Forest Valley', big: true },
  { x: 937, z: -540, text: 'Belvedere', big: false },
  { x: -1560, z: 940, text: 'Long Straight', big: true },
  { x: 620, z: 850, text: 'Airfield', big: true },
  { x: 2120, z: 800, text: 'Island', big: true },
  { x: -150, z: 520, text: 'Coast Road', big: false },
  { x: 560, z: -60, text: 'River', big: false },
];

/** How far apart, in pixels, a tap may wander and still be a tap. */
const SLOP = 9;
/** Closest view, in pixels per metre. */
const CLOSEST = 1.1;
/** How much of the view may lie beyond the edge of the land. */
const SLACK = 0.25;

export class Atlas {
  /** What the player has built, whatever else there is to see. */
  works: readonly Piece[] = [];
  /** What to draw over the map; its spots can be picked by their index. */
  over: Overlay = { way: [], track: [], gates: [], spots: [], rivals: [] };
  car = { x: 0, z: 0, yaw: 0 };
  onPick: (spot: number) => void = () => undefined;
  onPin: (pin: number) => void = () => undefined;
  onGarage: (i: number) => void = () => undefined;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly view = { x: 0, z: 0, scale: 0.2 };
  private goal = { x: 0, z: 0, scale: 0.2 };
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private wandered = 0;
  private stale = true;
  private readonly keys = new Set<string>();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly chart: Chart,
    /** Which part of the canvas is not covered, in pixels from each side. */
    private readonly inset: () => { left: number; bottom: number },
  ) {
    this.ctx = canvas.getContext('2d')!;
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.bind();
  }

  private resize(): void {
    const { canvas } = this;
    if (!canvas.clientWidth) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvas.clientWidth * ratio);
    canvas.height = Math.round(canvas.clientHeight * ratio);
    this.stale = true;
  }

  private get free(): { x: number; y: number; w: number; h: number } {
    const { left, bottom } = this.inset();
    const w = this.canvas.clientWidth - left;
    const h = this.canvas.clientHeight - bottom;
    return { x: left + w / 2, y: h / 2, w, h };
  }

  /** The widest view: the land from one side to the other. */
  private get widest(): number {
    const { w, h } = this.free;
    return Math.min(w / MAP_W, h / (MAP_D * 0.62));
  }

  private get least(): number {
    return Math.max(this.free.w / MAP_W, this.widest * 0.8);
  }

  /** Opens with everything in view. */
  open(): void {
    this.resize();
    this.pointers.clear();
    this.keys.clear();
    this.overview();
    this.jump();
  }

  overview(): void {
    const scale = this.widest;
    const z = Math.max(-140, MAP.z0 + this.free.h / 2 / scale);
    this.goal = this.bound({ x: MAP.x0 + MAP_W / 2, z, scale });
  }

  /** Moves to where all the points can be seen. */
  frame(points: readonly Vec2[]): void {
    if (!points.length) return;
    const xs = points.map((p) => p.x);
    const zs = points.map((p) => p.z);
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    const { w, h } = this.free;
    const scale = Math.min((w - 90) / (x1 - x0 + 60), (h - 90) / (z1 - z0 + 60), 0.9);
    this.goal = this.bound({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, scale });
  }

  zoom(by: number, about?: { x: number; y: number }): void {
    const g = this.goal;
    const scale = clamp(g.scale * by, this.least, CLOSEST);
    const { x, y } = about ?? this.free;
    const f = this.free;
    // What is under the pointer stays there.
    const px = g.x + (x - f.x) / g.scale;
    const pz = g.z + (y - f.y) / g.scale;
    this.goal = this.bound({ x: px - (x - f.x) / scale, z: pz - (y - f.y) / scale, scale });
  }

  /** Moves by a number of pixels. */
  pan(dx: number, dy: number, now = false): void {
    const g = this.goal;
    this.goal = this.bound({ x: g.x + dx / g.scale, z: g.z + dy / g.scale, scale: g.scale });
    if (now) this.jump();
  }

  /** Goes to where it should be at once. */
  private jump(): void {
    Object.assign(this.view, this.goal);
    this.stale = true;
  }

  private bound(g: { x: number; z: number; scale: number }): { x: number; z: number; scale: number } {
    const scale = clamp(g.scale, this.least, CLOSEST);
    const { w, h } = this.free;
    // A little past the edge of the land, so that it can be dragged even with all of it in view.
    const [across, down] = [(w * (0.5 - SLACK)) / scale, (h * (0.5 - SLACK)) / scale];
    const x = clamp(g.x, MAP.x0 + across, MAP.x1 - across);
    const top = MAP.z0 + down;
    return { x, z: clamp(g.z, top, Math.max(top, MAP.z1)), scale };
  }

  private bind(): void {
    const { canvas, pointers } = this;
    const local = (e: PointerEvent | WheelEvent): { x: number; y: number } => {
      const r = canvas.getBoundingClientRect();
      const from = stage.local(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
      return { x: from.x + canvas.clientWidth / 2, y: from.y + canvas.clientHeight / 2 };
    };
    const spread = (): number => {
      const [a, b] = [...pointers.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    const middle = (): { x: number; y: number } => {
      const all = [...pointers.values()];
      return {
        x: all.reduce((n, p) => n + p.x, 0) / all.length,
        y: all.reduce((n, p) => n + p.y, 0) / all.length,
      };
    };
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      if (!pointers.size) this.wandered = 0;
      pointers.set(e.pointerId, local(e));
      if (pointers.size > 1) this.wandered = Infinity;
    });
    canvas.addEventListener('pointermove', (e) => {
      const p = pointers.get(e.pointerId);
      if (!p) return;
      const was = { spread: spread(), ...middle() };
      const to = local(e);
      this.wandered += Math.hypot(to.x - p.x, to.y - p.y);
      Object.assign(p, to);
      const now = { spread: spread(), ...middle() };
      if (this.wandered < SLOP) return;
      this.pan(was.x - now.x, was.y - now.y, true);
      if (was.spread && now.spread) {
        this.zoom(now.spread / was.spread, now);
        this.jump();
      }
    });
    const drop = (e: PointerEvent): void => {
      const p = pointers.get(e.pointerId);
      pointers.delete(e.pointerId);
      if (p && e.type === 'pointerup' && this.wandered < SLOP)
        this.pick(p, e.pointerType === 'touch' ? 34 : 22);
    };
    canvas.addEventListener('pointerup', drop);
    canvas.addEventListener('pointercancel', drop);
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoom(Math.exp(clamp(-e.deltaY, -160, 160) * 0.0026), local(e));
      },
      { passive: false },
    );
    const held = /^(Arrow(Up|Down|Left|Right)|Key[WASD]|Equal|Minus|NumpadAdd|NumpadSubtract)$/;
    window.addEventListener('keydown', (e) => {
      if (!canvas.offsetParent || !held.test(e.code) || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  private pick(p: { x: number; y: number }, reach: number): void {
    let least = reach;
    let act: (() => void) | null = null;
    const over = (all: readonly Vec2[], then: (i: number) => void): void =>
      all.forEach((s, i) => {
        const q = this.onScreen(s);
        const d = Math.hypot(q.x - p.x, q.y - p.y);
        if (d >= least) return;
        least = d;
        act = () => then(i);
      });
    over(this.over.spots, this.onPick);
    over(this.over.pins ?? [], this.onPin);
    over(this.over.garages ?? [], this.onGarage);
    (act as (() => void) | null)?.();
  }

  private onScreen(p: Vec2): { x: number; y: number } {
    const { view } = this;
    const f = this.free;
    return { x: f.x + (p.x - view.x) * view.scale, y: f.y + (p.z - view.z) * view.scale };
  }

  /** Something laid over the map has changed. */
  touch(): void {
    this.stale = true;
  }

  /** Glides towards where it should be, and draws if anything has moved. */
  update(dt: number, stick = { x: 0, y: 0 }, squeeze = 0): void {
    const { view, keys } = this;
    const key = (...codes: string[]): number => (codes.some((c) => keys.has(c)) ? 1 : 0);
    const dx = key('ArrowRight', 'KeyD') - key('ArrowLeft', 'KeyA') + stick.x;
    const dy = key('ArrowDown', 'KeyS') - key('ArrowUp', 'KeyW') + stick.y;
    if (dx || dy) this.pan(dx * dt * 760, dy * dt * 760);
    const by = key('Equal', 'NumpadAdd') - key('Minus', 'NumpadSubtract') + squeeze;
    if (by) this.zoom(Math.exp(by * dt * 1.7));
    const { goal } = this;
    const near = Math.abs(Math.log(goal.scale / view.scale)) < 0.002;
    const still = near && Math.hypot(goal.x - view.x, goal.z - view.z) * goal.scale < 0.3;
    if (!still) {
      view.scale = Math.exp(damp(Math.log(view.scale), Math.log(goal.scale), 11, dt));
      view.x = damp(view.x, goal.x, 11, dt);
      view.z = damp(view.z, goal.z, 11, dt);
    } else if (!this.stale) return;
    this.stale = false;
    this.draw();
  }

  private draw(): void {
    const { ctx: c, canvas, view, over, car } = this;
    const ratio = canvas.width / Math.max(1, canvas.clientWidth);
    const f = this.free;
    const k = view.scale;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#382c44';
    c.fillRect(0, 0, canvas.width, canvas.height);
    const ox = (f.x - view.x * k) * ratio;
    const oy = (f.y - view.z * k) * ratio;
    // The sea goes on to the south.
    c.fillStyle = '#2c6a8a';
    c.fillRect(ox + MAP.x0 * k * ratio, oy, MAP_W * k * ratio, Math.max(0, canvas.height - oy));
    const s = (k * ratio) / SHEET;
    c.imageSmoothingQuality = 'high';
    c.setTransform(s, 0, 0, s, ox + MAP.x0 * k * ratio, oy + MAP.z0 * k * ratio);
    c.drawImage(this.chart.sheet, 0, 0);
    c.setTransform(k * ratio, 0, 0, k * ratio, ox, oy);
    this.chart.drawRoads(c, 2.2 / k);
    drawWorks(c, this.works, 1 / k);
    drawLines(c, over, 1 / k);

    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    for (const l of LABELS) {
      if (!l.big && k < 0.24) continue;
      const p = this.onScreen(l);
      p.y -= 14;
      c.font = `italic 600 ${l.big ? 24 : 19}px 'Barlow Condensed', 'Arial Narrow', sans-serif`;
      c.strokeStyle = INK;
      c.lineWidth = 5;
      c.strokeText(l.text, p.x, p.y);
      c.fillStyle = PAPER;
      c.fillText(l.text, p.x, p.y);
    }
    for (const g of over.gates) if (g.last) drawGate(c, this.onScreen(g).x, this.onScreen(g).y, 1, true);
    for (const pin of over.pins ?? []) {
      const p = this.onScreen(pin);
      drawPin(c, p.x, p.y, k < 0.2 ? 0.8 : 1, pin);
    }
    for (const g of over.garages ?? []) {
      const p = this.onScreen(g);
      drawGarage(c, p.x, p.y, k < 0.2 ? 0.85 : 1, g.on);
    }
    const spots = [...over.spots].sort((a, b) => Number(a.on) - Number(b.on));
    for (const spot of spots) {
      const p = this.onScreen(spot);
      drawSpot(c, p.x, p.y, 1.05, spot);
    }
    const at = this.onScreen(car);
    drawCar(c, at.x, at.y, 0.8, car.yaw);
  }
}
