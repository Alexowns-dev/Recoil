import { describe, expect, it } from 'vitest';
import { cloneConfig, defaultConfig } from '../../sim/config';
import { createInputCmd } from '../../sim/input';
import type { Checkpoint, InputCmd, LevelDef } from '../../sim/types';
import { GHOST_TICKS_PER_SAMPLE } from '../ghost';
import { Session } from '../session';
import { TimeTrialMode } from './timeTrial';

function gate(z: number, respawnYaw = 0): Checkpoint {
  return {
    min: { x: -3, y: 0, z: z - 0.5 },
    max: { x: 3, y: 3, z: z + 0.5 },
    respawn: { x: 0, y: 0, z: z - 1 },
    respawnYaw,
  };
}

/** A straight 3-gate strip over the void, run along -Z. */
export const stripCourse: LevelDef = {
  id: 'strip',
  version: 1,
  boxes: [{ min: { x: -3, y: -1, z: -40 }, max: { x: 3, y: 0, z: 5 }, material: 'floor' }],
  spawn: { x: 0, y: 0, z: 0 },
  spawnYaw: 0,
  killY: -20,
  dummies: [],
  course: {
    checkpoints: [gate(-3), gate(-15, 0.5), gate(-30)],
    medals: { gold: 4, silver: 5, bronze: 6 },
    medalsProvisional: true,
  },
};

function setup(): { session: Session; mode: TimeTrialMode; cmd: InputCmd } {
  const mode = new TimeTrialMode(stripCourse.course!);
  const session = new Session(stripCourse, cloneConfig(defaultConfig), mode);
  return { session, mode, cmd: createInputCmd() };
}

function runUntilFinished(s: ReturnType<typeof setup>, maxTicks = 1000): void {
  s.cmd.moveZ = 1;
  for (let i = 0; i < maxTicks && !s.mode.finished; i++) s.session.tick(s.cmd);
}

describe('time trial', () => {
  it('starts the clock at the start gate and stops it at the finish', () => {
    const s = setup();
    s.session.tick(s.cmd); // standing still: not started
    expect(s.mode.started).toBe(false);
    runUntilFinished(s);
    expect(s.mode.finished).toBe(true);
    expect(s.mode.splits).toHaveLength(3);
    expect(s.mode.splits[0]).toBe(0);
    const total = s.mode.splits[2] as number;
    expect(s.mode.elapsedTicks(s.session.world.tick + 100)).toBe(total);
    // 27 m between start and finish gates at <= 8 m/s: at least 3.3 s.
    expect(total).toBeGreaterThan(3.3 * 60);
  });

  it('only counts checkpoints in order', () => {
    const s = setup();
    s.session.player.pos.z = -15; // skip the start gate, stand in gate 1
    s.session.tick(s.cmd);
    expect(s.mode.next).toBe(0);
    expect(s.mode.started).toBe(false);
  });

  it('respawns at the last checkpoint passed, facing its yaw, with the clock running', () => {
    const s = setup();
    let respawnYaw = NaN;
    s.mode.onRespawn = (yaw) => {
      respawnYaw = yaw;
    };
    s.cmd.moveZ = 1;
    while (s.mode.next < 2) s.session.tick(s.cmd);
    s.cmd.moveZ = 0;
    s.session.player.pos.x = 10; // off the strip
    s.session.player.onGround = false;
    for (let i = 0; i < 200 && Number.isNaN(respawnYaw); i++) s.session.tick(s.cmd);
    expect(respawnYaw).toBe(0.5);
    expect(s.session.player.pos).toEqual(stripCourse.course!.checkpoints[1]!.respawn);
    expect(s.mode.finished).toBe(false);
    expect(s.mode.elapsedTicks(s.session.world.tick)).toBeGreaterThan(0);
  });

  it('records a ghost sample every 2 ticks from the start', () => {
    const s = setup();
    runUntilFinished(s);
    const total = s.mode.splits[2] as number;
    expect(s.mode.ghost.length).toBe(Math.floor((total - 1) / GHOST_TICKS_PER_SAMPLE) + 1);
  });

  it('resets on restart', () => {
    const s = setup();
    runUntilFinished(s);
    s.session.restart();
    expect(s.mode.started).toBe(false);
    expect(s.mode.splits).toEqual([]);
    expect(s.mode.ghost.length).toBe(0);
  });
});
