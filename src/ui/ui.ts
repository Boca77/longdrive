import type { Device, Input } from '../game/input';
import { LABELS as l, type PadButton } from '../game/gamepad';
import { PAINTS, type Settings, type TimeOfDay, type Weather } from '../game/settings';
import { CAR_IDS, CARS, type Rating, RATINGS, ratings } from '../vehicle/specs';
import { clamp } from '../core/math';
import { isTouch, stage } from './stage';

export type Mode = 'loading' | 'title' | 'drive' | 'pause' | 'photo' | 'failure';

function el<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing element #${id}`);
  return node as T;
}

const TIME_NAMES: Record<TimeOfDay, string> = {
  morning: 'Morning',
  midday: 'Midday',
  afternoon: 'Afternoon',
  sunset: 'Sunset',
  night: 'Night',
};

const WEATHER_NAMES: Record<Weather, string> = {
  clear: 'Clear',
  cloudy: 'Cloudy',
  fog: 'Fog',
  rain: 'Rain',
  storm: 'Thunderstorm',
  snow: 'Snow',
};

/** How the title line begins. */
const OUTLOOK: Record<Weather, string> = {
  clear: 'Sun’s out',
  cloudy: 'Clouds are in',
  fog: 'Fog’s down',
  rain: 'Wipers on',
  storm: 'Thunder’s about',
  snow: 'Snow’s down',
};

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
  cruise(): void;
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
  private readonly noticeBox = el('notice');
  private noticeTimer = 0;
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
    this.buildCruise(input);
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

  private buildCruise(input: Input): void {
    el('cruise-set').addEventListener('click', () => {
      this.events.cruise();
      // Leave the space bar to the handbrake.
      el('cruise-set').blur();
    });
    for (const [name, way] of [
      ['cruise-less', -1],
      ['cruise-more', 1],
    ] as const) {
      const b = el(name);
      const off = (): void => void (input.touch.cruise = 0);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        b.setPointerCapture(e.pointerId);
        input.touch.cruise = way;
      });
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
        b.addEventListener(type, off);
      b.addEventListener('contextmenu', (e) => e.preventDefault());
    }
  }

  private lastCruise: number | null = null;

  /** Shows the speed the cruise control holds, in m/s, or that it is off. */
  showCruise(speed: number | null): void {
    const v = speed === null ? null : Math.round(speed * this.perUnit);
    if (v === this.lastCruise) return;
    this.lastCruise = v;
    el('cruise').classList.toggle('on', v !== null);
    el('cruise-set').setAttribute('aria-pressed', String(v !== null));
    el('cruise-set').textContent = v === null ? 'Cruise' : `Cruise ${v}`;
  }

  private get perUnit(): number {
    return this.settings.units === 'kmh' ? 3.6 : 2.23694;
  }

  private buildTitle(): void {
    for (const [ids, names] of [
      [['pick-time', 'set-time'], TIME_NAMES],
      [['pick-weather', 'set-weather'], WEATHER_NAMES],
    ] as const) {
      for (const id of ids) {
        el(id).append(...Object.entries(names).map(([value, name]) => new Option(name, value)));
      }
    }
    for (const id of CAR_IDS) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'car';
      input.value = id;
      input.id = `car-${id}`;
      const name = document.createElement('span');
      name.textContent = CARS[id].name;
      label.append(input, name);
      el('cars').append(label);
    }
    for (const key of Object.keys(RATINGS) as Rating[]) {
      const dt = document.createElement('dt');
      dt.textContent = RATINGS[key];
      const dd = document.createElement('dd');
      dd.id = `bar-${key}`;
      const bar = document.createElement('i');
      const words = document.createElement('span');
      dd.append(bar, words);
      el('card-bars').append(dt, dd);
    }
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
      this.settings.car = data.get('car') as Settings['car'];
      this.settings.paint = data.get('paint') as Settings['paint'];
      this.settings.spawn = data.get('spawn') as Settings['spawn'];
      this.settings.time = data.get('time') as TimeOfDay;
      this.settings.weather = data.get('weather') as Weather;
      this.events.settings();
      this.showCar();
    });
    // A plain click, because sandboxed embeds may block form submission. Submit still covers Enter.
    el('drive').addEventListener('click', () => this.events.start());
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.events.start();
    });
  }

  /** Fills in the card about the chosen car. */
  private showCar(): void {
    const { kind, name, spec, figures } = CARS[this.settings.car];
    const metric = this.settings.units === 'kmh';
    el('card-name').textContent = name;
    el('card-kind').textContent = kind;
    const scores = ratings(figures);
    for (const key of Object.keys(RATINGS) as Rating[]) {
      const bar = el(`bar-${key}`);
      const outOfTen = Math.max(1, Math.round(scores[key] * 10));
      (bar.firstElementChild as HTMLElement).style.setProperty('--fill', String(scores[key]));
      bar.lastElementChild!.textContent = `${outOfTen} out of 10`;
    }
    const top = metric ? `${figures.top} km/h` : `${Math.round(figures.top / 1.60934)} mph`;
    const sprint = `0–${metric ? 100 : 62} in ${figures.sprint.toFixed(1)} s`;
    const weight = metric ? `${spec.mass} kg` : `${Math.round(spec.mass * 2.20462)} lb`;
    const facts = [top, sprint, `${Math.round(spec.power / 735.5)} hp`, weight];
    el('card-facts').replaceChildren(
      ...facts.map((text) => Object.assign(document.createElement('span'), { textContent: text })),
    );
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
      s.time = el<HTMLSelectElement>('set-time').value as TimeOfDay;
      s.weather = el<HTMLSelectElement>('set-weather').value as Weather;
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
      s.vibration = el<HTMLInputElement>('set-vibration').checked;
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

  get canSave(): boolean {
    return !el('photo-save').hidden;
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
    el<HTMLInputElement>(`car-${s.car}`).checked = true;
    el<HTMLSelectElement>('pick-spawn').value = s.spawn;
    el<HTMLInputElement>(`paint-${s.paint}`).checked = true;
    el<HTMLSelectElement>('set-quality').value = s.quality;
    for (const id of ['pick-time', 'set-time']) el<HTMLSelectElement>(id).value = s.time;
    for (const id of ['pick-weather', 'set-weather']) el<HTMLSelectElement>(id).value = s.weather;
    const night = s.time === 'night' && s.weather === 'clear';
    el('lede').textContent = `${night ? 'Stars are out' : OUTLOOK[s.weather]}, tank’s full, nowhere to be.`;
    el<HTMLSelectElement>('set-units').value = s.units;
    el<HTMLSelectElement>('set-traffic').value = s.traffic;
    el<HTMLSelectElement>('set-steering').value = s.steering;
    el<HTMLInputElement>('set-response').value = String(Math.round(s.tiltResponse * 100));
    el('row-response').hidden = s.steering !== 'tilt';
    el<HTMLInputElement>('set-volume').value = String(s.muted ? 0 : Math.round(s.volume * 100));
    el<HTMLInputElement>('set-map').checked = s.map;
    el<HTMLInputElement>('set-blur').checked = s.blur;
    el<HTMLInputElement>('set-calm').checked = s.calm;
    el<HTMLInputElement>('set-vibration').checked = s.vibration;
    this.unit.textContent = s.units === 'kmh' ? 'km/h' : 'mph';
    this.map.hidden = !s.map;
    this.showCar();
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
    const v = Math.round(speed * this.perUnit);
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

  /** Shows the controls that go with whatever the driver is using. */
  setDevice(device: Device): void {
    document.body.classList.toggle('pad', device === 'pad');
    el('photo-help').textContent =
      device === 'pad'
        ? `Right stick to look around, ${l.lt} and ${l.rt} to zoom, left stick for height`
        : 'Drag to look around, scroll or pinch to zoom';
    if (device !== 'pad') return;
    const rows: [string, ...string[]][] = [
      ['Steer', 'Left stick'],
      ['Go, brake and reverse', l.rt, l.lt],
      ['Handbrake', l.a, l.rb],
      ['Look around', 'Right stick'],
      ['Look behind', l.lb],
      ['Cruise control', l.down],
      ['Cruise slower, faster', l.left, l.right],
      ['Change camera', l.y],
      ['Back to the road', l.x],
      ['Map', l.up],
      ['Photo mode', l.view],
    ];
    el('pad-keys').replaceChildren(
      ...rows.map(([what, ...keys]) => {
        const row = document.createElement('div');
        const dt = document.createElement('dt');
        const dd = document.createElement('dd');
        for (const k of keys) dt.append(Object.assign(document.createElement('kbd'), { textContent: k }));
        dd.textContent = what;
        row.append(dt, dd);
        return row;
      }),
    );
  }

  /** Moves around the open menu with a controller. */
  navigate(b: PadButton): void {
    const { title, pause } = this.sections;
    const menu = title.hidden ? pause : title;
    if (menu.hidden) return;
    const all = [...menu.querySelectorAll<HTMLElement>('button, select, input')].filter(
      (n) => n.offsetParent !== null,
    );
    const at = document.activeElement as HTMLElement | null;
    const focus = (n: HTMLElement): void => {
      n.focus({ preventScroll: true, focusVisible: true } as FocusOptions);
      n.scrollIntoView({ block: 'nearest' });
    };
    if (!at || !all.includes(at)) {
      focus(el(menu === title ? 'drive' : 'resume'));
      return;
    }
    const changed = (): void => {
      at.dispatchEvent(new Event('input', { bubbles: true }));
      at.dispatchEvent(new Event('change', { bubbles: true }));
    };
    if (b === 'a') {
      if (at instanceof HTMLSelectElement) {
        at.selectedIndex = (at.selectedIndex + 1) % at.length;
        changed();
      } else if (at instanceof HTMLInputElement && at.type === 'radio') this.events.start();
      else if (!(at instanceof HTMLInputElement && at.type === 'range')) at.click();
      return;
    }
    if (b !== 'up' && b !== 'down' && b !== 'left' && b !== 'right') return;
    const sign = b === 'right' || b === 'down' ? 1 : -1;
    const across = b === 'left' || b === 'right';
    // Lists side by side are walked along, and A goes through what is in them.
    if (across && at instanceof HTMLSelectElement && !at.closest('.picks')) {
      const i = clamp(at.selectedIndex + sign, 0, at.length - 1);
      if (i !== at.selectedIndex) {
        at.selectedIndex = i;
        changed();
      }
      return;
    }
    if (across && at instanceof HTMLInputElement && at.type === 'range') {
      at.value = String(Number(at.value) + (sign * (Number(at.max) - Number(at.min))) / 20);
      changed();
      return;
    }
    const group = (n: HTMLElement): string =>
      n instanceof HTMLInputElement && n.type === 'radio' ? n.name : '';
    const to = this.beside(at, all, across, sign, (n) => {
      const g = group(n);
      // A row of choices is entered at the one already made, and walked along from there.
      return !g || (across && g === group(at)) || (g !== group(at) && (n as HTMLInputElement).checked);
    });
    if (!to) return;
    focus(to);
    if (group(to) && group(to) === group(at)) to.click();
  }

  /** The nearest control in a direction, as the driver sees the page. */
  private beside(
    from: HTMLElement,
    all: readonly HTMLElement[],
    across: boolean,
    sign: number,
    allowed: (n: HTMLElement) => boolean,
  ): HTMLElement | null {
    const box = (n: HTMLElement): { a0: number; a1: number; c0: number; c1: number } => {
      const r = n.getBoundingClientRect();
      const p = stage.local(r.left, r.top);
      const q = stage.local(r.right, r.bottom);
      const [x0, x1] = [Math.min(p.x, q.x), Math.max(p.x, q.x)];
      const [y0, y1] = [Math.min(p.y, q.y), Math.max(p.y, q.y)];
      return across ? { a0: x0, a1: x1, c0: y0, c1: y1 } : { a0: y0, a1: y1, c0: x0, c1: x1 };
    };
    const o = box(from);
    let best: HTMLElement | null = null;
    let least = Infinity;
    for (const n of all) {
      if (n === from || !allowed(n)) continue;
      const t = box(n);
      const ahead = sign > 0 ? t.a0 - o.a1 : o.a0 - t.a1;
      // Neighbours may touch or overlap a little.
      if (ahead < -4) continue;
      const aside = Math.max(0, t.c0 - o.c1, o.c0 - t.c1);
      // Sideways only along the same row, more or less.
      if (across && aside > 120) continue;
      // Whatever is truly level comes before something nearer but off to the side.
      const level = across && aside > 0 ? 300 : 0;
      const score = level + Math.max(0, ahead) + aside * 2 + Math.abs(t.c0 + t.c1 - o.c0 - o.c1) * 0.05;
      if (score < least) {
        least = score;
        best = n;
      }
    }
    return best;
  }

  /** A short message on any screen. */
  notice(text: string): void {
    window.clearTimeout(this.noticeTimer);
    this.noticeBox.textContent = text;
    this.noticeBox.classList.add('show');
    this.noticeTimer = window.setTimeout(() => this.noticeBox.classList.remove('show'), 2800);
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
