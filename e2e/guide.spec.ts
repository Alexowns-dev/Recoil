import { expect, test } from '@playwright/test';

test('main menu: how to play and the locker (M17)', async ({ page }) => {
  test.setTimeout(90_000); // two live 3D previews under software WebGL
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/');
  await expect(page.locator('.new-badge')).toBeVisible({ timeout: 15_000 });
  await page.screenshot({ path: 'artifacts/m17-menu.png' });

  await page.getByRole('button', { name: /How to play/ }).click();
  // v3 M29: short pages, one animation each, paged with Next, the dots or the arrow keys.
  const guide = page.locator('.guide-menu');
  await expect(guide.locator('.guide-dot')).toHaveCount(8);
  await expect(guide.locator('.guide-page h3')).toContainText('Walk and sprint');
  await expect(guide.locator('.guide-caps kbd').first()).toHaveText('W');
  await page.waitForTimeout(900); // mid-animation
  await page.screenshot({ path: 'artifacts/m17-guide.png' });
  await guide.getByRole('button', { name: /Next/ }).click();
  await expect(guide.locator('.guide-page h3')).toContainText('Recoil jump');
  await page.keyboard.press('ArrowRight');
  await expect(guide.locator('.guide-page h3')).toContainText('Neon slide');
  await page.waitForTimeout(1000);
  await page.screenshot({ path: 'artifacts/m29-guide-slide.png' });
  await page.keyboard.press('ArrowLeft');
  await expect(guide.locator('.guide-page h3')).toContainText('Recoil jump');
  await guide.locator('.guide-dot').nth(7).click();
  await expect(guide.locator('.guide-page h3')).toContainText('Controls');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'artifacts/m29-guide-controls.png' });
  await expect(guide.getByRole('button', { name: 'Done' })).toBeVisible();
  await guide.getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('.new-badge')).toHaveCount(0);

  await page.getByRole('button', { name: 'Locker' }).click();
  const cards = page.locator('.skin-card');
  await expect(cards).toHaveCount(12);
  await expect(page.locator('.skin-card.equipped')).toHaveText(/Standard/);
  // A free skin equips at once; a locked one only shows in the preview.
  await page.locator('[data-skin="carbon"]').click();
  await expect(page.locator('.skin-card.equipped')).toHaveText(/Carbon/);
  await page.locator('[data-skin="prime"]').click();
  await expect(page.locator('.skin-card.equipped')).toHaveText(/Carbon/);
  await page.locator('[data-gun="1"]').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'artifacts/m17-locker.png' });
  // The legendary animated skin can be previewed while locked (M22).
  await page.locator('[data-skin="ascendant"]').click();
  await expect(page.locator('.skin-card.equipped')).toHaveText(/Carbon/);
  await page.locator('[data-gun="3"]').click();
  await page.waitForTimeout(700);
  await page.screenshot({ path: 'artifacts/m22-locker-ascendant.png' });
  expect(errors).toEqual([]);
});

test('settings: crosshair shapes and colors with a preview, credits (M18)', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.locator('.set-credits')).toHaveText(/Alexandros Gaitanidis/);
  await page.getByRole('button', { name: 'Crosshair' }).click();
  const preview = page.locator('.ch-preview');
  await expect(preview).toHaveAttribute('data-crosshair', 'cross-dot');
  await page.locator('[data-click="chstyle"][data-value="x-dot"]').click();
  await expect(preview).toHaveAttribute('data-crosshair', 'x-dot');
  await page.screenshot({
    path: 'artifacts/m22-crosshair-x.png',
    clip: { x: 300, y: 150, width: 680, height: 260 },
  });
  await page.locator('[data-click="chstyle"][data-value="circle"]').click();
  await page.locator('[data-click="chcolor"][data-value="cyan"]').click();
  await expect(preview).toHaveAttribute('data-crosshair', 'circle');
  await page.screenshot({ path: 'artifacts/m18-crosshair-settings.png' });
  // Stored: the game's HUD uses it.
  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('kickflip.settings.v1')!),
  );
  expect(stored.crosshairStyle).toBe('circle');
  expect(stored.crosshairColor).toBe('cyan');
  await page.goto('/?test=1&level=duel-1&bot=easy');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  await expect(page.locator('.hud')).toHaveAttribute('data-crosshair', 'circle');
  await page.screenshot({ path: 'artifacts/m18-hud.png' });
});
