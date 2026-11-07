import { expect, test, type Page, type WebSocketRoute } from '@playwright/test';

const SERVER = /ws:\/\/(?:localhost|127\.0\.0\.1):8787\/?$/;
test.use({ deviceScaleFactor: 1.25 });

async function buttonsFit(page: Page): Promise<void> {
  await expect(page.locator('.online-card')).toBeVisible();
  expect(
    await page.locator('.online-card').evaluate((card) => {
      const box = card.getBoundingClientRect();
      return [...card.querySelectorAll('.menu-button')].every((button) => {
        const bounds = button.getBoundingClientRect();
        return bounds.left >= box.left && bounds.right <= box.right && bounds.bottom <= box.bottom;
      });
    }),
  ).toBe(true);
}

test('online menu: validated join form, host room and working copy actions', async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (value: string) => {
          (window as unknown as { copied: string }).copied = value;
        },
      },
    }),
  );
  await page.goto('/');
  await page.locator('[data-click="online"]').click();
  await expect(page.getByRole('button', { name: 'Join room', exact: true })).toBeDisabled();
  await page.getByLabel('Room code', { exact: true }).fill('12x45');
  await expect(page.getByRole('button', { name: 'Join room', exact: true })).toBeDisabled();
  await page.getByLabel('Room code', { exact: true }).fill('123456');
  await expect(page.getByRole('button', { name: 'Join room', exact: true })).toBeEnabled();
  await page.screenshot({ path: 'artifacts/online-menu/entry.png' });
  await page.getByRole('button', { name: 'Create room', exact: true }).click();
  await expect(page.locator('.online-code')).toHaveText(/^\d{6}$/);
  await expect(page.locator('.online-code')).toBeVisible();
  const code = await page.locator('.online-code').innerText();
  await page.getByRole('button', { name: 'Copy code', exact: true }).click();
  await expect(page.locator('.online-copy-note')).toHaveText('Copied');
  expect(await page.evaluate(() => (window as unknown as { copied: string }).copied)).toBe(code);
  await page.getByRole('button', { name: 'Copy invite link' }).click();
  const invite = new URL(
    await page.evaluate(() => (window as unknown as { copied: string }).copied),
  );
  expect(invite.searchParams.get('online')).toBe(code);
  expect(invite.searchParams.has('test')).toBe(false);
  await buttonsFit(page);
  await expect(page.locator('.pause-overlay')).toBeHidden();
  await page.screenshot({ path: 'artifacts/online-menu/waiting.png' });
});

test('online menu: unavailable server can be retried without overflowing buttons', async ({
  page,
}) => {
  let attempts = 0;
  await page.routeWebSocket(SERVER, (route) => {
    if (++attempts === 1) route.onMessage(() => route.close({ code: 1011 }));
    else route.connectToServer();
  });
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto('/?test=1&online=create');
  await expect(page.locator('.online-title')).toHaveText('Server unavailable');
  await buttonsFit(page);
  await expect(page.locator('.duel-hud')).toBeHidden();
  await expect(page.locator('.pause-overlay')).toBeHidden();
  await page.screenshot({ path: 'artifacts/online-menu/unavailable.png' });
  await page.getByRole('link', { name: 'Try again' }).click();
  await expect(page.locator('.online-code')).toHaveText(/^\d{6}$/);
  await expect(page.locator('.online-code')).toBeVisible();
  expect(attempts).toBe(2);
});

test('online menu: a server explanation survives the subsequent socket close', async ({ page }) => {
  await page.routeWebSocket(SERVER, (route) =>
    route.onMessage(() => {
      route.send(
        JSON.stringify({ t: 'error', message: 'This room is full. Choose another room.' }),
      );
      route.close({ code: 1008 });
    }),
  );
  await page.goto('/?test=1&online=create');
  await expect(page.locator('.online-status')).toHaveText(
    'This room is full. Choose another room.',
  );
  await expect(page.locator('.online-panel')).toHaveAttribute('data-state', 'error');
  await buttonsFit(page);
});

test('online menu: opponent leaves, replacement joins and connection loss owns the screen', async ({
  page,
  browser,
}) => {
  let active: WebSocketRoute | undefined;
  await page.routeWebSocket(SERVER, (route) => {
    active = route;
    route.connectToServer();
  });
  await page.goto('/?test=1&online=create');
  await expect(page.locator('.online-code')).toHaveText(/^\d{6}$/);
  await expect(page.locator('.online-code')).toBeVisible();
  const code = await page.locator('.online-code').innerText();
  // Separate contexts keep both game loops rendering, as in the real online duel test.
  const guestContext = await browser.newContext({ viewport: { width: 640, height: 360 } });
  const guest = await guestContext.newPage();
  await guest.goto(new URL(`/?test=1&online=${code}`, page.url()).href);
  await page.waitForFunction(() => window.__kickflip?.getOnline()?.started === true);
  await guest.waitForFunction(() => window.__kickflip?.getOnline()?.started === true);
  await expect(page.locator('.online-panel')).toBeHidden();
  await guest.close();
  await guestContext.close();
  await expect(page.locator('.online-title')).toHaveText('Your opponent left');
  await expect(page.locator('.online-code')).toHaveText(code);
  await page.keyboard.press('Digit2');
  await expect(page.locator('.online-title')).toHaveText('Your opponent left');
  await page.screenshot({ path: 'artifacts/online-menu/opponent-left.png' });
  const replacementContext = await browser.newContext({ viewport: { width: 640, height: 360 } });
  const replacement = await replacementContext.newPage();
  await replacement.goto(new URL(`/?test=1&online=${code}`, page.url()).href);
  await page.waitForFunction(() => window.__kickflip?.getOnline()?.started === true);
  await replacement.waitForFunction(() => window.__kickflip?.getOnline()?.started === true);
  await expect(page.locator('.online-panel')).toBeHidden();
  active?.close({ code: 1011 });
  await expect(page.locator('.online-title')).toHaveText('Connection lost');
  await expect(page.locator('.online-ping')).toBeHidden();
  await expect(page.locator('.pause-overlay')).toBeHidden();
  await expect(page.locator('.duel-hud')).toBeHidden();
  await buttonsFit(page);
  await page.screenshot({ path: 'artifacts/online-menu/disconnected.png' });
  await replacement.close();
  await replacementContext.close();
});
