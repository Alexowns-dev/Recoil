import { expect, test } from '@playwright/test';

test('island: loads in chunks, the player stands and walks in town (v4 M33)', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/?test=1&level=royale');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5, null, { timeout: 90_000 });
  // No duel on the island without a fight picked: the player walks it alone.
  await expect(page.locator('.duel-top')).toHaveCount(0);
  const state = await page.evaluate(() => {
    const hook = window.__kickflip!;
    hook.setManual(true);
    const stand = hook.step({}, 30);
    const walk = hook.step({ moveZ: 1 }, 120);
    return { stand, walk, drawCalls: hook.drawCalls, colors: hook.sampleDistinctColors() };
  });
  expect(state.stand.onGround).toBe(true);
  expect(state.stand.pos.y).toBeCloseTo(0, 2);
  expect(
    Math.hypot(state.walk.pos.x - state.stand.pos.x, state.walk.pos.z - state.stand.pos.z),
  ).toBeGreaterThan(5);
  // The budget of the arenas holds on the island too.
  expect(state.drawCalls).toBeLessThan(100);
  expect(state.colors).toBeGreaterThan(3);
  await page.screenshot({ path: 'artifacts/m33-island-town.png' });
  expect(errors).toEqual([]);
});

test('island: &at=<place> starts on the mesa, 6 m up (v4 M33)', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?test=1&level=royale&at=mesa');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5, null, { timeout: 90_000 });
  const p = await page.evaluate(() => {
    const hook = window.__kickflip!;
    hook.setManual(true);
    return hook.step({}, 30);
  });
  expect(p.onGround).toBe(true);
  expect(p.pos.y).toBeCloseTo(6, 2);
  await page.screenshot({ path: 'artifacts/m33-island-mesa.png' });
});

test('island: a Brawl with 30 bots runs (v4 M33)', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/?test=1&level=royale&mode=brawl&bot=hard&bots=30');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5, null, { timeout: 90_000 });
  await expect(page.locator('.brawl-top')).toContainText('of 31');
  const moved = await page.evaluate(() => {
    const hook = window.__kickflip!;
    hook.setManual(true);
    const before = [];
    for (let i = 1; i <= 30; i++) before.push(hook.getEntity(i).pos);
    for (let t = 0; t < 600; t++) hook.step({}, 1);
    let n = 0;
    for (let i = 1; i <= 30; i++) {
      const p = hook.getEntity(i).pos;
      const b = before[i - 1]!;
      if (Math.hypot(p.x - b.x, p.z - b.z) > 3) n++;
    }
    return n;
  });
  // Ten seconds in, most bots have walked off over the island's graph.
  expect(moved).toBeGreaterThan(20);
  await page.screenshot({ path: 'artifacts/m33-island-brawl.png' });
  expect(errors).toEqual([]);
});
