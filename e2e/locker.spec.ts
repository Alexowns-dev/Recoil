import { expect, test, type Page } from '@playwright/test';

/** Locker milestone (2026-11-15): skins per gun, robot, contracts, daily shop. */

const openLocker = async (page: Page): Promise<void> => {
  await page.locator('[data-click="locker"]').click({ timeout: 15_000 });
  await expect(page.locator('.locker-menu .lk-panel')).toBeVisible();
};

test('locker: a skin per gun, robot, contracts with progress, buying in the daily shop', async ({
  page,
}) => {
  test.setTimeout(150_000); // every pattern compiles once under software WebGL
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && /shader|program|WebGL/i.test(msg.text())) errors.push(msg.text());
  });
  // Some progress first: 7 pistol kills, enough Bolts for one rare skin.
  await page.addInitScript(() => {
    if (localStorage.getItem('e2e.seeded')) return;
    localStorage.setItem('e2e.seeded', '1');
    localStorage.setItem('kickflip.contracts.v1', JSON.stringify({ counters: { 'kills.0': 7 } }));
    localStorage.setItem(
      'kickflip.wallet.v1',
      JSON.stringify({ balance: 4000, earned: 4000, welcomed: true }),
    );
  });
  await page.goto('/');
  await openLocker(page);
  const lk = page.locator('.locker-menu');
  await expect(lk.locator('.lk-wallet')).toContainText('4,000');

  // Weapons: every skin of the pistol, rendered as pictures (all patterns compile).
  const tiles = lk.locator('.lk-grid .lk-tile');
  await expect(tiles).toHaveCount(39);
  await expect(lk.locator('.lk-grid .lk-thumb.ready')).toHaveCount(39, { timeout: 120_000 });
  await page.screenshot({ path: 'artifacts/locker-weapons.png' });

  // A free skin goes on the pistol only; the sniper keeps its own.
  await lk.locator('.lk-tile[data-skin="carbon"]').click();
  await lk.getByRole('button', { name: 'Equip on the Pistol' }).click();
  await expect(lk.locator('.lk-gun[data-gun="0"] small')).toHaveText('Carbon');
  await expect(lk.locator('.lk-gun[data-gun="1"] small')).toHaveText('Standard');
  // A skin from the shop says where it comes from; a contract skin shows its step.
  await lk.locator('.lk-tile[data-skin="lava"]').click();
  await expect(lk.locator('.lk-stage-action')).toContainText(/shop/);
  await lk.locator('.lk-tile[data-skin="kickback"]').click();
  await expect(lk.locator('.lk-stage-action')).toContainText('Pistol contract');
  await lk.locator('.lk-gun[data-gun="3"]').click();
  await expect(lk.locator('.lk-tile[data-skin="kickback"]')).toHaveCount(0);
  await expect(lk.locator('.lk-tile[data-skin="phantomedge"]')).toHaveCount(1);

  // Robot: free frames can be worn, locked ones say their level; finishes preview.
  await lk.locator('[data-tab="robot"]').click();
  await lk.locator('[data-frame="scout"]').click();
  await lk.getByRole('button', { name: 'Be the Scout' }).click();
  await expect(lk.locator('[data-frame="scout"]')).toHaveClass(/on/);
  await expect(lk.locator('[data-frame="warden"]')).toHaveClass(/locked/);
  await lk.locator('[data-finish="cobalt"]').click();
  await expect(lk.locator('.lk-stage-title h3')).toContainText('Cobalt');
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'artifacts/locker-robot.png' });

  // Contracts: what to do, where, how far.
  await lk.locator('[data-tab="contracts"]').click();
  // The line closest to its payout opens first: the pistol, 7 of 15.
  await expect(lk.locator('.lk-now')).toContainText('Get 15 kills with the pistol');
  await expect(lk.locator('.lk-now')).toContainText('7 / 15');
  // Every line once, plus the pistol under Almost done.
  await expect(lk.locator('.lk-crow')).toHaveCount(12);
  await lk.locator('.lk-crow[data-line="royale"]').click();
  await expect(lk.locator('.lk-now')).toContainText('Finish in the top 10 in 3 matches');
  await page.screenshot({ path: 'artifacts/locker-contracts.png' });

  // Shop: buy the cheapest gun offer with a confirm step; it then counts as owned.
  await lk.locator('[data-tab="shop"]').click();
  await expect(lk.locator('.lk-offer')).toHaveCount(6);
  await expect(lk.locator('.lk-countdown')).toHaveText(/\d+:\d\d:\d\d/);
  const prices = await lk
    .locator('.lk-offer .lk-price')
    .allInnerTexts()
    .then((t) => t.map((x) => Number(x.replace(/\D/g, ''))));
  const cheapest = prices.indexOf(Math.min(...prices));
  await lk.locator('.lk-offer').nth(cheapest).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'artifacts/locker-shop.png' });
  await lk.locator('[data-ask]').click();
  await expect(lk.locator('[data-buy]')).toBeVisible();
  await lk.locator('[data-buy]').click();
  await expect(lk.locator('.lk-offer').nth(cheapest)).toHaveClass(/owned/);
  await expect(lk.locator('.lk-wallet')).toContainText(
    // 50 Bolts came with the first shop visit of the day.
    (4000 + 50 - (prices[cheapest] ?? 0)).toLocaleString('en-US'),
  );
  await expect(lk.locator('.lk-ledger')).toContainText('Bought');

  // Everything stays after a reload.
  await page.reload();
  await openLocker(page);
  await expect(lk.locator('.lk-gun[data-gun="0"] small')).toHaveText('Carbon');
  expect(errors).toEqual([]);
});

test('in a match every gun wears its own skin', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.addInitScript(() => {
    localStorage.setItem(
      'kickflip.locker.v1',
      JSON.stringify({
        owned: ['lava@0', 'holo@2'],
        guns: ['lava', 'sandstone', 'holo', 'sandstone'],
        robot: 'factory',
      }),
    );
  });
  await page.goto('/?test=1&level=duel-1&bot=easy');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  await page.evaluate(() => window.__kickflip!.setManual(true));
  await page.evaluate(() => window.__kickflip!.step({ yaw: Math.PI / 2 }, 30));
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'artifacts/locker-ingame-pistol.png' });
  await page.evaluate(() => window.__kickflip!.step({ yaw: Math.PI / 2, buttons: 3 << 6 }, 40));
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'artifacts/locker-ingame-smg.png' });
  await expect(page.locator('.hud-gun-name')).toHaveText('SMG');
  expect(errors).toEqual([]);
});
