/** Building: what is in the builder's hands, where it would go, and taking it all back again. */
import type { PerspectiveCamera } from 'three';
import { angleDelta, clamp } from '../core/math';
import { circleContact } from '../world/colliders';
import { DISTRICTS } from '../world/city';
import { inMap } from '../world/land';
import {
  footing,
  highest,
  join,
  type Kind,
  KINDS,
  lay,
  lengthOf,
  MOST_PIECES,
  newPiece,
  type Piece,
  type PieceKind,
  sanitisePieces,
  shapeOf,
  toPiece,
  toWorldOf,
  trim,
} from '../world/works';
import { Surface } from '../world/surfaces';
import type { GroundSample, World } from '../world/world';
import { Flight } from './flight';

const KEY = 'cruisetta:works:v1';
/** How far off something can still be put down. */
const FAR = 650;
/** What is lower than this is a wall or a fence, and not a roof to build on. */
const STOREY = 2.4;
/** Steps that can be taken back. */
const MEMORY = 60;
const GRAVITY = 9.81;
/** The most a piece can stand clear of the ground, on legs. */
export const MOST_RAISED = 25;
/** The longest run-up there is to try something out. */
const RUN_UP = 170;

export type Tool = PieceKind | 'change';
/** What the sliders change. */
export type Measure = 'long' | 'wide' | 'high' | 'raise';

export interface StudioState {
  tool: Tool;
  /** What the sliders are about: a piece still to be put down, or the one picked out. */
  piece: Piece | null;
  raise: number;
  /** From least to most, for those there are. */
  limits: Partial<Record<Measure, readonly [number, number]>>;
  /** Whether that is a piece that stands there already. */
  chosen: boolean;
  /** Being carried from one place to another. */
  moving: boolean;
  count: number;
  undoable: boolean;
  /** Metres a second, for the way through the air. */
  speed: number;
}

type P3 = { x: number; y: number; z: number };

/** Kept by the browser, if it lets us. */
export function loadPieces(): Piece[] {
  try {
    return sanitisePieces(JSON.parse(localStorage.getItem(KEY) ?? '[]'));
  } catch {
    return [];
  }
}

const tidy = (p: Piece): Piece => {
  const out = { ...p };
  for (const k of ['x', 'y', 'z', 'long', 'wide', 'high'] as const) out[k] = Math.round(p[k] * 1000) / 1000;
  for (const k of ['yaw', 'rise', 'lean'] as const) out[k] = Math.round(p[k] * 1e5) / 1e5;
  return out;
};

export class Studio {
  readonly flight: Flight;
  tool: Tool = 'ramp';
  chosen: Piece | null = null;
  /** The piece in hand where it would be put down, or `null` when that is nowhere. */
  held: Piece | null = null;
  speed = 100 / 3.6;
  /** Something has been built, changed or taken away; not given while a slider is still moving. */
  onBuilt: () => void = () => undefined;
  /** What the panel shows is no longer true. */
  onState: () => void = () => undefined;
  /** One piece has changed its shape or its place. */
  onChanged: (p: Piece) => void = () => undefined;
  onNotice: (text: string) => void = () => undefined;
  private readonly specs = new Map<PieceKind, Piece>();
  private raise = 0;
  private yaw = 0;
  /** Turns with the view and the road until the builder turns it. */
  private auto = true;
  private moving = false;
  private coat = 0;
  private last: Piece | null = null;
  private readonly past: string[] = [];
  /** What the last step was about, so that one pull at a slider is one step. */
  private about = '';
  private unsettled = 0;
  private readonly sample: GroundSample = { y: 0, surface: Surface.Asphalt };

  constructor(private readonly world: World) {
    this.flight = new Flight((x, z, y) => world.footAt(x, z, y + 1), world.area);
    this.flight.rush = ['l3'];
    this.flight.onWheel = (turn) => this.turn(turn * 7.5);
    this.flight.onTap = (x, y) => this.tap(x, y);
  }

  private get works(): World['works'] {
    return this.world.works;
  }

  begin(camera: PerspectiveCamera, over: P3): void {
    const { flight } = this;
    // A click may come before the first picture does.
    this.camera = camera;
    flight.begin(camera);
    // Up and back from wherever that was, for the ground ahead to be in view.
    flight.pitch = -0.42;
    flight.x -= Math.cos(flight.yaw) * 9;
    flight.z -= Math.sin(flight.yaw) * 9;
    flight.y = Math.max(over.y + 11, this.world.footAt(flight.x, flight.z) + 7);
    this.auto = true;
    this.chosen = null;
    this.moving = false;
    this.onState();
  }

  end(): void {
    if (this.moving) this.undo();
    this.settle();
    this.flight.end();
    this.held = this.chosen = null;
    this.moving = false;
  }

  get state(): StudioState {
    const p = this.tool === 'change' ? this.chosen : this.spec(this.tool);
    const limits: StudioState['limits'] = {};
    if (p) {
      const k: Kind = KINDS[p.kind];
      if (k.long) limits.long = [k.long[0], k.long[1]];
      limits.wide = [k.wide[0], k.wide[1]];
      limits.high = [k.high[0], highest(p)];
      limits.raise = [0, MOST_RAISED];
    }
    return {
      tool: this.tool,
      piece: p,
      raise: this.tool === 'change' && p ? this.raisedBy(p) : this.raise,
      limits,
      chosen: this.tool === 'change' && p !== null,
      moving: this.moving,
      count: this.works.pieces.length,
      undoable: this.past.length > 0,
      speed: this.speed,
    };
  }

  private spec(kind: PieceKind): Piece {
    let s = this.specs.get(kind);
    if (!s) this.specs.set(kind, (s = newPiece(kind)));
    s.coat = this.coat;
    return s;
  }

  pick(tool: Tool): void {
    if (this.moving) this.undo();
    this.tool = tool;
    this.chosen = null;
    this.onState();
  }

  choose(p: Piece | null): void {
    this.tool = 'change';
    this.chosen = p;
    this.about = '';
    this.onState();
  }

  /** The highest roof over a spot, at or under a height. */
  private roof(x: number, z: number, y = 1e4): number {
    let top = 0;
    this.world.colliders.query(x, z, 0.05, (c) => {
      if (!c.solid || c.top || !c.hz || c.y1 - c.y0 < STOREY || c.y1 > y + 0.4 || c.y1 <= top) return;
      if (circleContact(c, x, z, 0.05)) top = c.y1;
    });
    return top;
  }

  /** What there is to stand something on at or under a height: ground, water, or the top of a house. */
  private level(x: number, z: number, y: number): number {
    return Math.max(this.world.footAt(x, z, y), this.roof(x, z, y));
  }

  // --- Where it goes ---------------------------------------------------------------------------

  /** Follows a line of sight to the first thing under it. `x` and `y` run from -1 to 1. */
  private sight(camera: PerspectiveCamera, x: number, y: number): P3 | null {
    const { flight, world, sample } = this;
    const tall = Math.tan((camera.fov * Math.PI) / 360);
    const [cy, sy, cp, sp] = [
      Math.cos(flight.yaw),
      Math.sin(flight.yaw),
      Math.cos(flight.pitch),
      Math.sin(flight.pitch),
    ];
    const [r, u] = [x * tall * camera.aspect, y * tall];
    const d = { x: cy * cp - sy * r - cy * sp * u, y: sp + cp * u, z: sy * cp + cy * r - sy * sp * u };
    const l = Math.hypot(d.x, d.y, d.z);
    const at = (t: number): P3 => ({
      x: flight.x + (d.x / l) * t,
      y: flight.y + (d.y / l) * t,
      z: flight.z + (d.z / l) * t,
    });
    const under = (p: P3): number =>
      Math.max(0.1, world.ground(p.x, p.y, p.z, sample).y, world.river.over(p.x, p.z), this.roof(p.x, p.z));
    let from = 0;
    for (let t = 1; t < FAR; t += 0.5 + t * 0.012) {
      if (under(at(t)) < at(t).y) {
        from = t;
        continue;
      }
      let to = t;
      for (let i = 0; i < 9; i++) {
        const mid = (from + to) / 2;
        if (under(at(mid)) < at(mid).y) from = mid;
        else to = mid;
      }
      const p = at(to);
      return { ...p, y: under({ ...p, y: p.y + 0.3 }) };
    }
    return null;
  }

  /** The nearest way along the road or the street there, if the piece is more or less in line with one. */
  private along(x: number, z: number, yaw: number): number {
    let best = yaw;
    let off = Math.PI / 3.5;
    const consider = (a: number): void => {
      for (const way of [a, a + Math.PI]) {
        const d = Math.abs(angleDelta(yaw, way));
        if (d < off) [off, best] = [d, yaw + angleDelta(yaw, way)];
      }
    };
    for (const d of DISTRICTS) {
      if (!d.around(x, z)) continue;
      const { u, v } = d.toPlan(x, z);
      if (d.classify(u, v) === null) continue;
      const [a, b] = [d.toWorld(u, v), d.toWorld(u + 1, v)];
      const angle = Math.atan2(b.z - a.z, b.x - a.x);
      consider(angle);
      consider(angle + Math.PI / 2);
      return best;
    }
    const hit = this.world.roads.nearest(x, z);
    if (!hit || hit.dist > hit.road.half + 1) return yaw;
    const { road } = hit;
    const i = clamp(Math.floor(hit.t), 0, road.x.length - 2);
    consider(Math.atan2(road.z[i + 1]! - road.z[i]!, road.x[i + 1]! - road.x[i]!));
    return best;
  }

  private plan(camera: PerspectiveCamera, x: number, y: number): Piece | null {
    if (this.tool === 'change') return null;
    const at = this.sight(camera, x, y);
    if (!at || !inMap(at.x, at.z)) return null;
    const p: Piece = { ...this.spec(this.tool), x: at.x, z: at.z };
    p.yaw = this.auto ? this.along(at.x, at.z, this.flight.yaw) : this.yaw;
    const { world, sample, works } = this;
    const ground = (gx: number, gz: number): number =>
      Math.max(world.ground(gx, at.y + 4, gz, sample).y, this.level(gx, gz, at.y + 4));
    lay(p, ground);
    // On a roof it lies level, whatever is beyond the edge.
    if (at.y > world.footAt(at.x, at.z, at.y) + STOREY / 2 && !works.over(at.x, at.y + 0.1, at.z))
      p.rise = p.lean = 0;
    if (this.raise > 0) {
      p.y += this.raise;
      p.rise = p.lean = 0;
    } else join(p, works.pieces, ground, 3.5, works.over(at.x, at.y + 0.2, at.z)?.piece);
    return p;
  }

  private camera: PerspectiveCamera | null = null;

  update(dt: number, camera: PerspectiveCamera, pad: Parameters<Flight['update']>[1]): void {
    const { flight } = this;
    this.camera = camera;
    flight.update(dt, pad);
    flight.look(camera);
    const at = pad ? null : flight.pointer;
    this.held = this.plan(camera, at?.x ?? 0, at?.y ?? 0);
    if (this.unsettled > 0 && (this.unsettled -= dt) <= 0) this.onBuilt();
  }

  private tap(x: number, y: number): void {
    const { camera } = this;
    if (!camera) return;
    if (this.tool !== 'change') {
      this.held = this.plan(camera, x, y);
      this.place();
      return;
    }
    const at = this.sight(camera, x, y);
    this.choose(at && this.pieceAt(at));
  }

  /** What A on a controller and the enter key do. */
  press(): void {
    if (this.tool === 'change') this.tap(0, 0);
    else this.place();
  }

  private pieceAt(at: P3): Piece | null {
    let best: Piece | null = null;
    let least = 2.5;
    for (const p of this.works.pieces) {
      const { u, v } = toPiece(p, at.x, at.z);
      const long = lengthOf(p);
      const out = Math.hypot(u - clamp(u, 0, long), v - clamp(v, -p.wide / 2, p.wide / 2));
      const top = footing(p, clamp(u, 0, long), 0) + shapeOf(p, clamp(u, 0, long), 0);
      // Of two on top of one another, the one that was pointed at.
      const d = out + Math.min(2, Math.abs(top - at.y)) * 0.4;
      if (d < least) [best, least] = [p, d];
    }
    return best;
  }

  // --- Building --------------------------------------------------------------------------------

  private remember(about: string): void {
    if (about && about === this.about) return;
    this.about = about;
    this.past.push(JSON.stringify(this.works.pieces));
    if (this.past.length > MEMORY) this.past.shift();
  }

  /** Lets the rest of the world know, once nothing has moved for a moment. */
  private touch(): void {
    this.unsettled = 0.3;
    this.save();
    this.onState();
  }

  private settle(): void {
    if (this.unsettled <= 0) return;
    this.unsettled = 0;
    this.onBuilt();
  }

  private save(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.works.pieces));
    } catch {
      // Storage may be full or blocked; it all stands until the page is closed, then.
    }
  }

  place(): void {
    const { held, works } = this;
    if (!held) return this.onNotice('Point at the ground, a little closer');
    if (works.pieces.length >= MOST_PIECES)
      return this.onNotice(`That is all ${MOST_PIECES} pieces. Take one away to go on.`);
    // Picking it up was the step that putting it down belongs to.
    if (!this.moving) this.remember('');
    const p = tidy(held);
    works.add(p);
    this.last = p;
    if (this.moving) {
      this.moving = false;
      this.choose(p);
    }
    this.about = '';
    this.onChanged(p);
    this.touch();
  }

  /** Takes the one picked out into one's hands again. */
  move(): void {
    const p = this.chosen;
    if (!p) return;
    this.remember('');
    this.raise = this.raisedBy(p);
    Object.assign(this.spec(p.kind), { long: p.long, wide: p.wide, high: p.high });
    this.coat = p.coat;
    this.yaw = p.yaw;
    this.auto = false;
    this.works.remove(p);
    this.tool = p.kind;
    this.chosen = null;
    this.moving = true;
    this.touch();
  }

  /** Has another one like it in hand. */
  copy(): void {
    const p = this.chosen;
    if (!p) return;
    this.raise = this.raisedBy(p);
    Object.assign(this.spec(p.kind), { long: p.long, wide: p.wide, high: p.high });
    this.coat = p.coat;
    this.yaw = p.yaw;
    this.auto = false;
    this.pick(p.kind);
  }

  remove(): void {
    const p = this.chosen;
    if (!p) return;
    this.remember('');
    this.works.remove(p);
    if (this.last === p) this.last = null;
    this.chosen = null;
    this.touch();
  }

  clear(): void {
    if (!this.works.pieces.length) return;
    this.remember('');
    this.works.clear();
    this.chosen = this.last = null;
    this.touch();
  }

  undo(): void {
    const was = this.past.pop();
    this.about = '';
    this.moving = false;
    if (was === undefined) return;
    this.works.clear();
    for (const p of sanitisePieces(JSON.parse(was))) this.works.add(p);
    this.chosen = this.last = null;
    this.touch();
  }

  /** How far a piece stands off the ground at its near edge. */
  private raisedBy(p: Piece): number {
    const over = p.y - this.level(p.x, p.z, p.y + 0.5);
    return over < 0.15 ? 0 : clamp(over, 0, MOST_RAISED);
  }

  /** One of the sliders has moved. */
  measure(what: Measure, value: number): void {
    const p = this.tool === 'change' ? this.chosen : this.spec(this.tool);
    if (!p) return;
    const standing = p === this.chosen;
    if (standing) this.remember(what);
    if (what !== 'raise') {
      p[what] = value;
      trim(p);
    } else if (!standing) this.raise = value;
    else {
      const foot = this.level(p.x, p.z, p.y + 0.5);
      if (value > 0) {
        p.y = foot + value;
        p.rise = p.lean = 0;
      } else lay(p, (x, z) => this.level(x, z, foot + 4));
    }
    if (standing) this.redo(p);
    else this.onState();
  }

  private redo(p: Piece): void {
    this.works.renew(p);
    this.onChanged(p);
    this.touch();
  }

  paint(coat: number): void {
    this.coat = coat;
    if (this.chosen) {
      this.remember('');
      this.chosen.coat = coat;
      this.redo(this.chosen);
    } else this.onState();
  }

  /** Turns it by so many degrees, clockwise from above. */
  turn(degrees: number): void {
    const by = (degrees * Math.PI) / 180;
    const p = this.chosen;
    if (p) {
      this.remember('turn');
      // About its middle, where it stands.
      const mid = toWorldOf(p, lengthOf(p) / 2, 0);
      const raised = this.raisedBy(p);
      p.yaw = angleDelta(0, p.yaw + by);
      p.x = mid.x - (Math.cos(p.yaw) * lengthOf(p)) / 2;
      p.z = mid.z - (Math.sin(p.yaw) * lengthOf(p)) / 2;
      const { y } = p;
      if (raised === 0) lay(p, (x, z) => this.level(x, z, y + 4));
      this.redo(p);
      return;
    }
    if (this.auto) this.yaw = this.held?.yaw ?? this.flight.yaw;
    this.auto = false;
    this.yaw = angleDelta(0, this.yaw + by);
  }

  // --- Trying it out ---------------------------------------------------------------------------

  /** The way a car would go through the air off the end of a piece, if it has an end to leap from. */
  leap(): P3[] {
    const p = this.held ?? this.chosen;
    if (!p || !['ramp', 'kicker', 'deck'].includes(p.kind)) return [];
    const { speed, world, sample } = this;
    // About as long as a car: that is what it leaves along.
    const back = Math.min(2.6, p.long);
    const top = footing(p, p.long, 0) + shapeOf(p, p.long, 0);
    const slope = (top - footing(p, p.long - back, 0) - shapeOf(p, p.long - back, 0)) / back;
    const flat = speed / Math.hypot(1, slope);
    let climb = flat * slope;
    const from = toWorldOf(p, p.long, 0);
    const at = { x: from.x, y: top + 0.4, z: from.z };
    const way = [{ ...at }];
    const dt = 0.05;
    for (let t = 0; t < 14; t += dt) {
      at.x += Math.cos(p.yaw) * flat * dt;
      at.z += Math.sin(p.yaw) * flat * dt;
      at.y += climb * dt;
      climb -= GRAVITY * dt;
      const ground = world.ground(at.x, at.y + 0.6, at.z, sample).y;
      way.push({ ...at, y: Math.max(at.y, ground) });
      if (at.y <= ground) break;
    }
    return way;
  }

  /** A place to start from, in front of the piece picked out or the one built last. */
  runUp(): (P3 & { yaw: number }) | null {
    const { works, world, sample } = this;
    const p = this.chosen ?? this.last ?? works.pieces[works.pieces.length - 1];
    if (!p) return null;
    const near = { ...toWorldOf(p, 0, 0), y: footing(p, 0, 0) };
    let y = near.y;
    const levels = [y];
    let room = 0;
    for (let d = 2; d <= RUN_UP; d += 2) {
      const { x, z } = toWorldOf(p, -d, 0);
      const next = world.ground(x, y + 1.2, z, sample);
      // The first step may be down from the edge of a raised one.
      if (!inMap(x, z) || next.surface === Surface.Water || Math.abs(next.y - y) > 1.1) break;
      y = next.y;
      let clear = true;
      world.colliders.query(x, z, 1.3, (c) => {
        if (!c.top && c.y1 > y + 0.4 && c.y0 < y + 1.5 && circleContact(c, x, z, 1.3)) clear = false;
      });
      if (!clear) break;
      room = d;
      levels.push(y);
    }
    const back = Math.max(6, room - 4);
    const level = levels[Math.min(levels.length - 1, back / 2)]!;
    return { ...toWorldOf(p, -back, 0), y: level + 1, yaw: p.yaw };
  }
}
