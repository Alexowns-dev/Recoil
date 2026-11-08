import { expect, test, type Page } from '@playwright/test';

const state = (page: Page): Promise<{ full: boolean; locked: boolean }> =>
  page.evaluate(() => ({
    full: document.fullscreenElement !== null,
    locked: document.pointerLockElement !== null,
  }));

async function openPause(page: Page): Promise<void> {
  await page.goto('/?level=playground');
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('.pause-overlay')).toBeVisible({ timeout: 15_000 });
}

// Real mouse capture and fullscreen: these need the page in front, one test at a time.
test('starting to play fills the screen, Esc pauses, and the choice is kept @solo', async ({
  page,
}) => {
  await openPause(page);
  const button = page.locator('.pause-fullscreen');
  await expect(button).toHaveText('Fullscreen');

  // One click starts both.
  await page.locator('[data-click="resume"]').click();
  await expect.poll(() => state(page)).toEqual({ full: true, locked: true });
  await expect(page.locator('.pause-overlay')).toBeHidden();

  // Esc pauses and stays in fullscreen (the page receives it through Keyboard Lock).
  await page.keyboard.press('Escape');
  await expect.poll(() => state(page)).toEqual({ full: true, locked: false });
  await expect(page.locator('.pause-overlay')).toBeVisible();
  await expect(button).toHaveText('Exit fullscreen');
  await page.screenshot({ path: 'artifacts/fullscreen-pause.png' });

  // Back in the game at once: no waiting for the browser's lock cooldown.
  await page.locator('[data-click="resume"]').click();
  await expect.poll(() => state(page)).toEqual({ full: true, locked: true });
  await page.keyboard.press('Escape');
  await expect(page.locator('.pause-overlay')).toBeVisible();

  // The button leaves fullscreen, and playing on stays windowed.
  await button.click();
  await expect.poll(() => state(page)).toEqual({ full: false, locked: false });
  await expect(button).toHaveText('Fullscreen');
  await page.locator('[data-click="settings"]').click();
  await page.locator('.settings-menu [data-tab="video"]').click();
  await expect(page.locator('.settings-menu [data-setting="fullscreen"]')).not.toBeChecked();
  await page.locator('.settings-menu [data-click="back"]').click();
  await page.locator('[data-click="resume"]').click();
  await expect.poll(() => state(page)).toEqual({ full: false, locked: true });

  // Still off after a reload.
  await openPause(page);
  await page.locator('[data-click="resume"]').click();
  await expect.poll(() => state(page)).toEqual({ full: false, locked: true });
});

test('settings and guide opened from the pause menu take clicks in a practice mode', async ({
  page,
}) => {
  await openPause(page);
  await page.locator('[data-click="settings"]').click();
  // A click that reached the pause backdrop would resume the game instead.
  await page.locator('.settings-menu [data-tab="audio"]').click();
  await expect(page.locator('.settings-menu [data-tab="audio"]')).toHaveClass(/active/);
  await page.locator('.settings-menu [data-click="back"]').click();
  await page.locator('.pause-panel [data-click="guide"]').click();
  await page.locator('.guide-menu [data-click="back"]').click();
  await expect(page.locator('.pause-panel')).toBeVisible();
});

test('the pause menu with its fullscreen button fits a small window', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await openPause(page);
  // The title stays reachable and the last line can be scrolled to.
  await expect(page.locator('.pause-panel h1')).toBeInViewport();
  const legal = page.locator('.pause-legal a').last();
  await legal.scrollIntoViewIfNeeded();
  await expect(legal).toBeInViewport();
  await page.screenshot({ path: 'artifacts/fullscreen-pause-960.png' });
});
