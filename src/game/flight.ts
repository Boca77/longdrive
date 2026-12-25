/** Flying about as a ghost: through walls and trees, but never through the ground. */
import type { PerspectiveCamera } from 'three';
import { clamp, damp } from '../core/math';
import { MAP } from '../world/nature';
import type { Plan } from '../ui/chart';
import type { PadButton, Reading } from './gamepad';

const KEYS: Record<string, readonly [forward: number, right: number, up: number]> = {
  KeyW: [1, 0, 0],
  KeyS: [-1, 0, 0],
  KeyA: [0, -1, 0],
  KeyD: [0, 1, 0],
  Space: [0, 0, 1],
  KeyE: [0, 0, 1],
  KeyQ: [0, 0, -1],
};
const TURNS: Record<string, readonly [yaw: number, pitch: number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, 1],
  ArrowDown: [0, -1],
};
/** Metres a second, and how much the shift key adds. */
const PACE = 38;
const RUSH = 4.5;
const CEILING = 900;
/** How far out over the sea and the mountains. */
const MARGIN = 260;

export class Flight {
  on = false;
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  pitch = 0;
  /** What the wheel makes of the speed. */
  pace = 1;
  /** Takes the wheel instead of the pace, where there is a better use for it. */
  onWheel: ((turn: number) => void) | null = null;
  /** A click or a tap: where, from -1 to 1 across the picture and up it. */
  onTap: ((x: number, y: number, touch: boolean) => void) | null = null;
  /** Where the mouse is over the picture, or `null` with fingers and controllers. */
  pointer: { x: number; y: number } | null = null;
  /** Buttons on a controller that make it go faster. */
  rush: readonly PadButton[] = ['a', 'rb'];
  private vx = 0;
  private vy = 0;
  private vz = 0;
  private readonly held = new Set<string>();
  /** Under the left thumb. */
  private readonly thumb = { id: -1, x: 0, y: 0 };

  /** `height` is that of the ground under a height, or of the water over it. */
  constructor(
    private readonly height: (x: number, z: number, y: number) => number,
    private readonly area: Plan['area'] = MAP,
  ) {}

  begin(camera: PerspectiveCamera): void {
    const { x, y, z } = camera.position;
    const e = camera.matrixWorld.elements;
    // A camera looks along its own -z.
    this.yaw = Math.atan2(-e[10]!, -e[8]!);
    this.pitch = Math.asin(clamp(-e[9]!, -1, 1));
    Object.assign(this, { on: true, x, y, z, vx: 0, vy: 0, vz: 0, pace: 1 });
    this.held.clear();
  }

  end(): void {
    this.on = false;
    this.thumb.id = -1;
    this.held.clear();
  }

  /** `local` turns a distance on the screen into one on the page, which may lie on its side. */
  bind(canvas: HTMLElement, local: (dx: number, dy: number) => { x: number; y: number }): void {
    window.addEventListener('keydown', (e) => {
      if (!this.on || e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return;
      if (e.code in KEYS || e.code in TURNS || e.code.startsWith('Shift')) {
        e.preventDefault();
        this.held.add(e.code);
      }
    });
    window.addEventListener('keyup', (e) => this.held.delete(e.code));
    window.addEventListener('blur', () => this.held.clear());
    const last = new Map<number, { x: number; y: number }>();
    /** Presses that have not turned into a drag so far. */
    const still = new Map<number, { x: number; y: number; at: number }>();
    /** From the middle of the picture, as it lies on the page. */
    const from = (e: PointerEvent): { x: number; y: number } => {
      const r = canvas.getBoundingClientRect();
      return local(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
    };
    const share = (e: PointerEvent): { x: number; y: number } => {
      const { x, y } = from(e);
      return { x: (2 * x) / canvas.clientWidth, y: (-2 * y) / canvas.clientHeight };
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.on) return;
      canvas.setPointerCapture(e.pointerId);
      last.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (e.button === 0) still.set(e.pointerId, { x: e.clientX, y: e.clientY, at: e.timeStamp });
      if (e.pointerType === 'touch' && from(e).x < 0 && this.thumb.id < 0)
        Object.assign(this.thumb, { id: e.pointerId, x: 0, y: 0 });
    });
    canvas.addEventListener('pointermove', (e) => {
      this.pointer = e.pointerType === 'touch' ? null : share(e);
      const p = last.get(e.pointerId);
      if (!p || !this.on) return;
      const s = still.get(e.pointerId);
      if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) < 6) return;
      still.delete(e.pointerId);
      const d = local(e.clientX - p.x, e.clientY - p.y);
      if (e.pointerId === this.thumb.id) {
        // A stick wherever the thumb came down.
        this.thumb.x = clamp(d.x / 70, -1, 1);
        this.thumb.y = clamp(d.y / 70, -1, 1);
        return;
      }
      this.turn(d.x * 0.0038, -d.y * 0.0038);
      Object.assign(p, { x: e.clientX, y: e.clientY });
    });
    const drop = (e: PointerEvent): void => {
      last.delete(e.pointerId);
      if (e.pointerId === this.thumb.id) Object.assign(this.thumb, { id: -1, x: 0, y: 0 });
    };
    canvas.addEventListener('pointerup', (e) => {
      const s = still.get(e.pointerId);
      still.delete(e.pointerId);
      drop(e);
      if (!s || !this.on || e.timeStamp - s.at > 500) return;
      const at = share(e);
      this.onTap?.(at.x, at.y, e.pointerType === 'touch');
    });
    canvas.addEventListener('pointercancel', (e) => {
      still.delete(e.pointerId);
      drop(e);
    });
    canvas.addEventListener(
      'wheel',
      (e) => {
        if (!this.on) return;
        e.preventDefault();
        if (this.onWheel) return this.onWheel(clamp(e.deltaY / 100, -1, 1));
        this.pace = clamp(this.pace * Math.exp(clamp(-e.deltaY, -120, 120) * 0.0016), 0.15, 5);
      },
      { passive: false },
    );
  }

  private turn(yaw: number, pitch: number): void {
    this.yaw += yaw;
    this.pitch = clamp(this.pitch + pitch, -1.5, 1.5);
  }

  update(dt: number, pad: Reading | null): void {
    let [forward, right, up] = [-this.thumb.y, this.thumb.x, 0];
    let fast = false;
    for (const code of this.held) {
      const k = KEYS[code];
      if (k) [forward, right, up] = [forward + k[0], right + k[1], up + k[2]];
      const t = TURNS[code];
      if (t) this.turn(t[0] * dt * 1.7, t[1] * dt * 1.2);
      if (code.startsWith('Shift')) fast = true;
    }
    if (pad) {
      forward -= pad.left.y;
      right += pad.left.x;
      up += pad.throttle - pad.brake;
      this.turn(pad.right.x * dt * 2.1, -pad.right.y * dt * 1.5);
      fast ||= this.rush.some((b) => pad.held.has(b));
    }
    const reach = Math.max(1, Math.hypot(forward, right, up));
    const over = this.y - this.height(this.x, this.z, this.y);
    // Quicker high up, where everything seems to go by slowly.
    const v = (PACE * this.pace * (fast ? RUSH : 1) * (1 + clamp(over, 0, 400) / 130)) / reach;
    const [cy, sy, cp, sp] = [
      Math.cos(this.yaw),
      Math.sin(this.yaw),
      Math.cos(this.pitch),
      Math.sin(this.pitch),
    ];
    this.vx = damp(this.vx, (forward * cy * cp - right * sy) * v, 6, dt);
    this.vz = damp(this.vz, (forward * sy * cp + right * cy) * v, 6, dt);
    this.vy = damp(this.vy, (forward * sp + up) * v, 6, dt);
    const { area } = this;
    this.x = clamp(this.x + this.vx * dt, area.x0 - MARGIN, area.x1 + MARGIN);
    this.z = clamp(this.z + this.vz * dt, area.z0 - MARGIN, area.z1 + MARGIN);
    const floor = this.height(this.x, this.z, this.y) + 1.1;
    this.y = clamp(this.y + this.vy * dt, floor, Math.max(CEILING, floor));
  }

  look(camera: PerspectiveCamera): void {
    camera.position.set(this.x, this.y, this.z);
    camera.up.set(0, 1, 0);
    const cp = Math.cos(this.pitch);
    camera.lookAt(
      this.x + Math.cos(this.yaw) * cp,
      this.y + Math.sin(this.pitch),
      this.z + Math.sin(this.yaw) * cp,
    );
    camera.fov = 58;
    camera.updateProjectionMatrix();
  }
}
