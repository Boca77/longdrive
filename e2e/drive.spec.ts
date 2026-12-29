import { expect, test } from '@playwright/test';
import { LOADING, open, speed } from './helpers';

test('drives, pauses and takes a photo', async ({ page }) => {
  const errors = await open(page);
  await expect(page.getByRole('heading', { name: 'Cruisetta' })).toBeVisible();
  await page.getByLabel('Start from').selectOption('Coast road');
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
  expect((await download).suggestedFilename()).toBe('cruisetta.png');
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('#hud')).toBeVisible();
  expect(errors).toEqual([]);
});

test('goes to Skopje and drives there', async ({ page }) => {
  const errors = await open(page);
  await expect(page.locator('#map-riviera')).toHaveAttribute('aria-pressed', 'true');
  await page.click('#map-skopje');
  await expect(page.locator('#map-skopje')).toHaveAttribute('aria-pressed', 'true', { timeout: LOADING });
  await expect(page.locator('#ui')).toHaveAttribute('data-mode', 'title', { timeout: LOADING });
  await page.getByRole('button', { name: 'Drive' }).click();
  await expect(page.locator('#hud')).toBeVisible();
  await page.keyboard.down('KeyW');
  await expect.poll(() => speed(page)).toBeGreaterThan(20);
  await page.keyboard.up('KeyW');
  // Whoever drew the map is named beside it.
  await page.keyboard.press('KeyM');
  await expect(page.locator('#atlas-credit')).toBeVisible();
  // Any street in the city will do for a waypoint.
  await page.locator('#atlas-map').click({ position: { x: 590, y: 140 } });
  await expect(page.locator('#point-name')).not.toBeEmpty();
  await page.getByRole('button', { name: 'Teleport there' }).click();
  await expect(page.locator('#hud')).toBeVisible();
  await expect(page.locator('#way')).toBeHidden();
  // It stays dark until all is standing there, and then one can drive off.
  await page.keyboard.down('KeyW');
  await expect.poll(() => speed(page)).toBeGreaterThan(15);
  await page.keyboard.up('KeyW');
  expect(errors).toEqual([]);
});

test('sets a waypoint on the map, is shown where to turn, and goes there at once', async ({ page }) => {
  const errors = await open(page);
  await page.getByRole('button', { name: 'Drive' }).click();
  await page.keyboard.press('KeyM');
  const card = page.getByRole('group', { name: 'Waypoint' });
  await expect(card).toContainText('any road');
  await expect(card.getByRole('button', { name: 'Remove' })).toBeHidden();
  const map = page.locator('#atlas-map');
  await map.click({ position: { x: 450, y: 150 } });
  await expect(card).toContainText(/by road|crow/);
  // Out of sight again, and set once more from the keyboard, in the middle of the map.
  await card.getByRole('button', { name: 'Remove' }).click();
  await expect(card).toContainText('any road');
  await page.keyboard.press('KeyX');
  await expect(card).toContainText(/by road|crow/);
  await card.getByRole('button', { name: 'Drive there' }).click();
  const way = page.getByRole('group', { name: 'The way' });
  await expect(way).toBeVisible();
  await expect(page.locator('#way-away')).toHaveText(/\d (m|km)$/);
  await page.keyboard.press('KeyM');
  await card.getByRole('button', { name: 'Teleport there' }).click();
  await expect(page.locator('#hud')).toBeVisible();
  await expect(way).toBeHidden();
  expect(errors).toEqual([]);
});

test('can be passed on and installed', async ({ page, request }) => {
  await page.addInitScript(() => {
    Object.assign(navigator, {
      canShare: () => true,
      share: ({ files }: ShareData) => {
        const [f] = files!;
        Object.assign(window, { sent: `${f!.name} ${f!.type} ${f!.size > 5000}` });
        return Promise.resolve();
      },
    });
  });
  const errors = await open(page);
  const install = page.getByRole('button', { name: 'Install' });
  await expect(install).toBeHidden();
  await page.evaluate(() => {
    const e = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), {
      prompt: () => Promise.resolve(Object.assign(window, { asked: true })),
    });
    window.dispatchEvent(e);
  });
  await install.click();
  await expect(install).toBeHidden();
  expect(await page.evaluate(() => 'asked' in window)).toBe(true);

  // Everything the page and its manifest point to is there.
  const { icons } = (await (await request.get('/manifest.webmanifest')).json()) as {
    icons: { src: string }[];
  };
  const picture = await page.locator('meta[property="og:image"]').getAttribute('content');
  for (const src of [...icons.map((i) => i.src), picture!, 'apple-touch-icon.png']) {
    const answer = await request.get(new URL(src, page.url()).href);
    expect(answer.headers()['content-type'], src).toMatch(/^image\//);
  }

  await page.getByRole('button', { name: 'Drive' }).click();
  await page.keyboard.press('KeyP');
  await page.getByRole('button', { name: 'Share photo' }).click();
  await expect
    .poll(() => page.evaluate(() => (window as { sent?: string }).sent))
    .toBe('cruisetta.jpg image/jpeg true');
  expect(errors).toEqual([]);
});

test('opens the garage, and keeps what is not earned under lock', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('longdrive:settings:v1')) return;
    localStorage.setItem('cruisetta:stunts:v1', JSON.stringify({ points: 9000, jump: 60 }));
    localStorage.setItem('longdrive:settings:v1', JSON.stringify({ paint: 'gold', horn: 'ship' }));
  });
  const errors = await open(page);
  // Gold has not been earned, whatever the settings say.
  await expect(page.getByRole('radio', { name: 'Poppy red' })).toBeChecked();
  await page.getByRole('button', { name: 'Garage' }).click();
  const garage = page.getByRole('dialog', { name: 'Garage' });
  await expect(garage).toContainText('2 of 23 earned');
  await garage.getByRole('button', { name: 'Gold, locked' }).click({ force: true });
  await expect(page.locator('#garage-note')).toHaveText('Gold: find all the places');
  await garage.getByRole('button', { name: 'Liquorice' }).click();
  await garage.getByRole('button', { name: 'Flames' }).click();
  await expect(garage.getByRole('button', { name: 'Flames' })).toHaveAttribute('aria-pressed', 'true');
  await expect(garage.getByRole('button', { name: 'Gold, locked' })).toHaveAttribute('aria-pressed', 'false');
  await garage.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('radio', { name: 'Poppy red' })).not.toBeChecked();
  // Choosing something else on the title screen leaves the paint alone.
  await page.getByRole('radio', { name: 'Cicala' }).check();
  await page.getByRole('button', { name: 'Garage' }).click();
  await expect(garage.getByRole('button', { name: 'Liquorice' })).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('drives to a garage off the map, tunes the car there, and knows Boris', async ({ page }) => {
  const errors = await open(page);
  await page.getByRole('button', { name: 'Drive' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Find a garage' }).click();
  await page
    .getByRole('dialog', { name: 'Garages' })
    .getByRole('button', { name: 'Go straight there' })
    .click();
  await expect(page.getByRole('group', { name: /^Officina/ })).toBeVisible();
  await page.keyboard.press('Enter');

  const garage = page.getByRole('dialog', { name: 'Garage' });
  await garage.getByRole('button', { name: 'Tuning' }).click();
  const facts = page.locator('#garage-facts');
  await expect(facts).toContainText('248 km/h');
  await garage.getByRole('button', { name: 'Street engine' }).click();
  await expect(facts).not.toContainText('248 km/h');
  await expect(garage.getByRole('button', { name: 'Race engine, locked' })).toBeVisible();

  // The word opens a door that is not there otherwise.
  await expect(garage.getByRole('button', { name: 'Boris' })).toBeHidden();
  await page.keyboard.type('boris');
  await garage.getByLabel('Top speed').fill('5000');
  await garage.getByLabel('Power').fill('2000');
  await garage.getByLabel('Power').blur();
  await expect(garage.getByLabel('Top speed')).toHaveValue('900');
  await garage.getByRole('button', { name: 'Fly as a ghost' }).click();
  const flight = page.getByRole('region', { name: 'Ghost flight' });
  await expect(flight).toBeVisible();
  await page.keyboard.down('Space');
  await page.waitForTimeout(600);
  await page.keyboard.up('Space');
  await flight.getByRole('button', { name: 'Back to the car' }).click();
  await expect(page.locator('#hud')).toBeVisible();
  expect(errors).toEqual([]);
});

test('holds a speed with cruise control until the brake is touched', async ({ page }) => {
  const errors = await open(page);
  await page.getByRole('combobox', { name: 'Time of day' }).first().selectOption('Night');
  await page.getByRole('combobox', { name: 'Weather' }).first().selectOption('Rain');
  await page.getByLabel('Start from').selectOption('Motorway');
  await page.getByRole('button', { name: 'Drive' }).click();
  const cruise = page.locator('#cruise-set');
  await page.keyboard.press('KeyF');
  await expect(cruise).toHaveText('Cruise 5');
  await page.keyboard.down('KeyE');
  await expect(cruise).toHaveText(/Cruise [3-9]\d/);
  await page.keyboard.up('KeyE');
  await expect.poll(() => speed(page)).toBeGreaterThan(15);
  await expect(cruise).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.down('KeyS');
  await expect(cruise).toHaveText('Cruise');
  await page.keyboard.up('KeyS');
  expect(errors).toEqual([]);
});

test('remembers settings and survives a damaged save', async ({ page }) => {
  // Loads the whole game three times.
  test.slow();
  await open(page);
  await page.getByRole('radio', { name: 'Lagoon' }).check();
  // Every car has a card of its own.
  const card = page.locator('#card');
  await expect(card).toContainText('Rondine');
  await page.getByRole('radio', { name: 'Saetta' }).check();
  await expect(card).toContainText('Aventador');
  await expect(card).toContainText('316 km/h');
  await page.getByRole('radio', { name: 'Mulo' }).check();
  await expect(card).toContainText('Four-wheel drive');
  await page.getByRole('button', { name: 'Drive' }).click();
  await page.keyboard.press('Escape');
  await page.getByRole('combobox', { name: /Speed/ }).selectOption('mph');
  await page.getByRole('combobox', { name: /Traffic/ }).selectOption('Light');
  await page.locator('#set-weather').selectOption('Snow');
  await expect(page.getByRole('checkbox', { name: 'Car damage' })).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Breakable scenery' })).not.toBeChecked();
  await page.getByRole('checkbox', { name: 'Breakable scenery' }).check();
  await page.reload();
  await expect(page.locator('#ui')).toHaveAttribute('data-mode', 'title', { timeout: LOADING });
  await expect(page.getByRole('radio', { name: 'Lagoon' })).toBeChecked();
  await expect(page.getByRole('radio', { name: 'Mulo' })).toBeChecked();
  await expect(card).toContainText('97 mph');
  await expect(page.locator('#unit')).toHaveText('mph');
  await expect(page.locator('#set-traffic')).toHaveValue('light');
  await expect(page.locator('#set-car-damage')).not.toBeChecked();
  await expect(page.locator('#set-scenery-damage')).toBeChecked();
  await expect(page.locator('#pick-weather')).toHaveValue('snow');

  await page.evaluate(() => localStorage.setItem('longdrive:settings:v1', '{"quality":"ultra","volume":"x"'));
  const errors = await open(page);
  await expect(page.getByRole('radio', { name: 'Poppy red' })).toBeChecked();
  expect(errors).toEqual([]);
});

test('finds a race on the map and starts it', async ({ page }) => {
  const errors = await open(page);
  await page.getByRole('button', { name: 'Drive' }).click();
  await page.keyboard.press('KeyM');
  const map = page.getByRole('dialog', { name: 'Races' });
  await expect(map).toBeVisible();
  await page.keyboard.press('KeyM');
  await expect(map).toBeHidden();

  await page.getByRole('button', { name: 'Open the map' }).click();
  await map.getByRole('button', { name: /Coast Run/ }).click();
  await map.getByRole('button', { name: 'Show the way' }).click();
  await expect(map).toBeHidden();
  await page.keyboard.press('KeyM');
  await expect(map.getByRole('button', { name: 'Hide the way' })).toBeVisible();
  await map.getByRole('button', { name: 'Go straight there' }).click();

  const offer = page.getByRole('group', { name: 'Coast Run' });
  await expect(offer).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('#race-place')).toHaveText('4th of 4');
  await expect(offer).toBeHidden();
  await expect(page.locator('#race-time')).not.toHaveText('0:00.0');

  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Leave the race' }).click();
  await expect(page.locator('#race')).toBeHidden();

  // The same again, with nobody but the clock.
  await page.keyboard.press('KeyM');
  await map.getByRole('button', { name: /Coast Run/ }).click();
  await map.getByRole('button', { name: 'Go straight there' }).click();
  await expect(offer.getByRole('button', { name: /Race the clock/ })).toBeVisible();
  await page.keyboard.press('KeyG');
  await expect(page.locator('#race-place')).toHaveText('Time trial');
  await expect(page.locator('#race-time')).not.toHaveText('0:00.0');
  expect(errors).toEqual([]);
});

test('finds places, and changes the station', async ({ page }) => {
  const errors = await open(page);
  await page.getByRole('button', { name: 'Drive' }).click();
  // The city is a place itself.
  await expect(page.locator('#arrival-name')).toHaveText('City Centre');
  await expect(page.locator('#arrival-new')).toHaveText('New place, 1 of 28');
  await page.keyboard.press('KeyH');
  await page.keyboard.press('KeyT');
  await expect(page.locator('#tune')).toContainText('Costa FM');

  await page.keyboard.press('KeyM');
  await page.getByRole('button', { name: 'Places 1/28' }).click();
  await expect(page.locator('#race-list li')).toHaveCount(28);
  await page.getByRole('button', { name: /Follow the smoke/ }).click();
  await page.getByRole('button', { name: 'Show the way' }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#journey-places')).toHaveText('1 of 28');
  await expect(page.getByRole('combobox', { name: 'Radio' })).toHaveValue('costa');
  expect(errors).toEqual([]);
});

test('asks no real station before it is turned on, and says when one is not available', async ({ page }) => {
  const asked: string[] = [];
  // Nobody out there is bothered by a test.
  await page.route(/antenna5stream|skyradio/, (route) => {
    asked.push(route.request().url());
    return route.abort();
  });
  await open(page);
  await page.getByRole('button', { name: 'Drive' }).click();
  await expect(page.locator('#hud')).toBeVisible();
  await page.keyboard.press('KeyT');
  await expect(page.locator('#tune')).toContainText('Costa FM');
  expect(asked).toEqual([]);

  await page.keyboard.press('KeyL');
  await expect(page.locator('#tune')).toContainText('Antenna 5');
  await expect(page.locator('#tune')).toContainText('not available');
  await page.keyboard.press('KeyT');
  await expect(page.locator('#tune')).toContainText('Sky Radio');
  await page.keyboard.press('Escape');
  const radio = page.getByRole('combobox', { name: 'Radio' });
  await expect(radio).toHaveValue('sky');
  await radio.selectOption('sole');
  await expect(page.locator('#live-state')).toBeEmpty();
});

test('builds a ramp and drives over it', async ({ page }) => {
  const errors = await open(page);
  await page.getByRole('button', { name: 'Drive' }).click();
  await expect(page.locator('#hud')).toBeVisible();
  await page.keyboard.press('KeyV');
  await expect(page.getByRole('region', { name: 'Ramp studio' })).toBeVisible();
  const { width, height } = page.viewportSize()!;
  await page.mouse.click(width / 2, height / 2);
  await expect(page.locator('#studio-count')).toHaveText('1 of 120');

  // Change it, take it away, and think better of that.
  await page.getByRole('button', { name: 'Change' }).click();
  await page.mouse.click(width / 2, height / 2);
  await page.getByRole('slider', { name: 'Length' }).fill('20');
  await page.getByRole('button', { name: 'Remove' }).click();
  await expect(page.locator('#studio-count')).toHaveText('0 of 120');
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('#studio-count')).toHaveText('1 of 120');
  await page.mouse.click(width / 2, height / 2);
  await expect(page.getByRole('slider', { name: 'Length' })).toHaveValue('20');

  await page.getByRole('button', { name: 'Try it' }).click();
  await expect(page.locator('#hud')).toBeVisible();
  const saved = await page.evaluate(() => localStorage.getItem('cruisetta:works:v1'));
  expect(JSON.parse(saved!)).toMatchObject([{ kind: 'ramp', long: 20 }]);
  expect(errors).toEqual([]);
});

test('drags the map about', async ({ page }) => {
  const errors = await open(page);
  await page.getByRole('button', { name: 'Drive' }).click();
  await page.keyboard.press('KeyM');
  const map = page.locator('#atlas-map');
  await expect(map).toBeVisible();
  const picture = (): Promise<string> => map.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  const before = await picture();
  await page.mouse.move(450, 200);
  await page.mouse.down();
  await page.mouse.move(520, 200, { steps: 4 });
  await page.mouse.up();
  await expect.poll(picture).not.toBe(before);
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

test('is played start to finish with a controller', async ({ page }) => {
  await page.addInitScript(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
    const pad = {
      id: 'Xbox Wireless Controller',
      index: 0,
      connected: true,
      mapping: 'standard',
      axes: [0, 0, 0, 0],
      buttons,
    };
    Object.assign(window, { pad });
    navigator.getGamepads = () => [pad] as unknown as Gamepad[];
  });
  const errors = await open(page);
  const set = (i: number, value: number): Promise<void> =>
    page.evaluate(
      ([i, value]) => {
        const { pad } = window as unknown as { pad: { buttons: { pressed: boolean; value: number }[] } };
        Object.assign(pad.buttons[i!]!, { pressed: value! > 0, value });
      },
      [i, value],
    );
  /** Taps a button, giving the game a frame to see it go down and up. */
  const frame = (): Promise<void> =>
    page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))));
  const tap = async (i: number): Promise<void> => {
    await set(i, 1);
    await frame();
    await set(i, 0);
    await frame();
  };
  const [A, B, RT, MENU, UP, DOWN, LEFT, RIGHT] = [0, 1, 7, 9, 12, 13, 14, 15];

  // From Drive to the paints and along to the second.
  await tap(LEFT);
  await tap(RIGHT);
  await expect(page.getByRole('radio', { name: 'Lagoon' })).toBeChecked();
  // Up to the lists, along to the time of day, and on to the next one.
  await tap(UP);
  await expect(page.locator('#pick-spawn')).toBeFocused();
  await tap(RIGHT);
  await tap(A);
  await expect(page.locator('#pick-time')).toHaveValue('sunset');
  // Up to the cars and along to the second.
  await tap(UP);
  await tap(RIGHT);
  await expect(page.getByRole('radio', { name: 'Cicala' })).toBeChecked();
  await tap(A);
  await expect(page.locator('#hud')).toBeVisible();
  await expect(page.locator('#hint')).toContainText('RT to go');

  await set(RT, 1);
  await expect.poll(() => speed(page)).toBeGreaterThan(20);
  await set(RT, 0);

  await tap(MENU);
  await expect(page.getByRole('dialog', { name: 'Pulled over' })).toBeVisible();
  await expect(page.locator('#pad-keys')).toBeVisible();
  await expect(page.locator('#keys')).toBeHidden();
  await tap(DOWN);
  await expect(page.getByRole('button', { name: 'Map, places and races' })).toBeFocused();
  await tap(A);
  await expect(page.locator('#race-0')).toBeFocused();
  await tap(B);
  await expect(page.locator('#hud')).toBeVisible();
  await tap(MENU);
  await tap(DOWN);
  await tap(DOWN);
  await expect(page.getByRole('button', { name: 'Build ramps' })).toBeFocused();
  await tap(DOWN);
  await expect(page.getByRole('button', { name: 'Photo mode' })).toBeFocused();
  await tap(A);
  await expect(page.locator('#photo')).toBeVisible();
  await tap(B);
  await expect(page.locator('#hud')).toBeVisible();
  expect(errors).toEqual([]);
});
