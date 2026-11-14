import type { Page } from '@playwright/test';

/**
 * The movement and 3D tables of `npm run soundcheck` (2026-11-14). Renders offline in the
 * page (seeded randomness), so the numbers repeat:
 * - movement: the slide as it was, the new one alone, six in a row and chained, steps;
 * - 3D: other players' shots and steps through the spatial mix at distances, beside,
 *   behind and behind a wall: loudness, share of highs, room share and the level
 *   difference between the ears.
 */
export async function spatialTables(page: Page): Promise<void> {
  const tables = (await page.evaluate(`(async () => {
    const { playSound } = await import('/src/audio/synth.ts');
    const { hiss } = await import('/src/audio/voices.ts');
    const { SpatialMix } = await import('/src/audio/spatial.ts');
    const { roomImpulse } = await import('/src/audio/engine.ts');
    let seed = 1234;
    const random = Math.random;
    Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    const rate = 44100;
    function measure(buffer) {
      const L = buffer.getChannelData(0), R = buffer.getChannelData(1);
      let peak = 0, e = 0, el = 0, er = 0, hi = 0, yh = 0, prev = 0, late = 0, onset = -1;
      const ah = Math.exp(-2 * Math.PI * 4000 / rate);
      for (let i = 0; i < L.length; i++) {
        const v = (L[i] + R[i]) / 2;
        peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
        if (onset < 0 && Math.abs(v) > 1e-4) onset = i;
        e += v * v; el += L[i] * L[i]; er += R[i] * R[i];
        yh = ah * (yh + v - prev); prev = v; hi += yh * yh;
        if (onset >= 0 && i > onset + 0.15 * rate) late += v * v;
      }
      return { peak: +peak.toFixed(3), rmsDb: +(10 * Math.log10(e / rate + 1e-12)).toFixed(1),
        highsDb: +(10 * Math.log10(hi / (e + 1e-12) + 1e-9)).toFixed(1),
        tailDb: +(10 * Math.log10(late / (e + 1e-12) + 1e-9)).toFixed(1),
        rightMinusLeftDb: +(10 * Math.log10((er + 1e-12) / (el + 1e-12))).toFixed(1) };
    }
    function room(ctx) {
      const out = ctx.createGain(); out.connect(ctx.destination);
      const reverb = ctx.createConvolver(); reverb.buffer = roomImpulse(ctx);
      const wet = ctx.createGain(); wet.gain.value = 0.32;
      reverb.connect(wet); wet.connect(out);
      return { out, reverb };
    }
    const movement = [];
    const moves = [
      ['slide before', (o) => hiss(o, 0, 'lowpass', 900, 250, 0.22, 0.45)],
      ['slide now', (o) => playSound(o, 'slide')],
      ['slide now x6, 0.5 s apart', (o, ctx) => { for (let i = 0; i < 6; i++) setAt(o, ctx, i * 0.5, 'slide'); }],
      ['slide now x3 chained, 0.2 s', (o, ctx) => { for (let i = 0; i < 3; i++) setAt(o, ctx, i * 0.2, 'slide'); }],
      ['step (own)', (o) => playSound(o, 'step')],
      ['enemyStep at 0 m', (o) => playSound(o, 'enemyStep')],
    ];
    // Plays later in an offline context: suspend there, then start the sound.
    const pending = [];
    function setAt(o, ctx, at, name) {
      if (at === 0) { playSound(o, name); return; }
      pending.push(ctx.suspend(at).then(() => { playSound(o, name); ctx.resume(); }));
    }
    for (const [label, play] of moves) {
      const ctx = new OfflineAudioContext(2, rate * 3.5, rate);
      const { out, reverb } = room(ctx);
      play({ ctx, destination: out, reverb }, ctx);
      const rendering = ctx.startRendering();
      const m = measure(await rendering);
      const per = label.includes('x6') ? 6 : label.includes('x3') ? 3 : 1;
      movement.push({ sound: label, ...m, rmsDbPerPlay: +(m.rmsDb - 10 * Math.log10(per)).toFixed(1) });
    }
    const spatial = [];
    const places = [
      ['5 m ahead', 0, -5, 0], ['20 m ahead', 0, -20, 0], ['60 m ahead', 0, -60, 0],
      ['120 m ahead', 0, -120, 0], ['20 m right', 20, 0, 0], ['20 m behind', 0, 20, 0],
      ['20 m, wall between', 0, -20, 1],
    ];
    const wall = { min: { x: -6, y: -1, z: -11 }, max: { x: 6, y: 8, z: -10 }, material: 'wall' };
    for (const name of ['enemyShot', 'enemySmg', 'enemySniper', 'enemyStep', 'enemySlide']) {
      for (const [label, x, z, walled] of places) {
        const ctx = new OfflineAudioContext(2, rate * 2.5, rate);
        const { out, reverb } = room(ctx);
        const engine = { output: { ctx, destination: out, reverb },
          ear: { x: 0, y: 1.6, z: 0, fx: 0, fy: 0, fz: -1 } };
        ctx.listener.positionY.value = 1.6;
        const mix = new SpatialMix(engine);
        mix.boxes = walled ? [wall] : [];
        mix.play(name, 1, x, name.includes('Step') || name.includes('Slide') ? 0.1 : 1.6, z);
        const m = measure(await ctx.startRendering());
        spatial.push({ sound: name, where: label, ...m });
      }
    }
    Math.random = random;
    return { movement, spatial };
  })()`)) as { movement: object[]; spatial: object[] };
  console.log('Movement (through the room, no glue/limiter):');
  console.table(tables.movement);
  console.log(
    'Other players in 3D (listener at 1.6 m looking along -z; highsDb: energy above ~4 kHz vs all; tailDb: after 150 ms vs all):',
  );
  console.table(tables.spatial);
}
