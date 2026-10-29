import { describe, expect, it } from 'vitest';
import { cloneConfig, defaultConfig, secondsToTicks } from '../../sim/config';
import { createInputCmd } from '../../sim/input';
import type { EntityState, LevelDef } from '../../sim/types';
import { Session } from '../session';
import { PlaygroundMode } from './playground';

/** A 10 x 10 m ledge over the void; the dummy stands near the +X edge. */
const ledge: LevelDef = {
  id: 'ledge',
  version: 1,
  boxes: [{ min: { x: -5, y: -1, z: -5 }, max: { x: 5, y: 0, z: 5 }, material: 'floor' }],
  spawn: { x: 0, y: 0, z: 0 },
  spawnYaw: 0,
  killY: -20,
  dummies: [{ x: 4, y: 0, z: 0 }],
};

const RESPAWN_TICKS = secondsToTicks(defaultConfig.rules.dummyRespawnDelay);

function setup(): { session: Session; mode: PlaygroundMode; tick: (n: number) => void } {
  const mode = new PlaygroundMode();
  const session = new Session(ledge, cloneConfig(defaultConfig), mode);
  const cmd = createInputCmd();
  const tick = (n: number): void => {
    for (let i = 0; i < n; i++) session.tick(cmd);
  };
  return { session, mode, tick };
}

function dummyOf(s: ReturnType<typeof setup>): EntityState {
  return s.session.world.entities[1] as EntityState;
}

/** Pushes the dummy off the edge and returns the tick at which it was counted. */
function pushDummyOff(s: ReturnType<typeof setup>): number {
  const dummy = dummyOf(s);
  dummy.vel.x = 20;
  dummy.onGround = false;
  for (let t = 0; t < 600 && s.mode.ringOuts === 0; t++) s.tick(1);
  if (s.mode.ringOuts === 0) throw new Error('the dummy never fell off');
  return s.session.world.tick;
}

describe('playground mode', () => {
  it('counts a dummy falling below killY exactly once', () => {
    const s = setup();
    pushDummyOff(s);
    s.tick(RESPAWN_TICKS - 5);
    expect(s.mode.ringOuts).toBe(1);
    expect(s.mode.isWaiting(1)).toBe(true);
  });

  it(`respawns the dummy exactly ${RESPAWN_TICKS} ticks after it is counted`, () => {
    const s = setup();
    const counted = pushDummyOff(s);
    s.tick(RESPAWN_TICKS - 1);
    expect(s.session.world.tick).toBe(counted + RESPAWN_TICKS - 1);
    expect(s.mode.isWaiting(1)).toBe(true);
    s.tick(1);
    expect(s.mode.isWaiting(1)).toBe(false);
    expect(dummyOf(s).pos).toEqual(ledge.dummies[0]);
  });

  it('sends the player straight back to the spawn below killY', () => {
    const s = setup();
    s.session.player.pos.x = 20; // off the ledge
    s.session.player.onGround = false;
    let respawnedAt = -1;
    for (let t = 0; t < 300 && respawnedAt < 0; t++) {
      s.tick(1);
      if (s.session.player.pos.x === ledge.spawn.x) respawnedAt = t;
    }
    expect(respawnedAt).toBeGreaterThan(0);
    expect(s.session.player.pos).toEqual(ledge.spawn);
    expect(s.mode.ringOuts).toBe(0);
  });

  it('resets the counter and pending respawns on restart', () => {
    const s = setup();
    pushDummyOff(s);
    s.session.restart();
    expect(s.mode.ringOuts).toBe(0);
    expect(s.mode.isWaiting(1)).toBe(false);
    expect(dummyOf(s).pos).toEqual(ledge.dummies[0]);
  });
});
