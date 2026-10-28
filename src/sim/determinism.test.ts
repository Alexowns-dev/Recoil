import { describe, expect, it } from 'vitest';
import { TICK_RATE } from './config';
import { createInputCmd, quantizeYaw } from './input';
import { hashWorld } from './hash';
import { flatLevel } from './scenario';
import { stepWorld } from './step';
import { Buttons, type Box, type InputCmd } from './types';
import { addEntity, createWorld } from './world';
import { cloneConfig, defaultConfig } from './config';

/** Small seeded PRNG (mulberry32) to script varied but reproducible inputs. */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function scriptedInputs(seconds: number, seed: number): InputCmd[] {
  const rand = prng(seed);
  const cmds: InputCmd[] = [];
  let yaw = 0;
  let moveX = 0;
  let moveZ = 1;
  let buttons = 0;
  for (let t = 0; t < seconds * TICK_RATE; t++) {
    if (t % 20 === 0) {
      moveX = Math.floor(rand() * 3) - 1;
      moveZ = Math.floor(rand() * 3) - 1;
      buttons =
        (rand() < 0.4 ? Buttons.jump : 0) |
        (rand() < 0.25 ? Buttons.crouch : 0) |
        (rand() < 0.3 ? Buttons.fire : 0) |
        (rand() < 0.5 ? Buttons.sprint : 0);
    }
    yaw += (rand() - 0.5) * 0.2;
    const cmd = createInputCmd();
    cmd.tick = t;
    cmd.moveX = moveX;
    cmd.moveZ = moveZ;
    cmd.yaw = quantizeYaw(yaw);
    cmd.buttons = buttons;
    cmds.push(cmd);
  }
  return cmds;
}

const obstacles: Box[] = [
  { min: { x: -3, y: 0, z: -3 }, max: { x: 3, y: 1, z: 3 }, material: 'platform' },
  { min: { x: 6, y: 0, z: -20 }, max: { x: 6.5, y: 5, z: 20 }, material: 'wall' },
  { min: { x: -8, y: 2.2, z: -8 }, max: { x: -4, y: 2.6, z: 8 }, material: 'platform' },
];

function simulate(cmds: readonly InputCmd[]): number {
  const world = createWorld(flatLevel(obstacles), cloneConfig(defaultConfig));
  addEntity(world, { x: 0, y: 1, z: 6 });
  addEntity(world, { x: -6, y: 0, z: 0 }); // dummy, no input
  for (const cmd of cmds) stepWorld(world, [cmd]);
  return hashWorld(world);
}

describe('determinism', () => {
  const cmds = scriptedInputs(20, 1234);

  it('produces the same state hash for the same 20 s of input', () => {
    expect(simulate(cmds)).toBe(simulate(cmds));
  });

  it('produces a different hash when one input changes', () => {
    const changed = cmds.map((c) => ({ ...c }));
    // A single air tick can legitimately have no effect (air accel only adds speed
    // below airWishSpeedCap), so flip the movement over a window of ticks.
    for (let t = 280; t < 320; t++) {
      const c = changed[t] as InputCmd;
      c.moveZ = c.moveZ === 1 ? -1 : 1;
    }
    expect(simulate(changed)).not.toBe(simulate(cmds));
  });
});
