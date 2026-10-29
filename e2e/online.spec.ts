import { expect, test, type Page } from '@playwright/test';

/** Online 1v1 (M8): two browsers, one game server (`npm run server`, started by Playwright). */
test('online: two browsers play a duel through the game server', async ({ browser }) => {
  test.setTimeout(120_000); // two software-rendered browsers
  const errors: string[] = [];
  const open = async (url: string): Promise<Page> => {
    // Separate contexts: both pages count as visible and keep rendering.
    const page = await (await browser.newContext()).newPage();
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto(url);
    return page;
  };

  // The classic look renders cheaply: these tests are about the netcode, and two software
  // WebGL pages under load otherwise send their inputs too late to shoot.
  const a = await open('/?test=1&style=classic&online=create');
  const codeEl = a.locator('.online-panel .online-code');
  await expect(codeEl).toHaveText(/^\d{6}$/);
  await expect(a.locator('.online-panel')).toContainText('Waiting for an opponent');
  const code = (await codeEl.textContent())!;

  const b = await open(`/?test=1&style=classic&online=${code}`);
  for (const page of [a, b]) {
    await page.waitForFunction(() => window.__kickflip?.getOnline()?.started === true);
    await expect(page.locator('.online-panel')).toBeHidden();
    await expect(page.locator('.online-ping')).toHaveText(/ping \d+ ms/);
  }

  // A aims at B's head (clears the 1.5 m center block), holds the trigger and walks toward B
  // (else the recoil of every shot pushes A off the arena first); B stands still.
  const hit = await a.evaluate(async () => {
    const hook = window.__kickflip!;
    // Time-based: under parallel load the software-rendered pages run few frames.
    for (const end = performance.now() + 25_000; performance.now() < end;) {
      const me = hook.getPlayer();
      const opp = hook.getEntity(1);
      const dx = opp.pos.x - me.pos.x;
      const dz = opp.pos.z - me.pos.z;
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.atan2(opp.pos.y - me.pos.y, Math.hypot(dx, dz));
      hook.holdInput({ yaw, pitch, moveZ: 1, buttons: opp.alive ? 4 : 0 });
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

  // B respawns (1.5 s) facing into the arena, not the way it looked before. Polled: under
  // load B's page renders few frames, and the new view only shows once B sends inputs.
  await b.waitForFunction(
    () => {
      const p = window.__kickflip!.getPlayer();
      // Forward is (-sin yaw, -cos yaw); positive: looking toward the arena center.
      return p.alive && -Math.sin(p.yaw) * -p.pos.x + -Math.cos(p.yaw) * -p.pos.z > 0;
    },
    undefined,
    { timeout: 8000 },
  );

  await a.screenshot({ path: 'artifacts/m8-online-a.png' });
  await b.screenshot({ path: 'artifacts/m8-online-b.png' });
  expect(errors).toEqual([]);
});

test('online: an unknown room code is explained', async ({ page }) => {
  await page.goto('/?test=1&online=000000');
  await expect(page.locator('.online-panel')).toContainText('no room with that code');
});

test('online: practice room vs a server bot under simulated lag (80 +- 20 ms)', async ({
  page,
}) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/?test=1&style=classic&online=bot-hard&lag=80&jitter=20');
  await page.waitForFunction(() => window.__kickflip?.getOnline()?.started === true);
  await expect(page.locator('.online-panel')).toBeHidden();
  await expect(page.locator('.duel-score')).toContainText('BOT · HARD');
  await expect(page.locator('.online-ping')).toContainText('simulated +80±20');

  // Standing still: the hard bot on the server finds and hits the player.
  await page.waitForFunction(
    () => {
      const h = window.__kickflip!;
      return h.getPlayer().hp < 100 || h.getOnline()!.scores[1]! > 0;
    },
    undefined,
    { timeout: 40_000 },
  );
  const online = await page.evaluate(() => window.__kickflip!.getOnline()!);
  expect(online.rttMs).toBeGreaterThan(110); // ~160 ms round trip from the simulated lag
  expect(online.unexplained).toBe(0);
  await page.waitForTimeout(150);
  await page.screenshot({ path: 'artifacts/m9-online-bot.png' });
  expect(errors).toEqual([]);
});
