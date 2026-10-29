import { expect, test } from '@playwright/test';

test('duel: the bot hunts the player and the score board works', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/?test=1&level=duel-1&bot=hard');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  await expect(page.locator('.duel-score')).toBeVisible();
  await expect(page.locator('.hud-hp')).toBeVisible();

  // Stand still in the open; a hard bot should find and shoot the player (it may take its
  // sniper and miss a few long shots first: 30 s of game time).
  const hurt = await page.evaluate(() => {
    const hook = window.__kickflip!;
    hook.setManual(true);
    hook.restart();
    for (let t = 0; t < 1800; t++) {
      const p = hook.step({ yaw: Math.PI, pitch: 0 }, 1);
      if (p.hp < 100 || !p.alive || hook.getDuel()!.scores[1]! > 0) return t;
    }
    return -1;
  });
  expect(hurt).toBeGreaterThan(0);
  await page.waitForTimeout(150);
  await page.screenshot({ path: 'artifacts/m7-duel.png' });

  // Aim at the bot and shoot: two head hits kill, the player scores.
  const kill = await page.evaluate(() => {
    const hook = window.__kickflip!;
    hook.restart();
    const duel = hook.getDuel()!;
    for (let shot = 0; shot < 8 && hook.getDuel()!.scores[0]! === 0; shot++) {
      const me = hook.getPlayer();
      const bot = hook.getEntity(duel.botEntity);
      const dx = bot.pos.x - me.pos.x;
      const dz = bot.pos.z - me.pos.z;
      const dy = bot.pos.y + 1.6 - (me.pos.y + 1.6); // head height: clears the 1.5 m center block
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.atan2(dy, Math.hypot(dx, dz));
      hook.step({ yaw, pitch, buttons: 4 }, 1);
      hook.step({ yaw, pitch }, 21);
    }
    return hook.getDuel()!;
  });
  expect(kill.scores[0]!).toBeGreaterThanOrEqual(1);
  expect(errors).toEqual([]);
});

test('main menu offers duels with three difficulties and two arenas', async ({ page }) => {
  await page.goto('/');
  await page.locator('button[data-bot="hard"]').click(); // first arena by default
  await expect(page).toHaveURL(/level=duel-1&bot=hard/);
  await expect(page.locator('.duel-score')).toContainText('hard');
  await page.goto('/');
  await page.locator('button[data-arena="duel-2"]').click();
  await page.locator('button[data-bot="easy"]').click();
  await expect(page).toHaveURL(/level=duel-2&bot=easy/);
  await page.goto('/'); // the arena choice is remembered
  await expect(page.locator('button[data-arena="duel-2"]')).toHaveClass(/active/);
});
