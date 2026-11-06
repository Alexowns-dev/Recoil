import {
  findGround,
  groundHit,
  moveAndSlide,
  SKIN,
  type BodyExtents,
  type MoveResult,
} from './collision';
import { secondsToTicks, TICK_DT } from './config';
import { bodyExtents, endSlide, tickSlide, updateCrouch } from './crouch';
import { dequantizeAngle, EMPTY_CMD } from './input';
import { stepDynamic, stepPads } from './dynamic';
import { adsSpeedFactor, updateGun } from './gun';
import { applyHorizontal, tryJump } from './movement';
import { SimEventKind, type EntityState, type InputCmd } from './types';
import { vec3 } from './vec';
import { applyPending, tryFire } from './weapon';
import { emitEvent, type World } from './world';

// Scratch state, reused every tick.
const delta = vec3();
const moveResult: MoveResult = { hitFloor: false, hitCeiling: false, hitWall: false };
const extents: BodyExtents = { halfWidth: 0, height: 0 };

/**
 * Advances the whole world by one tick (SPEC 5.1). `cmds[i]` drives entity `i`;
 * missing entries mean no input (dummies). The network client predicts floor recoil
 * from level geometry while the server resolves whether an enemy intercepted the shot.
 */
export function stepWorld(
  world: World,
  cmds: readonly Readonly<InputCmd>[],
  predictFloorRecoil = false,
): void {
  const { entities, config } = world;
  const m = config.movement;
  const boxes = world.dynamic.solids;

  world.shotCount = 0;
  world.eventCount = 0;

  // Step 0 (v2 M25): movers carry their riders, gates sink.
  stepDynamic(world);

  // Step 1: impact impulses collected in the previous tick.
  for (let i = 0; i < entities.length; i++) applyPending(world, i);

  // Step 2: view angles, crouch/slide state, jumps.
  for (let i = 0; i < entities.length; i++) {
    const e = entities[i] as EntityState;
    const cmd = cmds[i] ?? EMPTY_CMD;
    if (!e.alive) continue;
    e.yaw = dequantizeAngle(cmd.yaw);
    e.pitch = dequantizeAngle(cmd.pitch);
    const wasSliding = e.slideTicks > 0;
    updateCrouch(e, cmd, config, boxes);
    if (!wasSliding && e.slideTicks > 0) emitEvent(world, SimEventKind.slideStart, i);
    if (tryJump(e, cmd, m)) {
      emitEvent(world, SimEventKind.jump, i);
      if (e.slideTicks > 0) endSlide(e, m);
    }
    updateGun(e, cmd, config);
  }

  // Step 3: shots against tick-start positions; own recoil now, impacts next tick.
  for (let i = 0; i < entities.length; i++)
    tryFire(world, i, cmds[i] ?? EMPTY_CMD, predictFloorRecoil);

  // Step 4: acceleration, friction, gravity, movement, ground state, timers.
  for (let i = 0; i < entities.length; i++) {
    const e = entities[i] as EntityState;
    const cmd = cmds[i] ?? EMPTY_CMD;
    if (e.alive) integrate(world, i, e, cmd);
    e.prevButtons = cmd.buttons;
  }
  stepPads(world);

  world.tick++;
}

function integrate(world: World, index: number, e: EntityState, cmd: Readonly<InputCmd>): void {
  const m = world.config.movement;
  const boxes = world.dynamic.solids;
  bodyExtents(e, world.config, extents);

  applyHorizontal(e, cmd, m, e.onGround, adsSpeedFactor(e, world.config));

  // Trapezoid integration: move with the mean of old and new vertical velocity, so
  // jump heights match v^2 / (2g) exactly under constant gravity.
  const vyOld = e.vel.y;
  if (!e.onGround) e.vel.y = vyOld - m.gravity * TICK_DT;
  delta.x = e.vel.x * TICK_DT;
  delta.y = ((vyOld + e.vel.y) / 2) * TICK_DT;
  delta.z = e.vel.z * TICK_DT;
  const wasGrounded = e.onGround;
  const fallSpeed = -e.vel.y; // before a floor hit zeroes it
  moveAndSlide(e.pos, e.vel, delta, boxes, extents, moveResult);

  if (!(e.vel.y <= 0 && findGround(e.pos, boxes, extents))) {
    e.onGround = false;
    e.ticksSinceGrounded++;
  } else {
    if (!wasGrounded) {
      emitEvent(world, SimEventKind.land, index, Math.max(0, fallSpeed));
      e.landTicks = secondsToTicks(m.landingTime);
    }
    e.pos.y = groundHit.top + SKIN;
    e.vel.y = 0;
    e.onGround = true;
    e.ticksSinceGrounded = 0;
    e.jumpedSinceGrounded = false;
    e.charges = world.config.weapon.maxCharges;
  }
  tickSlide(e, m);
  if (e.jumpBufferTicks > 0) e.jumpBufferTicks--;
  if (e.hopChain > 0 && --e.hopRestTicks <= 0) {
    // One step of hop fatigue back; within the free hops the chain is over.
    e.hopChain = e.hopChain > m.hopFreeHops ? e.hopChain - 1 : 0;
    e.hopRestTicks = secondsToTicks(m.hopRecover);
  }
  if (e.staggerTicks > 0) e.staggerTicks--;
  if (e.landTicks > 0 && e.onGround) e.landTicks--;
}
