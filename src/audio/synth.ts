/**
 * Sound recipes, all synthesized (no audio files, SPEC 3). Each builds a few short-lived
 * nodes that stop themselves; nothing here runs per frame.
 */
export type SoundName =
  | 'shot'
  | 'recoil'
  | 'dryFire'
  | 'land'
  | 'wallKick'
  | 'hit'
  | 'headshot'
  | 'checkpoint'
  | 'newBest'
  | 'ringOut'
  | 'enemyShot'
  | 'hurt'
  | 'kill'
  | 'shatter'
  | 'slide'
  | 'charge';

type Out = { ctx: AudioContext; destination: AudioNode };

let noise: AudioBuffer | null = null;

function noiseBuffer(ctx: AudioContext): AudioBuffer {
  if (!noise || noise.sampleRate !== ctx.sampleRate) {
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return noise;
}

/** Gain node with an attack/exponential-decay envelope starting at `t`. */
function envelope(o: Out, t: number, peak: number, decay: number, attack = 0.002): GainNode {
  const g = o.ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  g.connect(o.destination);
  return g;
}

/** Oscillator gliding from `from` to `to` Hz. */
function tone(
  o: Out,
  t: number,
  type: OscillatorType,
  from: number,
  to: number,
  peak: number,
  decay: number,
): void {
  const osc = o.ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + decay);
  osc.connect(envelope(o, t, peak, decay));
  osc.start(t);
  osc.stop(t + decay + 0.05);
}

/** Filtered noise burst; the filter sweeps from `from` to `to` Hz. */
function hiss(
  o: Out,
  t: number,
  filter: BiquadFilterType,
  from: number,
  to: number,
  peak: number,
  decay: number,
): void {
  const src = o.ctx.createBufferSource();
  src.buffer = noiseBuffer(o.ctx);
  const f = o.ctx.createBiquadFilter();
  f.type = filter;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + decay);
  src.connect(f);
  f.connect(envelope(o, t, peak, decay));
  src.start(t, Math.random() * 0.5);
  src.stop(t + decay + 0.05);
}

/**
 * Plays `name`; `intensity` (0..1) scales loudness where it matters (landings, distant
 * shots), `pan` (-1 left .. 1 right) places it in stereo.
 */
export function playSound(target: Out, name: SoundName, intensity = 1, pan = 0): void {
  let o = target;
  if (pan !== 0) {
    const panner = target.ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    panner.connect(target.destination);
    o = { ctx: target.ctx, destination: panner };
  }
  const t = o.ctx.currentTime;
  switch (name) {
    case 'shot': // kinetic pulse: snap, punch and a short ring of the artifact
      hiss(o, t, 'bandpass', 2600, 900, 0.45, 0.07);
      tone(o, t, 'sine', 170, 45, 0.6, 0.14);
      tone(o, t, 'triangle', 520, 505, 0.12, 0.16);
      tone(o, t, 'sine', 780, 770, 0.08, 0.2);
      break;
    case 'recoil': // a whoosh of air pushed away when a charge is spent
      hiss(o, t + 0.01, 'bandpass', 500, 2200, 0.28, 0.12);
      hiss(o, t + 0.08, 'lowpass', 1800, 160, 0.3, 0.3);
      break;
    case 'dryFire': // no charge left: thin click
      tone(o, t, 'square', 2200, 1800, 0.08, 0.025);
      break;
    case 'land': // dull stone thud, a grainy scrape on hard landings
      tone(o, t, 'sine', 85, 34, 0.25 + 0.6 * intensity, 0.12 + 0.12 * intensity);
      hiss(o, t, 'lowpass', 480, 90, 0.14 + 0.25 * intensity, 0.12);
      if (intensity > 0.4) hiss(o, t + 0.02, 'bandpass', 1800, 700, 0.12 * intensity, 0.18);
      break;
    case 'wallKick': // crisp mid knock plus a short scrape
      tone(o, t, 'triangle', 340, 170, 0.45, 0.09);
      hiss(o, t, 'highpass', 3000, 1500, 0.2, 0.05);
      break;
    case 'hit': // bright tick over a soft thump: clearly not the shot
      tone(o, t, 'triangle', 1500, 1350, 0.42, 0.07);
      tone(o, t, 'sine', 140, 70, 0.4, 0.09);
      break;
    case 'headshot': // two rising pings over the thump
      tone(o, t, 'triangle', 1700, 1650, 0.4, 0.07);
      tone(o, t + 0.055, 'triangle', 2550, 2500, 0.42, 0.11);
      tone(o, t, 'sine', 150, 70, 0.45, 0.1);
      break;
    case 'checkpoint': // a singing bowl: inharmonic partials with a long ring
      tone(o, t, 'sine', 528, 526, 0.28, 1.3);
      tone(o, t, 'sine', 1342, 1338, 0.12, 0.9);
      tone(o, t, 'sine', 2214, 2210, 0.06, 0.6);
      tone(o, t + 0.07, 'sine', 792, 790, 0.14, 1.0);
      break;
    case 'newBest':
      [523, 659, 784, 1047].forEach((f, i) => tone(o, t + i * 0.08, 'triangle', f, f, 0.3, 0.25));
      break;
    case 'ringOut':
      tone(o, t, 'sine', 420, 110, 0.35, 0.45);
      break;
    case 'enemyShot': // the opponent's shot: duller and quieter than your own
      hiss(o, t, 'bandpass', 1500, 600, 0.3 * intensity, 0.08);
      tone(o, t, 'sine', 130, 40, 0.35 * intensity, 0.14);
      break;
    case 'hurt': // you got hit: low crunch
      hiss(o, t, 'lowpass', 900, 200, 0.45, 0.12);
      tone(o, t, 'square', 110, 60, 0.18, 0.12);
      break;
    case 'kill': // your shot finished the opponent: bright rising chord
      [880, 1320, 1760].forEach((f, i) =>
        tone(o, t + i * 0.045, 'triangle', f, f * 1.02, 0.32, 0.22),
      );
      tone(o, t, 'sine', 160, 60, 0.5, 0.16);
      break;
    case 'shatter': // a robot breaks apart: stone cracks and rattling pieces
      hiss(o, t, 'highpass', 3500, 1200, 0.35, 0.12);
      tone(o, t, 'sine', 120, 40, 0.45, 0.25);
      for (let i = 0; i < 6; i++) {
        const at = t + 0.04 + Math.random() * 0.35;
        tone(o, at, 'square', 900 + Math.random() * 1400, 600, 0.05, 0.04);
      }
      break;
    case 'slide': // soft rush of sand under the feet
      hiss(o, t, 'lowpass', 900, 250, 0.22, 0.45);
      break;
    case 'charge': // a charge is back: a short rising hum
      tone(o, t, 'sine', 220, 330, 0.09, 0.16);
      tone(o, t + 0.03, 'sine', 660, 880, 0.04, 0.14);
      break;
  }
}
