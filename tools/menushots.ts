import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';

/**
 * Pictures of the main menu at 1920×1080 on the machine's GPU (2026-11-14 glow-up): the
 * Play page with Duel and with Battle Royale, and the settings (Video tab). Needs the dev
 * server: `npx tsx tools/menushots.ts [base url]` (default http://localhost:5173), writes
 * `artifacts/menu-*.png` and prints the page's errors. Also measures 6 s of each backdrop
 * (live arena, island video): frame times, main-thread busy time, renderer and GPU process CPU.
 */
const base = process.argv[2] ?? 'http://localhost:5173';
mkdirSync('artifacts', { recursive: true });
const browser = await chromium.launch({
  ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'],
});
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const cdp = await page.context().newCDPSession(page);
await cdp.send('Performance.enable');
const system = await browser.newBrowserCDPSession();
type Proc = { type: string; id: number; cpuTime: number };
const cpuByType = async (): Promise<Record<string, number>> => {
  const { processInfo } = (await system.send('SystemInfo.getProcessInfo')) as {
    processInfo: Proc[];
  };
  const out: Record<string, number> = {};
  for (const p of processInfo) out[p.type] = (out[p.type] ?? 0) + p.cpuTime;
  return out;
};
const busy = async (): Promise<number> => {
  const { metrics } = (await cdp.send('Performance.getMetrics')) as {
    metrics: { name: string; value: number }[];
  };
  return metrics.find((m) => m.name === 'TaskDuration')?.value ?? 0;
};
/** `seconds` of the shown backdrop: frame times, main-thread busy share, process CPU share. */
const measure = async (label: string, seconds = 6): Promise<void> => {
  const cpu0 = await cpuByType();
  const busy0 = await busy();
  const since = await page.evaluate<number>('performance.now()');
  const frames = await page.evaluate<number[]>(`new Promise((done) => {
    const out = []; let last = performance.now(); const end = last + ${seconds * 1000};
    const tick = (now) => { out.push(now - last); last = now; if (now < end) requestAnimationFrame(tick); else done(out); };
    requestAnimationFrame(tick);
  })`);
  const builds = await page.evaluate<string[]>(
    `performance.getEntriesByType('measure').filter((m) => m.startTime > ${since}).map((m) => m.name + ' ' + m.duration.toFixed(0) + ' ms')`,
  );
  const cpu1 = await cpuByType();
  const busy1 = await busy();
  frames.sort((a, b) => a - b);
  const share = (t: string): string =>
    `${((((cpu1[t] ?? 0) - (cpu0[t] ?? 0)) / seconds) * 100).toFixed(0)} %`;
  console.log(
    `${label}: frame median ${frames[frames.length >> 1]?.toFixed(1)} ms, p95 ${frames[Math.floor(frames.length * 0.95)]?.toFixed(1)} ms, max ${frames.at(-1)?.toFixed(0)} ms; main thread busy ${(((busy1 - busy0) / seconds) * 100).toFixed(0)} %; CPU renderer ${share('renderer')}, GPU process ${share('GPU')}${builds.length ? `; meanwhile ${builds.join(', ')}` : ''}`,
  );
};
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
await measure('live arena (Duel)');
const t0 = Date.now();
await page.locator('.mode-tab[data-mode="royale"]').click();
await page.waitForSelector('.mm-island.on');
console.log(`island picture shown after ${Date.now() - t0} ms`);
await page.waitForSelector('.mm-island.moving', { timeout: 15000 });
console.log(`island video moving after ${Date.now() - t0} ms`);
await page.waitForTimeout(1500);
await page.screenshot({ path: 'artifacts/menu-royale.png' });
await measure('island video (Battle Royale)');
await page.waitForTimeout(6000);
await page.screenshot({ path: 'artifacts/menu-royale-later.png' });
const videoTime = "document.querySelector('.mm-island video').currentTime";
const before = await page.evaluate<number>(videoTime);
await measure('island video across the loop seam', 14);
const after = await page.evaluate<number>(videoTime);
console.log(`video time ${before.toFixed(1)} s -> ${after.toFixed(1)} s`);
await page.locator('.mode-tab[data-mode="practice"]').click();
await page.waitForTimeout(800);
await page.screenshot({ path: 'artifacts/menu-practice.png' });
await page.locator('.mode-tab[data-mode="duel"]').click();
await page.locator('.mm-tab[data-click="settings"]').click();
await page.locator('.set-tab[data-tab="video"]').click();
await page.waitForTimeout(400);
await page.screenshot({ path: 'artifacts/menu-settings.png' });
await browser.close();
console.log(errors.length ? `errors:\n${errors.join('\n')}` : 'no page errors');
