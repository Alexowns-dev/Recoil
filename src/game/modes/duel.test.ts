import { describe, expect, it } from 'vitest';
import { cloneConfig, defaultConfig, secondsToTicks } from '../../sim/config';
import { createInputCmd } from '../../sim/input';
import type { EntityState, LevelDef } from '../../sim/types';
import { Session } from '../session';
import { DuelMode } from './duel';

const arena: LevelDef = {
  id: 'duel-test',
  version: 1,
  boxes: [{ min: { x: -15, y: -1, z: -15 }, max: { x: 15, y: 0, z: 15 }, material: 'floor' }],
  spawn: { x: 0, y: 0, z: 12 },
  spawnYaw: 0,
  killY: -20,
  dummies: [],
  duel: {
    spawns: [
      { pos: { x: 0, y: 0, z: 12 }, yaw: 0 },
      { pos: { x: 0, y: 0, z: -12 }, yaw: Math.PI },
      { pos: { x: 10, y: 0, z: 0 }, yaw: Math.PI / 2 },
    ],
    waypoints: [],
  },
};

const RESPAWN = secondsToTicks(defaultConfig.rules.duelRespawnDelay);
const DURATION = secondsToTicks(defaultConfig.rules.duelDuration);

function setup(): {
  session: Session;
  mode: DuelMode;
  bot: EntityState;
  tick: (n?: number) => void;
} {
  const mode = new DuelMode(arena.duel!);
  const session = new Session(arena, cloneConfig(defaultConfig), mode, 1);
  const cmd = createInputCmd();
  const tick = (n = 1): void => {
    for (let i = 0; i < n; i++) session.tick(cmd);
  };
  return { session, mode, bot: session.world.entities[session.firstBot]!, tick };
}

describe('duel mode', () => {
  it('places the bot at the spawn farthest from the player', () => {
    const { session, bot } = setup();
    expect(session.player.pos).toEqual({ x: 0, y: 0, z: 12 });
    expect(bot.pos).toEqual({ x: 0, y: 0, z: -12 });
  });

  it('scores a kill for the shooter and respawns the victim after the delay', () => {
    const { session, mode, bot, tick } = setup();
    bot.pendingDamage = 200;
    bot.pendingDamageFrom = 0;
    tick();
    expect(mode.scores).toEqual([1, 0]);
    expect(bot.alive).toBe(false);
    tick(RESPAWN - 1);
    expect(bot.alive).toBe(false);
    tick();
    expect(bot.alive).toBe(true);
    expect(bot.hp).toBe(defaultConfig.weapon.maxHp);
    expect(session.world.entities.length).toBe(2);
  });

  it('gives a ring-out to the opponent', () => {
    const { session, mode, tick } = setup();
    session.player.pos.x = 40; // off the arena
    session.player.onGround = false;
    for (let i = 0; i < 200 && mode.scores[1] === 0; i++) tick();
    expect(mode.scores).toEqual([0, 1]);
    expect(session.player.alive).toBe(false);
    tick(RESPAWN);
    expect(session.player.alive).toBe(true);
  });

  it('respawns far from the opponent', () => {
    const { session, bot, tick } = setup();
    bot.pos.x = 9; // the bot stands near the east spawn
    bot.pos.z = 0;
    session.player.pendingDamage = 200;
    session.player.pendingDamageFrom = session.firstBot;
    tick(1 + RESPAWN);
    // Farthest from (9, 0) among (0,12), (0,-12), (10,0): a tie of the two ends, the first wins.
    expect(session.player.pos).toEqual({ x: 0, y: 0, z: 12 });
  });

  it(`ends after ${DURATION} ticks and resets on restart`, () => {
    const { session, mode, tick } = setup();
    let final: readonly number[] | null = null;
    mode.onFinish = (scores) => {
      final = [...scores];
    };
    tick(DURATION - 1);
    expect(mode.finished).toBe(false);
    tick();
    expect(mode.finished).toBe(true);
    expect(final).toEqual([0, 0]);
    session.restart();
    expect(mode.finished).toBe(false);
    expect(mode.ticksLeft(session.world.tick)).toBe(DURATION);
  });
});
