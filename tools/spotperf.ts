/**
 * `npx tsx tools/spotperf.ts` (dev server running): GPU time per frame and draw calls at
 * fixed spots (the player placed there, looking a given way), classic look against
 * `gfx=next`, on this machine's GPU at Full HD, while the view turns twice: GPU time,
 * CPU time per frame (the first turn shows one-time costs such as shader compiles). `GFX_QUALITY=ultra` picks the preset
 * (default high). For finding what a view costs, e.g. the Battle Royale sky island.
 */
import { build, preview } from 'vite';
import { chromium } from '@playwright/test';
import { GPU_PROBE } from './gpuProbe';

/** Name, URL query, feet position, yaw, pitch. */
const SPOTS: readonly [string, string, number, number, number, number, number][] = [
  ['sky-start', 'level=royale&mode=royale&bot=hard', 0, 221, 12, 0, -0.25],
  ['sky-island', 'level=royale&mode=brawl&bot=hard&bots=30', 0, 221, 8, 0, -0.35],
  ['sky-island-edge', 'level=royale&mode=brawl&bot=hard&bots=30', 0, 221, 4, 0, -0.6],
  ['town', 'level=royale&mode=brawl&bot=hard&bots=30', 8, 0, 48, 0.3, 0.02],
  ['town-high', 'level=royale&mode=brawl&bot=hard&bots=30', 0, 45, 115, 0, -0.4],
  ['pyramid', 'level=royale&mode=brawl&bot=hard&bots=30', -222, 0, 268, 0, 0.25],
  ['farm', 'level=royale&mode=brawl&bot=hard&bots=30', 12, 0, 256, 0, 0.1],
  ['hotel', 'level=skyline-hotel&mode=brawl&bot=hard', 0, 0, 12, 0.5, -0.1],
];
const QUALITY = process.env.GFX_QUALITY ?? 'high';
// `-- --prod`: a production build (test hook included) instead of the dev server, where three
// checks every shader's compile status (that waits on the GPU and shows up as spikes).
const prod = process.argv.includes('--prod');
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
let server: Awaited<ReturnType<typeof preview>> | null = null;
if (prod) {
  await build({
    mode: 'test',
    logLevel: 'warn',
    build: { outDir: 'dist-perf', emptyOutDir: true },
  });
  server = await preview({
    build: { outDir: 'dist-perf' },
    preview: { port: 4176, strictPort: true },
  });
}
const base = prod ? 'http://localhost:4176/' : 'http://localhost:5173/';

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: [
    '--enable-gpu',
    '--ignore-gpu-blocklist',
    '--disable-gpu-vsync',
    '--disable-frame-rate-limit',
  ],
});
try {
  console.log(
    `spot (${QUALITY})       gfx       GPU med/p99  CPU med/max  1st turn max(>16ms)  draws`,
  );
  for (const [name, query, x, y, z, yaw, pitch] of SPOTS) {
    if (only.length > 0 && !only.includes(name)) continue;
    for (const gfx of ['classic', 'next']) {
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      await page.addInitScript(GPU_PROBE);
      await page.goto(`${base}?test=1&${query}&quality=${QUALITY}&gfx=${gfx}`);
      await page.waitForFunction('(window.__kickflip?.frame ?? 0) > 5', null, { timeout: 120000 });
      // Freeze the match at the spot and keep the frames coming.
      await page.evaluate(`(() => {
        const h = window.__kickflip;
        h.setManual(true);
        h.setPlayer({ pos: { x: ${x}, y: ${y}, z: ${z} }, vel: { x: 0, y: 0, z: 0 } });
        h.step({ yaw: ${yaw}, pitch: ${pitch} }, 1);
      })()`);
      await page.waitForTimeout(1500);
      // Two full turns (2 s each): the first reveals everything once (shader compiles,
      // uploads), the second shows the steady cost.
      const turn = `new Promise((done) => {
        const h = window.__kickflip;
        const t0 = performance.now();
        const id = setInterval(() => {
          const k = (performance.now() - t0) / 2000;
          h.step({ yaw: ${yaw} + k * Math.PI * 2, pitch: ${pitch} }, 1);
          if (k >= 1) { clearInterval(id); done(); }
        }, 16);
      })`;
      await page.evaluate('window.__gpuMs.length = 0; window.__cpuMs.length = 0');
      await page.evaluate(turn);
      const cold = await page.evaluate<number[]>('window.__cpuMs.slice()');
      await page.evaluate('window.__gpuMs.length = 0; window.__cpuMs.length = 0');
      await page.evaluate(turn);
      const r = await page.evaluate<{ ms: number[]; cpu: number[]; draws: number }>(
        `({ ms: window.__gpuMs.slice().sort((a, b) => a - b), cpu: window.__cpuMs.slice().sort((a, b) => a - b), draws: window.__kickflip.drawCalls })`,
      );
      const cpuMed = r.cpu[Math.floor(r.cpu.length / 2)] ?? 0;
      const cpuMax = r.cpu[r.cpu.length - 1] ?? 0;
      const coldMax = Math.max(0, ...cold);
      const coldSlow = cold.filter((v) => v > 16).length;
      const med = r.ms[Math.floor(r.ms.length / 2)] ?? 0;
      const p99 = r.ms[Math.floor(r.ms.length * 0.99)] ?? 0;
      console.log(
        [
          name.padEnd(18),
          gfx.padEnd(8),
          `${med.toFixed(2)}/${p99.toFixed(2)}`.padStart(12),
          `${cpuMed.toFixed(2)}/${cpuMax.toFixed(1)}`.padStart(12),
          `${coldMax.toFixed(1)} (${coldSlow})`.padStart(14),
          String(r.draws).padStart(6),
        ].join(' '),
      );
      await page.close();
    }
  }
} finally {
  await browser.close();
  await server?.close();
}
