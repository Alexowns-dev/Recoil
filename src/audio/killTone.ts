/** Glutstoss 11, rendered at the sample rate of the approved audition. */
export const KILL_TONE_RATE = 48_000;
const TAU = 2 * Math.PI;
const DT = 1 / KILL_TONE_RATE;

export type KillStage = 0 | 1 | 2 | 3 | 4;
export type KillToneSamples = [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>];
type Stereo = [Float64Array, Float64Array];
type Noise = () => number;

// Keep each stage's noise and mastering independent of the order in which it plays.
const SEEDS = [192631, 3463349847, 4108790839, 2162483735, 3286214647] as const;
const GAINS = [0.710412, 0.73122, 0.684096, 0.813924, 0.635611] as const;
const ROOTS = [38, 41, 43, 45] as const;
const TAILS = [0.24, 0.3, 0.36, 0.42] as const;
const RIFF = [
  [0.008, 50, 0.42, 0.075, -0.24, 0.02, 0.081, -0.27],
  [0.095, 55, 0.48, 0.095, 0.22, 0.108, 0.095, 0.2],
  [0.2, 58, 0.56, 0.105, -0.12, 0.212, 0.109, -0.2],
  [0.321, 60, 0.57, 0.105, 0.24, 0.333, 0.114, 0.24],
  [0.46, 57, 0.64, 0.122, -0.17, 0.473, 0.125, -0.19],
] as const;
const PICKUP = Array.from({ length: 15 }, (_, i) => {
  const h = i + 1;
  return (Math.sin(h * 0.58) * (0.75 + 0.25 * Math.cos(h * 0.24))) / h;
});

const hz = (note: number): number => 440 * 2 ** ((note - 69) / 12);
const env = (t: number, attack: number, decay: number): number =>
  Math.min(1, t / attack) * Math.exp(-t / decay);
const smoothing = (frequency: number): number => 1 - Math.exp(-TAU * frequency * DT);

function noise(seed: number): Noise {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  };
}

function mix(
  out: Stereo,
  at: number,
  length: number,
  sample: (t: number) => number,
  pan = 0,
): void {
  const left = Math.sqrt((1 - pan) * 0.5);
  const right = Math.sqrt((1 + pan) * 0.5);
  const start = Math.round(at * KILL_TONE_RATE);
  const end = Math.min(out[0].length - start, Math.floor(length * KILL_TONE_RATE));
  for (let i = 0; i < end; i++) {
    const value = sample(i / KILL_TONE_RATE) * Math.min(1, (end - i) / (KILL_TONE_RATE * 0.014));
    const index = start + i;
    out[0][index] = (out[0][index] ?? 0) + value * left;
    out[1][index] = (out[1][index] ?? 0) + value * right;
  }
}

function grain(
  out: Stereo,
  random: Noise,
  at: number,
  length: number,
  low: number,
  high: number,
  gain: number,
  decay: number,
  pan: number,
): void {
  const a = smoothing(high);
  const b = smoothing(low);
  let upper = 0;
  let lower = 0;
  mix(
    out,
    at,
    length,
    (t) => {
      upper += a * (random() - upper);
      lower += b * (upper - lower);
      return (upper - lower) * gain * env(t, 0.0015, decay);
    },
    pan,
  );
}

function fracture(out: Stereo, random: Noise, at: number, gain: number): void {
  const fast = smoothing(6300);
  const slow = smoothing(780);
  let high = 0;
  let low = 0;
  mix(out, at, 0.043, (t) => {
    high += fast * (random() - high);
    low += slow * (high - low);
    return Math.tanh((high - low) * 5) * gain * env(t, 0.0008, 0.009);
  });
}

function pulse(
  out: Stereo,
  at: number,
  length: number,
  from: number,
  to: number,
  gain: number,
  fall: number,
): void {
  mix(out, at, length, (t) => {
    const phase = TAU * (to * t + (from - to) * 0.023 * (1 - Math.exp(-t / 0.023)));
    return Math.tanh(1.4 * Math.sin(phase)) * gain * env(t, 0.003, fall);
  });
}

function forgeHit(out: Stereo, random: Noise, at: number, gain: number, length: number): void {
  pulse(out, at, length, 194, 41, gain * 0.76, length * 0.25);
  fracture(out, random, at, gain * 0.48);
  grain(out, random, at + 0.009, 0.049, 1800, 10500, gain * 0.49, 0.01, -0.28);
  grain(out, random, at + 0.016, Math.min(length, 0.11), 180, 2150, gain * 0.76, 0.028, 0.29);
}

function ember(
  out: Stereo,
  at: number,
  note: number,
  gain: number,
  length: number,
  pan = 0,
  detune = 1,
): void {
  const f = hz(note) * detune;
  mix(
    out,
    at,
    length,
    (t) => {
      const phase = TAU * f * (t - 0.0016 * (1 - Math.exp(-t / 0.027)));
      const grit = Math.exp(-t / 0.1);
      const modulator = Math.sin(phase * 1.47) * (0.17 + 0.91 * grit);
      const core =
        0.71 * Math.sin(phase + modulator) +
        0.42 * Math.sin(phase * 2 + 0.31) +
        grit * (0.22 * Math.sin(phase * 3.71) + 0.11 * Math.sin(phase * 6.2));
      return (
        gain *
        Math.tanh(core * 1.95) *
        (0.9 + 0.1 * Math.sin(77 * t + 0.4)) *
        env(t, 0.005, length * 0.32)
      );
    },
    pan,
  );
}

function forgeStage(out: Stereo, stage: KillStage): void {
  const random = noise(SEEDS[stage]);
  if (stage !== 4) {
    const root = ROOTS[stage] + 12;
    const tail = TAILS[stage];
    forgeHit(out, random, 0.004, 0.83, 0.17 + stage * 0.027);
    ember(out, 0.017, root, 0.46, tail, -0.12);
    ember(out, 0.025, root + 12, 0.16 + 0.018 * stage, tail * 0.68, 0.25, 1.003);
    return;
  }
  for (const [at, note, gain, length, pan] of RIFF) {
    forgeHit(out, random, at, gain, length);
    ember(out, at + 0.008, note, gain * 0.92, length + 0.016, pan);
    ember(out, at + 0.011, note - 12, gain * 0.23, length, -pan * 0.6);
  }
  const impact = 0.624;
  fracture(out, random, impact, 1.24);
  pulse(out, impact, 0.34, 201, 36, 1.19, 0.088);
  pulse(out, impact + 0.009, 0.31, 89, 36, 0.58, 0.1);
  grain(out, random, impact + 0.006, 0.081, 140, 2750, 1.27, 0.022, -0.18);
  grain(out, random, impact + 0.023, 0.19, 90, 1060, 0.63, 0.051, 0.24);
  ember(out, impact + 0.012, 38, 0.51, 0.37);
  ember(out, impact + 0.017, 45, 0.31, 0.346, -0.53, 0.996);
  ember(out, impact + 0.018, 50, 0.43, 0.355, 0.49, 1.004);
  ember(out, impact + 0.023, 53, 0.19, 0.29, -0.24);
}

/** Picked strings sharing a saturating amp and a small speaker filter. */
function guitar(
  out: Stereo,
  at: number,
  notes: readonly [number, ...number[]],
  gain: number,
  length: number,
  pan: number,
  detune = 1,
  muted = false,
): void {
  const stringLevels = [1, 0.68, 0.46];
  const strings = notes.map((note, i) => ({
    f: hz(note) * detune,
    delay: i * 0.0036,
    level: stringLevels[i] ?? 0,
  }));
  const hp = smoothing(78);
  const lp = smoothing(3750);
  const pick = noise(314159265 + notes[0] * 265443);
  let low = 0;
  let speaker = 0;
  mix(
    out,
    at,
    length,
    (t) => {
      let stringsIn = 0;
      for (const string of strings) {
        const s = t - string.delay;
        if (s < 0) continue;
        const slide = -0.00053 * (1 - Math.exp(-s / 0.018));
        const phase = TAU * string.f * (s + slide);
        const harmonicDecay = Math.exp(-s * (muted ? 1.04 : 0.7));
        let decay = Math.exp(-s * (muted ? 7.8 : 2.6)) * harmonicDecay;
        // sin((h + 1) * phase) from the two previous harmonics.
        const recurrence = 2 * Math.cos(phase);
        let previous = 0;
        let sine = Math.sin(phase);
        let pluck = 0;
        for (const weight of PICKUP) {
          pluck += sine * weight * decay;
          const next = recurrence * sine - previous;
          previous = sine;
          sine = next;
          decay *= harmonicDecay;
        }
        stringsIn += pluck * string.level * Math.min(1, s / 0.0028);
      }
      const amp = Math.tanh((stringsIn + pick() * 0.1 * env(t, 0.001, 0.006)) * 2.65);
      low += hp * (amp - low);
      speaker += lp * (amp - low - speaker);
      return speaker * gain * Math.min(1, (length - t) / (muted ? 0.027 : 0.061));
    },
    pan,
  );
}

function guitarStage(out: Stereo, stage: KillStage): void {
  if (stage !== 4) {
    const root = ROOTS[stage];
    const chord = [root, root + 7, root + 12] as const;
    guitar(out, 0.027, chord, 0.4, 0.14 + stage * 0.036, -0.38, 0.997, true);
    guitar(out, 0.031, chord, 0.32, 0.13 + stage * 0.032, 0.4, 1.004, true);
    return;
  }
  for (const [, note, , , , at, length, pan] of RIFF) {
    guitar(out, at, [note], 0.47, length, pan, 1, true);
    guitar(out, at + 0.003, [note - 12, note - 5], 0.23, length, -pan * 0.77, 1.002, true);
  }
  guitar(out, 0.635, [38, 45, 50], 0.53, 0.39, -0.64, 0.996);
  guitar(out, 0.641, [38, 45, 50], 0.49, 0.383, 0.64, 1.004);
  guitar(out, 0.652, [62], 0.22, 0.332, 0.05);
}

export function renderKillTone(stage: KillStage): KillToneSamples {
  const frames = Math.ceil(KILL_TONE_RATE * (stage === 4 ? 1.19 : 0.88));
  const out: Stereo = [new Float64Array(frames), new Float64Array(frames)];
  forgeStage(out, stage);
  for (const channel of out) {
    for (let i = 0; i < frames; i++) channel[i] = (channel[i] ?? 0) * 0.83;
  }
  guitarStage(out, stage);

  const taps =
    stage === 4
      ? ([
          [0.023, 0.1, true],
          [0.053, 0.064, false],
          [0.088, 0.04, true],
        ] as const)
      : ([
          [0.021, 0.075, true],
          [0.049, 0.04, false],
        ] as const);
  const dry = [out[0].slice(), out[1].slice()] as const;
  for (const [seconds, gain, cross] of taps) {
    const offset = Math.round(seconds * KILL_TONE_RATE);
    for (const [ch, other] of [
      [0, 1],
      [1, 0],
    ] as const) {
      const input = dry[cross ? other : ch];
      for (let i = offset; i < frames; i++) {
        out[ch][i] = (out[ch][i] ?? 0) + (input[i - offset] ?? 0) * gain;
      }
    }
  }
  for (const channel of out) {
    for (let i = 0; i < frames; i++) {
      const sample = (channel[i] ?? 0) * GAINS[stage];
      const level = Math.abs(sample);
      channel[i] =
        level <= 0.72 ? sample : Math.sign(sample) * (0.72 + 0.2 * Math.tanh((level - 0.72) / 0.2));
    }
  }
  return [Float32Array.from(out[0]), Float32Array.from(out[1])];
}
