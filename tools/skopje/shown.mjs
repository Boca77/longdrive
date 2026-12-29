/**
 * Writes down what the game shows in the middle of Skopje, to compare it with measurements in laser.py: every house with
 * its height, and a grid of half a metre with the highest thing that stands there. Run from the root of the repository:
 *
 *     node tools/skopje/shown.mjs <where to, without an ending>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { gunzipSync } from 'node:zlib';
import { createServer } from 'vite';

process.env.VITE_CITY = 'skopje';
const vite = await createServer({
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: 'custom',
  logLevel: 'error',
});
const m = (f) => vite.ssrLoadModule('/src/skopje/' + f);
const { Lie, AREA, TILE } = await m('lie.ts');
const { readTile } = await m('tile.ts');
const { Reader } = await m('read.ts');
const { raise, measure } = await m('raise.ts');
const { isMark } = await m('marks.ts');
const open = (n) => new Uint8Array(gunzipSync(readFileSync(`public/skopje/${n}.sk`)));
const lie = new Lie(open('city'));
const [X, Z, C, NX, NZ] = [-640, -760, 0.5, 2300, 3400];
const grid = new Float32Array(NX * NZ).fill(-9999);
function draw(b, into) {
  if (!b) return;
  const p = b.attributes.find((a) => a.name === 'position')?.array;
  const ix = b.index ?? Uint32Array.from({ length: p.length / 3 }, (_, i) => i);
  if (!p) throw new Error('no positions: ' + Object.keys(b));
  for (let i = 0; i < ix.length; i += 3) {
    const [a, q, r] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3];
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = [
      p[a],
      p[a + 1],
      p[a + 2],
      p[q],
      p[q + 1],
      p[q + 2],
      p[r],
      p[r + 1],
      p[r + 2],
    ];
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-6) continue;
    const c0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - X) / C - 0.5)),
      c1 = Math.min(NX - 1, Math.floor((Math.max(ax, bx, cx) - X) / C - 0.5));
    const r0 = Math.max(0, Math.ceil((Math.min(az, bz, cz) - Z) / C - 0.5)),
      r1 = Math.min(NZ - 1, Math.floor((Math.max(az, bz, cz) - Z) / C - 0.5));
    for (let row = r0; row <= r1; row++)
      for (let col = c0; col <= c1; col++) {
        const [x, z] = [X + (col + 0.5) * C, Z + (row + 0.5) * C];
        const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d,
          v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
        if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
        const y = u * ay + v * by + (1 - u - v) * cy,
          k = row * NX + col;
        if (y > into[k]) into[k] = y;
      }
  }
}
const out = [];
const t0 = Math.floor((-640 - AREA.x0) / TILE),
  t1 = Math.floor((500 - AREA.x0) / TILE),
  s0 = Math.floor((-760 - AREA.z0) / TILE),
  s1 = Math.floor((920 - AREA.z0) / TILE);
const sheets = new Map();
for (let tz = s0; tz <= s1; tz++)
  for (let tx = t0; tx <= t1; tx++) {
    const name = `${tx >> 1}-${tz >> 1}`;
    if (!sheets.has(name)) {
      const r = new Reader(open(name));
      sheets.set(
        name,
        [0, 1, 2, 3].map(() => r.raw(r.vu())),
      );
    }
    const tile = readTile(tx, tz, sheets.get(name)[(tx & 1) + 2 * (tz & 1)]);
    const kinds = tile.houses.map((h) => h.kind);
    const s = raise(lie, tile);
    draw(s.panes, grid);
    draw(s.solid, grid);
    tile.houses.forEach((h, i) => {
      const p = measure(lie, h);
      out.push({
        tx,
        tz,
        was: kinds[i],
        kind: h.kind,
        roof: h.roof,
        top: h.top,
        mark: h.mark,
        own: isMark(h.mark),
        name: h.name,
        seed: h.seed,
        low: p.low,
        high: p.high,
        ptop: p.top,
        wide: p.wide,
        long: p.long,
        square: p.square,
        look: h.look
          ? {
              order: h.look.order,
              floors: h.look.floors,
              storey: h.look.storey,
              high: h.look.high,
              foot: h.look.foot,
              mansard: !!h.look.mansard,
            }
          : null,
        rings: h.rings.map((r) => [...r].map((v) => +v.toFixed(4))),
      });
    });
  }
writeFileSync(process.argv[2] + '.json', JSON.stringify(out));
writeFileSync(process.argv[2] + '.f32', grid);
await vite.close();
process.exit(0);
