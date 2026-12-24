/** The builder's bench: shapes along the bottom, measures at the side, and what else there is to do. */
import type { Measure, StudioState, Tool } from '../game/studio';
import { COAT_HEX } from '../render/works';
import { clamp } from '../core/math';
import {
  type Kind,
  KINDS,
  MOST_PIECES,
  newPiece,
  PIECE_KINDS,
  type PieceKind,
  shapeOf,
} from '../world/works';
import type { Device } from '../game/input';
import { LABELS as l } from '../game/gamepad';

export interface StudioEvents {
  pick(tool: Tool): void;
  measure(what: Measure, value: number): void;
  paint(coat: number): void;
  turn(degrees: number): void;
  speed(value: number): void;
  place(): void;
  move(): void;
  copy(): void;
  remove(): void;
  undo(): void;
  clear(): void;
  tryOut(): void;
  done(): void;
}

const COAT_NAMES = ['Red', 'Yellow', 'Teal', 'Blue', 'Plum'];
const MEASURES: Record<Measure, string> = { long: 'Length', wide: 'Width', high: 'Height', raise: 'Raise' };
const ABOUT: Record<PieceKind, string> = {
  ramp: 'Straight up, and off the end',
  kicker: 'Short and curved, for a high hop',
  table: 'Up, across and down again',
  landing: 'A slope to come down on',
  deck: 'A flat bridge on legs',
  waves: 'One bump after another',
  bank: 'A curve’s outer edge, to lean on',
  hoop: 'To fly through, for points',
};

const el = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

/** What a shape looks like from the side, drawn from the shape itself. */
function outline(kind: PieceKind): string {
  if (kind === 'hoop')
    return '<ellipse cx="24" cy="12" rx="6" ry="9.5" fill="none" stroke="currentColor" stroke-width="3"/>';
  const p = newPiece(kind);
  // Banks are looked at along the road.
  const across = kind === 'bank';
  const at = (t: number): number =>
    across ? shapeOf(p, p.long / 2, (t - 0.5) * p.wide) : shapeOf(p, p.long * t, 0);
  const tall = { waves: 9, deck: 11 }[kind as string] ?? 17;
  const line = Array.from({ length: 33 }, (_, i) => {
    const t = i / 32;
    return `${(4 + 40 * t).toFixed(1)} ${(21 - (at(t) / p.high) * tall).toFixed(1)}`;
  });
  if (kind === 'deck')
    return '<path d="M4 9h40v4H4z"/><path d="M9 13v9M24 13v9M39 13v9" stroke="currentColor" stroke-width="2.4"/>';
  return `<path d="M4 22L${line.join('L')}L44 22z"/>`;
}

export class StudioPanel {
  private readonly tools = new Map<Tool, HTMLButtonElement>();
  private readonly sliders = new Map<
    Measure,
    { row: HTMLElement; input: HTMLInputElement; out: HTMLElement }
  >();
  private readonly coats: HTMLButtonElement[] = [];
  private readonly acts = new Map<string, HTMLButtonElement>();
  private readonly speed: { row: HTMLElement; input: HTMLInputElement; out: HTMLElement };
  private device: Device = 'keys';
  /** Asked once before everything goes. */
  private sure = 0;

  constructor(
    events: StudioEvents,
    private readonly units: { span(metres: number): string; pace(speed: number): string },
  ) {
    const tool = (id: Tool, name: string, icon: string, about: string): void => {
      const b = this.button(name, () => events.pick(id));
      b.innerHTML = `<svg viewBox="0 0 48 24" aria-hidden="true" fill="currentColor">${icon}</svg>`;
      b.append(Object.assign(document.createElement('span'), { textContent: name }));
      b.title = about;
      this.tools.set(id, b);
      el('studio-tools').append(b);
    };
    tool(
      'change',
      'Change',
      '<path d="M18 2l15 13-7 .8 4 6.2-3 1.6-3.8-6.4L18 22z"/>',
      'Pick out something you built',
    );
    for (const kind of PIECE_KINDS) tool(kind, KINDS[kind].name, outline(kind), ABOUT[kind]);

    for (const what of Object.keys(MEASURES) as Measure[]) {
      const s = this.slider(MEASURES[what], `studio-${what}`, (v) => events.measure(what, v));
      s.input.step = '0.1';
      this.sliders.set(what, s);
    }
    this.speed = this.slider('Jump at', 'studio-speed', (v) => events.speed(v));
    Object.assign(this.speed.input, { min: '8', max: '85', step: '0.5' });

    COAT_HEX.forEach((hex, i) => {
      const b = this.button('', () => events.paint(i));
      b.setAttribute('aria-label', COAT_NAMES[i]!);
      b.style.setProperty('--paint', `#${hex.toString(16).padStart(6, '0')}`);
      this.coats.push(b);
      el('studio-coats').append(b);
    });

    const act = (id: string, name: string, does: () => void, label = name): void => {
      const b = this.button(name, does);
      b.id = `studio-${id}`;
      b.setAttribute('aria-label', label);
      this.acts.set(id, b);
      el('studio-acts').append(b);
    };
    act('left', '↺', () => events.turn(-15), 'Turn left');
    act('right', '↻', () => events.turn(15), 'Turn right');
    act('place', 'Put it here', () => events.place());
    act('move', 'Move', () => events.move());
    act('copy', 'Copy', () => events.copy());
    act('remove', 'Remove', () => events.remove());
    this.acts.get('place')!.classList.add('primary');

    el('studio-undo').addEventListener('click', () => events.undo());
    el('studio-try').addEventListener('click', () => events.tryOut());
    el('studio-done').addEventListener('click', () => events.done());
    el('studio-clear').addEventListener('click', () => {
      if (performance.now() < this.sure) {
        this.sure = 0;
        events.clear();
      } else {
        this.sure = performance.now() + 3500;
        el('studio-clear').textContent = 'Really all?';
        window.setTimeout(() => (el('studio-clear').textContent = 'Clear all'), 3500);
      }
    });
    // Keys go to flying again as soon as the mouse is done with something.
    el('studio').addEventListener('pointerup', () => {
      const at = document.activeElement;
      if (at instanceof HTMLElement) window.setTimeout(() => at.blur());
    });
  }

  private button(name: string, does: () => void): HTMLButtonElement {
    const b = Object.assign(document.createElement('button'), { type: 'button' as const, textContent: name });
    b.addEventListener('click', does);
    return b;
  }

  private slider(
    name: string,
    id: string,
    moved: (value: number) => void,
  ): { row: HTMLElement; input: HTMLInputElement; out: HTMLElement } {
    const row = document.createElement('label');
    const input = Object.assign(document.createElement('input'), { type: 'range', id });
    const out = document.createElement('output');
    input.addEventListener('input', () => moved(input.valueAsNumber));
    row.append(Object.assign(document.createElement('span'), { textContent: name }), input, out);
    el('studio-sizes').append(row);
    return { row, input, out };
  }

  setDevice(device: Device): void {
    this.device = device;
    el('studio').dataset['device'] = device;
  }

  /** The next shape along, for a controller. */
  static next(tool: Tool, by: number): Tool {
    const all: Tool[] = ['change', ...PIECE_KINDS];
    return all[(all.indexOf(tool) + by + all.length) % all.length]!;
  }

  private help(s: StudioState): string {
    const { device } = this;
    const changing = s.tool === 'change';
    if (device === 'pad')
      return changing
        ? `Sticks to fly and look, ${l.a} to pick out, ${l.x} to take away, ${l.left} ${l.right} for shapes`
        : `Sticks to fly and look, ${l.a} to put it there, ${l.lb} ${l.rb} to turn it, ${l.left} ${l.right} for shapes`;
    if (device === 'touch')
      return changing
        ? 'Tap something you built'
        : 'Tap the ground to build. Left thumb flies, right thumb looks around';
    return changing
      ? 'Click something you built. W A S D to fly, drag to look'
      : 'Click to build, wheel to turn it. W A S D to fly, drag to look, Space up, Q down';
  }

  show(s: StudioState): void {
    el('studio-help').textContent = this.help(s);
    el('studio-count').textContent = `${s.count} of ${MOST_PIECES}`;
    el<HTMLButtonElement>('studio-undo').disabled = !s.undoable;
    el<HTMLButtonElement>('studio-clear').disabled = el<HTMLButtonElement>('studio-try').disabled = !s.count;
    for (const [id, b] of this.tools) b.setAttribute('aria-pressed', String(id === s.tool));
    this.tools.get(s.tool)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const { piece } = s;
    const panel = el('studio-panel');
    panel.hidden = !piece;
    if (!piece) return;
    const kind: Kind = KINDS[piece.kind];
    el('studio-name').textContent = s.moving ? `Moving the ${kind.name.toLowerCase()}` : kind.name;
    for (const [what, { row, input, out }] of this.sliders) {
      const limits = s.limits[what];
      row.hidden = !limits;
      if (!limits) continue;
      const value = what === 'raise' ? s.raise : piece[what];
      input.min = String(limits[0]);
      input.max = String(limits[1]);
      if (document.activeElement !== input || Math.abs(input.valueAsNumber - value) > 0.06)
        input.value = String(clamp(value, limits[0], limits[1]));
      out.textContent = value < 10 ? this.fine(value) : this.units.span(value);
    }
    this.speed.row.hidden = !['ramp', 'kicker', 'deck'].includes(piece.kind);
    if (document.activeElement !== this.speed.input) this.speed.input.value = String(s.speed);
    this.speed.out.textContent = this.units.pace(s.speed);
    this.coats.forEach((b, i) => b.setAttribute('aria-pressed', String(i === piece.coat)));
    this.acts.get('place')!.hidden = s.chosen;
    for (const id of ['move', 'copy', 'remove']) this.acts.get(id)!.hidden = !s.chosen;
  }

  /** Small measures to a tenth, where that is still metres. */
  private fine(value: number): string {
    const whole = this.units.span(value);
    return whole.endsWith(' m') ? `${value.toFixed(1)} m` : whole;
  }
}
