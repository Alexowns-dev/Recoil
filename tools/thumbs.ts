import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { ARENAS } from '../src/levels/arenas';

/**
 * The map pictures (v3 M31): renders every arena's real scene once and saves
 * `src/assets/thumbs/<id>.jpg`, which ship inside the game (src/ui/mapThumbs.ts). Since the
 * menu glow-up also the Battle Royale backdrop of the main menu (`royale`, 1920×1080,
 * `src/assets/menu/royale-backdrop.jpg`, shown by src/ui/menuIsland.ts). Needs the dev
 * server: `npm run dev`, then `npm run thumbs [base url] [id]` (default
 * http://localhost:5173, every picture). Uses the machine's GPU at high quality. Run it again
 * after changing how a map looks.
 */
const base = process.argv[2] ?? 'http://localhost:5173';
const only = process.argv[3];
const OUT = 'src/assets/thumbs';
const BACKDROP = 'src/assets/menu/royale-backdrop.jpg';
/** The island from the south-east, its town right of the menu's columns. */
const ISLAND_VIEW = { from: [170, 60, 200], at: [-50, 8, 0], fog: [380, 1100] };
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({
  ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await page.addInitScript(`try {
  const key = 'kickflip.settings.v1';
  localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) ?? '{}'), quality: 'high' }));
} catch {}`);
await page.goto(`${base}/`);
await page.waitForFunction('typeof window.__menuThumb === "function"', null, { timeout: 60000 });
// All first, then the files: a new file makes the dev server reload the page.
const pictures: [string, Buffer][] = [];
const bytesOf = (url: string): Buffer => Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
for (const { level } of ARENAS) {
  if (only && only !== level.id) continue;
  const url = await page.evaluate<string>(`window.__menuThumb(${JSON.stringify(level.id)})`);
  pictures.push([`${OUT}/${level.id}.jpg`, bytesOf(url)]);
}
if (!only || only === 'royale') {
  // Full size: the canvas grows to 1920×1080 first.
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.waitForTimeout(500);
  const { from, at, fog } = ISLAND_VIEW;
  const args = [from, at, 1920, 1080, fog].map((a) => JSON.stringify(a)).join(', ');
  pictures.push([BACKDROP, bytesOf(await page.evaluate<string>(`window.__menuIsland(${args})`))]);
}
await browser.close();
for (const [file, bytes] of pictures) {
  writeFileSync(file, bytes);
  console.log(`${file}: ${Math.round(bytes.length / 1024)} KB`);
}
