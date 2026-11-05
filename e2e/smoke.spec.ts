import { expect, test } from '@playwright/test';

test('loads, renders the test room and logs no errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));

  await page.goto('/?test=1&level=test-room');

  const canvas = page.locator('canvas.game-canvas');
  // First-time light baking runs in a worker, also under software WebGL test load.
  await expect(canvas).toBeVisible({ timeout: 15_000 });
  const box = await canvas.boundingBox();
  expect(box?.width).toBe(1280);
  expect(box?.height).toBe(720);

  // Wait until a few frames have rendered.
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 10);

  const state = await page.evaluate(() => {
    const hook = window.__kickflip;
    if (!hook) throw new Error('test hook missing');
    return { paused: hook.paused, drawCalls: hook.drawCalls, colors: hook.sampleDistinctColors() };
  });
  expect(state.paused).toBe(false);
  expect(state.drawCalls).toBeGreaterThan(0);
  expect(state.drawCalls).toBeLessThan(100);
  // A black or single-color canvas would mean WebGL did not render.
  expect(state.colors).toBeGreaterThan(3);

  await expect(page.locator('.pause-overlay')).toBeHidden();
  await page.screenshot({ path: 'artifacts/m0-testroom.png' });

  // Second view: turned right and looking slightly down, to see more geometry.
  const frame = await page.evaluate(() => {
    window.__kickflip?.setLook(-0.6, -0.25);
    return window.__kickflip?.frame ?? 0;
  });
  await page.waitForFunction((f) => (window.__kickflip?.frame ?? 0) > f + 3, frame);
  await page.screenshot({ path: 'artifacts/m0-testroom-turned.png' });

  expect(errors).toEqual([]);
});

test('without test mode the game starts paused behind the overlay', async ({ page }) => {
  await page.goto('/?level=test-room');
  // The game builds after the page loads (surfaces and light in workers, v3 M29).
  await expect(page.locator('.pause-overlay')).toBeVisible({ timeout: 15_000 });
  await page.waitForFunction(() => window.__kickflip?.paused === true);
  await page.screenshot({ path: 'artifacts/m0-paused.png' });
});
