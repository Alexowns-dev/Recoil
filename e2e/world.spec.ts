import { expect, test, type Page } from '@playwright/test';

/** M11: the Sky Isles look with animated robots (screenshots to look at, budgets). */
async function open(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  await page.evaluate(() => {
    const hook = window.__kickflip!;
    hook.setManual(true);
    hook.restart();
  });
}

async function shot(page: Page, path: string, waitMs = 200): Promise<number> {
  await page.waitForTimeout(waitMs); // rendered frames with the new state (animations ease)
  await page.screenshot({ path });
  return page.evaluate(() => window.__kickflip!.drawCalls);
}

test('sky isles: arena, robot, break-apart on a kill, playground, course', async ({ page }) => {
  test.setTimeout(90_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  const calls: number[] = [];

  await open(page, '/?test=1&level=duel-1&bot=easy&style=isles');
  await page.evaluate(() => {
    const hook = window.__kickflip!;
    // Both out of their spawn shelters (v2 M22): the player at the north edge, the robot
    // south of the center block.
    hook.setPlayer({ pos: { x: 0, y: 0, z: 9.5 } });
    hook.setEntity(hook.getDuel()!.botEntity, { pos: { x: 3, y: 0, z: -7 } });
    const me = hook.getPlayer();
    hook.step({ yaw: Math.atan2(me.pos.x, me.pos.z), pitch: -0.05 }, 1);
  });
  calls.push(await shot(page, 'artifacts/m11-arena.png'));

  // Close-up: 4 m in front of the robot, looking at it.
  await page.evaluate(() => {
    const hook = window.__kickflip!;
    const bot = hook.getEntity(hook.getDuel()!.botEntity);
    const fx = -Math.sin(bot.yaw);
    const fz = -Math.cos(bot.yaw);
    hook.setPlayer({ pos: { x: bot.pos.x + fx * 4, y: bot.pos.y, z: bot.pos.z + fz * 4 } });
    hook.step({ yaw: bot.yaw + Math.PI, pitch: -0.1 }, 1);
  });
  calls.push(await shot(page, 'artifacts/m11-robot.png', 400));

  // Two head hits: the robot breaks apart.
  const killed = await page.evaluate(() => {
    const hook = window.__kickflip!;
    const botIndex = hook.getDuel()!.botEntity;
    for (let shotNo = 0; shotNo < 4 && hook.getEntity(botIndex).alive; shotNo++) {
      const me = hook.getPlayer();
      const bot = hook.getEntity(botIndex);
      const dx = bot.pos.x - me.pos.x;
      const dz = bot.pos.z - me.pos.z;
      const dy = bot.pos.y + 1.65 - (me.pos.y + 1.6);
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.atan2(dy, Math.hypot(dx, dz));
      hook.step({ yaw, pitch, buttons: 4 }, 1);
      hook.step({ yaw, pitch }, 21);
    }
    return !hook.getEntity(botIndex).alive;
  });
  expect(killed).toBe(true);
  // v2 M26: the hits showed their damage over the robot.
  await expect(page.locator('.damage-number.pop').first()).toBeAttached();
  calls.push(await shot(page, 'artifacts/m11-break.png', 250));

  // Arena 2 from in front of a spawn shelter, looking across the bridge.
  await open(page, '/?test=1&level=duel-2&bot=easy&style=isles');
  await page.evaluate(() => {
    const hook = window.__kickflip!;
    hook.setPlayer({ pos: { x: -11, y: 0, z: 12.5 } });
    const me = hook.getPlayer();
    hook.step({ yaw: Math.atan2(me.pos.x, me.pos.z), pitch: 0.02 }, 1);
  });
  calls.push(await shot(page, 'artifacts/m14-arena2.png'));

  await open(page, '/?test=1&level=playground&style=isles');
  await page.evaluate(() => window.__kickflip!.step({ pitch: -0.05 }, 1));
  calls.push(await shot(page, 'artifacts/m11-playground.png'));

  await open(page, '/?test=1&level=course-1&style=isles');
  await page.evaluate(() => window.__kickflip!.step({ pitch: 0.05 }, 1));
  calls.push(await shot(page, 'artifacts/m11-course.png'));

  for (const c of calls) expect(c).toBeLessThan(100);
  expect(errors).toEqual([]);
});

test('classic look still renders', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await open(page, '/?test=1&level=duel-1&bot=easy&style=classic');
  await page.evaluate(() => window.__kickflip!.step({ pitch: -0.05 }, 1));
  expect(await shot(page, 'artifacts/m11-classic.png')).toBeLessThan(100);
  expect(errors).toEqual([]);
});
