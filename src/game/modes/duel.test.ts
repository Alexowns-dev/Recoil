import { describe, expect, it } from 'vitest';
import { canSee } from '../../bot/perception';
import { arenasFor } from '../../levels/arenas';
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

  it('protects a respawned side until its time runs out or it fires', () => {
    const { session, mode, bot, tick } = setup();
    void mode;
    session.player.pendingDamage = 200;
    session.player.pendingDamageFrom = session.firstBot;
    tick(1 + RESPAWN);
    expect(session.player.alive).toBe(true);
    expect(session.player.invulnerable).toBe(true);
    expect(bot.invulnerable).toBe(false);
    tick(secondsToTicks(defaultConfig.rules.spawnProtection));
    expect(session.player.invulnerable).toBe(false);
  });

  it('does not let a protected side be pushed by hits', () => {
    const { session, bot, tick } = setup();
    session.player.pendingDamage = 200;
    session.player.pendingDamageFrom = session.firstBot;
    tick(1 + RESPAWN);
    const p = session.player;
    expect(p.invulnerable).toBe(true);
    // The bot stands 3 m in front of the player and fires at its chest.
    bot.pos.x = p.pos.x;
    bot.pos.z = p.pos.z - 3;
    const fire = createInputCmd();
    fire.buttons = 4;
    fire.yaw = 0x8000; // looks along +Z, at the player
    session.setCommand(session.firstBot, fire);
    const x = p.pos.x;
    const z = p.pos.z;
    let hits = 0;
    session.onShot = (shot) => {
      if (shot.hitEntity === 0) hits++;
    };
    tick(3);
    expect(hits).toBeGreaterThan(0);
    expect(p.hp).toBe(defaultConfig.weapon.maxHp);
    expect(Math.hypot(p.pos.x - x, p.pos.z - z)).toBeLessThan(0.01);
  });

  it('ends the protection with the first own shot', () => {
    const { session, tick } = setup();
    session.player.pendingDamage = 200;
    session.player.pendingDamageFrom = session.firstBot;
    tick(1 + RESPAWN);
    expect(session.player.invulnerable).toBe(true);
    const fire = createInputCmd();
    fire.buttons = 4; // Buttons.fire
    session.tick(fire);
    expect(session.player.invulnerable).toBe(false);
  });
});

describe.each(arenasFor('duel').map((a) => a.level))('spawns on $id', (level) => {
  it('never puts a side where the opponent can see it, and varies the spawn', () => {
    const duel = level.duel!;
    const counts = new Map<number, number>();
    const waypoints = duel.waypoints;
    const config = cloneConfig(defaultConfig);
    for (let i = 0; i < 200; i++) {
      const mode = new DuelMode(duel, i + 1);
      const session = new Session(level, config, mode, 1);
      // The opponent (bot) waits somewhere on the bot paths; the player respawns.
      const bot = session.world.entities[session.firstBot]!;
      const spot = waypoints[(i * 7) % waypoints.length]!.pos;
      bot.pos.x = spot.x;
      bot.pos.y = spot.y;
      bot.pos.z = spot.z;
      session.player.pendingDamage = 200;
      session.player.pendingDamageFrom = session.firstBot;
      const idle = createInputCmd();
      for (let t = 0; t <= RESPAWN; t++) {
        bot.pos.x = spot.x;
        bot.pos.z = spot.z;
        session.tick(idle);
      }
      const p = session.player;
      expect(p.alive).toBe(true);
      expect(canSee(bot, p, 1.6, level.boxes, config)).toBe(false);
      const index = duel.spawns.findIndex((sp) => sp.pos.x === p.pos.x && sp.pos.z === p.pos.z);
      counts.set(index, (counts.get(index) ?? 0) + 1);
    }
    for (const n of counts.values()) expect(n).toBeLessThanOrEqual(80);
  });
});
