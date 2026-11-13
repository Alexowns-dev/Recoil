/**
 * `npx tsx tools/lookdevperf.ts`: the lookdev test scene (`?lookdev=1`) built for
 * production and run in Chrome on this machine's real GPU at Full HD. Per preset and shot:
 * GPU time per frame (WebGL timer query; headless Chrome's frame times say nothing, it
 * never waits for the GPU), draw calls and triangles. Then the game itself for comparison,
 * with the same timer injected around its frames. Screenshots of the High preset go to
 * `artifacts/lookdev/`.
 */
import { build, preview } from 'vite';
import { chromium } from '@playwright/test';

const PORT = 4175;
const PRESETS = ['low', 'medium', 'high', 'ultra'];
const SHOTS = ['overview', 'fp'];
const PICTURES = ['overview', 'weapon', 'robot', 'fp'];
/** The game itself for comparison (same GPU measure, nothing in the game changed). */
const GAME = [
  'level=freighter&mode=tdm&bot=hard',
  'level=skyline-hotel&mode=brawl&bot=hard',
  'level=royale&mode=brawl&bot=hard&bots=30',
  'level=freighter&mode=tdm&bot=hard&gfx=next',
  'level=skyline-hotel&mode=brawl&bot=hard&gfx=next',
  'level=royale&mode=brawl&bot=hard&bots=30&gfx=next',
];
/**
 * Injected before the game loads: a GPU timer query around every animation-frame callback
 * (the game draws its whole frame in one), results collected in `window.__gpuMs`.
 */
const GPU_PROBE = `(() => {
  const samples = (window.__gpuMs = []);
  let gl = null, ext = null;
  const contexts = [];
  const pending = [];
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, opts) {
    const ctx = getContext.call(this, kind, opts);
    if (kind === 'webgl2' && ctx) {
      contexts.push(ctx);
      // The game probes the GPU with a throwaway context first: time the one on the page.
    }
    return ctx;
  };
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => {
    let q = null;
    if (!gl) {
      gl = contexts.find((c) => c.canvas.isConnected) ?? null;
      ext = gl ? gl.getExtension('EXT_disjoint_timer_query_webgl2') : null;
    }
    if (ext) { q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); }
    try { cb(t); } finally {
      if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); pending.push(q); }
      while (pending.length && gl.getQueryParameter(pending[0], gl.QUERY_RESULT_AVAILABLE)) {
        const done = pending.shift();
        const ms = Number(gl.getQueryParameter(done, gl.QUERY_RESULT)) / 1e6;
        if (ms > 0.05) samples.push(ms);
        gl.deleteQuery(done);
      }
    }
  });
})()`;

interface Sample {
  frame: { med: number; p99: number };
  gpu: { med: number; p99: number } | null;
  gpuName: string;
  calls: number;
  triangles: number;
  width: number;
  height: number;
}

// Test mode: the game scenarios below need the test hook (the lookdev scene does not).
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
    '--disable-gpu-vsync',
    '--disable-frame-rate-limit',
  ],
});
try {
  console.log('preset   shot       GPU med/p99 ms  draws  tris   size');
  for (const preset of PRESETS) {
    for (const shot of SHOTS) {
      const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
      await page.goto(`http://localhost:${PORT}/?lookdev=1&preset=${preset}&shot=${shot}&hud=0`);
      await page.waitForFunction('window.__lookdev?.ready === true', null, { timeout: 30000 });
      await page.waitForTimeout(1500);
      const s = await page.evaluate<Sample>('window.__lookdev.sample(4000)');
      if (preset === 'low' && shot === 'overview') console.log(`GPU: ${s.gpuName}`);
      const gpu =
        s.gpu && s.gpu.med > 0 ? `${s.gpu.med.toFixed(2)}/${s.gpu.p99.toFixed(2)}` : 'n/a';
      console.log(
        [
          preset.padEnd(8),
          shot.padEnd(10),
          gpu.padStart(15),
          String(s.calls).padStart(6),
          `${(s.triangles / 1000).toFixed(0)}k`.padStart(6),
          `${s.width}x${s.height}`.padStart(10),
        ].join(' '),
      );
      if (preset === 'high' && shot === 'overview')
        for (const pic of PICTURES) {
          await page.evaluate(`window.__lookdev.setShot('${pic}')`);
          await page.waitForTimeout(pic === 'fp' ? 1450 : 400);
          await page.screenshot({ path: `artifacts/lookdev/lookdev-${pic}.png` });
        }
      await page.close();
    }
  }
  // `GFX_QUALITY=ultra`: the game rows at another preset.
  const gameQuality = process.env.GFX_QUALITY ?? 'high';
  console.log(`
game (quality=${gameQuality}, 1920x1080)             GPU timer med/p99 ms`);
  for (const g of GAME) {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    await page.addInitScript(GPU_PROBE);
    await page.goto(`http://localhost:${PORT}/?${g}&quality=${gameQuality}&flow=0`);
    await page.waitForFunction(
      'performance.getEntriesByName("recoil-first-frame").length > 0',
      null,
      {
        timeout: 60000,
      },
    );
    await page.waitForTimeout(2000);
    await page.evaluate(
      `document.querySelector('.pause-overlay')?.remove(); window.__kickflip?.holdInput({}); window.__gpuMs.length = 0`,
    );
    await page.waitForTimeout(4000);
    const ms = await page.evaluate<number[]>('window.__gpuMs.slice().sort((a, b) => a - b)');
    const med = ms[Math.floor(ms.length / 2)] ?? 0;
    const p99 = ms[Math.floor(ms.length * 0.99)] ?? 0;
    console.log(`${g.padEnd(42)} ${med.toFixed(2)}/${p99.toFixed(2)}  (${ms.length} frames)`);
    await page.close();
  }
} finally {
  await browser.close();
  await server.close();
}
