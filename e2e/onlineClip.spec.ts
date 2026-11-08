import { expect, test } from '@playwright/test';

/** The clips the browser has kept. */
const savedClips = (page: import('@playwright/test').Page): Promise<number> =>
  page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const open = indexedDB.open('recoil-clips');
        open.onerror = () => resolve(0);
        open.onsuccess = () => {
          const db = open.result;
          const name =
            [...db.objectStoreNames].find((n) => /list|meta/i.test(n)) ?? db.objectStoreNames[0];
          if (!name) {
            db.close();
            resolve(0);
            return;
          }
          const count = db.transaction(name).objectStore(name).count();
          count.onsuccess = () => {
            db.close();
            resolve(count.result);
          };
        };
      }),
  );

test('K keeps a clip of an online duel, and it plays without a room @solo', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto('/?test=1&style=classic&online=bot-easy');
  await page.waitForFunction(() => window.__kickflip?.getOnline?.()?.started === true, null, {
    timeout: 30_000,
  });
  await page.waitForTimeout(3000); // a clip needs at least a second on tape
  await page.keyboard.press('KeyK');
  await expect(page.locator('.clip-toast')).toContainText('Clip saved', { timeout: 10_000 });
  expect(await savedClips(page)).toBe(1);

  await page.goto('/?menu=clips');
  // Earlier tests may still hold rooms: watching must not add one.
  const rooms = async (): Promise<number> => {
    const health = await page.request.get('http://localhost:8787/health');
    return ((await health.json()) as { rooms: number }).rooms;
  };
  const before = await rooms();
  await expect(page.locator('.clips-grid')).toContainText('Online duel', { timeout: 15_000 });
  await page.getByRole('button', { name: /watch/i }).first().click();
  await expect(page).toHaveURL(/clip=/);
  await page.waitForFunction(() => document.querySelector('canvas') !== null);
  await page.waitForTimeout(1500);
  // Watching opens no room on the server (the friends connection stays, that is no match).
  expect(await rooms()).toBeLessThanOrEqual(before);
  expect(errors).toEqual([]);
});
