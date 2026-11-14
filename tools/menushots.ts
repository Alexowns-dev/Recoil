import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';

/**
 * Pictures of the main menu at 1920×1080 on the machine's GPU (2026-11-14 glow-up): the
 * Play page with Duel and with Battle Royale, and the settings (Video tab). Needs the dev
 * server: `npx tsx tools/menushots.ts [base url]` (default http://localhost:5173), writes
 * `artifacts/menu-*.png` and prints the page's errors.
 */
const base = process.argv[2] ?? 'http://localhost:5173';
mkdirSync('artifacts', { recursive: true });
const browser = await chromium.launch({
  ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
await page.addInitScript(`try {
  localStorage.setItem('kickflip.menuMode', 'duel');
  localStorage.setItem('kickflip.guideSeen', '1');
} catch {}`);
await page.goto(`${base}/`);
await page.waitForSelector('#boot', { state: 'detached', timeout: 60000 });
// The arena flies in for 1.8 s.
await page.waitForTimeout(3000);
await page.screenshot({ path: 'artifacts/menu-duel.png' });
const t0 = Date.now();
await page.locator('.mode-tile[data-mode="royale"]').click();
await page.waitForSelector('.mm-island.on');
console.log(`island picture shown after ${Date.now() - t0} ms`);
await page.waitForTimeout(1500);
await page.screenshot({ path: 'artifacts/menu-royale.png' });
await page.locator('.mode-tile[data-mode="practice"]').click();
await page.waitForTimeout(800);
await page.screenshot({ path: 'artifacts/menu-practice.png' });
await page.locator('.mode-tile[data-mode="duel"]').click();
await page.locator('.mm-tab[data-click="settings"]').click();
await page.locator('.set-tab[data-tab="video"]').click();
await page.waitForTimeout(400);
await page.screenshot({ path: 'artifacts/menu-settings.png' });
await browser.close();
console.log(errors.length ? `errors:\n${errors.join('\n')}` : 'no page errors');
