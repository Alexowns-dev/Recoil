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
}

const DEFAULT: Reach = { far: 60, half: 10 };
const REACH: Partial<Record<SoundName, Reach>> = {
  enemyStep: { far: 30, half: 9 },
  enemyKnife: { far: 18, half: 5 },
  enemyShot: { far: 170, half: 22 },
  enemySmg: { far: 150, half: 20 },
  enemySniper: { far: 280, half: 45 },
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
