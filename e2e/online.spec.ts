import { expect, test, type Page } from '@playwright/test';

/** Online 1v1 (M8): two browsers, one game server (`npm run server`, started by Playwright). */
test('online: two browsers play a duel through the game server', async ({ browser }) => {
  test.setTimeout(60_000); // two software-rendered browsers
  const errors: string[] = [];
  const open = async (url: string): Promise<Page> => {
    // Separate contexts: both pages count as visible and keep rendering.
    const page = await (await browser.newContext()).newPage();
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto(url);
    return page;
  };

  const a = await open('/?test=1&online=create');
  const codeEl = a.locator('.online-panel .online-code');
  await expect(codeEl).toHaveText(/^\d{6}$/);
  await expect(a.locator('.online-panel')).toContainText('Waiting for an opponent');
  const code = (await codeEl.textContent())!;

  const b = await open(`/?test=1&online=${code}`);
  for (const page of [a, b]) {
    await page.waitForFunction(() => window.__kickflip?.getOnline()?.started === true);
    await expect(page.locator('.online-panel')).toBeHidden();
    await expect(page.locator('.online-ping')).toHaveText(/ping \d+ ms/);
  }

  // A aims at B's head (clears the 1.5 m center block) and holds the trigger; B stands still.
  const hit = await a.evaluate(async () => {
    const hook = window.__kickflip!;
    for (let i = 0; i < 300; i++) {
      const me = hook.getPlayer();
      const opp = hook.getEntity(1);
      const dx = opp.pos.x - me.pos.x;
      const dz = opp.pos.z - me.pos.z;
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.atan2(opp.pos.y - me.pos.y, Math.hypot(dx, dz));
      hook.holdInput({ yaw, pitch, buttons: opp.alive ? 4 : 0 });
      if (hook.getOnline()!.scores[0]! > 0) return true;
      await new Promise((r) => setTimeout(r, 30));
    }
    return false;
  });
  expect(hit).toBe(true);
  await a.evaluate(() => window.__kickflip!.holdInput(null));

  // Both sides agree on the score once the next snapshot arrived.
  await b.waitForFunction(() => (window.__kickflip?.getOnline()?.scores[1] ?? 0) > 0);
  const online = (p: Page) => p.evaluate(() => window.__kickflip!.getOnline()!);
  const sa = await online(a);
  const sb = await online(b);
  expect(sa.scores).toEqual([...sb.scores].reverse());
  expect(sa.code).toBe(code);
  expect(sa.unexplained + sb.unexplained).toBe(0);
  expect(sa.ticksLeft).toBeGreaterThan(0);

  // B respawns (1 s) facing into the arena, not the way it looked before.
  await b.waitForFunction(() => window.__kickflip!.getPlayer().alive);
  await b.waitForTimeout(200);
  const facing = await b.evaluate(() => {
    const p = window.__kickflip!.getPlayer();
    // Forward is (-sin yaw, -cos yaw); positive: looking toward the arena center.
    return -Math.sin(p.yaw) * -p.pos.x + -Math.cos(p.yaw) * -p.pos.z;
  });
  expect(facing).toBeGreaterThan(0);

  await a.screenshot({ path: 'artifacts/m8-online-a.png' });
  await b.screenshot({ path: 'artifacts/m8-online-b.png' });
  expect(errors).toEqual([]);
});

test('online: an unknown room code is explained', async ({ page }) => {
  await page.goto('/?test=1&online=000000');
  await expect(page.locator('.online-panel')).toContainText('no room with that code');
});
