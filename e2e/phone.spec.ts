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
  // The small map opens the big one, which closes again.
  await page.getByRole('button', { name: 'Open the map' }).tap();
  await expect(page.locator('#atlas')).toBeVisible();
  await page.getByRole('button', { name: 'Close the map' }).tap();
  await expect(page.locator('#atlas')).toBeHidden();

  // Held upright, the picture lies on its side to stay in landscape.
  const view = await page.locator('#view').evaluate((c) => [c.clientWidth, c.clientHeight] as const);
  expect(view[0]).toBeGreaterThan(view[1]);
  expect(errors).toEqual([]);
});

test('steers by tilting the phone', async ({ page }) => {
  const errors = await open(page);
  await page.context().grantPermissions(['accelerometer', 'gyroscope']);
  const sensor = await page.context().newCDPSession(page);
  // On its side, leaning back a little: beta is the turn of the wheel.
  const turn = (beta: number): Promise<unknown> =>
    sensor.send('DeviceOrientation.setDeviceOrientationOverride', { alpha: 0, beta, gamma: -60 });
  await turn(0);
  await page.getByRole('button', { name: 'Drive' }).tap();
  await expect(page.locator('body')).toHaveClass(/tilting/);
  await expect(page.locator('#wheel')).toBeHidden();
  const steer = (): Promise<number> =>
    page.locator('#tilt i').evaluate((n) => Number(n.style.getPropertyValue('--at')));
  await turn(25);
  await expect.poll(steer).toBeGreaterThan(0.3);
  await turn(-25);
  await expect.poll(steer).toBeLessThan(-0.3);

  await page.getByRole('button', { name: 'Pause' }).tap();
  await page.getByRole('combobox', { name: 'Steering' }).selectOption('Thumb');
  await page.getByRole('button', { name: 'Keep driving' }).tap();
  await expect(page.locator('#wheel')).toBeVisible();
  expect(errors).toEqual([]);
});
