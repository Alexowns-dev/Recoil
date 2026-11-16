import type { AudioEngine } from './engine';
import { playSound, type SoundName } from './synth';

/** s between two volume updates (automation, not every frame). */
const UPDATE_EVERY = 0.1;
/** s between an echo and the next; share of each echo the next keeps. */
const ECHO_DELAY = 0.42;
const ECHO_KEEP = 0.38;
/** Gain of the rain at the storm's height under the open sky. */
// storm-quieter (user: quieter outdoors too): 0.16 -> 0.064, -8 dB; indoors keeps its share.
export const RAIN_LEVEL = 0.064;
/** Share of it under a roof (it drums on the roof: also duller, see `RAIN_DULL`). */
export const RAIN_INDOORS = 0.35;
/** Hz of the rain's low-pass outdoors and under a roof. */
export const RAIN_BRIGHT = 2400;
export const RAIN_DULL = 700;

/** Three seconds of pink-ish noise, looped as the rain (soft, not hiss). */
export function rainNoise(ctx: BaseAudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // A running average of white noise.
  let a = 0;
  let b = 0;
  for (let i = 0; i < data.length; i++) {
    const w = Math.random() * 2 - 1;
    a = 0.97 * a + 0.03 * w;
    b = 0.6 * b + 0.4 * w;
    data[i] = a * 3 + b * 0.35;
  }
  return buffer;
}

/** Gain of the rain for `storm` 0..1 and `outdoors` 0..1 (under the open sky). */
export function rainGain(storm: number, outdoors: number): number {
  return RAIN_LEVEL * storm * (RAIN_INDOORS + (1 - RAIN_INDOORS) * outdoors);
}

/**
 * Island life's lasting sounds: the storm's rain (a looped noise, darker indoors) and the
 * echo of Echo Mesa (a delay line with feedback and a low-pass that shots are sent into
 * while the listener is in the mesa's gorges or on its top). Built once audio is unlocked.
 */
export class IslandAmbience {
  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private echoIn: GainNode | null = null;
  private echoOut: GainNode | null = null;
  private ctx: AudioContext | null = null;
  private clock = 0;
  /** 0..1: how much the listener is in the mesa now. */
  private mesa = 0;

  constructor(private readonly engine: AudioEngine) {}

  private build(): boolean {
    const out = this.engine.output;
    if (!out) return false;
    if (this.ctx === out.ctx) return true;
    const { ctx } = out;
    this.ctx = ctx;
    const src = ctx.createBufferSource();
    src.buffer = rainNoise(ctx);
    src.loop = true;
    this.rainFilter = ctx.createBiquadFilter();
    this.rainFilter.type = 'lowpass';
    this.rainFilter.frequency.value = RAIN_BRIGHT;
    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0;
    src.connect(this.rainFilter);
    this.rainFilter.connect(this.rainGain);
    this.rainGain.connect(out.destination);
    src.start();
    // The echo: in -> delay -> low-pass -> out, and back into the delay (each echo darker).
    this.echoIn = ctx.createGain();
    const delay = ctx.createDelay(1);
    delay.delayTime.value = ECHO_DELAY;
    const dull = ctx.createBiquadFilter();
    dull.type = 'lowpass';
    dull.frequency.value = 1500;
    const keep = ctx.createGain();
    keep.gain.value = ECHO_KEEP;
    this.echoOut = ctx.createGain();
    this.echoOut.gain.value = 0;
    this.echoIn.connect(delay);
    delay.connect(dull);
    dull.connect(keep);
    keep.connect(delay);
    dull.connect(this.echoOut);
    this.echoOut.connect(out.destination);
    return true;
  }

  /** `storm` 0..1; `outdoors` 0..1 under the open sky (smoothed by the caller); `mesa` 0..1. */
  update(dt: number, storm: number, outdoors: number, mesa: number): void {
    this.mesa = mesa;
    if (!this.build() || !this.rainGain || !this.rainFilter || !this.echoOut) return;
    this.clock -= dt;
    if (this.clock > 0) return;
    this.clock = UPDATE_EVERY;
    const t = this.rainGain.context.currentTime;
    this.rainGain.gain.setTargetAtTime(rainGain(storm, outdoors), t, 0.4);
    // Under a roof the rain drums on it: duller, a little quieter.
    this.rainFilter.frequency.setTargetAtTime(outdoors < 0.5 ? RAIN_DULL : RAIN_BRIGHT, t, 0.3);
    this.echoOut.gain.setTargetAtTime(0.55 * mesa, t, 0.2);
  }

  /** A shot heard in the mesa: its sound goes into the echo too (`level` 0..1). */
  echo(name: SoundName, level: number): void {
    if (this.mesa < 0.05 || !this.echoIn || !this.ctx) return;
    playSound({ ctx: this.ctx, destination: this.echoIn }, name, level);
  }
}
