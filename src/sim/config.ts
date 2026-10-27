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

export interface MovementConfig {
  /** m/s */
  groundMaxSpeed: number;
  groundAccel: number;
  friction: number;
  /** m/s; below this speed friction acts as if moving at this speed, so you stop quickly. */
  stopSpeed: number;
  /** m/s^2 */
  gravity: number;
  /** m/s */
  jumpVelocity: number;
  airAccel: number;
  /** m/s; cap on the wish speed used for the "missing speed" check in the air. */
  airWishSpeedCap: number;
  /** m/s; horizontal speed above this decays. */
  softCapSpeed: number;
  /** 1/s; fraction of the excess above `softCapSpeed` removed per second. */
  softCapRate: number;
  /** s */
  coyoteTime: number;
  /** s */
  jumpBuffer: number;
  /** Holding jump re-jumps on landing. */
  autoHop: boolean;
}

export interface GameConfig {
  body: BodyConfig;
  movement: MovementConfig;
}

export const defaultConfig: GameConfig = {
  body: {
    width: 0.8,
    height: 1.8,
    crouchHeight: 1.0,
    eyeHeight: 1.6,
    crouchEyeHeight: 0.8,
  },
  movement: {
    groundMaxSpeed: 8,
    groundAccel: 10,
    friction: 6,
    stopSpeed: 2.5,
    gravity: 20,
    jumpVelocity: 6.5,
    airAccel: 12,
    airWishSpeedCap: 0.8,
    softCapSpeed: 20,
    softCapRate: 1.5,
    coyoteTime: 0.1,
    jumpBuffer: 0.1,
    autoHop: true,
  },
};

export function cloneConfig(config: GameConfig): GameConfig {
  return { body: { ...config.body }, movement: { ...config.movement } };
}
