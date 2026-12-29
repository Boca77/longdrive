import { PerspectiveCamera, Vector3 } from 'three';
import { angleDelta, clamp, damp, lerp, noise2, smoothstep } from '../core/math';
import type { ColliderGrid } from '../world/colliders';
import type { World } from '../world/world';

export const VIEWS = ['chase', 'high', 'bonnet'] as const;
export type View = (typeof VIEWS)[number];

/** What the camera follows, already interpolated for rendering. */
export interface Target {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  vx: number;
  vz: number;
  forward: number;
  speed: number;
  /** Roughness of the surface under the wheels. */
  rough: number;
  /** Off its wheels: watched from outside, whatever the view. */
  loose: boolean;
  /** 0..1 how far it is spinning on the spot. */
  donut: number;
}

export class CameraRig {
  readonly camera = new PerspectiveCamera(50, 1, 0.25, 4200);
  view: View = 'chase';
  /** Disables shake, roll and speed-driven field of view. */
  calm = false;
  /** Where the driver's eye is, up from the body's origin, and how the car compares to the coupe in size. */
  readonly eye = { x: 0.42, y: 0.93 };
  size = 1;
  private yaw = 0;
  private height = 0;
  private distance = 6;
  private fov = 50;
  private shake = 0;
  private time = 0;
  private lookBehind = 0;
  /** Looking around with the right stick: radians to the right, and -1 up to 1 down. */
  private swing = 0;
  private tip = 0;
  private climb = 0;
  /** Looking around with the mouse: radians to the right and down, and seconds since it was let go. */
  private readonly drag = { yaw: 0, pitch: 0, idle: 0, held: false };
  private readonly look = new Vector3();

  /** Orbit state used by the title and photo modes. */
  readonly orbit = {
    yaw: 2.4,
    pitch: 0.12,
    distance: 7.2,
    height: 0.7,
    fov: 34,
    /** Turns the camera off the car to leave room for text, in fractions of half the view. */
    panX: 0,
    panY: 0,
  };

  constructor(
    private readonly world: World,
    private readonly colliders: ColliderGrid,
  ) {}

  /** Forgets smoothing after a teleport. */
  snap(t: Target): void {
    this.yaw = t.yaw;
    this.height = t.y;
    this.shake = 0;
    this.distance = Infinity;
    this.swing = this.tip = 0;
    this.drag.yaw = this.drag.pitch = 0;
  }

  /** Turns the view by hand, in radians to the right and down. */
  turn(yaw: number, pitch: number): void {
    const { drag } = this;
    // All the way round, but counted so that it goes back the short way.
    drag.yaw = angleDelta(0, drag.yaw + yaw);
    drag.pitch = clamp(drag.pitch + pitch, -0.5, 1.1);
    drag.idle = 0;
  }

  /** Whether a mouse button is down to look around. */
  hold(on: boolean): void {
    this.drag.held = on;
    this.drag.idle = 0;
  }

  /** Behind the car again, a moment after the mouse was let go. At a standstill the view stays where it is. */
  private settle(speed: number, dt: number): void {
    const { drag } = this;
    if (drag.held || speed < 3) return void (drag.idle = 0);
    drag.idle += dt;
    if (drag.idle < 1) return;
    drag.yaw = damp(drag.yaw, 0, 3.2, dt);
    drag.pitch = damp(drag.pitch, 0, 3.2, dt);
  }

  kick(amount: number): void {
    if (!this.calm) this.shake = Math.min(1, this.shake + amount);
  }

  private ground(x: number, y: number, z: number): number {
    return this.world.ground(x, y, z, { y: 0, surface: 0 }).y;
  }

  /** Largest unobstructed distance from a pivot along a direction. */
  private clearance(
    px: number,
    py: number,
    pz: number,
    dx: number,
    dy: number,
    dz: number,
    want: number,
  ): number {
    const step = 0.35;
    for (let d = 1.2; d < want; d += step) {
      if (this.colliders.blocks(px + dx * d, py + dy * d, pz + dz * d, 0.28)) return Math.max(1.1, d - step);
    }
    return want;
  }

  follow(t: Target, dt: number, reverseLook: boolean, look = { x: 0, y: 0 }): void {
    this.time += dt;
    this.swing = damp(this.swing, look.x * 2.5, 7, dt);
    this.tip = damp(this.tip, look.y, 7, dt);
    this.settle(t.speed, dt);
    const { drag } = this;
    const cam = this.camera;
    const fast = smoothstep(8, 52, t.speed);
    this.shake = Math.max(0, this.shake - dt * 2.4);
    const buzz = this.calm
      ? 0
      : this.shake ** 2 * 0.5 + t.rough * smoothstep(3, 24, t.speed) * 0.02 + fast ** 3 * 0.008;
    const n = (k: number): number => noise2(this.time * 17, k * 9.1, 97) * buzz;

    if (this.view === 'bonnet' && !t.loose) {
      const c = Math.cos(t.yaw);
      const s = Math.sin(t.yaw);
      const back = reverseLook ? -1 : 1;
      // Over the boot when turned all the way round.
      const ahead = this.eye.x * back * Math.cos(drag.yaw);
      const px = t.x + c * ahead;
      const pz = t.z + s * ahead;
      cam.position.set(px, t.y + this.eye.y + Math.sin(t.pitch) * this.eye.x + n(1), pz);
      const turned = t.yaw + this.swing * 0.55 + drag.yaw;
      this.look.set(
        px + Math.cos(turned) * 10 * back,
        cam.position.y -
          0.5 +
          Math.sin(t.pitch) * 10 * back * Math.cos(drag.yaw) -
          this.tip * 2.5 -
          Math.tan(drag.pitch) * 10 +
          n(2) * 6,
        pz + Math.sin(turned) * 10 * back,
      );
      this.setFov(lerp(66, this.calm ? 66 : 76, fast), dt);
      cam.up.set(0, 1, 0);
      cam.lookAt(this.look);
      if (!this.calm) cam.rotateZ(-t.roll * 0.55);
      return;
    }

    // Trail the direction of travel more than the nose, so slides show the car side-on.
    let aim = t.yaw;
    if (t.speed > 3 && t.forward > 0) {
      const travel = Math.atan2(t.vz, t.vx);
      aim = t.yaw + clamp(angleDelta(t.yaw, travel), -0.8, 0.8) * 0.62 * smoothstep(3, 9, t.speed);
    }
    // While the car goes round and round, whoever watches stands still, or would get giddy.
    const eager = lerp(3.4, 6.2, smoothstep(0, 22, t.speed)) * (1 - 0.94 * t.donut);
    this.yaw += angleDelta(this.yaw, aim) * (1 - Math.exp(-eager * dt));
    this.height = damp(this.height, t.y, 9, dt);
    this.lookBehind = damp(this.lookBehind, reverseLook ? 1 : 0, 16, dt);

    const high = this.view === 'high';
    const portrait = this.camera.aspect < 1 ? lerp(1.6, 1, this.camera.aspect) : 1;
    const want = (high ? lerp(15.5, 21, fast) : lerp(6.3, 7.3, fast) * this.size) * portrait;
    // Look over a tall car rather than at its back door.
    const tall = Math.max(0, this.size - 1) * 3;
    const pitch = clamp((high ? 0.6 : lerp(0.185, 0.15, fast)) + this.tip * 0.4 + drag.pitch, 0.02, 1.35);
    const yaw = this.yaw + this.swing + drag.yaw + (this.lookBehind > 0.5 ? Math.PI : 0);
    const cp = Math.cos(pitch);
    const dx = -Math.cos(yaw) * cp;
    const dy = Math.sin(pitch);
    const dz = -Math.sin(yaw) * cp;
    const py = this.height + 0.72 + tall;
    const free = this.clearance(t.x, py, t.z, dx, dy, dz, want);
    // Pull in at once, ease back out.
    this.distance = free < this.distance ? free : damp(this.distance, free, 2.6, dt);
    const d = Math.min(this.distance, want);
    // When squeezed by a wall, rise above the car instead of staring at the boot.
    const lift = high ? 0 : (1 - d / want) * 1.1;
    const x = t.x + dx * d + n(1);
    const z = t.z + dz * d + n(3);
    // Above the ground, but under the roof of a tunnel.
    const y = Math.min(
      Math.max(py + dy * d + lift + n(2), this.ground(x, py + dy * d, z) + 0.5),
      this.world.ceiling(x, t.y + 1, z) - 0.4,
    );
    cam.position.set(x, y, z);
    const lead = high ? 3.5 : 1.7;
    const lx = Math.cos(yaw);
    const lz = Math.sin(yaw);
    this.look.set(t.x + lx * lead, this.height + (high ? 0.2 : 0.8 + tall), t.z + lz * lead);
    cam.up.set(0, 1, 0);
    cam.lookAt(this.look);
    if (!this.calm && !high) {
      const lean = clamp(angleDelta(t.yaw, this.yaw), -0.6, 0.6);
      cam.rotateZ(lean * 0.05);
    }
    this.setFov(high ? 38 : lerp(46, this.calm ? 49 : 62, fast), dt);
  }

  private setFov(target: number, dt: number): void {
    // Narrow (portrait) screens need a wider vertical field to see the road.
    const portrait = this.camera.aspect < 1 ? lerp(1.32, 1, this.camera.aspect) : 1;
    this.fov = damp(this.fov, target * portrait, 5, dt);
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
  }

  orbitAround(t: Target, dt: number, drift: number): void {
    this.time += dt;
    const o = this.orbit;
    o.yaw += drift * dt;
    const py = t.y + o.height - 0.3;
    const zoom = this.camera.aspect < 1 ? lerp(1.95, 1, this.camera.aspect) : 1;
    const want = o.distance * zoom;
    const direction = (pitch: number): [number, number, number] => [
      Math.cos(o.yaw) * Math.cos(pitch),
      Math.sin(pitch),
      Math.sin(o.yaw) * Math.cos(pitch),
    ];
    // In a tight alley, climb until there is room to see the car.
    const room = Math.min(want, 3.4);
    let climb = 0;
    while (
      o.pitch + climb < 1.3 &&
      this.clearance(t.x, py, t.z, ...direction(o.pitch + climb), want) < room
    ) {
      climb += 0.1;
    }
    this.climb = dt > 0 ? damp(this.climb, climb, 7, dt) : climb;
    const [dx, dy, dz] = direction(o.pitch + this.climb);
    const d = this.clearance(t.x, py, t.z, dx, dy, dz, want);
    const x = t.x + dx * d;
    const z = t.z + dz * d;
    const y = Math.min(
      Math.max(py + dy * d, this.ground(x, py + dy * d, z) + 0.28),
      this.world.ceiling(x, t.y + 1, z) - 0.35,
    );
    this.camera.position.set(x, y, z);
    this.look.set(t.x, py, t.z);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.look);
    const half = (o.fov * Math.PI) / 360;
    this.camera.rotateY(Math.atan(Math.tan(half) * this.camera.aspect * o.panX));
    this.camera.rotateX(-half * o.panY);
    this.camera.fov = this.fov = o.fov;
    this.camera.updateProjectionMatrix();
  }
}
