/** What the car has knocked over: it topples or tumbles, and lies there until the scenery is put right. */
import { Group, type InstancedMesh, Mesh, type Object3D, Quaternion, Vector3 } from 'three';
import type { Foliage } from '../render/foliage';
import type { Lamplight } from '../render/lamplight';
import type { Countryside } from '../render/props/countryside';
import type { StreetFurniture } from '../render/props/street';
import type { Collider } from '../world/colliders';
import type { ThingKind } from '../world/things';
import type { GroundSample, World } from '../world/world';
import { Surface } from '../world/surfaces';

/** What falls over from its foot: how tall it is, and how flat it comes to lie, in radians. */
const TALL: Partial<Record<ThingKind, { tall: number; flat: number }>> = {
  tree: { tall: 5, flat: 1.32 },
  lamp: { tall: 4.6, flat: 1.5 },
  pole: { tall: 8.3, flat: 1.53 },
  sign: { tall: 2.7, flat: 1.52 },
  parasol: { tall: 2.9, flat: 1.2 },
};

/** What is sent flying: half its length, height and depth. */
const LIGHT: Partial<Record<ThingKind, readonly [number, number, number]>> = {
  bale: [0.82, 0.76, 0.62],
  bench: [0.94, 0.48, 0.3],
  fence: [1.6, 0.59, 0.07],
  planter: [0.42, 0.45, 0.42],
  stall: [1.42, 1.28, 1],
  scooter: [0.85, 0.55, 0.3],
};

/** Pieces lying about at once, and how far off they are cleared away. */
const MOST = 48;
const REACH = 180;
const GRAVITY = 13;
const UP = new Vector3(0, 1, 0);

interface Fallen {
  root: Group;
  velocity: Vector3;
  /** What it turns about, and how fast. */
  axis: Vector3;
  spin: number;
  /** For what topples: how far over it is, and where it stops. */
  tilt: number;
  flat: number;
  tall: number;
  /** For what flies: its three axes as it stood, and half of what it measures along each. */
  box: { axis: Vector3; half: number }[] | null;
  settled: boolean;
}

export interface Breakages {
  street: Pick<StreetFurniture, 'take' | 'restore'>;
  country: Pick<Countryside, 'takeFence' | 'restore'>;
  foliage: Pick<Foliage, 'take' | 'restore'>;
  /** Painted faces, in the order of the signs. */
  signs: Group;
  lamplight: Pick<Lamplight, 'douse' | 'restore'>;
}

export class Wreckage {
  readonly group = new Group();
  private readonly gone: Collider[] = [];
  /** What has been taken away for something to be built there. */
  private readonly cleared: Collider[] = [];
  private readonly fallen: Fallen[] = [];
  private readonly q = new Quaternion();
  private readonly sample: GroundSample = { y: 0, surface: Surface.Asphalt };

  constructor(
    private readonly world: World,
    private readonly from: Breakages,
  ) {}

  /** Takes something from its place and sets it going the way the car was. */
  smash(c: Collider, vx: number, vz: number): void {
    const { kind, index } = c.thing!;
    this.gone.push(c);
    const at = this.foot(c);
    const model = this.take(kind, index, at);
    const speed = Math.hypot(vx, vz) || 1;
    const root = new Group();
    const axis = new Vector3(vz / speed, 0, -vx / speed);
    const light = LIGHT[kind];
    const tall = TALL[kind];
    root.position.set(at.x, at.y + (light?.[1] ?? 0), at.z);
    if (light) model.position.y = -light[1];
    root.add(model);
    this.group.add(root);
    const scale = kind === 'tree' ? this.world.scatter.trees[index]!.scale : 1;
    const height = (tall?.tall ?? 1) * scale;
    // Bales are round to the car, but not to the eye.
    const { rot } = kind === 'bale' ? this.world.scatter.bales[index]! : { rot: Math.atan2(c.sin, c.cos) };
    const [cos, sin] = [Math.cos(rot), Math.sin(rot)];
    const f: Fallen = {
      root,
      velocity: new Vector3(vx, 0, vz),
      axis,
      spin: 0,
      tilt: 0,
      flat: tall?.flat ?? 0,
      tall: height,
      box: light
        ? [
            { axis: new Vector3(cos, 0, sin), half: kind === 'fence' ? c.hx : light[0] },
            { axis: UP, half: light[1] },
            { axis: new Vector3(-sin, 0, cos), half: light[2] },
          ]
        : null,
      settled: false,
    };
    if (light) {
      f.velocity.multiplyScalar(0.8 + Math.random() * 0.25);
      f.velocity.y = 1.4 + Math.min(speed, 32) * (0.08 + Math.random() * 0.07);
      f.axis.y = (Math.random() - 0.5) * 1.2;
      f.axis.normalize();
      f.spin = Math.min(9, 1.5 + speed * 0.28) * (0.7 + Math.random() * 0.6);
    } else {
      // Carried along a little by its foot, while its top stays behind and then follows.
      f.velocity.multiplyScalar(0.22);
      f.spin = Math.min(3.4, 0.6 + (speed / height) * 0.5);
      // On a slope it lies along the ground.
      const reach = Math.min(height, 5);
      const beyond = this.world.ground(
        at.x + (vx / speed) * reach,
        at.y + 2,
        at.z + (vz / speed) * reach,
        this.sample,
      ).y;
      f.flat = Math.max(0.6, Math.min(2, f.flat - Math.atan2(beyond - at.y, reach)));
    }
    this.fallen.push(f);
    if (this.fallen.length > MOST) this.clear(this.fallen.shift()!);
  }

  private foot(c: Collider): { x: number; y: number; z: number } {
    const { scatter, dressing } = this.world;
    const { kind, index } = c.thing!;
    if (kind === 'fence') return { x: c.x, y: this.world.terrain.height(c.x, c.z), z: c.z };
    return {
      tree: scatter.trees,
      lamp: scatter.lamps,
      pole: scatter.poles,
      sign: scatter.signs,
      parasol: scatter.parasols,
      bale: scatter.bales,
      bench: scatter.benches,
      planter: dressing.planters,
      stall: dressing.stalls,
      scooter: dressing.scooters,
    }[kind][index]!;
  }

  private take(kind: ThingKind, index: number, at: { x: number; y: number; z: number }): Object3D {
    const { street, country, foliage, signs, lamplight } = this.from;
    if (kind === 'tree') return foliage.take(index);
    if (kind === 'fence') return country.takeFence(index, at);
    const model = street.take(kind, index) ?? new Group();
    if (kind === 'lamp') lamplight.douse(index);
    if (kind === 'sign') {
      const face = signs.children[index]!;
      face.visible = false;
      const own = face.clone();
      own.visible = true;
      own.position.sub(new Vector3(at.x, at.y, at.z));
      model.add(own);
    }
    return model;
  }

  private clear(f: Fallen): void {
    this.group.remove(f.root);
    f.root.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      // Trees and the like borrow the shape of those still standing.
      if ((o as InstancedMesh).isInstancedMesh) (o as InstancedMesh).dispose();
      else if (o.geometry.userData['own']) o.geometry.dispose();
    });
  }

  /** Whether a bench or a stall that stood here has been knocked away. */
  toppled(x: number, z: number): boolean {
    return [...this.gone, ...this.cleared].some(
      (c) => c.thing!.kind === 'bench' && Math.hypot(c.x - x, c.z - z) < 1,
    );
  }

  get broken(): number {
    return this.gone.length;
  }

  /** Takes away what is in the way of building, and brings back what no longer is. */
  makeRoom(things: () => readonly Collider[]): void {
    const were = this.cleared.length;
    for (const c of this.cleared) c.gone = false;
    this.cleared.length = 0;
    this.restore(were > 0);
    this.cleared.push(...things());
    this.sweep();
  }

  private sweep(): void {
    for (const c of this.cleared) {
      c.gone = true;
      this.take(c.thing!.kind, c.thing!.index, this.foot(c));
    }
  }

  /** Puts everything back as it was, but for what has made room. */
  restore(anyway = false): void {
    if (!this.gone.length && !anyway) return;
    for (const c of this.gone) c.gone = false;
    this.gone.length = 0;
    for (const f of this.fallen) this.clear(f);
    this.fallen.length = 0;
    const { street, country, foliage, signs, lamplight } = this.from;
    for (const s of [street, country, foliage, lamplight]) s.restore();
    for (const s of signs.children) s.visible = true;
    this.sweep();
  }

  update(dt: number, x: number, z: number): void {
    for (let i = this.fallen.length - 1; i >= 0; i--) {
      const f = this.fallen[i]!;
      const { position } = f.root;
      if (Math.hypot(position.x - x, position.z - z) > REACH) {
        this.clear(f);
        this.fallen.splice(i, 1);
      } else if (!f.settled) {
        if (f.box) this.tumble(f, f.box, dt);
        else this.topple(f, dt);
      }
    }
  }

  private topple(f: Fallen, dt: number): void {
    const { position, quaternion } = f.root;
    f.spin += ((1.5 * GRAVITY) / f.tall) * Math.sin(f.tilt) * dt;
    f.tilt += f.spin * dt;
    if (f.tilt > f.flat) {
      f.tilt = f.flat;
      // One small bounce, then still.
      f.spin = f.spin > 1 ? f.spin * -0.18 : 0;
    }
    quaternion.setFromAxisAngle(f.axis, f.tilt);
    f.velocity.multiplyScalar(Math.exp(-2.6 * dt));
    const nx = position.x + f.velocity.x * dt;
    const nz = position.z + f.velocity.z * dt;
    if (this.world.colliders.blocks(nx, position.y + 0.4, nz, 0.2)) f.velocity.set(0, 0, 0);
    else position.set(nx, this.world.ground(nx, position.y + 0.8, nz, this.sample).y, nz);
    if (f.spin === 0 && f.velocity.lengthSq() < 0.01) f.settled = true;
  }

  private tumble(f: Fallen, box: NonNullable<Fallen['box']>, dt: number): void {
    const { velocity: v } = f;
    const { position: p, quaternion } = f.root;
    v.y -= GRAVITY * dt;
    p.addScaledVector(v, dt);
    quaternion.premultiply(this.q.setFromAxisAngle(f.axis, f.spin * dt)).normalize();
    // Half its height as it is turned now, and the side it would most readily come down on.
    let high = 0;
    let best = 0;
    for (const { axis, half } of box) {
      _up.copy(axis).applyQuaternion(quaternion);
      high += Math.abs(_up.y) * half;
      const ease = Math.abs(_up.y) / (half * half);
      if (ease <= best) continue;
      best = ease;
      _down.copy(_up);
    }
    const ground = this.world.ground(p.x, p.y + 0.5, p.z, this.sample).y;
    const rest = ground + high;
    if (p.y < rest) {
      p.y = rest;
      if (v.y < 0) v.y *= -0.3;
      const slide = Math.exp(-3.2 * dt);
      v.x *= slide;
      v.z *= slide;
      f.spin *= Math.exp(-3 * dt);
      // Never left balanced on a corner.
      _flat.set(0, Math.sign(_down.y), 0);
      const off = _down.angleTo(_flat);
      this.q.setFromUnitVectors(_down, _flat);
      quaternion.premultiply(_part.identity().slerp(this.q, 1 - Math.exp(-7 * dt))).normalize();
      if (v.x * v.x + v.z * v.z < 0.1 && Math.abs(v.y) < 0.6 && off < 0.03) f.settled = true;
    }
    if (this.world.colliders.blocks(p.x, p.y, p.z, 0.2)) {
      p.addScaledVector(v, -dt * 1.5);
      v.x *= -0.35;
      v.z *= -0.35;
    }
  }
}

const _up = new Vector3();
const _down = new Vector3();
const _flat = new Vector3();
const _part = new Quaternion();
