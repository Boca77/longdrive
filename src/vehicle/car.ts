/**
 * Arcade car simulation.
 *
 * Two layers that share one rigid body: a bicycle model with saturating tyres handles the plan
 * view (this is where the slides come from), and four spring-damper wheels handle heave, pitch and
 * roll over the terrain. Runs at a fixed step; see {@link FIXED_DT}.
 *
 * Conventions: x east, z south, y up. Yaw 0 looks along +x and grows clockwise seen from above, so
 * positive yaw rate, steer and lateral offset all mean "right".
 */
import { angleDelta, clamp, clamp01, damp, lerp, smoothstep } from '../core/math';
import { circleContact, type Mover } from '../world/colliders';
import { Surface, SURFACES } from '../world/surfaces';
import type { DrivingWorld, GroundSample, Pose } from '../world/world';

export const FIXED_DT = 1 / 120;
const G = 9.81;

export const SPEC = {
  mass: 1040,
  yawInertia: 1480,
  /** Centre of mass to front/rear axle. */
  front: 1.26,
  rear: 1.26,
  halfTrack: 0.71,
  wheelRadius: 0.315,
  cgHeight: 0.5,
  /** Ride height of the body origin above the ground at rest. */
  ride: 0.315,
  springRate: 34000,
  damping: 3300,
  travel: 0.17,
  pitchInertia: 1350,
  rollInertia: 430,
  power: 128_000,
  maxDriveForce: 7600,
  brakeForce: 12500,
  dragArea: 0.42,
  topSpeed: 58,
  /** Peak friction coefficients. */
  gripFront: 1.24,
  gripRear: 1.2,
  collisionRadius: 0.8,
  collisionOffsets: [1.28, 0, -1.28],
} as const;

const GEARS = [3.4, 2.1, 1.48, 1.12, 0.88] as const;
const FINAL_DRIVE = 4.05;
const IDLE_RPM = 900;
const REDLINE = 7000;

export interface CarInput {
  /** 0..1 */
  throttle: number;
  /** 0..1; becomes reverse once stopped. */
  brake: number;
  /** -1 (left) .. 1 (right) */
  steer: number;
  handbrake: boolean;
}

export interface WheelState {
  /** Contact patch height. */
  ground: number;
  /** Suspension compression in metres, 0 at rest. */
  compression: number;
  grounded: boolean;
  surface: Surface;
  /** 0..1 how hard the tyre is sliding. */
  slip: number;
  /** Rolling angle for rendering. */
  spin: number;
}

const makeWheel = (): WheelState => ({
  ground: 0,
  compression: 0,
  grounded: true,
  surface: Surface.Asphalt,
  slip: 0,
  spin: 0,
});

/** Saturating tyre curve: linear at small slip, peaks, then falls off gently so slides hold. */
const tyre = (slip: number, stiffness: number, shape: number): number =>
  Math.sin(shape * Math.atan(stiffness * slip));

export class Car {
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  pitch = 0;
  roll = 0;
  vx = 0;
  vy = 0;
  vz = 0;
  yawRate = 0;
  private pitchRate = 0;
  private rollRate = 0;

  /** Front wheel angle, radians. */
  steerAngle = 0;
  /** Forward and rightward speed in the car's frame. */
  forward = 0;
  lateral = 0;
  accelForward = 0;
  accelLateral = 0;

  gear = 1;
  rpm = IDLE_RPM;
  reversing = false;
  braking = false;
  throttle = 0;
  /** Share of the dry grip that the weather leaves. */
  traction = 1;
  private shiftTimer = 0;
  private handbrakeTime = 0;

  /** Front-left, front-right, rear-left, rear-right. */
  readonly wheels: [WheelState, WheelState, WheelState, WheelState] = [
    makeWheel(),
    makeWheel(),
    makeWheel(),
    makeWheel(),
  ];

  /** Impulse strength of the hardest hit since last read (m/s). */
  private impact = 0;
  /** Metres travelled since spawning. */
  odometer = 0;
  private readonly sample: GroundSample = { y: 0, surface: Surface.Asphalt };

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  get grounded(): boolean {
    return this.wheels.some((w) => w.grounded);
  }

  /** Angle between where the car points and where it goes. */
  get driftAngle(): number {
    return this.speed > 3 && this.forward > 0 ? Math.atan2(this.lateral, this.forward) : 0;
  }

  /** Reads and clears the strongest impact since the last call. */
  takeImpact(): number {
    const i = this.impact;
    this.impact = 0;
    return i;
  }

  place(pose: Pose, world: DrivingWorld): void {
    this.x = pose.x;
    this.z = pose.z;
    this.yaw = pose.yaw;
    const c = Math.cos(pose.yaw);
    const s = Math.sin(pose.yaw);
    // Look from high up so a car placed on a bridge lands on the deck.
    const at = (f: number, r: number): number =>
      world.ground(pose.x + c * f - s * r, pose.y ?? 1e4, pose.z + s * f + c * r, this.sample).y;
    const front = at(SPEC.front, 0);
    const back = at(-SPEC.rear, 0);
    const right = at(0, SPEC.halfTrack);
    const left = at(0, -SPEC.halfTrack);
    this.y = (front + back) / 2 + SPEC.ride;
    this.pitch = Math.atan2(front - back, SPEC.front + SPEC.rear);
    this.roll = Math.atan2(right - left, 2 * SPEC.halfTrack);
    this.vx = this.vy = this.vz = 0;
    this.yawRate = this.pitchRate = this.rollRate = 0;
    this.forward = this.lateral = this.accelForward = this.accelLateral = 0;
    this.steerAngle = 0;
    this.gear = 1;
    this.rpm = IDLE_RPM;
    this.reversing = false;
    this.impact = 0;
    for (const w of this.wheels) {
      w.slip = 0;
      w.compression = 0;
      w.grounded = true;
    }
  }

  step(input: CarInput, world: DrivingWorld, dt = FIXED_DT): void {
    const cos = Math.cos(this.yaw);
    const sin = Math.sin(this.yaw);
    let vf = this.vx * cos + this.vz * sin;
    const vr = -this.vx * sin + this.vz * cos;
    const speed = Math.hypot(vf, vr);

    this.suspend(world, cos, sin, dt);

    // --- Contact summary ---
    let grip = 0;
    let gripRear = 0;
    let drag = 0;
    let contacts = 0;
    let frontContacts = 0;
    let rearContacts = 0;
    this.wheels.forEach((w, i) => {
      if (!w.grounded) return;
      const p = SURFACES[w.surface];
      contacts++;
      drag += p.drag;
      if (i < 2) {
        frontContacts++;
        grip += p.grip * this.traction;
      } else {
        rearContacts++;
        gripRear += p.grip * this.traction;
      }
    });
    drag = contacts ? drag / contacts : 0;
    const muFront = frontContacts ? (grip / frontContacts) * SPEC.gripFront : 0;
    const muRear = rearContacts ? (gripRear / rearContacts) * SPEC.gripRear : 0;
    const contact = contacts / 4;

    // --- Pedals ---
    const wantsReverse = input.brake > 0.05 && input.throttle < 0.05 && vf < 0.6;
    if (wantsReverse) this.reversing = true;
    else if (input.throttle > 0.05 || (input.brake < 0.05 && Math.abs(vf) < 0.3)) {
      this.reversing = false;
    }
    const throttle = this.reversing ? input.brake : input.throttle;
    const brake = this.reversing ? input.throttle : input.brake;
    this.throttle = throttle;
    this.braking = brake > 0.05;
    this.handbrakeTime = input.handbrake ? this.handbrakeTime + dt : 0;

    // --- Steering: speed-sensitive, with the wheels self-aligning into a slide ---
    const maxSteer = 0.62 / (1 + Math.pow(speed / 17, 1.35));
    let target = clamp(input.steer, -1, 1) * maxSteer;
    if (vf > 4) {
      const slide = Math.atan2(vr, vf);
      const assist = smoothstep(4, 11, vf) * 0.72;
      target += clamp(slide, -0.75, 0.75) * assist;
    }
    target = clamp(target, -0.72, 0.72);
    const rate = Math.abs(target) > Math.abs(this.steerAngle) ? 9.5 : 13;
    this.steerAngle = damp(this.steerAngle, target, rate, dt);

    // --- Drivetrain ---
    const drive = this.powertrain(throttle, vf, dt);

    // --- Axle loads with longitudinal transfer ---
    const base = SPEC.front + SPEC.rear;
    const transfer = clamp((SPEC.mass * this.accelForward * SPEC.cgHeight) / base, -3200, 3200);
    const weight = SPEC.mass * G;
    const loadFront = Math.max(600, (weight * SPEC.rear) / base - transfer);
    const loadRear = Math.max(600, (weight * SPEC.front) / base + transfer);

    // --- Tyres ---
    const absVf = Math.max(Math.abs(vf), 1.2);
    const direction = vf < -0.2 ? -1 : 1;
    const alphaFront = Math.atan2(vr + SPEC.front * this.yawRate, absVf) - this.steerAngle * direction;
    const alphaRear = Math.atan2(vr - SPEC.rear * this.yawRate, absVf);

    const maxFront = muFront * loadFront;
    let maxRear = muRear * loadRear;
    const brakeTotal = brake * SPEC.brakeForce;
    const rolling = Math.sign(vf) * Math.min(1, Math.abs(vf) * 2);
    let fxFront = -rolling * Math.min(brakeTotal * 0.62, maxFront * 0.94);
    let fxRear = drive - rolling * Math.min(brakeTotal * 0.38, maxRear * 0.86);
    let handbrakeSlip = 0;
    if (input.handbrake) {
      // Locked rears: they still slow the car but barely resist sideways motion.
      const bite = smoothstep(0, 0.12, this.handbrakeTime);
      fxRear = lerp(fxRear, -rolling * maxRear * 0.5, bite);
      handbrakeSlip = bite * smoothstep(2, 7, speed);
      maxRear *= lerp(1, 0.4, handbrakeSlip);
    }
    fxFront = clamp(fxFront, -maxFront, maxFront);
    const spinning = clamp01((Math.abs(fxRear) - maxRear * 0.82) / (maxRear * 0.4 + 1));
    fxRear = clamp(fxRear, -maxRear, maxRear);
    // Friction circle, softened so power oversteer is a slide and never a spin.
    const roomFront = Math.sqrt(Math.max(0.12, 1 - 0.8 * (fxFront / (maxFront + 1)) ** 2));
    const roomRear = Math.sqrt(Math.max(0.3, 1 - 0.72 * (fxRear / (maxRear + 1)) ** 2));
    const fyFront = -maxFront * roomFront * tyre(alphaFront, 9.5, 1.42);
    const fyRear = -maxRear * roomRear * tyre(alphaRear, 11.5, 1.36);

    // --- Accelerations in the car frame ---
    const cs = Math.cos(this.steerAngle);
    const ss = Math.sin(this.steerAngle);
    const resist = SPEC.dragArea * vf * Math.abs(vf) + SPEC.mass * drag * contact * clamp(vf / 3, -1, 1);
    let ax = (fxFront * cs - fyFront * ss + fxRear - resist) / SPEC.mass;
    let ay = (fyFront * cs + fxFront * ss + fyRear) / SPEC.mass;
    if (contacts) {
      // Gravity along the slope the car sits on.
      ax -= G * Math.sin(this.pitch) * contact;
      ay -= G * Math.sin(this.roll) * contact * 0.6;
    }
    const torque = SPEC.front * (fyFront * cs + fxFront * ss) - SPEC.rear * fyRear;
    let yawAccel = torque / SPEC.yawInertia;
    // A little yaw damping makes catching a slide feel natural on a keyboard.
    yawAccel -= this.yawRate * (0.55 + 0.9 * smoothstep(0.35, 1.0, Math.abs(Math.atan2(vr, absVf))));

    // --- Low speed: blend to a kinematic car, where slip angles are ill-conditioned ---
    const dyn = smoothstep(1.2, 5, speed);
    let nvf = vf + ax * dt;
    let nvr = vr + ay * dt;
    let nyaw = this.yawRate + yawAccel * dt;
    if (contacts > 1 && dyn < 1) {
      const kinematicYaw = (vf * Math.tan(this.steerAngle)) / base;
      const settle = 1 - Math.exp(-14 * dt);
      const kvr = lerp(vr, kinematicYaw * SPEC.rear, settle);
      const kyaw = lerp(this.yawRate, kinematicYaw, settle);
      nvr = lerp(kvr, nvr, dyn);
      nyaw = lerp(kyaw, nyaw, dyn);
      // Hold still on slopes and at the end of braking.
      const idle = throttle < 0.02 && Math.abs(nvf) < 0.35;
      if (idle || (brake > 0.1 && Math.abs(nvf) < 0.25) || (input.handbrake && Math.abs(nvf) < 0.3)) {
        nvf *= Math.exp(-20 * dt);
      }
    }
    if (!contacts) nyaw = this.yawRate * Math.exp(-0.3 * dt);

    this.accelForward = damp(this.accelForward, (nvf - vf) / dt, 9, dt);
    this.accelLateral = damp(this.accelLateral, contacts ? nyaw * nvf : 0, 9, dt);
    // Rotate the velocity back into the world with the *old* heading, then turn.
    this.vx = nvf * cos - nvr * sin;
    this.vz = nvf * sin + nvr * cos;
    this.yawRate = clamp(nyaw, -3.4, 3.4);
    this.yaw = angleDelta(0, this.yaw + this.yawRate * dt);
    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.odometer += Math.hypot(nvf, nvr) * dt;

    this.collide(world);

    // --- Outputs ---
    const c2 = Math.cos(this.yaw);
    const s2 = Math.sin(this.yaw);
    vf = this.forward = this.vx * c2 + this.vz * s2;
    this.lateral = -this.vx * s2 + this.vz * c2;
    const moving = smoothstep(2.5, 7, speed);
    const slipFront = smoothstep(0.13, 0.36, Math.abs(alphaFront)) * moving;
    const slipRear = Math.max(
      smoothstep(0.12, 0.34, Math.abs(alphaRear)) * moving,
      spinning * (throttle > 0.4 ? 0.85 : 0) * (1 - smoothstep(10, 20, speed)),
      handbrakeSlip * 0.95,
    );
    const lock = brake > 0.85 ? smoothstep(6, 14, speed) * 0.45 : 0;
    this.wheels.forEach((w, i) => {
      const slip = w.grounded ? Math.max(i < 2 ? slipFront : slipRear, lock) : 0;
      w.slip = damp(w.slip, slip, 16, dt);
      const locked = i >= 2 ? handbrakeSlip : 0;
      const wheelspin = i >= 2 ? spinning * throttle * 14 * (1 - smoothstep(8, 18, speed)) : 0;
      w.spin += ((vf * (1 - locked)) / SPEC.wheelRadius + wheelspin) * dt;
    });
  }

  private powertrain(throttle: number, vf: number, dt: number): number {
    const v = Math.abs(vf);
    const rpmAt = (gear: number): number =>
      (v / SPEC.wheelRadius) * GEARS[gear - 1]! * FINAL_DRIVE * (60 / (2 * Math.PI));
    this.shiftTimer = Math.max(0, this.shiftTimer - dt);
    if (this.reversing) {
      this.gear = 1;
    } else if (this.shiftTimer === 0) {
      const up = lerp(4300, 6500, throttle);
      const down = lerp(1900, 3300, throttle);
      if (this.gear < GEARS.length && rpmAt(this.gear) > up) {
        this.gear++;
        this.shiftTimer = 0.28;
      } else if (this.gear > 1 && rpmAt(this.gear - 1) < down) {
        this.gear--;
        this.shiftTimer = 0.18;
      }
    }
    const wheelRpm = rpmAt(this.gear);
    // Clutch slip off the line.
    const free = IDLE_RPM + throttle * 3300 * (1 - smoothstep(0, 9, v));
    const targetRpm = clamp(Math.max(wheelRpm, free), IDLE_RPM, REDLINE);
    this.rpm = damp(this.rpm, targetRpm, this.shiftTimer > 0 ? 11 : 20, dt);

    const cut = this.shiftTimer > 0.12 ? 0.35 : 1;
    if (this.reversing) {
      return v > 9 ? 0 : -throttle * 4300;
    }
    const force = Math.min(SPEC.maxDriveForce, SPEC.power / Math.max(v, 4));
    const limiter = 1 - smoothstep(SPEC.topSpeed - 4, SPEC.topSpeed, v);
    const engineBrake = throttle < 0.05 ? -Math.sign(vf) * Math.min(520, v * 90) : 0;
    return throttle * force * cut * limiter + engineBrake;
  }

  private suspend(world: DrivingWorld, cos: number, sin: number, dt: number): void {
    const sp = Math.sin(this.pitch);
    const sr = Math.sin(this.roll);
    let lift = 0;
    let pitchTorque = 0;
    let rollTorque = 0;
    const rest = (SPEC.mass * G) / 4 / SPEC.springRate;
    this.wheels.forEach((w, i) => {
      const f = i < 2 ? SPEC.front : -SPEC.rear;
      const r = i % 2 ? SPEC.halfTrack : -SPEC.halfTrack;
      const wx = this.x + cos * f - sin * r;
      const wz = this.z + sin * f + cos * r;
      const mount = this.y + f * sp + r * sr;
      world.ground(wx, mount, wz, this.sample);
      w.ground = this.sample.y;
      // Compression relative to the static ride height.
      let c = this.sample.y + SPEC.ride - mount;
      if (c > SPEC.travel) {
        // Bottomed out: carry the body up rather than letting it sink through.
        this.y += (c - SPEC.travel) * 0.5;
        if (this.vy < 0) this.vy *= 0.6;
        c = SPEC.travel;
      }
      const extend = rest + 0.07;
      w.grounded = c > -extend;
      w.compression = clamp(c, -extend, SPEC.travel);
      if (!w.grounded) return;
      w.surface = this.sample.surface;
      const velocity = this.vy + f * this.pitchRate + r * this.rollRate;
      // The road rises to meet a moving car: damp relative to the slope being climbed.
      const climb = this.speed > 0.5 ? this.groundRate(world, wx, mount, wz, w.ground) : 0;
      const force = Math.max(0, SPEC.springRate * (c + rest) - SPEC.damping * (velocity - climb));
      lift += force;
      pitchTorque += force * f;
      rollTorque += force * r;
    });

    this.vy += (lift / SPEC.mass - G) * dt;
    // Weight transfer: squat, dive and body roll.
    if (this.grounded) {
      pitchTorque += SPEC.mass * clamp(this.accelForward, -11, 9) * SPEC.cgHeight * 0.62;
      rollTorque += SPEC.mass * clamp(this.accelLateral, -12, 12) * SPEC.cgHeight * 0.55;
    }
    this.pitchRate += (pitchTorque / SPEC.pitchInertia) * dt;
    this.rollRate += (rollTorque / SPEC.rollInertia) * dt;
    if (!this.grounded) {
      this.pitchRate *= Math.exp(-0.8 * dt);
      this.rollRate *= Math.exp(-0.8 * dt);
    }
    this.y += this.vy * dt;
    this.pitch = clamp(this.pitch + this.pitchRate * dt, -0.9, 0.9);
    this.roll = clamp(this.roll + this.rollRate * dt, -0.7, 0.7);
  }

  /** Vertical speed of the ground under a wheel as the car moves over it. */
  private groundRate(world: DrivingWorld, x: number, y: number, z: number, here: number): number {
    const e = 0.35 / Math.max(this.speed, 1);
    const ahead = world.ground(x + this.vx * e, y, z + this.vz * e, this.sample).y;
    // Ignore kerbs and ledges; those should thump.
    const d = ahead - here;
    return Math.abs(d) > 0.3 ? 0 : clamp(d / e, -6, 6);
  }

  private collide(world: DrivingWorld): void {
    for (const offset of SPEC.collisionOffsets) {
      const px = Math.cos(this.yaw) * offset;
      const pz = Math.sin(this.yaw) * offset;
      world.colliders.query(this.x + px, this.z + pz, SPEC.collisionRadius, (c) => {
        if (this.y > c.y1 || this.y + 1.2 < c.y0) return;
        const hit = circleContact(c, this.x + px, this.z + pz, SPEC.collisionRadius);
        if (!hit) return;
        this.x += hit.nx * hit.depth;
        this.z += hit.nz * hit.depth;
        this.resolve(px, pz, hit.nx, hit.nz);
      });
      for (const m of world.movers) {
        if (Math.abs(m.x - this.x) > 9 || Math.abs(m.z - this.z) > 9) continue;
        if (this.y > m.y1 || this.y + 1.2 < m.y0) continue;
        const hit = circleContact(m, this.x + px, this.z + pz, SPEC.collisionRadius);
        if (!hit) continue;
        this.x += hit.nx * hit.depth;
        this.z += hit.nz * hit.depth;
        this.resolve(px, pz, hit.nx, hit.nz, m);
      }
    }
  }

  /** Bounces off a surface at `px`, `pz` from the centre; `other` is what it belongs to, if it moves. */
  private resolve(px: number, pz: number, nx: number, nz: number, other?: Mover): void {
    const cvx = this.vx - this.yawRate * pz - (other?.vx ?? 0);
    const cvz = this.vz + this.yawRate * px - (other?.vz ?? 0);
    const vn = cvx * nx + cvz * nz;
    if (vn >= 0) return;
    const invM = 1 / SPEC.mass;
    const invI = 1 / SPEC.yawInertia;
    const arm = px * nz - pz * nx;
    const bounce = 0.18;
    const give = other ? 1 / other.mass : 0;
    const jn = (-(1 + bounce) * vn) / (invM + give + arm * arm * invI);
    this.vx += jn * nx * invM;
    this.vz += jn * nz * invM;
    this.yawRate += arm * jn * invI;
    // Scrape along the surface; kept low so walls guide rather than grab.
    const tx = -nz;
    const tz = nx;
    const vt = cvx * tx + cvz * tz;
    const armT = px * tz - pz * tx;
    const jt = clamp(-vt / (invM + armT * armT * invI), -0.22 * jn, 0.22 * jn);
    this.vx += jt * tx * invM;
    this.vz += jt * tz * invM;
    this.yawRate += armT * jt * invI * 0.5;
    this.impact = Math.max(this.impact, -vn);
    if (!other) return;
    const reach = SPEC.collisionRadius;
    other.struck(-jn * nx, -jn * nz, this.x + px - nx * reach, this.z + pz - nz * reach);
  }
}
