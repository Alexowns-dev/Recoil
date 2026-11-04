import { chromium } from '@playwright/test';

/**
 * Measures the kill sounds through the game's mixer (v3 M31; nobody here can hear them):
 * peak after the limiter, loudness of the first half second, share of energy below 120 Hz,
 * and how long it rings. Needs the dev server: `npm run dev`, then `npm run soundcheck`.
 */
const base = process.argv[2] ?? 'http://localhost:5173';
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`${base}/?sounds=1`);
const rows = await page.evaluate(`(async () => {
  const { playSound } = await import('/src/audio/synth.ts');
  const SETS = [['kill'], ['kill2'], ['kill3'], ['kill4'], ['kill5'], ['kill','shatter','hit'], ['kill5','shatter','hit'], ['kill','shatter','headshot'], ['headshot'], ['heal']];
  const out = [];
  for (const names of SETS) {
    const rate = 44100;
    const ctx = new OfflineAudioContext(1, rate * 4, rate);
    const sfx = ctx.createGain();
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -18; glue.knee.value = 8; glue.ratio.value = 4; glue.attack.value = 0.006; glue.release.value = 0.12;
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.08;
    sfx.connect(glue); glue.connect(lim); lim.connect(ctx.destination);
    for (const n of names) playSound({ ctx, destination: sfx }, n);
    const d = (await ctx.startRendering()).getChannelData(0);
    let peak = 0, e = 0, low = 0, y = 0, last = 0;
    const a = 1 - Math.exp(-2 * Math.PI * 120 / rate);
    for (let i = 0; i < d.length; i++) {
      const v = d[i];
      if (Math.abs(v) > peak) peak = Math.abs(v);
      y += a * (v - y);
      e += v * v; low += y * y;
      if (Math.abs(v) > 0.01) last = i;
    }
    let early = 0; const n05 = rate / 2;
    for (let i = 0; i < n05; i++) early += d[i] * d[i];
    out.push({ sound: names.join('+'), peak: +peak.toFixed(2), 'loud dB': +(10 * Math.log10(early / n05)).toFixed(1), 'bass %': Math.round(100 * low / e), 'rings s': +(last / rate).toFixed(2) });
  }
  return out;
})()`);
console.table(rows);
await browser.close();
