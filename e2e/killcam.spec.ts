import { expect, test } from '@playwright/test';

/**
 * v2 M26 playtest: the final kill cam. A whole duel runs (5 ticks per frame, so the
 * frames the kill cam records are real), then the round's last kill plays from the
 * killer's eyes before the result, once, and the HUD comes back.
 */
test('final kill cam: the last kill of a duel, then the result @solo', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/?test=1&level=duel-1&bot=insane');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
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
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'artifacts/m26-final-killcam.png' });
  // The slow motion around the kill (4 s into the clip).
  await page.waitForTimeout(3000);
  await page.screenshot({ path: 'artifacts/m26-final-killcam-slow.png' });
  // Once, about 6.5 s long, then gone again.
  await expect(cam).toBeHidden({ timeout: 12_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'artifacts/m26-after-killcam.png' });
  expect(errors).toEqual([]);
});
