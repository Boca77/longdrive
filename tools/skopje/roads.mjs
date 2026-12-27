/**
 * Drives down every lane of every street in the city, and says what stands in the way: walls, trees,
 * shelters, kerbs, and bridges that are too low. Run from the root of the repository:
 *
 *     node tools/skopje/roads.mjs [where to write all it finds]
 *
 * It takes half a minute on four processors. What it does is in sweep.ts.
 */
import { fork } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

// Another city: CITY=san-francisco node tools/skopje/roads.mjs
process.env.VITE_CITY = process.env.CITY || 'skopje';
const HANDS = Math.min(6, availableParallelism());

async function drive(hand) {
  const vite = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: 'custom',
    logLevel: 'error',
  });
  const { TILES_X } = await vite.ssrLoadModule('/src/skopje/lie.ts');
  const { sweep } = await vite.ssrLoadModule('/tools/skopje/sweep.ts');
  // Each has a strip of the city.
  const [from, to] = [0, 1].map((k) => Math.round(((hand + k) * TILES_X) / 2 / HANDS) * 2);
  const made = sweep(from, to);
  await vite.close();
  process.send(made, () => process.exit(0));
}

if (process.argv[2] === 'hand') await drive(+process.argv[3]);
else {
  const made = await Promise.all(
    Array.from(
      { length: HANDS },
      (_, i) =>
        new Promise((done, failed) => {
          let got = null;
          const child = fork(fileURLToPath(import.meta.url), ['hand', String(i)]);
          child.on('message', (m) => (got = m));
          child.on('exit', () => (got ? done(got) : failed(new Error('a hand was lost'))));
        }),
    ),
  );
  const found = made.flatMap((m) => m.found);
  const km = made.reduce((a, m) => a + m.metres, 0) / 1000;
  const count = {};
  for (const f of found) {
    const c = (count[f.what] ??= { places: 0, metres: 0, main: 0 });
    c.places++;
    c.metres += f.to - f.from;
    if (f.way < 8) c.main++;
  }
  process.stdout.write(
    `${km.toFixed(0)} km of lanes, ${found.length} places where something is in the way\n`,
  );
  for (const [what, c] of Object.entries(count).sort((a, b) => b[1].places - a[1].places))
    process.stdout.write(
      `${what.padEnd(16)}${String(c.places).padStart(7)} places ${String(Math.round(c.metres)).padStart(8)} m, ${c.main} of them on streets\n`,
    );
  if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(found));
}
