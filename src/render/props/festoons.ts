/** Strings of bulbs and pennants across the shopping streets and round the squares. */
import { hash2, lerp } from '../../core/math';
import { CENTRE, OBELISK } from '../../world/city';
import type { World } from '../../world/world';
import { bar, ellipsoid } from '../curves';
import { ChunkedBuilder, type GeoBuilder, type P3, rgb, shade } from '../geo';
import { IRON } from '../town/palette';

const FLAGS = [0xe4573d, 0xf6c04a, 0x4f9a94, 0xfdf0d6, 0xe98a9a, 0x5a7fb0].map(rgb);
const BULBS = [0xfff0c0, 0xffd890, 0xfff0c0, 0xffb878].map(rgb);

export interface Line {
  from: P3;
  to: P3;
  sag: number;
  bulbs: boolean;
}

/** Where they hang: only between two buildings, or down from the monument. */
export function festoonLines(world: World): Line[] {
  const out: Line[] = [];
  const d = CENTRE;
  for (const street of d.streets) {
    // The boulevards, and every other of the rest.
    const k = Math.round(Math.abs(street.at) / 40);
    if (!street.main && k % 2) continue;
    const alongU = street.axis === 'v';
    const [a, b] = alongU ? [d.bounds.u0, d.bounds.u1] : [d.bounds.v0, d.bounds.v1];
    const wall = street.half + street.walk;
    const y = street.main ? 11 : 8.6;
    for (let t = a + 14, i = 0; t < b - 10; t += street.main ? 34 : 19, i++) {
      const at = (off: number): { x: number; y: number; z: number } =>
        alongU ? d.spot(t, street.at + off) : d.spot(street.at + off, t);
      const [p, q] = [at(-wall - 0.9), at(wall + 0.9)];
      if (![p, q].every((s) => world.colliders.blocks(s.x, s.y + y, s.z, 0.3))) continue;
      const [e, f] = [at(-wall + 0.05), at(wall - 0.05)];
      const lift = (hash2(k, i, 9) - 0.5) * 1.2;
      out.push({
        from: [e.x, e.y + y + lift, e.z],
        to: [f.x, f.y + y - lift, f.z],
        sag: wall * 0.13,
        bulbs: i % 2 === 0,
      });
    }
  }
  // From the obelisk out to the palms.
  const top = d.spot(OBELISK.u, OBELISK.v);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    const foot = d.spot(OBELISK.u + Math.cos(a) * 17, OBELISK.v + Math.sin(a) * 13);
    out.push({
      from: [top.x + Math.cos(a) * 0.9, top.y + 13, top.z + Math.sin(a) * 0.9],
      to: [foot.x, foot.y + 4.6, foot.z],
      sag: 1.3,
      bulbs: i % 2 === 0,
    });
  }
  return out;
}

function hang(g: GeoBuilder, line: Line, index: number): void {
  const { from, to, sag, bulbs } = line;
  const at = (t: number): P3 => [
    lerp(from[0], to[0], t),
    lerp(from[1], to[1], t) - 4 * sag * t * (1 - t),
    lerp(from[2], to[2], t),
  ];
  const long = Math.hypot(to[0] - from[0], to[2] - from[2]);
  bar(
    g,
    Array.from({ length: 9 }, (_, i) => at(i / 8)),
    0.022,
    IRON,
    3,
  );
  const n = Math.round(long / (bulbs ? 0.95 : 0.7));
  const [ux, uz] = [(to[0] - from[0]) / long, (to[2] - from[2]) / long];
  for (let i = 1; i < n; i++) {
    const p = at(i / n);
    if (bulbs) {
      g.glow = 1;
      ellipsoid(g, [p[0], p[1] - 0.17, p[2]], [0.1, 0.14, 0.1], BULBS[i % 4]!, 6, 4);
      g.glow = 0;
      continue;
    }
    const c = FLAGS[(i + index) % FLAGS.length]!;
    const w = 0.23;
    const blow = 0.1 + 0.16 * hash2(i, index, 4);
    const l: P3 = [p[0] - ux * w, p[1], p[2] - uz * w];
    const r: P3 = [p[0] + ux * w, p[1], p[2] + uz * w];
    const tip: P3 = [p[0] - uz * blow, p[1] - 0.56, p[2] + ux * blow];
    g.tri(l, r, tip, c, shade(c, 0.9));
    g.tri(r, l, tip, shade(c, 0.85), shade(c, 0.75));
  }
}

export function createFestoons(world: World): ChunkedBuilder {
  const out = new ChunkedBuilder(64);
  festoonLines(world).forEach((line, i) => {
    hang(out.for((line.from[0] + line.to[0]) / 2, (line.from[2] + line.to[2]) / 2), line, i);
  });
  return out;
}
