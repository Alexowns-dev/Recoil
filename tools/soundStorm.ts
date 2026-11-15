import type { Page } from '@playwright/test';

/**
 * The storm table of `npm run soundcheck` (storm-quieter, 2026-11-15): the rain under the
 * open sky and under a roof, near and far thunder, and a pistol shot as a yardstick, all
 * through the game's mixer (room, glue compressor, limiter), rendered offline with seeded
 * randomness. `loudDb`: RMS over the 4 s rendered (dBFS); `peakDb`: the loudest sample.
 */
export async function stormTable(page: Page): Promise<void> {
  const rows = (await page.evaluate(`(async () => {
    const { playSound } = await import('/src/audio/synth.ts');
    const { roomImpulse } = await import('/src/audio/engine.ts');
    const amb = await import('/src/audio/islandAmbience.ts');
    let seed = 1234;
    const random = Math.random;
    Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    const rate = 44100;
    const seconds = 4;
    async function render(fill) {
      const ctx = new OfflineAudioContext(2, rate * seconds, rate);
      const sfx = ctx.createGain();
      const reverb = ctx.createConvolver(); reverb.buffer = roomImpulse(ctx);
      const wet = ctx.createGain(); wet.gain.value = 0.32;
      reverb.connect(wet); wet.connect(sfx);
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 35;
      const glue = ctx.createDynamicsCompressor();
      glue.threshold.value = -18; glue.knee.value = 8; glue.ratio.value = 4;
      glue.attack.value = 0.006; glue.release.value = 0.12;
      const lim = ctx.createDynamicsCompressor();
      lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20;
      lim.attack.value = 0.001; lim.release.value = 0.08;
      sfx.connect(hp); hp.connect(glue); glue.connect(lim); lim.connect(ctx.destination);
      fill(ctx, { ctx, destination: sfx, reverb });
      const b = await ctx.startRendering();
      const L = b.getChannelData(0), R = b.getChannelData(1);
      let peak = 0, e = 0;
      for (let i = 0; i < L.length; i++) {
        const v = (L[i] + R[i]) / 2;
        peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
        e += v * v;
      }
      return { loudDb: +(10 * Math.log10(e / L.length)).toFixed(1),
        peakDb: +(20 * Math.log10(peak)).toFixed(1) };
    }
    function rain(outdoors) {
      return (ctx, o) => {
        const src = ctx.createBufferSource();
        src.buffer = amb.rainNoise(ctx); src.loop = true;
        const f = ctx.createBiquadFilter(); f.type = 'lowpass';
        f.frequency.value = outdoors >= 0.5 ? amb.RAIN_BRIGHT : amb.RAIN_DULL;
        const g = ctx.createGain(); g.gain.value = amb.rainGain(1, outdoors);
        src.connect(f); f.connect(g); g.connect(o.destination);
        src.start();
      };
    }
    const out = [];
    try {
      out.push({ sound: 'rain outdoors', ...(await render(rain(1))) });
      out.push({ sound: 'rain under a roof', ...(await render(rain(0))) });
      out.push({ sound: 'thunder near', ...(await render((c, o) => playSound(o, 'thunder', 1))) });
      out.push({ sound: 'thunder far', ...(await render((c, o) => playSound(o, 'thunder', 0.5))) });
      out.push({ sound: 'own pistol shot', ...(await render((c, o) => playSound(o, 'shot', 1))) });
    } finally { Math.random = random; }
    return out;
  })()`)) as { sound: string; loudDb: number; peakDb: number }[];
  console.log('storm (dBFS over 4 s)');
  console.table(rows);
}
