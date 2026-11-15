import { expect, test } from '@playwright/test';
import { levels } from '../src/levels';

test('main menu lists the modes and starts the playground', async ({ page }) => {
  await page.goto('/');
  // Every modal borrows and returns the existing GPU canvas instead of creating one.
  await page
    .locator('canvas.menu-canvas')
    .evaluate((canvas) => canvas.setAttribute('data-preview-id', 'shared'));
  await page.locator('[data-click="locker"]').click();
  const lockerCanvas = page.locator('.locker-menu .lk-canvas-slot canvas');
  await expect(lockerCanvas).toHaveAttribute('data-preview-id', 'shared');
  for (const gun of [1, 2, 3, 0]) await page.locator(`.locker-menu [data-gun="${gun}"]`).click();
  // The robot moved from the profile to the locker; it uses the same canvas.
  await page.locator('.locker-menu [data-tab="robot"]').click();
  await expect(lockerCanvas).toHaveAttribute('data-preview-id', 'shared');
  await page.locator('.locker-menu [data-click="back"]').click();
  await expect(page.locator('canvas.menu-canvas')).toHaveAttribute('data-preview-id', 'shared');
  await page.locator('[data-click="profile"]').click();
  await page.locator('.profile-menu [data-click="back"]').click();
  await expect(page.locator('.arena-info .arena-tag')).toHaveCount(0);
  for (const [mode, color] of [
    ['brawl', 'rgb(255, 106, 61)'],
    ['tdm', 'rgb(95, 180, 255)'],
    ['practice', 'rgb(143, 224, 122)'],
    ['duel', 'rgb(255, 201, 74)'],
  ]) {
    await page.locator(`button[data-mode="${mode}"]`).click();
    await expect(page.locator(`button[data-mode="${mode}"]`)).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(
      await page
        .locator('.mode-tab.active')
        .evaluate((el) => getComputedStyle(el, '::after').backgroundColor),
    ).toBe(color);
  }
  // 2026-11-14 glow-up: the five modes are a row on the Play page; the map card opens a
  // picker; difficulty and Play stay in view.
  await expect(page.locator('button[data-mode]')).toHaveCount(5);
  await page.screenshot({ path: 'artifacts/m27-menu-home.png' });
  await page.locator('button[data-mode="duel"]').click();
  await expect(page.locator('button[data-bot="medium"]')).toBeVisible();
  await page.locator('[data-click="pick-map"]').click();
  await expect(page.locator('button[data-arena="duel-3"]')).toBeVisible();
  await page.screenshot({ path: 'artifacts/m27-menu-maps.png' });
  await page.keyboard.press('Escape');
  await expect(page.locator('.play-main')).toHaveText('Play Duel');
  await page.screenshot({ path: 'artifacts/m6-main-menu.png' });
  await page.locator('button[data-mode="practice"]').click();
  await expect(page.getByRole('button', { name: /^Playground/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Course 1/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Spire Run/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Rooftops/ })).toBeVisible();
  await expect(page.locator('button[data-arena="duel-3"]')).toBeHidden();
  await page.getByRole('button', { name: /^Playground/ }).click();
  await expect(page).toHaveURL(/\?level=playground/);
  // Software WebGL compiles every shader up front (v2 M23): the page needs a moment.
  await expect(page.locator('.pause-overlay')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.pause-level')).toHaveText('Playground');
  await page.screenshot({ path: 'artifacts/m6-pause-menu.png' });
});

test('settings persist across a reload (tabs, nothing cut off)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto('/');
  const gutter = await page.locator('.mm-lobby').evaluate((el) => {
    const right = el.getBoundingClientRect().right;
    return Math.min(
      ...[...el.querySelectorAll('.lobby-card, .play-button')].map(
        (button) => right - button.getBoundingClientRect().right,
      ),
    );
  });
  expect(gutter).toBeGreaterThanOrEqual(14);
  await page.getByRole('button', { name: 'Settings' }).click();
  // The panel's top (title and back button) is on screen even in a low window.
  const top = await page.locator('.settings-panel').boundingBox();
  expect(top!.y).toBeGreaterThanOrEqual(0);
  await page.getByRole('button', { name: 'Video' }).click();
  const fov = page.locator('input[data-setting="fovDeg"]');
  await fov.fill('115');
  await page.locator('input[data-setting="speedFov"]').check();
  await page.screenshot({ path: 'artifacts/m6-settings-video.png' });
  await page.getByRole('button', { name: 'Controls' }).click();
  await page
    .getByRole('button', { name: /press a key|—|Space/ })
    .first()
    .click();
  await page.screenshot({ path: 'artifacts/m6-settings.png' });
  await page.keyboard.press('Escape'); // cancel the key capture
  await page.reload();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Video' }).click();
  await expect(page.locator('input[data-setting="fovDeg"]')).toHaveValue('115');
  await expect(page.locator('input[data-setting="speedFov"]')).toBeChecked();
  await expect(page.locator('output[data-value="fovDeg"]')).toHaveText('115°');
});

test('speed lines show at high speed', async ({ page }) => {
  await page.goto('/?test=1&level=playground');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  await page.evaluate(() => {
    const hook = window.__kickflip!;
    hook.setManual(true);
    hook.setPlayer({ pos: { x: 0, y: 30, z: 24 }, vel: { x: 0, y: 0, z: -24 } });
    hook.step({ yaw: 0 }, 1);
  });
  // Speed lines ease in over a few real frames.
  const frame = await page.evaluate(() => window.__kickflip!.frame);
  await page.waitForFunction((f) => window.__kickflip!.frame > f + 40, frame);
  await page.screenshot({ path: 'artifacts/m6-speed-lines.png' });
});

// SPEC M6 acceptance: draw-call budget (< 100) with every effect active, in every level.
for (const id of Object.keys(levels)) {
  test(`draw calls stay under budget: ${id}`, async ({ page }) => {
    await page.goto(`/?test=1&level=${id}`);
    await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
    await page.evaluate(() => {
      const hook = window.__kickflip!;
      hook.setManual(true);
      hook.setDebugVisible(true);
      // Shoot at whatever is ahead, then fly fast so speed lines and the arrow show.
      hook.step({ yaw: 0, pitch: -0.05, buttons: 4 }, 1);
      hook.setPlayer({ pos: { x: 0, y: 30, z: 0 }, vel: { x: 0, y: 0, z: -24 } });
      hook.step({ yaw: 0 }, 1);
    });
    const frame = await page.evaluate(() => window.__kickflip!.frame);
    await page.waitForFunction((f) => window.__kickflip!.frame > f + 30, frame);
    const drawCalls = await page.evaluate(() => window.__kickflip!.drawCalls);
    test.info().annotations.push({ type: 'draw calls', description: String(drawCalls) });
    console.log(`draw calls ${id}: ${drawCalls}`);
    expect(drawCalls).toBeLessThan(100);
  });
}

test('a side mouse button binds to an action and stays after a reload (v3 M29)', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Controls' }).click();
  await page.locator('[data-click="bind"][data-action="jump"][data-slot="1"]').click();
  // Playwright's mouse has no side buttons: send the browser's event for "back" (button 3).
  await page.evaluate(() => {
    window.dispatchEvent(
      new MouseEvent('mousedown', { button: 3, bubbles: true, cancelable: true }),
    );
    window.dispatchEvent(new MouseEvent('mouseup', { button: 3, bubbles: true, cancelable: true }));
  });
  const slot = page.locator('[data-click="bind"][data-action="jump"][data-slot="1"]');
  await expect(slot).toContainText('Mouse 4');
  await page.locator('.set-heading').scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'artifacts/m29-bind-mouse.png' });
  await page.reload();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Controls' }).click();
  await expect(slot).toContainText('Mouse 4');
});

test('an action on a side mouse button works in the game (v3 M29)', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('kickflip.settings.v1') ?? '{}');
    s.bindings = { ...(s.bindings ?? {}), jump: ['Mouse4'] };
    localStorage.setItem('kickflip.settings.v1', JSON.stringify(s));
  });
  await page.goto('/?test=1&level=playground');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  const url = page.url();
  await page.evaluate(() => {
    window.dispatchEvent(
      new MouseEvent('mousedown', { button: 3, bubbles: true, cancelable: true }),
    );
  });
  await page.waitForFunction(() => window.__kickflip!.getPlayer().pos.y > 0.3, null, {
    timeout: 5_000,
  });
  await page.evaluate(() => {
    window.dispatchEvent(new MouseEvent('mouseup', { button: 3, bubbles: true, cancelable: true }));
  });
  // The browser's "back" did not happen.
  expect(page.url()).toBe(url);
  // A mouse driver that sends the browser's own back command: the match stays too.
  await page.goBack();
  await page.waitForTimeout(300);
  expect(page.url()).toBe(url);
  expect(await page.evaluate(() => window.__kickflip!.frame)).toBeGreaterThan(0);
});

test('play page: arrow keys switch modes, Enter plays, the island is a picture and a loop', async ({
  page,
}) => {
  await page.goto('/');
  await page.locator('.mode-tab[data-mode="duel"]').click();
  // The Battle Royale backdrop is a picture, then a video loop loaded only now: the menu
  // never builds the island.
  await expect(page.locator('.mm-island video')).not.toHaveAttribute('src', /./);
  await page.locator('.mode-tab[data-mode="royale"]').click();
  await expect(page.locator('.mm-island')).toHaveClass(/\bon\b/);
  await expect(page.locator('.mm-island video')).toHaveAttribute('src', /royale-loop/);
  await expect(page.locator('.play-main')).toHaveText('Drop in');
  expect(await page.evaluate(() => performance.getEntriesByName('menu-build royale').length)).toBe(
    0,
  );
  await page.locator('.mode-tab[data-mode="duel"]').click();
  await expect(page.locator('.mm-island')).not.toHaveClass(/\bon\b/);
  // Keyboard: right from Duel picks Brawl, Enter on the chosen mode starts it.
  await page.locator('.mode-tab[data-mode="duel"]').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.mode-tab[data-mode="brawl"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('.mode-tab[data-mode="brawl"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await page.waitForURL(/mode=brawl/);
});
