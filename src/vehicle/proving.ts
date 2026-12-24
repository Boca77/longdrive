/** A test track: an endless plain, and what a car does on it. */
import { angleDelta } from '../core/math';
import { Car, type CarInput, FIXED_DT } from './car';
import type { CarSpec, Figures } from './specs';
import { ColliderGrid } from '../world/colliders';
import { Surface } from '../world/surfaces';
import type { DrivingWorld } from '../world/world';

/** An endless plain of one surface. */
export function flat(
  surface: Surface = Surface.Asphalt,
  height: (x: number, z: number) => number = () => 0,
): DrivingWorld {
  return {
    colliders: new ColliderGrid(),
    movers: [],
    ground(x, _y, z, out) {
      out.y = height(x, z);
      out.surface = surface;
      return out;
    },
  };
}

export const coast: CarInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };

/** Takes a car to the test track. */
export function measure(spec: CarSpec): Figures {
  const road = flat();
  const at = (world: DrivingWorld): Car => {
    const car = new Car(spec);
    car.place({ x: 0, z: 0, yaw: 0 }, world);
    return car;
  };
  const HUNDRED = 100 / 3.6;
  const car = at(road);
  let sprint = NaN;
  let last = 0;
  for (let t = 0; t < 120; t += FIXED_DT) {
    car.step({ ...coast, throttle: 1 }, road);
    if (Number.isNaN(sprint) && car.speed >= HUNDRED) sprint = t;
    if (t > 30 && Math.round(t / FIXED_DT) % 120 === 0) {
      if (car.speed - last < 0.005) break;
      last = car.speed;
    }
  }
  const top = car.speed * 3.6;

  const stopping = at(road);
  stopping.vx = HUNDRED;
  for (let t = 0; t < 60 && stopping.speed > 0.4; t += FIXED_DT) stopping.step({ ...coast, brake: 1 }, road);

  // The best of several steady corners at about 65 km/h, sliding ones aside.
  let corner = 0;
  for (let steer = 0.2; steer <= 1; steer += 0.1) {
    const c = at(road);
    c.vx = 18;
    let turned = 0;
    let slid = 0;
    let heading = 0;
    for (let i = 0; i < 360; i++) {
      c.step({ ...coast, steer, throttle: Math.min(1, Math.max(0, (18 - c.speed) * 0.4)) }, road);
      const now = Math.atan2(c.vz, c.vx);
      if (i >= 180) {
        turned += Math.abs(angleDelta(heading, now)) * c.speed;
        slid = Math.max(slid, Math.abs(c.driftAngle));
      }
      heading = now;
    }
    if (slid < 0.2) corner = Math.max(corner, turned / (180 * FIXED_DT) / 9.81);
  }

  const dash = (world: DrivingWorld): number => {
    const c = at(world);
    for (let t = 0; t < 10; t += FIXED_DT) c.step({ ...coast, throttle: 1 }, world);
    return c.x;
  };
  return { top, sprint, corner, stop: stopping.x, field: dash(flat(Surface.Field)) / dash(road) };
}
