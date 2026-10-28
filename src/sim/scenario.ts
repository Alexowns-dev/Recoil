import { cloneConfig, defaultConfig, type GameConfig } from './config';
import { createInputCmd, quantizeYaw } from './input';
import { stepWorld } from './step';
import type { Box, EntityState, InputCmd, LevelDef } from './types';
import { addEntity, createWorld, type World } from './world';

/**
 * Helpers for headless scenarios (tests, metrics, bench). Not used by the game loop.
 */
export const FLAT_FLOOR: Box = {
  min: { x: -500, y: -1, z: -500 },
  max: { x: 500, y: 0, z: 500 },
  material: 'floor',
};

export function flatLevel(extra: Box[] = []): LevelDef {
  return {
    id: 'flat',
    version: 1,
    boxes: [FLAT_FLOOR, ...extra],
    spawn: { x: 0, y: 0, z: 0 },
    spawnYaw: 0,
    killY: -20,
    dummies: [],
  };
}

export interface Scenario {
  world: World;
  player: EntityState;
  cmd: InputCmd;
}

/** World with one player standing on the spawn (settled for one tick). */
export function createScenario(level: LevelDef = flatLevel(), config?: GameConfig): Scenario {
  const world = createWorld(level, config ?? cloneConfig(defaultConfig));
  const player = addEntity(world, level.spawn, level.spawnYaw);
  const cmd = createInputCmd();
  cmd.yaw = quantizeYaw(level.spawnYaw);
  stepWorld(world, [cmd]);
  return { world, player, cmd };
}

/** Puts the player in the air at height `y`, clear of ground state and coyote time. */
export function placeInAir(s: Scenario, y: number): void {
  s.player.pos.y = y;
  s.player.onGround = false;
  s.player.ticksSinceGrounded = 1000;
  s.player.jumpedSinceGrounded = true;
}

/** Sets the cmd yaw so "forward" points along the current horizontal velocity. */
export function aimAlongVelocity(s: Scenario): void {
  const v = s.player.vel;
  s.cmd.yaw = quantizeYaw(Math.atan2(-v.x, -v.z));
}

/** Steps `ticks` times with the scenario's current cmd; `each` may change the cmd per tick. */
export function run(s: Scenario, ticks: number, each?: (tick: number) => void): void {
  for (let i = 0; i < ticks; i++) {
    each?.(i);
    s.cmd.tick = s.world.tick;
    stepWorld(s.world, [s.cmd]);
  }
}

/** Steps until `done` returns true or `maxTicks` pass; returns the number of ticks run. */
export function runUntil(s: Scenario, done: () => boolean, maxTicks = 6000): number {
  let n = 0;
  while (n < maxTicks && !done()) {
    s.cmd.tick = s.world.tick;
    stepWorld(s.world, [s.cmd]);
    n++;
  }
  return n;
}
