import { expect, test } from '@playwright/test';

/**
 * v2 M23: every arena at Low and High (screenshots to compare, draw calls within budget).
 * Software WebGL is slow with the post chain, so this runs solo after the other tests.
 */
const VIEWS: Record<string, { pos: [number, number, number]; yaw: number; pitch: number }> = {
  'duel-1': { pos: [-9, 0, 9], yaw: -0.48, pitch: -0.12 },
  'duel-2': { pos: [-9, 0, 12.6], yaw: 0.35, pitch: -0.05 },
  'duel-3': { pos: [26, 0, 4], yaw: 1.45, pitch: 0.02 },
  foundry: { pos: [-8, 0, 30], yaw: 2.6, pitch: 0.02 },
};

test('graphics presets: arenas at Low and High, draw calls in budget @solo', async ({ page }) => {
  test.setTimeout(200_000);
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));
  for (const quality of ['low', 'high']) {
    for (const [level, view] of Object.entries(VIEWS)) {
      await page.goto(`/?test=1&level=${level}&bot=easy&quality=${quality}`);
      await page.waitForFunction(() => (window.__kickflip?.frame ?? 0) > 5);
      await page.evaluate((v) => {
        const hook = window.__kickflip!;
        hook.setManual(true);
        hook.restart();
        hook.setPlayer({ pos: { x: v.pos[0], y: v.pos[1], z: v.pos[2] } });
        hook.step({ yaw: v.yaw, pitch: v.pitch }, 1);
      }, view);
      await page.waitForTimeout(600);
      await page.screenshot({ path: `artifacts/m23-${level}-${quality}.png` });
      const calls = await page.evaluate(() => window.__kickflip!.drawCalls);
      console.log(`${level} ${quality}: ${calls} draw calls`);
      expect(calls).toBeLessThan(quality === 'low' ? 100 : 150);
    }
  }
  expect(errors).toEqual([]);
});
