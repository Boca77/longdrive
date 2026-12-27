/**
 * What everybody knows in San Francisco, put up by hand. Outlines are those of the map, heights are those that are
 * published, and fronts are after photographs on Mapillary. What cannot be seen from the street is a guess.
 */
import { BLANK } from '../render/city/facade';
import { blend, frame, type GeoBuilder, type P3, rgb, type Rgb, shade } from '../render/geo';
import { figure } from './figures';
import { rod } from './kit';
import { Lay, type Lie, LIFT, TILE } from './lie';
import { type Builder, columns, cornice, from, onWalls, pediment, type Spot, within } from './masonry';
import { clear } from './monuments';
import { type Plot, walls, type Yard } from './raise';
import { signOn } from './signs';
import type { Tile } from './tile';

const QUARTZ = rgb(0xe9e6de);
const PANE = rgb(0x39464e);
const SHADOW = rgb(0x24282b);
const CREAM = rgb(0xe6dfcf);
const GRANITE = rgb(0xb9b6ae);
const FERRY = rgb(0xc3c0b6);
const LIME = rgb(0xbcb09b);
const BRICK = rgb(0x6e4036);
const STEEL = rgb(0x2f4a44);
const PEARL = rgb(0xdfe3e4);
const GILT = rgb(0xd2a640);
const SILVER = rgb(0x8f9799);

/** Where a place in the world lies, seen from a plot. */
const local = (p: Spot, x: number, z: number): [number, number] => {
  const [c, s] = [Math.cos(p.angle), Math.sin(p.angle)];
  return [(x - p.x) * c + (z - p.z) * s, (z - p.z) * c - (x - p.x) * s];
};

/** The same on all four sides of something square: v points out. */
function four(g: GeoBuilder, x: number, z: number, angle: number, draw: (g: GeoBuilder, k: number) => void) {
  for (let k = 0; k < 4; k++) {
    g.at = frame(x, 0, z, angle + (k * Math.PI) / 2);
    draw(g, k);
  }
  g.reset();
}

const pane = (g: GeoBuilder, u0: number, y0: number, u1: number, y1: number, v: number, c: Rgb): void =>
  g.quad([u0, y0, v], [u1, y0, v], [u1, y1, v], [u0, y1, v], c);

/** An opening with a round head, laid on a wall. */
function arch(g: GeoBuilder, m: number, r: number, y0: number, spring: number, v: number, c: Rgb): void {
  pane(g, m - r, y0, m + r, spring, v, c);
  const n = 8;
  const at = (k: number): P3 => [
    m + Math.cos((k / n) * Math.PI) * r,
    spring + Math.sin((k / n) * Math.PI) * r,
    v,
  ];
  for (let k = 0; k < n; k++) g.tri([m, spring, v], at(k), at(k + 1), c);
}

/** An opening that ends in a point. */
function lancet(g: GeoBuilder, m: number, r: number, y0: number, top: number, v: number, c: Rgb): void {
  const spring = top - r * 1.7;
  pane(g, m - r, y0, m + r, spring, v, c);
  g.quad([m - r, spring, v], [m, spring, v], [m, top, v], [m - r * 0.62, top - r * 0.72, v], c);
  g.quad([m, spring, v], [m + r, spring, v], [m + r * 0.62, top - r * 0.72, v], [m, top, v], c);
}

/** The Transamerica Pyramid: 260 metres, 48 floors, and two ears that hold lifts and stairs. */
const pyramid: Builder = (y, p) => {
  const g = y.solid;
  const [y0, top, half] = [p.low, p.low + 260, (p.long + p.wide) / 2];
  const wide = (h: number): number => half * (1 - (h - y0) / (top - y0));
  const [foot, last] = [y0 + 15, y0 + 197];
  const floors = 46;
  four(g, p.x, p.z, p.angle, () => {
    const band = (a: number, b: number, out: number, c: Rgb): void => {
      const [w0, w1] = [wide(a) + out, wide(b) + out];
      g.quad([-w0, a, w0], [w0, a, w0], [w1, b, w1], [-w1, b, w1], c);
    };
    band(foot, last, 0, QUARTZ);
    for (let i = 0; i < floors; i++) {
      const at = (k: number): number => foot + ((last - foot) * (i + k)) / floors;
      const [a, b] = [at(0.3), at(0.82)];
      const [w0, w1] = [wide(a) - 0.9, wide(b) - 0.9];
      const n = Math.max(1, Math.round((w0 * 2) / 3.3));
      for (let k = 0; k < n; k++) {
        const [l, r] = [(k + 0.12) / n, (k + 0.88) / n].map((t) => t * 2 - 1) as [number, number];
        const [v0, v1] = [wide(a) + 0.06, wide(b) + 0.06];
        g.quad([l * w0, a, v0], [r * w0, a, v0], [r * w1, b, v1], [l * w1, b, v1], PANE);
      }
    }
    // The spire is covered with slats of aluminium.
    band(last, top, 0, SILVER);
    for (let h = last + 1; h < top - 6; h += 3) band(h, h + 1.2, 0.08, shade(SILVER, 0.7));
    // It stands on legs that lean against each other.
    const n = 5;
    const w = wide(foot);
    for (let k = 0; k < n; k++) {
      const [l, r] = [-half + (k * 2 * half) / n, -half + ((k + 1) * 2 * half) / n];
      const [a, b] = [-w + (k * 2 * w) / n, -w + ((k + 1) * 2 * w) / n];
      const m = (l + r) / 2;
      g.beam([m, y0 - 1.5, half - 0.6], [a + 0.6, foot + 0.4, w - 0.5], 0.75, QUARTZ);
      g.beam([m, y0 - 1.5, half - 0.6], [b - 0.6, foot + 0.4, w - 0.5], 0.75, QUARTZ);
    }
    const hall = half - 7;
    pane(g, -hall, y0 - 1, hall, foot, hall, PANE);
    for (let u = -hall; u <= hall; u += 3) pane(g, u - 0.1, y0 - 1, u + 0.1, foot, hall + 0.05, GRANITE);
    g.quad([-w, foot, w], [-w, foot, 0], [w, foot, 0], [w, foot, w], shade(QUARTZ, 0.6));
  });
  // One ear looks east, the other west.
  const [east] = local(p, p.x + 10, p.z);
  const turn = Math.abs(east) > 7 ? 0 : Math.PI / 2;
  const [start, stop] = [y0 + 112, y0 + 199];
  const out = wide(start) + 0.4;
  g.at = frame(p.x, 0, p.z, p.angle + turn);
  for (const s of [-1, 1]) {
    const [a, b] = [s > 0 ? wide(stop) * 0.5 : -out, s > 0 ? out : -wide(stop) * 0.5];
    g.box(a, start, -3.6, b, stop, 3.6, QUARTZ, { top: SILVER });
  }
  g.reset();
  y.stop(p, y0 + 60);
};

/** Coit Tower: 64 metres of fluted concrete, with arches round the top. */
const coit: Builder = (y, p) => {
  const g = y.solid;
  const y0 = p.low;
  const hall = p.high + 9.5;
  y.round(p.rings, y0 - 1, hall, 0, 1, BLANK, 3, CREAM);
  y.cap(p.rings, hall, shade(CREAM, 0.85));
  cornice(y, p.rings, hall - 0.8, 0.8, 0.25, CREAM);
  onWalls(y, p.rings, 3.2, (h, l) => pane(h, -l * 0.18, p.high + 2.5, l * 0.18, p.high + 7, 0.06, PANE));
  const top = p.high + 64;
  g.cylinder(p.x, hall, p.z, 5.35, top - 9, 5.05, 32, shade(CREAM, 0.9), { cap: false });
  for (let k = 0; k < 24; k++) {
    g.at = frame(p.x, 0, p.z, (k / 24) * Math.PI * 2);
    g.box(-0.42, hall, 4.9, 0.42, top - 9, 5.5, CREAM);
  }
  g.reset();
  g.cylinder(p.x, top - 9, p.z, 5.6, top - 7.6, 5.6, 32, CREAM);
  g.cylinder(p.x, top - 7.6, p.z, 5.2, top - 1.2, 5.2, 32, CREAM, { cap: false });
  for (let k = 0; k < 8; k++) {
    g.at = frame(p.x, 0, p.z, (k / 8) * Math.PI * 2 + p.angle);
    arch(g, 0, 1.15, top - 7.2, top - 3.4, 5.24, SHADOW);
  }
  g.reset();
  g.cylinder(p.x, top - 1.2, p.z, 5.5, top, 5.5, 32, CREAM, { capColor: shade(CREAM, 0.6) });
  y.stop(p, hall);
  y.block(p.x, p.z, 4.6, 4.6, p.angle, y0, top);
};

/** The outline moved towards its middle. */
const shrunk = (p: Plot, k: number): Plot['rings'] =>
  p.rings.map((r) => r.map((v, i) => (i % 2 ? p.z + (v - p.z) * k : p.x + (v - p.x) * k)));

/** Salesforce Tower: 326 metres that get slimmer all the way, and a crown one can see through. */
const salesforce: Builder = (y, p) => {
  const [y0, high, crown] = [p.low, 326, 281];
  const slim = (h: number): number => 1 - 0.34 * (h / high) ** 2.4;
  const n = 30;
  for (let i = 0; i < n; i++) {
    const [a, b] = [(crown * i) / n, (crown * (i + 1)) / n];
    const ring = shrunk(p, slim(a));
    y.round(ring, y0 + a - (i ? 0 : 1), y0 + b, i * 2, i * 2 + 2, 0, 5, rgb(0x9fb4bd));
    y.cap(ring, y0 + b, PEARL);
    y.round(shrunk(p, slim(a) + 0.006), y0 + b - 0.7, y0 + b, 0, 1, BLANK, 5, PEARL);
  }
  const g = y.solid;
  for (let h = crown; h < high; h += 3) {
    const ring = shrunk(p, slim(h));
    y.round(ring, y0 + h + 1.1, y0 + h + 3, 0, 1, BLANK, 5, blend(PEARL, SILVER, (h - crown) / 90));
    y.round(shrunk(p, slim(h) - 0.02), y0 + h, y0 + h + 1.1, 0, 1, BLANK, 5, shade(SILVER, 0.72));
  }
  y.cap(shrunk(p, slim(high) - 0.02), y0 + high - 2, shade(SILVER, 0.6));
  // Slim fins of white from the ground up.
  const [r] = p.rings as [Float32Array];
  for (let i = 0; i < r.length; i += 2)
    for (let j = 0; j < 8; j++) {
      const at = (k: number): P3 => {
        const h = (high * k) / 8;
        const s = slim(h) + 0.006;
        return [p.x + (r[i]! - p.x) * s, y0 + h, p.z + (r[i + 1]! - p.z) * s];
      };
      g.beam(at(j), at(j + 1), 0.16, PEARL);
    }
  y.stop(p, y0 + 60);
};

/** 555 California Street: dark red granite, in bays like those of the houses here. */
const california: Builder = (y, p) => {
  const c = rgb(0x6d4a40);
  const top = p.low + 237;
  y.round(p.rings, p.low - 1, p.low + 9, 0, 1, BLANK, 4, shade(c, 0.6));
  y.round(p.rings, p.low + 9, top, 1, 53, 3, 4, c);
  y.cap(p.rings, top - 0.6, shade(c, 0.55));
  y.stop(p, p.low + 60);
};

/** The Ferry Building: two rows of arches along the Embarcadero, and a tower like that of Seville. */
const ferry: Builder = (y, p) => {
  const g = y.solid;
  const [y0, top] = [p.low, p.high + 15];
  y.round(p.rings, y0 - 1, top, 0, 1, BLANK, 3, FERRY);
  y.round(p.rings, top, top + 1, 0, 1, BLANK, 3, shade(FERRY, 1.05));
  y.cap(p.rings, top + 0.4, shade(FERRY, 0.72));
  cornice(y, p.rings, top - 0.9, 0.9, 0.7, shade(FERRY, 1.06));
  cornice(y, p.rings, p.high + 7.4, 0.5, 0.3, shade(FERRY, 1.06));
  onWalls(y, p.rings, 5, (w, l) => {
    const n = Math.max(1, Math.round(l / 6.1));
    for (let k = 0; k < n; k++) {
      const m = -l / 2 + ((k + 0.5) * l) / n;
      arch(w, m, 2.45, p.high + 0.1, p.high + 4.1, 0.05, shade(FERRY, 1.08));
      arch(w, m, 2.1, p.high + 0.1, p.high + 4.1, 0.09, SHADOW);
      arch(w, m, 1.95, p.high + 8.7, p.high + 11.5, 0.05, shade(FERRY, 1.08));
      arch(w, m, 1.6, p.high + 8.8, p.high + 11.5, 0.09, PANE);
      for (const u of [-0.55, 0.55])
        pane(w, m + u - 0.07, p.high + 8.8, m + u + 0.07, p.high + 12.7, 0.12, FERRY);
      pane(w, m - 1.6, p.high + 11.4, m + 1.6, p.high + 11.55, 0.12, FERRY);
    }
  });
  // Light comes in through the roof, all along the nave.
  within(y, p, top + 0.4, (h) => {
    const [l, w] = [p.long - 12, 6];
    const glass = rgb(0x8fa3a8);
    h.quad([-l, 0, w], [l, 0, w], [l, 4.6, 0], [-l, 4.6, 0], glass);
    h.quad([l, 0, -w], [-l, 0, -w], [-l, 4.6, 0], [l, 4.6, 0], glass);
    h.tri([l, 0, w], [l, 0, -w], [l, 4.6, 0], FERRY);
    h.tri([-l, 0, -w], [-l, 0, w], [-l, 4.6, 0], FERRY);
  });
  const [x, z] = [1219, -826];
  const white = rgb(0xe3e2dc);
  const base = p.high;
  const tier = (half: number, a: number, b: number, draw?: (g: GeoBuilder) => void): void =>
    four(g, x, z, p.angle, () => {
      g.quad([-half, a, half], [half, a, half], [half, b, half], [-half, b, half], shade(white, 0.94), white);
      g.box(-half - 0.5, b - 0.7, half - 0.2, half + 0.5, b, half + 0.5, white, { bottom: true });
      g.tri([0, b, 0], [-half - 0.5, b, half + 0.5], [half + 0.5, b, half + 0.5], shade(white, 0.85));
      draw?.(g);
    });
  tier(4.9, base, base + 47, () => {
    // The clock is nearly seven metres across.
    const at = (k: number, r: number, v: number): P3 => [
      Math.cos((k * Math.PI) / 12) * r,
      base + 40.5 + Math.sin((k * Math.PI) / 12) * r,
      v,
    ];
    for (let k = 0; k < 24; k++) {
      g.tri([0, base + 40.5, 4.96], at(k, 3.5, 4.96), at(k + 1, 3.5, 4.96), SHADOW);
      g.tri([0, base + 40.5, 5], at(k, 3.15, 5), at(k + 1, 3.15, 5), QUARTZ);
      if (k % 2 === 0) g.beam(at(k, 2.45, 5.02), at(k, 3, 5.02), 0.09, SHADOW);
    }
    g.beam([0, base + 40.5, 5.06], [1.5, base + 41.6, 5.06], 0.12, SHADOW);
    g.beam([0, base + 40.5, 5.06], [-0.9, base + 43.1, 5.06], 0.09, SHADOW);
    for (const h of [19, 25, 31])
      for (const u of [-2, 0, 2]) pane(g, u - 0.4, base + h, u + 0.4, base + h + 2.6, 4.95, PANE);
  });
  tier(4.1, base + 47, base + 55, () =>
    [-2.3, 0, 2.3].forEach((u) => arch(g, u, 0.8, base + 48, base + 52, 4.16, SHADOW)),
  );
  tier(3.1, base + 55, base + 61, () =>
    [-1.2, 1.2].forEach((u) => arch(g, u, 0.7, base + 56, base + 58.6, 3.16, SHADOW)),
  );
  tier(2.1, base + 61, base + 66, () => arch(g, 0, 0.8, base + 61.8, base + 63.8, 2.16, SHADOW));
  y.dome(x, base + 66, z, 1.9, white, 1.3, 12);
  g.cylinder(x, base + 68, z, 0.14, base + 75, 0.06, 6, white);
  y.stop(p, top);
};

/** City Hall: a palace of grey granite round two courts, and a dome 94 metres high. */
const cityHall: Builder = (y, p) => {
  const g = y.solid;
  const [y0, base] = [p.low, p.high];
  const top = base + 25;
  y.round(p.rings, y0 - 1, base + 7, 0, 1, 4, 6, shade(GRANITE, 0.94));
  y.round(p.rings, base + 7, top, 1, 4, 4, 6, GRANITE);
  y.round(p.rings, top, top + 1.4, 0, 1, BLANK, 6, GRANITE);
  y.cap(p.rings, top + 0.3, shade(GRANITE, 0.7));
  cornice(y, p.rings, base + 6.6, 0.7, 0.35, shade(GRANITE, 1.05));
  cornice(y, p.rings, top - 1.3, 1.3, 0.8, shade(GRANITE, 1.05));
  onWalls(y, [p.rings[0]!], 14, (h, l) => {
    columns(h, -l / 2 + 1.6, l / 2 - 1.6, 0.55, Math.round(l / 4.4), base + 7.3, base + 19, 0.62, GRANITE);
    h.box(-l / 2, base + 19, 0, l / 2, base + 20, 1.3, shade(GRANITE, 1.04), { bottom: true });
  });
  // A portico to the plaza, and another to Van Ness Avenue.
  within(y, p, 0, (h) => {
    for (const s of [-1, 1]) {
      const w = s * (p.wide + 0.6);
      h.box(
        -15,
        base - 1,
        Math.min(w, w - s * 4),
        15,
        base + 7,
        Math.max(w, w - s * 4),
        shade(GRANITE, 0.96),
      );
      columns(h, -13, 13, w - s * 1.2, 7, base + 7, base + 20, 0.85, GRANITE);
      h.box(-15, base + 20, Math.min(w, w - s * 4), 15, base + 22.4, Math.max(w, w - s * 4), GRANITE, {
        bottom: true,
      });
      pediment(h, -15.4, 15.4, w - s * 6, w, base + 22.4, 5.6, GRANITE, shade(GRANITE, 0.7));
      for (const u of [-8.6, -4.3, 0, 4.3, 8.6]) {
        h.at = frame(p.x, 0, p.z, p.angle + (s > 0 ? 0 : Math.PI));
        arch(h, u, 1.2, base, base + 4, Math.abs(w) + 0.05, SHADOW);
        h.at = frame(p.x, 0, p.z, p.angle);
      }
    }
    // What carries the dome.
    h.box(-19, top, -19, 19, base + 33, 19, GRANITE, { top: shade(GRANITE, 0.75) });
  });
  const lead = rgb(0x7f8a8c);
  g.cylinder(p.x, base + 33, p.z, 17, base + 36, 17, 32, GRANITE);
  g.cylinder(p.x, base + 36, p.z, 13.2, base + 50, 13.2, 32, shade(GRANITE, 0.86), { cap: false });
  for (let k = 0; k < 24; k++) {
    const a = ((k + 0.5) / 24) * Math.PI * 2;
    g.cylinder(
      p.x + Math.cos(a) * 15.6,
      base + 36,
      p.z + Math.sin(a) * 15.6,
      0.7,
      base + 47,
      0.6,
      8,
      GRANITE,
    );
    g.at = frame(p.x, 0, p.z, a);
    arch(g, 0, 1, base + 37.4, base + 43, 13.26, PANE);
  }
  g.reset();
  g.cylinder(p.x, base + 47, p.z, 16.6, base + 48.6, 16.8, 32, GRANITE);
  g.cylinder(p.x, base + 48.6, p.z, 14, base + 54, 13.8, 32, GRANITE);
  y.dome(p.x, base + 54, p.z, 13.6, lead, 1.32, 32);
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    for (let j = 0; j < 6; j++) {
      const at = (i: number): P3 => {
        const b = (i / 6) * 1.36;
        return [
          p.x + Math.cos(a) * Math.cos(b) * 13.7,
          base + 54 + Math.sin(b) * 13.7 * 1.32,
          p.z + Math.sin(a) * Math.cos(b) * 13.7,
        ];
      };
      g.beam(at(j), at(j + 1), 0.24, GILT);
    }
  }
  g.cylinder(p.x, base + 71, p.z, 3.4, base + 73, 3.4, 16, GILT);
  g.cylinder(p.x, base + 73, p.z, 2.1, base + 81, 2, 12, GRANITE, { cap: false });
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    g.cylinder(p.x + Math.cos(a) * 2.7, base + 73, p.z + Math.sin(a) * 2.7, 0.28, base + 80, 0.28, 6, GILT);
  }
  g.cylinder(p.x, base + 81, p.z, 3, base + 87, 0.7, 12, GILT);
  g.cylinder(p.x, base + 87, p.z, 0.6, base + 94, 0.05, 8, GILT);
  y.stop(p, top);
};

/** A gable that stands up along the length of a plot. */
function ridge(
  y: Yard,
  p: Spot,
  u0: number,
  u1: number,
  w: number,
  low: number,
  high: number,
  wall: Rgb,
  roof: Rgb,
) {
  within(y, p, 0, (g) => {
    g.quad([u0, low, w], [u1, low, w], [u1, high, 0], [u0, high, 0], roof);
    g.quad([u1, low, -w], [u0, low, -w], [u0, high, 0], [u1, high, 0], roof);
    g.tri([u1, low, w], [u1, low, -w], [u1, high, 0], wall);
    g.tri([u0, low, -w], [u0, low, w], [u0, high, 0], wall);
  });
}

/** Grace Cathedral: French Gothic in concrete, its towers to the east, over the steps on Taylor Street. */
const grace: Builder = (y, p) => {
  const g = y.solid;
  const base = p.high;
  const roof = rgb(0x6f716c);
  y.round(p.rings, p.low - 1, base + 17, 0, 1, BLANK, 2, LIME);
  y.cap(p.rings, base + 17, roof);
  cornice(y, p.rings, base + 16.2, 0.8, 0.3, shade(LIME, 1.06));
  onWalls(y, p.rings, 6, (h, l) => {
    const n = Math.max(1, Math.round(l / 6.2));
    for (let k = 0; k < n; k++) {
      const m = -l / 2 + ((k + 0.5) * l) / n;
      lancet(h, m, 1.25, base + 4.5, base + 14.5, 0.06, rgb(0x2b3140));
      h.box(m - l / n / 2 - 0.4, p.low - 1, 0, m - l / n / 2 + 0.4, base + 15.4, 1.3, shade(LIME, 0.96));
    }
  });
  const [east] = local(p, p.x + 10, p.z);
  const s = Math.sign(east) || 1;
  // The outline has a chapel on one side: the nave is where the towers are.
  const [, v0] = local(p, -481, -437.5);
  const spot: Spot = { x: from(p, 0, v0)[0], z: from(p, 0, v0)[1], angle: p.angle + (s > 0 ? 0 : Math.PI) };
  const front = p.long;
  within(y, spot, 0, (h) => h.box(-front + 9, base + 17, -6.6, front - 7, base + 24, 6.6, LIME));
  ridge(y, spot, -front + 9, front - 0.6, 7, base + 24, base + 31, LIME, roof);
  for (const v of [-9, 9]) {
    const [x, z] = from(spot, front - 4.6, v);
    four(g, x, z, spot.angle, () => {
      g.quad(
        [-4.4, p.low - 1, 4.4],
        [4.4, p.low - 1, 4.4],
        [4.2, base + 50, 4.2],
        [-4.2, base + 50, 4.2],
        LIME,
      );
      for (const u of [-1.6, 1.6]) lancet(g, u, 0.95, base + 34, base + 47, 4.34, SHADOW);
      lancet(g, 0, 1, base + 20, base + 29, 4.38, SHADOW);
      for (const u of [-4.2, 3.2]) g.box(u, p.low - 1, 4.2, u + 1, base + 47, 5.1, LIME);
      g.box(-4.6, base + 49, 4, 4.6, base + 50.4, 4.7, shade(LIME, 1.05), { bottom: true });
      g.box(-4.6, base + 50.4, 3.7, -3.2, base + 53, 4.7, LIME);
      g.tri([0, base + 50, 0], [-4.6, base + 50, 4.6], [4.6, base + 50, 4.6], roof);
    });
  }
  // The front: the great doors, the rose window, and a gable.
  g.at = frame(...at3(spot, front - 0.4), spot.angle - Math.PI / 2);
  pane(g, -4.7, base - 1, 4.7, base + 27, 0.4, LIME);
  g.tri([-4.7, base + 27, 0.4], [4.7, base + 27, 0.4], [0, base + 34, 0.4], LIME);
  lancet(g, 0, 3, base, base + 10, 0.5, shade(LIME, 0.8));
  lancet(g, 0, 1.9, base, base + 7.4, 0.6, rgb(0x8a6a35));
  for (let k = 0; k < 24; k++) {
    const q = (i: number, r: number, v: number): P3 => [
      Math.cos((i * Math.PI) / 12) * r,
      base + 18.5 + Math.sin((i * Math.PI) / 12) * r,
      v,
    ];
    g.tri([0, base + 18.5, 0.5], q(k, 3.9, 0.5), q(k + 1, 3.9, 0.5), rgb(0x2b3a5c));
    g.beam(q(k, 3.9, 0.55), q(k + 1, 3.9, 0.55), 0.24, shade(LIME, 1.08));
    if (k % 2) g.beam(q(k, 0.6, 0.55), q(k, 3.9, 0.55), 0.1, LIME);
  }
  g.reset();
  const [x, z] = from(spot, -front * 0.32, 0);
  g.cylinder(x, base + 29, z, 1.5, base + 42, 1.2, 8, rgb(0x5c6a64), { cap: false });
  g.cylinder(x, base + 42, z, 1.7, base + 75, 0.05, 8, rgb(0x5c6a64));
  y.stop(p, base + 17);
};
const at3 = (p: Spot, u: number): [number, number, number] => {
  const [x, z] = from(p, u, 0);
  return [x, 0, z];
};

/** Saints Peter and Paul on Washington Square: white, with two spires 58 metres high to the south. */
const peterAndPaul: Builder = (y, p) => {
  const g = y.solid;
  const base = p.high;
  const white = rgb(0xe8e3d8);
  y.round(p.rings, p.low - 1, base + 18, 0, 3, 2, 3, white);
  y.cap(p.rings, base + 18, shade(white, 0.7));
  cornice(y, p.rings, base + 17.4, 0.7, 0.4, white);
  // The middle of its front, and which way that looks.
  const { a, b } = walls(p.rings).reduce((m, w) => (w.n[1] * w.long > m.n[1] * m.long ? w : m));
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const spot: Spot = { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, angle };
  for (const u of [-12, 12]) {
    const [x, z] = from(spot, u, -3.6);
    four(g, x, z, angle, () => {
      g.quad(
        [-3.7, p.low - 1, 3.7],
        [3.7, p.low - 1, 3.7],
        [3.6, base + 36, 3.6],
        [-3.6, base + 36, 3.6],
        white,
      );
      lancet(g, 0, 1.2, base + 24, base + 33, 3.72, SHADOW);
      lancet(g, 0, 0.9, base + 11, base + 18, 3.74, PANE);
      for (const h of [9, 21, 35.4]) g.box(-4, base + h, 3.4, 4, base + h + 0.7, 4, white, { bottom: true });
      g.cylinder(3.3, base + 36, 3.3, 0.7, base + 42, 0.05, 6, white);
    });
    g.cylinder(x, base + 36, z, 3.1, base + 43, 2.7, 8, white, { cap: false });
    g.cylinder(x, base + 43, z, 2.9, base + 57, 0.12, 8, shade(white, 0.92));
    y.cross(x, base + 57, z, 1.6, angle);
  }
  g.at = frame(spot.x, 0, spot.z, angle);
  pane(g, -8.4, p.low - 1, 8.4, base + 22, 0.15, white);
  g.tri([-8.4, base + 22, 0.15], [8.4, base + 22, 0.15], [0, base + 29, 0.15], white);
  for (const u of [-5.4, 0, 5.4]) lancet(g, u, u ? 1.4 : 1.9, base, base + (u ? 6 : 8), 0.22, SHADOW);
  for (let k = 0; k < 20; k++) {
    const q = (i: number): P3 => [
      Math.cos((i * Math.PI) / 10) * 2.6,
      base + 16 + Math.sin((i * Math.PI) / 10) * 2.6,
      0.22,
    ];
    g.tri([0, base + 16, 0.22], q(k), q(k + 1), rgb(0x35415a));
  }
  g.reset();
  y.stop(p, base + 18);
};

/** Where Third and Second Street meet King Street. */
const CLOCKS = [
  [1461, 1061],
  [1604, 919],
] as const;

/** Bare earth between the bases, which are 27.4 metres apart, and the grass within. Home plate is at the western corner. */
function diamond(g: GeoBuilder, h: number): void {
  const [x, z] = [1532, 1058];
  const angle = 0.02;
  const [earth, grass] = [rgb(0x9c6b46), rgb(0x57863f)];
  g.at = frame(x, h, z, angle);
  const flat = (r: number, up: number, u: number, c: Rgb): void =>
    g.quad([u - r, up, 0], [u, up, r], [u + r, up, 0], [u, up, -r], c);
  const n = 12;
  for (let k = 0; k < n; k++) {
    const at = (i: number): P3 => {
      const a = ((i / n - 0.5) * Math.PI) / 2;
      return [Math.cos(a) * 46, 0, Math.sin(a) * 46];
    };
    g.tri([-3, 0, 0], at(k + 1), at(k), earth);
  }
  flat(16.6, 0.03, 19.4, grass);
  flat(2.4, 0.06, 18.4, earth);
  for (const [u, v] of [
    [0, 0],
    [19.4, 19.4],
    [38.8, 0],
    [19.4, -19.4],
  ] as const)
    g.box(u - 0.3, 0, v - 0.3, u + 0.3, 0.12, v + 0.3, QUARTZ);
  g.reset();
}

/** The ballpark by the bay: brick outside, green steel over it, and seats round the grass but for where the water is. */
const ballpark: Builder = (y, p) => {
  const g = y.solid;
  const base = p.high;
  const [outer, inner] = p.rings as [Float32Array, Float32Array | undefined];
  /** Low along the bay, so that the ball can fly out. */
  const high = (x: number, z: number): number => {
    const t = ((x - p.x) * 0.45 + (z - p.z) * 0.89) / 110;
    return 6 + 20 * (1 - Math.min(1, Math.max(0, (t + 0.05) / 0.55)));
  };
  const cream = rgb(0xd9d2bf);
  onWalls(y, [outer], 0.5, (h, l) => {
    const m = h.at;
    const [x, z] = [m.x, m.z];
    const tall = Math.min(17, high(x, z));
    pane(h, -l / 2, p.low - 2, l / 2, base + tall, 0, BRICK);
    pane(h, -l / 2, base, l / 2, base + 0.9, 0.06, cream);
    for (const q of [tall - 1, tall * 0.52])
      h.box(-l / 2, base + q, 0, l / 2, base + q + 0.7, 0.3, cream, { bottom: true });
    if (tall < 9) return;
    const n = Math.max(1, Math.round(l / 6));
    for (let k = 0; k < n; k++) {
      const u = -l / 2 + ((k + 0.5) * l) / n;
      pane(h, u - 1.7, base + 1.2, u + 1.7, base + tall * 0.46, 0.08, STEEL);
      pane(h, u - 1.5, base + tall * 0.6, u + 1.5, base + tall - 2, 0.08, STEEL);
      for (const e of [-0.5, 0.5])
        pane(h, u + e - 0.05, base + tall * 0.6, u + e + 0.05, base + tall - 2, 0.1, SILVER);
    }
  });
  if (inner) {
    y.cap([inner], base + 0.12, rgb(0x4f7d3a));
    diamond(g, base + 0.16);
    const n = 120;
    const ray = (ring: Float32Array, a: number): [number, number] => {
      // From home plate's side of the middle, out to the ring.
      const [cx, cz, dx, dz] = [centre[0], centre[1], Math.cos(a), Math.sin(a)];
      let far = 0;
      for (let i = 0; i < ring.length; i += 2) {
        const j = (i + 2) % ring.length;
        const [ax, az, bx, bz] = [ring[i]! - cx, ring[i + 1]! - cz, ring[j]! - cx, ring[j + 1]! - cz];
        const d = dx * (bz - az) - dz * (bx - ax);
        if (Math.abs(d) < 1e-6) continue;
        const t = (ax * (bz - az) - az * (bx - ax)) / d;
        const s = (ax * dz - az * dx) / d;
        if (s >= 0 && s <= 1 && t > far) far = t;
      }
      return [cx + dx * far, cz + dz * far];
    };
    const centre: [number, number] = [0, 0];
    for (let i = 0; i < inner.length; i += 2) {
      centre[0] += (inner[i]! * 2) / inner.length;
      centre[1] += (inner[i + 1]! * 2) / inner.length;
    }
    const seat = rgb(0x2c4a3c);
    const rows = 5;
    const spot = (k: number, r: number, up: number): P3 => {
      const a = (k / n) * Math.PI * 2;
      const [i, o] = [ray(inner, a), ray(outer, a)];
      const [x, z] = [i[0] + (o[0] - i[0]) * r, i[1] + (o[1] - i[1]) * r];
      return [x, base + 1 + (high(o[0], o[1]) - 1) * up, z];
    };
    for (let k = 0; k < n; k++)
      for (let r = 0; r < rows; r++) {
        const [a, b] = [r / rows, (r + 1) / rows];
        const c = shade(seat, 0.9 + 0.12 * (r % 2));
        const lift = (q: number): number => q ** 1.25;
        g.quad(spot(k + 1, a, lift(a)), spot(k, a, lift(a)), spot(k, b, lift(b)), spot(k + 1, b, lift(b)), c);
        if (!r) g.quad(spot(k + 1, 0, -0.1), spot(k, 0, -0.1), spot(k, 0, 0), spot(k + 1, 0, 0), STEEL);
      }
    for (let k = 0; k < n; k++) {
      // The back of the stands, over the brick.
      const [q, r] = [spot(k, 1, 1), spot(k + 1, 1, 1)];
      const foot = (v: P3): P3 => [v[0], base + Math.min(16, v[1] - base), v[2]];
      if (q[1] > base + 16 || r[1] > base + 16) g.quad(foot(q), foot(r), r, q, STEEL);
      if (k % 15 || q[1] < base + 20 || CLOCKS.some(([x, z]) => Math.hypot(q[0] - x, q[2] - z) < 30))
        continue;
      g.beam(q, [q[0], q[1] + 19, q[2]], 0.5, STEEL);
      g.at = frame(q[0], q[1] + 16, q[2], (k / n) * Math.PI * 2 + Math.PI / 2);
      g.box(-6, 0, -0.5, 6, 5, 0.5, SILVER, { bottom: true });
      g.reset();
    }
  }
  // The towers with the clocks, where Third and Second Street meet King Street.
  for (const [x, z] of CLOCKS) {
    const angle = -0.78;
    four(g, x, z, angle, () => {
      g.quad([-5, p.low - 2, 5], [5, p.low - 2, 5], [5, base + 30, 5], [-5, base + 30, 5], BRICK);
      for (const h of [16, 21.5, 29])
        g.box(-5.3, base + h, 4.8, 5.3, base + h + 0.8, 5.3, cream, { bottom: true });
      pane(g, -1, base + 1, 1, base + 14, 5.06, STEEL);
      const q = (i: number, r: number, v: number): P3 => [
        Math.cos((i * Math.PI) / 10) * r,
        base + 25.6 + Math.sin((i * Math.PI) / 10) * r,
        v,
      ];
      for (let k = 0; k < 20; k++)
        g.tri([0, base + 25.6, 5.08], q(k, 1.9, 5.08), q(k + 1, 1.9, 5.08), QUARTZ);
      g.beam([0, base + 25.6, 5.12], [0, base + 27, 5.12], 0.07, SHADOW);
      g.beam([0, base + 25.6, 5.12], [0.9, base + 25.2, 5.12], 0.07, SHADOW);
      g.tri([-5.7, base + 29.8, 5.7], [5.7, base + 29.8, 5.7], [0, base + 34.5, 0], rgb(0x5d8374));
    });
    g.cylinder(x, base + 34, z, 0.12, base + 40, 0.05, 6, SILVER);
    y.block(x, z, 5, 5, angle, p.low - 3, base + 30);
  }
  signOn(
    g,
    { x: 1531, y: base + 18, z: 988, angle: -0.79, out: 1 },
    'THE BALLPARK',
    34,
    3.4,
    rgb(0xe6ddc6),
    2,
  );
  y.stop(p, base + 16);
};

/** A leg of the first tower of the Bay Bridge. What braces it is with the cables. */
const pier: Builder = (y, p) => {
  const c = rgb(0x9da4a6);
  y.round(p.rings, p.low - 6, p.top, 0, 1, BLANK, 2, c, shade(c, 1.05));
  y.cap(p.rings, p.top, shade(c, 0.8));
  y.stop(p);
};

/** By the numbers that `tools/skopje/bay.py` gives them. They have nothing to do with those of Skopje. */
export const GOLDEN: Partial<Record<number, Builder>> = {
  1: pyramid,
  2: coit,
  3: salesforce,
  4: california,
  5: ferry,
  6: cityHall,
  7: grace,
  8: peterAndPaul,
  9: ballpark,
  10: pier,
};

// --- What is no house ---

const GATE: Spot = { x: 169.1, z: -304.4, angle: -0.159 };
const DEWEY: Spot = { x: 0, z: 4, angle: -0.16 };
/** The western span of the Bay Bridge: where its cables are held, and its first tower. The next is in the bay. */
const ANCHOR = [1678, -37] as const;
const TOWER = [1908.5, -309] as const;

const here = (tile: Tile, x: number, z: number): boolean =>
  x >= tile.x0 && x < tile.x0 + TILE && z >= tile.z0 && z < tile.z0 + TILE;

/** Takes away what stood where they are. */
export function clearGolden(tile: Tile): void {
  for (const [p, l, w] of [
    [GATE, 6.6, 2.2],
    [DEWEY, 6, 6],
  ] as const) {
    if (Math.hypot(p.x - tile.x0 - TILE / 2, p.z - tile.z0 - TILE / 2) > TILE) continue;
    clear(tile, (x, z, pad) => {
      const [u, v] = local(p, x, z);
      return Math.abs(u) < l + pad && Math.abs(v) < w + pad;
    });
  }
}

/** A roof of green tiles, whose corners turn up. */
function pagoda(g: GeoBuilder, m: number, half: number, deep: number, y: number, high: number): void {
  const [tile, edge] = [rgb(0x2f6b4f), rgb(0xb08a3a)];
  const ring = (u: number, v: number, h: number, up: number): P3[] =>
    (
      [
        [-1, 1, 1],
        [0, 1, 0],
        [1, 1, 1],
        [1, 0, 0],
        [1, -1, 1],
        [0, -1, 0],
        [-1, -1, 1],
        [-1, 0, 0],
      ] as const
    ).map(([a, b, corner]) => [m + a * u, h + corner * up, b * v]);
  const rings = [
    ring(half + 0.7, deep + 0.8, y, 0.5),
    ring(half * 0.86, deep * 0.55, y + high * 0.45, 0.06),
    ring(half * 0.72, 0.12, y + high, 0),
  ];
  for (let j = 0; j < 2; j++)
    for (let i = 0; i < 8; i++) {
      const [a, b] = [rings[j]!, rings[j + 1]!];
      g.quad(a[i]!, a[(i + 1) % 8]!, b[(i + 1) % 8]!, b[i]!, tile, shade(tile, 1.15));
    }
  for (let i = 0; i < 8; i++) {
    const [a, b] = [rings[0]![i]!, rings[0]![(i + 1) % 8]!];
    g.tri(b, a, [m, y + 0.1, 0], shade(tile, 0.5));
    g.beam(a, b, 0.09, edge);
  }
  g.beam([m - half * 0.8, y + high, 0], [m + half * 0.8, y + high, 0], 0.17, edge);
}

/** The Dragon Gate: three ways through, the middle one for cars. */
function gate(y: Yard, lie: Lie): void {
  const g = y.solid;
  const base = lie.height(GATE.x, GATE.z);
  const stone = rgb(0xa9a79d);
  within(y, GATE, base, (h) => {
    for (const u of [-5.3, -3.05, 3.05, 5.3]) {
      const top = Math.abs(u) > 4 ? 3.9 : 5.6;
      h.box(u - 0.36, -1, -0.45, u + 0.36, top, 0.45, stone, { base: shade(stone, 0.8) });
      h.box(u - 0.5, -1, -0.62, u + 0.5, 0.7, 0.62, shade(stone, 0.9));
    }
    for (const s of [-1, 1]) {
      const m = s * 4.2;
      h.box(m - 1.5, 3.3, -0.3, m + 1.5, 4, 0.3, rgb(0x8f3a2c), { bottom: true });
      pagoda(h, m, 1.3, 0.9, 4, 1.4);
    }
    h.box(-3.4, 4.9, -0.34, 3.4, 6, 0.34, rgb(0x8f3a2c), { bottom: true });
    h.box(-1.7, 5.05, -0.42, 1.7, 5.85, 0.42, rgb(0x2f5a49), { bottom: true });
    pagoda(h, 0, 3.4, 1.2, 6, 2);
    // Two dragons go for the pearl between them.
    for (const s of [-1, 1])
      for (let k = 0; k < 6; k++) {
        const at = (i: number): P3 => [s * (2.3 - i * 0.32), 8.15 + 0.22 * Math.sin(i * 1.6) + i * 0.05, 0];
        h.beam(at(k), at(k + 1), 0.13, GILT);
      }
    h.cylinder(0, 8, 0, 0.3, 8.7, 0.3, 10, GILT);
    // Lions beside the way.
    for (const s of [-1, 1]) {
      h.box(s * 4.2 - 0.4, -0.5, 1, s * 4.2 + 0.4, 0.8, 1.9, stone);
      figure(h, s * 4.2, 0.8, 1.45, 1, 0, shade(stone, 0.8), { arm: 'down' });
    }
  });
  signOn(g, { ...GATE, y: base + 5.15, out: 0.44 }, 'ALL UNDER HEAVEN IS GOOD', 3.1, 0.6, GILT, 2);
  for (const u of [-5.3, -3.05, 3.05, 5.3]) {
    const [x, z] = from(GATE, u, 0);
    y.block(x, z, 0.5, 0.62, GATE.angle, base - 2, base + 5.6, false);
  }
}

/** Dewey's column on Union Square, with Victory on top: thirty metres in all. */
function dewey(y: Yard, lie: Lie): void {
  const base = lie.height(DEWEY.x, DEWEY.z);
  within(y, DEWEY, base, (g) => {
    [4.6, 4, 3.4].forEach((w, k) => g.box(-w, -1, -w, w, 0.35 * (k + 1), w, shade(GRANITE, 0.94 + k * 0.03)));
    g.box(-2, 1, -2, 2, 5.4, 2, GRANITE);
    g.box(-2.4, 5.4, -2.4, 2.4, 6, 2.4, shade(GRANITE, 1.05), { bottom: true });
    g.cylinder(0, 6, 0, 1.35, 24.6, 1.12, 20, GRANITE, { cap: false });
    g.cylinder(0, 24.6, 0, 1.12, 26, 1.8, 12, GRANITE);
    g.box(-1.7, 26, -1.7, 1.7, 26.6, 1.7, GRANITE, { bottom: true });
    const bronze = rgb(0x5b6a58);
    figure(g, 0, 26.6, 0, 2.7, 0, bronze, { arm: 'up', robe: true });
    rod(g, [0.5, 27, 0.2], [0.75, 30.2, 0.2], 0.05, bronze);
  });
  y.block(DEWEY.x, DEWEY.z, 4, 4, DEWEY.angle, base - 2, base + 8);
}

/** The cables of the bridge, and the ropes on which the road hangs. The towers and the deck are in the map. */
function cables(y: Yard, tile: Tile): void {
  const g = y.solid;
  const [dx, dz] = [TOWER[0] - ANCHOR[0], TOWER[1] - ANCHOR[1]];
  const span = Math.hypot(dx, dz);
  const [ux, uz] = [dx / span, dz / span];
  // Heights over the sea, which stands some ten metres over the nought of this map.
  // The upper deck climbs towards the tower, see `bay.py`.
  const [peak, first, deck] = [168, 64.6, 77];
  const height = (s: number): number => {
    if (s <= span) {
      const t = s / span;
      return first + 3 + (peak - first - 3) * t - 4 * 11 * t * (1 - t);
    }
    // Half of 704 metres to where the cable hangs lowest.
    const t = Math.min(1, (s - span) / 352);
    return deck + 5 + (peak - deck - 5) * (1 - t) ** 2;
  };
  const grey = rgb(0x9aa1a3);
  const step = 9.2;
  for (const side of [-10.5, 10.5]) {
    const at = (s: number): P3 => [ANCHOR[0] + ux * s - uz * side, height(s), ANCHOR[1] + uz * s + ux * side];
    // The trusses begin on land, the cables where they are anchored.
    for (let s = -18 * step; s < span + 230; s += step) {
      const [a, b] = [at(s), at(s + step)];
      if (!here(tile, a[0], a[2]) || b[0] > 2047) continue;
      if (s >= 0) g.beam(a, b, 0.42, grey);
      const road = s < span ? first + ((deck - first) * s) / span : deck;
      if (s >= 0 && a[1] > road + 2) rod(g, a, [a[0], road, a[2]], 0.07, grey);
      // Between the two decks are trusses of steel.
      const e = s + step < span ? first + ((deck - first) * (s + step)) / span : deck;
      const inn = side > 0 ? -1.2 : 1.2;
      const low = (q: P3, h: number): P3 => [q[0] - uz * inn, h, q[2] + ux * inn];
      g.beam(low(a, road - 0.4), low(b, e - 0.4), 0.3, grey);
      g.beam(low(a, road - 7), low(b, e - 7), 0.3, grey);
      g.beam(low(a, road - 7), low(a, road - 0.4), 0.2, grey);
      if (Math.round(s / step) % 2) g.beam(low(a, road - 0.4), low(b, e - 7), 0.2, grey);
      else g.beam(low(a, road - 7), low(b, e - 0.4), 0.2, grey);
    }
  }
  if (!here(tile, TOWER[0], TOWER[1])) return;
  // The legs of the tower hold on to each other, below the road and over it.
  const leg = (s: number, h: number): P3 => [TOWER[0] - uz * s * 9, h, TOWER[1] + ux * s * 9];
  for (const [lo, hi] of [
    [14, 40],
    [40, 66],
    [88, 114],
    [114, 140],
    [140, 166],
  ] as const) {
    g.beam(leg(-1, lo), leg(1, hi), 0.8, grey);
    g.beam(leg(1, lo), leg(-1, hi), 0.8, grey);
    g.beam(leg(-1, hi), leg(1, hi), 0.9, grey);
  }
}

/** The crooked block of Lombard Street, paved with bricks, between hedges. */
function bricks(y: Yard, lie: Lie, tile: Tile): void {
  const g = y.solid;
  const tones = [0x955544, 0x915243, 0x995847].map(rgb);
  for (const e of lie.edges) {
    if (e.name !== 'Lombard Street' || !e.oneway || e.deck) continue;
    const half = e.width / 2 - 0.05;
    const n = e.line.length / 2;
    const spot = (i: number): [number, number] => [e.line[i * 2]!, e.line[i * 2 + 1]!];
    if (spot(0)[0] < -1070 || spot(0)[0] > -920) continue;
    /** Which way is across, there. */
    const across = (i: number): [number, number] => {
      const [p, q] = [spot(Math.max(0, i - 1)), spot(Math.min(n - 1, i + 1))];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      return [-(q[1] - p[1]) / l, (q[0] - p[0]) / l];
    };
    for (let i = 0; i + 1 < n; i++) {
      const [a, b, na, nb] = [spot(i), spot(i + 1), across(i), across(i + 1)];
      if (!here(tile, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) continue;
      const m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.2));
      const at = (t: number, s: number): P3 => {
        const x = a[0] + (b[0] - a[0]) * t + (na[0] + (nb[0] - na[0]) * t) * s * half;
        const z = a[1] + (b[1] - a[1]) * t + (na[1] + (nb[1] - na[1]) * t) * s * half;
        return [x, lie.paving(x, z) + LIFT[Lay.Road]! + 0.05, z];
      };
      for (let k = 0; k < m; k++)
        for (let j = 0; j < 6; j++) {
          const [s0, s1] = [j / 3 - 1, (j + 1) / 3 - 1];
          g.quad(
            at(k / m, s1),
            at((k + 1) / m, s1),
            at((k + 1) / m, s0),
            at(k / m, s0),
            tones[(i + k * 2 + j) % 3]!,
          );
        }
    }
  }
}

/** Puts up what is no house and lies in a square. */
export function putGolden(lie: Lie, tile: Tile, y: Yard): void {
  if (here(tile, GATE.x, GATE.z)) gate(y, lie);
  if (here(tile, DEWEY.x, DEWEY.z)) dewey(y, lie);
  if (tile.x0 < -920 && tile.x0 + TILE > -1070 && tile.z0 < -1550 && tile.z0 + TILE > -1592)
    bricks(y, lie, tile);
  if (tile.x0 + TILE > 1600 && tile.z0 < 100 && tile.z0 + TILE > -520) cables(y, tile);
}
