import { expect, test } from '@playwright/test';

test('main menu: how to play and the locker (M17)', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/');
  await expect(page.locator('.new-badge')).toBeVisible();
  await page.screenshot({ path: 'artifacts/m17-menu.png' });

  await page.getByRole('button', { name: /How to play/ }).click();
  await expect(page.locator('.guide-card')).toHaveCount(6);
  await page.waitForTimeout(900); // mid-animation
  await page.screenshot({ path: 'artifacts/m17-guide.png' });
  await page.locator('.guide-menu').getByRole('button', { name: 'Back' }).click();
  await expect(page.locator('.new-badge')).toHaveCount(0);

  await page.getByRole('button', { name: 'Locker' }).click();
  const cards = page.locator('.skin-card');
  await expect(cards).toHaveCount(8);
  await expect(page.locator('.skin-card.equipped')).toHaveText(/Sandstone/);
  // A free skin equips at once; a locked one only shows in the preview.
  await page.locator('[data-skin="obsidian"]').click();
  await expect(page.locator('.skin-card.equipped')).toHaveText(/Obsidian/);
  await page.locator('[data-skin="royal"]').click();
  await expect(page.locator('.skin-card.equipped')).toHaveText(/Obsidian/);
  await page.locator('[data-gun="1"]').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'artifacts/m17-locker.png' });
  expect(errors).toEqual([]);
});
