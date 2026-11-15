import { expect, test, type CDPSession, type Page } from '@playwright/test';

/** A real side button through the browser's input pipeline (Playwright's mouse has none). */
async function sideButton(
  cdp: CDPSession,
  button: 'back' | 'forward',
  type: 'mousePressed' | 'mouseReleased',
): Promise<void> {
  await cdp.send('Input.dispatchMouseEvent', {
    type,
    x: 640,
    y: 360,
    button,
    buttons: button === 'back' ? 8 : 16,
    clickCount: 1,
  });
}

async function openControls(page: Page): Promise<void> {
  await page.goto('/');
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 15_000 });
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Controls' }).click();
}

test('settings keep their scroll position when something is picked', async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 540 });
  await openControls(page);
  const scrolled = (): Promise<number> =>
    page.locator('.settings-menu .set-body').evaluate((el) => el.scrollTop);
  const bindLast = page.locator('[data-click="bind"][data-action="clip"][data-slot="0"]');
  await bindLast.scrollIntoViewIfNeeded();
  const top = await scrolled();
  expect(top).toBeGreaterThan(100);
  // Waiting for a key rebuilds the list, the key itself rebuilds it again.
  await bindLast.click();
  expect(await scrolled()).toBe(top);
  await page.keyboard.press('KeyL');
  await expect(bindLast).toContainText('L');
  expect(await scrolled()).toBe(top);

  // Another tab starts at its top; picking a preset there stays where it is.
  await page.locator('.settings-menu [data-tab="video"]').click();
  expect(await scrolled()).toBe(0);
  await page.locator('.settings-menu [data-setting="showFps"]').scrollIntoViewIfNeeded();
  const videoTop = await scrolled();
  await page.locator('.settings-menu [data-setting="showFps"]').locator('..').click();
  expect(await scrolled()).toBe(videoTop);
  await page.locator('.settings-menu [data-click="quality"][data-value="high"]').click();
  await page.locator('.settings-menu [data-click="quality"][data-value="auto"]').click();
  expect(await scrolled()).toBeLessThanOrEqual(videoTop);
});

test('side buttons bind in the menu and steer the game with the mouse captured @solo', async ({
  page,
  context,
}) => {
  const cdp = await context.newCDPSession(page);
  await openControls(page);
  const jump = page.locator('[data-click="bind"][data-action="jump"][data-slot="1"]');
  await jump.click();
  await sideButton(cdp, 'back', 'mousePressed');
  await sideButton(cdp, 'back', 'mouseReleased');
  await expect(jump).toContainText('Mouse 4');
  const clip = page.locator('[data-click="bind"][data-action="clip"][data-slot="1"]');
  await clip.click();
  await sideButton(cdp, 'forward', 'mousePressed');
  await sideButton(cdp, 'forward', 'mouseReleased');
  await expect(clip).toContainText('Mouse 5');

  await page.goto('/?level=playground');
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 15_000 });
  await page.locator('[data-click="resume"]').click();
  await page.waitForFunction(() => document.pointerLockElement !== null);
  const url = page.url();
  await page.waitForFunction(() => (window.__kickflip?.getPlayer().onGround ?? false) === true);

  // Held: the player jumps, and the browser's "back" did not happen.
  await sideButton(cdp, 'back', 'mousePressed');
  await page.waitForFunction(() => window.__kickflip!.getPlayer().pos.y > 0.3, null, {
    timeout: 5_000,
  });
  await sideButton(cdp, 'back', 'mouseReleased');
  expect(page.url()).toBe(url);

  // A one-shot action on the other side button: the clip toast appears.
  await sideButton(cdp, 'forward', 'mousePressed');
  await sideButton(cdp, 'forward', 'mouseReleased');
  await expect(page.locator('.clip-toast, .toast').first()).toBeVisible({ timeout: 5_000 });
  expect(page.url()).toBe(url);
  await page.screenshot({ path: 'artifacts/side-button-clip.png' });
});

test('side buttons the browser turns into back and forward stay in the game and still act (Firefox, drivers)', async ({
  page,
}) => {
  // Firefox never hands side buttons to the page; it goes back or forward itself, as do
  // mouse drivers that send the browser's back command. Playwright's goBack/goForward do the same.
  await page.goto('/');
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('kickflip.settings.v1') ?? '{}');
    s.bindings = { ...(s.bindings ?? {}), jump: ['Mouse4', 'Mouse5'] };
    localStorage.setItem('kickflip.settings.v1', JSON.stringify(s));
  });
  await page.goto('/?test=1&level=playground');
  await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
  await page.waitForFunction(() => window.__kickflip!.getPlayer().onGround);
  const url = page.url();
  // The page keeps its own history entries only after the first input.
  await page.keyboard.press('KeyZ');
  await page.waitForFunction(
    () => (history.state as { recoilNav?: string } | null)?.recoilNav === 'mid',
  );

  const jumpsAfter = async (step: () => Promise<unknown>): Promise<void> => {
    await page.waitForFunction(() => window.__kickflip!.getPlayer().onGround);
    await step();
    await page.waitForFunction(() => window.__kickflip!.getPlayer().pos.y > 0.3, null, {
      timeout: 5_000,
    });
    expect(page.url()).toBe(url);
    await page.waitForFunction(
      () => (history.state as { recoilNav?: string } | null)?.recoilNav === 'mid',
    );
  };
  await jumpsAfter(() => page.goBack()); // Mouse 4
  await jumpsAfter(() => page.goForward()); // Mouse 5
  // Two quick backs still land on the page's own entries.
  await page.goBack();
  await page.goBack();
  await page.waitForTimeout(300);
  expect(page.url()).toBe(url);
  expect(await page.evaluate(() => window.__kickflip!.frame)).toBeGreaterThan(0);
});

test('a side button seen as a history step binds in the settings', async ({ page }) => {
  await openControls(page);
  const slot = page.locator('[data-click="bind"][data-action="heal"][data-slot="1"]');
  await slot.click();
  await page.waitForFunction(
    () => (history.state as { recoilNav?: string } | null)?.recoilNav === 'mid',
  );
  await page.goForward();
  await expect(slot).toContainText('Mouse 5');
  expect(new URL(page.url()).pathname).toBe('/');
});
