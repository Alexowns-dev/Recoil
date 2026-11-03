/**
 * Menu jank (v3 M30 playtest: the turning menu arena stutters once or twice after start):
 * long tasks (> 50 ms) and frame gaps (> 50 ms) in the first seconds after the menu shows,
 * on a first visit (empty browser storage) and a later one. Needs a running server:
 * `npm run menujank -- http://localhost:5173` (default: the Vite preview). `GPU=1` uses the
 * machine's GPU instead of SwiftShader (closer to a player's PC), `HEADED=1` a visible window,
 * `SWITCH=tdm` switches the mode 1 s after the start.
 */
import { chromium } from '@playwright/test';

const base = process.argv[2] ?? 'http://localhost:4173';
const SECONDS = Number(process.env.SECONDS ?? 8);

// Strings, not functions: tsx would wrap a function in helpers the page lacks.
const OBSERVE = `
  window.__gapMs = ${Number(process.env.GAP ?? 50)};
  window.__jank = { long: [], gaps: [], frames: 0, worst: 0 };
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) window.__jank.long.push([Math.round(e.startTime), Math.round(e.duration)]);
  }).observe({ type: 'longtask', buffered: true });
  let last = 0;
  const frame = (t) => {
    window.__jank.frames++;
    if (last) window.__jank.worst = Math.max(window.__jank.worst, Math.round(t - last));
    if (last && t - last > (window.__gapMs ?? 50)) window.__jank.gaps.push([Math.round(last), Math.round(t - last)]);
    last = t;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
`;
const FIRST_FRAME = `new Promise((resolve) => {
  const poll = () => {
    const mark = performance.getEntriesByName('recoil-first-frame')[0];
    if (mark) resolve(Math.round(mark.startTime));
    else setTimeout(poll, 20);
  };
  poll();
})`;

const browser = await chromium.launch({
  // HEADED=1: a visible window (headless hides some of the GPU's stalls).
  headless: !process.env.HEADED,
  args: process.env.GPU
    ? ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11']
    : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const context = await browser.newContext({ viewport: { width: 1600, height: 900 } });
const page = await context.newPage();
await page.addInitScript(OBSERVE);
const gpu = { done: false };
for (const visit of ['first visit', 'later visit']) {
  await page.goto(`${base}/`);
  const first = await page.evaluate<number>(FIRST_FRAME);
  if (!gpu.done) {
    gpu.done = true;
    console.log(
      'GPU:',
      await page.evaluate<string>(`(() => {
        const gl = document.createElement('canvas').getContext('webgl2');
        const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
        return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '?';
      })()`),
    );
  }
  if (process.env.SWITCH) {
    // A mode switch soon after the start (`SWITCH=tdm`, `brawl`, ...), as a player does it.
    await page.waitForTimeout(1000);
    await page.click('[data-click="pick-mode"]');
    await page.waitForTimeout(600);
    await page.click(`[data-mode="${process.env.SWITCH}"]`);
    const at = await page.evaluate<number>(`Math.round(performance.now() - ${first})`);
    console.log(`  switched to ${process.env.SWITCH} at ${(at / 1000).toFixed(1)}s`);
    await page.waitForTimeout(SECONDS * 1000 - 1600);
  } else await page.waitForTimeout(SECONDS * 1000);
  const jank = await page.evaluate<{
    long: [number, number][];
    gaps: [number, number][];
    frames: number;
    worst: number;
  }>(`window.__jank`);
  const thumbs = await page.evaluate<number>(
    `document.querySelectorAll('.arena-cards img:not(.loading)').length`,
  );
  // Only what happens after the menu's first frame (the boot itself is the load time).
  const after = (list: [number, number][]): string =>
    list
      .filter(([at]) => at >= first - 200)
      .map(([at, ms]) => `${((at - first) / 1000).toFixed(1)}s:${ms}ms`)
      .join(' ') || 'none';
  console.log(
    `${visit}: first frame at ${first} ms, ${jank.frames} frames, worst gap ${jank.worst} ms, ${thumbs} map pictures`,
  );
  const steps = await page.evaluate<string>(
    `performance.getEntriesByType('measure').filter((m) => m.name.startsWith('menu-'))
      .map((m) => ((m.startTime - ${first}) / 1000).toFixed(1) + 's ' + m.name + ' ' + Math.round(m.duration) + 'ms').join(', ')`,
  );
  console.log(`  warm-up steps: ${steps || 'none'}`);
  console.log(`  long tasks > 50 ms: ${after(jank.long)}`);
  console.log(`  frame gaps > ${process.env.GAP ?? 50} ms: ${after(jank.gaps)}`);
}
await browser.close();
