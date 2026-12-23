import { clamp, damp } from '../core/math';
import type { CarInput } from '../vehicle/car';

export type Action = 'camera' | 'reset' | 'pause' | 'photo' | 'map' | 'mute' | 'confirm';

const DRIVE_KEYS: Record<string, 'up' | 'down' | 'left' | 'right' | 'hand' | 'behind'> = {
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
};

const ACTION_KEYS: Record<string, Action> = {
  KeyC: 'camera',
  KeyR: 'reset',
  Escape: 'pause',
  KeyP: 'photo',
  KeyM: 'map',
  KeyN: 'mute',
};

/** Standard gamepad mapping: button index to action. */
const PAD_ACTIONS: readonly (readonly [number, Action])[] = [
  [3, 'camera'],
  [2, 'reset'],
  [9, 'pause'],
  [8, 'photo'],
  [0, 'confirm'],
];

const isField = (t: EventTarget | null): boolean =>
  t instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName);

/** Merges keyboard, gamepad and touch into one smoothed set of driving controls. */
export class Input {
  readonly state: CarInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  /** Look behind while held. */
  behind = false;
  /** Set by the touch controls. */
  readonly touch = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  /** Steering from turning the phone, used while no other control steers. */
  tilt = 0;
  onAction: (action: Action) => void = () => undefined;
  /** Whether driving keys should be captured (and kept from scrolling the page). */
  active = false;
  private readonly held = new Set<string>();
  private padButtons: boolean[] = [];
  private readonly abort = new AbortController();

  constructor() {
    const { signal } = this.abort;
    window.addEventListener('keydown', (e) => this.keydown(e), { signal });
    window.addEventListener('keyup', (e) => this.held.delete(e.code), { signal });
    window.addEventListener('blur', () => this.release(), { signal });
  }

  private keydown(e: KeyboardEvent): void {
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
    Object.assign(this.touch, { throttle: 0, brake: 0, steer: 0, handbrake: false });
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

    const pad = this.pad();
    if (pad) {
      const axis = pad.axes[0] ?? 0;
      const dead = 0.12;
      if (Math.abs(axis) > dead) {
        const v = (Math.abs(axis) - dead) / (1 - dead);
        steer = Math.sign(axis) * v ** 1.35;
        analog = true;
      }
      throttle = Math.max(throttle, pad.buttons[7]?.value ?? 0);
      brake = Math.max(brake, pad.buttons[6]?.value ?? 0);
      handbrake ||= pad.buttons[1]?.pressed ?? false;
      this.behind ||= pad.buttons[11]?.pressed ?? false;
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

  /** Reads pad buttons that trigger actions. Runs in every mode, including menus. */
  pollActions(): void {
    const pad = this.pad();
    if (!pad) return;
    for (const [i, action] of PAD_ACTIONS) {
      const down = pad.buttons[i]?.pressed ?? false;
      if (down && !this.padButtons[i]) this.onAction(action);
      this.padButtons[i] = down;
    }
  }

  /** Right stick, for the photo camera. */
  padLook(): { x: number; y: number } {
    const pad = this.pad();
    const f = (v: number | undefined): number => (v !== undefined && Math.abs(v) > 0.15 ? v : 0);
    return { x: f(pad?.axes[2]), y: f(pad?.axes[3]) };
  }

  rumble(strength: number, ms: number): void {
    const pad = this.pad();
    void pad?.vibrationActuator
      ?.playEffect('dual-rumble', {
        duration: ms,
        strongMagnitude: clamp(strength, 0, 1),
        weakMagnitude: clamp(strength * 0.7, 0, 1),
      })
      .catch(() => undefined);
  }

  private pad(): Gamepad | null {
    try {
      return navigator.getGamepads().find((p) => p?.connected && p.mapping === 'standard') ?? null;
    } catch {
      // Blocked by permissions policy in some embeds.
      return null;
    }
  }

  dispose(): void {
    this.abort.abort();
  }
}
