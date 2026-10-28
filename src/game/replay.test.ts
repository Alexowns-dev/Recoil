import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cloneConfig, defaultConfig } from '../sim/config';
import { createInputCmd, quantizePitch, quantizeYaw } from '../sim/input';
import { Buttons } from '../sim/types';
import { levels } from '../levels';
import { stripCourse } from './modes/stripCourse.fixture';
import { TimeTrialMode } from './modes/timeTrial';
import { createReplay, parseReplay, simulateReplay } from './replay';
import { Session } from './session';

/** Plays a scripted run on the strip course: walk, hop, shoot backwards, finish. */
function scriptedRun(): { session: Session; mode: TimeTrialMode } {
  const mode = new TimeTrialMode(stripCourse.course!);
  const session = new Session(stripCourse, cloneConfig(defaultConfig), mode);
  const cmd = createInputCmd();
  cmd.moveZ = 1;
  for (let t = 0; t < 900 && !mode.finished; t++) {
    cmd.yaw = quantizeYaw(t === 120 ? Math.PI : Math.sin(t / 40) * 0.2);
    cmd.pitch = quantizePitch(0);
    cmd.buttons = (t % 50 === 10 ? Buttons.jump : 0) | (t === 120 ? Buttons.fire : 0);
    session.tick(cmd);
  }
  for (let t = 0; t < 30; t++) session.tick(cmd); // a few ticks after the finish
  return { session, mode };
}

describe('replays', () => {
  it('re-simulate to exactly the same time, splits and state', () => {
    const { session, mode } = scriptedRun();
    expect(mode.finished).toBe(true);
    const replay = parseReplay(JSON.stringify(createReplay(session, mode)));
    const result = simulateReplay(replay, stripCourse);
    expect(result).toEqual(replay.result);
    expect(result.ticks).toBe(mode.splits[mode.splits.length - 1]);
  });

  it('carry the config they were played with', () => {
    const mode = new TimeTrialMode(stripCourse.course!);
    const config = cloneConfig(defaultConfig);
    config.movement.groundMaxSpeed = 12;
    const session = new Session(stripCourse, config, mode);
    const cmd = createInputCmd();
    cmd.moveZ = 1;
    while (!mode.finished) session.tick(cmd);
    const replay = createReplay(session, mode);
    expect(replay.config.movement.groundMaxSpeed).toBe(12);
    expect(simulateReplay(replay, stripCourse).ticks).toBe(replay.result.ticks);
  });

  it('refuse a different level version', () => {
    const { session, mode } = scriptedRun();
    const replay = createReplay(session, mode);
    expect(() => simulateReplay(replay, { ...stripCourse, version: 2 })).toThrow(/v1/);
  });

  it('reject files that are not replays', () => {
    expect(() => parseReplay('{"format":"x"}')).toThrow('not a kickflip replay');
  });
});

// Regression runs (SPEC M5): every exported run in replays/ must still finish in exactly
// the recorded time. A failure means the physics changed for real players' runs.
const REPLAY_DIR = join(process.cwd(), 'replays');
const files = existsSync(REPLAY_DIR)
  ? readdirSync(REPLAY_DIR).filter((f) => f.endsWith('.json'))
  : [];

describe('recorded runs in replays/', () => {
  it('folder exists', () => {
    expect(existsSync(REPLAY_DIR)).toBe(true);
  });

  for (const file of files) {
    it(`${file} reproduces its time`, () => {
      const replay = parseReplay(readFileSync(join(REPLAY_DIR, file), 'utf8'));
      const level = levels[replay.levelId];
      expect(level, `unknown level ${replay.levelId}`).toBeDefined();
      const result = simulateReplay(replay, level!);
      expect(result.finished).toBe(replay.result.finished);
      expect(result.ticks).toBe(replay.result.ticks);
      expect(result.splits).toEqual(replay.result.splits);
    });
  }
});
