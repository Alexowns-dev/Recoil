import { expect, test } from '@playwright/test';

test('brawl: seven fighters, killfeed, scoreboard on Tab (v2 M24)', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/?test=1&level=foundry&mode=brawl&bot=hard');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  await expect(page.locator('.brawl-top')).toContainText('of 7');
  // 40 s of game time: the bots find and kill each other (the player stands in a hall).
  await page.evaluate(() => {
    const hook = window.__kickflip!;
    hook.setManual(true);
    for (let t = 0; t < 2400; t++) hook.step({}, 1);
  });
  await expect(page.locator('.feed-line').first()).toBeVisible();
  await page.keyboard.down('Tab');
  await expect(page.locator('.brawl-board .board-row')).toHaveCount(8);
  await page.screenshot({ path: 'artifacts/m24-brawl-board.png' });
  await page.keyboard.up('Tab');
  await expect(page.locator('.brawl-board')).toBeHidden();
  await page.screenshot({ path: 'artifacts/m24-brawl.png' });
  expect(errors).toEqual([]);
});

test('main menu: Brawl tab, bots per map, Foundry with the chosen difficulty (v2 M24)', async ({
  page,
}) => {
  await page.goto('/');
  await page.locator('[data-click="pick-mode"]').click();
  await page.locator('button[data-mode="brawl"]').click();
  await page.locator('[data-click="pick-map"]').click();
  await page.locator('button[data-arena="duel-3"]').click();
  await expect(page.locator('.play-sub')).toContainText('you + 5 bots');
  await page.locator('[data-click="pick-map"]').click();
  await page.locator('button[data-arena="foundry"]').click();
  await expect(page.locator('.play-sub')).toContainText('you + 6 bots');
  await page.locator('button[data-bot="hard"]').click();
  await page.screenshot({ path: 'artifacts/m24-menu-brawl.png' });
  await page.locator('[data-click="play"]').click();
  await expect(page).toHaveURL(/level=foundry&mode=brawl&bot=hard/);
});
