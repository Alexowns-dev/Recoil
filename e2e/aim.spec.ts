import { expect, test, type Page } from '@playwright/test';

/** Aims the player at the current target (test hook, manual mode) and steps `ticks`. */
async function aimAndStep(page: Page, ticks: number, fire: boolean): Promise<void> {
  await page.evaluate(
    ([n, shoot]) => {
      const hook = window.__kickflip!;
      const me = hook.getPlayer();
      const t = hook.getAim()!.target;
      const dx = t.x - me.pos.x;
      const dz = t.z - me.pos.z;
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.atan2(t.y - (me.pos.y + 1.6), Math.hypot(dx, dz));
      hook.step({ yaw, pitch, buttons: shoot ? 4 : 0 }, 1);
      hook.step({ yaw, pitch }, n as number);
    },
    [ticks, fire] as const,
  );
}

test('aim training: flick round with result, tracking', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/?test=1&level=aim-range&aim=flick');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  await page.evaluate(() => window.__kickflip!.setManual(true));
  await expect(page.locator('.aim-hint')).toBeVisible();
  await page.screenshot({ path: 'artifacts/m13-aim-flick-start.png' });
  for (let i = 0; i < 5; i++) await aimAndStep(page, 25, true);
  const mid = await page.evaluate(() => window.__kickflip!.getAim()!);
  expect(mid.started).toBe(true);
  expect(mid.hits).toBe(5);
  await page.waitForTimeout(100);
  await page.screenshot({ path: 'artifacts/m13-aim-flick.png' });
  // Play out the round.
  await page.evaluate(() => {
    const hook = window.__kickflip!;
    while (!hook.getAim()!.finished) hook.step({}, 60);
  });
  await expect(page.locator('.aim-end')).toBeVisible();
  await expect(page.locator('.aim-end-score')).toHaveText('5');
  await page.screenshot({ path: 'artifacts/m13-aim-result.png' });

  await page.goto('/?test=1&level=aim-range&aim=tracking');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  await page.evaluate(() => window.__kickflip!.setManual(true));
  for (let i = 0; i < 60; i++) await aimAndStep(page, 1, false);
  const tracking = await page.evaluate(() => window.__kickflip!.getAim()!);
  expect(tracking.started).toBe(true);
  expect(tracking.score).toBeGreaterThan(0);
  await page.waitForTimeout(100);
  await page.screenshot({ path: 'artifacts/m13-aim-tracking.png' });
  expect(await page.evaluate(() => window.__kickflip!.drawCalls)).toBeLessThan(100);
  expect(errors).toEqual([]);
});
