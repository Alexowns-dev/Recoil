/**
 * `npm run gpuperf`: the built game in Chrome on this machine's real GPU (v4 M33). Builds a
 * production bundle with the test hook (`--mode test`, into `dist-perf/`) and serves it. Per
 * scenario: ms to the first
 * frame on the first visit and again, JS heap after a GC, frame times over a few seconds of
 * live play and draw calls. `-- --island` also tours the Battle Royale island: draw calls per
 * place and screenshots to `artifacts/royale-<place>.png`. Headless Chrome caps frames at
 * 200 FPS (5.0 ms): times at the cap mean "faster than measurable".
 */
import { build, preview } from 'vite';
import { chromium, type Page } from '@playwright/test';

const PORT = 4174;
const base = `http://localhost:${PORT}/`;
const island = process.argv.includes('--island');
// `-- --next`: the new graphics (`gfx=next`, graphics modernization) instead of the classic look.
const gfx = process.argv.includes('--next') ? 'next' : 'classic';
const SCENARIOS = [
  'level=freighter&mode=tdm&bot=hard',
  'level=skyline-hotel&mode=brawl&bot=hard',
  'level=royale',
  'level=royale&mode=brawl&bot=hard&bots=30',
];
/** Place tours on the island: name, feet position, yaw, pitch. */
const TOUR: readonly [string, number, number, number, number, number][] = [
  ['town', 8, 0, 48, 0.3, 0.02],
  ['town-high', 0, 45, 115, 0, -0.4],
  ['port', 262, 3, 30, -1.5, -0.05],
  ['mesa', -92, 0, -40, 0, 0.12],
  ['castle', -196, 0, -118, 0, 0.1],
  ['northwatch', 30, 0, -225, 0.2, 0.1],
  ['resort', -205, 0, 10, 1.0, 0.05],
  ['bazaar', -128, 0, 168, 1.57, 0.05],
  ['pyramid', -222, 0, 268, 0, 0.25],
  ['ironworks', 186, 0, -100, 0.3, 0.15],
  ['skyfield', 216, 0, 150, 0.6, 0.05],
  ['roost', -150, 0, 92, 0, 0.3],
  ['lighthouse', 20, 0, 250, -0.6, 0.45],
  ['farm', 12, 0, 256, 0, 0.1],
  // The cover over the open land and the four small places (2026-11-13).
  ['shepherds', -196, 0, -60, 0, 0.05],
  ['wreck', 172, 0, 226, -1.57, 0.05],
  ['caravan', -82, 0, 248, 3.14, 0.05],
  ['frostcamp', 92, 0, -188, 0, 0.05],
  ['meadow', -150, 0, -20, 0.6, 0.02],
  ['snowfield', 40, 0, -160, 0.4, 0.02],
  ['dunes', -150, 0, 300, 0.9, 0.02],
];

// Strings, not functions: tsx would wrap a function in helpers the page lacks.
const FIRST_FRAME = `new Promise((resolve) => {
  const poll = () => {
    const mark = performance.getEntriesByName('recoil-first-frame')[0];
    if (mark) resolve(mark.startTime);
    else setTimeout(poll, 20);
  };
  poll();
})`;
const FRAMES = `(async () => {
  const hook = window.__kickflip;
  hook.holdInput({});
  const times = [];
  let last = performance.now();
  const end = last + 6000;
  while (performance.now() < end) {
    await new Promise((r) => requestAnimationFrame(r));
    const now = performance.now();
    times.push(now - last);
    last = now;
  }
  times.sort((a, b) => a - b);
  return {
    med: times[Math.floor(times.length / 2)],
    p99: times[Math.floor(times.length * 0.99)],
    worst: times[times.length - 1],
    over20: times.filter((t) => t > 20).length,
    drawCalls: hook.drawCalls,
  };
})()`;
const HEAP = `(() => { window.gc?.(); return performance.memory.usedJSHeapSize / 1048576; })()`;

// In-process build and server: nothing is left running when the tool ends.
await build({ mode: 'test', logLevel: 'warn', build: { outDir: 'dist-perf', emptyOutDir: true } });
const server = await preview({
  build: { outDir: 'dist-perf' },
  preview: { port: PORT, strictPort: true },
});
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: [
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    '--enable-precise-memory-info',
    '--js-flags=--expose-gc',
  ],
});
try {
  console.log(
    'scenario                                   first  again  heap MB  frame med/p99/worst ms  >20ms  draws',
  );
  for (const s of SCENARIOS) {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
    const url = `${base}?${s}&quality=high&flow=0&gfx=${gfx}`;
    await page.goto(url);
    const first = await page.evaluate<number>(FIRST_FRAME);
    await page.waitForTimeout(1500);
    await page.goto(url);
    const again = await page.evaluate<number>(FIRST_FRAME);
    await page.waitForTimeout(2000);
    await page.evaluate(`document.querySelector('.pause-overlay')?.remove()`);
    const heap = await page.evaluate<number>(HEAP);
    const f = await page.evaluate<{
      med: number;
      p99: number;
      worst: number;
      over20: number;
      drawCalls: number;
    }>(FRAMES);
    console.log(
      [
        s.padEnd(42),
        first.toFixed(0).padStart(5),
        again.toFixed(0).padStart(6),
        heap.toFixed(0).padStart(8),
        `${f.med.toFixed(1)}/${f.p99.toFixed(1)}/${f.worst.toFixed(1)}`.padStart(23),
        String(f.over20).padStart(6),
        String(f.drawCalls).padStart(6),
      ].join(' '),
    );
    if (island && s === 'level=royale') await tour(page);
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}

async function tour(page: Page): Promise<void> {
  for (const [name, x, y, z, yaw, pitch] of TOUR) {
    const draws = await page.evaluate<number>(`(() => {
      const hook = window.__kickflip;
      hook.setManual(true);
      hook.setPlayer({ pos: { x: ${x}, y: ${y + 0.05}, z: ${z} }, vel: { x: 0, y: 0, z: 0 } });
      hook.setLook(${yaw}, ${pitch});
      // The step's input sets the look too (an empty one faced every stop north).
      hook.step({ yaw: ${yaw}, pitch: ${pitch} }, 1);
      hook.sampleDistinctColors();
      return hook.drawCalls;
    })()`);
    await page.screenshot({ path: `artifacts/royale-${name}.png` });
    console.log(`  ${name.padEnd(12)} draw calls ${draws}`);
  }
}
