import { expect, test } from '@playwright/test';

/** German (2026-11-15): chosen in Settings, every screen translated; English by default. */

test.describe('a German browser', () => {
  test.use({ locale: 'de-DE' });
  test('starts in English until German is chosen (2026-11-16)', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('.mm-tab[data-click="locker"]')).toHaveText('Locker', {
      timeout: 15_000,
    });
    await expect(page.locator('.mm-version').first()).toHaveText(/^v\d+\.\d+\.\d+$/);
  });
});

test('the game speaks German: menu, locker, settings, guide, and back to English', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.addInitScript(() => {
    if (localStorage.getItem('e2e.seeded')) return;
    localStorage.setItem('e2e.seeded', '1');
    localStorage.setItem('kickflip.lang', 'de');
    localStorage.setItem('kickflip.contracts.v1', JSON.stringify({ counters: { 'kills.0': 7 } }));
  });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.locator('.mm-tab[data-click="locker"]')).toHaveText('Spind', {
    timeout: 15_000,
  });
  await expect(page.locator('.play-main')).toHaveText('Duell spielen');
  await page.screenshot({ path: 'artifacts/de-menu.png' });

  await page.locator('[data-click="locker"]').click();
  const lk = page.locator('.locker-menu');
  await expect(lk.locator('[data-tab="contracts"]')).toHaveText('Aufträge');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'artifacts/de-locker-weapons.png' });
  await lk.locator('[data-tab="contracts"]').click();
  await expect(lk.locator('.lk-now')).toContainText('Besiege 15 Gegner mit der Pistole');
  await expect(lk.locator('.lk-now')).toContainText('7 / 15');
  await page.screenshot({ path: 'artifacts/de-locker-contracts.png' });
  await lk.locator('[data-tab="shop"]').click();
  await expect(lk.locator('.lk-shophead')).toContainText('Täglicher Shop');
  await expect(lk.locator('.lk-visit')).toContainText('für deinen ersten Besuch heute');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: 'artifacts/de-locker-shop.png' });
  await lk.locator('[data-click="back"]').click();

  await page.locator('[data-click="guide"]').click();
  await expect(page.locator('.guide-page h3')).toContainText('Gehen und sprinten');
  await page.locator('.guide-menu [data-click="back"]').click();

  // Settings: the language row; English reloads the page in English.
  await page.locator('.mm-tab[data-click="settings"]').click();
  const settings = page.locator('.settings-menu');
  await expect(settings.locator('.set-group-title').first()).toHaveText('Sprache');
  await page.screenshot({ path: 'artifacts/de-settings.png' });
  await Promise.all([
    page.waitForEvent('load'),
    settings.locator('[data-click="lang"][data-value="en"]').click(),
  ]);
  await expect(page.locator('.mm-tab[data-click="locker"]')).toHaveText('Locker', {
    timeout: 15_000,
  });
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  expect(errors).toEqual([]);
});

test('a duel starts in German', async ({ page }) => {
  await page.goto('/?test=1&level=duel-1&bot=easy&lang=de');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  await expect(page.locator('.hud-gun-name')).toHaveText('Pistole');
  await page.screenshot({ path: 'artifacts/de-duel.png' });
});
