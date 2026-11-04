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
