import { describe, expect, it } from 'vitest';
import { canSee } from '../../bot/perception';
import { foundry } from '../../levels/foundry';
import { botDifficulties, cloneConfig, defaultConfig, secondsToTicks } from '../../sim/config';
import { hashWorld } from '../../sim/hash';
import { createInputCmd } from '../../sim/input';
import { BrawlMatch } from '../brawlMatch';

const medium = botDifficulties.medium;

function match(seed = 1, bots = 6): BrawlMatch {
  return new BrawlMatch(foundry, cloneConfig(defaultConfig), medium, bots, seed, medium);
}

function play(m: BrawlMatch, ticks: number): void {
  const idle = createInputCmd();
  for (let t = 0; t < ticks; t++) m.tick(idle);
}

describe('brawl (v2 M24)', () => {
  it('starts everyone alive at a different spawn', () => {
    const m = match();
    const { entities } = m.session.world;
    const fighters = m.mode.fighters(m.session);
    expect(fighters).toHaveLength(7);
    const spots = new Set(fighters.map((e) => `${entities[e]!.pos.x},${entities[e]!.pos.z}`));
    expect(spots.size).toBe(7);
    for (const e of fighters) expect(entities[e]!.alive).toBe(true);
  });

  it('scores a kill for the shooter and a death for the victim', () => {
    const m = match();
    const victim = m.entityOf(2);
    const killer = m.entityOf(4);
    const v = m.session.world.entities[victim]!;
    v.invulnerable = false;
    v.pendingDamage = 500;
    v.pendingDamageFrom = killer;
    play(m, 1);
    expect(m.mode.scoreOf(killer)?.kills).toBe(1);
    expect(m.mode.scoreOf(victim)?.deaths).toBe(1);
  });

  it('credits a ring-out to whoever hit the faller recently, else only a death', () => {
    const m = match();
    const reasons: string[] = [];
    m.mode.onScore = (_k, _v, r) => reasons.push(r);
    const a = m.entityOf(0);
    const b = m.entityOf(1);
    const world = m.session.world;
    // b hits a, then a falls below the kill height.
    const ea = world.entities[a]!;
    ea.invulnerable = false;
    ea.pendingDamage = 10;
    ea.pendingDamageFrom = b;
    play(m, 1);
    ea.pos.y = foundry.killY - 1;
    play(m, 1);
    expect(reasons).toContain('ringOut');
    expect(m.mode.scoreOf(b)?.kills).toBe(1);
    // A fall without a recent hit: a death, no kill for anyone.
    const kills = m.mode.scores.reduce((n, s) => n + s.kills, 0);
    const ec = world.entities[m.entityOf(3)]!;
    ec.pos.y = foundry.killY - 1;
    play(m, 1);
    expect(reasons).toContain('fall');
    expect(m.mode.scores.reduce((n, s) => n + s.kills, 0)).toBe(kills);
  });

  it('respawns out of sight of every living opponent, nearly always', () => {
    // With seven fighters every spawn is sometimes in someone's view (along an edge row);
    // then the one the fewest see is taken and the spawn protection covers the rest.
    const m = match(3);
    const world = m.session.world;
    const config = world.config;
    let respawns = 0;
    let seen = 0;
    m.onRespawn = (entity) => {
      const me = world.entities[entity]!;
      respawns++;
      const viewed = m.mode.scores.some((s) => {
        const o = world.entities[s.entity]!;
        return s.entity !== entity && o.alive && canSee(o, me, 1, foundry.boxes, config);
      });
      if (viewed) seen++;
    };
    play(m, secondsToTicks(90));
    expect(respawns).toBeGreaterThan(10);
    expect(seen / respawns).toBeLessThanOrEqual(0.15);
  });

  it('ends at the kill target and plays the same way for the same seed', () => {
    const a = match(5);
    const b = match(5);
    let ranking: readonly { kills: number }[] = [];
    a.mode.onFinish = (r) => (ranking = r);
    play(a, secondsToTicks(300) + 2);
    play(b, secondsToTicks(300) + 2);
    expect(a.mode.finished).toBe(true);
    expect(ranking.length).toBe(7);
    expect(hashWorld(a.session.world)).toBe(hashWorld(b.session.world));
    const total = a.mode.scores.reduce((n, s) => n + s.kills, 0);
    expect(total).toBeGreaterThan(20);
  }, 20_000); // two full matches: ~5 s when the whole suite runs in parallel
});
