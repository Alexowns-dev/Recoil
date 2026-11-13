/**
 * `npx tsx tools/gfxcompare.ts` (dev server running): the same arena views in the classic
 * look and with `gfx=next`, on this machine's GPU at Full HD, Preset High. Writes
 * `artifacts/gfx/<view>-classic.png` and `-next.png`. Views: arena, feet position, yaw,
 * pitch (the test hook places the player; no bots, so both pictures match).
 */
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';

const VIEWS: readonly [string, string, number, number, number, number, number][] = [
  ['dummy', 'playground', 8, 0, -10, 1.57, -0.2],
  ['dummy-w', 'playground', -5, 0, -10, -1.57, -0.2],
  ['plaza', 'duel-1', 0, 0, 10, 0, -0.08],
  ['spires', 'duel-2', 0, 0, 10, 0, -0.08],
  ['crown', 'duel-3', 0, 0, 10, 0, -0.08],
  ['foundry', 'foundry', 0, 0, 14, 0.2, -0.1],
  ['freighter', 'freighter', 0, 0, 20, 0.3, -0.06],
  ['farm', 'hollow-farm', 0, 0, 16, -0.4, -0.08],
  ['hotel', 'skyline-hotel', 0, 0, 12, 0.5, -0.1],
  ['island', 'royale', 8, 0, 48, 0.3, 0.02],
  ['letters', 'royale', -91.5, 0, -54, 0, 0.12],
  ['roofs', 'royale', 0, 45, 115, 0, -0.4],
];

mkdirSync('artifacts/gfx', { recursive: true });
// `GFX_QUALITY=ultra npx tsx tools/gfxcompare.ts`: another preset (pictures get its name).
const QUALITY = process.env.GFX_QUALITY ?? 'high';
const tag = QUALITY === 'high' ? '' : `-${QUALITY}`;
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-gpu', '--ignore-gpu-blocklist'],
});
try {
  // `-- plaza letters`: only these views.
  const only = process.argv.slice(2);
  for (const [name, level, x, y, z, yaw, pitch] of VIEWS) {
    if (only.length > 0 && !only.includes(name)) continue;
    for (const gfx of ['classic', 'next']) {
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      page.on('pageerror', (e) => console.log(`  ${name} ${gfx}: ${e.message}`));
      await page.goto(`http://localhost:5173/?test=1&level=${level}&quality=${QUALITY}&gfx=${gfx}`);
      await page.waitForFunction('(window.__kickflip?.frame ?? 0) > 5', null, { timeout: 180000 });
      await page.evaluate(`(() => {
        const hook = window.__kickflip;
        hook.setManual(true);
        hook.setPlayer({ pos: { x: ${x}, y: ${y + 0.05}, z: ${z} }, vel: { x: 0, y: 0, z: 0 } });
        hook.setLook(${yaw}, ${pitch});
        hook.step({ yaw: ${yaw}, pitch: ${pitch} }, 1);
      })()`);
      await page.waitForTimeout(500);
      await page.screenshot({ path: `artifacts/gfx/${name}-${gfx}${tag}.png` });
      await page.close();
    }
    console.log(`${name}: artifacts/gfx/${name}-classic.png / -next.png`);
  }
} finally {
  await browser.close();
}
