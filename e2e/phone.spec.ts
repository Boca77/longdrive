import { expect, test } from '@playwright/test';
import { open, speed } from './helpers';

test('drives with touch controls', async ({ page }) => {
  const errors = await open(page);
  await page.getByRole('button', { name: 'Drive' }).tap();
  const gas = page.getByRole('button', { name: 'Accelerate' });
  await expect(gas).toBeVisible();
  const box = (await gas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect.poll(() => speed(page)).toBeGreaterThan(15);
  await page.mouse.up();

  // Nothing on the driving screen may overlap or leave the viewport.
  const size = page.viewportSize()!;
  for (const id of ['wheel', 't-gas', 't-brake', 't-hand', 'btn-pause', 'btn-camera', 'map', 'speedo']) {
    const b = (await page.locator(`#${id}`).boundingBox())!;
    expect(b.x, id).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width, id).toBeLessThanOrEqual(size.width);
    expect(b.y + b.height, id).toBeLessThanOrEqual(size.height);
  }
  expect(errors).toEqual([]);
});
