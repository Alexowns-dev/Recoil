import { expect, test } from '@playwright/test';

/**
 * v3 M29 playtest ("always know where to go"): on every course the marker points at the
 * next checkpoint with its distance (and CLIMB when it is high above), and the route
 * signs show on floors and walls. Each view passes the gates before it first.
 */
const VIEWS = [
  { level: 'course-1', passed: 0, pos: [0, 0, 2], yaw: 0, pitch: -0.2, climb: false },
  { level: 'course-1', passed: 3, pos: [0, 1, -64], yaw: 0, pitch: 0.12, climb: true },
  { level: 'spire-run', passed: 7, pos: [0, 18, -70], yaw: 0, pitch: 0, climb: true },
  { level: 'rooftops', passed: 1, pos: [0, -0.5, -38.5], yaw: 0, pitch: -0.1, climb: false },
  { level: 'rooftops', passed: 8, pos: [0, 2, -192], yaw: 0, pitch: 0.15, climb: true },
] as const;

for (const view of VIEWS) {
  test(`guidance: ${view.level} after ${view.passed} gates`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto(`/?test=1&level=${view.level}`);
    await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
    await page.evaluate((v) => {
      const hook = window.__kickflip!;
      hook.setManual(true);
      hook.restart();
      // Through the gates in order: stand in each for a tick.
      for (const cp of hook.getRun()!.checkpoints.slice(0, v.passed)) {
        hook.setPlayer({ pos: cp, vel: { x: 0, y: 0, z: 0 } });
        hook.step({}, 1);
      }
      hook.setPlayer({ pos: { x: v.pos[0], y: v.pos[1], z: v.pos[2] }, vel: { x: 0, y: 0, z: 0 } });
      hook.step({ yaw: v.yaw, pitch: v.pitch }, 1);
    }, view);
    expect((await page.evaluate(() => window.__kickflip!.getRun()))?.next).toBe(view.passed);
    const marker = page.locator('.objective');
    await expect(marker).toBeVisible();
    await expect(marker).toContainText(/\d+ m/);
    await expect(page.locator('.objective-climb.up')).toHaveCount(view.climb ? 1 : 0);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `artifacts/m29-guide-${view.level}-${view.passed}.png` });
    // Facing away: the marker waits on the screen edge as an arrow.
    await page.evaluate((yaw) => window.__kickflip!.step({ yaw }, 1), view.yaw + Math.PI);
    await expect(page.locator('.objective.edge')).toBeVisible();
    expect(errors).toEqual([]);
  });
}
