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
  /** m at the top of the hit box that count as the head (feedback only, damage from M7). */
  headZone: number;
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
  /** m/s; ground speed limit while crouched (not sliding). */
  crouchMaxSpeed: number;
  /** m/s; minimum horizontal speed to start a slide. */
  slideMinSpeed: number;
  /** Ground friction while sliding (instead of `friction`). */
  slideFriction: number;
  /** s */
  slideDuration: number;
  /** s; after a slide ends, before the next may start. */
  slideCooldown: number;
  /** m; max gap between body side and wall for a wall-kick. */
  wallKickRange: number;
  /** m/s; push away from the wall. */
  wallKickImpulse: number;
  /** m/s; vertical speed is raised to at least this. */
  wallKickMinUpSpeed: number;
}

export interface WeaponConfig {
  /** m; hitscan reach. */
  range: number;
  /** s between shots. */
  fireInterval: number;
  /** m/s; pushes the shooter opposite to the view direction (costs 1 charge). */
  recoilImpulse: number;
  /** m/s; pushes a hit entity along the shot direction. */
  impactImpulse: number;
  /** m/s; extra upward push on a hit entity. */
  impactUp: number;
  /** Kick charge capacity (SPEC 5.7). */
  maxCharges: number;
  /** Hit points per body hit (SPEC 5.7: 3 hits kill). */
  damage: number;
  /** Hit points per head hit (user decision for M7: 2 head hits kill). */
  headDamage: number;
  maxHp: number;
}

/** Game mode rules (applied by `src/game/modes`, not by the world step). */
export interface RulesConfig {
  /** s after a dummy falls below killY until it reappears at its spawn. */
  dummyRespawnDelay: number;
  /** s per duel (SPEC M7). */
  duelDuration: number;
  /** s from a kill or ring-out until the respawn. */
  duelRespawnDelay: number;
}

export interface GameConfig {
  body: BodyConfig;
  movement: MovementConfig;
  weapon: WeaponConfig;
  rules: RulesConfig;
}

export const defaultConfig: GameConfig = {
  body: {
    width: 0.8,
    height: 1.8,
    crouchHeight: 1.0,
    eyeHeight: 1.6,
    crouchEyeHeight: 0.8,
    headZone: 0.35,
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
    crouchMaxSpeed: 3,
    slideMinSpeed: 6,
    slideFriction: 0.6,
    slideDuration: 1.0,
    slideCooldown: 0.4,
    wallKickRange: 0.35,
    wallKickImpulse: 5,
    wallKickMinUpSpeed: 5.5,
  },
  weapon: {
    range: 150,
    fireInterval: 0.35,
    recoilImpulse: 9,
    impactImpulse: 7,
    impactUp: 2.5,
    maxCharges: 2,
    damage: 34,
    headDamage: 50,
    maxHp: 100,
  },
  rules: {
    dummyRespawnDelay: 3,
    duelDuration: 60,
    duelRespawnDelay: 1,
  },
};

export function cloneConfig(config: GameConfig): GameConfig {
  return {
    body: { ...config.body },
    movement: { ...config.movement },
    weapon: { ...config.weapon },
    rules: { ...config.rules },
  };
}
