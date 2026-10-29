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
  /** m/s; walking speed on the ground. */
  groundMaxSpeed: number;
  /** m/s; ground speed while sprinting forward (M10). */
  sprintMaxSpeed: number;
  /** m/s; wish speed for air control and air strafing (the pre-M10 ground speed). */
  airMaxSpeed: number;
  /** Ground acceleration above walking speed while sprinting: the sprint builds up (M11). */
  sprintAccel: number;
  /**
   * Friction while still pushing a direction but faster than the wish speed (up to sprint
   * speed), e.g. after releasing Shift: a short glide instead of a brake (M11).
   */
  coastFriction: number;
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
  /** m/s added along the velocity when a slide starts (M10). */
  slideBoost: number;
  /** deg/s a slide turns toward the move keys' direction (no speed gain, M11). */
  slideSteerRate: number;
  /** Ground friction while sliding (instead of `friction`). */
  slideFriction: number;
  /** s */
  slideDuration: number;
  /** s; after a slide ends, before the next may start. */
  slideCooldown: number;
  /**
   * Ground friction for `knockbackTime` s after being hit, so knockback still slides a body
   * toward the edge although normal friction stops it fast (M15).
   */
  knockbackFriction: number;
  knockbackTime: number;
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
    // M15, "grounded" pass after the M14 playtest (CoD/Valorant feel, less glide, less pace):
    // speeds 6.2 / 8.5 / 7.6 -> 5.6 / 7.4 / 6.6; accel 10 -> 14, friction 6 -> 9, stop speed
    // 2.5 -> 4 (stop in ~0.15 s); sprint accel 6.3 -> 12; no coasting after sprint (2 -> 9);
    // gravity 20 -> 22 and
    // jump 6.5 -> 6.8 (same height, shorter airtime); air accel 12 -> 8; no auto-hop;
    // slide 7.5 / 1.2 / 0.45 / 1 s -> 6.6 / 1.6 / 0.7 / 0.8 s (short and punchy).
    groundMaxSpeed: 5.6,
    sprintMaxSpeed: 7.4,
    airMaxSpeed: 6.6,
    sprintAccel: 12,
    coastFriction: 9,
    groundAccel: 14,
    friction: 9,
    stopSpeed: 4,
    gravity: 22,
    jumpVelocity: 6.8,
    airAccel: 8,
    airWishSpeedCap: 0.8,
    softCapSpeed: 20,
    softCapRate: 1.5,
    coyoteTime: 0.1,
    jumpBuffer: 0.1,
    autoHop: false,
    crouchMaxSpeed: 3,
    slideMinSpeed: 6.6,
    slideBoost: 1.6,
    slideSteerRate: 90,
    slideFriction: 0.7,
    slideDuration: 0.8,
    slideCooldown: 0.4,
    knockbackFriction: 2,
    knockbackTime: 0.35,
  },
  weapon: {
    range: 150,
    fireInterval: 0.42,
    recoilImpulse: 9,
    impactImpulse: 6,
    impactUp: 2.5,
    maxCharges: 2,
    damage: 34,
    headDamage: 50,
    maxHp: 100,
  },
  rules: {
    dummyRespawnDelay: 3,
    duelDuration: 60,
    duelRespawnDelay: 1.5,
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

/** Bot skill (SPEC M7). Bots obey the same sim; these only limit how well they play. */
export interface BotDifficulty {
  /** s from first sight until the bot reacts (aims and shoots). */
  reaction: number;
  /** deg, spread of the aim error (re-rolled a few times per second). */
  aimError: number;
  /** deg/s the bot can turn its view. */
  turnRate: number;
  /** deg: fires when its aim is this close to where it wants to aim. */
  fireCone: number;
  /** m above the target's feet it aims at (head zone starts at 1.45 m). */
  aimHeight: number;
  /** Side-steps while fighting. */
  strafe: boolean;
  /** Share of the fight spent side-stepping; the rest it stands to shoot (like a human). */
  strafeDuty: number;
  /** Chance per tick to hop while fighting (0..1); with auto-hop held it bunny-hops. */
  hopChance: number;
  /** m: the distance band it tries to keep while fighting. */
  rangeMin: number;
  rangeMax: number;
  /** s: it aims where the target was this long ago (a human tracks with a lag). */
  trackLag: number;
  /** Extra aim error while the bot itself runs (fraction of aimError at full speed). */
  moveSpread: number;
  /** Chance per tick to slide while sprinting along its way (0..1, rare). */
  slideChance: number;
}

export type BotLevel = 'easy' | 'medium' | 'hard';

export const botDifficulties: Record<BotLevel, BotDifficulty> = {
  // M12 playtest: all three easier and more human (user request, 2026-10-29). Before:
  // easy 0.45 s / 6 deg / 180 deg/s, medium 0.35 / 4.5 / 300, hard 0.22 / 1.8 / 600.
  easy: {
    reaction: 0.6,
    aimError: 8,
    turnRate: 150,
    fireCone: 4,
    aimHeight: 1.0,
    strafe: false,
    strafeDuty: 0,
    hopChance: 0,
    rangeMin: 6,
    rangeMax: 16,
    trackLag: 0.2,
    moveSpread: 0.6,
    slideChance: 0,
  },
  medium: {
    reaction: 0.48,
    aimError: 5.5,
    turnRate: 230,
    fireCone: 3,
    aimHeight: 1.15,
    strafe: true,
    strafeDuty: 0.5,
    hopChance: 0.006,
    rangeMin: 7,
    rangeMax: 14,
    trackLag: 0.12,
    moveSpread: 0.3,
    slideChance: 0.002,
  },
  hard: {
    reaction: 0.32,
    aimError: 3.5,
    turnRate: 380,
    fireCone: 2.5,
    aimHeight: 1.3,
    strafe: true,
    strafeDuty: 0.75,
    hopChance: 0.02,
    rangeMin: 8,
    rangeMax: 13,
    trackLag: 0.08,
    moveSpread: 0.25,
    slideChance: 0.004,
  },
};
