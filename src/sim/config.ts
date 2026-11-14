/**
 * All game values. Single source of truth (SPEC section 4, rule 5).
 * Times are given in seconds and converted to whole ticks with `secondsToTicks`.
 */
export const TICK_RATE = 60;
export const TICK_DT = 1 / TICK_RATE;

/** Multi-opponent fights: seconds committed to a visible target before reconsidering. */
export const BOT_TARGET_HOLD = 0.8;

/** Match limits in seconds, shared by the lobby and offline/online match setup. */
export const ARENA_ROUND_SECONDS: Readonly<
  Record<string, Readonly<{ duel: number; brawl: number; tdm: number }>>
> = {
  'duel-1': { duel: 120, brawl: 300, tdm: 600 },
  'duel-2': { duel: 120, brawl: 300, tdm: 600 },
  'duel-3': { duel: 180, brawl: 360, tdm: 600 },
  foundry: { duel: 240, brawl: 480, tdm: 600 },
  freighter: { duel: 240, brawl: 480, tdm: 600 },
  'hollow-farm': { duel: 240, brawl: 480, tdm: 600 },
  'skyline-hotel': { duel: 240, brawl: 480, tdm: 600 },
};

export function secondsToTicks(seconds: number): number {
  return Math.round(seconds * TICK_RATE);
}

export interface BodyConfig {
  /** Collision box width and depth in meters. */
  width: number;
  height: number;
  crouchHeight: number;
  /**
   * m: height of the hit box while crouched or sliding (v3 M29 playtest). Taller than the
   * collision box: the crouched figure's head is there, and shots at it must count.
   */
  crouchHitHeight: number;
  eyeHeight: number;
  crouchEyeHeight: number;
  /** m at the top of the hit box that count as the head. */
  headZone: number;
  /** m: the head is a column this wide around the body's axis (the box itself is wider). */
  headRadius?: number;
  /** m below the head that count as the shoulders. */
  shoulderZone?: number;
  /** m above the feet that count as the legs (standing; a crouch scales it). */
  legHeight?: number;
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
  /**
   * Bunny-hop fatigue (fights only, v3 M31 playtest): a jump within `landingTime` of a
   * landing is a chained hop. The first `hopFreeHops` are full; each further one jumps
   * `hopJumpLoss` lower (down to `hopMinJump` of the jump) and keeps only `1 - hopSpeedLoss`
   * of its speed above sprint speed. Every `hopRecover` s without a chained hop one step
   * comes back; below the free hops the chain resets.
   */
  hopFatigue: boolean;
  hopFreeHops: number;
  hopJumpLoss: number;
  hopMinJump: number;
  hopSpeedLoss: number;
  hopRecover: number;
  /** m/s; ground speed limit while crouched (not sliding). */
  crouchMaxSpeed: number;
  /** m/s; minimum horizontal speed to start a slide. */
  slideMinSpeed: number;
  /**
   * The slide (v3 M29, like Neon's in Valorant): a burst at `slideSpeed` m/s along the move
   * keys' direction, held for `slideHold` s, then eased down to `slideEndSpeed` until
   * `slideDuration` s. Committed: it runs its course; a jump carries its speed away.
   */
  slideSpeed: number;
  slideHold: number;
  slideEndSpeed: number;
  /** s */
  slideDuration: number;
  /** s; after a slide ends, before the next may start. */
  slideCooldown: number;
  /** Slides in stock, and the s one takes to come back. */
  slideCharges: number;
  slideRecharge: number;
  /** Practice (playground, time trial): slides cost no charge (v3 M30 playtest). */
  infiniteSlides: boolean;
  /**
   * A slide entered faster than `slideSpeed` (out of a recoil boost, v3 M30 playtest) keeps
   * its momentum: no burst profile, only this ground friction, for up to
   * `slideMomentumTime` s or until it is down to `slideEndSpeed`.
   */
  slideMomentumFriction: number;
  slideMomentumTime: number;
  /**
   * After a landing, while a move key is held: this ground friction for `landingTime` s,
   * so a landing flows on instead of braking hard (v3 M29).
   */
  landingFriction: number;
  landingTime: number;
  /**
   * Ground friction for `knockbackTime` s after being hit, so knockback still slides a body
   * toward the edge although normal friction stops it fast (M15).
   */
  knockbackFriction: number;
  knockbackTime: number;
}

/** What every weapon shares (the guns themselves are in `GameConfig.guns`, M16). */
export interface WeaponConfig {
  /** m; hitscan reach. */
  range: number;
  /** Kick charge capacity (SPEC 5.7). */
  maxCharges: number;
  maxHp: number;
  /** Magazines never empty (practice modes); duels turn it off (M16). */
  infiniteAmmo: boolean;
}

/** Weapon slots (M16). The InputCmd asks for one with `selectWeaponBits`. */
export const WeaponId = { pistol: 0, sniper: 1, smg: 2, knife: 3 } as const;
export type WeaponId = (typeof WeaponId)[keyof typeof WeaponId];
export const WEAPON_COUNT = 4;

/** One gun (M16). Angles in degrees, times in seconds, distances in meters. */
export interface GunConfig {
  /** s between shots (holding the trigger fires again when ready). */
  fireInterval: number;
  /** Hit points per hit on the body / head / shoulders / legs (`hitZones.ts`). */
  damage: number;
  headDamage: number;
  shoulderDamage?: number;
  legDamage?: number;
  /** m: damage falls off linearly from `falloffStart` to `falloffEnd`, down to `falloffMin`. */
  falloffStart: number;
  falloffEnd: number;
  falloffMin: number;
  /** m/s; pushes the shooter opposite to the view direction. */
  recoilImpulse: number;
  /** Extra recoil (m/s) when the shot hits an upward-facing level surface. */
  groundRecoilBonus?: number;
  /** The push needs and spends a kick charge (else every shot pushes a little, no charge). */
  usesCharge: boolean;
  /**
   * How many bodies a shot goes through and on to the next (v3 M31 playtest; 0: it stops in
   * the first), and the share of damage and push left after each. Walls stop it.
   */
  pierce: number;
  pierceDamage: number;
  /** m/s; pushes a hit entity along the shot direction, plus `impactUp` upward. */
  impactImpulse: number;
  impactUp: number;
  magazine: number;
  reloadTime: number;
  /** s from selecting the gun until it can fire. */
  switchTime: number;
  /** s to aim down sights (right mouse); the scope is precise once fully in. */
  adsTime: number;
  /** Spread cone (deg) from the hip, aimed, extra at full sprint speed and in the air. */
  hipSpread: number;
  adsSpread: number;
  moveSpread: number;
  airSpread: number;
  /** Ground speed factor while fully aimed. */
  adsMoveFactor: number;
  /** View kick per shot (deg, up), and the sideways sway of the spray pattern (deg). */
  punchPitch: number;
  punchYaw: number;
  /** Shots of a spray that kick fully; later ones kick `punchLate` of it. */
  punchShots: number;
  punchLate: number;
  /** deg/s the view kick returns after `recoveryDelay` s without a shot. */
  punchRecovery: number;
  recoveryDelay: number;
  /** Melee (the knife, M22): no rounds, no spread, reach `range` m. */
  melee?: boolean;
  /** Enables the aim-button melee attack. Absent in older replay configurations. */
  secondaryAttack?: boolean;
  /** m; hitscan reach of this weapon (default `weapon.range`). */
  range?: number;
  /** Ground speed factor while held (the knife runs a little faster). */
  moveFactor?: number;
}

/** Game mode rules (applied by `src/game/modes`, not by the world step). */
export interface RulesConfig {
  /** s after a dummy falls below killY until it reappears at its spawn. */
  dummyRespawnDelay: number;
  /** s per duel (SPEC M7). */
  duelDuration: number;
  /** s from a kill or ring-out until the respawn. */
  duelRespawnDelay: number;
  /** s a respawned duelist takes no damage (ends early when it fires; M22). */
  spawnProtection: number;
  /** Brawl (v2 M24): kills that win, its time limit (s), the respawn delay (s). */
  brawlKills: number;
  brawlDuration: number;
  brawlRespawnDelay: number;
  /** Team Deathmatch (v3 M28): team kills that win, its time limit (s), the respawn delay (s). */
  tdmKills: number;
  tdmDuration: number;
  tdmRespawnDelay: number;
  /** HP a kill gives back (v3 M31 playtest; Team Deathmatch and Brawl, up to `maxHp`). */
  killHeal: number;
  /** Battle Royale (v4 M34): damage and magazine factors of blue (1) and gold (2) loot. */
  royaleBlueDamage: number;
  royaleGoldDamage: number;
  /** Sniper damage factor in a Battle Royale (with the tier's). */
  royaleSniperDamage: number;
  /**
   * Battle Royale only (bot milestone, user 2026-11-13: "weapons a little weaker"): factor on
   * every gun's fire interval, and the SMG's damage factor (its interval is already 5 ticks).
   * Absent in older configurations (1).
   */
  royaleFireInterval: number;
  royaleSmgDamage: number;
  royaleBlueMagazine: number;
  royaleGoldMagazine: number;
  /** Reload time factors of blue and gold loot (v4 M35). */
  royaleBlueReload: number;
  royaleGoldReload: number;
  /** s on the sky island before everyone left on it is thrown off. */
  royaleDropTime: number;
  /** Gliding down from the sky island: m/s across, m/s down, m/s down while diving (crouch). */
  royaleGlideSpeed: number;
  royaleGlideFall: number;
  royaleDiveFall: number;
  /** Zone: s until it first shrinks, s per shrink, s it holds between, number of shrinks. */
  royaleZoneStart: number;
  royaleZoneShrink: number;
  royaleZoneHold: number;
  royaleZonePhases: number;
  /** Battle Royale reserve rounds (v4 M36): at the start (pistol) and at most per gun kind. */
  royaleStartReserve: number;
  royaleMaxPistol: number;
  royaleMaxSniper: number;
  royaleMaxSmg: number;
  /**
   * Rounds in an ammo box per gun kind; HP a medkit gives (to full), shield of a shield cell,
   * max shield. Since the v4 M37 playtest supplies are carried and used over time (below).
   */
  royaleBoxPistol: number;
  royaleBoxSniper: number;
  royaleBoxSmg: number;
  royaleMedkit: number;
  royaleShieldCell: number;
  royaleMaxShield: number;
  /** HP of a bandage and the HP it heals up to; shield of a shield battery. */
  royaleBandage: number;
  royaleBandageCap: number;
  royaleBattery: number;
  /** s to use a bandage, a medkit, a shield cell, a shield battery. */
  royaleBandageTime: number;
  royaleMedkitTime: number;
  royaleCellTime: number;
  royaleBatteryTime: number;
  /** How many of each are carried at most. */
  royaleCarryBandage: number;
  royaleCarryMedkit: number;
  royaleCarryCell: number;
  royaleCarryBattery: number;
  /** m/s: walking speed while using one. */
  royaleUseSpeed: number;
  /** HP per second outside the zone in the first phase, and added per later phase. */
  royaleZoneDamage: number;
  royaleZoneDamageStep: number;
}

export interface GameConfig {
  body: BodyConfig;
  movement: MovementConfig;
  weapon: WeaponConfig;
  /** Indexed by `WeaponId`. */
  guns: GunConfig[];
  rules: RulesConfig;
}

/**
 * M16 guns. Pistol = the pre-M16 weapon (same rate, damage, recoil jump), now with a
 * magazine and a small view kick. Sniper: precise once scoped (0.15 s: quickscopes work),
 * wild from the hip, a big recoil jump. SMG: fast, weak at range, a strong climbing spray
 * pattern you pull down against; every shot pushes a little, no charges. Sniper aim
 * 0.22 -> 0.15 s after the M17 playtest.
 */
export const defaultGuns: GunConfig[] = [
  {
    fireInterval: 0.42,
    damage: 34,
    headDamage: 50,
    shoulderDamage: 40,
    legDamage: 26,
    falloffStart: 1000,
    falloffEnd: 1001,
    falloffMin: 1,
    recoilImpulse: 9,
    usesCharge: true,
    pierce: 0,
    pierceDamage: 1,
    impactImpulse: 6,
    impactUp: 2.5,
    magazine: 8,
    reloadTime: 1.3,
    switchTime: 0.3,
    adsTime: 0.15,
    hipSpread: 0,
    adsSpread: 0,
    moveSpread: 0,
    airSpread: 0,
    adsMoveFactor: 0.8,
    punchPitch: 2,
    punchYaw: 0.3,
    punchShots: 1,
    punchLate: 1,
    punchRecovery: 16,
    recoveryDelay: 0.06,
  },
  {
    fireInterval: 1.15,
    damage: 70,
    headDamage: 150,
    shoulderDamage: 90,
    legDamage: 50,
    falloffStart: 1000,
    falloffEnd: 1001,
    falloffMin: 1,
    recoilImpulse: 11,
    usesCharge: true,
    pierce: 2,
    pierceDamage: 0.8,
    impactImpulse: 9,
    impactUp: 3,
    magazine: 5,
    reloadTime: 2.4,
    switchTime: 0.45,
    // M17 playtest: quickscopes felt a little slow: 0.22 -> 0.15 s.
    adsTime: 0.15,
    hipSpread: 7,
    adsSpread: 0,
    moveSpread: 3,
    airSpread: 4,
    adsMoveFactor: 0.65,
    punchPitch: 4.5,
    punchYaw: 0.6,
    punchShots: 1,
    punchLate: 1,
    punchRecovery: 12,
    recoveryDelay: 0.15,
  },
  {
    fireInterval: 0.083,
    damage: 15,
    headDamage: 22,
    shoulderDamage: 18,
    legDamage: 11,
    falloffStart: 12,
    falloffEnd: 28,
    falloffMin: 0.6,
    recoilImpulse: 1.1,
    groundRecoilBonus: 0.5,
    usesCharge: false,
    pierce: 0,
    pierceDamage: 1,
    impactImpulse: 1.4,
    impactUp: 0.4,
    magazine: 30,
    reloadTime: 1.9,
    switchTime: 0.3,
    adsTime: 0.16,
    hipSpread: 2.2,
    adsSpread: 0.6,
    moveSpread: 2.5,
    airSpread: 4,
    adsMoveFactor: 0.8,
    punchPitch: 0.75,
    punchYaw: 0.5,
    punchShots: 10,
    punchLate: 0.35,
    punchRecovery: 10,
    recoveryDelay: 0.12,
  },
  // M22: the knife, the second weapon of every round. Two hits kill, 2.6 m reach, a hit
  // shoves; you run 8 % faster with it out.
  {
    fireInterval: 0.45,
    damage: 55,
    headDamage: 80,
    shoulderDamage: 65,
    legDamage: 50,
    falloffStart: 1000,
    falloffEnd: 1001,
    falloffMin: 1,
    recoilImpulse: 0,
    usesCharge: false,
    pierce: 0,
    pierceDamage: 1,
    impactImpulse: 7,
    impactUp: 2,
    magazine: 0,
    reloadTime: 0,
    switchTime: 0.2,
    adsTime: 0,
    hipSpread: 0,
    adsSpread: 0,
    moveSpread: 0,
    airSpread: 0,
    adsMoveFactor: 1,
    punchPitch: 0.8,
    punchYaw: 0.6,
    punchShots: 1,
    punchLate: 1,
    punchRecovery: 20,
    recoveryDelay: 0.05,
    melee: true,
    secondaryAttack: true,
    range: 2.6,
    moveFactor: 1.08,
  },
];

export const defaultConfig: GameConfig = {
  body: {
    width: 0.8,
    height: 1.8,
    crouchHeight: 1.0,
    crouchHitHeight: 1.35,
    eyeHeight: 1.6,
    crouchEyeHeight: 0.8,
    headZone: 0.25,
    headRadius: 0.22,
    shoulderZone: 0.15,
    legHeight: 0.85,
  },
  movement: {
    // M15, "grounded" pass after the M14 playtest (CoD/Valorant feel, less glide, less pace):
    // speeds 6.2 / 8.5 / 7.6 -> 5.6 / 7.4 / 6.6; accel 10 -> 14, friction 6 -> 9, stop speed
    // 2.5 -> 4 (stop in ~0.15 s); sprint accel 6.3 -> 12; no coasting after sprint (2 -> 9);
    // gravity 20 -> 22 and
    // jump 6.5 -> 6.8 (same height, shorter airtime); air accel 12 -> 8; no auto-hop;
    // slide 7.5 / 1.2 / 0.45 / 1 s -> 6.6 / 1.6 / 0.7 / 0.8 s (short and punchy).
    // v3 M29 playtest ("more dynamic, like real shooters"): air wish cap 0.8 -> 3.5 and air
    // accel 8 -> 11 (A/D steer in the air); landing friction 3 for 0.15 s (no hard stop);
    // the slide is now Neon's: 11 m/s burst, 0.2 s held, eased to 4.5 m/s by 0.55 s,
    // two charges back in 3 s each (was +1.6 m/s, friction 0.7 for 0.8 s).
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
    airAccel: 11,
    airWishSpeedCap: 3.5,
    softCapSpeed: 20,
    softCapRate: 1.5,
    coyoteTime: 0.1,
    jumpBuffer: 0.1,
    autoHop: false,
    // v3 M31 playtest (endless bunny hops too strong in fights): hops 4+ weaken, back in 3.6 s.
    hopFatigue: false,
    hopFreeHops: 3,
    hopJumpLoss: 0.1,
    hopMinJump: 0.7,
    hopSpeedLoss: 0.15,
    hopRecover: 0.9,
    crouchMaxSpeed: 3,
    // v3 M30 playtest: the slide also out of a walk, in the keys' direction (min speed
    // 4.5 -> 2.5, no sprint needed); faster than the burst it keeps its momentum (friction
    // 0.7 up to 1.2 s, like before M29); endless in practice.
    slideMinSpeed: 2.5,
    slideSpeed: 11,
    slideHold: 0.2,
    slideEndSpeed: 4.5,
    slideDuration: 0.55,
    slideCooldown: 0.25,
    slideCharges: 2,
    slideRecharge: 3,
    infiniteSlides: true,
    slideMomentumFriction: 0.7,
    slideMomentumTime: 1.2,
    landingFriction: 3,
    landingTime: 0.15,
    knockbackFriction: 2,
    knockbackTime: 0.35,
  },
  weapon: {
    range: 150,
    maxCharges: 2,
    maxHp: 100,
    infiniteAmmo: true,
  },
  guns: defaultGuns,
  rules: {
    dummyRespawnDelay: 3,
    duelDuration: 60,
    duelRespawnDelay: 1.5,
    spawnProtection: 1.5,
    brawlKills: 20,
    brawlDuration: 300,
    brawlRespawnDelay: 2,
    tdmKills: 50,
    tdmDuration: 480,
    tdmRespawnDelay: 2.5,
    killHeal: 50,
    // v4 M35 playtest ("the difference could be bigger"): 1.15 / 1.3 -> 1.25 / 1.5 damage,
    // 1.25 / 1.5 -> 1.5 / 2 magazine, new: faster reloads. A gold sniper kills with a body shot.
    royaleBlueDamage: 1.25,
    royaleGoldDamage: 1.5,
    // v4 M37 playtest ("snipers not quite so strong"): 1 -> 0.8. Head grey 150 -> 120, gold
    // 225 -> 180: full shield and health (200) survive one headshot.
    royaleSniperDamage: 0.8,
    // Bot milestone (user: "weapons a little weaker, Battle Royale only"): the same hits to
    // kill, a little slower. Fire interval 1 -> 1.08 (pistol 25 -> 27 ticks, sniper 69 -> 75);
    // SMG damage 1 -> 0.93 (body 15 -> 14: 7 -> 8 hits for 100 HP).
    royaleFireInterval: 1.08,
    royaleSmgDamage: 0.93,
    royaleBlueMagazine: 1.5,
    royaleGoldMagazine: 2,
    royaleBlueReload: 0.85,
    royaleGoldReload: 0.65,
    royaleDropTime: 30,
    royaleGlideSpeed: 20,
    royaleGlideFall: 12,
    royaleDiveFall: 32,
    royaleZoneStart: 75,
    royaleZoneShrink: 45,
    royaleZoneHold: 35,
    royaleZonePhases: 6,
    royaleStartReserve: 16,
    royaleMaxPistol: 64,
    royaleMaxSniper: 20,
    royaleMaxSmg: 150,
    royaleBoxPistol: 16,
    royaleBoxSniper: 5,
    royaleBoxSmg: 36,
    // v4 M37 playtest (supplies carried, used over time): medkit 40 -> 100 (to full, 6 s),
    // shield cell 50 -> 25 (2.5 s); new: bandage +20 up to 75 (3 s), battery +50 (5 s).
    royaleMedkit: 100,
    royaleShieldCell: 25,
    royaleMaxShield: 100,
    royaleBandage: 20,
    royaleBandageCap: 75,
    royaleBattery: 50,
    royaleBandageTime: 3,
    royaleMedkitTime: 6,
    royaleCellTime: 2.5,
    royaleBatteryTime: 5,
    royaleCarryBandage: 10,
    royaleCarryMedkit: 3,
    royaleCarryCell: 6,
    royaleCarryBattery: 3,
    royaleUseSpeed: 2.6,
    royaleZoneDamage: 2,
    royaleZoneDamageStep: 5,
  },
};

export function cloneConfig(config: GameConfig): GameConfig {
  return {
    body: { ...config.body },
    movement: { ...config.movement },
    weapon: { ...config.weapon },
    guns: config.guns.map((g) => ({ ...g })),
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
  /**
   * s: how old its read of the target's velocity is (bot milestone). It leads a moving target
   * by that velocity, so it tracks a steady run well, but after a change of direction it aims
   * the wrong way this long (rewards strafing).
   */
  readTime: number;
  /**
   * s: timing error of tracking a moving target (bot milestone): the target's angular speed
   * across its view times this widens the aim error.
   */
  trackJitter: number;
  /** Extra aim error while the bot itself runs (fraction of aimError at full speed). */
  moveSpread: number;
  /** Chance per tick to slide while sprinting along its way (0..1, rare). */
  slideChance: number;
  /** Guns it uses (`WeaponId`s), picked by distance (M16). */
  weapons: number[];
  /** Share of its own view kick it pulls back down (0..1). */
  recoilControl: number;
  /** Hearing range factor for shots, steps and landings (M22; 1 = full range). */
  awareness: number;
  /** Share of a big turn a flick lands past the target before it corrects (M22). */
  overshoot: number;
  /** deg: hand tremor per tick (M22). */
  tremor: number;
  /** How often it plays smart: cover when hurt, flank routes, holding angles (0..1, M22). */
  tactics: number;
  /** s for its aim error to settle after acquiring a target (v2 M22 playtest). */
  settle: number;
  /**
   * How hard it pushes (v3 M31 playtest: the level shows in movement and drive, not only
   * aim): shifts every style's aggression by `(aggression - 0.5) * 0.6`, holds angles
   * shorter and fights closer.
   */
  aggression: number;
  /**
   * Fires before its aim has settled at range (0..1): more shots, the early ones miss more
   * often, instead of waiting and then hitting (v3 M31 playtest: "they do not shoot at all,
   * or they hit every shot").
   */
  pressure: number;
  /** Chance per tick to slide while side-stepping in a fight (0..1, v3 M31). */
  fightSlide: number;
}

export type BotLevel = 'easy' | 'medium' | 'hard' | 'insane';

export const botDifficulties: Record<BotLevel, BotDifficulty> = {
  // M12 playtest: all three easier and more human (user request, 2026-10-29). Before:
  // easy 0.45 s / 6 deg / 180 deg/s, medium 0.35 / 4.5 / 300, hard 0.22 / 1.8 / 600.
  easy: {
    reaction: 0.6,
    // Bot milestone: 8 -> 7.5 deg (see medium).
    aimError: 7.5,
    turnRate: 150,
    fireCone: 4,
    aimHeight: 1.0,
    strafe: false,
    strafeDuty: 0,
    hopChance: 0,
    rangeMin: 6,
    rangeMax: 16,
    trackLag: 0.2,
    readTime: 0.3,
    trackJitter: 0.14,
    moveSpread: 0.6,
    slideChance: 0,
    weapons: [WeaponId.pistol],
    recoilControl: 0.5,
    awareness: 0.5,
    overshoot: 0.35,
    tremor: 0.08,
    tactics: 0.15,
    settle: 0.9,
    aggression: 0,
    pressure: 0,
    fightSlide: 0,
  },
  medium: {
    reaction: 0.48,
    // Bot milestone (moving targets now cost bots real accuracy): 5.5 -> 4.8 deg.
    // bots-tougher (user: "won almost every time on medium, hard and insane, bots should hit
    // more often"): aim error, tracking error and settle time about 12 % tighter on all three.
    aimError: 4.2,
    turnRate: 230,
    fireCone: 3,
    aimHeight: 1.15,
    strafe: true,
    strafeDuty: 0.5,
    hopChance: 0.006,
    rangeMin: 7,
    rangeMax: 14,
    trackLag: 0.12,
    readTime: 0.24,
    trackJitter: 0.105,
    moveSpread: 0.3,
    slideChance: 0.002,
    weapons: [WeaponId.pistol, WeaponId.smg],
    recoilControl: 0.7,
    awareness: 0.75,
    overshoot: 0.25,
    tremor: 0.06,
    tactics: 0.45,
    settle: 0.52,
    aggression: 0.3,
    pressure: 0.1,
    fightSlide: 0.002,
  },
  hard: {
    reaction: 0.32,
    // bots-tougher: 3.5 -> 3.1 deg, trackJitter 0.1 -> 0.088 s, settle 0.55 -> 0.48 s.
    aimError: 3.1,
    turnRate: 380,
    fireCone: 2.5,
    aimHeight: 1.3,
    strafe: true,
    strafeDuty: 0.75,
    hopChance: 0.02,
    rangeMin: 8,
    rangeMax: 13,
    trackLag: 0.08,
    readTime: 0.18,
    trackJitter: 0.088,
    moveSpread: 0.25,
    slideChance: 0.004,
    weapons: [WeaponId.pistol, WeaponId.sniper, WeaponId.smg],
    recoilControl: 0.85,
    awareness: 0.95,
    overshoot: 0.15,
    tremor: 0.04,
    tactics: 0.75,
    // v3 M30 playtest (aim "like a god" now and then): settle 0.4 -> 0.55 s.
    settle: 0.48,
    aggression: 0.6,
    pressure: 0.25,
    fightSlide: 0.006,
  },
  // M20, user: "hard is beatable", a level above it. Fast, precise, aims for the head,
  // keeps moving, controls its recoil almost fully. Still human limits (reaction, lag).
  insane: {
    // v3 M31 playtest (movement and drive over aim): reaction 0.2 -> 0.18 s, aim error
    // 2.2 -> 2.6 deg, hops 0.025 -> 0.05, slides 0.006 -> 0.01.
    reaction: 0.18,
    // bots-tougher: 2.6 -> 2.35 deg, trackJitter 0.08 -> 0.07 s, settle 0.4 -> 0.36 s.
    aimError: 2.35,
    turnRate: 520,
    fireCone: 2,
    aimHeight: 1.66,
    strafe: true,
    strafeDuty: 0.85,
    hopChance: 0.05,
    rangeMin: 8,
    rangeMax: 14,
    trackLag: 0.05,
    readTime: 0.13,
    trackJitter: 0.07,
    moveSpread: 0.15,
    slideChance: 0.01,
    weapons: [WeaponId.pistol, WeaponId.sniper, WeaponId.smg],
    recoilControl: 0.95,
    awareness: 1.1,
    overshoot: 0.08,
    tremor: 0.025,
    tactics: 1.0,
    // v3 M30 playtest: settle 0.28 -> 0.4 s.
    settle: 0.36,
    aggression: 0.9,
    pressure: 0.45,
    fightSlide: 0.012,
  },
};

/**
 * Insane in a Brawl (v2 M24 playtest: "about 10 % easier" on Foundry, where several bots
 * shoot at you at once). Before: reaction 0.2 s, aim error 2.2 deg, turn 520 deg/s,
 * settle 0.28 s, tremor 0.025 deg.
 */
export const brawlInsane: BotDifficulty = {
  ...botDifficulties.insane,
  // v3 M31: kept about 10 % below the new Insane (was 0.22 s, 2.4 deg, settle 0.31 s).
  reaction: 0.2,
  // bots-tougher: aim error 2.85 -> 2.6 deg, settle 0.44 -> 0.4 s (still ~10 % below Insane).
  aimError: 2.6,
  turnRate: 470,
  settle: 0.4,
  tremor: 0.028,
};
