import { describe, expect, it } from 'vitest';
import { Bot } from '../bot/bot';
import { botDifficulties, cloneConfig, defaultConfig, secondsToTicks } from '../sim/config';
import { hashWorld } from '../sim/hash';
import { createInputCmd } from '../sim/input';
import { Buttons, WEAPON_SELECT_MASK, type Box, type LevelDef } from '../sim/types';
import { duel1 } from '../levels/duel1';
import { DuelMatch } from './duelMatch';

const medium = botDifficulties.medium;

/** Duel arena with an optional wall between the two spawns. */
function arena(wall: boolean): LevelDef {
  const blocker: Box = {
    min: { x: -15, y: 0, z: -0.5 },
    max: { x: 15, y: 10, z: 0.5 },
    material: 'wall',
  };
  return { ...duel1, id: 'bot-test', boxes: wall ? [...duel1.boxes, blocker] : duel1.boxes };
}

function botDuel(seed: number, a = medium, b = medium): DuelMatch {
  return new DuelMatch(duel1, cloneConfig(defaultConfig), a, seed, { skill: b, seed: seed + 1000 });
}

function play(match: DuelMatch, ticks: number): void {
  const idle = createInputCmd();
  for (let t = 0; t < ticks; t++) match.tick(idle);
}

describe('bot', () => {
  it('only reads the world (state hash unchanged by think)', () => {
    const match = botDuel(1);
    play(match, 120);
    const world = match.session.world;
    const before = hashWorld(world);
    const bot = new Bot(duel1.duel!, medium, 5);
    bot.reset(0);
    for (let i = 0; i < 50; i++) bot.think(world, match.botEntity, 0);
    expect(hashWorld(world)).toBe(before);
  });

  it('plays a whole duel the same way for the same seed', () => {
    const a = botDuel(7);
    const b = botDuel(7);
    play(a, 3600);
    play(b, 3600);
    expect(hashWorld(a.session.world)).toBe(hashWorld(b.session.world));
    expect(a.mode.scores).toEqual(b.mode.scores);
  });

  it('never fires without line of sight', () => {
    const match = new DuelMatch(arena(true), cloneConfig(defaultConfig), medium, 3);
    const idle = createInputCmd();
    let fired = 0;
    for (let t = 0; t < 600; t++) {
      match.tick(idle);
      const { shots, shotCount } = match.session.world;
      // Shots straight down are recoil boosts (movement), not shots at the player.
      for (let i = 0; i < shotCount; i++) {
        const s = shots[i]!;
        const down = s.origin.y - s.end.y > Math.hypot(s.end.x - s.origin.x, s.end.z - s.origin.z);
        if (!down) fired++;
      }
    }
    expect(fired).toBe(0);
  });

  it('waits its reaction time before the first shot', () => {
    const match = new DuelMatch(duel1, cloneConfig(defaultConfig), medium, 4);
    // Player stands in the open in front of the bot.
    match.session.player.pos.x = 0;
    match.session.player.pos.z = -4;
    const idle = createInputCmd();
    let firstShot = -1;
    for (let t = 0; t < 300 && firstShot < 0; t++) {
      match.tick(idle);
      if (match.session.world.shotCount > 0) firstShot = t;
    }
    // The reaction is rolled per sighting between 75 % and 125 % of the difficulty's value.
    expect(firstShot).toBeGreaterThan(secondsToTicks(medium.reaction * 0.75));
  });

  it('aims within its error band when it fires', () => {
    const match = new DuelMatch(duel1, cloneConfig(defaultConfig), medium, 11);
    const idle = createInputCmd();
    const errors: number[] = [];
    for (let t = 0; t < 1200; t++) {
      // The player stands in the open (out of its spawn shelter), also after a respawn.
      if (match.session.player.alive && match.session.player.pos.z > 10) {
        match.session.player.pos.z = 5;
      }
      match.tick(idle);
      const shot = match.session.world.shots[0];
      if (match.session.world.shotCount === 0 || !shot || shot.shooter !== match.botEntity)
        continue;
      // A shot straight down is a recoil boost (movement), not aimed at the player.
      const flat = Math.hypot(shot.end.x - shot.origin.x, shot.end.z - shot.origin.z);
      if (shot.origin.y - shot.end.y > flat) continue;
      const me = match.session.world.entities[match.botEntity]!;
      const foe = match.session.player;
      const want = Math.atan2(-(foe.pos.x - me.pos.x), -(foe.pos.z - me.pos.z));
      const err = Math.abs(Math.atan2(Math.sin(want - me.yaw), Math.cos(want - me.yaw)));
      errors.push((err * 180) / Math.PI);
    }
    expect(errors.length).toBeGreaterThan(3);
    // 3 sigma of the aim error plus the fire cone, plus a little for the target moving.
    // The bot aims where the target was trackLag ago and spreads more while it runs.
    const band = 3 * medium.aimError * (1 + medium.moveSpread) + medium.fireCone + 3;
    for (const e of errors) expect(e).toBeLessThan(band);
  });

  it('hard clearly beats easy over a set of duels', () => {
    let hardWins = 0;
    let easyWins = 0;
    let hardPoints = 0;
    let easyPoints = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const match = botDuel(seed, botDifficulties.hard, botDifficulties.easy);
      play(match, 3600);
      const [easy, hard] = match.mode.scores;
      hardPoints += hard;
      easyPoints += easy;
      if (hard > easy) hardWins++;
      else if (easy > hard) easyWins++;
    }
    expect(hardWins).toBeGreaterThan(easyWins * 3);
    expect(hardPoints).toBeGreaterThan(easyPoints * 1.5);
  });

  it('uses only player buttons', () => {
    const match = botDuel(2);
    const allowed =
      Buttons.jump |
      Buttons.crouch |
      Buttons.fire |
      Buttons.sprint |
      Buttons.aim |
      Buttons.reload |
      WEAPON_SELECT_MASK;
    const bot = new Bot(duel1.duel!, botDifficulties.hard, 9);
    bot.reset(0);
    for (let t = 0; t < 300; t++) {
      const cmd = bot.think(match.session.world, match.botEntity, 0);
      expect(cmd.buttons & ~allowed).toBe(0);
      expect(Math.abs(cmd.moveX) + Math.abs(cmd.moveZ)).toBeLessThanOrEqual(2);
      match.tick(createInputCmd());
    }
  });
});
