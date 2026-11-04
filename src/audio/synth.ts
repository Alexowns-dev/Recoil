/**
 * Sound recipes, all synthesized (no audio files, SPEC 3). Each builds a few short-lived
 * nodes that stop themselves; nothing here runs per frame.
 */
export type SoundName =
  | 'shot'
  | 'sniperShot'
  | 'smgShot'
  | 'enemySniper'
  | 'enemySmg'
  | 'knifeSwing'
  | 'enemyKnife'
  | 'reloadStart'
  | 'reloadEnd'
  | 'switch'
  | 'scopeIn'
  | 'recoil'
  | 'dryFire'
  | 'land'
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
  | 'charge'
  /** v2 M26: own footstep (quiet, centered) and another player's (placed in 3D). */
  | 'step'
  | 'enemyStep'
  | 'multi2'
  | 'multi3'
  | 'multi4'
  | 'multi5'
  | 'multi6'
  | 'spree'
  | 'heal';

/** Where sounds go: the dry mix and (optional) the room reverb send. */
type Out = { ctx: AudioContext; destination: AudioNode; reverb?: AudioNode | undefined };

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
function crunch(o: Out, t: number, cutoff: number, peak: number, decay: number, send = 0): void {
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
function boom(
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
function envelope(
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
function tone(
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

/** Filtered noise burst; the filter sweeps from `from` to `to` Hz. */
function hiss(
  o: Out,
  t: number,
  filter: BiquadFilterType,
  from: number,
  to: number,
  peak: number,
  decay: number,
  send = 0,
): void {
  const src = o.ctx.createBufferSource();
  src.buffer = noiseBuffer(o.ctx);
  const f = o.ctx.createBiquadFilter();
  f.type = filter;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + decay);
  src.connect(f);
  f.connect(envelope(o, t, peak, decay, 0.001, send));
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
    o = { ctx: target.ctx, destination: panner, reverb: target.reverb };
  }
  const t = o.ctx.currentTime;
  switch (name) {
    case 'shot': // v2 M26: harder: a sharp click, a fat crack, a body thump, sub, a tail
      hiss(o, t, 'highpass', 7500, 5000, 0.6, 0.012);
      crunch(o, t, 3800, 0.7, 0.09, 0.35);
      crunch(o, t, 1200, 0.45, 0.06);
      boom(o, t, 160, 45, 0.85, 0.17, 0.2);
      tone(o, t, 'sine', 70, 38, 0.5, 0.22); // sub you feel more than hear
      hiss(o, t + 0.015, 'lowpass', 2600, 260, 0.26, 0.38, 0.9);
      break;
    case 'sniperShot': // a huge crack, a deep slam, sub, and a long tail across the islands
      hiss(o, t, 'highpass', 6500, 3500, 0.85, 0.022);
      crunch(o, t, 5000, 0.9, 0.16, 0.45);
      crunch(o, t, 1400, 0.55, 0.1);
      boom(o, t, 125, 28, 1, 0.36, 0.35);
      tone(o, t, 'sine', 60, 30, 0.6, 0.4);
      hiss(o, t + 0.02, 'lowpass', 3200, 140, 0.34, 1.0, 1);
      tone(o, t + 0.25, 'square', 900, 700, 0.05, 0.04); // the bolt
      tone(o, t + 0.36, 'square', 650, 500, 0.05, 0.05);
      break;
    case 'smgShot': // short, tight and punchy: many in a row must not turn to mush
      hiss(o, t, 'highpass', 8000, 5000, 0.4, 0.008);
      crunch(o, t, 3000, 0.48, 0.045, 0.15);
      boom(o, t, 180, 60, 0.55, 0.065);
      tone(o, t, 'sine', 80, 50, 0.25, 0.08);
      hiss(o, t + 0.008, 'lowpass', 2200, 400, 0.1, 0.12, 0.5);
      break;
    case 'enemySniper':
      crunch(o, t, 2200, 0.55 * intensity, 0.12, 0.7);
      boom(o, t, 100, 30, 0.6 * intensity, 0.28, 0.5);
      hiss(o, t + 0.03, 'lowpass', 1500, 150, 0.22 * intensity, 0.6, 1);
      break;
    case 'enemySmg':
      crunch(o, t, 1300, 0.28 * intensity, 0.045, 0.4);
      boom(o, t, 140, 50, 0.25 * intensity, 0.06);
      break;
    case 'knifeSwing': // a fast, sharp swish of air and a thin metallic ring
      hiss(o, t, 'bandpass', 1800, 5200, 0.32, 0.13);
      hiss(o, t + 0.04, 'highpass', 6000, 3000, 0.12, 0.08);
      tone(o, t + 0.02, 'sine', 4200, 3900, 0.04, 0.18);
      break;
    case 'enemyKnife':
      hiss(o, t, 'bandpass', 1500, 4200, 0.2 * intensity, 0.12);
      break;
    case 'reloadStart': // magazine out: a metal click and a slide
      tone(o, t, 'square', 1500, 1200, 0.07, 0.03);
      hiss(o, t + 0.04, 'bandpass', 2500, 1200, 0.12, 0.12);
      break;
    case 'reloadEnd': // magazine in and the slide racked: two hard clacks
      tone(o, t, 'square', 1100, 900, 0.09, 0.03);
      crunch(o, t, 3000, 0.15, 0.03);
      tone(o, t + 0.09, 'square', 1700, 1400, 0.1, 0.03);
      crunch(o, t + 0.09, 3500, 0.18, 0.035);
      break;
    case 'switch': // a quick cloth swish and a click
      hiss(o, t, 'bandpass', 1200, 2600, 0.12, 0.1);
      tone(o, t + 0.08, 'square', 1300, 1100, 0.06, 0.03);
      break;
    case 'scopeIn': // glass and brass: a soft high ring
      tone(o, t, 'sine', 2400, 2600, 0.05, 0.12);
      hiss(o, t, 'highpass', 5000, 3000, 0.05, 0.06);
      break;
    case 'recoil': // a whoosh of air pushed away when a charge is spent
      hiss(o, t + 0.01, 'bandpass', 500, 2200, 0.28, 0.12);
      hiss(o, t + 0.08, 'lowpass', 1800, 160, 0.3, 0.3);
      break;
    case 'dryFire': // no charge left: thin click
      tone(o, t, 'square', 2200, 1800, 0.08, 0.025);
      break;
    case 'land': // a firm boot on stone, a grainy scrape on hard landings
      boom(o, t, 95, 40, 0.25 + 0.5 * intensity, 0.09 + 0.08 * intensity);
      hiss(o, t, 'lowpass', 900, 150, 0.12 + 0.22 * intensity, 0.08);
      if (intensity > 0.4) hiss(o, t + 0.015, 'bandpass', 2200, 800, 0.14 * intensity, 0.14);
      break;
    case 'hit': // hit marker (v2 M26): a crisp, dry "tsk" with a little body, never a shot
      hiss(o, t, 'highpass', 7000, 5000, 0.42, 0.018);
      tone(o, t, 'triangle', 1900, 1850, 0.26, 0.045);
      tone(o, t, 'sine', 950, 930, 0.18, 0.05);
      boom(o, t, 150, 80, 0.28, 0.05);
      break;
    case 'headshot': // the reward: a crack, a metal "ping" that rings out, a heavy punch
      hiss(o, t, 'highpass', 8000, 5500, 0.6, 0.03);
      crunch(o, t, 4200, 0.45, 0.07);
      tone(o, t + 0.004, 'sine', 3520, 3510, 0.4, 0.55, 0.25);
      tone(o, t + 0.006, 'sine', 5280, 5270, 0.16, 0.35);
      tone(o, t + 0.004, 'triangle', 1760, 1750, 0.16, 0.25);
      boom(o, t, 160, 45, 0.6, 0.16);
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
    case 'enemyShot': // the opponent's shot: same layers, duller, further away
      crunch(o, t, 1400, 0.4 * intensity, 0.08, 0.6);
      boom(o, t, 120, 40, 0.45 * intensity, 0.14, 0.4);
      hiss(o, t + 0.02, 'lowpass', 1200, 200, 0.18 * intensity, 0.3, 1);
      break;
    case 'hurt': // you got hit: a dull, close thud and a crunch
      boom(o, t, 90, 40, 0.55, 0.12);
      crunch(o, t, 1100, 0.3, 0.09);
      break;
    case 'kill': // you finished them (v3 M31: more punch): a slam, a deep drop, a clean ding
      crunch(o, t, 3400, 0.58, 0.06, 0.2);
      hiss(o, t, 'highpass', 6000, 3000, 0.26, 0.03);
      stab(o, t, 82.4, 0.2, 0.2, 0.15);
      boom(o, t, 120, 26, 0.95, 0.42, 0.25);
      tone(o, t + 0.03, 'sine', 1975, 1970, 0.2, 0.36, 0.3);
      tone(o, t + 0.03, 'sine', 2960, 2955, 0.08, 0.26);
      tone(o, t + 0.03, 'triangle', 988, 985, 0.1, 0.22);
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
    case 'step': {
      // A boot on stone: a soft low knock, a short grit, varied a little every step.
      const v = 0.9 + Math.random() * 0.2;
      boom(o, t, 125 * v, 70, 0.11 * intensity, 0.045);
      hiss(o, t, 'lowpass', 1500 * v, 350, 0.06 * intensity, 0.05);
      hiss(o, t + 0.005, 'highpass', 4200 * v, 3000, 0.018 * intensity, 0.02);
      break;
    }
    case 'enemyStep': {
      // The same boot, a little louder and brighter: you hear where they run.
      const v = 0.9 + Math.random() * 0.2;
      boom(o, t, 120 * v, 65, 0.32 * intensity, 0.05, 0.15);
      hiss(o, t, 'lowpass', 1900 * v, 400, 0.16 * intensity, 0.06, 0.15);
      hiss(o, t + 0.005, 'highpass', 4500 * v, 3000, 0.05 * intensity, 0.025);
      break;
    }
    case 'charge': // a charge is back: a short rising hum
      tone(o, t, 'sine', 220, 330, 0.09, 0.16);
      tone(o, t + 0.03, 'sine', 660, 880, 0.04, 0.14);
      break;
    case 'heal': // health back after a kill (v3 M31): a soft, low rise, under everything else
      tone(o, t + 0.12, 'sine', 330, 495, 0.1, 0.32, 0.25);
      tone(o, t + 0.12, 'triangle', 660, 990, 0.035, 0.28, 0.25);
      break;
    // Multi-kills (v3 M31 playtest: bells sounded like an arcade; heavier, more epic): on top
    // of the kill sound a pitched slam that climbs and thickens with every kill.
    case 'multi2':
      slam(o, t + 0.05, 2);
      break;
    case 'multi3':
      slam(o, t + 0.05, 3);
      break;
    case 'multi4':
      slam(o, t + 0.05, 4);
      break;
    case 'multi5':
      slam(o, t + 0.05, 5);
      break;
    case 'multi6':
      slam(o, t + 0.05, 6);
      break;
    case 'spree': // a streak: three hits rising into a wide, long chord over the deepest drop
      stab(o, t + 0.18, 98, 0.3, 0.32, 0.3);
      impact(o, t + 0.18, 0.5, 0.3);
      stab(o, t + 0.33, 123.5, 0.34, 0.34, 0.3);
      impact(o, t + 0.33, 0.6, 0.35);
      stab(o, t + 0.48, 146.8, 0.42, 1.5, 0.6);
      stab(o, t + 0.48, 293.7, 0.2, 1.3, 0.6);
      impact(o, t + 0.48, 0.85, 0.6);
      boom(o, t + 0.48, 85, 22, 0.8, 1.0, 0.3);
      hiss(o, t + 0.46, 'highpass', 7000, 1800, 0.14, 1.0, 0.7);
      break;
  }
}

/**
 * A short, heavy transient: a distorted crack with a falling sub under it. `peak` scales
 * it, `send` how much rings in the room.
 */
function impact(o: Out, t: number, peak: number, send = 0): void {
  crunch(o, t, 3800, 0.55 * peak, 0.05, send);
  hiss(o, t, 'highpass', 5200, 2600, 0.3 * peak, 0.035, send);
  boom(o, t, 130, 36, 0.9 * peak, 0.24, send * 0.5);
}

/**
 * A power chord (root, fifth, octave of saws) through a closing filter and the clipper:
 * thick and warm, no melody toy. `f` Hz, `peak`, `decay` s.
 */
function stab(o: Out, t: number, f: number, peak: number, decay: number, send = 0): void {
  const filter = o.ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = 1.2;
  filter.frequency.setValueAtTime(Math.min(5200, f * 26), t);
  filter.frequency.exponentialRampToValueAtTime(Math.max(180, f * 2.2), t + decay);
  const pre = o.ctx.createGain();
  pre.gain.value = 0.32;
  const shaper = drive(o.ctx);
  pre.connect(filter);
  filter.connect(shaper);
  shaper.connect(envelope(o, t, peak, decay, 0.003, send));
  for (const [ratio, detune] of [
    [1, -5],
    [1, 6],
    [1.5, 0],
    [2, 4],
  ] as const) {
    const osc = o.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = f * ratio;
    osc.detune.value = detune;
    osc.connect(pre);
    osc.start(t);
    osc.stop(t + decay + 0.05);
  }
}

/** Root of the slam per multi-kill count, in a rising minor line (A, C, D, E, G). */
const SLAM_ROOT = [0, 0, 110, 130.8, 146.8, 164.8, 196];

/**
 * The multi-kill sound: each count a higher root, a longer ring, a deeper tail; from 3 kills
 * a pre-hit (da-DUM), from 4 the octave and air on top, from 5 a third hit.
 */
function slam(o: Out, t: number, n: number): void {
  const f = SLAM_ROOT[n] as number;
  const grow = (n - 2) / 4;
  let at = t;
  if (n >= 5) {
    stab(o, at, f * 0.75, 0.22, 0.1);
    impact(o, at, 0.42);
    at += 0.075;
  }
  if (n >= 3) {
    stab(o, at, f * 0.89, 0.24, 0.1);
    impact(o, at, 0.46);
    at += 0.085;
  }
  stab(o, at, f, 0.3 + 0.1 * grow, 0.34 + 0.6 * grow, 0.25 + 0.3 * grow);
  impact(o, at, 0.62 + 0.3 * grow, 0.2 + 0.3 * grow);
  boom(o, at, 95, 26, 0.5 + 0.35 * grow, 0.3 + 0.45 * grow, 0.2);
  if (n >= 4) {
    stab(o, at, f * 2, 0.13 + 0.08 * grow, 0.5 + 0.5 * grow, 0.5);
    hiss(o, at - 0.01, 'highpass', 7000, 2200, 0.08 + 0.08 * grow, 0.45 + 0.4 * grow, 0.6);
  }
}

/**
 * Plays `name` at a world position (v2 M26): HRTF panning (left, right, front and behind)
 * and distance falloff, heard from the listener set by `AudioEngine.listen`.
 */
export function playSoundAt(
  target: Out,
  name: SoundName,
  intensity: number,
  x: number,
  y: number,
  z: number,
): void {
  const ctx = target.ctx;
  const p = ctx.createPanner();
  p.panningModel = 'HRTF';
  p.distanceModel = 'inverse';
  p.refDistance = 3;
  p.rolloffFactor = 1.1;
  p.maxDistance = 120;
  if (p.positionX) {
    p.positionX.value = x;
    p.positionY.value = y;
    p.positionZ.value = z;
  } else p.setPosition(x, y, z);
  p.connect(target.destination);
  playSound({ ctx, destination: p, reverb: target.reverb }, name, intensity);
  // The panner outlives its sound by a little, then lets go (no node piles up).
  setTimeout(() => p.disconnect(), 2500);
}
