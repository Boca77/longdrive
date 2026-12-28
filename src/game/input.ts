import { clamp, damp } from '../core/math';
import type { CarInput } from '../vehicle/car';
import { Controller, type PadButton } from './gamepad';

export type Action =
  | 'camera'
  | 'reset'
  | 'pause'
  | 'photo'
  | 'map'
  | 'mute'
  | 'cruise'
  | 'accept'
  | 'trial'
  | 'radio'
  | 'live'
  | 'horn'
  | 'drift'
  | 'build';

const DRIVE_KEYS: Record<string, 'up' | 'down' | 'left' | 'right' | 'hand' | 'behind' | 'slower' | 'faster'> =
  {
    KeyW: 'up',
    ArrowUp: 'up',
    KeyS: 'down',
    ArrowDown: 'down',
    KeyA: 'left',
    ArrowLeft: 'left',
    KeyD: 'right',
    ArrowRight: 'right',
    Space: 'hand',
    KeyB: 'behind',
    KeyQ: 'slower',
    KeyE: 'faster',
  };

const ACTION_KEYS: Record<string, Action> = {
  KeyC: 'camera',
  KeyR: 'reset',
  Escape: 'pause',
  KeyP: 'photo',
  KeyM: 'map',
  KeyN: 'mute',
  KeyF: 'cruise',
  KeyT: 'radio',
  KeyL: 'live',
  KeyH: 'horn',
  KeyX: 'drift',
  Enter: 'accept',
  KeyG: 'trial',
  KeyV: 'build',
  NumpadEnter: 'accept',
};

/** What the driver last reached for. */
export type Device = 'keys' | 'touch' | 'pad';

const isField = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName);

/** Merges keyboard, gamepad and touch into one smoothed set of driving controls. */
export class Input {
  readonly state: CarInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  /** Look behind while held. */
  behind = false;
  /** Set by the touch controls. `cruise` is -1 slower, 1 faster. */
  readonly touch = { throttle: 0, brake: 0, steer: 0, handbrake: false, cruise: 0 };
  /** Which way the cruise control is being adjusted. */
  cruise = 0;
  /** Steering from turning the phone, used while no other control steers. */
  tilt = 0;
  onAction: (action: Action) => void = () => undefined;
  onPad: (button: PadButton) => void = () => undefined;
  onDevice: () => void = () => undefined;
  device: Device = 'keys';
  readonly pad = new Controller();
  /** Whether a menu is open, where the stick and D-pad move the selection. */
  menu = false;
  vibration = true;
  /** Whether driving keys should be captured (and kept from scrolling the page). */
  active = false;
  private readonly held = new Set<string>();
  private rumbling = 0;
  private readonly abort = new AbortController();

  constructor() {
    const { signal } = this.abort;
    window.addEventListener('keydown', (e) => this.keydown(e), { signal });
    window.addEventListener('keyup', (e) => this.held.delete(e.code), { signal });
    const touched = (e: PointerEvent): void => this.use(e.pointerType === 'touch' ? 'touch' : 'keys');
    window.addEventListener('pointerdown', touched, { signal, capture: true });
    window.addEventListener('blur', () => this.release(), { signal });
  }

  private use(device: Device): void {
    if (device === this.device) return;
    this.device = device;
    this.onDevice();
  }

  private keydown(e: KeyboardEvent): void {
    this.use('keys');
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (isField(e.target) && e.code !== 'Escape') return;
    const action = ACTION_KEYS[e.code];
    if (action && !e.repeat) this.onAction(action);
    if (!(e.code in DRIVE_KEYS)) return;
    if (this.active) e.preventDefault();
    this.held.add(e.code);
  }

  /** Drops everything held; call when focus or control is lost. */
  release(): void {
    this.held.clear();
    this.pad.forget();
    Object.assign(this.touch, { throttle: 0, brake: 0, steer: 0, handbrake: false, cruise: 0 });
  }

  private key(name: (typeof DRIVE_KEYS)[string]): boolean {
    for (const code of this.held) if (DRIVE_KEYS[code] === name) return true;
    return false;
  }

  update(dt: number): void {
    const k = (n: (typeof DRIVE_KEYS)[string]): number => (this.key(n) ? 1 : 0);
    let throttle = Math.max(k('up'), this.touch.throttle);
    let brake = Math.max(k('down'), this.touch.brake);
    let handbrake = this.key('hand') || this.touch.handbrake;
    let steer = k('right') - k('left') || this.touch.steer || this.tilt;
    let analog = this.touch.steer !== 0 || this.tilt !== 0;
    this.behind = this.key('behind');
    this.cruise = k('faster') - k('slower') || this.touch.cruise;

    const pad = this.pad.now;
    if (pad) {
      const { held, left } = pad;
      if (left.x) {
        steer = Math.sign(left.x) * Math.abs(left.x) ** 1.35;
        analog = true;
      }
      this.cruise ||= Number(held.has('right')) - Number(held.has('left'));
      throttle = Math.max(throttle, pad.throttle);
      brake = Math.max(brake, pad.brake);
      handbrake ||= held.has('a') || held.has('b') || held.has('rb');
      this.behind ||= held.has('lb');
    }

    const s = this.state;
    // Digital steering ramps in and snaps back, like a quick pair of hands.
    const rate = analog ? 22 : Math.sign(steer) !== Math.sign(s.steer) || steer === 0 ? 13 : 5.5;
    s.steer = clamp(damp(s.steer, steer, rate, dt), -1, 1);
    if (Math.abs(s.steer) < 1e-3) s.steer = 0;
    s.throttle = damp(s.throttle, throttle, throttle > s.throttle ? 12 : 24, dt);
    s.brake = damp(s.brake, brake, brake > s.brake ? 14 : 28, dt);
    if (s.throttle < 1e-3) s.throttle = 0;
    if (s.brake < 1e-3) s.brake = 0;
    s.handbrake = handbrake;
  }

  /** Reads the controller. Runs every frame in every mode, including menus. */
  poll(ms: number): void {
    if (this.pad.poll()) this.use('pad');
    for (const b of this.pad.presses(this.menu, ms)) this.onPad(b);
  }

  /** A knock, felt in the controller. */
  rumble(strength: number, ms: number): void {
    if (!this.vibration || this.device !== 'pad') return;
    this.rumbling = performance.now() + ms;
    this.pad.shake(strength, strength * 0.7, ms);
  }

  /** The road under the wheels, felt faintly. Call every frame; a knock drowns it out. */
  purr(strength: number): void {
    const now = performance.now();
    if (!this.vibration || this.device !== 'pad' || strength < 0.03 || now < this.rumbling) return;
    this.rumbling = now + 90;
    this.pad.shake(strength * 0.25, strength, 120);
  }

  dispose(): void {
    this.abort.abort();
  }
}
