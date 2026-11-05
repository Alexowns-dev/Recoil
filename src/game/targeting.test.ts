import { describe, expect, it } from 'vitest';
import { visibleCombatTarget } from '../bot/targeting';
import { cloneConfig, defaultConfig } from '../sim/config';
import { flatLevel } from '../sim/scenario';
import { addEntity, createWorld } from '../sim/world';
import { foundry } from '../levels/foundry';
import { botDifficulties } from '../sim/config';
import { createInputCmd } from '../sim/input';
import { BrawlMatch } from './brawlMatch';
import { TdmMatch } from './tdmMatch';

function fixture() {
  const world = createWorld(flatLevel(), cloneConfig(defaultConfig));
  const me = addEntity(world, { x: 0, y: 0, z: 0 });
  const current = addEntity(world, { x: 10, y: 0, z: 0 });
  const newcomer = addEntity(world, { x: 6, y: 0, z: 0 });
  const choose = (attacker = -1, hitTick = -1e9) =>
    visibleCombatTarget(world, 0, 1, 0, attacker, hitTick);
  return { world, me, current, newcomer, choose };
}

describe('multi-opponent target choice', () => {
  it('commits for 48 ticks despite a closer newcomer, then considers distance', () => {
    const f = fixture();
    f.newcomer.pos.x = 2;
    f.world.tick = 47;
    expect(f.choose()).toBe(1);
    f.world.tick = 48;
    expect(f.choose()).toBe(2);
  });

  it('finishes a wounded current opponent instead of switching to a somewhat nearer one', () => {
    const f = fixture();
    f.world.tick = 120;
    f.current.hp = 10;
    expect(f.choose()).toBe(1);
    f.current.hp = 100;
    expect(f.choose()).toBe(2);
  });

  it('can interrupt even a nearly won fight for an attacker who could kill it now', () => {
    const f = fixture();
    f.world.tick = 10;
    f.current.hp = 5;
    f.me.hp = 25;
    expect(f.choose(2, 9)).toBe(2);
    // An old attack or a protected opponent is not an immediate lethal threat.
    expect(f.choose(2, -100)).toBe(1);
    f.newcomer.invulnerable = true;
    expect(f.choose(2, 9)).toBe(1);
  });

  it('immediately releases a dead or occluded target and never reads hidden HP', () => {
    const f = fixture();
    f.current.alive = false;
    expect(f.choose()).toBe(2);
    f.current.alive = true;
    f.world.dynamic.solids.push({
      min: { x: 8, y: 0, z: -3 },
      max: { x: 9, y: 3, z: 3 },
      material: 'wall',
    });
    f.current.hp = 1;
    expect(f.choose()).toBe(2);
    f.current.hp = 100;
    expect(f.choose()).toBe(2);
  });

  it('never chooses a teammate, even when they are closer and wounded', () => {
    const f = fixture();
    f.me.team = f.newcomer.team = 0;
    f.current.team = 1;
    f.newcomer.hp = 1;
    f.world.tick = 120;
    expect(f.choose()).toBe(1);
    f.current.alive = false;
    expect(f.choose()).toBe(-1);
  });

  it('gives seat zero the same decision as any other seat in the same situation', () => {
    for (const human of [0, 1, 2]) {
      const world = createWorld(flatLevel(), cloneConfig(defaultConfig));
      const enemy = (human + 1) % 3,
        self = (human + 2) % 3;
      for (let i = 0; i < 3; i++)
        addEntity(world, { x: i === self ? 0 : i === enemy ? 10 : 6, y: 0, z: 0 });
      world.tick = 120;
      world.entities[enemy]!.hp = 10;
      expect(visibleCombatTarget(world, self, enemy, 0, -1, -1e9)).toBe(enemy);
    }
  });

  for (const mode of ['brawl', 'tdm'] as const) {
    it(`${mode} uses the policy when the player enters an existing bot fight`, () => {
      const level = { ...foundry, boxes: flatLevel().boxes };
      const config = cloneConfig(defaultConfig);
      config.rules.spawnProtection = 0;
      const skill = botDifficulties.hard;
      const match =
        mode === 'brawl'
          ? new BrawlMatch(level, config, skill, 7, 7)
          : new TdmMatch(level, config, skill, 7);
      const world = match.session.world;
      const self = 4,
        enemy = 1;
      for (const e of world.entities) {
        e.alive = e.id === 0 || e.id === self || e.id === enemy;
        e.invulnerable = false;
        e.pos.x = e.id === self ? 0 : e.id === enemy ? 10 : 100;
        e.pos.y = e.pos.z = 0;
        e.hp = e.id === enemy ? 10 : 100;
      }
      match.tick(createInputCmd());
      expect(match.targetOf(self)).toBe(enemy);
      world.entities[0]!.pos.x = 6;
      // Past the commitment as well: health + the current fight still beat proximity.
      world.tick = 56; // (56 + self) % 15 === 0
      match.tick(createInputCmd());
      expect(match.targetOf(self)).toBe(enemy);
    });
  }
});
