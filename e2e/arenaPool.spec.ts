import { expect, test } from '@playwright/test';

test('all arenas appear in duel and Brawl; hotel preview remains valid around its orbit', async ({
  page,
}) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  let previewModule = '';
  page.on('response', (response) => {
    if (new URL(response.url()).pathname.endsWith('/src/ui/menuPreview.ts'))
      previewModule = response.url();
  });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  for (const mode of ['duel', 'brawl']) {
    await page.locator('[data-click="pick-mode"]').click();
    await page.locator(`button[data-mode="${mode}"]`).click();
    await page.locator('[data-click="pick-map"]').click();
    await expect(page.locator('[data-picker="map"] .arena-card:visible')).toHaveCount(8);
    await page.locator('button[data-arena="skyline-hotel"]').click();
  }
  expect(previewModule).not.toBe('');
  // Use the exact module URL loaded by Vite, including a possible HMR timestamp.
  await page.evaluate(`(async()=>{
    const { MenuPreview } = await import(${JSON.stringify(previewModule)});
    const render = MenuPreview.prototype.render;
    window.orbitOffset = 0;
    MenuPreview.prototype.render = function(now) {
      render.call(this,now+window.orbitOffset);
      window.previewMap = this.current?.id;
    };
  })()`);
  await expect(page.locator('#boot')).toHaveCount(0);
  await page.waitForFunction('window.previewMap === "skyline-hotel"', undefined, {
    timeout: 60000,
  });
  await page.waitForTimeout(2500);
  for (let i = 0; i < 4; i++) {
    await page.evaluate(`window.orbitOffset=${i * 30000}`);
    await page.waitForTimeout(350);
    await page.screenshot({ path: `artifacts/hotel-orbit-${i}.png` });
  }
  expect(errors).toEqual([]);
});

test('joining an online room loads the host arena even with a different level URL @solo', async ({
  browser,
}) => {
  test.setTimeout(90000);
  const a = await browser.newPage();
  const b = await browser.newPage();
  try {
    await a.goto('/?test=1&style=classic&online=create&level=skyline-hotel');
    const code = a.locator('.online-panel .online-code');
    await expect(code).toHaveText(/^\d{6}$/, { timeout: 20000 });
    await b.goto(`/?test=1&style=classic&online=${await code.textContent()}&level=duel-1`);
    for (const page of [a, b]) {
      await page.waitForFunction(() => window.__kickflip?.getOnline()?.started === true);
      await expect(page.locator('.pause-level')).toContainText('Skyline Hotel');
      expect(await page.evaluate(() => window.__kickflip!.getOnline()!.unexplained)).toBe(0);
    }
  } finally {
    await a.close();
    await b.close();
  }
});
