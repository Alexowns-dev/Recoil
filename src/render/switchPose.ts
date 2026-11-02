/** s the old gun takes to go down before the new one comes up (render only, v3 M29). */
export const HOLSTER_TIME = 0.1;
/** easeOutBack overshoot: the new gun swings a little past its rest and settles. */
const BACK = 1.6;

/** Offsets of the first-person gun from its rest pose (m and radians). */
export interface SwitchPose {
  x: number;
  y: number;
  pitch: number;
  yaw: number;
  roll: number;
}

/**
 * The weapon switch (v3 M29 playtest: "cleaner, more modern"), like current shooters: the
 * old gun drops away down and to the right with a roll (`holster`, t 0..1, eased in), then
 * the new one swings up from below, turned in, and settles with a small overshoot
 * (`draw`, t 0..1, eased out with a back curve). Writes into `out`.
 */
export function switchPose(phase: 'holster' | 'draw', t: number, out: SwitchPose): SwitchPose {
  const k = Math.max(0, Math.min(1, t));
  if (phase === 'holster') {
    const e = k * k;
    out.x = 0.07 * e;
    out.y = -0.2 * e;
    out.pitch = -0.65 * e;
    out.yaw = 0.15 * e;
    out.roll = -0.6 * e;
    return out;
  }
  const u = k - 1;
  const back = 1 + (BACK + 1) * u * u * u + BACK * u * u;
  const away = 1 - back;
  out.x = 0.04 * away;
  out.y = -0.2 * away;
  out.pitch = -0.8 * away;
  out.yaw = 0.25 * away;
  out.roll = 0.5 * away * (1 - k);
  return out;
}
