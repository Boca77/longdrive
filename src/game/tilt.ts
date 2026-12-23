/** Steering by turning the phone like a wheel. */
import { clamp } from '../core/math';

const RAD = Math.PI / 180;

export interface Held {
  /** Radians the picture is turned from level; positive is clockwise, a right turn of the wheel. */
  lean: number;
  /** 1 with the picture upright, 0 lying flat, -1 upside down. */
  up: number;
}

/**
 * Reads how the picture is held from the angles of a `deviceorientation` event. `angle` is how far the
 * picture is turned from the device's natural upright position. It looks at how much lower one side
 * is than the other, so it works sitting up, lying back or with the phone nearly flat.
 */
export function readTilt(beta: number, gamma: number, angle: number): Held {
  const b = beta * RAD;
  const g = gamma * RAD;
  // Straight up, seen from the device.
  const x = -Math.cos(b) * Math.sin(g);
  const y = Math.sin(b);
  const c = Math.cos(angle * RAD);
  const s = Math.sin(angle * RAD);
  return { lean: Math.asin(clamp(y * s - x * c, -1, 1)), up: x * s + y * c };
}

const DEAD = 1.2 * RAD;
const FULL = 34 * RAD;

/** Steering from -1 to 1. A `response` of 2 needs half the turn of 1. */
export function tiltToSteer(lean: number, response: number): number {
  const v = clamp((Math.abs(lean) * response - DEAD) / (FULL - DEAD), 0, 1);
  return v === 0 ? 0 : Math.sign(lean) * v ** 1.25;
}

/** Safari hides the sensors behind a question that only a tap may ask; Chrome has the same call. */
type Asks = { requestPermission?: () => Promise<string> };
const asks = (): Asks | undefined =>
  'DeviceOrientationEvent' in window ? (DeviceOrientationEvent as unknown as Asks) : undefined;

interface Host {
  use(name: 'permissions'): Promise<{
    state(name: string): unknown;
    request(names: string[]): Promise<unknown>;
  } | null>;
}

/**
 * On claude.ai the page around the game must allow the sensors first. Agreeing reloads the page, so
 * this is asked right at the start, and never once somebody is driving.
 */
export async function askHost(early: () => boolean): Promise<void> {
  const host = (window as { claude?: Host }).claude;
  if (typeof host?.use !== 'function') return;
  try {
    const p = await host.use('permissions');
    if (!p || (await p.state('motion')) === 'unavailable' || !early()) return;
    await p.request(['motion']);
  } catch {
    // No sensors here, then. The thumb control stays.
  }
}

export class Tilt {
  /** Whether readings are coming in. */
  live = false;
  /** Whether it was asked for in vain. */
  failed = false;
  lean = 0;
  onLive: () => void = () => undefined;

  constructor(
    private readonly angle: () => number,
    private readonly onUpsideDown: () => void,
  ) {}

  /** Starts straight away where no permission is needed. */
  start(): void {
    if (!('claude' in window)) this.listen();
  }

  /** Listens afresh, since Safari ignores listeners from before permission was given. */
  private listen(): void {
    window.removeEventListener('deviceorientation', this.read);
    window.addEventListener('deviceorientation', this.read);
  }

  private readonly read = (e: DeviceOrientationEvent): void => {
    // Devices without the sensor send one empty event.
    if (e.beta === null || e.gamma === null) return;
    const held = readTilt(e.beta, e.gamma, this.angle());
    if (held.up < -0.6) this.onUpsideDown();
    this.lean = held.lean;
    if (this.live) return;
    this.live = true;
    this.onLive();
  };

  /** Asks for the sensor if need be, and tells whether it works. Must be called from a tap. */
  async ask(): Promise<boolean> {
    const works = this.live || (await this.request());
    this.failed = !works;
    return works;
  }

  private async request(): Promise<boolean> {
    try {
      const answer = await asks()?.requestPermission?.();
      if (answer === 'denied') return false;
    } catch {
      return false;
    }
    this.listen();
    for (let i = 0; i < 12 && !this.live; i++) await new Promise((r) => setTimeout(r, 100));
    return this.live;
  }
}
