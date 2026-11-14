import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { ARENAS } from '../src/levels/arenas';

/**
 * The map pictures (v3 M31): renders every arena's real scene once and saves
 * `src/assets/thumbs/<id>.jpg`, which ship inside the game (src/ui/mapThumbs.ts). Since the
 * menu glow-up also the Battle Royale backdrop of the main menu (`royale`): a 1920×1080
 * picture (`src/assets/menu/royale-backdrop.jpg`, also the island's map card) and a seamless video loop from the same
 * view (`royale-loop.webm`, recorded in real time; `royale-loop` makes only the loop), both
 * shown by src/ui/menuIsland.ts. Needs the dev server: `npm run dev`, then
 * `npm run thumbs [base url] [id]` (default http://localhost:5173, every picture). Uses the
 * machine's GPU at high quality. Run it again after changing how a map looks.
 */
const base = process.argv[2] ?? 'http://localhost:5173';
const only = process.argv[3];
const OUT = 'src/assets/thumbs';
const BACKDROP = 'src/assets/menu/royale-backdrop.jpg';
const LOOP = process.env.LOOP_OUT ?? 'src/assets/menu/royale-loop.webm';
/** The island from the south-east, its town right of the menu's column; swings around it. */
const ISLAND_VIEW = {
  from: [170, 60, 200],
  at: [-50, 8, 0],
  pivot: [-10, 0, -20],
  fog: [380, 1100],
};
/** The loop: 1.5 s rest, then 24 s out to 0.4 rad (town toward the right) and back, ~8 MB
 * (VP9 at 2.6 Mbit/s, encoded frame by frame: 89-101 % of the picture's edge detail). */
const LOOP_SHAPE = {
  seconds: Number(process.env.LOOP_SECONDS ?? 24),
  hold: Number(process.env.LOOP_HOLD ?? 1.5),
  fps: 30,
  swing: Number(process.env.LOOP_SWING ?? -0.4),
  lift: Number(process.env.LOOP_LIFT ?? 10),
  bitrate: Number(process.env.LOOP_KBPS ?? 2600) * 1000,
};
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
if (!only || only === 'royale' || only === 'royale-loop') {
  // Full size: the canvas grows to 1920×1080 first.
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.waitForTimeout(500);
  const view = JSON.stringify(ISLAND_VIEW);
  if (only !== 'royale-loop') {
    const url = await page.evaluate<string>(`window.__menuIsland(${view}, 1920, 1080)`);
    pictures.push([BACKDROP, bytesOf(url)]);
    // The island's map card: the same view (the arenas' high corner view loses it in haze).
    const card = await page.evaluate<string>(`window.__menuIsland(${view}, 640, 360)`);
    pictures.push([`${OUT}/royale.jpg`, bytesOf(card)]);
  }
  const shape = JSON.stringify(LOOP_SHAPE);
  const loop = await page.evaluate<string>(`window.__menuIslandLoop(${view}, ${shape})`);
  pictures.push([LOOP, bytesOf(loop)]);
}
await browser.close();
for (const [file, bytes] of pictures) {
  writeFileSync(file, bytes);
  console.log(`${file}: ${Math.round(bytes.length / 1024)} KB`);
}
