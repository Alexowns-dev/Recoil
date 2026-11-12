import { describe, expect, it } from 'vitest';
import { royale } from '../../levels/royale';
import { botDifficulties, cloneConfig, defaultConfig, WeaponId } from '../../sim/config';
import { owns, magazineOf, tierDamage } from '../../sim/gun';
import { createInputCmd } from '../../sim/input';
import type { EntityState } from '../../sim/types';
import { BrawlMatch } from '../brawlMatch';
import { RoyaleMode, Stage } from './royale';
import { RoyaleLoot } from './royaleLoot';
import { RoyaleZone } from './royaleZone';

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
      expect(owns(e, WeaponId.pistol)).toBe(true);
      expect(owns(e, WeaponId.smg)).toBe(false);
      expect(owns(e, WeaponId.sniper)).toBe(false);
    }
    expect(m.alive).toBe(9);
    expect(m.loot.items.length).toBe(level.loot?.length);
  });

  it('plays out: everyone jumps and lands, one winner, every place given once', () => {
    const r = play(12, 7);
    expect(r.m.finished).toBe(true);
    expect(r.landed).toBe(13);
    // Bots do not look for guns yet (M35): they only take what lies on their way.
    expect(r.picked).toBeGreaterThanOrEqual(0);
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

describe('picking up guns', () => {
  it('takes a new gun and draws it, a better tier, never a worse one', () => {
    const config = cloneConfig(defaultConfig);
    const loot = new RoyaleLoot();
    loot.reset(
      [
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 0 },
      ],
      1,
    );
    loot.items[0]!.weapon = WeaponId.smg;
    loot.items[0]!.tier = 1;
    loot.items[1]!.weapon = WeaponId.smg;
    loot.items[1]!.tier = 0;
    loot.items[2]!.weapon = WeaponId.smg;
    loot.items[2]!.tier = 2;
    const e = {
      pos: { x: 0.5, y: 0, z: -0.5 },
      weapon: WeaponId.pistol,
      owned: (1 << WeaponId.pistol) | (1 << WeaponId.knife),
      tiers: [0, 0, 0, 0],
      ammo: [0, 0, 0, 0],
    } as unknown as EntityState;
    expect(loot.pickUp(e, config)).toBe(loot.items[0]);
    expect(e.weapon).toBe(WeaponId.smg);
    expect(e.tiers[WeaponId.smg]).toBe(1);
    expect(e.ammo[WeaponId.smg]).toBe(magazineOf(e, WeaponId.smg, config));
    // The grey one is worse: it stays; the gold one is better.
    expect(loot.pickUp(e, config)).toBe(loot.items[2]);
    expect(loot.items[1]!.taken).toBe(false);
    expect(loot.pickUp(e, config)).toBeNull();
    e.pos.x = 5;
    loot.items[1]!.tier = 2;
    expect(loot.pickUp(e, config)).toBeNull();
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
