import { describe, expect, it } from 'vitest';
import { royale } from '../../levels/royale';
import { botDifficulties, cloneConfig, defaultConfig, WeaponId } from '../../sim/config';
import { owns, magazineOf, tierDamage } from '../../sim/gun';
import { createInputCmd } from '../../sim/input';
import type { EntityState } from '../../sim/types';
import { BrawlMatch } from '../brawlMatch';
import { RoyaleMode, Stage } from './royale';
import { RoyaleLoot } from './royaleLoot';
import { giveGun, refill, selectSlot, startInventory } from '../../sim/inventory';
import { createScenario, run } from '../../sim/scenario';
import { Buttons } from '../../sim/types';
import { RoyaleZone } from './royaleZone';
import { cancelUse, pickSupply, startUse, Supply, tickUse, useTicksOf } from './royaleSupplies';

const level = royale();

/** A Battle Royale with only bots (the player's seat too), short phases, until it ends. */
function play(bots: number, seed: number) {
  const config = cloneConfig(defaultConfig);
  Object.assign(config.rules, {
    royaleDropTime: 12,
    royaleZoneStart: 20,
    royaleZoneShrink: 12,
    royaleZoneHold: 6,
    royaleZoneDamage: 6,
    royaleZoneDamageStep: 6,
  });
  let mode: RoyaleMode | null = null;
  const skill = botDifficulties.hard;
  const match = new BrawlMatch(level, config, skill, bots, seed, skill, (arena, s) => {
    mode = new RoyaleMode(arena, s, config.rules);
    mode.endOnPlayerDeath = false;
    mode.humanSeat = false;
    return mode;
  });
  const m = mode as unknown as RoyaleMode;
  const idle = createInputCmd();
  const landed = new Set<number>();
  let picked = 0;
  let zoneKills = 0;
  m.onLoot = () => picked++;
  const before = m.onScore;
  m.onScore = (k, v, r) => {
    if (r === 'zone') zoneKills++;
    before?.(k, v, r);
  };
  let ticks = 0;
  while (!m.finished && ticks < 60 * 300) {
    match.tick(idle);
    ticks++;
    for (const s of m.scores) if (m.stage[s.entity] === Stage.ground) landed.add(s.entity);
  }
  return { m, match, ticks, landed: landed.size, picked, zoneKills };
}

describe('Battle Royale (v4 M34)', () => {
  it('starts everyone on the sky island with only the pistol, untouchable', () => {
    const config = cloneConfig(defaultConfig);
    let mode: RoyaleMode | null = null;
    const match = new BrawlMatch(level, config, botDifficulties.easy, 8, 3, undefined, (a, s) => {
      mode = new RoyaleMode(a, s, config.rules);
      return mode;
    });
    const m = mode as unknown as RoyaleMode;
    for (const e of match.session.world.entities) {
      expect(e.pos.y).toBeCloseTo(level.sky?.y ?? 0, 3);
      expect(e.invulnerable).toBe(true);
      expect(e.slotWeapons).toEqual([WeaponId.pistol, -1, -1, -1]);
      expect(owns(e, WeaponId.smg)).toBe(false);
      expect(owns(e, WeaponId.sniper)).toBe(false);
    }
    expect(m.alive).toBe(9);
    expect(m.loot.items.length).toBeGreaterThanOrEqual(level.loot?.length ?? 0);
  });

  it('plays out: everyone jumps and lands, one winner, every place given once', () => {
    const r = play(12, 7);
    expect(r.m.finished).toBe(true);
    expect(r.landed).toBe(13);
    expect(r.picked).toBeGreaterThan(0);
    expect(r.m.alive).toBe(1);
    const places = r.m.scores.map((s) => r.m.place[s.entity]).sort((a, b) => (a ?? 0) - (b ?? 0));
    expect(places).toEqual(Array.from({ length: 13 }, (_, i) => i + 1));
    expect(r.m.ranking()[0] && r.m.place[r.m.ranking()[0]!.entity]).toBe(1);
  }, 60_000);

  it('is deterministic: the same seed plays the same match', () => {
    const a = play(6, 11);
    const b = play(6, 11);
    expect(a.ticks).toBe(b.ticks);
    expect(a.m.ranking().map((s) => s.entity)).toEqual(b.m.ranking().map((s) => s.entity));
  }, 60_000);
});

describe('inventory and loot (v4 M36)', () => {
  const config = cloneConfig(defaultConfig);
  const rules = config.rules;
  const fighter = (): EntityState => {
    const level0 = { ...level, duel: undefined } as unknown as typeof level;
    const s = createScenario(level0, config);
    startInventory(s.player, config, rules.royaleStartReserve);
    s.player.pos.x = 0;
    s.player.pos.y = 0;
    s.player.pos.z = 0;
    return s.player;
  };
  const at = { x: 0.3, y: 0, z: 0.3 };

  it('starts with a grey pistol, its magazine and a small reserve', () => {
    const e = fighter();
    expect(e.slotWeapons).toEqual([WeaponId.pistol, -1, -1, -1]);
    expect(e.weapon).toBe(WeaponId.pistol);
    expect(e.reserve[WeaponId.pistol]).toBe(rules.royaleStartReserve);
  });

  it('walks a gun into a free slot; F swaps the held one, which drops; two snipers fit', () => {
    const e = fighter();
    const loot = new RoyaleLoot();
    loot.add('gun', at, WeaponId.sniper, 1, 5);
    loot.add('gun', { x: 5, y: 0, z: 0 }, WeaponId.sniper, 2, 5);
    expect(loot.walkOver(e, config, 0)?.weapon).toBe(WeaponId.sniper);
    expect(e.slotWeapons[1]).toBe(WeaponId.sniper);
    // Fill the last slot, then swap: the held gun drops where the new one lay.
    giveGun(e, 2, WeaponId.smg, 0, 30, config);
    e.pos.x = 5;
    selectSlot(e, 2, config);
    const gold = loot.nearestUse(e, 0);
    expect(gold?.tier).toBe(2);
    loot.swap(e, gold!, config);
    expect(e.slotWeapons).toEqual([WeaponId.pistol, WeaponId.sniper, WeaponId.sniper, -1]);
    expect(e.weapon).toBe(WeaponId.sniper);
    expect(e.tiers[WeaponId.sniper]).toBe(2);
    const dropped = loot.items.find((i) => !i.taken && i.weapon === WeaponId.smg);
    expect(dropped?.amount).toBe(30);
    // Switching between the two snipers keeps each one's tier and magazine.
    e.ammo[WeaponId.sniper] = 1;
    selectSlot(e, 1, config);
    expect(e.tiers[WeaponId.sniper]).toBe(1);
    expect(e.ammo[WeaponId.sniper]).toBe(5);
    selectSlot(e, 2, config);
    expect(e.tiers[WeaponId.sniper]).toBe(2);
    expect(e.ammo[WeaponId.sniper]).toBe(1);
  });

  it('reloads only from the reserve; ammo boxes fill it up to the cap', () => {
    const e = fighter();
    e.ammo[WeaponId.pistol] = 0;
    e.reserve[WeaponId.pistol] = 3;
    refill(e, magazineOf(e, WeaponId.pistol, config));
    expect(e.ammo[WeaponId.pistol]).toBe(3);
    expect(e.reserve[WeaponId.pistol]).toBe(0);
    const loot = new RoyaleLoot();
    loot.add('ammo', at, WeaponId.pistol, 0, rules.royaleMaxPistol + 10);
    loot.walkOver(e, config, 0);
    expect(e.reserve[WeaponId.pistol]).toBe(rules.royaleMaxPistol);
    // The rest stays on the floor; ammo for a gun it does not carry is left alone.
    expect(loot.items.some((i) => !i.taken && i.amount === 10)).toBe(true);
    loot.add('ammo', at, WeaponId.sniper, 0, 5);
    expect(loot.walkOver(e, config, 0)).toBeNull();
  });

  it('a chest opens into a gun of its tier or better, rounds and healing', () => {
    const loot = new RoyaleLoot();
    const chest = loot.add('chest', at, -1, 1, 0);
    const e = fighter();
    expect(loot.nearestUse(e, 0)).toBe(chest);
    loot.open(chest, 7, config);
    expect(chest.taken).toBe(true);
    const gun = loot.items.find((i) => i.kind === 'gun');
    expect(gun?.tier).toBeGreaterThanOrEqual(1);
    expect(loot.items.some((i) => i.kind === 'ammo' && i.weapon === gun?.weapon)).toBe(true);
    expect(loot.items.some((i) => i.kind === 'medkit' || i.kind === 'shield')).toBe(true);
  });

  it('supplies go into the pack and work only once used to the end (v4 M37 playtest)', () => {
    const e = fighter();
    e.hp = 50;
    const loot = new RoyaleLoot();
    loot.add('medkit', at, -1, 0, rules.royaleCarryBandage + 2);
    loot.add('shield', at, -1, 1, 1);
    loot.walkOver(e, config, 0);
    loot.walkOver(e, config, 0);
    expect(e.supplies[Supply.bandage]).toBe(rules.royaleCarryBandage);
    expect(e.supplies[Supply.battery]).toBe(1);
    expect(loot.items.some((i) => !i.taken && i.kind === 'medkit' && i.amount === 2)).toBe(true);
    expect(e.hp).toBe(50);
    // A bandage: the gun stays down while it is applied, the heal comes at the end.
    expect(pickSupply(e, false, rules, 100)).toBe(Supply.bandage);
    expect(startUse(e, Supply.bandage, rules, 100)).toBe(true);
    const ticks = useTicksOf(Supply.bandage, rules);
    for (let t = 1; t < ticks; t++) expect(tickUse(e, config)).toBe(-1);
    expect(e.switchTicks).toBeGreaterThan(0);
    expect(tickUse(e, config)).toBe(Supply.bandage);
    expect(e.hp).toBe(50 + rules.royaleBandage);
    expect(e.supplies[Supply.bandage]).toBe(rules.royaleCarryBandage - 1);
    // Bandages stop at their cap; a cancelled battery gives nothing and is kept.
    e.hp = rules.royaleBandageCap;
    expect(startUse(e, Supply.bandage, rules, 100)).toBe(false);
    expect(startUse(e, Supply.battery, rules, 100)).toBe(true);
    tickUse(e, config);
    cancelUse(e, config);
    expect(e.shield).toBe(0);
    expect(e.supplies[Supply.battery]).toBe(1);
  });
});

describe('loot tiers', () => {
  it('blue and gold hit harder and hold more', () => {
    const config = cloneConfig(defaultConfig);
    const e = { weapon: WeaponId.smg, tiers: [0, 0, 0, 0] } as unknown as EntityState;
    const mag = config.guns[WeaponId.smg]!.magazine;
    expect(tierDamage(e, config)).toBe(1);
    expect(magazineOf(e, WeaponId.smg, config)).toBe(mag);
    e.tiers[WeaponId.smg] = 2;
    expect(tierDamage(e, config)).toBe(config.rules.royaleGoldDamage);
    expect(magazineOf(e, WeaponId.smg, config)).toBe(
      Math.round(mag * config.rules.royaleGoldMagazine),
    );
  });

  it('a Battle Royale gun fires a little slower and its SMG hits a little softer', () => {
    const config = cloneConfig(defaultConfig);
    const level0 = { ...level, duel: undefined } as unknown as typeof level;
    const s = createScenario(level0, config);
    const pistolTicks = Math.round(config.guns[WeaponId.pistol]!.fireInterval * 60);
    s.cmd.buttons = Buttons.fire;
    run(s, 2);
    // Outside a Battle Royale: the pistol's own interval.
    expect(s.player.fireCooldownTicks).toBe(pistolTicks - 1);
    startInventory(s.player, config, config.rules.royaleStartReserve);
    s.player.fireCooldownTicks = 0;
    run(s, 2);
    const slow = Math.round(
      config.guns[WeaponId.pistol]!.fireInterval * config.rules.royaleFireInterval * 60,
    );
    expect(slow).toBeGreaterThan(pistolTicks);
    expect(s.player.fireCooldownTicks).toBe(slow - 1);
    const smg = { weapon: WeaponId.smg, inventory: true, tiers: [0, 0, 0, 0] };
    expect(tierDamage(smg as unknown as EntityState, config)).toBe(config.rules.royaleSmgDamage);
    // The same hits to kill a full-health player with the pistol; the SMG needs one more.
    expect(Math.ceil(100 / config.guns[WeaponId.pistol]!.damage)).toBe(3);
    const smgHit = Math.round(config.guns[WeaponId.smg]!.damage * config.rules.royaleSmgDamage);
    expect(Math.ceil(100 / smgHit)).toBe(8);
  });
});

describe('the zone', () => {
  it('shrinks in phases, each circle inside the last, and closes', () => {
    const rules = cloneConfig(defaultConfig).rules;
    const zone = new RoyaleZone(rules);
    zone.reset(0, { x: 0, z: 20, r: 380 }, level.duel?.waypoints ?? [], 5);
    expect(zone.circles.length).toBe(rules.royaleZonePhases + 1);
    for (let k = 1; k < zone.circles.length; k++) {
      const a = zone.circles[k - 1]!;
      const b = zone.circles[k]!;
      expect(Math.hypot(a.x - b.x, a.z - b.z) + b.r).toBeLessThanOrEqual(a.r + 1e-6);
    }
    zone.update(60 * rules.royaleZoneStart - 1);
    expect(zone.now.r).toBe(380);
    expect(zone.shrinking).toBe(false);
    zone.update(60 * (rules.royaleZoneStart + rules.royaleZoneShrink / 2));
    expect(zone.shrinking).toBe(true);
    expect(zone.now.r).toBeLessThan(380);
    zone.update(60 * 3600);
    expect(zone.now.r).toBe(0);
    expect(zone.ticksToNext).toBe(-1);
  });
});
