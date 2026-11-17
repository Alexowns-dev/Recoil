/**
 * `npx tsx tools/lookdiff.ts shots <dir> [base url]`: pictures of every arena in the game (test
 * hook, fixed views), the main menu on every arena and the locker, with the page clock frozen
 * so two runs draw the same frame (dev server, default http://localhost:5173, real GPU).
 * `npx tsx tools/lookdiff.ts diff <dirA> <dirB>`: per picture, how many pixels differ and by how
 * much (largest channel step), decoded and compared in the browser. For changes that must not
 * show (stutter pass 2026-11-17: the colour grade moved from shader code into a uniform).
 */
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Page } from '@playwright/test';

const [mode, dirA, third] = process.argv.slice(2);
const GAME: readonly [string, string, number, number, number, number, number][] = [
  ['plaza', 'duel-1', 0, 0, 10, 0, -0.08],
  ['spires', 'duel-2', 0, 0, 10, 0, -0.08],
  ['crown', 'duel-3', 0, 0, 10, 0, -0.08],
  ['foundry', 'foundry', 0, 0, 14, 0.2, -0.1],
  ['freighter', 'freighter', 0, 0, 20, 0.3, -0.06],
  ['farm', 'hollow-farm', 0, 0, 16, -0.4, -0.08],
  ['hotel', 'skyline-hotel', 0, 0, 12, 0.5, -0.1],
  ['playground', 'playground', 8, 0, -10, 1.57, -0.2],
  ['island', 'royale', 8, 0, 48, 0.3, 0.02],
  ['roofs', 'royale', 0, 45, 115, 0, -0.4],
];
/** Menu backdrops: the mode that shows each arena. */
const MENU: readonly [string, string][] = [
  ['duel-1', 'duel'],
  ['duel-2', 'duel'],
  ['duel-3', 'duel'],
  ['foundry', 'brawl'],
  ['freighter', 'brawl'],
  ['hollow-farm', 'brawl'],
  ['skyline-hotel', 'brawl'],
  ['royale', 'royale'],
];
/** The page's clock stands still (frames still run): animations show one fixed moment. */
const FREEZE = `
  window.__clock = 1e6;
  performance.now = () => window.__clock;
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf(() => cb(window.__clock));
`;

if (mode === 'shots') await shots(dirA as string, third ?? 'http://localhost:5173/');
else if (mode === 'diff') await diff(dirA as string, third as string);
else console.log('usage: lookdiff.ts shots <dir> [url] | diff <dirA> <dirB>');

async function shots(dir: string, base: string): Promise<void> {
  mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch({
    channel: 'chrome',
    args: ['--enable-gpu', '--ignore-gpu-blocklist'],
  });
  const fresh = async (): Promise<Page> => {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    await page.addInitScript(FREEZE);
    page.on('pageerror', (e) => console.log(`  page error: ${e.message}`));
    return page;
  };
  try {
    for (const [name, level, x, y, z, yaw, pitch] of GAME) {
      const page = await fresh();
      await page.goto(`${base}?test=1&level=${level}&quality=high`);
      await page.waitForFunction('(window.__kickflip?.frame ?? 0) > 5', null, { timeout: 180000 });
      await page.evaluate(`(() => {
        const hook = window.__kickflip;
        hook.setManual(true);
        hook.setPlayer({ pos: { x: ${x}, y: ${y + 0.05}, z: ${z} }, vel: { x: 0, y: 0, z: 0 } });
        hook.setLook(${yaw}, ${pitch});
        hook.step({ yaw: ${yaw}, pitch: ${pitch} }, 1);
      })()`);
      await page.waitForTimeout(1500);
      await page.screenshot({ path: join(dir, `game-${name}.png`) });
      await page.close();
      console.log(`game ${name}`);
    }
    for (const [arena, menuMode] of MENU) {
      const page = await fresh();
      await page.addInitScript(
        `localStorage.setItem('kickflip.menuMode', '${menuMode}'); localStorage.setItem('kickflip.arena', '${arena}'); localStorage.setItem('kickflip.randomMap', '');`,
      );
      await page.goto(base);
      await page.waitForFunction(
        "performance.getEntriesByName('recoil-first-frame').length > 0",
        null,
        {
          timeout: 180000,
        },
      );
      // Everything built and compiled (worker bakes, robot), then 20 s later on the clock.
      await page.waitForTimeout(9000);
      await page.evaluate('window.__clock += 20000');
      await page.waitForTimeout(1500);
      await page.screenshot({ path: join(dir, `menu-${arena}.png`) });
      if (arena === 'duel-1') {
        await page.click('[data-click="locker"]');
        await page.waitForTimeout(8000);
        await page.screenshot({ path: join(dir, 'locker-weapons.png') });
        await page.click('[data-tab="robot"]');
        await page.waitForTimeout(3000);
        await page.screenshot({ path: join(dir, 'locker-robot.png') });
      }
      await page.close();
      console.log(`menu ${arena}`);
    }
  } finally {
    await browser.close();
  }
}

async function diff(a: string, b: string): Promise<void> {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage();
    for (const file of readdirSync(a).filter((f) => f.endsWith('.png'))) {
      const one = readFileSync(join(a, file)).toString('base64');
      const two = readFileSync(join(b, file)).toString('base64');
      // A string, not a function: tsx would wrap a function in helpers the page lacks.
      const r = await page.evaluate<{
        size: boolean;
        n: number;
        max: number;
        over2: number;
        total: number;
      }>(`(async () => {
        const load = async (s) => {
          const img = new Image();
          img.src = 'data:image/png;base64,' + s;
          await img.decode();
          const c = document.createElement('canvas');
          c.width = img.width;
          c.height = img.height;
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0);
          return ctx.getImageData(0, 0, c.width, c.height);
        };
        const p = await load('${one}');
        const q = await load('${two}');
        if (p.width !== q.width || p.height !== q.height) return { size: true, n: 0, max: 0, over2: 0, total: 1 };
        let n = 0, max = 0, over2 = 0;
        for (let i = 0; i < p.data.length; i += 4) {
          let d = 0;
          for (let k = 0; k < 3; k++) d = Math.max(d, Math.abs(p.data[i + k] - q.data[i + k]));
          if (d > 0) n++;
          if (d > 2) over2++;
          if (d > max) max = d;
        }
        return { size: false, n, max, over2, total: p.width * p.height };
      })()`);
      console.log(
        `${file.padEnd(26)} ${r.size ? 'size differs' : `${r.n} px differ (${((r.n / r.total) * 100).toFixed(3)} %), largest step ${r.max}/255, ${r.over2} px over 2`}`,
      );
    }
  } finally {
    await browser.close();
  }
}
