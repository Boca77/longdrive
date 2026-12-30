import type { Device, Input } from '../game/input';
import { LABELS as l, type PadButton } from '../game/gamepad';
import { canShare } from '../game/share';
import {
  type Deeds,
  earned,
  has,
  HORNS,
  type Item,
  PAINTS,
  PLAIN,
  PRIZES,
  STICKERS,
  wants,
  PART_NAMES,
  specOf,
  TUNING,
} from '../game/garage';
import type { Settings, TimeOfDay, Weather } from '../game/settings';
import { ONLINE } from '../net/link';
import { cleanName } from '../net/protocol';
import type { LiveState } from '../radio/live';
import { STATION_NAMES, STATIONS } from '../radio/score';
import { LIVE, type LiveId, type LiveStation, type Region, REGIONS } from '../radio/stations';
import { measure } from '../vehicle/proving';
import { CREDITS, modelPage, termsName, termsPage } from '../render/car/credits';
import { CAR_IDS, type CarId, CARS, type Figures, type Rating, RATINGS, ratings } from '../vehicle/specs';
import { KNOB_IDS, KNOBS, type Part, readKnobs } from '../vehicle/tuning';
import { clamp } from '../core/math';
import { clockText, ORDINALS } from '../race/race';
import type { Standing } from '../race/versus';
import { MAP_NAMES, type MapId, mapOf, MAPS, SPAWN_NAMES, SPAWNS } from '../world/which';
import { bindInstall } from './install';
import { drawSilhouette } from './silhouette';
import type { Advice, Bearing } from '../life/turns';
import { isTouch, stage } from './stage';
import { type StudioEvents, StudioPanel } from './studioPanel';
import type { StudioState } from '../game/studio';

export type Mode =
  'loading' | 'title' | 'drive' | 'pause' | 'map' | 'photo' | 'garage' | 'flight' | 'studio' | 'failure';

/** What is listed beside the map. */
export type Tab = 'races' | 'places' | 'garages' | 'drivers';

/** A workshop as the map lists it, `away` metres from the car. */
export interface GarageEntry {
  name: string;
  about: string;
  away: number;
}

/** Somebody else on the road as the map lists them, `away` metres from the car. */
export interface DriverEntry {
  name: string;
  car: string;
  away: number;
  /** In a menu just now. */
  paused: boolean;
}

/** A race as the map lists it. */
export interface RaceEntry {
  name: string;
  about: string;
  metres: number;
  laps: number;
  best: { time: number; place: number } | null;
  /** Best time against the clock. */
  ghost: number | null;
}

/** A place as the map lists it. */
export interface PlaceEntry {
  name: string;
  line: string;
  clue: string;
  found: boolean;
}

/** What there are shelves for in the garage. */
type Shelf = 'paint' | 'sticker' | 'horn' | Part;

/** What a card on the road says, and what its button does. */
export interface Offer {
  title: string;
  text: string;
  /** None if there is nothing to do but wait. */
  action: string | null;
  /** What else there is to say yes to. */
  other: string | null;
}

export interface RaceState {
  /** Instead of the place, when there is nobody else. */
  title: string | null;
  place: number;
  of: number;
  time: number;
  gate: number;
  gates: number;
  lap: number;
  laps: number;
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

/** Arrows for the next turn, drawn in a square of 48. */
const ARROWS: Record<Bearing, string> = {
  on: 'M24 42V8M12 20 24 8l12 12',
  left: 'M34 42V24a6 6 0 0 0-6-6H8M19 7 8 18l11 11',
  right: 'M14 42V24a6 6 0 0 1 6-6h20M29 7l11 11-11 11',
  'soft-left': 'M30 42V28L12 10M12 25V10h15',
  'soft-right': 'M18 42V28l18-18M21 10h15v15',
  back: 'M34 42V18a10 10 0 0 0-20 0v20M4 28l10 10 10-10',
  there: 'M24 44c9-12 14-18 14-25a14 14 0 1 0-28 0c0 7 5 13 14 25zM24 24a5 5 0 1 0 0-10 5 5 0 0 0 0 10z',
};
const into =
  (what: string) =>
  (name: string): string =>
    name ? `${what} into ${name}` : what;
const TURNS: Record<Exclude<Bearing, 'there'>, (name: string) => string> = {
  on: () => 'Straight on',
  left: into('Turn left'),
  right: into('Turn right'),
  'soft-left': into('Bear left'),
  'soft-right': into('Bear right'),
  back: () => 'Turn round when you can',
};

export interface UiEvents {
  start(): void;
  resume(): void;
  pause(): void;
  photo(): void;
  garage(): void;
  leaveGarage(): void;
  /** Sounds the chosen horn, to hear what it is like. */
  tryHorn(): void;
  /** Goes to another map. */
  land(map: MapId): void;
  savePhoto(): void;
  sharePhoto(): void;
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
  /** Asks everybody else on the map to race. */
  challenge(race: number): void;
  tab(tab: Tab): void;
  pickPlace(place: number | null): void;
  guidePlace(place: number): void;
  pickGarage(garage: number | null): void;
  guideGarage(garage: number): void;
  travelGarage(garage: number): void;
  pickDriver(driver: number | null): void;
  travelDriver(driver: number): void;
  waypoint: {
    drive(): void;
    /** Puts the car there at once. */
    teleport(): void;
    remove(): void;
  };
  flight(): void;
  /** Opens the ramp studio; the rest is what one does there. */
  studio(): void;
  building: StudioEvents;
  leaveFlight(): void;
  dropCar(): void;
  radio(): void;
  /** Real stations on or off. */
  live(): void;
  horn(): void;
  /** Presses the button on the card. */
  accept(): void;
  acceptOther(): void;
  leaveRace(): void;
}

/** How far round the dial that is: it begins where the engine idles. */
const revsAt = (rpm: number): number => (rpm - 800) / 6000;

const LIVE_STATES: Record<LiveState, string> = {
  off: 'off',
  connecting: 'connecting…',
  playing: 'live',
  blocked: 'tap or press a key to listen',
  paused: 'paused',
  silent: 'the sound is off',
  failed: 'not available, try the next one',
};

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
    garage: el('garage'),
    flight: el('flight'),
    studio: el('studio'),
    failure: el('failure'),
  };
  private readonly studio: StudioPanel;
  private readonly speed = el('speed');
  private readonly unit = el('unit');
  private readonly gear = el('gear');
  private readonly revs = el('revs');
  private readonly hintBox = el('hint');
  private readonly noticeBox = el('notice');
  private noticeTimer = 0;
  readonly map = el<HTMLCanvasElement>('map');
  readonly atlas = el<HTMLCanvasElement>('atlas-map');
  /** Where the names of other drivers are put up. */
  readonly names = el('names');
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
    this.studio = new StudioPanel(events.building, {
      span: (metres) => this.span(metres),
      pace: (speed) =>
        `${Math.round((speed * this.perUnit) / 5) * 5} ${this.settings.units === 'kmh' ? 'km/h' : 'mph'}`,
    });
    this.buildTitle();
    this.buildPause();
    this.buildPhoto();
    this.buildGarage();
    this.buildCruise(input);
    this.buildScale();
    this.buildMap();
    if (isTouch) this.bindTouch(input);
    el('btn-pause').addEventListener('click', () => events.pause());
    el('btn-camera').addEventListener('click', () => events.camera());
    el('btn-radio').addEventListener('click', () => {
      events.radio();
      // Leave the space bar to the handbrake.
      el('btn-radio').blur();
    });
    el('btn-live').addEventListener('click', () => {
      events.live();
      el('btn-live').blur();
    });
    // At once, not when the finger comes up again.
    el('btn-horn').addEventListener('pointerdown', () => events.horn());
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
    const car = el('loading-car');
    if (!car.firstChild) car.append(drawSilhouette('pulce'));
    bar.style.setProperty('--done', `${pct}%`);
    car.style.setProperty('--share', String(pct / 100));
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

  private buildMap(): void {
    const { events } = this;
    el('open-map').addEventListener('click', () => events.map());
    el('open-atlas').addEventListener('click', () => events.map());
    el('atlas-close').addEventListener('click', () => events.resume());
    el('tab-races').addEventListener('click', () => events.tab('races'));
    el('tab-places').addEventListener('click', () => events.tab('places'));
    el('tab-garages').addEventListener('click', () => events.tab('garages'));
    el('tab-drivers').addEventListener('click', () => events.tab('drivers'));
    el('tab-drivers').hidden = !ONLINE;
    el('tabs').classList.toggle('four', ONLINE);
    el('atlas-in').addEventListener('click', () => events.zoom(1.6));
    el('atlas-out').addEventListener('click', () => events.zoom(1 / 1.6));
    el('leave-race').addEventListener('click', () => events.leaveRace());
    el('point-go').addEventListener('click', () => events.waypoint.drive());
    el('point-jump').addEventListener('click', () => events.waypoint.teleport());
    el('point-off').addEventListener('click', () => {
      events.waypoint.remove();
      el('atlas-close').focus({ preventScroll: true, focusVisible: false } as FocusOptions);
    });
    el('offer-go').addEventListener('click', () => {
      events.accept();
      el('offer-go').blur();
    });
    el('offer-other').addEventListener('click', () => {
      events.acceptOther();
      el('offer-other').blur();
    });
    this.sections.atlas.addEventListener('keydown', (e) => this.keepFocus(this.sections.atlas, e));
    new ResizeObserver(() => this.besideList()).observe(el('races'));
  }

  /** How much of the foot of the map the card about the waypoint covers. */
  get pointHeight(): number {
    return el('point').offsetHeight + 12;
  }

  /** Keeps the card about the waypoint beside the list, which has no size until the map is open. */
  private besideList(): void {
    const { left, bottom } = this.mapInset;
    el('point').style.setProperty('--left', `${left}px`);
    el('point').style.setProperty('--bottom', `${bottom}px`);
  }

  /** The card about the waypoint on the map, or how to set one. */
  showWaypoint(point: { name: string; text: string; set: boolean } | null): void {
    const card = el('point');
    card.hidden = !point;
    if (!point) return;
    const how = this.pad
      ? `Move the cross to a road and press ${l.x} to set a waypoint`
      : `${isTouch ? 'Tap' : 'Click'} any road to set a waypoint or teleport there`;
    el('point-name').textContent = point.name;
    el('point-name').hidden = !point.name;
    el('point-text').textContent = point.text || how;
    for (const id of ['point-go', 'point-jump', 'point-off']) el(id).hidden = !point.set;
  }

  private advised = '';

  /** The next turn, over the road. */
  showAdvice(a: Advice | null): void {
    const away = a ? this.near(a.away) : '';
    const text = a ? `${a.bearing}|${away}|${a.name}|${this.far(a.left)}` : '';
    if (text === this.advised) return;
    this.advised = text;
    el('way').hidden = !a;
    if (!a) return;
    el('way-arrow').setAttribute('d', ARROWS[a.bearing]);
    el('way-away').textContent = away;
    el('way-what').textContent =
      a.bearing === 'there' ? a.name || 'You’re nearly there' : TURNS[a.bearing](a.name);
    el('way-left').textContent = a.bearing === 'there' ? '' : `${this.far(a.left)} to go`;
  }

  /** A distance to the next turn, in steps that can be read at a glance. */
  private near(metres: number): string {
    const metric = this.settings.units === 'kmh';
    const n = metric ? metres : metres * 3.28084;
    if (n >= (metric ? 950 : 1900)) return this.length(metres);
    const step = n < 100 ? 10 : n < 400 ? 20 : 50;
    return `${Math.round(n / step) * step} ${metric ? 'm' : 'ft'}`;
  }

  /** How far it is altogether. */
  far(metres: number): string {
    return metres < 950 ? this.near(metres) : this.length(metres);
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
    const ghost = r.ghost ? `. Ghost ${clockText(r.ghost)}` : '';
    return `${this.facts(r)}${best}${ghost}`;
  }

  /** Lists the races beside the map, with the picked one opened up. */
  listRaces(
    races: readonly RaceEntry[],
    picked: number | null,
    guided: number | null,
    company: boolean,
  ): void {
    const { events } = this;
    this.list(
      races.map((r, i) => ({
        title: r.name,
        side: r.best ? ORDINALS[r.best.place - 1]! : this.length(r.metres),
        more: [r.about, this.raceOffer(r)],
        way: guided === i,
      })),
      'race',
      picked,
      {
        pick: events.pick,
        guide: events.guide,
        travel: events.travel,
        ...(company && { challenge: events.challenge }),
      },
    );
  }

  /** Lists the places instead: by name once found, and by a clue until then. */
  listPlaces(places: readonly PlaceEntry[], picked: number | null, guided: number | null): void {
    const { events } = this;
    this.list(
      places.map((p, i) => ({
        title: p.found ? p.name : p.clue,
        side: p.found ? '★' : '?',
        more: [p.found ? p.line : 'You haven’t been there yet'],
        way: guided === i,
        dim: !p.found,
      })),
      'place',
      picked,
      { pick: events.pickPlace, guide: events.guidePlace },
    );
  }

  listGarages(garages: readonly GarageEntry[], picked: number | null, guided: number | null): void {
    const { events } = this;
    this.list(
      garages.map((g, i) => ({
        title: g.name,
        side: this.length(g.away),
        more: [g.about, 'Paint, stickers, horn and tuning'],
        way: guided === i,
      })),
      'garage',
      picked,
      { pick: events.pickGarage, guide: events.guideGarage, travel: events.travelGarage },
    );
  }

  /** `note` says why there is nobody, should that be so. */
  listDrivers(drivers: readonly DriverEntry[], picked: number | null, note: string): void {
    const { events } = this;
    this.list(
      drivers.map((d) => ({
        title: d.name,
        side: this.far(d.away),
        more: [d.paused ? `${d.car}, pulled over` : d.car],
        way: false,
      })),
      'driver',
      picked,
      { pick: events.pickDriver, travel: events.travelDriver },
    );
    if (drivers.length) return;
    const row = document.createElement('li');
    row.append(Object.assign(document.createElement('p'), { textContent: note }));
    el('race-list').append(row);
  }

  /** What the tabs beside the map say, and which of them is open. */
  setTabs(tab: Tab, found: number, of: number, drivers: number): void {
    for (const t of ['races', 'places', 'garages', 'drivers'])
      el(`tab-${t}`).setAttribute('aria-pressed', String(t === tab));
    el('tab-drivers').textContent = `Drivers ${drivers}`;
    el('tab-places').textContent = `Places ${found}/${of}`;
    // In a race the title is its name.
    if (!el('tabs').hidden) el('atlas-title').textContent = tab[0]!.toUpperCase() + tab.slice(1);
  }

  private list(
    rows: readonly { title: string; side: string; more: string[]; way: boolean; dim?: boolean }[],
    kind: 'race' | 'place' | 'garage' | 'driver',
    picked: number | null,
    on: {
      pick(i: number | null): void;
      guide?(i: number): void;
      travel?(i: number): void;
      challenge?(i: number): void;
    },
  ): void {
    const make = <K extends keyof HTMLElementTagNameMap>(
      tag: K,
      props: Partial<HTMLElementTagNameMap[K]>,
      ...children: Node[]
    ): HTMLElementTagNameMap[K] => {
      const n = Object.assign(document.createElement(tag), props);
      n.append(...children);
      return n;
    };
    const button = (id: string, className: string, text: string, then: () => void): HTMLButtonElement => {
      const b = make('button', { type: 'button', id, className, textContent: text });
      b.addEventListener('click', then);
      return b;
    };
    const focused = document.activeElement?.id ?? '';
    el('race-list').replaceChildren(
      ...rows.map((r, i) => {
        const open = i === picked;
        const head = button(`${kind}-${i}`, 'pick', '', () => on.pick(open ? null : i));
        head.append(make('span', { textContent: r.title }), make('span', { textContent: r.side }));
        head.setAttribute('aria-expanded', String(open));
        const row = make('li', { className: `${open ? 'open' : ''} ${r.dim ? 'dim' : ''}`.trim() }, head);
        if (!open) return row;
        const text = r.way ? 'Hide the way' : 'Show the way';
        const buttons = make('div', {});
        if (on.challenge)
          buttons.append(button(`meet-${i}`, 'primary', 'Race other drivers', () => on.challenge!(i)));
        if (on.guide)
          buttons.append(button(`way-${i}`, on.challenge ? '' : 'primary', text, () => on.guide!(i)));
        if (on.travel)
          buttons.append(
            button(`go-${i}`, on.guide ? '' : 'primary', 'Go straight there', () => on.travel!(i)),
          );
        row.append(...r.more.map((textContent) => make('p', { textContent })), buttons);
        return row;
      }),
    );
    if (!rows.length) el('race-list').append(make('li', { textContent: 'None on this map yet' }));
    if (focused) document.getElementById(focused)?.focus({ preventScroll: true });
    if (picked !== null) el(`${kind}-${picked}`).parentElement!.scrollIntoView({ block: 'nearest' });
  }

  /** While a race is on, the map is only for looking at it. */
  setRacing(name: string | null): void {
    el('leave-race').hidden = name === null;
    el('race-list').hidden = el('tabs').hidden = name !== null;
    // Nobody leaves a race for the workshop, or their body.
    this.racing = name !== null;
    this.refreshSecrets();
    el('atlas-title').textContent = name ?? 'Races';
    if (name === null) {
      this.showRace(null);
      this.showStandings(null);
    }
  }

  get mapInset(): { left: number; bottom: number } {
    const side = el('races');
    const all = this.sections.atlas;
    // Beside the map, or below it on a narrow page.
    if (side.offsetWidth < all.offsetWidth * 0.7) return { left: side.offsetWidth, bottom: 0 };
    return { left: 0, bottom: side.offsetHeight };
  }

  private racing = false;

  private refreshSecrets(): void {
    el('open-garage-too').hidden = this.racing;
    el('open-flight').hidden = this.racing || !this.settings.boris;
    el('bench-boris').hidden = !this.settings.boris;
  }

  private offered = '';

  showOffer(o: Offer | null): void {
    // Phones have room for only one of them.
    if (isTouch && el('arrival').classList.contains('show')) o = null;
    const key = o ? `${o.title}|${o.text}|${o.action}|${o.other}` : '';
    if (key === this.offered) return;
    this.offered = key;
    el('offer').hidden = !o;
    if (!o) return;
    el('offer-title').textContent = o.title;
    el('offer-text').textContent = o.text;
    for (const [id, text, key] of [
      ['offer-go', o.action, this.pad ? l.x : 'Enter'],
      ['offer-other', o.other, this.pad ? l.y : 'G'],
    ] as const) {
      el(id).hidden = text === null;
      el(id).textContent = text;
      if (isTouch && !this.pad) continue;
      el(id).append(Object.assign(document.createElement('kbd'), { textContent: key }));
    }
  }

  private readonly shown = { place: '', time: '', gate: '' };

  showRace(r: RaceState | null): void {
    el('race').hidden = !r;
    if (!r) return;
    const gate = `${r.laps > 1 ? `Lap ${r.lap} of ${r.laps}, ` : ''}${r.gates - r.gate} to go`;
    const next = { place: r.title ?? `${ORDINALS[r.place - 1]!} of ${r.of}`, time: clockText(r.time), gate };
    el('race-done').style.setProperty('--fill', String(r.gate / Math.max(1, r.gates)));
    for (const key of ['place', 'time', 'gate'] as const) {
      if (next[key] === this.shown[key]) continue;
      this.shown[key] = next[key];
      el(`race-${key}`).textContent = next[key];
    }
  }

  private stood = '';

  /** Who is where in a race against other people. `done` once the driver is through. */
  showStandings(all: readonly Standing[] | null, done = false): void {
    const key = all ? JSON.stringify([all, done]) : '';
    if (key === this.stood) return;
    this.stood = key;
    const box = el('standings');
    box.hidden = !all;
    box.classList.toggle('done', done);
    if (!all) return;
    box.replaceChildren(
      ...all.map((r) => {
        const row = document.createElement('li');
        if (r.you) row.className = 'you';
        const time = r.out ? 'left' : r.time === null ? '' : clockText(r.time);
        for (const textContent of [String(r.place), r.you ? 'You' : r.name, time])
          row.append(Object.assign(document.createElement('span'), { textContent }));
        return row;
      }),
    );
  }

  private arrivalTimer = 0;
  /** Phones have one place for both, so an arrival waits until what is there has been read. */
  private waiting: (() => void) | null = null;

  /** Names the place the car has come to. `of` is how many there are to find. */
  showArrival(name: string, line: string, first: boolean, found: number, of: number): void {
    const show = (): void => {
      this.waiting = null;
      window.clearTimeout(this.arrivalTimer);
      const box = el('arrival');
      const all = found === of;
      el('arrival-new').textContent = first
        ? all
          ? `That’s all ${of} places!`
          : `New place, ${found} of ${of}`
        : '';
      el('arrival-name').textContent = name;
      el('arrival-line').textContent = line;
      box.classList.toggle('first', first);
      box.classList.add('show');
      this.arrivalTimer = window.setTimeout(() => box.classList.remove('show'), first ? 5200 : 3200);
    };
    if (isTouch && this.hintBox.classList.contains('show')) this.waiting = show;
    else show();
  }

  private tuneTimer = 0;

  /** What has come on the radio. */
  showTune(station: string, song: string): void {
    window.clearTimeout(this.tuneTimer);
    const box = el('tune');
    box.firstElementChild!.textContent = station;
    box.lastElementChild!.textContent = song;
    box.classList.add('show');
    this.tuneTimer = window.setTimeout(() => box.classList.remove('show'), 4500);
  }

  /** How a real station is doing, on the dashboard and in the pause menu. */
  showLive({ name, city }: LiveStation, state: LiveState): void {
    const words = LIVE_STATES[state];
    el('live-state').textContent = state === 'off' ? '' : `${name}, ${city}: ${words}`;
    if (state !== 'off') this.showTune(name, `${city}: ${words}`);
  }

  /** What has come of it all so far. */
  showJourney(found: number, of: number, metres: number, won: number, races: number, points: number): void {
    el('journey-places').textContent = `${found} of ${of}`;
    el('journey-driven').textContent = this.length(metres);
    el('journey-races').textContent = `${won} of ${races}`;
    el('journey-stunts').textContent = points.toLocaleString('en');
  }

  private stuntTimer = 0;

  /** What the car has just done, and what it is worth. */
  showStunt(what: string, worth: string, seconds: number, best = false): void {
    window.clearTimeout(this.stuntTimer);
    const box = el('stunt');
    box.firstElementChild!.textContent = what;
    box.lastElementChild!.textContent = worth;
    box.classList.toggle('best', best);
    box.classList.add('show');
    this.stuntTimer = window.setTimeout(() => box.classList.remove('show'), seconds * 1000);
  }

  /** A short distance, in the driver's own units. */
  span(metres: number): string {
    return this.settings.units === 'kmh' ? `${Math.round(metres)} m` : `${Math.round(metres * 3.281)} ft`;
  }

  private countTimer = 0;

  /** Big and brief, in the middle. */
  showCount(text: string): void {
    const box = el('count');
    window.clearTimeout(this.countTimer);
    this.hintBox.classList.remove('show');
    this.waiting = null;
    el('arrival').classList.remove('show');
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
    const map = mapOf(this.settings.spawn);
    el('pick-spawn').append(
      ...SPAWNS.filter((id) => mapOf(id) === map).map((id) => new Option(SPAWN_NAMES[id], id)),
    );
    el('atlas-credit').hidden = map !== 'skopje';
    el('atlas-credit-sf').hidden = map !== 'san-francisco';
    el('atlas-credit-picked').hidden = ['riviera', 'skopje', 'san-francisco'].includes(map);
    for (const id of MAPS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.id = `map-${id}`;
      b.textContent = MAP_NAMES[id];
      b.setAttribute('aria-pressed', String(id === map));
      b.addEventListener('click', () => id !== map && this.events.land(id));
      el('maps').append(b);
    }
    // Only where the tools are at hand that make one: they do not come along to the finished game.
    if (import.meta.env.DEV) {
      const a = Object.assign(document.createElement('a'), {
        id: 'map-new',
        href: '/tools/picker/index.html',
        textContent: '+ New city',
      });
      el('maps').append(a);
    }
    bindInstall(el('install'), (text) => this.notice(text));
    for (const [ids, names] of [
      [['pick-time', 'set-time'], TIME_NAMES],
      [['pick-weather', 'set-weather'], WEATHER_NAMES],
    ] as const) {
      for (const id of ids) {
        el(id).append(...Object.entries(names).map(([value, name]) => new Option(name, value)));
      }
    }
    const group = (label: string, options: HTMLOptionElement[]): HTMLOptGroupElement => {
      const box = Object.assign(document.createElement('optgroup'), { label });
      box.append(...options);
      return box;
    };
    el('set-radio').append(
      new Option('Off', 'off'),
      group(
        'Made up as you go',
        STATIONS.map((id) => new Option(STATION_NAMES[id].name, id)),
      ),
      ...(Object.keys(REGIONS) as Region[]).map((region) =>
        group(
          `Live: ${REGIONS[region]}`,
          LIVE.filter((s) => s.region === region).map((s) => new Option(`${s.name}, ${s.city}`, s.id)),
        ),
      ),
    );
    for (const id of CAR_IDS) {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'car';
      input.value = id;
      input.id = `car-${id}`;
      const name = document.createElement('span');
      name.append(drawSilhouette(id), CARS[id].name);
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
    for (const p of PLAIN) {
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
    el('pick-name').hidden = el('row-online').hidden = !ONLINE;
    const form = el<HTMLFormElement>('start');
    const changed = (): void => {
      const data = new FormData(form);
      this.settings.car = data.get('car') as Settings['car'];
      // None of those here, if it is one from the garage.
      this.settings.paint = (data.get('paint') as Settings['paint'] | null) ?? this.settings.paint;
      this.settings.spawn = data.get('spawn') as Settings['spawn'];
      this.settings.time = data.get('time') as TimeOfDay;
      this.settings.weather = data.get('weather') as Weather;
      this.settings.name = cleanName(data.get('name'));
      this.events.settings();
      this.showCar();
    };
    form.addEventListener('change', changed);
    // It stands apart from the rest of the form.
    el('pick-name').addEventListener('change', changed);
    // A plain click, because sandboxed embeds may block form submission. Submit still covers Enter.
    el('drive').addEventListener('click', () => this.events.start());
    const turn = (by: number): void => {
      const next = (CAR_IDS.indexOf(this.settings.car) + by + CAR_IDS.length) % CAR_IDS.length;
      el(`car-${CAR_IDS[next]!}`).click();
    };
    // From there the arrows go through the cars, so that nobody has to look for them first.
    el('drive').addEventListener('keydown', (e) => {
      const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!by) return;
      e.preventDefault();
      turn(by);
    });
    el('car-before').addEventListener('click', () => turn(-1));
    el('car-after').addEventListener('click', () => turn(1));
    // A wheel that only turns one way walks along the row too, should it be longer than the page is wide.
    el('cars').addEventListener(
      'wheel',
      (e) => {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) el('cars').scrollLeft += e.deltaY;
      },
      { passive: true },
    );
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      this.events.start();
    });
  }

  /** Fills in the card about the chosen car. */
  private showCar(): void {
    const { kind, name } = CARS[this.settings.car];
    const spec = specOf(this.settings, this.settings.car);
    const figures = this.figures(this.settings.car);
    const metric = this.settings.units === 'kmh';
    const two = (n: number): string => String(n).padStart(2, '0');
    el('card-count').textContent = `${two(CAR_IDS.indexOf(this.settings.car) + 1)} / ${CAR_IDS.length}`;
    if (el('card-name').textContent !== name) {
      // Restarts the animation.
      el('card').classList.remove('new');
      void el('card').offsetWidth;
      el('card').classList.add('new');
    }
    el('card-name').textContent = name;
    el('card-kind').textContent = kind;
    // Whoever modelled it wants to be named.
    const credit = CREDITS[this.settings.car];
    el('card-credit').hidden = !credit;
    if (credit) {
      const [model, terms] = [el<HTMLAnchorElement>('credit-model'), el<HTMLAnchorElement>('credit-terms')];
      [model.href, model.textContent] = [modelPage(credit), credit.title];
      [terms.href, terms.textContent] = [termsPage(credit), termsName(credit)];
      el('credit-by').textContent = credit.by;
    }
    const scores = ratings(figures);
    for (const key of Object.keys(RATINGS) as Rating[]) {
      const bar = el(`bar-${key}`);
      const outOfTen = Math.max(1, Math.round(scores[key] * 10));
      (bar.firstElementChild as HTMLElement).style.setProperty('--fill', String(scores[key]));
      bar.lastElementChild!.textContent = `${outOfTen} out of 10`;
    }
    const top = metric ? `${figures.top} km/h` : `${Math.round(figures.top / 1.60934)} mph`;
    const { sprint: s } = figures;
    const sprint = Number.isNaN(s)
      ? `Never gets to ${metric ? 100 : 62}`
      : `0–${metric ? 100 : 62} in ${s.toFixed(1)} s`;
    const weight = metric ? `${spec.mass} kg` : `${Math.round(spec.mass * 2.20462)} lb`;
    const facts = [top, sprint, `${Math.round(spec.power / 735.5)} hp`, weight];
    this.showChosen();
    el('card-facts').replaceChildren(
      ...facts.map((text) => Object.assign(document.createElement('span'), { textContent: text })),
    );
  }

  /** Has the chosen car in view, and in its colour. */
  private showChosen(): void {
    const { hex } = PAINTS.find((p) => p.id === this.settings.paint) ?? PLAIN[0]!;
    const row = el('cars');
    this.sections.title.style.setProperty('--paint', `#${hex.toString(16).padStart(6, '0')}`);
    const card = el(`car-${this.settings.car}`).parentElement!;
    const left = card.offsetLeft - row.offsetLeft - (row.clientWidth - card.offsetWidth) / 2;
    row.scrollTo({ left, behavior: 'smooth' });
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
      const station = el<HTMLSelectElement>('set-radio').value;
      s.onAir = LIVE.some(({ id }) => id === station);
      if (s.onAir) s.live = station as LiveId;
      else s.radio = station as Settings['radio'];
      s.music = Number(el<HTMLInputElement>('set-music').value) / 100;
      s.map = el<HTMLInputElement>('set-map').checked;
      s.stunts = el<HTMLInputElement>('set-stunts').checked;
      s.drift = el<HTMLInputElement>('set-drift').checked;
      s.carDamage = el<HTMLInputElement>('set-car-damage').checked;
      s.sceneryDamage = el<HTMLInputElement>('set-scenery-damage').checked;
      s.online = el<HTMLInputElement>('set-online').checked;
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
    const share = el('photo-share');
    share.hidden = !canShare();
    share.addEventListener('click', () => this.events.sharePhoto());
    el('photo-done').addEventListener('click', () => this.events.resume());
  }

  private readonly tiles: { item: Item; key: Shelf; tile: HTMLButtonElement }[] = [];
  private deeds: Deeds | null = null;
  private bench: 'look' | 'tune' | 'boris' = 'look';

  private buildGarage(): void {
    el('open-garage').addEventListener('click', () => this.events.garage());
    el('open-garage-too').addEventListener('click', () => this.events.garage());
    el('garage-done').addEventListener('click', () => this.events.leaveGarage());
    this.sections.garage.addEventListener('keydown', (e) => this.keepFocus(this.sections.garage, e));
    for (const bench of ['look', 'tune', 'boris'] as const)
      el(`bench-${bench}`).addEventListener('click', () => this.showBench(bench));
    for (const [key, items] of [
      ['paint', PAINTS],
      ['sticker', STICKERS],
      ['horn', HORNS],
    ] as const)
      this.fillShelf(el(`shelf-${key}`), key, items);
    for (const { part, items } of TUNING) {
      const shelf = document.createElement('fieldset');
      shelf.append(Object.assign(document.createElement('legend'), { textContent: PART_NAMES[part] }));
      this.fillShelf(shelf, part, items);
      el('shelves-tune').append(shelf);
    }
    this.buildKnobs();
  }

  private fillShelf(
    box: HTMLElement,
    key: Shelf,
    items: readonly (Item & { hex?: number; metal?: number; label?: string })[],
  ): void {
    const shelf = document.createElement('div');
    for (const item of items) {
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = key;
      if (item.hex !== undefined) {
        tile.style.setProperty('--paint', `#${item.hex.toString(16).padStart(6, '0')}`);
        tile.classList.toggle('metal', item.metal! > 0);
      } else tile.textContent = item.label ?? item.name;
      tile.addEventListener('click', () => this.pick(key, item));
      tile.addEventListener('pointerenter', () => this.describe(item));
      tile.addEventListener('focus', () => this.describe(item));
      shelf.append(tile);
      this.tiles.push({ item, key, tile });
    }
    box.append(shelf);
  }

  /** Goes to another part of the workshop. */
  showBench(bench: 'look' | 'tune' | 'boris'): void {
    this.bench = bench;
    for (const b of ['look', 'tune', 'boris']) {
      el(`shelves-${b}`).hidden = b !== bench;
      el(`bench-${b}`).setAttribute('aria-pressed', String(b === bench));
    }
    el('garage-note').textContent = '';
    this.showFacts();
    this.refreshKnobs();
  }

  /** What is on the car now, from this shelf. */
  private fitted(key: Shelf): string {
    const s = this.settings;
    return key === 'paint' || key === 'sticker' || key === 'horn' ? s[key] : s.tuning[s.car][key];
  }

  private pick(key: Shelf, item: Item): void {
    this.describe(item);
    if (!this.deeds || !has(item, this.deeds)) return;
    const s = this.settings;
    const on = key === 'paint' || key === 'sticker' || key === 'horn' ? s : s.tuning[s.car];
    Object.assign(on, { [key]: item.id });
    this.events.settings();
    this.showGarage(this.deeds);
    if (key === 'horn') this.events.tryHorn();
  }

  /** What something is, or what it takes to have it. */
  private describe(item: Item & { about?: string }): void {
    const { deeds } = this;
    if (!deeds) return;
    let text = item.about ? `${item.name}. ${item.about}.` : item.name;
    if (item.need && !has(item, deeds)) {
      const [what, n] = item.need;
      const so = Math.floor(deeds[what]);
      // A single leap is not something one gets nearer to bit by bit.
      const far = what === 'jump' || what === 'slide' ? ` (best ${this.span(so)})` : ` (${so} so far)`;
      text = `${item.name}: ${wants(item.need, (m) => this.span(m)).toLowerCase()}${n > 1 && so ? far : ''}`;
    }
    el('garage-note').textContent = text;
  }

  showGarage(deeds: Deeds): void {
    this.deeds = deeds;
    el('garage-count').textContent = `${earned(deeds).size} of ${PRIZES} earned`;
    for (const { item, key, tile } of this.tiles) {
      const open = has(item, deeds);
      tile.setAttribute('aria-pressed', String(this.fitted(key) === item.id));
      tile.setAttribute('aria-disabled', String(!open));
      tile.setAttribute('aria-label', open ? item.name : `${item.name}, locked`);
    }
    this.refreshSecrets();
    this.showFacts();
    this.refreshKnobs();
  }

  private flightHelp(): string {
    if (this.pad) return `Sticks to fly and look, ${l.rt} up, ${l.lt} down, ${l.a} for speed`;
    if (isTouch) return 'Left thumb flies, right thumb looks around';
    return 'W A S D to fly, drag or arrow keys to look, Space up, Q down, Shift for speed';
  }

  private readonly measured = new Map<string, Figures>();

  /** What the car does as it is now, from a run on the test track. */
  private figures(id: CarId): Figures {
    const spec = specOf(this.settings, id);
    const key = JSON.stringify(spec);
    if (key === JSON.stringify(CARS[id].spec)) return CARS[id].figures;
    let f = this.measured.get(key);
    if (!f) {
      f = measure(spec);
      this.measured.set(key, f);
    }
    return f;
  }

  /** Under the shelves for tuning: what it has done to the car. */
  private showFacts(): void {
    const box = el('garage-facts');
    box.hidden = this.bench === 'look';
    if (box.hidden) return;
    const { car, units } = this.settings;
    const now = this.figures(car);
    const own = CARS[car].figures;
    const metric = units === 'kmh';
    const k = metric ? 1 : 1 / 1.60934;
    const rows: [string, (f: Figures) => number, (v: number) => string, less?: boolean][] = [
      ['Top speed', (f) => f.top * k, (v) => `${Math.round(v)} ${metric ? 'km/h' : 'mph'}`],
      [
        `0–${metric ? 100 : 62}`,
        (f) => f.sprint,
        (v) => (Number.isNaN(v) ? 'Never' : `${v.toFixed(1)} s`),
        true,
      ],
      ['Grip', (f) => f.corner, (v) => `${v.toFixed(2)} g`],
      ['Braking', (f) => f.stop, (v) => this.span(v), true],
    ];
    box.replaceChildren(
      ...rows.map(([name, of, say, less]) => {
        const row = document.createElement('div');
        const [v, was] = [of(now), of(own)];
        const more = (v - was) / was;
        const better = less ? more < 0 : more > 0;
        const dd = Object.assign(document.createElement('dd'), { textContent: say(v) });
        if (Number.isNaN(v) || Math.abs(more) > 0.012) dd.className = better ? 'better' : 'worse';
        row.append(Object.assign(document.createElement('dt'), { textContent: name }), dd);
        return row;
      }),
    );
  }

  private buildKnobs(): void {
    for (const k of KNOB_IDS) {
      const { name, unit, low, high } = KNOBS[k];
      const label = document.createElement('label');
      const input = document.createElement('input');
      Object.assign(input, { type: 'number', id: `knob-${k}`, min: low, max: high, step: 'any' });
      input.inputMode = 'decimal';
      input.addEventListener('change', () => {
        const { custom, car } = this.settings;
        const own = readKnobs(specOf({ ...this.settings, custom: {} }, car))[k];
        const next = { ...custom[car] };
        const v = input.valueAsNumber;
        // Left empty, it goes back to what it was.
        if (Number.isNaN(v) || v === own) delete next[k];
        else next[k] = clamp(v, low, high);
        custom[car] = next;
        el('garage-note').textContent = v > high || v < low ? `${name} goes from ${low} to ${high}.` : '';
        this.events.settings();
        this.refreshKnobs();
        this.showFacts();
      });
      label.append(
        Object.assign(document.createElement('span'), { textContent: name }),
        input,
        Object.assign(document.createElement('small'), { textContent: unit }),
      );
      el('knobs').append(label);
    }
    el('boris-reset').addEventListener('click', () => {
      delete this.settings.custom[this.settings.car];
      this.events.settings();
      this.refreshKnobs();
      this.showFacts();
      el('garage-note').textContent = 'As it was.';
    });
    for (const id of ['boris-fly', 'open-flight'])
      el(id).addEventListener('click', () => this.events.flight());
    el('open-studio').addEventListener('click', () => this.events.studio());
    el('flight-drop').addEventListener('click', () => this.events.dropCar());
    el('flight-done').addEventListener('click', () => this.events.leaveFlight());
  }

  private refreshKnobs(): void {
    const { car, custom } = this.settings;
    const now = readKnobs(specOf(this.settings, car));
    for (const k of KNOB_IDS) {
      const input = el<HTMLInputElement>(`knob-${k}`);
      input.value = String(custom[car]?.[k] ?? now[k]);
      input.classList.toggle('made-up', custom[car]?.[k] !== undefined);
    }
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
    for (const p of PLAIN) el<HTMLInputElement>(`paint-${p.id}`).checked = p.id === s.paint;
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
    el<HTMLSelectElement>('set-radio').value = s.onAir ? s.live : s.radio;
    el<HTMLInputElement>('set-music').value = String(Math.round(s.music * 100));
    el('btn-radio').classList.toggle('off', s.radio === 'off' && !s.onAir);
    el('btn-live').classList.toggle('off', !s.onAir);
    el('btn-live').setAttribute('aria-pressed', String(s.onAir));
    el<HTMLInputElement>('set-map').checked = s.map;
    el<HTMLInputElement>('set-stunts').checked = s.stunts;
    el<HTMLInputElement>('set-drift').checked = s.drift;
    el<HTMLInputElement>('set-car-damage').checked = s.carDamage;
    el<HTMLInputElement>('set-scenery-damage').checked = s.sceneryDamage;
    el<HTMLInputElement>('set-online').checked = s.online;
    el<HTMLInputElement>('pick-name').value = s.name;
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
    s.garage.hidden = mode !== 'garage';
    s.flight.hidden = mode !== 'flight';
    s.studio.hidden = mode !== 'studio';
    if (mode === 'flight') el('flight-help').textContent = this.flightHelp();
    s.atlas.hidden = mode !== 'map';
    if (mode !== 'loading' && !s.loading.hidden && !s.loading.classList.contains('done')) {
      s.loading.classList.add('done');
      window.setTimeout(() => (s.loading.hidden = true), 700);
    }
    // Focus lands on the main button for keyboard users, without drawing a ring at everyone else.
    const quiet = { preventScroll: true, focusVisible: false } as FocusOptions;
    if (mode !== 'drive') this.waiting = null;
    if (mode === 'title') {
      el('drive').focus(quiet);
      this.showChosen();
    } else if (mode === 'pause') {
      s.pause.scrollTop = 0;
      el('resume').focus(quiet);
    } else if (mode === 'garage') el('garage-done').focus(quiet);
    else if (mode === 'map') {
      const first = el('race-list').hidden
        ? null
        : el('race-list').querySelector<HTMLElement>('.open button, button');
      (first ?? el('atlas-close')).focus(quiet);
    } else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  /** Marks and numbers round the dial, a thousand revs apart. */
  private buildScale(): void {
    const ns = 'http://www.w3.org/2000/svg';
    const add = (tag: string, props: Record<string, string | number>, text = ''): void => {
      const n = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(props)) n.setAttribute(k, String(v));
      n.textContent = text;
      el('scale').append(n);
    };
    for (let k = 1; k <= 6.51; k += 0.5) {
      const a = (135 + 270 * revsAt(k * 1000)) * (Math.PI / 180);
      const at = (r: number): [string, string] => [
        (100 + r * Math.cos(a)).toFixed(1),
        (100 + r * Math.sin(a)).toFixed(1),
      ];
      const whole = Number.isInteger(k);
      const [[x1, y1], [x2, y2], [x, y]] = [at(79), at(whole ? 71 : 75), at(60)];
      add('path', { d: `M${x1} ${y1}L${x2} ${y2}`, class: whole ? 'whole' : '' });
      if (whole) add('text', { x, y }, String(k));
    }
  }

  private lamps = '';

  /** The little lights in the dial. */
  showLamps(handbrake: boolean, drift: boolean): void {
    const key = `${handbrake}|${drift}`;
    if (key === this.lamps) return;
    this.lamps = key;
    el('lamp-hand').classList.toggle('on', handbrake);
    el('lamp-drift').classList.toggle('on', drift);
  }

  /** `rpm` is what the engine turns at. */
  dash(speed: number, gear: string, rpm: number): void {
    const revs = revsAt(rpm);
    const v = Math.round(speed * this.perUnit);
    if (v !== this.lastSpeed) {
      this.lastSpeed = v;
      this.speed.textContent = String(v);
    }
    if (gear !== this.lastGear) {
      this.lastGear = gear;
      this.gear.textContent = gear;
    }
    this.revs.style.strokeDashoffset = (100 - 100 * clamp(revs, 0, 1)).toFixed(1);
    el('speedo').classList.toggle('hot', revs > 0.9);
  }

  showStudio(state: StudioState): void {
    this.studio.show(state);
  }

  private pad = false;

  /** Shows the controls that go with whatever the driver is using. */
  setDevice(device: Device): void {
    this.pad = device === 'pad';
    this.studio.setDevice(device);
    document.body.classList.toggle('pad', this.pad);
    this.offered = '';
    el('atlas-help').textContent = this.pad
      ? `Right stick to move, ${l.lt} and ${l.rt} to zoom, ${l.b} to close`
      : device === 'touch'
        ? 'Drag to move, pinch to zoom, tap a marker or a road'
        : 'Drag to move, scroll to zoom, click a road for a waypoint, M to close';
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
      ['Map, places and races', l.up],
      ['Horn', l.l3],
      ['Next radio station', l.r3],
      ['Start a race', l.x],
      ['Race the clock', l.y],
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
    const { title, pause, atlas, garage, flight } = this.sections;
    const menu = [title, atlas, garage, flight].find((s) => !s.hidden) ?? pause;
    if (menu.hidden) return;
    const all = [...menu.querySelectorAll<HTMLElement>('button, select, input')].filter(
      (n) => n.offsetParent !== null && n.tabIndex >= 0,
    );
    const at = document.activeElement as HTMLElement | null;
    const focus = (n: HTMLElement): void => {
      n.focus({ preventScroll: true, focusVisible: true } as FocusOptions);
      n.scrollIntoView({ block: 'nearest' });
    };
    if (!at || !all.includes(at)) {
      const first =
        menu === atlas ? all[0] : el(menu === title ? 'drive' : menu === garage ? 'garage-done' : 'resume');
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
      if (!g || g === group(at)) return !g || across;
      const row = all.filter((m) => group(m) === g) as HTMLInputElement[];
      return n === (row.find((m) => m.checked) ?? row[0]);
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
      // From above or below, a row of choices is as wide as all of them.
      const row = !across && n !== from && n instanceof HTMLInputElement && n.type === 'radio';
      const r = ((row && n.closest('fieldset')) || n).getBoundingClientRect();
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
    if (isTouch) el('arrival').classList.remove('show');
    this.hintTimer = window.setTimeout(() => {
      this.hintBox.classList.remove('show');
      this.waiting?.();
    }, seconds * 1000);
  }

  /** Share of the width that the shelves in the garage take up. */
  get shelves(): number {
    const { garage } = this.sections;
    return (garage.firstElementChild as HTMLElement).offsetWidth / Math.max(1, garage.offsetWidth);
  }

  /** Share of the width that the plate with the car's name takes up on the title screen. */
  get plate(): number {
    return this.sections.title.offsetWidth >= 800 ? 0.36 : 0;
  }

  /** How much of the height the controls on the title screen take up. */
  get dock(): number {
    return el('start').offsetHeight / Math.max(1, this.sections.title.offsetHeight);
  }
}
