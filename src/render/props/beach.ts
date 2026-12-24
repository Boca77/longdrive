/** The bathing beach: parasols, sun loungers, painted huts, boats drawn up and little jetties. */
import { hash2, lerp, TAU } from '../../core/math';
import type { World } from '../../world/world';
import { bar, ellipsoid, lathe, sheet, steps, unit3 } from '../curves';
import { type ChunkedBuilder, frame, type GeoBuilder, type P3, rgb, shade } from '../geo';

const UP: P3 = [0, 1, 0];
const WHITE = rgb(0xfdf4e3);
const WOOD = rgb(0xb98a62);
const STRIPES = [0xe4694a, 0x4f93a0, 0xf0b843, 0xd9476a, 0x5c9a6e].map(rgb);

export function beach(world: World, solid: ChunkedBuilder, fine: ChunkedBuilder): void {
  for (const b of world.dressing.beach) {
    if (!solid.keeps(b.x, b.z)) continue;
    const g = (b.kind === 'lounger' ? fine : solid).for(b.x, b.z);
    g.at = frame(b.x, b.y, b.z, b.angle);
    const c = STRIPES[b.tint % STRIPES.length]!;
    if (b.kind === 'parasol') {
      const lean = 0.18;
      const at = (r: number, a: number, y: number): P3 => [
        Math.cos(a) * r + y * lean * 0.5,
        y + Math.cos(a) * r * lean,
        Math.sin(a) * r,
      ];
      bar(g, [at(0, 0, -0.4), at(0, 0, 2.3)], 0.032, WHITE, 6);
      const n = 8;
      for (let i = 0; i < n; i++) {
        for (const k of [1, -1]) {
          sheet(
            g,
            4,
            3,
            (r, j) => {
              const a = ((i + j / 2) / n) * TAU;
              const q = r / 3;
              const p = at(q * 1.28 * (j === 1 ? 0.96 : 1), a, 2.3 - 0.42 * q ** 1.7 + k * 0.006);
              return { p, n: unit3([Math.cos(a) * q * 0.7, k, Math.sin(a) * q * 0.7]) };
            },
            shade(i % 2 ? WHITE : c, k > 0 ? 1 : 0.75),
          );
        }
      }
    } else if (b.kind === 'lounger') {
      for (const s of [-0.28, 0.28]) {
        g.box(s - 0.025, 0.26, -0.85, s + 0.025, 0.32, 0.95, WOOD);
        for (const z of [-0.7, 0.75]) g.box(s - 0.025, -0.2, z - 0.025, s + 0.025, 0.26, z + 0.025, WOOD);
      }
      sheet(
        g,
        7,
        2,
        (i, j) => {
          const z = lerp(0.95, -1.05, i / 6);
          return { p: [(j - 0.5) * 0.56, 0.34 + Math.max(0, -z - 0.15) * 0.62, z], n: [0, 0.85, 0.35] };
        },
        (p) => (Math.sin(p[2] * 14) > 0 ? c : WHITE),
      );
    } else if (b.kind === 'hut') {
      // Bathing hut in vertical stripes under a little pitched roof.
      const n = 8;
      for (let i = 0; i < n; i++) {
        const x = lerp(-1.05, 1.05, i / n);
        const x1 = lerp(-1.05, 1.05, (i + 1) / n);
        const top = (v: number): number => 2.75 - Math.abs(v) * 0.62;
        const k = i % 2 ? WHITE : c;
        for (const s of [1, -1]) {
          const z = s * 1.05;
          const q: [P3, P3, P3, P3] = [
            [x, 0.2, z],
            [x1, 0.2, z],
            [x1, top(x1), z],
            [x, top(x), z],
          ];
          if (s > 0) g.quad(...q, k);
          else g.quad(q[1], q[0], q[3], q[2], k);
          const w: [P3, P3, P3, P3] = [
            [s * 1.05, 0.2, -x],
            [s * 1.05, 0.2, -x1],
            [s * 1.05, 2.1, -x1],
            [s * 1.05, 2.1, -x],
          ];
          if (s > 0) g.quad(...w, k);
          else g.quad(w[1], w[0], w[3], w[2], k);
        }
      }
      for (const s of [-1, 1]) {
        const a: P3 = [0, 2.92, 0];
        const e: P3 = [s * 1.3, 2.08, 0];
        g.beam([a[0], a[1], 0], [e[0], e[1], 0], 0.04, WHITE);
        const q = (z: number, up: number): [P3, P3] => [
          [a[0], a[1] + up, z],
          [e[0], e[1] + up, z],
        ];
        const [t0, t1] = q(1.3, 0.06);
        const [t2, t3] = q(-1.3, 0.06);
        if (s > 0) g.quad(t0, t1, t3, t2, shade(c, 0.85));
        else g.quad(t1, t0, t2, t3, shade(c, 0.85));
        const [u0, u1] = q(1.3, -0.03);
        const [u2, u3] = q(-1.3, -0.03);
        if (s > 0) g.quad(u1, u0, u2, u3, shade(c, 0.6));
        else g.quad(u0, u1, u3, u2, shade(c, 0.6));
      }
      g.box(-0.45, 0.25, 1.05, 0.45, 2.05, 1.09, WHITE);
      g.box(-0.38, 0.3, 1.09, 0.38, 1.98, 1.11, shade(c, 0.82));
      g.box(-1.2, -1.2, -1.1, 1.2, 0.2, 1.7, WOOD);
    } else if (b.kind === 'boat') {
      rowingBoat(g, c, hash2(b.tint, 1, 9) < 0.5);
    } else {
      // Jetty on piles, running out to sea.
      const length = 26;
      for (let i = 0; i < length * 2.4; i++) {
        const z = (i / 2.4) * 1;
        g.box(
          -1.05,
          0.72 - b.y + 0.35,
          z,
          1.05,
          0.8 - b.y + 0.35,
          z + 0.36,
          shade(WOOD, 0.9 + 0.2 * hash2(i, 2, 7)),
          {
            bottom: true,
          },
        );
      }
      for (let z = 1; z < length; z += 3.4) {
        for (const x of [-1, 1]) {
          bar(
            g,
            [
              [x, -5, z],
              [x, 1.45 - b.y + (z > length - 4 ? 0.5 : 0), z],
            ],
            0.1,
            shade(WOOD, 0.7),
            8,
          );
        }
      }
    }
    g.reset();
  }
}

function rowingBoat(g: GeoBuilder, c: ReturnType<typeof rgb>, turned: boolean): void {
  const n = 12;
  const plan = (u: number): { x: number; w: number; top: number } => ({
    x: lerp(-1.9, 2.1, u),
    w: 0.72 * Math.sin(Math.PI * Math.min(1, 0.28 + u * 0.72)) ** 0.7 + 0.01,
    top: 0.62 + 0.3 * (u - 0.35) ** 2 * 2,
  });
  // Hauled out keel up, or resting on the sand.
  const flip = (p: P3): P3 => (turned ? [p[0], 0.86 - p[1], p[2]] : [p[0], p[1] + 0.05, p[2]]);
  for (const s of [1, -1]) {
    for (const k of [1, -1]) {
      sheet(
        g,
        n + 1,
        7,
        (i, j) => {
          const p = plan(i / n);
          const a = ((j / 6) * Math.PI) / 2;
          const w = p.w * (1 - (1 - Math.sin(a)) ** 2) - (k < 0 ? 0.03 : 0);
          const q = flip([p.x, p.top * (1 - Math.cos(a)) ** 0.9, s * Math.max(0, w)]);
          const up = turned ? 1 : -1;
          return { p: q, n: unit3([0, up * Math.cos(a) * 0.9 * k, s * Math.sin(a) * k + 0.001]) };
        },
        (p) => {
          const h = turned ? 0.86 - p[1] : p[1];
          return shade(k < 0 ? WOOD : h > 0.56 ? WHITE : c, k < 0 ? 0.85 : 1);
        },
      );
    }
    bar(
      g,
      steps(0, 1, n).map((u) => flip([plan(u).x, plan(u).top, s * plan(u).w])),
      0.035,
      WOOD,
      5,
    );
  }
  if (turned) return;
  for (const u of [0.3, 0.58]) {
    const p = plan(u);
    g.box(p.x - 0.13, 0.42, -p.w * 0.95, p.x + 0.13, 0.47, p.w * 0.95, WOOD, { bottom: true });
  }
  lathe(
    g,
    [-1.1, 0.2, 0.12],
    UP,
    [
      [0.2, 0],
      [0.24, 0.12],
      [0.14, 0.2],
      [0, 0.2],
    ],
    12,
    rgb(0xe9d3a8),
  );
  ellipsoid(g, [1.2, 0.55, -0.2], [0.17, 0.17, 0.17], rgb(0xf08a4a), 10, 7);
}
