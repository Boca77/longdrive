/** Time of day and weather: what they do to the light, the sky and the air, and the change between them. */
import {
  type Color,
  type HemisphereLight,
  type Mesh,
  PMREMGenerator,
  Scene,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { clamp01, lerp, smoothstep } from '../core/math';
import type { TimeOfDay, Weather } from '../game/settings';
import { type Rgb, rgb } from './geo';
import { AIR, LIGHT } from './light';
import { Clouds } from './clouds';
import { createSky, createStreet } from './sky';
import type { Sun } from './sun';

type Three = readonly [number, number, number];

/** Everything about one moment that can be blended into another. */
export interface Look {
  sunDir: Three;
  sun: Three;
  sunIntensity: number;
  skyFill: Three;
  groundFill: Three;
  fillIntensity: number;
  zenith: Three;
  upper: Three;
  horizon: Three;
  glow: Three;
  cloudLit: Three;
  cloudDim: Three;
  disc: Three;
  discEdge: readonly [number, number];
  stars: number;
  cover: number;
  shade: number;
  haze: number;
  lamps: number;
  wet: number;
  snow: number;
  /** How hard it rains and snows, 0..1. */
  rain: number;
  flakes: number;
  wind: number;
  /** Share of the dry grip that tyres keep. */
  grip: number;
}

const SUN_EDGE = [0.99935, 0.99965] as const;
const k = (hex: number, by = 1): Rgb => rgb(hex).map((v) => v * by) as unknown as Rgb;

type Hour = Omit<Look, 'cover' | 'shade' | 'wet' | 'snow' | 'rain' | 'flakes' | 'wind' | 'grip'>;

const HOURS: Record<TimeOfDay, Hour> = {
  morning: {
    sunDir: [0.86, 0.34, -0.4],
    sun: k(0xffdcb4),
    sunIntensity: 4.4,
    skyFill: k(0xb3bfd6),
    groundFill: k(0x988870),
    fillIntensity: 1.7,
    zenith: k(0x3b6fb0),
    upper: k(0x86b0dc),
    horizon: k(0xdcdde0),
    glow: k(0xffdcb0, 0.8),
    cloudLit: [1.5, 1.27, 1.04],
    cloudDim: [0.5, 0.57, 0.72],
    disc: [30, 24, 16],
    discEdge: SUN_EDGE,
    stars: 0,
    haze: 1.7,
    lamps: 0,
  },
  midday: {
    sunDir: [-0.3, 0.9, 0.32],
    sun: k(0xfff6ea),
    sunIntensity: 6,
    skyFill: k(0xb9c5d9),
    groundFill: k(0x9e9380),
    fillIntensity: 1.55,
    zenith: k(0x24569c),
    upper: k(0x4d8bd0),
    horizon: k(0xbcd3e8),
    glow: k(0xfff6e4, 0.5),
    cloudLit: [1.62, 1.58, 1.5],
    cloudDim: [0.5, 0.6, 0.77],
    disc: [40, 38, 34],
    discEdge: SUN_EDGE,
    stars: 0,
    haze: 0.75,
    lamps: 0,
  },
  afternoon: {
    sunDir: LIGHT.sunDir.toArray(),
    sun: LIGHT.sun.toArray() as [number, number, number],
    sunIntensity: LIGHT.sunIntensity,
    skyFill: LIGHT.skyFill.toArray() as [number, number, number],
    groundFill: LIGHT.groundFill.toArray() as [number, number, number],
    fillIntensity: LIGHT.fillIntensity,
    zenith: LIGHT.zenith.toArray() as [number, number, number],
    upper: LIGHT.upper.toArray() as [number, number, number],
    horizon: LIGHT.horizon.toArray() as [number, number, number],
    glow: LIGHT.glow.toArray() as [number, number, number],
    cloudLit: [1.6, 1.46, 1.28],
    cloudDim: [0.5, 0.58, 0.74],
    disc: [36, 32, 25],
    discEdge: SUN_EDGE,
    stars: 0,
    haze: 1,
    lamps: 0,
  },
  sunset: {
    sunDir: [-0.9, 0.23, 0.26],
    sun: k(0xffa968),
    sunIntensity: 4,
    skyFill: k(0x98a4d4),
    groundFill: k(0x8a7468),
    fillIntensity: 1.35,
    zenith: k(0x2c4f8c),
    upper: k(0x8396bc),
    horizon: k(0xf2bd8c),
    glow: k(0xff9450, 0.9),
    cloudLit: [1.75, 0.95, 0.52],
    cloudDim: [0.36, 0.33, 0.46],
    disc: [30, 15, 5],
    discEdge: SUN_EDGE,
    stars: 0.06,
    haze: 1.15,
    lamps: 0.55,
  },
  night: {
    sunDir: [-0.62, 0.5, -0.6],
    sun: k(0xaec4ff),
    sunIntensity: 0.7,
    skyFill: k(0x7084bc),
    groundFill: k(0x6e6258),
    fillIntensity: 0.62,
    zenith: k(0x070c1e),
    upper: k(0x101a38),
    horizon: k(0x3a3c4e),
    glow: k(0x5a74b8, 0.25),
    cloudLit: [0.12, 0.14, 0.21],
    cloudDim: [0.035, 0.042, 0.07],
    disc: [2.1, 2.2, 2.3],
    discEdge: [0.99918, 0.99928],
    stars: 1,
    haze: 0.9,
    lamps: 1,
  },
};

interface Sky {
  /** How far cloud has closed over, and what is then left of the sun, the fill and the sky's light. */
  cover: number;
  sun: number;
  fill: number;
  dim: number;
  haze: number;
  lamps: number;
  wet?: number;
  snow?: number;
  rain?: number;
  flakes?: number;
  wind: number;
  grip: number;
}

const SKIES: Record<Weather, Sky> = {
  clear: { cover: 0, sun: 1, fill: 1, dim: 1, haze: 1, lamps: 0, wind: 1, grip: 1 },
  cloudy: { cover: 1, sun: 0.3, fill: 1.12, dim: 0.86, haze: 1.5, lamps: 0.1, wind: 1.2, grip: 1 },
  fog: { cover: 1, sun: 0.2, fill: 1.16, dim: 0.88, haze: 11, lamps: 0.5, wind: 0.35, grip: 0.96 },
  rain: {
    cover: 1,
    sun: 0.16,
    fill: 0.95,
    dim: 0.58,
    haze: 2.8,
    lamps: 0.45,
    wet: 1,
    rain: 0.55,
    wind: 1.3,
    grip: 0.87,
  },
  storm: {
    cover: 1,
    sun: 0.08,
    fill: 0.72,
    dim: 0.32,
    haze: 3.2,
    lamps: 0.8,
    wet: 1,
    rain: 1,
    wind: 2.1,
    grip: 0.81,
  },
  snow: {
    cover: 1,
    sun: 0.3,
    fill: 1.2,
    dim: 1.12,
    haze: 3.4,
    lamps: 0.4,
    snow: 1,
    flakes: 1,
    wind: 0.6,
    grip: 0.68,
  },
};

const mix3 = (a: Three, b: Three, t: number): Three => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
];
const times = (a: Three, by: number): Three => [a[0] * by, a[1] * by, a[2] * by];
const luma = (c: Three): number => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;

/** What a time of day looks like in some weather. */
export function look(time: TimeOfDay, weather: Weather): Look {
  const h = HOURS[time];
  const s = SKIES[weather];
  // Closed cloud evens the sky out into one soft grey that remembers the colour of the hour.
  const mean = mix3(h.upper, h.horizon, 0.55);
  const l = luma(mean) * s.dim;
  const grey = mix3(times(mean, s.dim), [l * 0.93, l * 0.99, l * 1.1], 0.72);
  const under = (c: Three, bright: number): Three => mix3(c, times(grey, bright), s.cover);
  const open = 1 - s.cover;
  // Fog is the same colour whichever way you look.
  const flat = weather === 'fog' ? 1 : 0;
  return {
    ...h,
    sunIntensity: h.sunIntensity * s.sun,
    sun: mix3(h.sun, [1, 0.97, 0.93], s.cover * 0.5),
    fillIntensity: h.fillIntensity * s.fill,
    skyFill: mix3(h.skyFill, times([1, 1.03, 1.1], luma(h.skyFill)), s.cover * 0.6),
    groundFill: mix3(h.groundFill, times([1, 1, 1.02], luma(h.groundFill)), s.cover * 0.45),
    zenith: under(h.zenith, lerp(0.72, 1, flat)),
    upper: under(h.upper, lerp(0.86, 1, flat)),
    horizon: under(h.horizon, 1),
    glow: times(h.glow, lerp(0.12, 1, open)),
    cloudLit: under(h.cloudLit, 1),
    cloudDim: under(h.cloudDim, lerp(0.8, 1, flat)),
    disc: times(h.disc, open),
    stars: h.stars * open,
    cover: s.cover * (1 - flat),
    shade: time === 'night' ? 0 : 0.3 * open,
    haze: h.haze ** 0.5 * s.haze * (s.cover ? 1 : h.haze ** 0.5),
    lamps: Math.max(h.lamps, s.lamps),
    wet: s.wet ?? 0,
    snow: s.snow ?? 0,
    rain: s.rain ?? 0,
    flakes: s.flakes ?? 0,
    wind: s.wind,
    grip: s.grip,
  };
}

function between(a: Look, b: Look, t: number): Look {
  const out: Record<string, unknown> = {};
  for (const [key, from] of Object.entries(a)) {
    const to = b[key as keyof Look];
    out[key] = Array.isArray(from)
      ? from.map((v: number, i) => lerp(v, (to as readonly number[])[i]!, t))
      : lerp(from as number, to as number, t);
  }
  return out as unknown as Look;
}

const NOON = look('afternoon', 'clear');
/** Roughly the light that falls on something out in the open. */
const daylight = (l: Look): Three => [
  l.sun[0] * l.sunIntensity * 0.42 + l.skyFill[0] * l.fillIntensity,
  l.sun[1] * l.sunIntensity * 0.42 + l.skyFill[1] * l.fillIntensity,
  l.sun[2] * l.sunIntensity * 0.42 + l.skyFill[2] * l.fillIntensity,
];
const BRIGHTEST = daylight(NOON);

/** How long the sky takes to change, seconds. */
const CHANGE = 1.8;

/** Owns the light of the scene, and moves it from one choice to the next. */
export class Atmosphere {
  /** What holds right now, part-way through a change too. */
  now: Look = NOON;
  /** Thunder on its way: seconds until it arrives, and how near it struck, 0..1. */
  onThunder: (delay: number, near: number) => void = () => undefined;
  /** Spares people the flashes. */
  calm = false;
  private from = NOON;
  private to = NOON;
  private t = 1;
  private chosen = '';
  private flash = 0;
  private nextStrike = 4;
  private again = 0;
  private reflected: WebGLRenderTarget | null = null;
  private halfway = false;
  private readonly pmrem: PMREMGenerator;
  private readonly dome = new Scene();
  private readonly clouds: Clouds;

  constructor(
    renderer: WebGLRenderer,
    private readonly scene: Scene,
    private readonly sun: Sun,
    private readonly fill: HemisphereLight,
    /** Whether the graphics card has time for the better clouds. */
    fine = true,
  ) {
    this.pmrem = new PMREMGenerator(renderer);
    this.clouds = new Clouds(renderer, fine);
    this.dome.add(createSky(), createStreet());
    scene.environmentIntensity = 1;
    scene.background = LIGHT.horizon;
  }

  /** Chooses the hour and the weather; `sudden` skips the change. */
  set(time: TimeOfDay, weather: Weather, sudden = false): void {
    const key = `${time} ${weather}`;
    if (key === this.chosen) return;
    this.chosen = key;
    this.from = this.now;
    this.to = look(time, weather);
    this.t = sudden ? 1 : 0;
    this.halfway = false;
    this.nextStrike = 2.5;
    if (!sudden) return;
    this.now = this.to;
    this.write();
    this.clouds.light(LIGHT.sunDir, true);
    this.reflect();
  }

  /** `live` is false while the world holds still; the light may still change then. */
  update(dt: number, live: boolean): void {
    let changed = false;
    this.clouds.update(dt);
    if (this.t < 1) {
      this.t = Math.min(1, this.t + dt / CHANGE);
      this.now = this.t === 1 ? this.to : between(this.from, this.to, smoothstep(0, 1, this.t));
      changed = true;
    }
    if (live) changed = this.lightning(dt) || changed;
    if (!changed) return;
    this.write();
    if (this.t === 1) this.clouds.light(LIGHT.sunDir, false);
    // Reflections are costly to work out, so they catch up in two steps.
    if (this.t === 1 ? this.halfway || this.reflected === null : this.t > 0.5 && !this.halfway) {
      this.halfway = this.t < 1;
      if (this.flash < 0.02) this.reflect();
    }
  }

  /** Now and then a strike, with a second flicker after some. Never a rapid series. */
  private lightning(dt: number): boolean {
    const stormy = this.now.rain > 0.9;
    const was = this.flash;
    this.flash = Math.max(0, this.flash - dt * (0.6 + this.flash * 4));
    if (stormy) {
      this.nextStrike -= dt;
      if (this.nextStrike < 0) {
        this.nextStrike = 7 + Math.random() * 12;
        const near = Math.random();
        if (!this.calm) this.flash = 0.45 + 0.55 * near;
        this.again = near > 0.5 ? 0.45 : 0;
        this.onThunder(0.5 + (1 - near) * 2.6, near);
      }
      if (this.again > 0) {
        this.again -= dt;
        if (this.again <= 0 && !this.calm) this.flash = Math.max(this.flash, 0.5);
      }
    }
    return was > 0 || this.flash > 0;
  }

  private write(): void {
    const { now: n, flash } = this;
    const paint = (c: Color, v: Three, by = 1): void => void c.setRGB(v[0] * by, v[1] * by, v[2] * by);
    const sky = 1 + flash * 2.4;
    LIGHT.sunDir.set(...n.sunDir).normalize();
    paint(LIGHT.sun, n.sun);
    LIGHT.sunIntensity = n.sunIntensity;
    paint(LIGHT.zenith, n.zenith, sky);
    paint(LIGHT.upper, n.upper, sky);
    paint(LIGHT.horizon, n.horizon, sky);
    paint(LIGHT.glow, n.glow);
    this.sun.position.copy(LIGHT.sunDir);
    this.sun.color.copy(LIGHT.sun);
    this.sun.intensity = n.sunIntensity;
    AIR.uSunLight.value.copy(LIGHT.sun).multiplyScalar(n.sunIntensity);
    paint(this.fill.color, n.skyFill);
    paint(this.fill.groundColor, n.groundFill);
    this.fill.intensity = n.fillIntensity + flash * 1.8;

    paint(AIR.uCloudLit.value, n.cloudLit, sky);
    paint(AIR.uCloudDim.value, n.cloudDim, sky);
    paint(AIR.uDisc.value, n.disc);
    AIR.uDiscEdge.value.set(...n.discEdge);
    AIR.uHaze.value = n.haze;
    AIR.uCover.value = n.cover;
    AIR.uShade.value = n.shade;
    AIR.uStars.value = n.stars;
    AIR.uWet.value = n.wet;
    AIR.uSnow.value = n.snow;
    AIR.uLamps.value = clamp01(n.lamps);
    const day = daylight(n);
    AIR.uDay.value.setRGB(
      day[0] / BRIGHTEST[0] + flash * 0.4,
      day[1] / BRIGHTEST[1] + flash * 0.4,
      day[2] / BRIGHTEST[2] + flash * 0.45,
    );
  }

  /** Works out what shiny things see. */
  private reflect(): void {
    const old = this.reflected;
    this.reflected = this.pmrem.fromScene(this.dome, 0, 0.1, 10, { size: 256 });
    this.scene.environment = this.reflected.texture;
    old?.dispose();
  }

  dispose(): void {
    this.reflected?.dispose();
    this.clouds.dispose();
    this.pmrem.dispose();
    for (const o of this.dome.children) (o as Mesh).geometry.dispose();
  }
}
