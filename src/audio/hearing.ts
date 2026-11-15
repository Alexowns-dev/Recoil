import type { SoundName } from './synth';

/**
 * How far each sound of another player carries (v4 M36 playtest: "far away you should not
 * hear them at all, closer louder, like good shooters"). Steps fade out over a short way,
 * pistol and SMG fire a block or two, the sniper across half the island; a knife only up
 * close. Unknown sounds use the default.
 */
export interface Reach {
  /** m beyond which the sound is not played at all. */
  far: number;
  /** m at which it still plays at about half strength (the loudness curve's knee). */
  half: number;
  /** s a spatial voice stays taken by it (its longest envelope, 2026-11-14). */
  hold: number;
  /** The sound's far layer: shots fade into it with distance (`nearMix`). */
  layer?: SoundName;
  /** m above the sound's point that the occlusion rays aim at (a step: the runner's chest). */
  lift?: number;
}

const DEFAULT: Reach = { far: 60, half: 10, hold: 0.6 };
const REACH: Partial<Record<SoundName, Reach>> = {
  // 2026-11-14 ("hear the enemies better"): steps 30 -> 40 m, knee 9 -> 12 m.
  enemyStep: { far: 40, half: 12, hold: 0.1, lift: 0.9 },
  enemySlide: { far: 35, half: 10, hold: 0.4, lift: 0.8 },
  enemyKnife: { far: 18, half: 5, hold: 0.2 },
  enemyShot: { far: 170, half: 22, hold: 1.2, layer: 'enemyShotFar' },
  enemySmg: { far: 150, half: 20, hold: 0.35, layer: 'enemySmgFar' },
  enemySniper: { far: 280, half: 45, hold: 1.65, layer: 'enemySniperFar' },
  // Island life: animals, the bell across the island, the storm's thunder from far away.
  gullCry: { far: 90, half: 16, hold: 0.6 },
  gullFlap: { far: 40, half: 8, hold: 0.6 },
  whaleSong: { far: 420, half: 90, hold: 3.6 },
  whaleSpout: { far: 260, half: 50, hold: 1.6 },
  bell: { far: 650, half: 110, hold: 4.4 },
  fireLight: { far: 90, half: 16, hold: 1.2 },
  beacon: { far: 900, half: 160, hold: 3.6 },
  quack: { far: 130, half: 22, hold: 0.3 },
  splash: { far: 60, half: 10, hold: 0.6 },
  eggPop: { far: 70, half: 12, hold: 0.8 },
  thunder: { far: 2400, half: 500, hold: 4 },
  foxYip: { far: 60, half: 12, hold: 0.4 },
  dig: { far: 30, half: 6, hold: 1 },
  saucerHum: { far: 140, half: 22, hold: 3.1 },
  saucerLift: { far: 90, half: 16, hold: 1.6 },
};

export function reachOf(name: SoundName): Reach {
  return REACH[name] ?? DEFAULT;
}

/**
 * Loudness 0..1 of a sound `d` m away: close to full nearby, half at `half`, falling to
 * silence at `far` (an inverse-distance law shaped so it really reaches zero).
 */
export function loudness(d: number, r: Reach): number {
  if (d >= r.far) return 0;
  const inverse = r.half / (r.half + Math.max(0, d));
  const edge = 1 - d / r.far;
  return Math.min(1, inverse * 2) * edge * edge;
}

/** Hz of the low-pass at `d` m: distant sounds lose their highs, like through air. */
export function muffle(d: number, r: Reach): number {
  const k = Math.max(0, 1 - d / r.far);
  return 700 + 17000 * k * k * k;
}

function smoothstep(a: number, b: number, x: number): number {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
}

/** Share 1..0 of the near layer at `d` m: all near up to 12 % of the reach, all far from 45 %. */
export function nearMix(d: number, r: Reach): number {
  return 1 - smoothstep(0.12 * r.far, 0.45 * r.far, d);
}

/**
 * Gain of the room send at `d` m (1 = as an own sound): far sounds keep more of their
 * echo than their bang, which is most of what makes them sound far.
 */
export function wetness(d: number, r: Reach): number {
  return 0.8 + 1.7 * Math.min(1, d / (0.5 * r.far));
}

/**
 * -1..1, how far to the listener's right a sound is (1: straight right, -1: left) from its
 * offset (`dx`, `dz`) and the listener's facing (`fx`, `fz`) on the ground plane.
 */
export function lateral(dx: number, dz: number, fx: number, fz: number): number {
  const d = Math.hypot(dx, dz);
  const f = Math.hypot(fx, fz);
  if (d < 0.5 || f < 1e-6) return 0;
  return (dx * -fz + dz * fx) / (d * f);
}

/**
 * 0..1, how much a sound is behind the listener (1: straight behind) from its offset
 * (`dx`, `dz`) and the listener's facing (`fx`, `fz`), both on the ground plane.
 */
export function behindness(dx: number, dz: number, fx: number, fz: number): number {
  const d = Math.hypot(dx, dz);
  const f = Math.hypot(fx, fz);
  if (d < 0.5 || f < 1e-6) return 0;
  return Math.max(0, -(dx * fx + dz * fz) / (d * f));
}

/** Hz the low-pass may let through straight behind (the head's shadow). */
const BEHIND_CUTOFF = 4500;
/** Hz through a wall. */
const WALL_CUTOFF = 900;

/**
 * The low-pass at `cutoff` Hz (air), darkened further by being behind (0..1, a front/back
 * cue HRTF alone gives weakly) and by walls in between (`occlusion` 0..1).
 */
export function shade(cutoff: number, behind: number, occlusion: number): number {
  let c = Math.min(cutoff, 20000 - (20000 - BEHIND_CUTOFF) * behind);
  if (occlusion > 0) c = c + (Math.min(c, WALL_CUTOFF) - c) * occlusion;
  return c;
}

/**
 * Gain behind walls (down to -5 dB). Being behind costs no gain of ours: the HRTF already
 * takes about 3-5 dB there, and a threat behind you must not go missing.
 */
export function shadeGain(occlusion: number): number {
  return 1 - 0.44 * occlusion;
}
