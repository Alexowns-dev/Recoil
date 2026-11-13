import { secondsToTicks, TICK_DT, WeaponId, type GameConfig, type GunConfig } from './config';
import { refill, reserveOf, selectSlot } from './inventory';
import { Buttons, requestedWeapon, type EntityState, type InputCmd } from './types';

const DEG = Math.PI / 180;
/** ticksSinceShot stops counting here (it only needs to pass the recovery delays). */
const MAX_SINCE_SHOT = 600;
/** Aiming out is twice as fast as aiming in. */
const ADS_OUT_RATE = 2;

/**
 * Deterministic random number in [0, 1) from three integers (tick, a key from the input,
 * channel): the same on client and server without any shared generator state.
 */
export function hash01(a: number, b: number, c: number): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b);
  h ^= Math.imul(b + 0x632be5ab, 0xc2b2ae35);
  h ^= Math.imul(c + 0x27d4eb2f, 0x165667b1);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

export function gunOf(e: EntityState, config: GameConfig): GunConfig {
  return config.guns[e.weapon] as GunConfig;
}

/** 0 (hip) .. 1 (fully aimed down sights). */
export function adsFraction(e: EntityState, gun: GunConfig): number {
  return Math.min(1, e.adsTicks / Math.max(1, secondsToTicks(gun.adsTime)));
}

/** Ground speed factor of the held weapon and its aim (1 for a gun from the hip). */
export function adsSpeedFactor(e: EntityState, config: GameConfig): number {
  const gun = gunOf(e, config);
  return (gun.moveFactor ?? 1) * (1 + (gun.adsMoveFactor - 1) * adsFraction(e, gun));
}

/**
 * Spread cone half-angle (radians) of the next shot: hip spread grows with speed and in the
 * air; aiming blends to the aimed spread (squared, so the last part of the aim counts most:
 * a sniper is only precise once fully scoped).
 */
export function gunSpread(e: EntityState, config: GameConfig): number {
  const gun = gunOf(e, config);
  const speed = Math.sqrt(e.vel.x * e.vel.x + e.vel.z * e.vel.z);
  let hip =
    gun.hipSpread +
    gun.moveSpread * Math.min(1, speed / config.movement.sprintMaxSpeed) +
    (e.onGround ? 0 : gun.airSpread);
  if (e.crouched && e.onGround) hip *= 0.8;
  const ads = adsFraction(e, gun);
  return (hip + (gun.adsSpread - hip) * ads * ads) * DEG;
}

/**
 * Sideways part of the view kick for shot `n` of a spray (in units of `punchYaw`): the
 * first shots go straight up, then the pattern snakes right, left, right. A little noise
 * per shot keeps single shots from kicking the same way every time.
 */
export function sprayYaw(n: number, noise: number): number {
  const snake = n < 3 ? 0 : Math.sin((n - 3) * 0.45);
  return snake + (noise - 0.5) * 0.4;
}

/**
 * A class (v3 M29 playtest): `loadout` is the gun next to the pistol (sniper or SMG;
 * the pistol itself means pistol only); the pistol and the knife always come along.
 * -1 is a free choice.
 */
export function loadoutAllows(loadout: number, weapon: number): boolean {
  return (
    loadout < 0 || weapon === WeaponId.pistol || weapon === WeaponId.knife || weapon === loadout
  );
}

/** `e` carries gun `weapon` (Battle Royale; everyone carries all guns elsewhere). */
export function owns(e: EntityState, weapon: number): boolean {
  return ((e.owned >> weapon) & 1) === 1;
}

/**
 * Damage factor of the held gun's loot tier (v4 M34; 1 for grey and outside Battle Royale),
 * and the Battle Royale's sniper factor (v4 M37 playtest: "snipers a little weaker").
 */
export function tierDamage(e: EntityState, config: GameConfig): number {
  const t = e.tiers[e.weapon] ?? 0;
  const tier =
    t === 2 ? config.rules.royaleGoldDamage : t === 1 ? config.rules.royaleBlueDamage : 1;
  if (!e.inventory) return tier;
  if (e.weapon === WeaponId.sniper) return tier * config.rules.royaleSniperDamage;
  if (e.weapon === WeaponId.smg) return tier * (config.rules.royaleSmgDamage ?? 1);
  return tier;
}

/** Rounds in a full magazine of `weapon` for `e` (more for blue and gold loot). */
export function magazineOf(e: EntityState, weapon: number, config: GameConfig): number {
  const base = (config.guns[weapon] as GunConfig).magazine;
  const t = e.tiers[weapon] ?? 0;
  if (t === 0) return base;
  return Math.round(
    base * (t === 2 ? config.rules.royaleGoldMagazine : config.rules.royaleBlueMagazine),
  );
}

/**
 * SPEC 5.1 step 2 (M16): weapon choice, reload, aiming down sights and the view kick
 * returning. Runs before `tryFire`, after the view angles are set.
 */
export function updateGun(e: EntityState, cmd: Readonly<InputCmd>, config: GameConfig): void {
  const guns = config.guns;
  // A class allows the pistol, its gun and the knife; any other request keeps what is held
  // (and a weapon outside the class goes back to the pistol).
  let want = requestedWeapon(cmd.buttons);
  if (e.inventory) {
    // Battle Royale: the request is a slot; reloads come out of the reserve.
    selectSlot(e, want, config);
    want = -1;
  } else if (want >= 0 && !(loadoutAllows(e.loadout, want) && owns(e, want))) want = -1;
  if (!e.inventory && want < 0 && !(loadoutAllows(e.loadout, e.weapon) && owns(e, e.weapon))) {
    want = WeaponId.pistol;
  }
  if (want >= 0 && want < guns.length && want !== e.weapon) {
    e.weapon = want;
    e.switchTicks = secondsToTicks((guns[want] as GunConfig).switchTime);
    e.adsTicks = 0;
    e.reloadTicks = 0;
    e.spray = 0;
  }
  const gun = guns[e.weapon] as GunConfig;
  if (e.switchTicks > 0) e.switchTicks--;

  const ammo = e.ammo[e.weapon] as number;
  const reloadPressed =
    (cmd.buttons & Buttons.reload) !== 0 && (e.prevButtons & Buttons.reload) === 0;
  if (e.reloadTicks > 0) {
    if (--e.reloadTicks === 0) {
      if (e.inventory) refill(e, magazineOf(e, e.weapon, config));
      else e.ammo[e.weapon] = magazineOf(e, e.weapon, config);
    }
  } else if (
    !gun.melee &&
    !config.weapon.infiniteAmmo &&
    e.switchTicks === 0 &&
    (!e.inventory || reserveOf(e, e.weapon) > 0) &&
    (ammo <= 0 || (reloadPressed && ammo < magazineOf(e, e.weapon, config)))
  ) {
    const t = e.tiers[e.weapon] ?? 0;
    const k = t === 2 ? config.rules.royaleGoldReload : t === 1 ? config.rules.royaleBlueReload : 1;
    e.reloadTicks = secondsToTicks(gun.reloadTime * k);
  }

  const adsMax = secondsToTicks(gun.adsTime);
  const aiming =
    (cmd.buttons & Buttons.aim) !== 0 &&
    gun.adsTime > 0 &&
    e.switchTicks === 0 &&
    e.reloadTicks === 0 &&
    e.slideTicks === 0;
  e.adsTicks = aiming ? Math.min(adsMax, e.adsTicks + 1) : Math.max(0, e.adsTicks - ADS_OUT_RATE);

  if (e.ticksSinceShot < MAX_SINCE_SHOT) e.ticksSinceShot++;
  if (e.ticksSinceShot > secondsToTicks(gun.recoveryDelay)) {
    e.spray = 0;
    const mag = Math.sqrt(e.punchPitch * e.punchPitch + e.punchYaw * e.punchYaw);
    if (mag > 0) {
      const step = gun.punchRecovery * DEG * TICK_DT;
      const k = mag > step ? (mag - step) / mag : 0;
      e.punchPitch *= k;
      e.punchYaw *= k;
    }
  }
}

/** Adds the view kick of one shot (after it was aimed); `key` varies the noise. */
export function kickView(e: EntityState, gun: GunConfig, tick: number, key: number): void {
  const scale = e.spray < gun.punchShots ? 1 : gun.punchLate;
  e.punchPitch += gun.punchPitch * DEG * scale;
  e.punchYaw += gun.punchYaw * DEG * scale * sprayYaw(e.spray, hash01(tick, key, 7));
  e.spray++;
  e.ticksSinceShot = 0;
}
