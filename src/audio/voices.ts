/**
 * The building blocks of the synthesized sounds (split out of synth.ts): noise, clipped
 * cracks and booms, gliding tones, filtered hiss, each with its own short envelope.
 */
/** Where sounds go: the dry mix and (optional) the room reverb send. */
export type Out = { ctx: AudioContext; destination: AudioNode; reverb?: AudioNode | undefined };

let noise: AudioBuffer | null = null;

function noiseBuffer(ctx: AudioContext): AudioBuffer {
  if (!noise || noise.sampleRate !== ctx.sampleRate) {
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return noise;
}

let curve: Float32Array<ArrayBuffer> | null = null;

/** Hard-clipping curve for crunch and boom (shared, built once). */
function drive(ctx: AudioContext): WaveShaperNode {
  if (!curve) {
    curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * 6);
    }
  }
  const shaper = ctx.createWaveShaper();
  shaper.curve = curve;
  return shaper;
}

/** Distorted noise burst: the crack in hits and head hits. */
export function crunch(
  o: Out,
  t: number,
  cutoff: number,
  peak: number,
  decay: number,
  send = 0,
): void {
  const src = o.ctx.createBufferSource();
  src.buffer = noiseBuffer(o.ctx);
  const f = o.ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = cutoff;
  const shaper = drive(o.ctx);
  src.connect(f);
  f.connect(shaper);
  shaper.connect(envelope(o, t, peak, decay, 0.001, send));
  src.start(t, Math.random() * 0.5);
  src.stop(t + decay + 0.05);
}

/** A falling sine pushed through the clipper: a heavy, brutal low impact. */
export function boom(
  o: Out,
  t: number,
  from: number,
  to: number,
  peak: number,
  decay: number,
  send = 0,
): void {
  const osc = o.ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + decay);
  const shaper = drive(o.ctx);
  osc.connect(shaper);
  shaper.connect(envelope(o, t, peak, decay, 0.001, send));
  osc.start(t);
  osc.stop(t + decay + 0.05);
}

/**
 * Gain node with an attack/exponential-decay envelope starting at `t`; `send` (0..1) of it
 * also goes into the room reverb.
 */
export function envelope(
  o: Out,
  t: number,
  peak: number,
  decay: number,
  attack = 0.002,
  send = 0,
): GainNode {
  const g = o.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(o.destination);
  if (send > 0 && o.reverb) {
    const s = o.ctx.createGain();
    s.gain.value = send;
    g.connect(s);
    s.connect(o.reverb);
  }
  return g;
}

/** Oscillator gliding from `from` to `to` Hz. */
export function tone(
  o: Out,
  t: number,
  type: OscillatorType,
  from: number,
  to: number,
  peak: number,
  decay: number,
  send = 0,
): void {
  const osc = o.ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + decay);
  osc.connect(envelope(o, t, peak, decay, 0.002, send));
  osc.start(t);
  osc.stop(t + decay + 0.05);
}

/**
 * Filtered noise burst; the filter sweeps from `from` to `to` Hz. `attack` (s): how fast it
 * swells in (a hard 1 ms by default; a soft rush of air wants tens of ms).
 */
export function hiss(
  o: Out,
  t: number,
  filter: BiquadFilterType,
  from: number,
  to: number,
  peak: number,
  decay: number,
  send = 0,
  attack = 0.001,
): void {
  const src = o.ctx.createBufferSource();
  src.buffer = noiseBuffer(o.ctx);
  const f = o.ctx.createBiquadFilter();
  f.type = filter;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + decay);
  src.connect(f);
  f.connect(envelope(o, t, peak, decay, attack, send));
  src.start(t, Math.random() * 0.5);
  src.stop(t + attack + decay + 0.05);
}
