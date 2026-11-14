import { expect, test, type Page } from '@playwright/test';

/** Online 1v1 (M8): two browsers, one game server (`npm run server`, started by Playwright). */
test('online: two browsers play a duel through the game server @solo', async ({ browser }) => {
  test.setTimeout(120_000); // two software-rendered browsers
  const errors: string[] = [];
  const open = async (url: string): Promise<Page> => {
    // Separate contexts: both pages count as visible and keep rendering.
    // Keep two software-rendered clients above the input catch-up floor (5 ticks/frame).
    // Full-size rendering is covered separately by the graphics and HUD tests.
    const page = await (
      await browser.newContext({ viewport: { width: 640, height: 360 } })
    ).newPage();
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
    // 'start' precedes the first snapshot and the input frame that adopts spawn facing.
    // Moving earlier overwrites that facing with yaw 0 and can repeatedly walk off an edge.
    await page.waitForFunction(() => {
      const p = window.__kickflip?.getPlayer();
      return (
        p && p.tick > 0 && p.alive && -Math.sin(p.yaw) * -p.pos.x - Math.cos(p.yaw) * -p.pos.z > 0
      );
    });
  }

  // Both side-step out of their spawn shelters (v2 M22: open to the sides) until they are
  // 4.5 m out (past the end of the wall), then stand. Position-based: software-rendered pages run few frames.
  await Promise.all(
    [a, b].map((page) =>
      page.evaluate(async () => {
        const hook = window.__kickflip!;
        // The first snapshot may still move the player to its real spawn: a jump of more
        // than 2 m between two polls restarts the measurement there.
        let start = hook.getPlayer();
        let last = start.pos;
        for (const end = performance.now() + 20_000; performance.now() < end;) {
          const p = hook.getPlayer();
          if (Math.hypot(p.pos.x - last.x, p.pos.z - last.z) > 2) start = p;
          last = p.pos;
          hook.holdInput({ yaw: start.yaw, pitch: 0, moveX: 1 });
          if (Math.hypot(p.pos.x - start.pos.x, p.pos.z - start.pos.z) > 4.5) break;
          await new Promise((r) => setTimeout(r, 30));
        }
        hook.holdInput(null);
      }),
    ),
  );

  // A aims at B's head (clears the 1.5 m center block), holds the trigger and walks toward B
  // (else the recoil of every shot pushes A off the arena first); B stands still.
  // B meanwhile walks toward A until 8 m away (both meet in the open sooner), then stands.
  const approach = b.evaluate(async () => {
    const hook = window.__kickflip!;
    for (const end = performance.now() + 45_000; performance.now() < end;) {
      const me = hook.getPlayer();
      const opp = hook.getEntity(1);
      const dx = opp.pos.x - me.pos.x;
      const dz = opp.pos.z - me.pos.z;
      const close = Math.hypot(dx, dz) < 8 || !me.alive || hook.getOnline()!.scores[1]! > 0;
      if (close) break;
      hook.holdInput({ yaw: Math.atan2(-dx, -dz), pitch: 0, moveZ: 1 });
      await new Promise((r) => setTimeout(r, 30));
    }
    hook.holdInput(null);
  });
  const hit = await a.evaluate(async () => {
    const hook = window.__kickflip!;
    // Time-based: under parallel load the software-rendered pages run few frames.
    // Stuck at a wall (a spawn shelter in the way): side-step a moment, then go on.
    let check = performance.now();
    let last = hook.getPlayer().pos;
    let sideUntil = 0;
    const side = 1;
    for (const end = performance.now() + 45_000; performance.now() < end;) {
      const me = hook.getPlayer();
      const opp = hook.getEntity(1);
      const dx = opp.pos.x - me.pos.x;
      const dz = opp.pos.z - me.pos.z;
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.atan2(opp.pos.y - me.pos.y, Math.hypot(dx, dz));
      const now = performance.now();
      if (now - check > 1000) {
        if (Math.hypot(me.pos.x - last.x, me.pos.z - last.z) < 0.5 && Math.hypot(dx, dz) > 6) {
          sideUntil = now + 1200;
        }
        check = now;
        last = me.pos;
      }
      const moveX = now < sideUntil ? side : 0;
      hook.holdInput({ yaw, pitch, moveZ: 1, moveX, buttons: opp.alive ? 4 : 0 });
      if (hook.getOnline()!.scores[0]! > 0) return 'hit';
      await new Promise((r) => setTimeout(r, 30));
    }
    // Where both ended up, for the failure message.
    const me = hook.getPlayer();
    const opp = hook.getEntity(1);
    return JSON.stringify({
      frame: hook.frame,
      me: me.pos,
      opp: opp.pos,
      hp: opp.hp,
      online: hook.getOnline(),
    });
  });
  await approach;
  expect(hit).toBe('hit');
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
  await expect(page.getByText('no room with that code', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Main menu' }).click();
  await expect(page.locator('.mode-tile[data-mode="duel"]')).toBeVisible({ timeout: 15_000 });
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

  // Out of the spawn shelter, then standing still: the hard bot on the server finds and
  // hits the player.
  await page.evaluate(async () => {
    const hook = window.__kickflip!;
    // The first snapshot may still move the player to its real spawn: a jump of more
    // than 2 m between two polls restarts the measurement there.
    let start = hook.getPlayer();
    let last = start.pos;
    for (const end = performance.now() + 20_000; performance.now() < end;) {
      const p = hook.getPlayer();
      if (Math.hypot(p.pos.x - last.x, p.pos.z - last.z) > 2) start = p;
      last = p.pos;
      hook.holdInput({ yaw: start.yaw, pitch: 0, moveX: 1 });
      if (Math.hypot(p.pos.x - start.pos.x, p.pos.z - start.pos.z) > 4.5) break;
      await new Promise((r) => setTimeout(r, 30));
    }
    hook.holdInput(null);
  });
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
