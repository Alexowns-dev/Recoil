/**
 * `npx tsx tools/menufreeze.ts`: the freeze right after loading the main menu (user,
 * 2026-11-16: "the menu map does not turn, nothing is clickable, then the picture jumps").
 * The built game (or `-- --url=http://localhost:5173/` for a running dev server) in Chrome on
 * this machine's GPU, in a kept browser profile like a player's (GPU shader cache and storage
 * survive between visits): a first visit (fresh profile) and `--runs` reloads, at each CPU
 * slowdown of `--rate` (default 1,4). A click every 150 ms on a harmless spot of the menu,
 * from the page load on. Per visit:
 * - boot: navigation to the first drawn menu frame (the loading screen fades),
 * - live: the first frame after which no frame gap is over 100 ms (the backdrop turns smoothly),
 * - click: the first click after which every click reaches the screen (next frame) in < 100 ms,
 * - worst gap and blocked ms (sum of frame gaps over 50 ms) after boot, longest main-thread task.
 * `-- --set=k=v;k2=v2` stores choices first (`--query=` adds to the URL).
 * `-- --nobuild` reuses `dist-perf/`; `-- --secs=12`; `HEADED=1` a visible window.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, preview } from 'vite';
import { chromium, type Page } from '@playwright/test';

const arg = (name: string): string | undefined =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const PORT = 4177;
const runs = Number(arg('runs') ?? 3);
const secs = Number(arg('secs') ?? 12);
const rates = (arg('rate') ?? '1,4').split(',').map(Number);
const query = arg('query') ?? '';
let base = arg('url') ?? `http://localhost:${PORT}/`;
// `--set=kickflip.menuMode=brawl;kickflip.settings.v1={"quality":"ultra"}`: stored choices
// of a player who has played before (written before every load).
const preset = (arg('set') ?? '')
  .split(';')
  .filter(Boolean)
  .map((kv) => [kv.slice(0, kv.indexOf('=')), kv.slice(kv.indexOf('=') + 1)]);

// Strings, not functions: tsx would wrap a function in helpers the page lacks.
const OBSERVE = `
  window.__mf = { frames: [], long: [], clicks: [] };
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) window.__mf.long.push([e.startTime, e.duration]);
  }).observe({ type: 'longtask', buffered: true });
  const frame = (t) => { window.__mf.frames.push(performance.now()); requestAnimationFrame(frame); };
  requestAnimationFrame(frame);
  // A click reaches the screen with the next frame after its handler ran.
  window.addEventListener('pointerdown', (e) => {
    const sent = e.timeStamp;
    requestAnimationFrame(() => window.__mf.clicks.push([sent, performance.now()]));
  }, { capture: true });
`;

interface Mf {
  frames: number[];
  long: [number, number][];
  clicks: [number, number][];
  boot: number;
}

interface Visit {
  boot: number;
  live: number;
  click: number;
  worstGap: number;
  blocked: number;
  longest: number;
  longSum: number;
}

let server: Awaited<ReturnType<typeof preview>> | null = null;
if (!arg('url')) {
  if (!process.argv.includes('--nobuild')) {
    await build({ logLevel: 'warn', build: { outDir: 'dist-perf', emptyOutDir: true } });
  }
  server = await preview({
    build: { outDir: 'dist-perf' },
    preview: { port: PORT, strictPort: true },
  });
} else base = arg('url') as string;

const url = `${base}${query ? `?${query}` : ''}`;
const all: Record<string, Visit[]> = {};
try {
  for (const rate of rates) {
    const dir = mkdtempSync(join(tmpdir(), 'menufreeze-'));
    const context = await chromium.launchPersistentContext(dir, {
      channel: 'chrome',
      headless: !process.env.HEADED,
      viewport: { width: 1600, height: 900 },
      args: ['--enable-gpu', '--ignore-gpu-blocklist'],
    });
    await context.addInitScript(OBSERVE);
    if (preset.length) {
      await context.addInitScript(
        `for (const [k, v] of ${JSON.stringify(preset)}) localStorage.setItem(k, v);`,
      );
    }
    const page = context.pages()[0] ?? (await context.newPage());
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate });
    for (let i = 0; i <= runs; i++) {
      const visit = i === 0 ? 'first' : 'again';
      const v = await measure(page);
      (all[`${rate}x ${visit}`] ??= []).push(v);
      console.log(
        `${rate}x ${visit}: boot ${v.boot.toFixed(0)} | live ${v.live.toFixed(0)} | click ${v.click.toFixed(0)} | worst gap ${v.worstGap.toFixed(0)} | blocked ${v.blocked.toFixed(0)} | longest task ${v.longest.toFixed(0)} | tasks ${v.longSum.toFixed(0)} ms`,
      );
    }
    await context.close();
    rmSync(dir, { recursive: true, force: true });
  }
} finally {
  await server?.close();
}

console.log('\nmedian per row (ms from navigation; gaps and tasks after boot):');
const med = (a: number[]): number => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? 0;
for (const [name, vs] of Object.entries(all)) {
  const m = (k: keyof Visit): string => med(vs.map((v) => v[k])).toFixed(0);
  console.log(
    `${name.padEnd(9)} n=${vs.length} boot ${m('boot')} live ${m('live')} click ${m('click')} worst ${m('worstGap')} blocked ${m('blocked')} longest ${m('longest')} tasks ${m('longSum')}`,
  );
}

async function measure(page: Page): Promise<Visit> {
  await page.goto(url, { waitUntil: 'commit' });
  const end = Date.now() + secs * 1000;
  // Clicks on the brand in the top bar: a real click that changes nothing.
  while (Date.now() < end) {
    await page.mouse.click(60, 30).catch(() => undefined);
    await page.waitForTimeout(150);
  }
  const r = await page.evaluate<Mf>(`({ ...window.__mf,
    boot: performance.getEntriesByName('recoil-first-frame')[0]?.startTime ?? -1 })`);
  const boot = r.boot;
  const frames = r.frames.filter((t) => t >= boot);
  let live = boot;
  let worstGap = 0;
  let blocked = 0;
  for (let k = 1; k < frames.length; k++) {
    const gap = (frames[k] as number) - (frames[k - 1] as number);
    worstGap = Math.max(worstGap, gap);
    if (gap > 50) blocked += gap;
    if (gap > 100) live = frames[k] as number;
  }
  let click = 0;
  for (const [sent, shown] of r.clicks) if (shown - sent >= 100) click = shown;
  const after = r.long.filter(([t]) => t + 1 >= boot - 50);
  return {
    boot,
    live,
    click: Math.max(click, boot),
    worstGap,
    blocked,
    longest: Math.max(0, ...after.map(([, d]) => d)),
    longSum: after.reduce((s, [, d]) => s + d, 0),
  };
}
