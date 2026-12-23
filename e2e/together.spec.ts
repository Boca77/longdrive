import { expect, test } from '@playwright/test';
import { DOING, type Report, type ToPlayer, type ToServer, VERSION } from '../src/net/protocol';
import { open } from './helpers';

test('drives with a friend', async ({ page, baseURL }) => {
  const errors = await open(page);
  await page.getByRole('button', { name: 'With friends' }).click();
  const sheet = page.getByRole('dialog', { name: 'Drive with friends' });
  await sheet.getByLabel('Your name').fill('Ana');
  await sheet.getByLabel('Code').fill('BCDF');
  await sheet.getByRole('button', { name: 'Join' }).click();
  await expect(sheet).toContainText('Nobody is driving under that code');
  await sheet.getByRole('button', { name: 'Start a drive' }).click();
  const code = sheet.locator('#company-code');
  await expect(code).toHaveText(/^[A-Z]{4}$/);
  expect(page.url()).toContain(`?drive=${await code.textContent()}`);

  // The friend does without a game, to spare the computer drawing two.
  const friend = new WebSocket(`${baseURL!.replace('http', 'ws')}/together`);
  const heard: ToPlayer[] = [];
  friend.onmessage = (e) => void heard.push(JSON.parse(String(e.data)) as ToPlayer);
  await new Promise((r) => (friend.onopen = r));
  const say = (what: ToServer): void => friend.send(JSON.stringify(what));
  say({
    kind: 'hello',
    version: VERSION,
    code: await code.textContent(),
    make: false,
    look: { name: 'Boris', car: 'toro', paint: 'lagoon' },
    sky: { time: 'night', weather: 'snow' },
  });
  await expect(sheet.getByRole('listitem')).toHaveCount(2);
  await expect(sheet.getByRole('listitem').last()).toContainText('Boris');
  expect(heard[0]).toMatchObject({ kind: 'welcome', players: [{ look: { name: 'Ana' } }] });

  await sheet.getByRole('button', { name: 'Drive', exact: true }).click();
  await expect(page.locator('#hud')).toBeVisible();
  type At = Extract<ToPlayer, { kind: 'at' }>;
  const onTheRoad = (m: ToPlayer): m is At =>
    m.kind === 'at' && !(m.at.at(-1)! & (DOING.away | DOING.parked));
  const report = (): Report | undefined => heard.findLast(onTheRoad)?.at;
  await expect.poll(report).toBeDefined();

  // He stops ten metres in front of her, and his name shows over the car.
  const [, x, y, z, yaw] = report()!;
  const there = [x! + Math.cos(yaw!) * 10, y!, z! + Math.sin(yaw!) * 10, yaw!];
  const beat = setInterval(() => say({ kind: 'at', at: [Date.now(), ...there, 0, 0, 0, 0, 0, 0] }), 100);
  await expect(page.locator('#tags')).toHaveText('Boris');

  clearInterval(beat);
  friend.close();
  await expect(page.locator('#notice')).toHaveText('Boris has left');
  await expect(page.locator('#tags')).toBeEmpty();

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /Friends, code/ }).click();
  await sheet.getByRole('button', { name: 'Leave this drive' }).click();
  await expect(sheet.getByRole('button', { name: 'Start a drive' })).toBeVisible();
  expect(page.url()).not.toContain('drive=');
  expect(errors).toEqual([]);
});
