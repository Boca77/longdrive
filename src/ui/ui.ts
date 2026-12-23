import type { Device, Input } from '../game/input';
import { LABELS as l, type PadButton } from '../game/gamepad';
import { PAINTS, type Settings, type TimeOfDay, type Weather } from '../game/settings';
import { CAR_IDS, CARS, type Rating, RATINGS, ratings } from '../vehicle/specs';
import { clamp } from '../core/math';
import { clockText, ORDINALS } from '../race/race';
import type { LinkState } from '../net/link';
import { CODE_LENGTH, NAME_LENGTH, readCode, readName } from '../net/protocol';
import { isTouch, stage } from './stage';

export type Mode = 'loading' | 'title' | 'drive' | 'pause' | 'map' | 'photo' | 'friends' | 'failure';

/** A race as the map lists it. */
export interface RaceEntry {
  name: string;
  about: string;
  metres: number;
  laps: number;
  best: { time: number; place: number } | null;
}

/** What a card on the road says, and what its button does. */
export interface Offer {
  title: string;
  text: string;
  action: string;
}

export interface RaceState {
  place: number;
  of: number;
  time: number;
  gate: number;
  gates: number;
  lap: number;
  laps: number;
}

/** How things stand with driving together. */
export interface Company {
  state: LinkState;
  code: string;
  /** The others; `here` is whether they are on the road. */
  others: readonly { id: number; name: string; here: boolean }[];
}

/** The name over a car: where it goes on the page as shares of its size, and how clearly it shows. */
export interface Tag {
  id: number;
  name: string;
  x: number;
  y: number;
  clarity: number;
}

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
  map(): void;
  zoom(by: number): void;
  /** Picks a race on the map, or none. */
  pick(race: number | null): void;
  /** Shows the way to the start of a race, or stops. */
  guide(race: number): void;
  /** Puts the car at the start of a race. */
  travel(race: number): void;
  /** Presses the button on the card. */
  accept(): void;
  leaveRace(): void;
  /** Opens the page about driving together, or closes it again. */
  friends(open: boolean): void;
  /** Joins the drive with this code, or starts a new one. With `make` it may turn out to be a new one. */
  meet(code: string | null, make: boolean): void;
  part(): void;
  /** Gets on the road with the others. */
  setOff(): void;
  /** Puts the car behind that of somebody else. */
  visit(id: number): void;
  invite(): void;
}

/** All DOM. The game talks to this; this never reaches into the game. */
export class Ui {
  private readonly sections = {
    loading: el('loading'),
    title: el('title'),
    hud: el('hud'),
    touch: el('touch'),
    pause: el('pause'),
    atlas: el('atlas'),
    photo: el('photo'),
    friends: el('friends'),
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
  readonly atlas = el<HTMLCanvasElement>('atlas-map');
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
    this.buildMap();
    this.buildFriends();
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

  // --- Races ---------------------------------------------------------------------------------

  private races: readonly RaceEntry[] = [];

  private buildMap(): void {
    const { events } = this;
    el('open-map').addEventListener('click', () => events.map());
    el('open-atlas').addEventListener('click', () => events.map());
    el('atlas-close').addEventListener('click', () => events.resume());
    el('atlas-in').addEventListener('click', () => events.zoom(1.6));
    el('atlas-out').addEventListener('click', () => events.zoom(1 / 1.6));
    el('leave-race').addEventListener('click', () => events.leaveRace());
    el('offer-go').addEventListener('click', () => {
      events.accept();
      el('offer-go').blur();
    });
    this.sections.atlas.addEventListener('keydown', (e) => this.keepFocus(this.sections.atlas, e));
  }

  private length(metres: number): string {
    const metric = this.settings.units === 'kmh';
    return metric ? `${(metres / 1000).toFixed(1)} km` : `${(metres / 1609.34).toFixed(1)} mi`;
  }

  /** What there is to know about a race before it is run. */
  private facts(r: RaceEntry): string {
    const laps = r.laps > 1 ? `, ${r.laps} laps` : '';
    return `${this.length(r.metres)}${laps}`;
  }

  raceOffer(r: RaceEntry): string {
    const best = r.best ? `. Best ${clockText(r.best.time)}` : '';
    return `${this.facts(r)}${best}`;
  }

  /** Lists the races beside the map, with the picked one opened up. */
  listRaces(races: readonly RaceEntry[], picked: number | null, guided: number | null): void {
    this.races = races;
    const { events } = this;
    const make = <K extends keyof HTMLElementTagNameMap>(
      tag: K,
      props: Partial<HTMLElementTagNameMap[K]>,
      ...children: Node[]
    ): HTMLElementTagNameMap[K] => {
      const n = Object.assign(document.createElement(tag), props);
      n.append(...children);
      return n;
    };
    const focused = document.activeElement?.id ?? '';
    el('race-list').replaceChildren(
      ...this.races.map((r, i) => {
        const open = i === picked;
        const head = make(
          'button',
          { type: 'button', id: `race-${i}`, className: 'pick' },
          make('span', { textContent: r.name }),
          make('span', { textContent: r.best ? ORDINALS[r.best.place - 1]! : this.length(r.metres) }),
        );
        head.setAttribute('aria-expanded', String(open));
        head.addEventListener('click', () => events.pick(open ? null : i));
        const row = make('li', { className: open ? 'open' : '' }, head);
        if (!open) return row;
        const way = make('button', {
          type: 'button',
          id: `way-${i}`,
          className: 'primary',
          textContent: guided === i ? 'Hide the way' : 'Show the way',
        });
        way.addEventListener('click', () => events.guide(i));
        const go = make('button', { type: 'button', id: `go-${i}`, textContent: 'Go straight there' });
        go.addEventListener('click', () => events.travel(i));
        row.append(
          make('p', { textContent: r.about }),
          make('p', { textContent: this.raceOffer(r) }),
          make('div', {}, way, go),
        );
        return row;
      }),
    );
    if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
    if (picked !== null) el(`race-${picked}`).parentElement!.scrollIntoView({ block: 'nearest' });
  }

  /** While a race is on, the map is only for looking at it. */
  setRacing(name: string | null): void {
    el('leave-race').hidden = name === null;
    el('race-list').hidden = name !== null;
    el('atlas-title').textContent = name ?? 'Races';
    if (name === null) this.showRace(null);
  }

  get mapInset(): { left: number; bottom: number } {
    const side = el('races');
    const all = this.sections.atlas;
    // Beside the map, or below it on a narrow page.
    if (side.offsetWidth < all.offsetWidth * 0.7) return { left: side.offsetWidth, bottom: 0 };
    return { left: 0, bottom: side.offsetHeight };
  }

  private offered = '';

  showOffer(o: Offer | null): void {
    const key = o ? `${o.title}|${o.text}|${o.action}` : '';
    if (key === this.offered) return;
    this.offered = key;
    el('offer').hidden = !o;
    if (!o) return;
    el('offer-title').textContent = o.title;
    el('offer-text').textContent = o.text;
    const go = el('offer-go');
    go.textContent = o.action;
    if (isTouch && !this.pad) return;
    go.append(Object.assign(document.createElement('kbd'), { textContent: this.pad ? l.x : 'Enter' }));
  }

  private readonly shown = { place: '', time: '', gate: '' };

  showRace(r: RaceState | null): void {
    el('race').hidden = !r;
    if (!r) return;
    const gate = `${r.laps > 1 ? `Lap ${r.lap} of ${r.laps}, ` : ''}${r.gates - r.gate} to go`;
    const next = { place: `${ORDINALS[r.place - 1]!} of ${r.of}`, time: clockText(r.time), gate };
    for (const key of ['place', 'time', 'gate'] as const) {
      if (next[key] === this.shown[key]) continue;
      this.shown[key] = next[key];
      el(`race-${key}`).textContent = next[key];
    }
  }

  // --- Driving together ----------------------------------------------------------------------

  /** The code that came with a link, which may start the drive anew if everybody has gone since. */
  private invited: string | null = null;

  private buildFriends(): void {
    const { events, settings } = this;
    const name = el<HTMLInputElement>('meet-name');
    const code = el<HTMLInputElement>('meet-code');
    name.maxLength = NAME_LENGTH;
    // Room for the spaces and dashes that people put in codes.
    code.maxLength = CODE_LENGTH * 2;
    name.value = settings.name;
    name.addEventListener('change', () => {
      settings.name = name.value = readName(name.value);
      events.settings();
    });
    code.addEventListener('input', () => {
      code.value = code.value.toUpperCase();
      this.say('');
    });
    for (const id of ['meet-open', 'open-friends'])
      el(id).addEventListener('click', () => events.friends(true));
    el('friends-close').addEventListener('click', () => events.friends(false));
    el('meet-new').addEventListener('click', () => events.meet(null, true));
    el('meet').addEventListener('submit', (e) => {
      e.preventDefault();
      this.join();
    });
    // As on the title, for pages that may not submit anything. The form itself is for Enter.
    el('meet-join').addEventListener('click', (e) => {
      e.preventDefault();
      this.join();
    });
    el('company-go').addEventListener('click', () => events.setOff());
    el('company-invite').addEventListener('click', () => events.invite());
    el('company-leave').addEventListener('click', () => events.part());
    this.sections.friends.addEventListener('keydown', (e) => this.keepFocus(this.sections.friends, e));
  }

  private join(): void {
    const code = readCode(el<HTMLInputElement>('meet-code').value);
    if (code) this.events.meet(code, code === this.invited);
    else this.say(`A code is ${CODE_LENGTH} letters long, such as DRVT.`);
  }

  /** Fills in the code from a link. */
  invite(code: string): void {
    this.invited = code;
    el<HTMLInputElement>('meet-code').value = code;
    el('meet-join').classList.add('primary');
    el('meet-new').classList.remove('primary');
  }

  /** A line on the page about driving together. */
  say(text: string): void {
    el('friends-word').textContent = text;
  }

  private companyKey = '';

  showCompany(c: Company): void {
    const key = JSON.stringify(c);
    if (key === this.companyKey) return;
    this.companyKey = key;
    const on = c.state === 'on' || c.state === 'lost';
    const waiting = c.state === 'joining';
    el('meet').hidden = on;
    el('company').hidden = !on;
    for (const id of ['meet-new', 'meet-join']) el<HTMLButtonElement>(id).disabled = waiting;
    if (waiting) this.say('Connecting');
    else if (c.state === 'lost') this.say('The line is down. Trying to get back to the others.');
    else if (on) this.say('');
    el('open-friends').textContent = on ? `Friends, code ${c.code}` : 'Drive with friends';
    el('meet-open').textContent = on ? `Friends: ${c.others.length + 1}` : 'With friends';
    if (!on) return;
    el('company-code').textContent = c.code;
    const focused = document.activeElement?.id;
    const row = (name: string, extra: Node | string): HTMLLIElement => {
      const li = document.createElement('li');
      li.append(Object.assign(document.createElement('span'), { textContent: name }), extra);
      return li;
    };
    el('company-list').replaceChildren(
      row(this.settings.name || 'Driver', 'You'),
      ...c.others.map((o) => {
        if (!o.here) return row(o.name, 'Not on the road');
        const go = Object.assign(document.createElement('button'), {
          type: 'button',
          id: `visit-${o.id}`,
          textContent: 'Go there',
        });
        go.setAttribute('aria-label', `Go to ${o.name}`);
        go.addEventListener('click', () => this.events.visit(o.id));
        return row(o.name, go);
      }),
    );
    if (this.sections.friends.hidden) return;
    // What had the focus may just have gone.
    const at = focused ? document.getElementById(focused) : null;
    (at?.offsetParent ? at : el('company-go')).focus({ preventScroll: true });
  }

  private readonly tags = new Map<number, HTMLElement>();

  /** Writes the names over the cars of the others. */
  showTags(tags: readonly Tag[]): void {
    if (!tags.length && !this.tags.size) return;
    for (const [id, node] of this.tags) {
      if (tags.some((t) => t.id === id)) continue;
      node.remove();
      this.tags.delete(id);
    }
    for (const t of tags) {
      let node = this.tags.get(t.id);
      if (!node) {
        node = document.createElement('span');
        el('tags').append(node);
        this.tags.set(t.id, node);
      }
      if (node.textContent !== t.name) node.textContent = t.name;
      node.style.transform = `translate(${(t.x * 100).toFixed(2)}cqw, ${(t.y * 100).toFixed(2)}cqh) translate(-50%, -100%)`;
      node.style.opacity = t.clarity.toFixed(2);
    }
  }

  private countTimer = 0;

  /** Big and brief, in the middle. */
  showCount(text: string): void {
    const box = el('count');
    window.clearTimeout(this.countTimer);
    this.hintBox.classList.remove('show');
    box.textContent = text;
    box.classList.remove('show');
    // Restarts the animation.
    void box.offsetWidth;
    box.classList.add('show');
    this.countTimer = window.setTimeout(() => {
      box.classList.remove('show');
      box.textContent = '';
    }, 950);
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

    this.sections.pause.addEventListener('keydown', (e) => this.keepFocus(this.sections.pause, e));
  }

  /** Keeps Tab inside an open dialog. */
  private keepFocus(box: HTMLElement, e: KeyboardEvent): void {
    if (e.key !== 'Tab') return;
    const all = [...box.querySelectorAll<HTMLElement>('button, select, input')].filter(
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
    el('open-map').hidden = !s.map;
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
    s.atlas.hidden = mode !== 'map';
    s.friends.hidden = mode !== 'friends';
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
    } else if (mode === 'map') {
      const first = el('race-list').hidden
        ? null
        : el('race-list').querySelector<HTMLElement>('.open button, button');
      (first ?? el('atlas-close')).focus(quiet);
    } else if (mode === 'friends') {
      s.friends.scrollTop = 0;
      const joined = !el('company').hidden;
      el(joined ? 'company-go' : this.invited ? 'meet-join' : 'meet-new').focus(quiet);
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

  private pad = false;

  /** Shows the controls that go with whatever the driver is using. */
  setDevice(device: Device): void {
    this.pad = device === 'pad';
    document.body.classList.toggle('pad', this.pad);
    this.offered = '';
    el('atlas-help').textContent = this.pad
      ? `Right stick to move, ${l.lt} and ${l.rt} to zoom, ${l.b} to close`
      : device === 'touch'
        ? 'Drag to move, pinch to zoom, tap a flag'
        : 'Drag to move, scroll to zoom, M to close';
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
      ['Map and races', l.up],
      ['Start a race', l.x],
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
    const { title, pause, atlas, friends } = this.sections;
    const menu = [title, atlas, friends].find((s) => !s.hidden) ?? pause;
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
      const first = menu === atlas || menu === friends ? all[0] : el(menu === title ? 'drive' : 'resume');
      if (first) focus(first);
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
