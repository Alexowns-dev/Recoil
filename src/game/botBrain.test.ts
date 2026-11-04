import { describe, expect, it } from 'vitest';
import { duel3 } from '../levels/duel3';
import { cloneConfig, defaultConfig, WeaponId } from '../sim/config';
import { Prng } from '../sim/prng';
import { SimEventKind, type DuelDef, type EntityState } from '../sim/types';
import { addEntity, createWorld } from '../sim/world';
import { BotAim } from '../bot/aim';
import { BotMemory } from '../bot/memory';
import { Navigator } from '../bot/navigation';
import { rollPersonality, rollTeam } from '../bot/personality';

const DEG = Math.PI / 180;

describe('bot aim', () => {
  it('flicks past a far target, then settles on it', () => {
    const aim = new BotAim();
    aim.reset(0);
    const rng = new Prng(3);
    const want = 60 * DEG;
    let peak = 0;
    for (let t = 0; t < 120; t++) {
      aim.update(want, 0, 400, 0.3, 0, 0, rng);
      peak = Math.max(peak, aim.yaw);
    }
    expect(peak).toBeGreaterThan(want + 0.5 * DEG); // overshot
    expect(Math.abs(aim.yaw - want)).toBeLessThan(0.2 * DEG); // and corrected
  });

  it('never overshoots without overshoot and turns no faster than its rate', () => {
    const aim = new BotAim();
    aim.reset(0);
    const rng = new Prng(1);
    let last = 0;
    for (let t = 0; t < 60; t++) {
      aim.update(90 * DEG, 0, 300, 0, 0, 0, rng);
      expect(aim.yaw).toBeLessThanOrEqual(90 * DEG + 1e-9);
      expect(aim.yaw - last).toBeLessThanOrEqual((300 * DEG) / 60 + 1e-9);
      last = aim.yaw;
    }
  });
});

describe('bot memory', () => {
  function setup(): { world: ReturnType<typeof createWorld>; me: EntityState; foe: EntityState } {
    const world = createWorld(duel3, cloneConfig(defaultConfig));
    const me = addEntity(world, { x: 0, y: 0, z: 0 });
    const foe = addEntity(world, { x: 26, y: 0, z: 0 });
    return { world, me, foe };
  }

  it('knows nothing of a silent, hidden opponent (no wallhack)', () => {
    const { world, me } = setup();
    const mem = new BotMemory();
    mem.update(world, me, 0, 1, false, 1, new Prng(1));
    expect(mem.known).toBe(false);
  });

  it('hears a landing nearby, roughly where it was', () => {
    const { world, me, foe } = setup();
    foe.pos.x = 6;
    world.events[0] = { kind: SimEventKind.land, entity: 1, value: 8, other: -1 };
    world.eventCount = 1;
    const mem = new BotMemory();
    mem.update(world, me, 0, 1, false, 1, new Prng(1));
    expect(mem.known).toBe(true);
    expect(mem.sighted).toBe(false);
    expect(Math.hypot(mem.pos.x - 6, mem.pos.z)).toBeLessThan(5);
  });

  it('extrapolates a lost sighting along its velocity for a moment only', () => {
    const { world, me, foe } = setup();
    foe.vel.x = 5;
    const mem = new BotMemory();
    mem.update(world, me, 0, 1, true, 1, new Prng(1));
    world.tick += 600;
    const out = { x: 0, y: 0, z: 0 };
    mem.estimate(world.tick, out);
    expect(out.x).toBeCloseTo(26 + 5 * 1.2, 5);
  });
});

describe('bot navigation', () => {
  const duel = duel3.duel as DuelDef;
  const config = cloneConfig(defaultConfig);

  it('knows which waypoints see each other (walls block)', () => {
    const nav = new Navigator(duel.waypoints, duel3.boxes, config);
    let hidden = 0;
    for (let a = 0; a < nav.count; a++) {
      for (let b = 0; b < nav.count; b++) if (!nav.canSee(a, b)) hidden++;
    }
    expect(hidden).toBeGreaterThan(0);
  });

  it('takes different routes in different lives', () => {
    const nav = new Navigator(duel.waypoints, duel3.boxes, config);
    const rng = new Prng(5);
    const routes = new Set<string>();
    const start = { x: 32.5, y: 0, z: 8 };
    const goal = nav.nearest({ x: -32.5, y: 0, z: -8 });
    for (let life = 0; life < 20; life++) {
      nav.reroll(rng, 1.5);
      nav.setGoal(start, goal);
      const steps: number[] = [];
      const at = { ...start };
      for (let i = 0; i < 40; i++) {
        const p = nav.steer(at);
        if (!p) break;
        steps.push(nav.nearest(p));
        Object.assign(at, p);
      }
      routes.add(steps.join(','));
    }
    expect(routes.size).toBeGreaterThan(1);
  });
});

describe('bot personality', () => {
  it('draws mixed teams with at most one sniper (v3 M31)', () => {
    const rng = new Prng(5);
    for (let i = 0; i < 100; i++) {
      const team = rollTeam(rng, 4);
      expect(team).toHaveLength(4);
      expect(new Set(team).size).toBeGreaterThan(1);
      expect(team.filter((t) => t === 'sniper').length).toBeLessThanOrEqual(1);
    }
  });

  it('only plays sniper with a sniper', () => {
    const rng = new Prng(9);
    for (let i = 0; i < 50; i++) {
      expect(rollPersonality(rng, [WeaponId.pistol, WeaponId.smg]).name).not.toBe('sniper');
    }
  });
});

describe('bot sight (v3 M29 playtest)', () => {
  it('aims at the head when only the head shows over a rail (high ground)', async () => {
    const { visibleHeight } = await import('../bot/perception');
    const config = cloneConfig(defaultConfig);
    const deck = {
      min: { x: 10, y: -1, z: -5 },
      max: { x: 20, y: 4, z: 5 },
      material: 'platform' as const,
    };
    const rail = {
      min: { x: 10, y: 4, z: -5 },
      max: { x: 10.4, y: 4.9, z: 5 },
      material: 'wall' as const,
    };
    const floor = {
      min: { x: -20, y: -1, z: -5 },
      max: { x: 10, y: 0, z: 5 },
      material: 'floor' as const,
    };
    const level = {
      id: 't',
      version: 1,
      boxes: [floor, deck, rail],
      spawn: { x: 0, y: 0, z: 0 },
      spawnYaw: 0,
      killY: -20,
      dummies: [],
    };
    const world = createWorld(level, config);
    const bot = addEntity(world, { x: 0, y: 0, z: 0 });
    const up = addEntity(world, { x: 12, y: 4, z: 0 });
    const chest = 1.15;
    const seen = visibleHeight(bot, up, chest, level.boxes, config);
    expect(seen).toBeGreaterThan(chest); // the chest is behind the rail, the head is not
    up.pos.x = 19; // further back: nothing shows
    expect(visibleHeight(bot, up, chest, level.boxes, config)).toBe(-1);
    up.pos.x = 12;
    up.pos.y = 0;
    up.pos.x = -5; // on the ground in the open: the chest as usual
    expect(visibleHeight(bot, up, chest, level.boxes, config)).toBe(chest);
  });
});
