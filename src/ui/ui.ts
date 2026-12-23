import type { Input } from '../game/input';
import { PAINTS, type Settings } from '../game/settings';
import { clamp } from '../core/math';
import { isTouch, stage } from './stage';

export type Mode = 'loading' | 'title' | 'drive' | 'pause' | 'photo' | 'failure';

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}

export interface UiEvents {
  start(): void;
  resume(): void;
  pause(): void;
  photo(): void;
  savePhoto(): void;
  photoBlur(amount: number): void;
  reset(): void;
  title(): void;
  camera(): void;
  settings(): void;
}

/** All DOM. The game talks to this; this never reaches into the game. */
export class Ui {
  private readonly sections = {
    loading: el('loading'),
    title: el('title'),
    hud: el('hud'),
    touch: el('touch'),
    pause: el('pause'),
    photo: el('photo'),
    failure: el('failure'),
  };
  private readonly speed = el('speed');
  private readonly unit = el('unit');
  private readonly gear = el('gear');
  private readonly revs = el('revs');
  private readonly needle = el('revs').firstElementChild as HTMLElement;
  private readonly hintBox = el('hint');
  readonly map = el<HTMLCanvasElement>('map');
  private hintTimer = 0;
  private lastSpeed = -1;
  private lastGear = '';
  private readonly level = el('tilt').firstElementChild as HTMLElement;
  private lastLean = NaN;

  constructor(
    private readonly settings: Settings,
    private readonly events: UiEvents,
    input: Input,
  ) {
    document.body.classList.toggle('touch', isTouch);
    this.buildTitle();
    this.buildPause();
    this.buildPhoto();
    if (isTouch) this.bindTouch(input);
    el('btn-pause').addEventListener('click', () => events.pause());
    el('btn-camera').addEventListener('click', () => events.camera());
    this.refresh();
  }

  static fail(title: string, text: string): void {
    const box = document.getElementById('failure');
    if (!box) return;
    el('failure-title').textContent = title;
    el('failure-text').textContent = text;
    for (const s of document.querySelectorAll<HTMLElement>('#ui > section')) s.hidden = s !== box;
    el('ui').dataset['mode'] = 'failure';
    el('retry').onclick = () => location.reload();
    el('retry').focus();
  }

  static progress(fraction: number, text: string): void {
    const bar = document.querySelector<HTMLElement>('.road');
    if (!bar) return;
    const pct = Math.round(clamp(fraction, 0, 1) * 100);
    bar.style.setProperty('--done', `${pct}%`);
    bar.setAttribute('aria-valuenow', String(pct));
    const label = el('loading-text');
    if (label.textContent !== text) label.textContent = text;
  }

  private buildTitle(): void {
    const paints = el('paints');
    for (const p of PAINTS) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'paint';
      input.value = p.id;
      input.id = `paint-${p.id}`;
      input.setAttribute('aria-label', p.name);
      const chip = document.createElement('span');
      chip.style.setProperty('--paint', `#${p.hex.toString(16).padStart(6, '0')}`);
      label.title = p.name;
      label.append(input, chip);
      paints.append(label);
    }
    const form = el<HTMLFormElement>('start');
    form.addEventListener('change', () => {
      const data = new FormData(form);
      this.settings.paint = data.get('paint') as Settings['paint'];
      this.settings.spawn = data.get('spawn') as Settings['spawn'];
      this.events.settings();
    });
    // A plain click, because sandboxed embeds may block form submission. Submit still covers Enter.
    el('drive').addEventListener('click', () => this.events.start());
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.events.start();
    });
  }

  private buildPause(): void {
    el('resume').addEventListener('click', () => this.events.resume());
    el('open-photo').addEventListener('click', () => this.events.photo());
    el('reset').addEventListener('click', () => this.events.reset());
    el('to-title').addEventListener('click', () => this.events.title());
    const full = el('fullscreen');
    full.hidden = !document.fullscreenEnabled;
    full.addEventListener('click', () => {
      const done = document.fullscreenElement
        ? document.exitFullscreen()
        : document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      done.catch(() => this.hint('Full screen is blocked here'));
    });
    document.addEventListener('fullscreenchange', () => {
      full.textContent = document.fullscreenElement ? 'Leave full screen' : 'Full screen';
    });

    const form = el<HTMLFormElement>('settings');
    form.addEventListener('submit', (e) => e.preventDefault());
    form.addEventListener('input', (e) => {
      const s = this.settings;
      s.quality = el<HTMLSelectElement>('set-quality').value as Settings['quality'];
      s.units = el<HTMLSelectElement>('set-units').value as Settings['units'];
      s.traffic = el<HTMLSelectElement>('set-traffic').value as Settings['traffic'];
      s.steering = el<HTMLSelectElement>('set-steering').value as Settings['steering'];
      s.tiltResponse = Number(el<HTMLInputElement>('set-response').value) / 100;
      const volume = el<HTMLInputElement>('set-volume');
      if (e.target === volume) {
        s.volume = Number(volume.value) / 100;
        s.muted = s.volume === 0;
      }
      s.map = el<HTMLInputElement>('set-map').checked;
      s.blur = el<HTMLInputElement>('set-blur').checked;
      s.calm = el<HTMLInputElement>('set-calm').checked;
      this.events.settings();
      this.refresh();
    });

    // Keep Tab inside the open dialog.
    this.sections.pause.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const all = [...this.sections.pause.querySelectorAll<HTMLElement>('button, select, input')].filter(
        (n) => n.offsetParent !== null,
      );
      const first = all[0];
      const last = all[all.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    });
  }

  private buildPhoto(): void {
    const blur = el<HTMLInputElement>('photo-blur');
    blur.addEventListener('input', () => this.events.photoBlur(Number(blur.value) / 100));
    const save = el('photo-save');
    // Sandboxed embeds block downloads, so do not offer one there.
    save.hidden = window.self !== window.top;
    save.addEventListener('click', () => this.events.savePhoto());
    el('photo-done').addEventListener('click', () => this.events.resume());
  }

  private bindTouch(input: Input): void {
    const wheel = el('wheel');
    const knob = wheel.firstElementChild as HTMLElement;
    let id = -1;
    const steer = (e: PointerEvent): void => {
      const r = wheel.getBoundingClientRect();
      const reach = wheel.offsetWidth / 2 - 44;
      const from = stage.local(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
      const x = clamp(from.x, -reach, reach);
      knob.style.setProperty('--x', `${x}px`);
      const v = x / reach;
      input.touch.steer = Math.sign(v) * Math.abs(v) ** 1.3;
    };
    wheel.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      id = e.pointerId;
      wheel.setPointerCapture(id);
      steer(e);
    });
    wheel.addEventListener('pointermove', (e) => {
      if (e.pointerId === id) steer(e);
    });
    const release = (e: PointerEvent): void => {
      if (e.pointerId !== id) return;
      id = -1;
      input.touch.steer = 0;
      knob.style.setProperty('--x', '0px');
    };
    wheel.addEventListener('pointerup', release);
    wheel.addEventListener('pointercancel', release);

    const pedal = (name: string, set: (down: boolean) => void): void => {
      const b = el(name);
      const off = (): void => {
        b.classList.remove('on');
        set(false);
      };
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        b.setPointerCapture(e.pointerId);
        b.classList.add('on');
        set(true);
      });
      b.addEventListener('pointerup', off);
      b.addEventListener('pointercancel', off);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    };
    pedal('t-gas', (d) => (input.touch.throttle = d ? 1 : 0));
    pedal('t-brake', (d) => (input.touch.brake = d ? 1 : 0));
    pedal('t-hand', (d) => (input.touch.handbrake = d));
  }

  /** Writes current settings into every control. */
  refresh(): void {
    const s = this.settings;
    el<HTMLInputElement>(`spawn-${s.spawn}`).checked = true;
    el<HTMLInputElement>(`paint-${s.paint}`).checked = true;
    el<HTMLSelectElement>('set-quality').value = s.quality;
    el<HTMLSelectElement>('set-units').value = s.units;
    el<HTMLSelectElement>('set-traffic').value = s.traffic;
    el<HTMLSelectElement>('set-steering').value = s.steering;
    el<HTMLInputElement>('set-response').value = String(Math.round(s.tiltResponse * 100));
    el('row-response').hidden = s.steering !== 'tilt';
    el<HTMLInputElement>('set-volume').value = String(s.muted ? 0 : Math.round(s.volume * 100));
    el<HTMLInputElement>('set-map').checked = s.map;
    el<HTMLInputElement>('set-blur').checked = s.blur;
    el<HTMLInputElement>('set-calm').checked = s.calm;
    this.unit.textContent = s.units === 'kmh' ? 'km/h' : 'mph';
    this.map.hidden = !s.map;
  }

  show(mode: Mode): void {
    const s = this.sections;
    el('ui').dataset['mode'] = mode;
    s.title.hidden = mode !== 'title';
    s.hud.hidden = mode !== 'drive';
    s.touch.hidden = mode !== 'drive' || !isTouch;
    s.pause.hidden = mode !== 'pause';
    s.photo.hidden = mode !== 'photo';
    if (mode !== 'loading' && !s.loading.hidden && !s.loading.classList.contains('done')) {
      s.loading.classList.add('done');
      window.setTimeout(() => (s.loading.hidden = true), 700);
    }
    // Focus lands on the main button for keyboard users, without drawing a ring at everyone else.
    const quiet = { preventScroll: true, focusVisible: false } as FocusOptions;
    if (mode === 'title') el('drive').focus(quiet);
    else if (mode === 'pause') {
      s.pause.scrollTop = 0;
      el('resume').focus(quiet);
    } else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  dash(speed: number, gear: string, revs: number): void {
    const v = Math.round(speed * (this.settings.units === 'kmh' ? 3.6 : 2.23694));
    if (v !== this.lastSpeed) {
      this.lastSpeed = v;
      this.speed.textContent = String(v);
    }
    if (gear !== this.lastGear) {
      this.lastGear = gear;
      this.gear.textContent = gear;
    }
    this.needle.style.transform = `scaleX(${clamp(revs, 0, 1).toFixed(3)})`;
    this.revs.classList.toggle('hot', revs > 0.9);
  }

  /** Swaps the steering knob for pedals under both thumbs. */
  setTilting(on: boolean): void {
    document.body.classList.toggle('tilting', on);
  }

  /** Shows how far the wheel is turned while steering by tilt. */
  showSteer(steer: number): void {
    const v = Math.round(steer * 100);
    if (v === this.lastLean) return;
    this.lastLean = v;
    this.level.style.setProperty('--at', String(v / 100));
  }

  hint(text: string, seconds = 3.2): void {
    window.clearTimeout(this.hintTimer);
    this.hintBox.textContent = text;
    this.hintBox.classList.add('show');
    this.hintTimer = window.setTimeout(() => this.hintBox.classList.remove('show'), seconds * 1000);
  }
}
