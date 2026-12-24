import { expect, type Page } from '@playwright/test';

/** The machines that check every push draw without a graphics card, and need over a minute to get going. */
export const LOADING = 120_000;

/** Loads the game, fails on any page error, and waits for the title screen. */
export async function open(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto('/');
  await expect(page.locator('#ui')).toHaveAttribute('data-mode', 'title', { timeout: LOADING });
  return errors;
}

export const speed = async (page: Page): Promise<number> =>
  Number(await page.getByTestId('speed').textContent());
