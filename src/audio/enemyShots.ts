import { boom, crunch, hiss, type Out } from './voices';

/**
 * Other players' shots in two layers (2026-11-14: "hear the enemies better, sounds more
 * real by distance"). The near layer is the shot as it sounds close by: a hard click with
 * real highs, the crack, the body. The far layer is what is left of it a block or more
 * away: no click, a soft-edged thud and a long rolling tail that is mostly room. The
 * spatial mix fades from one to the other with distance (`nearMix` in hearing.ts), so a
 * far fight sounds far even before it gets quiet.
 */

export function enemyShotNear(o: Out, t: number, i: number): void {
  hiss(o, t, 'highpass', 6500, 4500, 0.28 * i, 0.012);
  crunch(o, t, 2400, 0.4 * i, 0.08, 0.6);
  boom(o, t, 120, 40, 0.45 * i, 0.14, 0.4);
  hiss(o, t + 0.02, 'lowpass', 1200, 200, 0.18 * i, 0.3, 1);
}

export function enemyShotFar(o: Out, t: number, i: number): void {
  hiss(o, t, 'lowpass', 900, 160, 0.34 * i, 0.4, 0.9, 0.008);
  boom(o, t, 85, 32, 0.3 * i, 0.2, 0.6);
  hiss(o, t + 0.06, 'lowpass', 520, 90, 0.16 * i, 1.0, 1, 0.05);
}

export function enemySmgNear(o: Out, t: number, i: number): void {
  hiss(o, t, 'highpass', 7000, 5000, 0.2 * i, 0.008);
  crunch(o, t, 2000, 0.28 * i, 0.045, 0.4);
  boom(o, t, 140, 50, 0.25 * i, 0.06);
}

export function enemySmgFar(o: Out, t: number, i: number): void {
  hiss(o, t, 'lowpass', 800, 220, 0.24 * i, 0.12, 0.7, 0.005);
  boom(o, t, 95, 40, 0.2 * i, 0.08, 0.4);
}

export function enemySniperNear(o: Out, t: number, i: number): void {
  hiss(o, t, 'highpass', 6000, 3800, 0.34 * i, 0.018);
  crunch(o, t, 3000, 0.55 * i, 0.12, 0.7);
  boom(o, t, 100, 30, 0.6 * i, 0.28, 0.5);
  hiss(o, t + 0.03, 'lowpass', 1500, 150, 0.22 * i, 0.6, 1);
}

export function enemySniperFar(o: Out, t: number, i: number): void {
  hiss(o, t, 'lowpass', 1100, 200, 0.3 * i, 0.25, 0.8, 0.006);
  boom(o, t, 70, 25, 0.5 * i, 0.45, 0.8);
  hiss(o, t + 0.04, 'lowpass', 700, 80, 0.24 * i, 1.5, 1, 0.03);
}
