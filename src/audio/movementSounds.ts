import { boom, hiss, type Out } from './voices';

/**
 * Movement sounds (split out of synth.ts): the slide and footsteps, own and other players'.
 * Each play varies a little, so a run of them never repeats one identical sample.
 */

/** Three slide colors taken in turn: Hz of the rush's top, then of its body. */
const SLIDE_TOPS = [640, 780, 560];
const SLIDE_BODIES = [330, 380, 290];
/** s: a slide this soon after the last one plays softer (chained slides must not grate). */
const SLIDE_CHAIN = 0.25;
/** Gain of a chained slide (-4 dB). */
const SLIDE_CHAIN_GAIN = 0.63;

let slideCtx: BaseAudioContext | null = null;
let slideAt = -1;
let slideColor = 0;

/** A random factor `1 ± spread`. */
function vary(spread: number): number {
  return 1 - spread + Math.random() * 2 * spread;
}

/**
 * The slide (2026-11-14 playtest: "the dash sound grates sometimes, make it different and
 * subtler"): before, a 0.45 s noise burst with a 1 ms attack. Now a soft rush of air and
 * cloth that swells in over ~25 ms, its highs capped low, with a quiet grainy body under
 * it; each play takes the next of three colors and varies pitch and length.
 */
export function slideSound(o: Out, t: number, intensity: number): void {
  const chained = slideCtx === o.ctx && t - slideAt >= 0 && t - slideAt < SLIDE_CHAIN;
  slideCtx = o.ctx;
  slideAt = t;
  slideColor = (slideColor + 1) % SLIDE_TOPS.length;
  const level = intensity * (chained ? SLIDE_CHAIN_GAIN : 1);
  const pitch = vary(0.12);
  const len = 0.3 * vary(0.1);
  const top = (SLIDE_TOPS[slideColor] ?? 640) * pitch;
  const body = (SLIDE_BODIES[slideColor] ?? 330) * pitch;
  hiss(o, t, 'lowpass', top, top * 0.4, 0.125 * level, len, 0, 0.026);
  hiss(o, t + 0.012, 'bandpass', body, body * 0.6, 0.075 * level, len * 0.8, 0, 0.035);
}

/** Another player's slide, placed in 3D: the same rush, a bit louder and longer. */
export function enemySlideSound(o: Out, t: number, intensity: number): void {
  const pitch = vary(0.1);
  hiss(o, t, 'lowpass', 1600 * pitch, 450, 0.4 * intensity, 0.34 * vary(0.1), 0.12, 0.02);
  hiss(o, t + 0.01, 'bandpass', 420 * pitch, 260, 0.28 * intensity, 0.26, 0, 0.03);
}

/** Own footstep: a soft low knock and a short grit, quiet and centered. */
export function stepSound(o: Out, t: number, intensity: number): void {
  const v = vary(0.1);
  boom(o, t, 125 * v, 70, 0.11 * intensity, 0.045);
  hiss(o, t, 'lowpass', 1500 * v, 350, 0.06 * intensity, 0.05);
  hiss(o, t + 0.005, 'highpass', 4200 * v, 3000, 0.018 * intensity, 0.02);
}

/**
 * Another player's footstep (2026-11-14: "hear the enemies better"): a heel click with
 * real highs (HRTF needs them to place a sound left, right, front or behind), a low knock
 * for weight and a short scuff of the sole, each varied per step.
 */
export function enemyStepSound(o: Out, t: number, intensity: number): void {
  const v = vary(0.1);
  boom(o, t, 120 * v, 65, 0.3 * intensity, 0.05, 0.15);
  hiss(o, t, 'bandpass', 2900 * v, 2300, 0.2 * intensity, 0.018, 0.1);
  hiss(o, t, 'highpass', 5200 * v, 3800, 0.08 * intensity, 0.016);
  hiss(o, t + 0.012, 'bandpass', 1300 * v, 700, 0.1 * intensity, 0.05 * vary(0.2), 0.12);
}
