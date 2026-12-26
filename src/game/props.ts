import { Group, InstancedMesh, Matrix4, Quaternion, Vector3 } from 'three';
import { propGeometry } from '../render/props/loose';
import { surfaceMaterial } from '../render/materials';
import type { Car } from '../vehicle/car';
import { PROP_KINDS, type PropKind, type PropSpot } from '../world/scatter';
import type { GroundSample, World } from '../world/world';
import { Surface } from '../world/surfaces';

const RADIUS: Record<PropKind, number> = {
  crate: 0.38,
  bin: 0.3,
  cone: 0.2,
  table: 0.4,
  chair: 0.24,
  pot: 0.28,
  bollard: 0.17,
  barrel: 0.32,
};

/** Speed the car loses per prop, as a fraction. */
const WEIGHT: Record<PropKind, number> = {
  crate: 0.02,
  bin: 0.03,
  cone: 0.004,
  table: 0.02,
  chair: 0.01,
  pot: 0.03,
  bollard: 0.035,
  barrel: 0.04,
};

const CELL = 12;
const cellKey = (x: number, z: number): number =>
  (Math.floor(x / CELL) + 2048) * 8192 + Math.floor(z / CELL) + 2048;

interface Prop {
  spot: PropSpot;
  /** Place in the instance buffer, or -1 while too far away to draw. */
  index: number;
  position: Vector3;
  velocity: Vector3;
  rotation: Quaternion;
  axis: Vector3;
  spin: number;
  loose: boolean;
  settled: boolean;
}

/** Lightweight objects that tumble when hit, and quietly tidy themselves up once far away. */
export class Props {
  readonly group = new Group();
  private readonly meshes = new Map<PropKind, InstancedMesh>();
  private readonly cells = new Map<number, Prop[]>();
  private readonly all: Prop[] = [];
  /** Metres to which props are drawn. */
  reach = 200;
  private readonly culled = { x: Infinity, z: Infinity, reach: 0 };
  private readonly loose = new Set<Prop>();
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly one = new Vector3(1, 1, 1);
  private readonly sample: GroundSample = { y: 0, surface: Surface.Asphalt };

  constructor(private readonly world: World) {
    const material = surfaceMaterial({ mottle: 0.05, grain: null });
    for (const kind of PROP_KINDS) {
      const spots = world.scatter.props.filter((p) => p.kind === kind);
      if (!spots.length) continue;
      const mesh = new InstancedMesh(propGeometry(kind), material, spots.length);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.meshes.set(kind, mesh);
      this.group.add(mesh);
      for (const spot of spots) {
        const prop: Prop = {
          spot,
          index: -1,
          position: new Vector3(),
          velocity: new Vector3(),
          rotation: new Quaternion(),
          axis: new Vector3(1, 0, 0),
          spin: 0,
          loose: false,
          settled: true,
        };
        this.all.push(prop);
        this.restore(prop);
        const key = cellKey(spot.x, spot.z);
        const list = this.cells.get(key);
        if (list) list.push(prop);
        else this.cells.set(key, [prop]);
      }
    }
  }

  /** Keeps only props near the camera in the instance buffers. */
  cull(x: number, z: number): void {
    const { culled, reach } = this;
    if (Math.hypot(culled.x - x, culled.z - z) < 12 && culled.reach === reach) return;
    Object.assign(culled, { x, z, reach });
    for (const mesh of this.meshes.values()) mesh.count = 0;
    for (const p of this.all) {
      // Bollards mark out the road ahead, so they carry further.
      const far = p.spot.kind === 'bollard' ? reach * 2 : reach;
      const near = Math.hypot(p.position.x - x, p.position.z - z) < far;
      p.index = near ? this.meshes.get(p.spot.kind)!.count++ : -1;
      if (near) this.write(p);
    }
  }

  private write(p: Prop): void {
    if (p.index < 0) return;
    const mesh = this.meshes.get(p.spot.kind)!;
    mesh.setMatrixAt(p.index, this.m.compose(p.position, p.rotation, this.one));
    mesh.instanceMatrix.needsUpdate = true;
  }

  private restore(p: Prop): void {
    p.position.set(p.spot.x, p.spot.y, p.spot.z);
    p.rotation.setFromAxisAngle(new Vector3(0, 1, 0), -p.spot.rot);
    p.velocity.set(0, 0, 0);
    p.loose = false;
    p.settled = true;
    this.write(p);
  }

  /** Whether the prop that belongs at a spot has been knocked away. */
  toppled(x: number, z: number): boolean {
    for (const p of this.loose) if (Math.abs(p.spot.x - x) < 0.1 && Math.abs(p.spot.z - z) < 0.1) return true;
    return false;
  }

  restoreAll(): void {
    for (const p of this.loose) this.restore(p);
    this.loose.clear();
  }

  /** Tests the car against nearby props; `onHit` fires once per prop knocked. */
  collide(car: Car, onHit: (kind: PropKind, x: number, y: number, z: number, speed: number) => void): void {
    const cos = Math.cos(car.yaw);
    const sin = Math.sin(car.yaw);
    const cx = Math.floor(car.x / CELL);
    const cz = Math.floor(car.z / CELL);
    for (let gx = cx - 1; gx <= cx + 1; gx++) {
      for (let gz = cz - 1; gz <= cz + 1; gz++) {
        const list = this.cells.get((gx + 2048) * 8192 + gz + 2048);
        if (!list) continue;
        for (const p of list) {
          if (p.loose) continue;
          const dx = p.position.x - car.x;
          const dz = p.position.z - car.z;
          const f = dx * cos + dz * sin;
          const r = -dx * sin + dz * cos;
          const pad = RADIUS[p.spot.kind];
          if (Math.abs(f) > 2.12 + pad || Math.abs(r) > 0.84 + pad) continue;
          if (Math.abs(p.position.y - (car.y - car.spec.ride)) > 1.4) continue;
          this.knock(p, car, f, r, cos, sin);
          onHit(p.spot.kind, p.position.x, p.position.y, p.position.z, car.speed);
        }
      }
    }
  }

  private knock(p: Prop, car: Car, f: number, r: number, cos: number, sin: number): void {
    p.loose = true;
    p.settled = false;
    this.loose.add(p);
    const speed = car.speed;
    // Thrown ahead and away from the side that was hit.
    const side = Math.sign(r || 1) * (0.25 + Math.abs(r) * 0.5) * Math.min(speed, 16) * 0.42;
    const ahead = Math.sign(f || 1) * 0.6;
    p.velocity.set(
      car.vx * 1.02 + cos * ahead - sin * side,
      1.1 + Math.min(speed, 28) * (0.12 + Math.random() * 0.09),
      car.vz * 1.02 + sin * ahead + cos * side,
    );
    p.axis
      .set(p.velocity.z + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 4, -p.velocity.x)
      .normalize();
    p.spin = Math.min(14, 2 + speed * 0.7) * (0.7 + Math.random() * 0.6);
    const keep = 1 - WEIGHT[p.spot.kind];
    car.vx *= keep;
    car.vz *= keep;
  }

  update(dt: number, carX: number, carZ: number): void {
    for (const p of this.loose) {
      const away = Math.hypot(p.position.x - carX, p.position.z - carZ);
      const home = Math.hypot(p.spot.x - carX, p.spot.z - carZ);
      if (away > 130 && home > 130) {
        this.restore(p);
        this.loose.delete(p);
        continue;
      }
      if (p.settled) continue;
      p.velocity.y -= 13 * dt;
      p.position.addScaledVector(p.velocity, dt);
      this.q.setFromAxisAngle(p.axis, p.spin * dt);
      p.rotation.premultiply(this.q).normalize();
      const { y } = this.world.ground(p.position.x, p.position.y + 0.5, p.position.z, this.sample);
      // Rest height grows as the object lies on its side.
      const upright = Math.abs(1 - 2 * (p.rotation.x ** 2 + p.rotation.z ** 2));
      const rest = y + RADIUS[p.spot.kind] * 0.9 * (1 - upright);
      if (p.position.y < rest) {
        p.position.y = rest;
        if (p.velocity.y < 0) p.velocity.y *= -0.32;
        const slide = Math.exp(-3.4 * dt);
        p.velocity.x *= slide;
        p.velocity.z *= slide;
        p.spin *= Math.exp(-3 * dt);
        if (p.velocity.lengthSq() < 0.12) p.settled = true;
      }
      if (this.world.colliders.blocks(p.position.x, p.position.y + 0.3, p.position.z, 0.2)) {
        p.position.addScaledVector(p.velocity, -dt * 1.5);
        p.velocity.x *= -0.4;
        p.velocity.z *= -0.4;
      }
      this.write(p);
    }
  }
}
