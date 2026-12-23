import { expect, test } from '@playwright/test';
import { open, speed } from './helpers';

test('drives, pauses and takes a photo', async ({ page }) => {
  const errors = await open(page);
  await expect(page.getByRole('heading', { name: 'Longdrive' })).toBeVisible();
  await page.getByRole('radio', { name: 'Coast road' }).check();
  await page.getByRole('button', { name: 'Drive' }).click();
  await expect(page.locator('#hud')).toBeVisible();

  await page.keyboard.down('KeyW');
  await expect.poll(() => speed(page)).toBeGreaterThan(20);
  await page.keyboard.up('KeyW');

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Pulled over' })).toBeVisible();
  const held = await speed(page);
  await page.waitForTimeout(900);
  expect(await speed(page)).toBe(held);

  await page.getByRole('button', { name: 'Photo mode' }).click();
  await expect(page.locator('#photo')).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save photo' }).click();
  expect((await download).suggestedFilename()).toBe('longdrive.png');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('#hud')).toBeVisible();
  expect(errors).toEqual([]);
});

test('remembers settings and survives a damaged save', async ({ page }) => {
  // Loads the whole game three times.
  test.slow();
  await open(page);
  await page.getByRole('radio', { name: 'Lagoon' }).check();
  await page.getByRole('button', { name: 'Drive' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('combobox', { name: /Speed/ }).selectOption('mph');
  await page.getByRole('combobox', { name: /Traffic/ }).selectOption('Light');
  await page.reload();
  await expect(page.locator('#ui')).toHaveAttribute('data-mode', 'title', { timeout: 60_000 });
  await expect(page.getByRole('radio', { name: 'Lagoon' })).toBeChecked();
  await expect(page.locator('#unit')).toHaveText('mph');
  await expect(page.locator('#set-traffic')).toHaveValue('light');

  await page.evaluate(() => localStorage.setItem('longdrive:settings:v1', '{"quality":"ultra","volume":"x"'));
  const errors = await open(page);
  await expect(page.getByRole('radio', { name: 'Poppy red' })).toBeChecked();
  expect(errors).toEqual([]);
});

test('explains itself when WebGL is missing', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('WebGL 2');
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
});
