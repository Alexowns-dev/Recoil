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
    // Out of the spawn shelter (v2 M22) into the open.
    hook.setPlayer({ pos: { x: 0, y: 0, z: 6 } });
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
    // Both out of their spawn shelters, the center block between them.
    hook.setPlayer({ pos: { x: 0, y: 0, z: 6 } });
    hook.setEntity(duel.botEntity, { pos: { x: 0, y: 0, z: -6 } });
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

test('main menu: arena and difficulty, then play (M21)', async ({ page }) => {
  await page.goto('/');
  // v2 M27 lobby: the mode picker, then the map picker (four arenas and Random).
  await page.locator('[data-click="pick-mode"]').click();
  await page.locator('button[data-mode="duel"]').click();
  await expect(page.locator('.arena-name')).toHaveText('Plaza');
  await page.locator('[data-click="pick-map"]').click();
  await expect(page.locator('.arena-card:visible')).toHaveCount(5);
  await page.locator('button[data-arena="duel-3"]').click();
  await expect(page.locator('.arena-name')).toHaveText('Sky Crown');
  await page.locator('button[data-bot="insane"]').click();
  await page.waitForTimeout(1200); // the new arena flies in
  await page.screenshot({ path: 'artifacts/m21-menu.png' });
  await page.locator('[data-click="play"]').click();
  await expect(page).toHaveURL(/level=duel-3&bot=insane/, { timeout: 15_000 });
  await page.goto('/'); // mode, arena and difficulty are remembered
  await expect(page.locator('.play-sub')).toContainText('Sky Crown');
  await expect(page.locator('.lobby-map')).toHaveText('Sky Crown');
  await expect(page.locator('button[data-bot="insane"]')).toHaveClass(/active/);
});

test('duel round flow: class pick, countdown, class guns, result, rematch (M21, v3 M29)', async ({
  page,
}) => {
  test.setTimeout(90_000); // plays a whole 60 s round under software WebGL
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/?test=1&flow=1&level=duel-2&bot=easy');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  await expect(page.locator('.flow-gun')).toHaveCount(2);
  await page.keyboard.press('Digit1');
  await expect(page.locator('.flow-gun.active')).toContainText('Pistol + Sniper');
  await page.screenshot({ path: 'artifacts/m21-pick.png' });
  await page.keyboard.press('Enter');
  await expect(page.locator('.flow-count')).toBeVisible();
  await expect(page.locator('.flow-count')).toBeHidden({ timeout: 6000 });
  await page.evaluate(() => window.__kickflip!.setManual(true));
  // The Marksman class: the SMG key does nothing, the pistol is there.
  const p = await page.evaluate(() => window.__kickflip!.step({ buttons: 3 << 6 }, 40));
  expect(p.weapon).toBe(1);
  const pistol = await page.evaluate(() => window.__kickflip!.step({ buttons: 1 << 6 }, 40));
  expect(pistol.weapon).toBe(0);
  // Play out the round (60 s) and get the result screen.
  await page.evaluate(() => window.__kickflip!.step({}, 3700));
  // The final kill cam (v2 M26) plays first, about 7 s (longer at a low test frame rate).
  await expect(page.locator('.flow-title')).toHaveText(/Victory|Defeat|Draw/, { timeout: 30_000 });
  await expect(page.locator('.flow-stats')).toBeVisible();
  await page.screenshot({ path: 'artifacts/m21-result.png' });
  await page.keyboard.press('Digit2');
  await expect(page.locator('.flow-gun.active')).toContainText('Pistol + SMG');
  await page.keyboard.press('KeyR');
  await expect(page.locator('.flow-count')).toBeVisible();
  const again = await page.evaluate(() => window.__kickflip!.getDuel()!);
  expect(again.finished).toBe(false);
  expect(again.scores).toEqual([0, 0]);
  expect(errors).toEqual([]);
});
