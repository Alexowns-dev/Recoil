/**
 * `npx tsx tools/startperf.ts`: the stutter at the start of a match (playtest 2026-11-14:
 * "der anfangs Ruckler nervt"). The production build in Chrome on this machine's real GPU, as
 * a player starts it: per scenario a first visit (empty storage) and a repeat visit. From the
 * page load on it records every frame and every long task (> 50 ms main thread), clicks Fight
 * on the start card like a player and keeps watching for `SECONDS` (default 50: the Battle
 * Royale throws everyone off the sky island after 30 s, then the glide). Prints the load time
 * (navigation to the first frame), the worst frame and frames over 33 ms per window after the
 * first frame, the long tasks with their times, and the JS heap at the end.
 * `-- --nobuild` reuses `dist-perf/`; `HEADED=1` a visible window (headless caps at 200 FPS
 * and hides some GPU stalls); `ONLY=royale` runs the scenarios whose URL contains it;
 * `TRACE=1` writes a Chrome trace per run to `artifacts/startperf-<n>.json`; `PROFILE=1`
 * builds unminified and prints, per burst of main-thread work over 40 ms, the functions that
 * took the time (JS sampling profiler); `RATE=4` slows the CPU down 4x.
 */
import { writeFileSync } from 'node:fs';
import { build, preview } from 'vite';
import { chromium, type CDPSession, type Page } from '@playwright/test';

const PORT = Number(process.env.PORT ?? 4175);
const base = `http://localhost:${PORT}/`;
const SECONDS = Number(process.env.SECONDS ?? 50);
const SCENARIOS = [
  'level=royale&mode=royale&bot=hard',
  'level=foundry&mode=brawl&bot=hard',
  'level=duel-1&bot=hard',
  '',
].filter((s) => !process.env.ONLY || (s || 'menu').includes(process.env.ONLY));

// Strings, not functions: tsx would wrap a function in helpers the page lacks.
const OBSERVE = `
  window.__start = { frames: [], long: [], events: [] };
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) window.__start.long.push([e.startTime, e.duration]);
  }).observe({ type: 'longtask', buffered: true });
  let last = 0;
  const frame = (t) => {
    if (last) window.__start.frames.push([last, t - last]);
    last = t;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
`;
const FIRST_FRAME = `new Promise((resolve) => {
  const poll = () => {
    const mark = performance.getEntriesByName('recoil-first-frame')[0];
    if (mark) resolve(mark.startTime);
    else setTimeout(poll, 20);
  };
  poll();
})`;

interface Result {
  frames: [number, number][];
  long: [number, number][];
  events: [string, number][];
}

const PROFILE = Boolean(process.env.PROFILE);
/** `RATE=4`: CPU slowed down 4x (CDP), like a weak PC. */
const RATE = Number(process.env.RATE ?? 1);
if (!process.argv.includes('--nobuild')) {
  await build({
    logLevel: 'warn',
    build: { outDir: 'dist-perf', emptyOutDir: true, minify: !PROFILE },
  });
}
const server = await preview({
  build: { outDir: 'dist-perf' },
  preview: { port: PORT, strictPort: true },
});
const browser = await chromium.launch({
  channel: 'chrome',
  headless: !process.env.HEADED,
  args: [
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    '--enable-precise-memory-info',
    '--js-flags=--expose-gc',
  ],
});
let traceNo = 0;
try {
  for (const s of SCENARIOS) {
    const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
    await context.addInitScript(OBSERVE);
    const page = await context.newPage();
    for (const visit of ['first', 'again']) {
      if (process.env.TRACE) await browser.startTracing(page, { screenshots: false });
      const cdp = PROFILE ? await startProfile(page) : null;
      if (RATE !== 1) {
        const t = await page.context().newCDPSession(page);
        await t.send('Emulation.setCPUThrottlingRate', { rate: RATE });
      }
      await page.goto(`${base}${s ? `?${s}` : ''}`);
      const first = await page.evaluate<number>(FIRST_FRAME);
      await play(page, first);
      const r = await page.evaluate<Result>(`window.__start`);
      const heap = await page.evaluate<number>(
        `(() => { window.gc?.(); return performance.memory.usedJSHeapSize / 1048576; })()`,
      );
      if (process.env.TRACE) {
        const buf = await browser.stopTracing();
        writeFileSync(`artifacts/startperf-${traceNo++}.json`, buf);
      }
      report(`${s || 'menu'} (${visit})`, first, r, heap);
      if (cdp) await printProfile(cdp);
    }
    await context.close();
  }
} finally {
  await browser.close();
  await server.close();
}

/** Plays the start like a player: reads the start card 2 s, Fight, then watches. */
async function play(page: Page, first: number): Promise<void> {
  const end = first + SECONDS * 1000;
  await page.waitForTimeout(2000);
  const go = page.locator('[data-flow="go"]');
  if (await go.count()) {
    await page.evaluate(`window.__start.events.push(['fight', performance.now()])`);
    await go
      .first()
      .click({ timeout: 2000 })
      .catch(() => page.keyboard.press('Enter'));
    // A duel asks for a gun first; Enter takes the offered one.
    await page.waitForTimeout(300);
    if (await go.count()) await page.keyboard.press('Enter').catch(() => undefined);
  }
  const now = await page.evaluate<number>(`performance.now()`);
  await page.waitForTimeout(Math.max(0, end - now));
}

function report(name: string, first: number, r: Result, heap: number): void {
  const rel = (t: number): string => `${((t - first) / 1000).toFixed(1)}s`;
  const after = r.frames.filter(([t]) => t >= first);
  const win = (a: number, b: number): string => {
    const f = after.filter(([t]) => t - first >= a * 1000 && t - first < b * 1000);
    const worst = Math.max(0, ...f.map(([, d]) => d));
    const over = f.filter(([, d]) => d > 33).length;
    // Over 50 ms: a stall, not a frame or two of a busy machine at 24 FPS (41.7 ms).
    const stalls = f.filter(([, d]) => d > 50).length;
    return `${a}-${b}s worst ${worst.toFixed(0)} ms, ${over} >33 ms, ${stalls} >50 ms`;
  };
  console.log(`\n${name}: first frame ${first.toFixed(0)} ms, heap ${heap.toFixed(0)} MB`);
  for (const [n, t] of r.events) console.log(`  ${n} at ${rel(t)}`);
  console.log(`  ${win(0, 10)} | ${win(10, 20)} | ${win(20, SECONDS)}`);
  const big = after.filter(([, d]) => d > 33).map(([t, d]) => `${rel(t)}:${d.toFixed(0)}`);
  console.log(`  frames >33 ms: ${big.join(' ') || 'none'}`);
  const long = r.long
    .filter(([t]) => t >= first - 3000)
    .map(([t, d]) => `${rel(t)}:${d.toFixed(0)}`);
  console.log(`  long tasks (from 3 s before the first frame): ${long.join(' ') || 'none'}`);
}

async function startProfile(page: Page): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 250 });
  await cdp.send('Profiler.start');
  return cdp;
}

interface ProfileNode {
  id: number;
  callFrame: { functionName: string; url: string; lineNumber: number };
  children?: number[];
}
interface Burst {
  start: number;
  end: number;
  samples: number[];
}

/** Bursts of work (no idle sample for 4 ms, over 40 ms long) and what took their time. */
async function printProfile(cdp: CDPSession): Promise<void> {
  const { profile } = (await cdp.send('Profiler.stop')) as unknown as {
    profile: { nodes: ProfileNode[]; samples: number[]; timeDeltas: number[] };
  };
  await cdp.detach();
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const parent = new Map<number, number>();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const label = (n: ProfileNode): string => {
    const f = n.callFrame;
    const file = f.url.split('/').pop()?.split('?')[0] ?? '';
    return `${f.functionName || '(anon)'} ${file}:${f.lineNumber + 1}`;
  };
  let t = 0;
  let burst: Burst | null = null;
  const bursts: Burst[] = [];
  profile.samples.forEach((id, i) => {
    t += profile.timeDeltas[i] ?? 0;
    if (byId.get(id)?.callFrame.functionName === '(idle)') return;
    if (!burst || t - burst.end > 4000) {
      if (burst) bursts.push(burst);
      burst = { start: t, end: t, samples: [] };
    }
    burst.end = t;
    burst.samples.push(id);
  });
  if (burst) bursts.push(burst);
  for (const b of bursts.filter((x) => x.end - x.start > 40000)) {
    const self = new Map<string, number>();
    const incl = new Map<string, number>();
    for (const id of b.samples) {
      const l0 = label(byId.get(id) as ProfileNode);
      self.set(l0, (self.get(l0) ?? 0) + 1);
      const seen = new Set<string>();
      for (let k: number | undefined = id; k !== undefined; k = parent.get(k)) {
        const l = label(byId.get(k) as ProfileNode);
        if (seen.has(l)) continue;
        seen.add(l);
        incl.set(l, (incl.get(l) ?? 0) + 1);
      }
    }
    const span = b.end - b.start;
    const ms = (c: number): string => ((c * span) / b.samples.length / 1000).toFixed(0);
    const top = (m: Map<string, number>, k: number): string =>
      [...m]
        .sort((x, y) => y[1] - x[1])
        .slice(0, k)
        .map(([l, c]) => `${ms(c)} ${l}`)
        .join(' | ');
    console.log(`  burst at ${(b.start / 1e6).toFixed(2)}s, ${(span / 1000).toFixed(0)} ms`);
    console.log(`    self: ${top(self, 8)}`);
    console.log(`    incl: ${top(incl, 16)}`);
  }
}
