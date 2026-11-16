import { boom, crunch, envelope, hiss, tone, type Out } from './voices';

/** Island life's sounds (Battle Royale island), all synthesized and placed in 3D. */
export type IslandSound =
  | 'gullCry'
  | 'gullFlap'
  | 'whaleSong'
  | 'whaleSpout'
  | 'bell'
  | 'fireLight'
  | 'beacon'
  | 'quack'
  | 'splash'
  | 'eggPop'
  | 'thunder'
  | 'foxYip'
  | 'dig'
  | 'saucerHum'
  | 'saucerLift';

/** Loudness of the storm's thunder (1 = as first made). */
// storm-quieter: 1 -> 0.36 (-9 dB in, about -5 dB heard: the limiter had squashed it;
// near thunder peaked at -1.9 dBFS).
export const THUNDER_LEVEL = 0.36;

/** An oscillator with its own swell (`attack` s) and fade (`decay` s), gliding `from` -> `to`. */
function swell(
  o: Out,
  t: number,
  type: OscillatorType,
  from: number,
  to: number,
  peak: number,
  attack: number,
  decay: number,
  send = 0,
): void {
  const osc = o.ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + attack + decay);
  osc.connect(envelope(o, t, peak, decay, attack, send));
  osc.start(t);
  osc.stop(t + attack + decay + 0.05);
}

/** A little random spread (sounds of animals never repeat exactly). */
function vary(k = 0.08): number {
  return 1 + (Math.random() * 2 - 1) * k;
}

/**
 * Plays an island sound into `o` at `t`; `intensity` 0..1. Each recipe builds a few
 * short-lived nodes that stop themselves (like synth.ts).
 */
export function playIslandSound(o: Out, t: number, name: IslandSound, intensity: number): void {
  const k = Math.max(0, Math.min(1, intensity));
  switch (name) {
    case 'gullCry': {
      // "Kee-ow, kee": a reedy squawk falling at its end, a shorter one after it.
      const p = vary(0.12);
      swell(o, t, 'sawtooth', 1750 * p, 1250 * p, 0.035 * k, 0.03, 0.22, 0.25);
      swell(o, t, 'square', 880 * p, 610 * p, 0.018 * k, 0.03, 0.22, 0.25);
      swell(o, t + 0.3, 'sawtooth', 1900 * p, 1500 * p, 0.025 * k, 0.02, 0.12, 0.25);
      break;
    }
    case 'gullFlap':
      // Wings clattering into the air.
      for (let i = 0; i < 9; i++) {
        hiss(o, t + i * 0.055 + Math.random() * 0.02, 'bandpass', 1100, 700, 0.05 * k, 0.05, 0.1);
      }
      break;
    case 'whaleSong': {
      // A long low moan that rises and falls, with a faint upper voice, deep in the room.
      const p = vary(0.1);
      swell(o, t, 'sine', 150 * p, 240 * p, 0.16 * k, 0.9, 1.3, 0.7);
      swell(o, t + 1.6, 'sine', 230 * p, 120 * p, 0.14 * k, 0.5, 1.6, 0.7);
      swell(o, t + 0.2, 'triangle', 450 * p, 700 * p, 0.025 * k, 0.8, 1.2, 0.8);
      break;
    }
    case 'whaleSpout':
      // Breath blown out of the blowhole, a rush of spray, a low push.
      hiss(o, t, 'bandpass', 900, 400, 0.22 * k, 1.1, 0.4, 0.06);
      hiss(o, t + 0.05, 'highpass', 3000, 1500, 0.06 * k, 1.3, 0.4, 0.15);
      boom(o, t, 90, 40, 0.12 * k, 0.4);
      break;
    case 'bell': {
      // A bronze bell (G4): the strike, then hum, prime, minor third, fifth and octave
      // partials ringing out at their own lengths.
      const f = 392;
      hiss(o, t, 'highpass', 5000, 3000, 0.08 * k, 0.03);
      tone(o, t, 'sine', f * 0.5, f * 0.5, 0.12 * k, 4.2, 0.5);
      tone(o, t, 'sine', f, f * 0.999, 0.16 * k, 3.2, 0.5);
      tone(o, t, 'sine', f * 1.2, f * 1.199, 0.08 * k, 2.4, 0.5);
      tone(o, t, 'sine', f * 1.5, f * 1.498, 0.05 * k, 1.8, 0.5);
      tone(o, t, 'sine', f * 2.0, f * 1.998, 0.07 * k, 1.5, 0.5);
      tone(o, t, 'sine', f * 2.66, f * 2.65, 0.03 * k, 0.9, 0.5);
      break;
    }
    case 'fireLight':
      // A fire catching: a whoosh of air, then a few cracks.
      hiss(o, t, 'bandpass', 500, 2200, 0.2 * k, 0.7, 0.3, 0.06);
      boom(o, t, 120, 50, 0.14 * k, 0.3);
      for (let i = 0; i < 6; i++) {
        hiss(o, t + 0.2 + Math.random() * 0.8, 'highpass', 4000, 3000, 0.05 * k, 0.02);
      }
      break;
    case 'beacon':
      // The lighthouse wakes: a deep horn and a warm, slowly swelling chord.
      swell(o, t, 'sawtooth', 82, 80, 0.035 * k, 0.4, 2.6, 0.6);
      swell(o, t, 'sine', 164, 161, 0.1 * k, 0.4, 2.6, 0.6);
      for (const [f, at] of [
        [392, 0.3],
        [494, 0.45],
        [587, 0.6],
        [784, 0.75],
      ] as const) {
        swell(o, t + at, 'sine', f, f, 0.035 * k, 0.6, 2.4, 0.6);
      }
      break;
    case 'quack': {
      // The big duck's honking quack: nasal, low for a duck (it is very big).
      const p = vary(0.06);
      swell(o, t, 'sawtooth', 430 * p, 300 * p, 0.06 * k, 0.015, 0.16, 0.3);
      swell(o, t, 'square', 215 * p, 150 * p, 0.04 * k, 0.015, 0.16, 0.3);
      hiss(o, t, 'bandpass', 1400, 900, 0.05 * k, 0.12);
      break;
    }
    case 'splash':
      hiss(o, t, 'lowpass', 3000, 500, 0.16 * k, 0.45, 0.3);
      hiss(o, t + 0.04, 'bandpass', 1800, 900, 0.06 * k, 0.3);
      break;
    case 'eggPop':
      // A golden egg: a soft pop and a sparkling run up.
      boom(o, t, 300, 120, 0.12 * k, 0.08);
      for (const [f, at] of [
        [784, 0.05],
        [988, 0.12],
        [1175, 0.19],
        [1568, 0.26],
        [1976, 0.33],
      ] as const) {
        tone(o, t + at, 'sine', f, f * 1.01, 0.06 * k, 0.35, 0.4);
      }
      break;
    case 'thunder': {
      // Close: a crack and a heavy slam before the roll; far (low intensity): the roll only.
      const near = k > 0.55;
      const q = k * THUNDER_LEVEL;
      if (near) {
        crunch(o, t, 3000, 0.35 * q, 0.12, 0.4);
        boom(o, t, 70, 30, 0.5 * q, 0.6, 0.4);
      }
      hiss(o, t + 0.02, 'lowpass', near ? 900 : 380, 70, 0.4 * q, 3.6, 0.5, 0.12);
      boom(o, t + 0.25, 50, 28, 0.3 * q, 2.2, 0.5);
      break;
    }
    case 'foxYip': {
      const p = vary(0.08);
      swell(o, t, 'sawtooth', 1150 * p, 720 * p, 0.035 * k, 0.01, 0.09, 0.2);
      swell(o, t + 0.16, 'sawtooth', 1250 * p, 760 * p, 0.03 * k, 0.01, 0.08, 0.2);
      break;
    }
    case 'dig':
      for (let i = 0; i < 3; i++) hiss(o, t + i * 0.32, 'bandpass', 1300, 600, 0.09 * k, 0.18);
      break;
    case 'saucerHum':
      // Charging up: a hum that climbs, a warble, three pips.
      swell(o, t, 'sine', 70, 150, 0.12 * k, 2.4, 0.6, 0.3);
      swell(o, t, 'sawtooth', 35, 75, 0.025 * k, 2.4, 0.6, 0.3);
      swell(o, t + 0.3, 'triangle', 600, 900, 0.02 * k, 2.0, 0.6, 0.4);
      for (let i = 0; i < 3; i++)
        tone(o, t + 1.6 + i * 0.45, 'sine', 1760, 1760, 0.04 * k, 0.12, 0.3);
      break;
    case 'saucerLift':
      // The beam takes you: a rising whoosh and a bright glide.
      hiss(o, t, 'bandpass', 300, 2600, 0.16 * k, 1.1, 0.4, 0.25);
      swell(o, t, 'sine', 220, 880, 0.08 * k, 0.4, 0.9, 0.4);
      break;
  }
}
