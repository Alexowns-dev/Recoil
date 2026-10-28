import { expect, test, type Page } from '@playwright/test';

/** M10 style prototype: screenshots of every direction for the user to choose from. */
const STYLES = ['classic', 'constructs', 'league', 'isles'] as const;

async function open(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  await page.evaluate(() => {
    const hook = window.__kickflip!;
    hook.setManual(true);
    hook.restart();
  });
}

async function shot(page: Page, path: string): Promise<number> {
  await page.waitForTimeout(150); // a few rendered frames with the new state
  await page.screenshot({ path });
  return page.evaluate(() => window.__kickflip!.drawCalls);
}

for (const style of STYLES) {
  test(`style ${style}: duel arena and playground`, async ({ page }) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    const calls: number[] = [];

    await open(page, `/?test=1&level=duel-1&bot=easy&style=${style}`);
    // Close-up of the opponent figure: stand 4 m in front of it, looking at it.
    await page.evaluate(() => {
      const hook = window.__kickflip!;
      const bot = hook.getEntity(hook.getDuel()!.botEntity);
      const forward = { x: -Math.sin(bot.yaw), z: -Math.cos(bot.yaw) };
      hook.setPlayer({
        pos: { x: bot.pos.x + forward.x * 4, y: bot.pos.y, z: bot.pos.z + forward.z * 4 },
      });
      hook.step({ yaw: bot.yaw + Math.PI, pitch: -0.12 }, 1);
    });
    calls.push(await shot(page, `artifacts/m10-style-${style}-figure.png`));

    // The arena from the player's spawn, looking across it.
    await page.evaluate(() => {
      const hook = window.__kickflip!;
      hook.restart();
      const me = hook.getPlayer();
      hook.step({ yaw: Math.atan2(me.pos.x, me.pos.z), pitch: -0.08 }, 1);
    });
    calls.push(await shot(page, `artifacts/m10-style-${style}-arena.png`));

    await open(page, `/?test=1&level=playground&style=${style}`);
    await page.evaluate(() => window.__kickflip!.step({ pitch: -0.05 }, 1));
    calls.push(await shot(page, `artifacts/m10-style-${style}-playground.png`));

    for (const c of calls) expect(c).toBeLessThan(100);
    expect(errors).toEqual([]);
  });
}
