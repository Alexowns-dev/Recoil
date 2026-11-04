import { describe, expect, it } from 'vitest';
import { canSee } from '../../bot/perception';
import { foundry } from '../../levels/foundry';
import {
  botDifficulties,
  cloneConfig,
  defaultConfig,
  secondsToTicks,
  WeaponId,
} from '../../sim/config';
import { hashWorld } from '../../sim/hash';
import { createInputCmd } from '../../sim/input';
import type { EntityState } from '../../sim/types';
import { TdmMatch } from '../tdmMatch';

const medium = botDifficulties.medium;

function match(seed = 1, level = foundry): TdmMatch {
  return new TdmMatch(level, cloneConfig(defaultConfig), medium, seed, medium);
}

function play(m: TdmMatch, ticks: number): void {
  const idle = createInputCmd();
  for (let t = 0; t < ticks; t++) m.tick(idle);
}

describe('team deathmatch (v3 M28)', () => {
  it('splits 8 fighters into two teams of 4, each in its own base', () => {
    const m = match();
    const { entities } = m.session.world;
    const teams = [0, 1].map((t) => m.mode.scores.filter((s) => s.team === t));
    expect(teams.map((t) => t.length)).toEqual([4, 4]);
    expect(m.mode.teamOf(0)).toBe(0);
    for (const s of m.mode.scores) expect(entities[s.entity]!.team).toBe(s.team);
    // Team 0's base is on the other side of the middle than team 1's.
    const axis = m.mode.axis;
    const mean = (t: number): number =>
      teams[t]!.reduce((n, s) => n + entities[s.entity]!.pos[axis], 0) / 4;
    expect(Math.sign(mean(0) - m.mode.front(0, 0))).not.toBe(
      Math.sign(mean(1) - m.mode.front(0, 0)),
    );
  });

  it('scores a kill for the team and an assist for a teammate who hurt the victim', () => {
    const m = match();
    const [a, b] = m.mode.ranking(0).map((s) => s.entity) as [number, number];
    const victim = m.mode.ranking(1)[0]!.entity;
    const v = m.session.world.entities[victim]!;
    v.invulnerable = false;
    v.pendingDamage = 30;
    v.pendingDamageFrom = b;
    play(m, 1);
    v.pendingDamage = 500;
    v.pendingDamageFrom = a;
    let assists: readonly number[] = [];
    m.mode.onScore = (_k, _v, _r, list) => (assists = [...list]);
    play(m, 1);
    expect(m.mode.teamKills).toEqual([1, 0]);
    expect(m.mode.scoreOf(a)?.kills).toBe(1);
    expect(m.mode.scoreOf(b)?.assists).toBe(1);
    expect(assists).toEqual([b]);
    expect(m.mode.scoreOf(victim)?.deaths).toBe(1);
  });

  it('a fall without an enemy hit is only a death', () => {
    const m = match();
    const e = m.mode.ranking(1)[0]!.entity;
    m.session.world.entities[e]!.pos.y = foundry.killY - 1;
    play(m, 1);
    expect(m.mode.teamKills).toEqual([0, 0]);
    expect(m.mode.scoreOf(e)?.deaths).toBe(1);
  });

  it('respawns out of every enemy sight, and flips when the enemy holds the base', () => {
    const m = match(3);
    const world = m.session.world;
    const { config } = world;
    const blue = m.mode.ranking(0).map((s) => s.entity);
    const red = m.mode.ranking(1).map((s) => s.entity);
    // Red stands in blue's base.
    m.mode.bases[0].forEach((sp, i) => {
      const r = world.entities[red[i % red.length]!]!;
      r.pos.x = sp.pos.x;
      r.pos.y = sp.pos.y;
      r.pos.z = sp.pos.z;
    });
    const victim = world.entities[blue[1]!]!;
    victim.invulnerable = false;
    victim.pendingDamage = 500;
    victim.pendingDamageFrom = red[0]!;
    play(m, secondsToTicks(config.rules.tdmRespawnDelay) + 3);
    expect(victim.alive).toBe(true);
    for (const r of red) {
      expect(canSee(world.entities[r]!, victim, config.body.eyeHeight, foundry.boxes, config)).toBe(
        false,
      );
    }
    // It came back on the far side of the middle.
    const side = Math.sign(victim.pos[m.mode.axis] - m.mode.front(0, 0));
    expect(side).toBe(Math.sign(m.mode.front(0, 1) - m.mode.front(0, 0)));
  });

  it('ends at the kill target with the winner, a tie at the time limit is a draw', () => {
    const m = match();
    let winner: number | null = null;
    m.mode.onFinish = (w) => (winner = w);
    m.mode.teamKills[1] = defaultConfig.rules.tdmKills;
    play(m, 1);
    expect(winner).toBe(1);
    const n = match(2);
    let draw: number | null = null;
    n.mode.onFinish = (w) => (draw = w);
    n.mode.endTick = n.session.world.tick + 1;
    n.mode.teamKills[0] = 3;
    n.mode.teamKills[1] = 3;
    play(n, 2);
    expect(draw).toBe(-1);
  });

  it('bots only fight the other team, and the match is deterministic', () => {
    const run = (): number => {
      const m = match(5);
      play(m, secondsToTicks(40));
      // No damage between teammates ever (the sim lets those shots pass).
      return hashWorld(m.session.world) + m.mode.teamKills[0]! * 1e-3;
    };
    expect(run()).toBe(run());
    const m = match(6);
    let friendly = 0;
    let kills = 0;
    m.session.onEvent = (e) => {
      if (e.kind !== 5 || e.other < 0) return;
      if (m.mode.teamOf(e.other) === m.mode.teamOf(e.entity)) friendly++;
    };
    m.mode.onScore = (k) => {
      if (k >= 0) kills++;
    };
    play(m, secondsToTicks(60));
    expect(friendly).toBe(0);
    expect(kills).toBeGreaterThan(3);
    // Every bot took a lane.
    for (let i = 0; i < m.botCount; i++) expect(m.laneOf[m.entityOf(i)]).toBeGreaterThanOrEqual(0);
  });

  it('mixes the bot types per match, never one type, the rifle only to a sniper (v3 M31)', () => {
    const mixes = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const mixed = match(seed);
      for (const t of [0, 1]) {
        const team = mixed.mode.scores
          .filter((s) => s.team === t && s.entity !== 0)
          .map((s) => mixed.roleOf(s.entity));
        expect(new Set(team).size).toBeGreaterThan(1);
        expect(team.filter((r) => r === 'sniper').length).toBeLessThanOrEqual(1);
        mixes.add(team.slice().sort().join());
      }
    }
    expect(mixes.size).toBeGreaterThan(3);
    // A seed with a sniper in it.
    let seed = 1;
    while (![...Array(7).keys()].some((i) => match(seed).roleOf(i + 1) === 'sniper')) seed++;
    const m = match(seed);
    let rifles = 0;
    let other = 0;
    m.session.onShot = (shot) => {
      if (shot.weapon !== WeaponId.sniper) return;
      if (m.roleOf(shot.shooter) === 'sniper') rifles++;
      else other++;
    };
    play(m, secondsToTicks(60));
    expect(other).toBe(0);
    expect(rifles).toBeGreaterThan(0);
  });

  it('enemies come to a player who stays back in its base (v3 M31 playtest)', () => {
    let visits = 0;
    for (let seed = 1; seed <= 4; seed++) {
      // No player bot: the player's seat stands where it spawned and never fights.
      const m = new TdmMatch(foundry, cloneConfig(defaultConfig), medium, seed);
      const world = m.session.world;
      const me = world.entities[0] as EntityState;
      const idle = createInputCmd();
      const near: boolean[] = [];
      for (let t = 0; t < secondsToTicks(90); t++) {
        m.tick(idle);
        for (let i = 0; i < m.botCount; i++) {
          const e = m.entityOf(i);
          const b = world.entities[e] as EntityState;
          const close =
            m.mode.teamOf(e) === 1 &&
            b.alive &&
            Math.hypot(b.pos.x - me.pos.x, b.pos.z - me.pos.z) < 25;
          if (close && !near[i]) visits++;
          near[i] = close;
        }
      }
    }
    expect(visits).toBeGreaterThanOrEqual(4);
  });

  it('a kill heals the killer once: 50 HP, up to the maximum (v3 M31 playtest)', () => {
    const m = match(2);
    const world = m.session.world;
    const killer = world.entities[0] as EntityState;
    const victim = world.entities[m.entityOf(m.botCount - 1)] as EntityState;
    const idle = createInputCmd();
    m.tick(idle);
    killer.hp = 20;
    victim.pendingDamage = 500;
    victim.pendingDamageFrom = 0;
    const before = m.mode.teamKills[0] as number;
    m.tick(idle);
    expect(m.mode.teamKills[0]).toBe(before + 1);
    expect(killer.hp).toBeGreaterThanOrEqual(60);
    expect(killer.hp).toBeLessThanOrEqual(70);
  });
});
