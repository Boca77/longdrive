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
import { circleContact, clearOf, type Collider, type Contact, type Mover } from '../world/colliders';
import { Surface, SURFACES } from '../world/surfaces';
import type { DrivingWorld, GroundSample, Pose } from '../world/world';
import { CARS, type CarSpec } from './specs';
import { type Knock, Tumbling } from './tumble';

export const FIXED_DT = 1 / 120;
const G = 9.81;

const GEARS = [3.4, 2.1, 1.48, 1.12, 0.88] as const;
const IDLE_RPM = 900;
const REDLINE = 7000;
/** How far the body can tip, in radians. */
const MAX_PITCH = 0.9;
const MAX_ROLL = 0.7;
/** Metres a second at which running into something throws the car about, rather than just stopping it. */
const ROUGH = 9;
/** And at which coming down does it harm. */
const HARD = 12;
/** One knock this hard is the end of any car: 125 km/h into something solid. */
const FATAL = 35;
/** What any tyre keeps of its grip on any ground. */
const LEAST_GRIP = 0.28;
/** Fastest it goes backwards. */
const BACKWARDS = 13;
/** A donut: how fast the car goes round its circle, how fast it turns, and how far sideways it points. */
const WHIRL = { speed: 5.6, turn: 2.35, angle: 0.95 };
/** How far sideways perma drift holds it at full lock, in radians. */
const SIDEWAYS = 0.72;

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

/** Wear at which it catches fire. */
export const BURNING = 0.8;

/** How many times firmer the tyres are front and rear when it goes fast. */
const FIRM = [3, 3.3] as const;

/** Saturating tyre curve: linear at small slip, peaks, then falls off gently so slides hold. */
const tyre = (slip: number, stiffness: number, shape: number): number =>
  Math.sin(shape * Math.atan(stiffness * slip));

/** What state a car is in after a knock, when that is news. */
export type Harm = 'struggling' | 'burning' | 'gone';

export class Car {
  /** Which car this is. Change it only just before placing it. */
  spec: CarSpec;

  constructor(spec: CarSpec = CARS.rondine.spec) {
    this.spec = spec;
  }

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
  /** Perma drift: the tail is always out, by as much as the driver steers. */
  drifty = false;
  /** 0..1 how far it is spinning on the spot with its rear wheels alight. */
  donut = 0;
  private shiftTimer = 0;
  private handbrakeTime = 0;
  /** 0..1 how far the driver has asked for a slide with the handbrake; fades once it is let go. */
  private loose = 0;

  /** Front-left, front-right, rear-left, rear-right. */
  readonly wheels: [WheelState, WheelState, WheelState, WheelState] = [
    makeWheel(),
    makeWheel(),
    makeWheel(),
    makeWheel(),
  ];

  /** Impulse strength of the hardest hit since last read (m/s). */
  private impact = 0;
  /** Where on the car that was, and which way it was pushed. */
  readonly knock: Knock = { f: 0, r: 0, h: 0.5, nf: 0, nr: 0, nh: 0 };
  /** Whether a hard knock can spin it, throw it in the air and turn it over. */
  crash = false;
  /** What it is as long as it is off its wheels. */
  private body: Tumbling | null = null;
  private tumbled = 0;
  /** 0..1 how far a knock has just upset it: it slides, and nothing helps to catch it. */
  private shaken = 0;
  /** 0..1 how badly the car has been knocked about; it costs power. */
  wear = 0;
  /** Seconds it has been hanging on something. */
  private hung = 0;
  /** Metres travelled since spawning. */
  odometer = 0;
  private readonly sample: GroundSample = { y: 0, surface: Surface.Asphalt };

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  get grounded(): boolean {
    return this.wheels.some((w) => w.grounded);
  }

  /** Hung up at an angle with its wheels in the air, and not about to come down by itself. */
  get stranded(): boolean {
    return this.hung > 1.2;
  }

  /** Thrown off its wheels, and out of the driver's hands. */
  get tumbling(): boolean {
    return this.body !== null;
  }

  /** 0..1 how hard bare metal is scraping along the ground. */
  get scraping(): number {
    return this.body?.corners ? clamp01((this.body.speed - 2) / 14) : 0;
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
    const front = at(this.spec.front, 0);
    const back = at(-this.spec.rear, 0);
    const right = at(0, this.spec.halfTrack);
    const left = at(0, -this.spec.halfTrack);
    this.y = (front + back) / 2 + this.spec.ride;
    this.pitch = Math.atan2(front - back, this.spec.front + this.spec.rear);
    this.roll = Math.atan2(right - left, 2 * this.spec.halfTrack);
    this.vx = this.vy = this.vz = 0;
    this.yawRate = this.pitchRate = this.rollRate = 0;
    this.forward = this.lateral = this.accelForward = this.accelLateral = 0;
    this.steerAngle = 0;
    this.gear = 1;
    this.rpm = IDLE_RPM;
    this.reversing = false;
    this.loose = 0;
    this.donut = 0;
    this.impact = 0;
    this.hung = 0;
    this.body = null;
    this.shaken = 0;
    for (const w of this.wheels) {
      w.slip = 0;
      w.compression = 0;
      w.grounded = true;
    }
  }

  step(input: CarInput, world: DrivingWorld, dt = FIXED_DT): void {
    if (this.body) {
      this.tumble(this.body, world, dt);
      return;
    }
    this.shaken = Math.max(0, this.shaken - dt / 1.3);
    const { shaken } = this;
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
      const firm = p.paved ? 0 : this.spec.offroad;
      drag += p.drag * (1 - 0.75 * firm);
      // The worst of tyres still find something to hold on to, be it on ice.
      const bite = Math.max(LEAST_GRIP, lerp(p.grip, 1, firm)) * this.traction;
      if (i < 2) {
        frontContacts++;
        grip += bite;
      } else {
        rearContacts++;
        gripRear += bite;
      }
    });
    drag = contacts ? drag / contacts : 0;
    const muFront = frontContacts ? (grip / frontContacts) * this.spec.gripFront * (1 - 0.25 * shaken) : 0;
    const muRear = rearContacts ? (gripRear / rearContacts) * this.spec.gripRear * (1 - 0.4 * shaken) : 0;
    const contact = contacts / 4;

    // --- Pedals ---
    // Thrown backwards by a spin, the brake first has to stop it, as it does the other way round.
    const wantsReverse =
      input.brake > 0.05 && input.throttle < 0.05 && vf < 0.6 && (this.reversing || vf > -2.5);
    if (wantsReverse) this.reversing = true;
    // Gas while it rolls backwards brakes until it all but stands, and only then drives off.
    else if (input.throttle > 0.05 ? vf > -1 : input.brake < 0.05 && Math.abs(vf) < 0.3) {
      this.reversing = false;
    }
    const throttle = this.reversing ? input.brake : input.throttle;
    const brake = this.reversing ? input.throttle : input.brake;
    this.throttle = throttle;
    this.braking = brake > 0.05;
    this.handbrakeTime = input.handbrake ? this.handbrakeTime + dt : 0;
    this.loose = input.handbrake ? 1 : damp(this.loose, 0, 3.5, dt);
    this.whirl(input, speed, vf, contacts, dt);
    const { donut } = this;
    /** How much of the slide is held by perma drift. */
    const drifting = this.drifty && !this.reversing && vf > 0 ? smoothstep(4, 8, speed) * (1 - shaken) : 0;
    /** How firmly the car is held in line. */
    const hold = this.spec.stability * (1 - 0.8 * this.loose) * (1 - shaken) * (1 - drifting);

    // --- Steering: speed-sensitive, with the wheels self-aligning into a slide ---
    const base = this.spec.front + this.spec.rear;
    /** Tyres take a firmer hold the faster it goes, or the nose would dart in and the tail wag after it. */
    const firmness = smoothstep(6, 26, speed);
    // All the way over is as tight as the front tyres can follow, and little more: beyond that they only scrub.
    const tightest = (base * Math.max(muFront, 0.3) * G) / Math.max(vf * vf, 1) + 0.05;
    const maxSteer = this.spec.steering * Math.min(0.66 / (1 + Math.pow(speed / 17, 1.35)), tightest);
    let target = clamp(input.steer, -1, 1) * maxSteer;
    if (vf > 4) {
      const slide = Math.atan2(vr, vf);
      const caught = lerp(0.5, 0.72, smoothstep(0.08, 0.25, Math.abs(slide)));
      const assist = smoothstep(4, 11, vf) * caught * (1 - shaken);
      target += clamp(slide, -0.75, 0.75) * assist;
    }
    target = clamp(target, -0.72, 0.72);
    const rate = Math.abs(target) > Math.abs(this.steerAngle) ? lerp(22, 16, firmness) : 22;
    this.steerAngle = damp(this.steerAngle, target, rate, dt);

    // --- Drivetrain ---
    const drive = this.powertrain(throttle, vf, dt);

    // --- Axle loads with longitudinal transfer ---
    const transfer = clamp((this.spec.mass * this.accelForward * this.spec.cgHeight) / base, -3200, 3200);
    const weight = this.spec.mass * G;
    const loadFront = Math.max(600, (weight * this.spec.rear) / base - transfer);
    const loadRear = Math.max(600, (weight * this.spec.front) / base + transfer);

    // --- Tyres ---
    const absVf = Math.max(Math.abs(vf), 1.2);
    const direction = vf < -0.2 ? -1 : 1;
    const alphaFront = Math.atan2(vr + this.spec.front * this.yawRate, absVf) - this.steerAngle * direction;
    const alphaRear = Math.atan2(vr - this.spec.rear * this.yawRate, absVf);

    const maxFront = muFront * loadFront;
    let maxRear = muRear * loadRear;
    // Rear tyres that are asked to hold the car sideways get less of the power and the brakes.
    const strain = smoothstep(0.02, 0.1, Math.abs(alphaRear)) * smoothstep(2, 7, speed);
    const spare = maxRear * (1 - 0.72 * hold * strain);
    const brakeTotal = brake * this.spec.brakeForce;
    const rolling = Math.sign(vf) * Math.min(1, Math.abs(vf) * 2);
    const driveFront = drive * this.spec.driveFront;
    // Braking into a corner leaves the front tyres something to steer with.
    const keen = 0.94 - 0.16 * smoothstep(0.2, 0.7, Math.abs(input.steer)) * smoothstep(3, 8, speed);
    let fxFront = driveFront - rolling * Math.min(brakeTotal * 0.62, maxFront * keen);
    let fxRear =
      clamp(drive - driveFront, -spare, spare) - rolling * Math.min(brakeTotal * 0.38, spare * 0.86);
    let handbrakeSlip = 0;
    if (input.handbrake) {
      // Locked rears: they still slow the car but barely resist sideways motion.
      const bite = smoothstep(0, 0.12, this.handbrakeTime);
      fxRear = lerp(fxRear, -rolling * maxRear * 0.5, bite);
      handbrakeSlip = bite * smoothstep(2, 7, speed);
      maxRear *= lerp(1, 0.5, handbrakeSlip);
    }
    fxFront = clamp(fxFront, -maxFront, maxFront);
    const spinning = clamp01((Math.abs(fxRear) - maxRear * 0.82) / (maxRear * 0.4 + 1));
    fxRear = clamp(fxRear, -maxRear, maxRear);
    // Friction circle, softened so power oversteer is a slide and never a spin.
    const roomFront = Math.sqrt(Math.max(0.12, 1 - 0.8 * (fxFront / (maxFront + 1)) ** 2));
    const roomRear = Math.sqrt(Math.max(0.3, 1 - 0.72 * (fxRear / (maxRear + 1)) ** 2));
    const fyFront = -maxFront * roomFront * tyre(alphaFront, 9.5 * lerp(1, FIRM[0], firmness), 1.42);
    // The further the tail steps out, the harder it is pulled back.
    const dig = 1 + 0.45 * hold * smoothstep(0.08, 0.3, Math.abs(alphaRear));
    const fyRear = -maxRear * roomRear * dig * tyre(alphaRear, 11.5 * lerp(1, FIRM[1], firmness), 1.36);

    // --- Accelerations in the car frame ---
    const cs = Math.cos(this.steerAngle);
    const ss = Math.sin(this.steerAngle);
    const resist =
      this.spec.dragArea * vf * Math.abs(vf) + this.spec.mass * drag * contact * clamp(vf / 3, -1, 1);
    let ax = (fxFront * cs - fyFront * ss + fxRear - resist) / this.spec.mass;
    let ay = (fyFront * cs + fxFront * ss + fyRear) / this.spec.mass;
    if (contacts) {
      // Gravity along the slope the car sits on.
      ax -= G * Math.sin(this.pitch) * contact;
      ay -= G * Math.sin(this.roll) * contact * 0.6;
    }
    const torque = this.spec.front * (fyFront * cs + fxFront * ss) - this.spec.rear * fyRear;
    // Quicker on its feet in town, where the wheels have a long way to turn.
    const nimble = 0.4 * (1 - donut) * (1 - this.loose) * (1 - smoothstep(6, 18, speed));
    let yawAccel = (torque / this.spec.yawInertia) * (1 + nimble);
    // A little yaw damping makes catching a slide feel natural on a keyboard.
    const slide = Math.atan2(vr, absVf);
    yawAccel -= this.yawRate * (0.55 + 0.9 * smoothstep(0.35, 1.0, Math.abs(slide)));
    if (contacts && vf > 0) {
      // At speed the nose follows the path of the car, which keeps the tail from wagging.
      const path = ay / Math.max(vf, 5);
      yawAccel -= (this.yawRate - path) * 6.5 * hold * smoothstep(8, 28, vf) * contact;
      // Turns the nose back towards where the car is going, before a slide can become a spin. On the
      // handbrake it steps in later.
      const free = lerp(0.07, 0.36, this.loose);
      const over = Math.max(0, Math.abs(slide) - free) * Math.sign(slide);
      const help =
        lerp(this.spec.stability, 1, this.loose) *
        smoothstep(4, 10, speed) *
        contact *
        (1 - 0.85 * shaken) *
        (1 - drifting);
      yawAccel += clamp(over * 32, -9, 9) * help;
      if (over * this.yawRate < 0) yawAccel -= this.yawRate * 3 * help * smoothstep(0, 0.15, Math.abs(over));
    }

    if (drifting > 0 && contacts) {
      const held = drifting * contact;
      // The further the wheel is turned, the further the tail hangs out, and more so on the gas.
      const wanted = -clamp(input.steer, -1, 1) * SIDEWAYS * (0.62 + 0.38 * throttle);
      const path = ay / Math.max(vf, 5);
      const turn = clamp(path + (slide - wanted) * 3.4, -2.6, 2.6);
      yawAccel = lerp(yawAccel, (turn - this.yawRate) * 9, held);
      // Tyres that are sideways brake the car. The engine makes up for most of it, along the way it is going.
      const out = smoothstep(0.1, 0.5, Math.abs(slide));
      const push = throttle * out * held * 5.5 * this.traction * (1 - smoothstep(17, 27, speed));
      ax += (push * vf) / Math.max(speed, 1);
      ay += (push * vr) / Math.max(speed, 1);
    }

    // --- Low speed: blend to a kinematic car, where slip angles are ill-conditioned ---
    // Backwards the front wheels trail, and would swap ends by themselves. Only the handbrake lets them.
    const steady = this.reversing && vf < 0 ? 0.85 * (1 - this.loose) * (1 - shaken) : 0;
    const dyn = smoothstep(1.2, 5, speed) * (1 - steady);
    let nvf = vf + ax * dt;
    let nvr = vr + ay * dt;
    let nyaw = this.yawRate + yawAccel * dt;
    if (contacts > 1 && dyn < 1) {
      // No tighter than the tyres can follow.
      const most = (0.8 * muFront * G) / Math.max(Math.abs(vf), 1);
      const kinematicYaw = clamp((vf * Math.tan(this.steerAngle)) / base, -most, most);
      const settle = 1 - Math.exp(-20 * dt);
      const kvr = lerp(vr, kinematicYaw * this.spec.rear, settle);
      const kyaw = lerp(this.yawRate, kinematicYaw, settle);
      nvr = lerp(kvr, nvr, dyn);
      nyaw = lerp(kyaw, nyaw, dyn);
      // Hold still on slopes and at the end of braking.
      const idle = throttle < 0.02 && Math.abs(nvf) < 0.35;
      if (idle || (brake > 0.1 && Math.abs(nvf) < 0.25) || (input.handbrake && Math.abs(nvf) < 0.3)) {
        nvf *= Math.exp(-20 * dt);
      }
    }
    if (donut > 0.01 && contacts > 1) {
      // The rear wheels only spin, and push the tail round the front ones.
      const to = Math.sign(input.steer || this.yawRate);
      const k = 1 - Math.exp(-14 * donut * dt);
      const pace = WHIRL.speed * (0.7 + 0.3 * throttle) * Math.sqrt(this.traction);
      nvf = lerp(nvf, pace * Math.cos(WHIRL.angle), k);
      nvr = lerp(nvr, -to * pace * Math.sin(WHIRL.angle), k);
      nyaw = lerp(nyaw, to * WHIRL.turn * (0.75 + 0.25 * throttle), k);
    }
    if (!contacts) nyaw = this.yawRate * Math.exp(-0.3 * dt);

    this.accelForward = damp(this.accelForward, (nvf - vf) / dt, 9, dt);
    this.accelLateral = damp(this.accelLateral, contacts ? nyaw * nvf : 0, 9, dt);
    // Rotate the velocity back into the world with the *old* heading, then turn.
    this.vx = nvf * cos - nvr * sin;
    this.vz = nvf * sin + nvr * cos;
    const whirl = 3.4 + 3 * shaken;
    this.yawRate = clamp(nyaw, -whirl, whirl);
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
    // Firmer tyres give way at a smaller angle.
    const [scrubFront, scrubRear] = FIRM.map((k) => lerp(1, k * 0.7, firmness)) as [number, number];
    const slipFront = smoothstep(0.13, 0.36, Math.abs(alphaFront) * scrubFront) * moving;
    const slipRear = Math.max(
      smoothstep(0.12, 0.34, Math.abs(alphaRear) * scrubRear) * moving,
      spinning * (throttle > 0.4 ? 0.85 : 0) * (1 - smoothstep(10, 20, speed)),
      handbrakeSlip * 0.95 * (1 - donut),
      donut,
    );
    const lock = brake > 0.85 ? smoothstep(6, 14, speed) * 0.45 : 0;
    this.wheels.forEach((w, i) => {
      const slip = w.grounded ? Math.max(i < 2 ? slipFront : slipRear, lock) : 0;
      w.slip = damp(w.slip, slip, 16, dt);
      const locked = i >= 2 ? handbrakeSlip * (1 - donut) : 0;
      const wheelspin =
        i >= 2 ? Math.max(spinning * throttle * 14 * (1 - smoothstep(8, 18, speed)), donut * 38) : 0;
      w.spin += ((vf * (1 - locked)) / this.spec.wheelRadius + wheelspin) * dt;
    });
  }

  /**
   * Whether it spins on the spot. All of the gas and all of the steering start it at walking pace, with a pull at the
   * handbrake, or without one in perma drift. It goes on for as long as both are held.
   */
  private whirl(input: CarInput, speed: number, vf: number, contacts: number, dt: number): void {
    const asked = input.throttle > 0.6 && Math.abs(input.steer) > 0.6 && input.brake < 0.1;
    const going = this.donut > 0.25;
    const begun = going ? speed < 11 : (input.handbrake || this.drifty) && speed < 7.5 && vf > -2;
    // Steering the other way ends it before another begins.
    const against = going && input.steer * this.yawRate < -0.2;
    const on = asked && begun && !against && !this.reversing && contacts > 2 && this.shaken < 0.1;
    this.donut = clamp01(this.donut + (on ? 2.6 : -4) * dt);
  }

  private powertrain(throttle: number, vf: number, dt: number): number {
    const v = Math.abs(vf);
    // Geared to reach the same revs at the limiter, whatever speed that is.
    const rpmAt = (gear: number): number => (v / this.spec.topSpeed) * (GEARS[gear - 1]! / GEARS[4]) * 6270;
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
    const free = Math.max(IDLE_RPM + throttle * 3300 * (1 - smoothstep(0, 9, v)), this.donut * 5600);
    const targetRpm = clamp(Math.max(wheelRpm, free), IDLE_RPM, REDLINE);
    this.rpm = damp(this.rpm, targetRpm, this.shiftTimer > 0 ? 11 : 20, dt);

    const cut = this.shiftTimer > 0.12 ? 0.35 : 1;
    if (this.reversing) {
      const most = Math.min(BACKWARDS, this.spec.topSpeed * 0.4);
      const pull =
        Math.min(this.spec.maxDriveForce, this.spec.mass * 4.6) * (1 - smoothstep(most * 0.7, most, v));
      // Off the pedal the engine holds it back, as it does forwards.
      return throttle > 0.05 ? -throttle * pull : vf < 0 ? Math.min(this.spec.mass / 2, v * 90) : 0;
    }
    const worn = 1 - 0.5 * this.wear;
    const force = worn * Math.min(this.spec.maxDriveForce, this.spec.power / Math.max(v, 4));
    const limiter = 1 - smoothstep(this.spec.topSpeed - 4, this.spec.topSpeed, v);
    const engineBrake = throttle < 0.05 ? -Math.sign(vf) * Math.min(this.spec.mass / 2, v * 90) : 0;
    return throttle * force * cut * limiter + engineBrake;
  }

  private suspend(world: DrivingWorld, cos: number, sin: number, dt: number): void {
    const sp = Math.sin(this.pitch);
    const sr = Math.sin(this.roll);
    let lift = 0;
    let pitchTorque = 0;
    let rollTorque = 0;
    const rest = (this.spec.mass * G) / 4 / this.spec.springRate;
    this.wheels.forEach((w, i) => {
      const f = i < 2 ? this.spec.front : -this.spec.rear;
      const r = i % 2 ? this.spec.halfTrack : -this.spec.halfTrack;
      const wx = this.x + cos * f - sin * r;
      const wz = this.z + sin * f + cos * r;
      const mount = this.y + f * sp + r * sr;
      world.ground(wx, mount, wz, this.sample);
      w.ground = this.sample.y;
      // Compression relative to the static ride height.
      let c = this.sample.y + this.spec.ride - mount;
      if (c > this.spec.travel) {
        // Bottomed out: carry the body up rather than letting it sink through.
        this.y += (c - this.spec.travel) * 0.5;
        if (this.crash && this.vy < -HARD) this.land(f, r);
        if (this.vy < 0) this.vy *= 0.6;
        c = this.spec.travel;
      }
      const extend = rest + 0.07;
      w.grounded = c > -extend;
      w.compression = clamp(c, -extend, this.spec.travel);
      if (!w.grounded) return;
      w.surface = this.sample.surface;
      const velocity = this.vy + f * this.pitchRate + r * this.rollRate;
      // The road rises to meet a moving car: damp relative to the slope being climbed.
      const most = this.sample.built ? 30 : 6;
      const climb = this.speed > 0.5 ? this.groundRate(world, wx, mount, wz, w.ground, most) : 0;
      const force = Math.max(0, this.spec.springRate * (c + rest) - this.spec.damping * (velocity - climb));
      lift += force;
      pitchTorque += force * f;
      rollTorque += force * r;
    });

    this.vy += (lift / this.spec.mass - G) * dt;
    // Weight transfer: squat, dive and body roll.
    if (this.grounded) {
      pitchTorque += this.spec.mass * clamp(this.accelForward, -11, 9) * this.spec.cgHeight * 0.62;
      rollTorque += this.spec.mass * clamp(this.accelLateral, -12, 12) * this.spec.cgHeight * 0.55;
    }
    this.pitchRate += (pitchTorque / this.spec.pitchInertia) * dt;
    this.rollRate += (rollTorque / this.spec.rollInertia) * dt;
    if (!this.grounded) {
      this.pitchRate *= Math.exp(-0.8 * dt);
      this.rollRate *= Math.exp(-0.8 * dt);
    }
    this.y += this.vy * dt;
    this.pitch += this.pitchRate * dt;
    this.roll += this.rollRate * dt;
    const over = Math.abs(this.pitch) > MAX_PITCH || Math.abs(this.roll) > MAX_ROLL;
    if (over && this.crash && !this.grounded) this.topple();
    // At the limit it stops turning too, or it would take as long again to come back.
    if (Math.abs(this.pitch) > MAX_PITCH) {
      this.pitch = clamp(this.pitch, -MAX_PITCH, MAX_PITCH);
      this.pitchRate = 0;
    }
    if (Math.abs(this.roll) > MAX_ROLL) {
      this.roll = clamp(this.roll, -MAX_ROLL, MAX_ROLL);
      this.rollRate = 0;
    }
    const tipped = Math.abs(this.pitch) > 0.35 || Math.abs(this.roll) > 0.35;
    const footing = this.wheels.filter((w) => w.grounded).length;
    this.hung = tipped && footing < 3 && this.speed < 3 ? this.hung + dt : 0;
  }

  /** Vertical speed of the ground under a wheel as the car moves over it. */
  private groundRate(
    world: DrivingWorld,
    x: number,
    y: number,
    z: number,
    here: number,
    most: number,
  ): number {
    const e = 0.35 / Math.max(this.speed, 1);
    const ahead = world.ground(x + this.vx * e, y, z + this.vz * e, this.sample).y;
    // Ignore kerbs and ledges; those should thump.
    const d = ahead - here;
    return Math.abs(d) > 0.3 ? 0 : clamp(d / e, -most, most);
  }

  private collide(world: DrivingWorld): void {
    for (const offset of this.spec.collisionOffsets) {
      const px = Math.cos(this.yaw) * offset;
      const pz = Math.sin(this.yaw) * offset;
      world.colliders.query(this.x + px, this.z + pz, this.spec.collisionRadius, (c) => {
        if (c.bears?.(this.x, this.y, this.z)) return;
        const y = c.top ? this.y + offset * Math.sin(this.pitch) : this.y;
        if (y > clearOf(c, this.x + px, this.z + pz) || this.y + 1.2 < c.y0) return;
        const hit = circleContact(c, this.x + px, this.z + pz, this.spec.collisionRadius);
        if (!hit) return;
        if (this.plough(world, c, px, pz, hit)) return;
        this.x += hit.nx * hit.depth;
        this.z += hit.nz * hit.depth;
        this.resolve(px, pz, hit.nx, hit.nz, c.y1);
      });
      for (const m of world.movers) {
        if (Math.abs(m.x - this.x) > 9 || Math.abs(m.z - this.z) > 9) continue;
        if (this.y > m.y1 || this.y + 1.2 < m.y0) continue;
        const hit = circleContact(m, this.x + px, this.z + pz, this.spec.collisionRadius);
        if (!hit) continue;
        this.x += hit.nx * hit.depth;
        this.z += hit.nz * hit.depth;
        this.resolve(px, pz, hit.nx, hit.nz, m.y1, m);
      }
    }
    const { body } = this;
    if (!body) return;
    body.put(this, this.below);
    Object.assign(body.v, { x: this.vx, y: this.vy, z: this.vz });
  }

  /** How far its origin is under its centre of mass. */
  private get below(): number {
    return this.spec.cgHeight - this.spec.ride;
  }

  /** Lets go of the road: from here on it is a tin box with a spin on it. */
  private topple(): Tumbling {
    if (this.body) return this.body;
    const { spec } = this;
    const body = new Tumbling(
      {
        mass: spec.mass,
        inertia: [spec.rollInertia, spec.yawInertia, spec.pitchInertia],
        cg: spec.cgHeight,
        axles: [spec.front, -spec.rear],
        track: spec.halfTrack,
        long: Math.max(...spec.collisionOffsets) + spec.collisionRadius * 0.85,
        wide: spec.collisionRadius,
        top: spec.top,
        offsets: spec.collisionOffsets,
        radius: spec.collisionRadius,
      },
      (strength, knock) => {
        if (strength <= this.impact) return;
        this.impact = strength;
        Object.assign(this.knock, knock);
      },
    );
    body.start(this, this.below, this.yaw, this.pitch, this.roll);
    Object.assign(body.v, { x: this.vx, y: this.vy, z: this.vz });
    const { ahead, right } = body;
    body.w.x = right.x * this.pitchRate - ahead.x * this.rollRate;
    body.w.y = -this.yawRate;
    body.w.z = right.z * this.pitchRate - ahead.z * this.rollRate;
    this.tumbled = 0;
    this.body = body;
    return body;
  }

  /** Reads its place and speed off the body. */
  private follow(body: Tumbling): void {
    body.origin(this.below, this);
    this.vx = body.v.x;
    this.vy = body.v.y;
    this.vz = body.v.z;
    this.yaw = body.yaw;
    this.pitch = body.pitch;
    this.roll = body.roll;
    this.yawRate = -body.w.y;
    this.forward = this.vx * Math.cos(this.yaw) + this.vz * Math.sin(this.yaw);
    this.lateral = -this.vx * Math.sin(this.yaw) + this.vz * Math.cos(this.yaw);
  }

  /** A step without the driver having any say in it. */
  private tumble(body: Tumbling, world: DrivingWorld, dt: number): void {
    body.step(world, dt);
    body.collide(world);
    this.follow(body);
    this.odometer += this.speed * dt;
    this.tumbled += dt;
    this.throttle = 0;
    this.braking = this.reversing = false;
    this.gear = 1;
    this.rpm = damp(this.rpm, IDLE_RPM, 3, dt);
    this.accelForward = this.accelLateral = 0;
    this.steerAngle = damp(this.steerAngle, 0, 2, dt);
    for (const w of this.wheels) {
      w.grounded = false;
      w.slip = 0;
      w.compression = damp(w.compression, -0.05, 9, dt);
      w.spin += (this.forward / this.spec.wheelRadius) * Math.exp(-this.tumbled) * dt;
    }
    if (body.upright && this.tumbled > 0.2) {
      this.body = null;
      this.pitchRate = this.rollRate = 0;
      this.shaken = 1;
      this.hung = 0;
      return;
    }
    const lies = body.speed < 0.6 && body.spin < 0.6;
    this.hung = lies ? this.hung + dt * 0.5 : 0;
  }

  /** Wears it down by a knock of so many metres a second. Says so when that makes a difference. */
  suffer(hit: number): Harm | null {
    if (hit < 2.5) return null;
    const was = this.wear;
    this.wear = hit >= FATAL ? 1 : Math.min(1, was + 0.01 + 0.5 * clamp01((hit - 2.5) / 20));
    if (this.wear >= 1) return 'gone';
    if (was < BURNING && this.wear >= BURNING) return 'burning';
    return was < 0.5 && this.wear >= 0.5 ? 'struggling' : null;
  }

  /** Is thrown into the air by its own petrol tank. `side` is which way it rolls, -1..1. */
  blast(side: number): void {
    const body = this.topple();
    body.still = 0;
    body.v.x *= 0.5;
    body.v.z *= 0.5;
    body.v.y = Math.max(0, body.v.y) + 6.5;
    const { ahead, right, w } = body;
    w.x += ahead.x * 3 * side - right.x * 1.6;
    w.y += side;
    w.z += ahead.z * 3 * side - right.z * 1.6;
    this.follow(body);
  }

  /** Takes a knock from another car: an impulse at a point in the world. */
  push(jx: number, jz: number, x: number, z: number): void {
    if (this.body || (this.crash && Math.hypot(jx, jz) > this.spec.mass * ROUGH * 0.6)) {
      const body = this.topple();
      body.knock(jx, jz, x, z);
      this.follow(body);
      return;
    }
    this.vx += jx / this.spec.mass;
    this.vz += jz / this.spec.mass;
    const spin = ((x - this.x) * jz - (z - this.z) * jx) / this.spec.yawInertia;
    this.yawRate += clamp(spin, -1, 1) * 0.6;
    const j = Math.hypot(jx, jz) || 1;
    this.feel(j / this.spec.mass, x - this.x, z - this.z, jx / j, jz / j);
  }

  /** Comes down on its wheels harder than they were made for. */
  private land(f: number, r: number): void {
    const strength = 2.5 + (-this.vy - HARD) * 0.9;
    this.shaken = Math.max(this.shaken, clamp01(strength / 14));
    if (strength <= this.impact) return;
    this.impact = strength;
    Object.assign(this.knock, { f, r, h: 0.2, nf: 0, nr: 0, nh: 1 });
  }

  /** Keeps the hardest hit, `px`, `pz` from the middle of the car and pushing it along `nx`, `nz`. */
  private feel(strength: number, px: number, pz: number, nx: number, nz: number): void {
    if (strength <= this.impact) return;
    this.impact = strength;
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    this.knock.f = px * c + pz * s;
    this.knock.r = pz * c - px * s;
    this.knock.nf = nx * c + nz * s;
    this.knock.nr = nz * c - nx * s;
    this.knock.h = 0.5;
    this.knock.nh = 0;
  }

  /** Knocks over what gives way at this speed, and loses a little of it. Never turned off course by it. */
  private plough(world: DrivingWorld, c: Collider, px: number, pz: number, { nx, nz }: Contact): boolean {
    const { thing } = c;
    if (!thing || !world.smash) return false;
    const vn = -(this.vx * nx + this.vz * nz);
    if (vn < thing.needs) return false;
    c.gone = true;
    world.smash(c, this.vx, this.vz);
    const lost = (vn * thing.mass) / (thing.mass + this.spec.mass);
    this.vx += nx * lost;
    this.vz += nz * lost;
    const reach = this.spec.collisionRadius;
    this.feel(lost, px - nx * reach, pz - nz * reach, nx, nz);
    return true;
  }

  /**
   * Bounces off a surface at `px`, `pz` from the centre, of something `top` high; `other` is what it
   * belongs to, if it moves.
   */
  private resolve(px: number, pz: number, nx: number, nz: number, top: number, other?: Mover): void {
    const reach = this.spec.collisionRadius;
    const cvx = this.vx - this.yawRate * pz - (other?.vx ?? 0);
    const cvz = this.vz + this.yawRate * px - (other?.vz ?? 0);
    const vn = cvx * nx + cvz * nz;
    if (vn >= 0) return;
    if (this.body || (this.crash && -vn > ROUGH)) {
      const body = this.topple();
      body.put(this, this.below);
      body.strike(nx, nz, this.x + px - nx * reach, this.z + pz - nz * reach, top, other);
      this.vx = body.v.x;
      this.vy = body.v.y;
      this.vz = body.v.z;
      return;
    }
    if (this.crash) this.shaken = Math.max(this.shaken, smoothstep(4, ROUGH, -vn));
    const invM = 1 / this.spec.mass;
    const invI = 1 / this.spec.yawInertia;
    const arm = px * nz - pz * nx;
    // Bodywork that folds does not spring back.
    const bounce = this.crash ? lerp(0.18, 0.06, smoothstep(2, ROUGH, -vn)) : 0.18;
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
    this.feel(-vn, px - nx * reach, pz - nz * reach, nx, nz);
    if (!other) return;
    other.struck(-jn * nx, -jn * nz, this.x + px - nx * reach, this.z + pz - nz * reach);
  }
}
