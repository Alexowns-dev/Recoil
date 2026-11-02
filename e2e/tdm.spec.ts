import { expect, test } from '@playwright/test';

test('team deathmatch on Freighter: team scores, tags, Tab tables, result (v3 M28)', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/?test=1&level=freighter&mode=tdm&bot=hard');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  await expect(page.locator('.tdm-team.blue small')).toHaveText('Blue');
  // 50 s of game time: the teams meet in the lanes and score.
  const duel = await page.evaluate(() => {
    const hook = window.__kickflip!;
    hook.setManual(true);
    for (let t = 0; t < 3000; t++) hook.step({}, 1);
    return hook.getDuel()!;
  });
  expect(duel.scores[0]! + duel.scores[1]!).toBeGreaterThan(0);
  await expect(page.locator('.feed-line').first()).toBeVisible();
  // Three teammates carry a name tag; enemies get no tag.
  await expect(page.locator('.team-tag')).toHaveCount(3);
  await page.screenshot({ path: 'artifacts/m28-tdm.png' });
  await page.keyboard.down('Tab');
  await expect(page.locator('.tdm-board .tdm-table')).toHaveCount(2);
  await expect(page.locator('.tdm-board .board-row:not(.head)')).toHaveCount(8);
  await page.screenshot({ path: 'artifacts/m28-tdm-board.png' });
  await page.keyboard.up('Tab');
  expect(errors).toEqual([]);
});

test('team deathmatch flow: deploy, then Victory, Defeat or Draw at the end (v3 M28)', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/?test=1&flow=1&level=freighter&mode=tdm&bot=easy');
  await expect(page.locator('.flow-title')).toHaveText('Team Deathmatch');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__kickflip?.getDuel()?.ticksLeft !== undefined);
  await page.waitForTimeout(3500);
  await page.evaluate(() => window.__kickflip!.endMatch());
  // The final kill cam (if anyone scored) plays first, then the result.
  await expect(page.locator('.flow-title')).toHaveText(/Victory|Defeat|Draw/, { timeout: 20_000 });
  await expect(page.locator('.tdm-final')).toBeVisible();
  await page.waitForTimeout(700); // the panel rises in
  await page.screenshot({ path: 'artifacts/m28-tdm-result.png' });
  expect(errors).toEqual([]);
});

test('main menu: Team Deathmatch lists only the big maps and starts Freighter (v3 M28)', async ({
  page,
}) => {
  await page.goto('/');
  await page.locator('[data-click="pick-mode"]').click();
  await page.locator('button[data-mode="tdm"]').click();
  await page.locator('[data-click="pick-map"]').click();
  await expect(page.locator('[data-picker="map"] .arena-card:visible')).toHaveCount(3);
  await expect(page.locator('button[data-arena="duel-1"]')).toBeHidden();
  await page.locator('button[data-arena="freighter"]').click();
  await expect(page.locator('.play-sub')).toContainText('Freighter · 4 vs 4');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'artifacts/m28-menu-tdm.png' });
  await page.locator('[data-click="play"]').click();
  await expect(page).toHaveURL(/level=freighter&mode=tdm/);
});

test('map vote after the match: two maps and Random, bots vote, the winner loads (v3 M29)', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/?test=1&flow=1&vote=8&level=freighter&mode=tdm&bot=easy');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(3000);
  await page.evaluate(() => window.__kickflip!.endMatch());
  const cards = page.locator('.match-vote .vote-card');
  await expect(cards).toHaveCount(3, { timeout: 20_000 });
  await expect(cards.nth(2)).toContainText('Random');
  const name = (await cards.nth(0).locator('b').textContent()) ?? '';
  await cards.nth(0).click();
  await expect(cards.nth(0)).toHaveClass(/mine/);
  await page.waitForTimeout(1500); // bots vote meanwhile
  await page.screenshot({ path: 'artifacts/m29-vote.png' });
  // The winner loads with the same difficulty and mode.
  await page.waitForURL(/level=.*&mode=tdm&bot=easy/, { timeout: 15_000 });
  expect(name.length).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

test('main menu: Quick Play starts a match of the playlist (v3 M29)', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-click="pick-mode"]').click();
  await page.locator('button[data-mode="quick"]').click();
  await expect(page.locator('.map-pick')).toBeHidden();
  await expect(page.locator('.play-main')).toHaveText('Quick Play');
  await page.screenshot({ path: 'artifacts/m29-menu-quick.png' });
  await page.locator('[data-click="play"]').click();
  await expect(page).toHaveURL(/playlist=quick/);
});
