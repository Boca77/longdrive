/** Makes sense of whatever controllers are plugged in. */
import { clamp } from '../core/math';

/** Buttons by position, named after an Xbox controller, in the browser's standard order. */
const ORDER = [
  'a',
  'b',
  'x',
  'y',
  'lb',
  'rb',
  'lt',
  'rt',
  'view',
  'menu',
  'l3',
  'r3',
  'up',
  'down',
  'left',
  'right',
] as const;
export type PadButton = (typeof ORDER)[number];

export interface Reading {
  /** Left and right sticks from -1 to 1, dead zones taken out; y is down. */
  left: { x: number; y: number };
  right: { x: number; y: number };
  throttle: number;
  brake: number;
  held: Set<PadButton>;
}

/** The parts of a browser gamepad that matter here. */
export interface RawPad {
  readonly mapping: string;
  readonly axes: readonly number[];
  readonly buttons: readonly { readonly pressed: boolean; readonly value: number }[];
}

const DEAD = 0.13;

/** Dead zone on the stick as a whole, so diagonals and slow turns stay smooth. */
function stick(x = 0, y = 0): { x: number; y: number } {
  const r = Math.hypot(x, y);
  if (!(r > DEAD)) return { x: 0, y: 0 };
  const k = Math.min(1, (r - DEAD) / (0.97 - DEAD)) / r;
  return { x: x * k, y: y * k };
}

const trigger = (v: number): number => (v > 0.04 ? clamp((v - 0.04) / 0.92, 0, 1) : 0);

/** Order of the first eleven buttons on Linux when the browser does not translate them. */
const LINUX: readonly PadButton[] = ['a', 'b', 'x', 'y', 'lb', 'rb', 'view', 'menu', 'menu', 'l3', 'r3'];

export function read(pad: RawPad): Reading {
  const { axes, buttons } = pad;
  const held = new Set<PadButton>();
  if (pad.mapping !== 'standard' && axes.length >= 8) {
    // Untranslated: triggers and the D-pad are axes, and triggers rest at -1. They read 0 until touched.
    LINUX.forEach((name, i) => buttons[i]?.pressed && held.add(name));
    const pull = (v = 0): number => (v === 0 ? 0 : trigger((v + 1) / 2));
    const [x = 0, y = 0] = [axes[6], axes[7]];
    if (x < -0.5) held.add('left');
    if (x > 0.5) held.add('right');
    if (y < -0.5) held.add('up');
    if (y > 0.5) held.add('down');
    return {
      left: stick(axes[0], axes[1]),
      right: stick(axes[3], axes[4]),
      throttle: pull(axes[5]),
      brake: pull(axes[2]),
      held,
    };
  }
  ORDER.forEach((name, i) => buttons[i]?.pressed && held.add(name));
  return {
    left: stick(axes[0], axes[1]),
    right: stick(axes[2], axes[3]),
    throttle: trigger(buttons[7]?.value ?? 0),
    brake: trigger(buttons[6]?.value ?? 0),
    held,
  };
}

/** Whether somebody is actually using it, rather than a stick drifting or a trigger being brushed. */
export const isBusy = (r: Reading): boolean =>
  r.held.size > 0 ||
  r.throttle > 0.2 ||
  r.brake > 0.2 ||
  Math.hypot(r.left.x, r.left.y) > 0.4 ||
  Math.hypot(r.right.x, r.right.y) > 0.4;

/** What the game calls the buttons: always as on an Xbox controller, whatever is plugged in. */
export const LABELS: Readonly<Record<PadButton, string>> = {
  a: 'A',
  b: 'B',
  x: 'X',
  y: 'Y',
  lb: 'LB',
  rb: 'RB',
  lt: 'LT',
  rt: 'RT',
  view: 'View',
  menu: 'Menu',
  l3: 'LS',
  r3: 'RS',
  up: 'D-pad up',
  down: 'D-pad down',
  left: 'D-pad left',
  right: 'D-pad right',
};

const REPEAT_AFTER = 380;
const REPEAT_EVERY = 120;
const NAV = ['up', 'down', 'left', 'right'] as const;

/** Follows the controller in use, and turns its state into presses. */
export class Controller {
  id = '';
  now: Reading | null = null;
  private index = -1;
  /** Buttons still down from before a screen changed. They count again once let go. */
  private readonly stale = new Set<PadButton>();
  private readonly down = new Set<PadButton>();
  private steering = false;
  /** Milliseconds, counting long frames short so that a stutter never repeats a press. */
  private clock = 0;
  private readonly due = new Map<PadButton, number>();

  private list(): Gamepad[] {
    try {
      return navigator.getGamepads().filter((p): p is Gamepad => !!p?.connected);
    } catch {
      // Blocked by permissions policy in some embeds.
      return [];
    }
  }

  private get pad(): Gamepad | undefined {
    return this.list().find((p) => p.index === this.index);
  }

  /** Reads every pad and settles on the one being used. Returns whether it is. */
  poll(): boolean {
    const pads = this.list();
    let current: Gamepad | undefined;
    let busy = false;
    for (const p of pads) {
      const using = isBusy(read(p));
      if (p.index === this.index) {
        current = p;
        busy = using;
      } else if (using && !busy) {
        current = p;
        busy = true;
      }
      if (busy) break;
    }
    current ??= pads[0];
    this.index = current?.index ?? -1;
    this.id = current?.id ?? '';
    this.now = current ? read(current) : null;
    for (const b of this.stale) {
      if (this.now?.held.has(b)) this.now.held.delete(b);
      else this.stale.delete(b);
    }
    return busy;
  }

  /** Buttons that went down since last time. In menus the stick works as a D-pad, and directions repeat. */
  presses(menu: boolean, ms: number): PadButton[] {
    const time = (this.clock += Math.min(ms, 50));
    const out: PadButton[] = [];
    const held = new Set(this.now?.held);
    const { x, y } = this.now?.left ?? { x: 0, y: 0 };
    const pushed = Math.max(Math.abs(x), Math.abs(y)) > 0.55;
    if (!pushed) this.steering = false;
    if (menu && pushed && !this.steering) {
      held.add(Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down');
    }
    for (const b of held) {
      if (!this.down.has(b)) {
        out.push(b);
        this.due.set(b, time + REPEAT_AFTER);
      } else if (menu && (NAV as readonly PadButton[]).includes(b) && time >= this.due.get(b)!) {
        out.push(b);
        this.due.set(b, time + REPEAT_EVERY);
      }
    }
    this.down.clear();
    for (const b of held) this.down.add(b);
    return out;
  }

  /** Ignores whatever is held until it is let go. */
  forget(): void {
    for (const b of this.now?.held ?? []) this.stale.add(b);
    this.steering = true;
  }

  shake(strong: number, weak: number, ms: number): void {
    const { pad } = this;
    void pad?.vibrationActuator
      ?.playEffect('dual-rumble', {
        duration: ms,
        strongMagnitude: clamp(strong, 0, 1),
        weakMagnitude: clamp(weak, 0, 1),
      })
      .catch(() => undefined);
  }
}
