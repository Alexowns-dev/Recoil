/**
 * `npx tsx tools/officeperf.ts`: the built game in Chrome as on a weak office PC. Per scenario
 * and CPU slowdown (CDP `Emulation.setCPUThrottlingRate`, 1x and 4x by default) in a small
 * window: main-thread ms of each frame callback (median, p95, p99, worst), GPU ms per frame,
 * frame intervals and long frames (> 20 / > 33 ms), draw calls and JS heap growth.
 * `-- --profile` adds a CPU profile per run and prints the functions with the most self time.
 * `-- --views`: fixed camera views on the island instead (GPU and CPU per frame, no match noise).
 * `-- --nominify` keeps names readable. `-- --nobuild` reuses `dist-perf/`; `-- --runs=3` repeats; `-- --rate=1,6`; `-- --secs=8`;
 * `-- --only=royale` filters scenarios; `-- --shots` writes screenshots to `artifacts/office-*.png`.
 * Headless Chrome caps frames at 200 FPS, so the frame callback's own time is the number to
 * compare, not the interval (until throttled).
 */
import { build, preview } from 'vite';
import { chromium, type CDPSession, type Page } from '@playwright/test';
import { GPU_PROBE } from './gpuProbe';

const PORT = 4176;
const base = `http://localhost:${PORT}/`;
const arg = (name: string): string | undefined =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const profile = process.argv.includes('--profile');
const shots = process.argv.includes('--shots');
const trace = process.argv.includes('--trace');
const alloc = process.argv.includes('--alloc');
const runs = Number(arg('runs') ?? 1);
const secs = Number(arg('secs') ?? 8);
const rates = (arg('rate') ?? '1,4').split(',').map(Number);
const only = arg('only');
const quality = arg('quality') ?? 'medium';
const SCENARIOS = [
  'level=duel-1&mode=duel&bot=hard',
  'level=foundry&mode=brawl&bot=hard',
  'level=royale&mode=brawl&bot=hard&bots=30',
].filter((s) => !only || s.includes(only));

const COLLECT = (ms: number): string => `(async () => {
  const hook = window.__kickflip;
  hook.holdInput({});
  window.__cpuMs.length = 0;
  window.__gpuMs.length = 0;
  const gaps = [];
  let last = performance.now();
  const end = last + ${ms};
  while (performance.now() < end) {
    await new Promise((r) => requestAnimationFrame(r));
    const now = performance.now();
    gaps.push(now - last);
    last = now;
  }
  return { gaps, cpu: window.__cpuMs.slice(), gpu: window.__gpuMs.slice(), draws: hook.drawCalls };
})()`;

interface Row {
  cpu: number[];
  gaps: number[];
  gpu: number[];
  draws: number;
  heapMb: number;
}

const q = (a: number[], f: number): number => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? (s[Math.min(s.length - 1, Math.floor(s.length * f))] ?? 0) : 0;
};

async function runOne(page: Page, cdp: CDPSession, url: string, rate: number): Promise<Row> {
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await page.goto(url);
  await page.waitForFunction('window.__kickflip && window.__kickflip.frame > 30', null, {
    timeout: 120000,
  });
  await page.evaluate(`document.querySelector('.pause-overlay')?.remove()`);
  await page.waitForTimeout(2500);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  await page.waitForTimeout(1000);
  const heap0 = (await cdp.send('Runtime.getHeapUsage')).usedSize;
  if (profile) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
    await cdp.send('Profiler.start');
  }
  if (alloc) {
    await cdp.send('HeapProfiler.enable');
    await cdp.send('HeapProfiler.startSampling', {
      samplingInterval: 4096,
      includeObjectsCollectedByMajorGC: true,
      includeObjectsCollectedByMinorGC: true,
    });
  }
  if (trace) await page.context().browser()?.startTracing(page, { categories: TRACE_CATS });
  const r = await page.evaluate<{ gaps: number[]; cpu: number[]; gpu: number[]; draws: number }>(
    COLLECT(secs * 1000),
  );
  if (trace) {
    const buf = await page.context().browser()?.stopTracing();
    if (buf) printTrace(JSON.parse(buf.toString()) as { traceEvents: TraceEvent[] }, r.gaps.length);
  }
  if (profile) {
    const { profile: p } = await cdp.send('Profiler.stop');
    printProfile(p as unknown as CpuProfile);
  }
  if (alloc) {
    const { profile: hp } = await cdp.send('HeapProfiler.stopSampling');
    printAlloc(hp as unknown as AllocNode, secs);
  }
  const heap1 = (await cdp.send('Runtime.getHeapUsage')).usedSize;
  if (shots) {
    const name = url.replace(/.*level=([^&]+).*mode=([^&]+).*/, '$1-$2');
    await page.screenshot({ path: `artifacts/office-${name}.png` });
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  return { ...r, heapMb: (heap1 - heap0) / 1048576 };
}

const TRACE_CATS = ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'v8', 'blink'];
interface TraceEvent {
  name: string;
  ph: string;
  dur?: number;
  ts: number;
  tid: number;
  pid: number;
  args?: { name?: string };
}

/** Main-thread time per event kind (complete events, nested ones counted too), per frame. */
function printTrace(t: { traceEvents: TraceEvent[] }, frames: number): void {
  const ev = t.traceEvents;
  const main = ev.find((e) => e.name === 'thread_name' && e.args?.name === 'CrRendererMain');
  if (!main) return;
  const sum = new Map<string, number>();
  for (const e of ev) {
    if (e.tid !== main.tid || e.pid !== main.pid || e.ph !== 'X' || !e.dur) continue;
    sum.set(e.name, (sum.get(e.name) ?? 0) + e.dur);
  }
  const top = [...sum.entries()].sort((a, b) => b[1] - a[1]).slice(0, 22);
  console.log('   trace, main thread ms per frame:');
  for (const [k, us] of top)
    console.log(`    ${(us / 1000 / frames).toFixed(3).padStart(7)}  ${k}`);
  // Long main-thread events and what ran inside them (nested events of 3 ms and more).
  const mainEv = ev
    .filter((e) => e.tid === main.tid && e.pid === main.pid && e.ph === 'X' && e.dur)
    .sort((a, b) => a.ts - b.ts);
  const long = mainEv.filter((e) => (e.dur ?? 0) > 30000 && e.name === 'RunTask');
  for (const l of long.slice(0, 10)) {
    const end = l.ts + (l.dur ?? 0);
    const inner = mainEv
      .filter((e) => e !== l && e.ts >= l.ts && e.ts < end && (e.dur ?? 0) >= 3000)
      .map((e) => `${e.name} ${((e.dur ?? 0) / 1000).toFixed(1)}`);
    console.log(`   long task ${((l.dur ?? 0) / 1000).toFixed(1)} ms: ${inner.join(' | ')}`);
  }
}

interface AllocNode {
  head?: AllocNode;
  callFrame: { functionName: string; url: string; lineNumber: number };
  selfSize: number;
  children: AllocNode[];
}

/** Sampled allocations (still alive or not) per allocating function, KB per second. */
function printAlloc(p: AllocNode, s: number): void {
  const by = new Map<string, number>();
  const walk = (n: AllocNode, stack: string): void => {
    const cf = n.callFrame;
    const here = `${cf.functionName || '(anon)'} ${cf.url.split('/').pop() ?? ''}:${cf.lineNumber + 1}`;
    if (n.selfSize)
      by.set(`${here} <- ${stack}`, (by.get(`${here} <- ${stack}`) ?? 0) + n.selfSize);
    for (const c of n.children) walk(c, here);
  };
  walk(p.head ?? p, '');
  console.log('   allocations KB/s (function <- caller):');
  for (const [k, b] of [...by.entries()].sort((a, c) => c[1] - a[1]).slice(0, 25)) {
    console.log(`    ${(b / 1024 / s).toFixed(1).padStart(7)}  ${k}`);
  }
}

interface CpuProfile {
  nodes: {
    id: number;
    callFrame: { functionName: string; url: string; lineNumber: number };
    children?: number[];
  }[];
  samples: number[];
  timeDeltas: number[];
}

function printProfile(p: CpuProfile): void {
  const byId = new Map(p.nodes.map((n) => [n.id, n]));
  const self = new Map<string, number>();
  let total = 0;
  p.samples.forEach((id, i) => {
    const n = byId.get(id);
    const dt = p.timeDeltas[i] ?? 0;
    if (!n) return;
    const cf = n.callFrame;
    const file = cf.url.split('/').pop() ?? '';
    const key = `${cf.functionName || '(anon)'} ${file}:${cf.lineNumber + 1}`;
    self.set(key, (self.get(key) ?? 0) + dt);
    total += dt;
  });
  const top = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25);
  console.log('   self:');
  for (const [k, us] of top) {
    console.log(`    ${((us / total) * 100).toFixed(1).padStart(5)} %  ${k}`);
  }
  // Inclusive time per function (a function on the stack twice counts once).
  const nodeSelf = new Map<number, number>();
  p.samples.forEach((id, i) => nodeSelf.set(id, (nodeSelf.get(id) ?? 0) + (p.timeDeltas[i] ?? 0)));
  const parent = new Map<number, number>();
  for (const n of p.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const keyOf = (id: number): string => {
    const cf = (byId.get(id) as CpuProfile['nodes'][number]).callFrame;
    return `${cf.functionName || '(anon)'} ${cf.url.split('/').pop() ?? ''}:${cf.lineNumber + 1}`;
  };
  const incl = new Map<string, number>();
  for (const [id, us] of nodeSelf) {
    const seen = new Set<string>();
    for (let cur: number | undefined = id; cur !== undefined; cur = parent.get(cur)) {
      const k = keyOf(cur);
      if (seen.has(k)) continue;
      seen.add(k);
      incl.set(k, (incl.get(k) ?? 0) + us);
    }
  }
  // Long busy stretches (no idle sample between): what ran in each.
  const idle = new Set(
    p.nodes.filter((n) => n.callFrame.functionName === '(idle)').map((n) => n.id),
  );
  let run: number[] = [];
  let runUs = 0;
  let shown = 0;
  const flush = (): void => {
    if (runUs >= 25000 && shown < 8) {
      shown++;
      const m = new Map<string, number>();
      for (const i of run) {
        const seen = new Set<string>();
        for (let cur: number | undefined = p.samples[i]; cur !== undefined; cur = parent.get(cur)) {
          const k = keyOf(cur);
          if (seen.has(k)) continue;
          seen.add(k);
          m.set(k, (m.get(k) ?? 0) + (p.timeDeltas[i] ?? 0));
        }
      }
      const list = [...m.entries()]
        .filter(([k]) => k.includes('.js') || k.startsWith('(garbage'))
        .sort((a, b) => b[1] - a[1])
        .slice(0, 14)
        .map(([k, us]) => `${(us / 1000).toFixed(0)}ms ${k}`);
      console.log(`   spike ${(runUs / 1000).toFixed(0)} ms: ${list.join(' | ')}`);
    }
    run = [];
    runUs = 0;
  };
  p.samples.forEach((id, i) => {
    if (idle.has(id)) flush();
    else {
      run.push(i);
      runUs += p.timeDeltas[i] ?? 0;
    }
  });
  flush();
  console.log('   inclusive:');
  const topIncl = [...incl.entries()]
    .filter(([k]) => !k.startsWith('(') && k.includes('.js'))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 45);
  for (const [k, us] of topIncl) {
    console.log(`    ${((us / total) * 100).toFixed(1).padStart(5)} %  ${k}`);
  }
}

if (!process.argv.includes('--nobuild')) {
  // `--nominify`: readable function names in the profile.
  const minify = !process.argv.includes('--nominify');
  await build({
    mode: 'test',
    logLevel: 'warn',
    build: { outDir: 'dist-perf', emptyOutDir: true, minify },
  });
}
const server = await preview({
  build: { outDir: 'dist-perf' },
  preview: { port: PORT, strictPort: true },
});
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--enable-precise-memory-info'],
});
/** Fixed views (manual mode, sim stopped): name, feet x/y/z, yaw, pitch. */
const VIEWS: readonly [string, string, number, number, number, number, number][] = [
  ['town', 'royale', 8, 0, 48, 0.3, 0.02],
  ['port', 'royale', 262, 3, 30, -1.5, -0.05],
  ['castle', 'royale', -196, 0, -118, 0, 0.1],
  ['meadow', 'royale', -150, 0, -20, 0.6, 0.02],
];
async function views(): Promise<void> {
  console.log('view       rate  cpu med/p95 ms  gpu med/p95 ms  gap med/p95 ms  draws');
  for (const rate of rates) {
    for (let i = 0; i < runs; i++) {
      // `--big`: 4K, so the GPU sets the pace (frame intervals show its time).
      const big = process.argv.includes('--big');
      const page = await browser.newPage({
        viewport: big ? { width: 3840, height: 2160 } : { width: 1280, height: 720 },
      });
      await page.addInitScript(GPU_PROBE);
      const cdp = await page.context().newCDPSession(page);
      // `--viewurl=<query>` swaps the scene (`level=royale` alone: no bots, same picture each run).
      const scene = arg('viewurl') ?? 'level=royale&mode=brawl&bot=hard&bots=30';
      await page.goto(`${base}?${scene}&quality=${quality}&flow=0&gfx=next`);
      await page.waitForFunction('window.__kickflip && window.__kickflip.frame > 30', null, {
        timeout: 120000,
      });
      await page.evaluate(`document.querySelector('.pause-overlay')?.remove()`);
      await page.waitForTimeout(2000);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate });
      for (const [name, , x, y, z, yaw, pitch] of VIEWS) {
        const r = await page.evaluate<{
          cpu: number[];
          gpu: number[];
          gaps: number[];
          draws: number;
        }>(`(async () => {
          const hook = window.__kickflip;
          hook.setManual(true);
          hook.setPlayer({ pos: { x: ${x}, y: ${y + 0.05}, z: ${z} }, vel: { x: 0, y: 0, z: 0 } });
          hook.setLook(${yaw}, ${pitch});
          hook.step({ yaw: ${yaw}, pitch: ${pitch} }, 1);
          for (let i = 0; i < 30; i++) await new Promise((r) => requestAnimationFrame(r));
          window.__cpuMs.length = 0;
          window.__gpuMs.length = 0;
          const gaps = [];
          let last = performance.now();
          for (let i = 0; i < 240; i++) {
            await new Promise((r) => requestAnimationFrame(r));
            const now = performance.now();
            gaps.push(now - last);
            last = now;
          }
          return { cpu: window.__cpuMs.slice(), gpu: window.__gpuMs.slice(), gaps, draws: hook.drawCalls };
        })()`);
        if (shots && rate === rates[0] && i === 0) {
          await page.screenshot({ path: `artifacts/office-view-${name}.png` });
        }
        console.log(
          [
            name.padEnd(10),
            `${rate}x`.padStart(4),
            `${q(r.cpu, 0.5).toFixed(2)}/${q(r.cpu, 0.95).toFixed(2)}`.padStart(15),
            `${q(r.gpu, 0.5).toFixed(2)}/${q(r.gpu, 0.95).toFixed(2)}`.padStart(15),
            `${q(r.gaps, 0.5).toFixed(2)}/${q(r.gaps, 0.95).toFixed(2)}`.padStart(15),
            String(r.draws).padStart(6),
          ].join(' '),
        );
      }
      await page.close();
    }
  }
}

try {
  if (process.argv.includes('--views')) {
    await views();
    SCENARIOS.length = 0;
  }
  console.log(
    'scenario                                  rate  cpu med/p95/p99/max ms   gpu med/p95  gap med/p95/p99  >20  >33  draws  heap+MB',
  );
  for (const s of SCENARIOS) {
    for (const rate of rates) {
      for (let i = 0; i < runs; i++) {
        const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
        await page.addInitScript(GPU_PROBE);
        const cdp = await page.context().newCDPSession(page);
        const url = `${base}?${s}&quality=${quality}&flow=0&gfx=next`;
        const r = await runOne(page, cdp, url, rate);
        console.log(
          [
            s.padEnd(42),
            `${rate}x`.padStart(4),
            [q(r.cpu, 0.5), q(r.cpu, 0.95), q(r.cpu, 0.99), q(r.cpu, 1)]
              .map((v) => v.toFixed(2))
              .join('/')
              .padStart(24),
            [q(r.gpu, 0.5), q(r.gpu, 0.95)]
              .map((v) => v.toFixed(2))
              .join('/')
              .padStart(12),
            [q(r.gaps, 0.5), q(r.gaps, 0.95), q(r.gaps, 0.99)]
              .map((v) => v.toFixed(1))
              .join('/')
              .padStart(16),
            String(r.gaps.filter((g) => g > 20).length).padStart(4),
            String(r.gaps.filter((g) => g > 33).length).padStart(4),
            String(r.draws).padStart(6),
            r.heapMb.toFixed(1).padStart(8),
          ].join(' '),
        );
        await page.close();
      }
    }
  }
} finally {
  await browser.close();
  await server.close();
}
