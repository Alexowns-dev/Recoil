import { expect, test } from '@playwright/test';

test('island: loads in chunks, the player stands and walks in town (v4 M33)', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/?test=1&level=royale&at=brightwater');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5, null, { timeout: 90_000 });
  // No duel on the island without a fight picked: the player walks it alone.
  await expect(page.locator('.duel-top')).toHaveCount(0);
  const state = await page.evaluate(() => {
    const hook = window.__kickflip!;
    hook.setManual(true);
    // On the plaza, facing an open street (north).
    hook.setPlayer({ pos: { x: 9, y: 0, z: 31 }, vel: { x: 0, y: 0, z: 0 } });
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

test('battle royale: sky island, glide, land, HUD (v4 M34)', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto('/?test=1&level=royale&mode=royale&bot=easy');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5, null, { timeout: 90_000 });
  await expect(page.locator('.royale-top')).toContainText('Alive');
  await expect(page.locator('.royale-hint')).toContainText('Walk off the edge');
  const start = await page.evaluate(() => {
    const hook = window.__kickflip!;
    hook.setManual(true);
    return hook.step({}, 10);
  });
  expect(start.pos.y).toBeGreaterThan(200);
  // Walk off the edge, glide, dive: down on the map in well under a minute.
  const landed = await page.evaluate(() => {
    const hook = window.__kickflip!;
    let p = hook.step({ moveZ: 1 }, 200);
    for (let i = 0; i < 40 && !p.onGround; i++) p = hook.step({ buttons: 2 }, 60);
    return p;
  });
  expect(landed.onGround).toBe(true);
  expect(landed.pos.y).toBeLessThan(60);
  await page.screenshot({ path: 'artifacts/m34-royale.png' });
  expect(errors).toEqual([]);
});

test('main menu: Battle Royale card starts the island (v4 M34)', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-click="pick-mode"]').click();
  await page.locator('button[data-mode="royale"]').click();
  await expect(page.locator('.play-sub')).toContainText('45 players');
  await page.screenshot({ path: 'artifacts/m34-menu.png' });
  await page.locator('[data-click="play"]').click();
  await page.waitForURL(/level=royale.*mode=royale/);
});

test('battle royale: tips while loading, vitals card, shield hits (HUD milestone)', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  const url = '/?test=1&level=royale&mode=royale&bot=easy&flow=1&tips=1';
  await page.goto(url);
  // The island takes seconds to build: the tips are on the loading screen meanwhile.
  await expect(page.locator('#boot .royale-tips')).toContainText('Shield');
  await page.screenshot({ path: 'artifacts/br-hud-tips-loading.png' });
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5, null, { timeout: 90_000 });
  // They stay on the start card until the fight starts.
  const card = page.locator('.flow-panel .royale-tips');
  await expect(card).toContainText('Heal');
  await page.screenshot({ path: 'artifacts/br-hud-tips-start.png' });
  await card.locator('[data-tips-off]').check();
  await page.locator('[data-flow="go"]').click();

  // The vitals card: shield in four segments, health, the two supply keys.
  const hud = await page.evaluate(async () => {
    const hook = window.__kickflip!;
    hook.setManual(true);
    let p = hook.step({ moveZ: 1 }, 200);
    for (let i = 0; i < 40 && !p.onGround; i++) p = hook.step({ buttons: 2 }, 60);
    hook.setPlayer({ pos: { x: 9, y: 0, z: 31 }, hp: 64, shield: 60, supplies: [2, 1, 3, 0] });
    hook.step({}, 5);
    // The HUD draws with the next frames.
    for (let f = 0; f < 3; f++) await new Promise((r) => requestAnimationFrame(r));
    return {
      landed: p.onGround,
      segs: document.querySelectorAll('.rv-segs i').length,
      next: [...document.querySelectorAll('.rv-item.next')].map((e) => e.getAttribute('title')),
      text: document.querySelector('.royale-vitals')!.textContent,
    };
  });
  expect(hud.landed).toBe(true);
  expect(hud.segs).toBe(4);
  // 36 missing: the bandage first; 40 shield missing: a cell.
  expect(hud.next).toEqual(['Bandage', 'Shield cell']);
  expect(hud.text).toContain('64');
  expect(hud.text).toContain('60');
  await page.screenshot({ path: 'artifacts/br-hud-vitals.png' });

  // A bot with 60 shield in front: hits mark blue until one breaks the shield.
  const hits = await page.evaluate(() => {
    const hook = window.__kickflip!;
    const marks: { shield: boolean; broke: boolean }[] = [];
    hook.setEntity(1, {
      pos: { x: 9, y: 0, z: 25 },
      vel: { x: 0, y: 0, z: 0 },
      hp: 100,
      shield: 60,
    });
    for (let shot = 0; shot < 6 && !marks.some((m) => m.broke); shot++) {
      const me = hook.getPlayer();
      const bot = hook.getEntity(1);
      const dx = bot.pos.x - me.pos.x;
      const dz = bot.pos.z - me.pos.z;
      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.atan2(-0.4, Math.hypot(dx, dz));
      document.querySelector('.hud-shield-break')!.classList.remove('pop');
      hook.step({ yaw, pitch, buttons: 4 }, 1);
      const shield = document.querySelector('.hit-marker')!.classList.contains('shield');
      hook.step({ yaw, pitch }, 2);
      marks.push({
        shield,
        broke: document.querySelector('.hud-shield-break')!.classList.contains('pop'),
      });
      hook.step({ yaw, pitch }, 30);
    }
    return marks;
  });
  expect(hits.length).toBeGreaterThan(1);
  expect(hits.every((h) => h.shield)).toBe(true);
  expect(hits.map((h) => h.broke)).toEqual([...hits.slice(1).map(() => false), true]);
  await page.screenshot({ path: 'artifacts/br-hud-shield-break.png' });

  // "Don't show again" holds after a reload: no tips, a short line on the start card.
  await page.goto(url);
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5, null, { timeout: 90_000 });
  await expect(page.locator('.flow-panel .flow-intro')).toContainText('last one standing');
  await expect(page.locator('.royale-tips')).toHaveCount(0);
  expect(errors).toEqual([]);
});
