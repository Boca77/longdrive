/* global document, window */
/**
 * Takes pictures of the finished city. With `npm run dev -- --port 5199` running in another window:
 *
 *     node tools/skopje/look.mjs <folder> name,x,up,z,tx,tz[,aim] ...
 */
import process from 'node:process';
import { chromium } from '@playwright/test';

const [folder, ...views] = process.argv.slice(2);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM,
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
  ],
});
const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
page.on('pageerror', (e) => process.stderr.write(`${e}\n`));
page.on('console', (m) => m.type() === 'error' && process.stderr.write(`${m.text().slice(0, 1500)}\n`));
await page.goto('http://localhost:5199/tools/skopje/look.html');
await page.waitForFunction(() => document.title === 'ready', null, { timeout: 120_000 });
for (const view of views) {
  const [name, ...at] = view.split(',');
  await page.evaluate((a) => window.look(...a), at.map(Number));
  await page.screenshot({ path: `${folder}/${name}.png` });
}
await browser.close();
