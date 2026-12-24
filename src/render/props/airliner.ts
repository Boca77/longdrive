/** The airliner that flies round and round: low over the old runway, out to sea, and back along the coast. */
import { Group, Mesh } from 'three';
import { clamp } from '../../core/math';
import { onStraight, RUNWAY_FROM } from '../../world/plain';
import { GeoBuilder } from '../geo';
import { surfaceMaterial } from '../materials';
import { propeller, propliner, propSpots } from './aircraft';

/** Metres a second. */
const SPEED = 74;
/** How low it comes over the runway. */
const LOW = 34;
const HIGH = 175;

interface Point {
  x: number;
  y: number;
  z: number;
}

/** The round it flies, as points it passes through one after the other. */
function round(): Point[] {
  const over = (s: number, lat: number, y: number): Point => ({ ...onStraight(s, lat), y });
  return [
    over(1500, 0, HIGH * 0.72),
    over(2300, 0, 88),
    over(RUNWAY_FROM - 60, 0, LOW + 8),
    over(RUNWAY_FROM + 600, 0, LOW),
    over(4500, 0, LOW + 16),
    over(5150, 40, 96),
    over(5700, 330, 140),
    over(5760, 850, HIGH),
    over(5250, 1190, HIGH),
    over(4300, 1230, HIGH),
    over(3100, 1230, HIGH),
    over(1900, 1230, HIGH),
    over(900, 1130, HIGH),
    over(480, 640, HIGH),
    over(760, 170, HIGH * 0.92),
  ];
}

export class Airliner {
  readonly group = new Group();
  private readonly props: Mesh[] = [];
  private readonly path = round();
  /** Length of each leg from one point to the next. */
  private readonly legs = this.path.map((_, i) => this.legLength(i));
  private readonly total = this.legs.reduce((a, b) => a + b, 0);
  private time = 0;
  /** Metres flown since the first point; it starts out where it can be seen coming. */
  private flown = this.legs[0]! * 0.6;
  private readonly at: Point = { x: 0, y: 0, z: 0 };
  private readonly ahead: Point = { x: 0, y: 0, z: 0 };
  private readonly beyond: Point = { x: 0, y: 0, z: 0 };

  constructor() {
    const material = surfaceMaterial({ mottle: 0.03 });
    const body = new GeoBuilder();
    propliner(body, body, 'flying');
    const mesh = new Mesh(body.build(), material);
    mesh.castShadow = true;
    this.group.add(mesh);
    const blades = new GeoBuilder();
    propeller(blades, [0, 0, 0], 0);
    const turning = blades.build();
    for (const [x, y, z] of propSpots()) {
      const prop = new Mesh(turning, material);
      prop.position.set(x, y, z);
      this.props.push(prop);
      this.group.add(prop);
    }
    this.group.rotation.order = 'YZX';
    this.update(0);
  }

  get x(): number {
    return this.group.position.x;
  }
  get y(): number {
    return this.group.position.y;
  }
  get z(): number {
    return this.group.position.z;
  }

  update(dt: number): void {
    this.time += dt;
    this.flown = (this.flown + SPEED * dt) % this.total;
    const { at, ahead, beyond } = this;
    const reach = 40;
    this.place(this.flown, at);
    this.place(this.flown + reach, ahead);
    this.place(this.flown + 2 * reach, beyond);
    const yaw = Math.atan2(ahead.z - at.z, ahead.x - at.x);
    const next = Math.atan2(beyond.z - ahead.z, beyond.x - ahead.x);
    const turn = Math.atan2(Math.sin(next - yaw), Math.cos(next - yaw)) / reach;
    this.group.position.set(at.x, at.y, at.z);
    // Leaning into the turn as far as its speed asks for.
    this.group.rotation.set(
      clamp(Math.atan((turn * SPEED * SPEED) / 9.8), -0.6, 0.6),
      -yaw,
      Math.atan2(ahead.y - at.y, Math.hypot(ahead.x - at.x, ahead.z - at.z)),
    );
    for (const [i, p] of this.props.entries()) p.rotation.x = this.time * 37 + i * 0.7;
  }

  private place(metres: number, out: Point): void {
    let left = metres % this.total;
    let i = 0;
    while (left > this.legs[i]!) left -= this.legs[i++]!;
    this.curve(i, left / this.legs[i]!, out);
  }

  /** Smooth through all the points, and round to the first again. */
  private curve(i: number, t: number, out: Point): Point {
    const n = this.path.length;
    const p = (k: number): Point => this.path[(i + k + n) % n]!;
    const [a, b, c, d] = [p(-1), p(0), p(1), p(2)];
    for (const k of ['x', 'y', 'z'] as const) {
      out[k] =
        b[k] +
        0.5 *
          t *
          (c[k] - a[k] + t * (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k] + t * (3 * (b[k] - c[k]) + d[k] - a[k])));
    }
    return out;
  }

  private legLength(i: number): number {
    const from = { x: 0, y: 0, z: 0 };
    const to = { x: 0, y: 0, z: 0 };
    let sum = 0;
    this.curve(i, 0, from);
    for (let k = 1; k <= 12; k++) {
      this.curve(i, k / 12, to);
      sum += Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
      Object.assign(from, to);
    }
    return sum;
  }
}
