import { findGround, moveAndSlide, SKIN, type BodyExtents, type MoveResult } from './collision';
import { TICK_DT } from './config';
import { dequantizeAngle, EMPTY_CMD } from './input';
import { applyHorizontal, tryJump } from './movement';
import type { EntityState, InputCmd } from './types';
import { vec3 } from './vec';
import type { World } from './world';

// Scratch state, reused every tick.
const delta = vec3();
const moveResult: MoveResult = { hitFloor: false, hitCeiling: false, hitWall: false };
const extents: BodyExtents = { halfWidth: 0, height: 0 };

/**
 * Advances the whole world by one tick (SPEC 5.1). `cmds[i]` drives entity `i`;
 * missing entries mean no input (dummies).
 */
export function stepWorld(world: World, cmds: readonly Readonly<InputCmd>[]): void {
  const { entities, config } = world;
  const m = config.movement;
  extents.halfWidth = config.body.width / 2;
  extents.height = config.body.height;

  // Step 1: impact impulses from the previous tick (M3).

  // Step 2: view angles and jumps.
  for (let i = 0; i < entities.length; i++) {
    const e = entities[i] as EntityState;
    const cmd = cmds[i] ?? EMPTY_CMD;
    e.yaw = dequantizeAngle(cmd.yaw);
    e.pitch = dequantizeAngle(cmd.pitch);
    tryJump(e, cmd, m);
  }

  // Step 3: shots against tick-start positions (M3).

  // Step 4: acceleration, friction, gravity, movement, ground state, timers.
  for (let i = 0; i < entities.length; i++) {
    const e = entities[i] as EntityState;
    const cmd = cmds[i] ?? EMPTY_CMD;
    integrate(world, e, cmd);
    e.prevButtons = cmd.buttons;
  }

  world.tick++;
}

function integrate(world: World, e: EntityState, cmd: Readonly<InputCmd>): void {
  const m = world.config.movement;
  const boxes = world.level.boxes;

  applyHorizontal(e, cmd, m, e.onGround);

  // Trapezoid integration: move with the mean of old and new vertical velocity, so
  // jump heights match v^2 / (2g) exactly under constant gravity.
  const vyOld = e.vel.y;
  if (!e.onGround) e.vel.y = vyOld - m.gravity * TICK_DT;
  delta.x = e.vel.x * TICK_DT;
  delta.y = ((vyOld + e.vel.y) / 2) * TICK_DT;
  delta.z = e.vel.z * TICK_DT;
  moveAndSlide(e.pos, e.vel, delta, boxes, extents, moveResult);

  const ground = e.vel.y <= 0 ? findGround(e.pos, boxes, extents) : NaN;
  if (Number.isNaN(ground)) {
    e.onGround = false;
    e.ticksSinceGrounded++;
  } else {
    e.pos.y = ground + SKIN;
    e.vel.y = 0;
    e.onGround = true;
    e.ticksSinceGrounded = 0;
    e.jumpedSinceGrounded = false;
  }
  if (e.jumpBufferTicks > 0) e.jumpBufferTicks--;
}
