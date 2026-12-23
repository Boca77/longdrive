import { expect, type Page } from '@playwright/test';

/** Loads the game, fails on any page error, and waits for the title screen. */
export async function open(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/');
  await expect(page.locator('#ui')).toHaveAttribute('data-mode', 'title', { timeout: 60_000 });
  return errors;
}

export const speed = async (page: Page): Promise<number> =>
  Number(await page.getByTestId('speed').textContent());
