/**
 * All game values. Single source of truth (SPEC section 4, rule 5).
 * Times are given in seconds and converted to whole ticks with `secondsToTicks`.
 */
export const TICK_RATE = 60;
export const TICK_DT = 1 / TICK_RATE;

export function secondsToTicks(seconds: number): number {
  return Math.round(seconds * TICK_RATE);
}

export interface BodyConfig {
  /** Collision box width and depth in meters. */
  width: number;
  height: number;
  crouchHeight: number;
  eyeHeight: number;
  crouchEyeHeight: number;
}

export interface GameConfig {
  body: BodyConfig;
}

export const defaultConfig: GameConfig = {
  body: {
    width: 0.8,
    height: 1.8,
    crouchHeight: 1.0,
    eyeHeight: 1.6,
    crouchEyeHeight: 0.8,
  },
};
