import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { ARENAS } from '../src/levels/arenas';

/**
 * The map pictures (v3 M31): renders every arena's real scene once and saves
 * `src/assets/thumbs/<id>.jpg`, which ship inside the game (src/ui/mapThumbs.ts). Needs the
 * dev server: `npm run dev`, then `npm run thumbs` (default http://localhost:5173). Uses the
 * machine's GPU at high quality. Run it again after changing how a map looks.
 */
const base = process.argv[2] ?? 'http://localhost:5173';
const OUT = 'src/assets/thumbs';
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
for (const { level } of ARENAS) {
  if (process.argv[3] && process.argv[3] !== level.id) continue;
  const url = await page.evaluate<string>(`window.__menuThumb(${JSON.stringify(level.id)})`);
  pictures.push([level.id, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')]);
}
await browser.close();
for (const [id, bytes] of pictures) {
  writeFileSync(`${OUT}/${id}.jpg`, bytes);
  console.log(`${id}: ${Math.round(bytes.length / 1024)} KB`);
}
