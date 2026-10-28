import type { GameConfig } from './config';
import type { EntityState, LevelDef, Vec3 } from './types';
import { vec3 } from './vec';

export interface World {
  tick: number;
  level: LevelDef;
  /** Shared, live-tunable config. Read every tick, never cached. */
  config: GameConfig;
  /** Stepped in array order; index = id. */
  entities: EntityState[];
}

export function createWorld(level: LevelDef, config: GameConfig): World {
  return { tick: 0, level, config, entities: [] };
}

export function createEntity(
  id: number,
  pos: Readonly<Vec3>,
  yaw: number,
  charges: number,
): EntityState {
  return {
    id,
    pos: vec3(pos.x, pos.y, pos.z),
    vel: vec3(),
    yaw,
    pitch: 0,
    onGround: false,
    ticksSinceGrounded: 0,
    jumpedSinceGrounded: false,
    jumpBufferTicks: 0,
    prevButtons: 0,
    crouched: false,
    slideTicks: 0,
    slideCooldownTicks: 0,
    charges,
    lastWallFace: -1,
  };
}

export function addEntity(world: World, pos: Readonly<Vec3>, yaw = 0): EntityState {
  const e = createEntity(world.entities.length, pos, yaw, world.config.movement.maxCharges);
  world.entities.push(e);
  return e;
}

/** Puts an entity back to a fresh state at `pos` without allocating. */
export function resetEntity(
  e: EntityState,
  pos: Readonly<Vec3>,
  yaw: number,
  charges: number,
): void {
  e.pos.x = pos.x;
  e.pos.y = pos.y;
  e.pos.z = pos.z;
  e.vel.x = 0;
  e.vel.y = 0;
  e.vel.z = 0;
  e.yaw = yaw;
  e.pitch = 0;
  e.onGround = false;
  e.ticksSinceGrounded = 0;
  e.jumpedSinceGrounded = false;
  e.jumpBufferTicks = 0;
  e.prevButtons = 0;
  e.crouched = false;
  e.slideTicks = 0;
  e.slideCooldownTicks = 0;
  e.charges = charges;
  e.lastWallFace = -1;
}
