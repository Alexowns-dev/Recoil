import { expect, test } from '@playwright/test';

/** v3 M31 playtest: the outdoor and the indoor map, as Team Deathmatch and Brawl. */
for (const [id, mode] of [
  ['hollow-farm', 'tdm'],
  ['skyline-hotel', 'brawl'],
] as const) {
  test(`${id}: a ${mode} loads and the bots fight (v3 M31)`, async ({ page }) => {
    test.setTimeout(90_000);
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto(`/?test=1&level=${id}&mode=${mode}&bot=hard`);
    await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
    await page.evaluate(() => {
      const hook = window.__kickflip!;
      hook.setManual(true);
      for (let t = 0; t < 2400; t++) hook.step({}, 1);
    });
    await expect(page.locator('.feed-line').first()).toBeVisible();
    await page.screenshot({ path: `artifacts/m31-${id}-${mode}.png` });
    expect(errors).toEqual([]);
  });
}

test('skyline-hotel: a jump pad lands on the upper floor; hollow-farm: the valley holds (v3 M31)', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.goto('/?test=1&level=skyline-hotel&mode=tdm&bot=easy');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  const landed = await page.evaluate(() => {
    const hook = window.__kickflip!;
    hook.setManual(true);
    hook.setPlayer({ pos: { x: 5.3, y: 0.05, z: 6.5 }, vel: { x: 0, y: 0, z: 0 } });
    hook.step({ yaw: 0 }, 150);
    return hook.getPlayer();
  });
  expect(landed.pos.y).toBeCloseTo(4.5, 1);
  expect(landed.onGround).toBe(true);

  await page.goto('/?test=1&level=hollow-farm&mode=tdm&bot=easy');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  const edge = await page.evaluate(() => {
    const hook = window.__kickflip!;
    hook.setManual(true);
    hook.setPlayer({ pos: { x: 43, y: 2.4, z: 0 }, vel: { x: 30, y: 0, z: 0 } });
    return hook.step({}, 60).pos.x;
  });
  expect(edge).toBeLessThan(45);

  for (const [name, x, y, z, yaw, pitch] of [
    ['overview', 48, 54, 63, 0.65, -0.57],
    ['yard', 3, 0, 24, 0.15, -0.03],
    ['cut', -23, -2.4, 16, -0.12, 0],
    ['terrace', 25, 2.4, 18, 0.25, -0.05],
  ] as const) {
    await page.evaluate(
      ({ x, y, z, yaw, pitch }) => {
        const hook = window.__kickflip!;
        hook.setPlayer({ pos: { x, y, z }, vel: { x: 0, y: 0, z: 0 } });
        hook.step({ yaw, pitch }, 1);
      },
      { x, y, z, yaw, pitch },
    );
    await page.screenshot({ path: `artifacts/hollow-farm-${name}.png` });
  }
});
