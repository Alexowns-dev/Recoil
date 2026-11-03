import { expect, test } from '@playwright/test';

/**
 * v3 M30: the top bar's chip opens the profile: card, name, robot (3D preview), card
 * parts, records, stats and a progress file to save and load.
 */
test('profile: name, robot, card, records, stats, backup', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/');
  await page.locator('[data-click="profile"]').click({ timeout: 15_000 });
  const panel = page.locator('.profile-menu');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.player-card')).toContainText('Player');

  // A new name: the card shows it, and the top bar after Back.
  await panel.locator('.profile-name').fill('Neo Ranger');
  await panel.locator('.profile-name').press('Enter');
  await panel.locator('.profile-name').blur();
  await expect(panel.locator('.player-card')).toContainText('Neo Ranger');

  // Robots: free ones pick, locked ones do not.
  await panel.locator('[data-robot="scout"]').click();
  await expect(panel.locator('[data-robot="scout"]')).toHaveClass(/active/);
  await expect(panel.locator('[data-robot="warden"]')).toHaveClass(/locked/);
  await panel.locator('[data-robot="warden"]').click();
  await expect(panel.locator('[data-robot="scout"]')).toHaveClass(/active/);
  await page.waitForTimeout(600);
  await page.screenshot({ path: 'artifacts/m30-profile-robot.png' });

  await panel.locator('[data-tab="card"]').click();
  await panel.locator('[data-kind="background"][data-part="noon"]').click();
  await panel.locator('[data-kind="emblem"][data-part="star"]').click();
  await expect(panel.locator('[data-kind="emblem"][data-part="star"]')).toHaveClass(/active/);
  await page.screenshot({ path: 'artifacts/m30-profile-card.png' });

  await panel.locator('[data-tab="records"]').click();
  await expect(panel.locator('.profile-table')).toContainText('Rooftops');
  await panel.locator('[data-tab="stats"]').click();
  await expect(panel.locator('.profile-table')).toContainText('Team Deathmatch');
  await page.screenshot({ path: 'artifacts/m30-profile-stats.png' });

  // The progress file: save it, change the name, load it back.
  await panel.locator('[data-tab="backup"]').click();
  const download = page.waitForEvent('download');
  await panel.getByRole('button', { name: 'Save progress file' }).click();
  const file = await download;
  const path = await file.path();
  await panel.locator('.profile-name').fill('Someone Else');
  await panel.locator('.profile-name').blur();
  await expect(panel.locator('.player-card')).toContainText('Someone Else');
  await panel.locator('.backup-file').setInputFiles(path);
  await expect(panel.locator('.backup-note')).toContainText('Restored');
  await page.waitForLoadState('load');
  await page.locator('[data-click="profile"]').waitFor({ timeout: 15_000 });
  await expect(page.locator('.mm-name')).toHaveText('Neo Ranger');
  await page.waitForTimeout(800);
  await page.screenshot({
    path: 'artifacts/m30-menu-chip.png',
    clip: { x: 880, y: 0, width: 400, height: 90 },
  });

  // A match: the player's robot and name in the game (the scout's antenna glows cyan).
  await page.goto('/?test=1&level=duel-1&bot=easy');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5, null, { timeout: 20_000 });
  expect(errors).toEqual([]);
});
