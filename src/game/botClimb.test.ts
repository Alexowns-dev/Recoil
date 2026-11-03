import { describe, expect, it } from 'vitest';
import { findPerches } from '../bot/perches';
import { ClimbPhase } from '../bot/climb';
import { botDifficulties, cloneConfig, defaultConfig, secondsToTicks } from '../sim/config';
import { createInputCmd } from '../sim/input';
import type { EntityState, LevelDef } from '../sim/types';
import { duel1 } from '../levels/duel1';
import { duel3 } from '../levels/duel3';
import { freighter } from '../levels/freighter';
import { DuelMatch } from './duelMatch';

/** The arena with a closed box far outside where the player waits, out of sight. */
function hidden(level: LevelDef): LevelDef {
  return {
    ...level,
    id: `${level.id}-climb`,
    boxes: [
      ...level.boxes,
      { min: { x: 300, y: -2, z: 300 }, max: { x: 304, y: 4, z: 304 }, material: 'wall' },
    ],
  };
}

/** Runs one forced climb onto perch `i`; returns the bot's best height on its top. */
function climb(level: LevelDef, i: number, seed: number): { phases: Set<number>; y: number } {
  const match = new DuelMatch(level, cloneConfig(defaultConfig), botDifficulties.hard, seed);
  const world = match.session.world;
  const idle = createInputCmd();
  const player = world.entities[0] as EntityState;
  const me = world.entities[match.botEntity] as EntityState;
  const phases = new Set<number>();
  let y = -Infinity;
  for (let t = 0; t < secondsToTicks(20); t++) {
    player.pos.x = 302;
    player.pos.y = 0;
    player.pos.z = 302;
    player.vel.x = player.vel.y = player.vel.z = 0;
    if (t === 1) match.bot.climbTo(i, me);
    match.tick(idle);
    phases.add(match.bot.climbPhase);
    if (match.bot.climbPhase === ClimbPhase.top) y = Math.max(y, me.pos.y);
  }
  return { phases, y };
}

describe('bots take the high ground (v3 M29 playtest)', () => {
  it('finds perches on every arena, in climbing range', () => {
    for (const level of [duel1, duel3, freighter]) {
      const perches = findPerches(level, level.duel!.waypoints, 1.6);
      expect(perches.length).toBeGreaterThan(2);
      for (const p of perches) expect(p.top - p.approach.y).toBeLessThanOrEqual(5.5);
    }
  });

  for (const [level, top] of [
    [duel1, 3],
    [duel1, 5],
    [freighter, 5.2],
  ] as const) {
    it(`walks to a ${top} m perch on ${level.id}, recoil-jumps up and stays`, () => {
      const arena = hidden(level);
      const perches = findPerches(arena, arena.duel!.waypoints, 1.6);
      const i = perches.findIndex((p) => Math.abs(p.top - top) < 0.05);
      expect(i).toBeGreaterThanOrEqual(0);
      const { phases, y } = climb(arena, i, 11);
      expect(phases.has(ClimbPhase.jump)).toBe(true);
      expect(phases.has(ClimbPhase.top)).toBe(true);
      expect(y).toBeGreaterThan(top - 0.1);
    });
  }
});
