import { describe, expect, it } from 'vitest';
import { cloneConfig, defaultConfig, secondsToTicks, WeaponId, type GameConfig } from './config';
import { adsFraction, gunSpread, hash01, loadoutAllows } from './gun';
import { createScenario, run, type Scenario } from './scenario';
import { addEntity } from './world';
import { Buttons, requestedWeapon, selectWeaponBits } from './types';
import { falloffDamage } from './weapon';

const sniper = defaultConfig.guns[WeaponId.sniper]!;
const smg = defaultConfig.guns[WeaponId.smg]!;

/** A scenario with counted rounds (like a duel). */
function duelScenario(): Scenario {
  const config: GameConfig = cloneConfig(defaultConfig);
  config.weapon.infiniteAmmo = false;
  return createScenario(undefined, config);
}

function take(s: Scenario, weapon: number): void {
  s.cmd.buttons = selectWeaponBits(weapon);
  run(s, secondsToTicks(s.world.config.guns[weapon]!.switchTime) + 1);
}

describe('weapon select bits', () => {
  it('round-trip, and 0 keeps the current weapon', () => {
    for (const w of [0, 1, 2]) expect(requestedWeapon(selectWeaponBits(w) | Buttons.fire)).toBe(w);
    expect(requestedWeapon(Buttons.fire | Buttons.jump)).toBe(-1);
  });
});

describe('guns (M16)', () => {
  it('cannot fire while switching, then can', () => {
    const s = createScenario();
    s.cmd.buttons = selectWeaponBits(WeaponId.smg) | Buttons.fire;
    run(s, 1);
    expect(s.player.weapon).toBe(WeaponId.smg);
    expect(s.world.shotCount).toBe(0);
    // The switch counts down in the tick it was asked for too: ready in its last tick.
    let firstShot = -1;
    for (let t = 2; t <= secondsToTicks(smg.switchTime) + 5 && firstShot < 0; t++) {
      run(s, 1);
      if (s.world.shotCount > 0) firstShot = t;
    }
    expect(firstShot).toBe(secondsToTicks(smg.switchTime));
  });

  it('empties the magazine, reloads on its own and is full again after the reload time', () => {
    const s = duelScenario();
    take(s, WeaponId.smg);
    s.cmd.buttons = selectWeaponBits(WeaponId.smg) | Buttons.fire;
    let shots = 0;
    run(s, 200, () => {
      shots += s.world.shotCount;
    });
    expect(shots).toBe(smg.magazine);
    expect(s.player.reloadTicks).toBeGreaterThan(0);
    s.cmd.buttons = selectWeaponBits(WeaponId.smg);
    run(s, secondsToTicks(smg.reloadTime));
    expect(s.player.ammo[WeaponId.smg]).toBe(smg.magazine);
  });

  it('reloads a part-empty magazine on R, never with infinite ammo', () => {
    const s = duelScenario();
    s.cmd.buttons = Buttons.fire;
    run(s, 1);
    s.cmd.buttons = Buttons.reload;
    run(s, 1);
    expect(s.player.reloadTicks).toBeGreaterThan(0);
    const free = createScenario();
    free.cmd.buttons = Buttons.fire;
    run(free, 1);
    expect(free.player.ammo[0]).toBe(defaultConfig.guns[0]!.magazine);
    free.cmd.buttons = Buttons.reload;
    run(free, 1);
    expect(free.player.reloadTicks).toBe(0);
  });

  it('sniper: wild from the hip, dead accurate once scoped (quickscope in 0.15 s)', () => {
    const s = createScenario();
    take(s, WeaponId.sniper);
    expect(gunSpread(s.player, s.world.config)).toBeGreaterThan(5 * (Math.PI / 180));
    s.cmd.buttons = selectWeaponBits(WeaponId.sniper) | Buttons.aim;
    run(s, secondsToTicks(sniper.adsTime));
    expect(adsFraction(s.player, sniper)).toBe(1);
    expect(gunSpread(s.player, s.world.config)).toBe(0);
    // Running and jumping while scoped stays precise.
    s.player.vel.x = 5;
    s.player.onGround = false;
    expect(gunSpread(s.player, s.world.config)).toBe(0);
  });

  it('aiming stops a sprint and slows the walk', () => {
    const s = createScenario();
    s.cmd.moveZ = 1;
    s.cmd.buttons = Buttons.sprint | Buttons.aim;
    run(s, 120);
    const speed = Math.hypot(s.player.vel.x, s.player.vel.z);
    expect(speed).toBeCloseTo(defaultConfig.movement.groundMaxSpeed * 0.8, 1);
  });

  it('SMG spray climbs, and the kick returns after the trigger is released', () => {
    const s = createScenario();
    take(s, WeaponId.smg);
    s.cmd.buttons = selectWeaponBits(WeaponId.smg) | Buttons.fire;
    run(s, secondsToTicks(smg.fireInterval) * 12);
    const climb = s.player.punchPitch;
    expect(climb).toBeGreaterThan(6 * (Math.PI / 180));
    s.cmd.buttons = selectWeaponBits(WeaponId.smg);
    run(s, 120);
    expect(s.player.punchPitch).toBe(0);
    expect(s.player.spray).toBe(0);
  });

  it('SMG damage falls off with distance, pistol damage does not', () => {
    expect(falloffDamage(smg, smg.damage, 5)).toBe(smg.damage);
    expect(falloffDamage(smg, smg.damage, 50)).toBe(Math.round(smg.damage * smg.falloffMin));
    const pistol = defaultConfig.guns[WeaponId.pistol]!;
    expect(falloffDamage(pistol, pistol.damage, 100)).toBe(pistol.damage);
  });

  it('spread is a pure function of tick and entity (client and server agree)', () => {
    expect(hash01(10, 1, 2)).toBe(hash01(10, 1, 2));
    expect(hash01(10, 1, 2)).not.toBe(hash01(11, 1, 2));
    const values = Array.from({ length: 1000 }, (_, i) => hash01(i, 0, 1));
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    expect(mean).toBeGreaterThan(0.45);
    expect(mean).toBeLessThan(0.55);
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...values)).toBeLessThan(1);
  });

  it('one-gun round: the picked gun and the knife only (M22)', () => {
    const s = createScenario();
    s.player.loadout = WeaponId.sniper;
    s.player.weapon = WeaponId.sniper;
    s.cmd.buttons = selectWeaponBits(WeaponId.smg);
    run(s, 2);
    expect(s.player.weapon).toBe(WeaponId.sniper); // another gun: ignored
    s.cmd.buttons = selectWeaponBits(WeaponId.knife);
    run(s, 2);
    expect(s.player.weapon).toBe(WeaponId.knife);
    s.cmd.buttons = selectWeaponBits(WeaponId.sniper);
    run(s, 2);
    expect(s.player.weapon).toBe(WeaponId.sniper);
  });

  it.each([
    [Buttons.fire, false],
    [Buttons.aim, true],
    [Buttons.fire | Buttons.aim, false],
  ])('knife: button %i hits within reach with secondary=%s', (button, secondary) => {
    const knife = defaultConfig.guns[WeaponId.knife]!;
    const s = duelScenario();
    const target = addEntity(s.world, { x: 0, y: 0, z: -2 });
    take(s, WeaponId.knife);
    s.cmd.buttons = selectWeaponBits(WeaponId.knife) | button;
    run(s, 1);
    expect(s.world.shots[0]!.secondary).toBe(secondary);
    run(s, 1);
    expect(target.hp).toBe(defaultConfig.weapon.maxHp - knife.headDamage); // level view = head height
    target.pos.z = -4; // out of reach
    const hp = target.hp;
    run(s, secondsToTicks(knife.fireInterval) + 2);
    expect(target.hp).toBe(hp);
    expect(2 * knife.damage).toBeGreaterThanOrEqual(defaultConfig.weapon.maxHp);
  });

  it('older replay configurations keep aim-only knife inputs inactive', () => {
    const s = duelScenario();
    delete s.world.config.guns[WeaponId.knife]!.secondaryAttack;
    take(s, WeaponId.knife);
    s.cmd.buttons = Buttons.aim;
    run(s, 1);
    expect(s.world.shotCount).toBe(0);
    s.cmd.buttons = Buttons.fire;
    run(s, 1);
    expect(s.world.shotCount).toBe(1);
  });
});

describe('classes (v3 M29)', () => {
  it('allow the pistol, the class gun and the knife, nothing else', () => {
    const { pistol, sniper: rifle, smg: smgId, knife } = WeaponId;
    expect([pistol, rifle, smgId, knife].map((w) => loadoutAllows(rifle, w))).toEqual([
      true,
      true,
      false,
      true,
    ]);
    expect([pistol, rifle, smgId, knife].map((w) => loadoutAllows(pistol, w))).toEqual([
      true,
      false,
      false,
      true,
    ]);
    expect(loadoutAllows(-1, smgId)).toBe(true);
  });

  it('switches only within the class', () => {
    const s = duelScenario();
    s.player.loadout = WeaponId.smg;
    s.cmd.buttons = selectWeaponBits(WeaponId.sniper);
    run(s, 2);
    expect(s.player.weapon).toBe(WeaponId.pistol);
    s.cmd.buttons = selectWeaponBits(WeaponId.smg);
    run(s, 2);
    expect(s.player.weapon).toBe(WeaponId.smg);
  });
});
