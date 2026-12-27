/**
 * Paints the whole city from above, for looking at it from afar and for the big map. Uses the
 * game's own colours. Run from the root of the repository after `build.py`:
 *
 *     node tools/skopje/far.mjs <where to put far.rgb>        (CITY=san-francisco for another city)
 *
 * `far.py` turns that into the picture the game loads.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import process from 'node:process';
import { createServer } from 'vite';

const CITY = process.env.CITY || 'skopje';
process.env.VITE_CITY = CITY;
const vite = await createServer({
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: 'custom',
  logLevel: 'error',
});
const load = (name) => vite.ssrLoadModule(`/src/skopje/${name}.ts`);
const [{ Reader }, tiles, { picture }, { crowded, TAKEN }, { TILES_X, TILES_Z }, { ROOFS }] =
  await Promise.all(['read', 'tile', 'pave', 'plant', 'lie', 'look'].map(load));
const SIZE = 64;
const across = TILES_X * SIZE;
const out = new Uint8Array(across * TILES_Z * SIZE * 3);
for (let sz = 0; sz < TILES_Z / 2; sz++) {
  for (let sx = 0; sx < TILES_X / 2; sx++) {
    const r = new Reader(new Uint8Array(gunzipSync(readFileSync(`public/${CITY}/${sx}-${sz}.sk`))));
    for (let k = 0; k < 4; k++) {
      const [tx, tz] = [sx * 2 + (k % 2), sz * 2 + (k >> 1)];
      const tile = tiles.readTile(tx, tz, r.raw(r.vu()));
      const laid = crowded(tile, tiles.lay(tile));
      // Roofs are red over houses and grey over all that is flat.
      for (const h of tile.houses)
        tiles.fill(h.rings, tile.x0, tile.z0, 2, tiles.LAID, (a, b) =>
          laid.fill(h.roof ? TAKEN - 1 : TAKEN, a, b),
        );
      const p = picture(tile, laid, SIZE, ROOFS);
      for (let j = 0; j < SIZE; j++)
        for (let i = 0; i < SIZE; i++)
          for (let c = 0; c < 3; c++)
            out[((tz * SIZE + j) * across + tx * SIZE + i) * 3 + c] = p[(j * SIZE + i) * 4 + c];
    }
  }
}
writeFileSync(process.argv[2], out);
process.stdout.write(`far ${across} ${TILES_Z * SIZE}\n`);
await vite.close();
