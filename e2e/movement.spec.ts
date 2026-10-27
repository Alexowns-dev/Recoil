import { expect, test, type Page } from '@playwright/test';

const JUMP = 1;

async function startManual(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/?test=1');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  await page.evaluate(() => {
    window.__kickflip?.setManual(true);
    window.__kickflip?.restart();
  });
  return errors;
}

test('walks forward and jumps through the real browser build', async ({ page }) => {
  const errors = await startManual(page);

  const start = await page.evaluate(() => window.__kickflip!.step({}, 5));
  expect(start.onGround).toBe(true);

  // yaw 0 looks along -Z: one second of W must move ~-Z at ground max speed.
  const walked = await page.evaluate(() => window.__kickflip!.step({ moveZ: 1, yaw: 0 }, 60));
  expect(walked.pos.z).toBeLessThan(start.pos.z - 6);
  expect(walked.horizontalSpeed).toBeCloseTo(8, 6);
  expect(walked.onGround).toBe(true);

  const air = await page.evaluate((jump) => {
    const hook = window.__kickflip!;
    hook.step({ moveZ: 1, yaw: 0, buttons: jump }, 1);
    return hook.step({ moveZ: 1, yaw: 0 }, 15);
  }, JUMP);
  expect(air.onGround).toBe(false);
  expect(air.pos.y).toBeGreaterThan(0.8);

  // Look down a bit so the velocity arrow at the feet is in view for the screenshot.
  await page.evaluate(() => {
    window.__kickflip!.setDebugVisible(true);
    window.__kickflip!.step({ yaw: 0, pitch: -0.5 }, 1);
  });
  await page.waitForTimeout(250); // debug text refreshes every 100 ms
  await page.screenshot({ path: 'artifacts/m1-debug.png' });

  const restarted = await page.evaluate(() => {
    window.__kickflip!.restart();
    return window.__kickflip!.getPlayer();
  });
  expect(restarted.tick).toBe(0);
  expect(restarted.pos).toEqual({ x: 0, y: 0, z: 8 });

  expect(errors).toEqual([]);
});

test('pause menu shows the tuning panel', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.pause-overlay')).toBeVisible();
  await expect(page.locator('.lil-gui.lil-root')).toBeVisible();
  await page.screenshot({ path: 'artifacts/m1-pause-tuning.png' });
});
