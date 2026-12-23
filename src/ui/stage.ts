/** Keeps the game in landscape on phones and tablets, turning the page itself when the screen won't turn. */

import { pickTurn, type Turn } from './turn';

export const isTouch = window.matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 0;

const screenAngle = (): number => {
  const legacy = (window as { orientation?: number }).orientation;
  return (screen.orientation as ScreenOrientation | undefined)?.angle ?? legacy ?? 0;
};

class Stage {
  turn: Turn = 0;
  private held = 90;

  /** Call once, before anything is measured. */
  start(): void {
    this.layout();
    window.addEventListener('resize', () => this.layout());
    document.addEventListener('fullscreenchange', () => {
      if (isTouch && document.fullscreenElement) void this.lock();
    });
  }

  /** How far the picture is from the device's natural upright position, in degrees. */
  get angle(): number {
    return screenAngle() + this.turn;
  }

  private layout(): void {
    const { innerWidth: w, innerHeight: h } = window;
    const sideways = isTouch && h > w;
    this.turn = sideways ? pickTurn(screenAngle(), this.held) : 0;
    if (!sideways) this.held = screenAngle();
    const { style, dataset } = document.body;
    dataset['turn'] = String(this.turn);
    style.setProperty('--long', `${h}px`);
    style.setProperty('--short', `${w}px`);
  }

  /** The device turns out to be held the other way up. */
  flip(): void {
    if (!this.turn) return;
    this.held = this.angle + 180;
    this.layout();
  }

  /** Full screen, where phones allow it. Must be called from a tap. */
  async fill(): Promise<void> {
    if (!isTouch || !document.fullscreenEnabled || document.fullscreenElement) return;
    try {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch {
      // Blocked by the page around us. The game plays fine in the space it has.
    }
  }

  private async lock(): Promise<void> {
    const o = screen.orientation as (ScreenOrientation & { lock?(to: string): Promise<void> }) | undefined;
    try {
      await o?.lock?.('landscape');
    } catch {
      // Not every browser can; then the page is turned instead.
    }
  }

  /** Turns a movement on the screen into one on the page. */
  local(dx: number, dy: number): { x: number; y: number } {
    if (this.turn === 90) return { x: dy, y: -dx };
    if (this.turn === -90) return { x: -dy, y: dx };
    return { x: dx, y: dy };
  }
}

export const stage = new Stage();
