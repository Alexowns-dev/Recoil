import { expect, test } from '@playwright/test';
import { levels } from '../src/levels';

const VIEWS = ['top', 'side', 'overview'] as const;

// Level screenshots (SPEC 7): every level from above, from the side and from a corner.
for (const id of Object.keys(levels)) {
  test(`level screenshots: ${id}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    await page.goto(`/?test=1&level=${id}`);
    await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
    await page.evaluate(() => window.__kickflip!.setManual(true));
    for (const view of VIEWS) {
      const frame = await page.evaluate((v) => {
        window.__kickflip!.setDebugView(v);
        return window.__kickflip!.frame;
      }, view);
      await page.waitForFunction((f) => window.__kickflip!.frame > f + 2, frame);
      await page.screenshot({ path: `artifacts/levels/${id}-${view}.png` });
    }
    expect(errors).toEqual([]);
  });
}
