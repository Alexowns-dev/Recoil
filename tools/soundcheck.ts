import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spatialTables } from './soundSpatial';
import { stormTable } from './soundStorm';

/** Measures the real mixer; optional second argument exports WAVs and a five-stage reel. */
const base = process.argv[2] ?? 'http://localhost:5173';
const folder = process.argv[3];
const browser = await chromium.launch(
  process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {},
);
try {
  const page = await browser.newPage();
  await page.goto(`${base}/?sounds=1`);
  const rows = (await page.evaluate(`(async () => {
    const { playSound } = await import('/src/audio/synth.ts');
    const { roomImpulse } = await import('/src/audio/engine.ts');
    const stages = ['kill', 'kill2', 'kill3', 'kill4', 'kill5'];
    const sets = [...stages.map(n => [n]), ['kill','shatter','hit'],
      ['kill5','shatter','hit'], ['kill','shatter','headshot'], ['headshot'], ['heal'],
      ['hit'], ['shieldHit'], ['shieldBreak'], ['shieldHurt'], ['ownShieldBreak'], ['hurt']];
    const out = [];
    let seed = 1234;
    const random = Math.random;
    Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    try {
      for (const names of sets) {
        const rate = 44100;
        const ctx = new OfflineAudioContext(2, rate * 2, rate);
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
        for (const n of names) playSound({ ctx, destination: sfx, reverb }, n);
        const buffer = await ctx.startRendering();
        const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
        let peak = 0, energy = 0, low = 0, y = 0, last = 0, early = 0;
        const a = 1 - Math.exp(-2 * Math.PI * 120 / rate);
        const pcm = new Int16Array(left.length * 2);
        for (let i = 0; i < left.length; i++) {
          const v = (left[i] + right[i]) / 2;
          peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
          y += a * (v - y); energy += v * v; low += y * y;
          if (Math.abs(v) > 0.01) last = i;
          if (i < rate / 2) early += v * v;
          pcm[2*i] = Math.round(Math.max(-1, Math.min(1, left[i])) * 32767);
          pcm[2*i+1] = Math.round(Math.max(-1, Math.min(1, right[i])) * 32767);
        }
        out.push({ sound: names.join('+'), peak: +peak.toFixed(3),
          loudDb: +(10 * Math.log10(early / (rate / 2))).toFixed(1),
          bassPercent: Math.round(100 * low / energy), ringsSeconds: +(last / rate).toFixed(3),
          pcm: Array.from(pcm) });
      }
    } finally { Math.random = random; }
    return out;
  })()`)) as {
    sound: string;
    peak: number;
    loudDb: number;
    bassPercent: number;
    ringsSeconds: number;
    pcm: number[];
  }[];
  const metrics = rows.map(({ pcm: _pcm, ...row }) => row);
  console.table(metrics);
  if (rows.some((r) => r.peak >= 1 || !Number.isFinite(r.loudDb))) {
    throw new Error('Audio clipped or produced invalid samples');
  }
  for (let i = 1; i < 5; i++) {
    if ((rows[i]?.loudDb ?? -Infinity) <= (rows[i - 1]?.loudDb ?? Infinity)) {
      throw new Error('Kill stages must grow in measured loudness');
    }
  }
  if ((rows[4]?.ringsSeconds ?? Infinity) >= 1.2) {
    throw new Error('The Glutstoss finale must stay shorter than 1.2 seconds above -40 dBFS');
  }
  await spatialTables(page);
  await stormTable(page);
  if (folder) {
    mkdirSync(folder, { recursive: true });
    const reel = new Int16Array(44100 * 2 * 10);
    rows.forEach((row, i) => {
      writeWav(join(folder, `${row.sound}.wav`), row.pcm);
      if (i < 5) reel.set(row.pcm, i * 44100 * 2 * 2);
    });
    writeWav(join(folder, 'stages.wav'), reel);
    writeFileSync(join(folder, 'metrics.json'), JSON.stringify(metrics, null, 2) + '\n');
  }
} finally {
  await browser.close();
}

function writeWav(path: string, pcm: ArrayLike<number>): void {
  const wav = Buffer.alloc(44 + pcm.length * 2);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(44100, 24);
  wav.writeUInt32LE(44100 * 4, 28);
  wav.writeUInt16LE(4, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(pcm.length * 2, 40);
  for (let i = 0; i < pcm.length; i++) wav.writeInt16LE(pcm[i] ?? 0, 44 + i * 2);
  writeFileSync(path, wav);
}
