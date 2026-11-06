import { expect, test } from '@playwright/test';

/**
 * v2 M26 playtest: the final kill cam. A whole duel runs (5 ticks per frame, so the
 * frames the kill cam records are real), then the round's last kill plays from the
 * killer's eyes before the result. K still saves during the fade with the mouse unlocked.
 */
test('final kill cam: the last kill of a duel, then the result @solo', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/?level=duel-1&bot=insane&quality=low');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  await page.locator('[data-flow="go"]').click();
  await page.waitForFunction(() => document.pointerLockElement !== null);
  await expect(page.locator('.flow-count')).toBeHidden();
  // Play until the duel is over and the kill cam shows (or the result, without a kill).
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const hook = window.__kickflip!;
        hook.setManual(true);
        const start = performance.now();
        const loop = (): void => {
          const cam = document.querySelector<HTMLElement>('.killcam');
          const over = document.querySelector('.duel-end:not([hidden])');
          if ((cam && !cam.hidden) || over || performance.now() - start > 150_000) {
            resolve();
            return;
          }
          // Aim at nothing in particular and stand: the insane bot scores.
          hook.step({}, 5);
          requestAnimationFrame(loop);
        };
        loop();
      }),
  );
  const cam = page.locator('.killcam');
  await expect(cam).toBeVisible();
  await expect(cam).toContainText('Eliminated');
  await expect(page.locator('.killcam-title')).toContainText('Final killcam');
  await page.evaluate(() => document.exitPointerLock());
  await page.waitForFunction(() => window.__kickflip?.paused === true);
  // Send K on the first fade frame, independent of the browser's input round trip.
  await cam.evaluate((el) => {
    const save = (): void => {
      if (!el.classList.contains('ending')) return;
      observer.disconnect();
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyK', key: 'k' }));
    };
    const observer = new MutationObserver(save);
    observer.observe(el, { attributeFilter: ['class'] });
    save();
  });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'artifacts/m26-final-killcam.png' });
  // The slow motion around the kill (4 s into the clip).
  await page.waitForTimeout(3000);
  await page.screenshot({ path: 'artifacts/m26-final-killcam-slow.png' });
  await expect(page.locator('.clip-toast')).toContainText('Clip saved', { timeout: 12_000 });
  // Once, about 6.5 s long, then gone again.
  await expect(cam).toBeHidden({ timeout: 12_000 });
  await expect(page.locator('.duel-flow .flow-panel')).toBeVisible();
  await expect(page.locator('.pause-overlay')).toBeHidden();
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'artifacts/m26-after-killcam.png' });
  expect(errors).toEqual([]);
});
