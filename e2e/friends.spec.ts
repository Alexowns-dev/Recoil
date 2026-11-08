import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';

// Each player has a browser of its own: left open, they would keep rendering and slow the next tests.
const opened: BrowserContext[] = [];
test.afterEach(async () => {
  await Promise.all(opened.splice(0).map((c) => c.close()));
});

async function player(browser: Browser, name: string): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  opened.push(ctx);
  await ctx.addInitScript((n) => {
    const key = 'kickflip.profile.v1';
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ name: n }));
  }, name);
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page.locator('#boot')).toHaveCount(0, { timeout: 30_000 });
  await page.locator('[data-click="friends"]').click();
  await expect(page.locator('.friends-code')).toHaveText(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/, {
    timeout: 10_000,
  });
  return page;
}

async function befriend(a: Page, b: Page): Promise<void> {
  const code = (await b.locator('.friends-code').textContent()) as string;
  await a.locator('#friend-code').fill(code.toLowerCase().replace('-', ' '));
  await a.locator('.friends-add [type="submit"]').click();
  await expect(a.locator('.friends-notice')).toContainText('sent');
  await expect(a.locator('.friends-requests')).toContainText('Request sent');
  await expect(b.locator('.friends-requests')).toContainText('Wants to be friends');
  await b.locator('.friends-requests [data-click="accept"]').click();
  await expect(a.locator('.friend-row.online')).toHaveCount(1);
  await expect(b.locator('.friend-row.online')).toHaveCount(1);
}

test('add a friend, see them online, ask for a duel: both land in one room @solo', async ({
  browser,
}) => {
  const a = await player(browser, 'Alex');
  const b = await player(browser, 'Bo');
  await a.screenshot({ path: 'artifacts/friends-empty.png' });
  await befriend(a, b);
  await expect(a.locator('.friend-row.online')).toContainText('Bo');
  await a.screenshot({ path: 'artifacts/friends-list.png' });

  // A no first: the asker hears it.
  await a.locator('[data-click="duel"]').click();
  await expect(a.locator('.invite-card')).toContainText('Waiting for Bo');
  await expect(b.locator('.invite-card')).toContainText('Alex wants to duel');
  await b.screenshot({ path: 'artifacts/friends-invite.png' });
  await b.locator('.invite-card [data-click="decline"]').click();
  await expect(a.locator('.friends-notice')).toContainText('declined');
  await expect(a.locator('.invite-card')).toBeHidden();

  // A reload keeps the identity and the friend.
  const code = await a.locator('.friends-code').textContent();
  await a.reload();
  await expect(a.locator('#boot')).toHaveCount(0, { timeout: 30_000 });
  await a.locator('[data-click="friends"]').click();
  await expect(a.locator('.friends-code')).toHaveText(code as string);
  await expect(a.locator('.friend-row.online')).toContainText('Bo');

  // Then a yes: both go to the same room, on the asker's map. Two software-rendered browsers
  // need a small window: below 12 FPS an online client cannot keep up (see PROGRESS).
  for (const page of [a, b]) await page.setViewportSize({ width: 640, height: 360 });
  await a.locator('[data-click="duel"]').click();
  await b.locator('.invite-card [data-click="accept"]').click();
  await expect(a).toHaveURL(/online=create/, { timeout: 15_000 });
  await expect(b).toHaveURL(/online=\d{6}/, { timeout: 30_000 });
  for (const page of [a, b]) {
    await page.waitForFunction(() => window.__kickflip?.getOnline?.()?.started === true, null, {
      timeout: 45_000,
    });
  }
  const roomOf = (p: Page): Promise<string | undefined> =>
    p.evaluate(() => window.__kickflip?.getOnline?.()?.code);
  expect(await roomOf(a)).toBe(await roomOf(b));

  // Both can really play.
  for (const page of [a, b]) {
    await page.bringToFront();
    await page.locator('[data-click="resume"]').click();
    const before = await page.evaluate(() => ({ ...window.__kickflip!.getPlayer().pos }));
    await page.keyboard.down('KeyW');
    await page.keyboard.down('KeyS');
    await page.keyboard.up('KeyS');
    await page
      .waitForFunction(
        (p) => {
          const now = window.__kickflip!.getPlayer().pos;
          return Math.hypot(now.x - p.x, now.z - p.z) > 0.3;
        },
        before,
        { timeout: 10_000 },
      )
      .catch(async (e: unknown) => {
        const state = await page.evaluate(() => ({
          locked: !!document.pointerLockElement,
          full: !!document.fullscreenElement,
          focus: document.hasFocus(),
          visible: document.visibilityState,
          paused: window.__kickflip?.paused,
          pauseShown: !(document.querySelector('.pause-overlay') as HTMLElement | null)?.hidden,
          err: document.querySelector('.pause-error')?.textContent,
          online: window.__kickflip?.getOnline?.(),
          pos: window.__kickflip?.getPlayer().pos,
        }));
        throw new Error(`no movement: ${JSON.stringify(state)} ${String(e).slice(0, 40)}`);
      });
    await page.keyboard.up('KeyW');
  }
});

test('a friend in a match shows as busy and cannot be asked, deleting starts over @solo', async ({
  browser,
}) => {
  const a = await player(browser, 'Alex');
  const b = await player(browser, 'Bo');
  await befriend(a, b);
  const old = await b.locator('.friends-code').textContent();

  await b.goto('/?level=playground');
  await expect(a.locator('.friend-row.busy')).toContainText('In a match', { timeout: 30_000 });
  await expect(a.locator('[data-click="duel"]')).toBeDisabled();
  await b.goto('/');
  await expect(a.locator('.friend-row.online')).toHaveCount(1, { timeout: 30_000 });

  await a.locator('[data-click="delete"]').click();
  await expect(a.locator('[data-click="delete"]')).toContainText('Really delete');
  await a.locator('[data-click="delete"]').click();
  await expect(a.locator('.friends-empty')).toBeVisible();
  await expect(a.locator('.friends-code')).not.toHaveText(/·/);
  await b.locator('[data-click="friends"]').click();
  await expect(b.locator('.friends-code')).toHaveText(old as string);
  await expect(b.locator('.friends-empty')).toBeVisible();
});

test('the friends screen fits a small window', async ({ browser }) => {
  const a = await player(browser, 'Alex');
  await a.setViewportSize({ width: 960, height: 540 });
  await expect(a.locator('.friends-panel h2')).toBeInViewport();
  const del = a.locator('[data-click="delete"]');
  await del.scrollIntoViewIfNeeded();
  await expect(del).toBeInViewport();
  await a.screenshot({ path: 'artifacts/friends-960.png' });
});
