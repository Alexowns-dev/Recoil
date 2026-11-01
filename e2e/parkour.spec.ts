import { expect, test } from '@playwright/test';

/** v2 M25: the two new courses load and show their moving parts; screenshots to look at. */
const VIEWS = [
  { level: 'spire-run', pos: [0, 18.5, -31.5], yaw: 0, pitch: -0.12, ticks: 100 },
  { level: 'spire-run', pos: [0, 5, -12.5], yaw: 0, pitch: 0.2, ticks: 1 },
  { level: 'rooftops', pos: [1, -0.5, -82], yaw: 0, pitch: 0.12, ticks: 1 },
  { level: 'rooftops', pos: [0, -0.5, -52], yaw: 0, pitch: -0.05, ticks: 60 },
] as const;

test('parkour 2.0: Spire Run and Rooftops with movers, pads and gates', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  let n = 0;
  for (const v of VIEWS) {
    await page.goto(`/?test=1&level=${v.level}`);
    await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
    await page.evaluate((view) => {
      const hook = window.__kickflip!;
      hook.setManual(true);
      hook.restart();
      hook.setPlayer({ pos: { x: view.pos[0], y: view.pos[1], z: view.pos[2] } });
      hook.step({ yaw: view.yaw, pitch: view.pitch }, view.ticks);
    }, v);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `artifacts/m25-${v.level}-${n++}.png` });
    // Standing where it was put (the views are on surfaces or the moving platform).
    const y = await page.evaluate(() => window.__kickflip!.getPlayer().pos.y);
    expect(y).toBeGreaterThan(v.pos[1] - 1.5);
  }
  expect(errors).toEqual([]);
});
