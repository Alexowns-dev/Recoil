import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

/**
 * v3 M29 playtest: K keeps the last 30 s; the Clips screen lists the clip, plays it on its
 * map (eyes and chase camera) and downloads it as a video.
 */
test('clips: K saves, the menu lists it, it plays and downloads', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/?test=1&level=duel-1&bot=easy');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5, null, { timeout: 20_000 });
  // A few seconds on tape, the player walking and shooting.
  await page.evaluate(() => window.__kickflip!.holdInput({ moveZ: 1, buttons: 4 }));
  await page.waitForTimeout(2500);
  // Then the sniper, scoped in: the clip must zoom and show the scope too.
  await page.evaluate(() => window.__kickflip!.holdInput({ buttons: (2 << 6) | 16 }));
  // Until the scope is fully up (under load the page runs few frames).
  await expect(page.locator('.scope.on')).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(500);
  await page.keyboard.press('KeyK');
  await expect(page.locator('.clip-toast')).toContainText('Clip saved');

  await page.goto('/');
  await page.locator('[data-click="clips"]').click();
  const card = page.locator('.clip-card');
  await expect(card).toHaveCount(1);
  await expect(card).toContainText('Plaza');
  await page.waitForTimeout(400); // the card fades in
  await page.screenshot({ path: 'artifacts/m29-clips-menu.png' });

  await card.getByRole('button', { name: 'Watch' }).first().click();
  await expect(page).toHaveURL(/clip=/, { timeout: 15_000 });
  const bar = page.locator('.clip-bar');
  await expect(bar).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('.hud-weapon')).toBeHidden();
  await expect(page.locator('.clip-export')).toBeHidden();
  // Without a click the browser may hold the sound back: the clip then waits for one.
  const gate = page.locator('.clip-start');
  await page.waitForTimeout(800);
  if (await gate.isVisible()) {
    await expect(page.locator('.clip-time')).toHaveText('0:00');
    await gate.click();
    await expect(gate).toBeHidden();
  }
  // Played to the end it rests on the last frame: scoped in.
  await expect(page.locator('.scope.on')).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: 'artifacts/m29-clip-eyes.png' });
  await bar.getByRole('button', { name: 'Eyes' }).click();
  await expect(bar.getByRole('button', { name: 'Chase' })).toBeVisible();
  await expect(page.locator('.scope.on')).toBeHidden();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'artifacts/m29-clip-chase.png' });

  const download = page.waitForEvent('download', { timeout: 60_000 });
  await bar.getByRole('button', { name: 'Download video' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^recoil-duel-1-.*\.(mp4|webm)$/);
  // v3 M31 playtest (some clips had no sound): the file really holds the shots' sound.
  const bytes = await readFile(await file.path());
  const peak = await page.evaluate(async (b64) => {
    const raw = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const audio = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(raw.buffer);
    return audio.getChannelData(0).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  }, bytes.toString('base64'));
  expect(peak).toBeGreaterThan(0.01);
  await page.keyboard.press('Escape');
  await expect(page.locator('.clip-card')).toHaveCount(1, { timeout: 15_000 });
  expect(errors).toEqual([]);
});
