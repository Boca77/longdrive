/** The greenhouses round the villages: plastic over hoops, as in photographs of Saraj. */
import { hash2 } from '../core/math';
import { frame, type P3, rgb, type Rgb, shade } from '../render/geo';
import type { Plot, Yard } from './raise';

/** New plastic is nearly white, and goes yellow and green with the years. */
const PLASTIC = [0xdfe2da, 0xd3d9cb, 0xdcd8c2, 0xc8d0c0, 0xe4e4de].map(rgb);
const HOOP = rgb(0x8d938c);
const WOOD = rgb(0x8c7a62);
const DARK = rgb(0x56604f);
const STEPS = 7;

/** One tunnel as long as the plot, or a hall of several side by side. */
export function greenhouse(y: Yard, p: Plot): void {
  const g = y.solid;
  const some = (n: number): number => hash2(p.house.seed, n, 53);
  const spans = Math.max(1, Math.round((p.wide * 2) / 7.6));
  const w = p.wide / spans;
  const side = spans > 1 ? 1.7 : 0.35;
  const high = Math.min(3.4, side + w * 0.85);
  // Some stand without their plastic for a while.
  const bare = spans === 1 && some(1) < 0.12;
  const c = PLASTIC[Math.floor(some(2) * PLASTIC.length)]!;
  const foot = p.low - p.high - 0.3;
  g.at = frame(p.x, p.high, p.z, p.angle);
  const arch = (k: number, out = 0): [number, number] => {
    const a = (k / STEPS) * Math.PI;
    return [-Math.cos(a) * (w + out), side + Math.sin(a) * (high - side + out)];
  };
  for (let s = 0; s < spans; s++) {
    const mid = -p.wide + (2 * s + 1) * w;
    const at = (u: number, k: number, out = 0): P3 => {
      const [v, h] = arch(k, out);
      return [u, h, mid + v];
    };
    if (!bare) {
      for (let k = 0; k < STEPS; k++)
        g.quad(
          at(-p.long, k),
          at(-p.long, k + 1),
          at(p.long, k + 1),
          at(p.long, k),
          tone(c, k),
          tone(c, k + 1),
        );
      for (const e of [-1, 1]) end(g, e, p.long, w, side, mid, foot, arch, c, some(3 + s) < 0.5);
    }
    const hoops = Math.max(2, Math.round((p.long * 2) / (bare ? 1.8 : 3)));
    for (let i = 0; i <= hoops; i++) {
      const u = -p.long + 0.05 + ((p.long * 2 - 0.1) * i) / hoops;
      for (let k = 0; k < STEPS; k++) {
        const [a, b] = [at(u - 0.05, k, 0.04), at(u - 0.05, k + 1, 0.04)];
        const [d, e] = [at(u + 0.05, k, 0.04), at(u + 0.05, k + 1, 0.04)];
        g.quad(a, b, e, d, HOOP);
        if (bare) g.quad(d, e, b, a, HOOP);
      }
    }
  }
  // What is upright along both sides, down to the ground.
  if (!bare)
    for (const e of [-1, 1]) {
      const v = e * p.wide;
      g.quad(
        [-e * p.long, foot, v],
        [e * p.long, foot, v],
        [e * p.long, side, v],
        [-e * p.long, side, v],
        shade(c, 0.8),
        c,
      );
    }
  g.reset();
  y.stop(p, p.high + high);
}

const tone = (c: Rgb, k: number): Rgb => shade(c, 0.86 + 0.16 * Math.sin((k / STEPS) * Math.PI));

/** The end of a tunnel, with a door in a frame of wood. */
function end(
  g: Yard['solid'],
  e: number,
  long: number,
  w: number,
  side: number,
  mid: number,
  foot: number,
  arch: (k: number) => [number, number],
  c: Rgb,
  open: boolean,
): void {
  const u = e * long;
  const wall = shade(c, 0.9);
  const flat = (v: number, y: number, out = 0): P3 => [u + e * out, y, mid - e * v];
  g.quad(flat(-w, foot), flat(w, foot), flat(w, side), flat(-w, side), shade(wall, 0.85), wall);
  for (let k = 0; k < STEPS; k++) {
    const [[a, ya], [b, yb]] = [arch(k), arch(k + 1)];
    g.tri(flat(-b, yb), flat(-a, ya), flat(0, side), wall);
    g.tri(flat(-a, ya), flat(-b, yb), flat(0, side), wall);
  }
  const door = Math.min(1, w * 0.4);
  g.quad(flat(-door, foot, 0.03), flat(door, foot, 0.03), flat(door, 2, 0.03), flat(-door, 2, 0.03), WOOD);
  const inner = door - 0.1;
  g.quad(
    flat(-inner, foot, 0.05),
    flat(inner, foot, 0.05),
    flat(inner, 1.9, 0.05),
    flat(-inner, 1.9, 0.05),
    open ? DARK : shade(c, 0.95),
  );
}
