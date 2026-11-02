import { expect, test } from '@playwright/test';

/**
 * Bug sweep (v2 M26 playtest): every level in every mode it offers loads, runs two
 * seconds of moving, jumping, shooting and weapon switching, and logs no error.
 */
const PAGES = [
  'level=playground',
  'level=course-1',
  'level=spire-run',
  'level=rooftops',
  'level=aim-range&aim=flick',
  'level=aim-range&aim=tracking',
  'level=test-room',
  'level=duel-1&bot=easy',
  'level=duel-2&bot=insane',
  'level=duel-3&bot=medium',
  'level=foundry&bot=hard',
  'level=duel-1&mode=brawl&bot=hard',
  'level=duel-2&mode=brawl&bot=easy',
  'level=duel-3&mode=brawl&bot=insane',
  'level=foundry&mode=brawl&bot=medium',
  'level=freighter&mode=tdm&bot=hard',
  'level=foundry&mode=tdm&bot=easy',
];

for (const query of PAGES) {
  test(`sweep: ${query}`, async ({ page }) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await page.goto(`/?test=1&${query}`);
    await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
    await page.evaluate(() => {
      const hook = window.__kickflip!;
      hook.setManual(true);
      for (let t = 0; t < 120; t++) {
        const slot = Math.floor(t / 30) % 4;
        hook.step(
          {
            moveZ: 1,
            moveX: t % 40 < 20 ? 1 : -1,
            yaw: t * 0.03,
            pitch: -0.1,
            buttons: (t % 10 === 0 ? 1 : 0) | (t % 7 === 0 ? 4 : 0) | ((slot + 1) << 6),
          },
          1,
        );
      }
    });
    await page.waitForTimeout(300);
    expect(errors).toEqual([]);
  });
}

test('sweep: every menu screen opens and closes', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/');
  for (const mode of ['duel', 'brawl', 'practice', 'duel']) {
    await page.locator('[data-click="pick-mode"]').click();
    await page.locator(`button[data-mode="${mode}"]`).click();
  }
  for (const id of ['duel-2', 'duel-3', 'foundry', 'random', 'duel-1']) {
    await page.locator('[data-click="pick-map"]').click();
    await page.locator(`button[data-arena="${id}"]`).click();
  }
  // A picker closes with Escape and with a click on the dim around it.
  await page.locator('[data-click="pick-map"]').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-picker="map"]')).toBeHidden();
  await page.locator('[data-click="pick-mode"]').click();
  await page.locator('[data-picker="mode"]').click({ position: { x: 10, y: 200 } });
  await expect(page.locator('[data-picker="mode"]')).toBeHidden();
  for (const name of ['How to play', 'Locker', 'Settings']) {
    await page.getByRole('button', { name: new RegExp(`^${name}`) }).click();
    if (name === 'Settings') {
      for (const tab of await page.locator('.set-tab').all()) await tab.click();
    }
    await page.getByRole('button', { name: 'Back' }).first().click();
    await expect(page.locator('.main-menu')).toBeVisible();
  }
  expect(errors).toEqual([]);
});
