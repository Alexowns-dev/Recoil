import type { BodyExtents } from './collision';
import { secondsToTicks } from './config';
import { bodyExtents } from './crouch';
import { raycastEntity, raycastLevel, rayHit } from './raycast';
import {
  Buttons,
  ImpulseKind,
  SimEventKind,
  type EntityState,
  type InputCmd,
  type ShotEvent,
} from './types';
import { vec3 } from './vec';
import { emitEvent, type World } from './world';

// Scratch, reused every shot.
const origin = vec3();
const dir = vec3();
const targetExtents: BodyExtents = { halfWidth: 0, height: 0 };

/** Unit view direction from yaw/pitch (yaw 0 looks along -Z, positive pitch looks up). */
export function viewDirection(yaw: number, pitch: number, out = dir): typeof dir {
  const cp = Math.cos(pitch);
  out.x = -Math.sin(yaw) * cp;
  out.y = Math.sin(pitch);
  out.z = -Math.cos(yaw) * cp;
  return out;
}

/**
 * SPEC 5.1 step 1: apply the impacts and damage collected in the previous tick. Two
 * entities can kill each other in the same tick; both die.
 */
export function applyPending(world: World, index: number): void {
  const e = world.entities[index] as EntityState;
  const p = e.pendingImpulse;
  if (!e.alive) {
    p.x = 0;
    p.y = 0;
    p.z = 0;
    e.pendingDamage = 0;
    return;
  }
  if (e.pendingDamage > 0) {
    const dealt = Math.min(e.hp, e.pendingDamage);
    e.hp -= dealt;
    emitEvent(world, SimEventKind.damage, index, dealt, e.pendingDamageFrom);
    if (e.hp <= 0) {
      e.alive = false;
      emitEvent(world, SimEventKind.kill, index, 0, e.pendingDamageFrom);
    }
    e.pendingDamage = 0;
    e.pendingDamageFrom = -1;
  }
  if (p.x === 0 && p.y === 0 && p.z === 0) return;
  e.vel.x += p.x;
  e.vel.y += p.y;
  e.vel.z += p.z;
  e.lastImpulse.x = p.x;
  e.lastImpulse.y = p.y;
  e.lastImpulse.z = p.z;
  e.lastImpulseKind = ImpulseKind.impact;
  e.staggerTicks = secondsToTicks(world.config.movement.knockbackTime);
  p.x = 0;
  p.y = 0;
  p.z = 0;
  leaveGroundIfRising(e);
}

/** An upward push lifts a grounded body off at once (no friction this tick, no coyote jump). */
function leaveGroundIfRising(e: EntityState): void {
  if (e.onGround && e.vel.y > 0) {
    e.onGround = false;
    e.jumpedSinceGrounded = true;
  }
}

/**
 * SPEC 5.1 step 3 for one entity: fire if the trigger is down and the weapon is ready.
 * Hits are evaluated against tick-start positions (nothing has moved yet in this tick);
 * impacts are only collected here and applied next tick, so entity order does not matter.
 */
export function tryFire(world: World, index: number, cmd: Readonly<InputCmd>): void {
  const e = world.entities[index] as EntityState;
  const config = world.config;
  const w = config.weapon;
  if (!e.alive) return;
  if (e.fireCooldownTicks > 0) e.fireCooldownTicks--;
  if ((cmd.buttons & Buttons.fire) === 0 || e.fireCooldownTicks > 0) return;
  e.fireCooldownTicks = secondsToTicks(w.fireInterval);

  origin.x = e.pos.x;
  origin.y = e.pos.y + (e.crouched ? config.body.crouchEyeHeight : config.body.eyeHeight);
  origin.z = e.pos.z;
  viewDirection(e.yaw, e.pitch, dir);

  raycastLevel(origin, dir, world.level.boxes, w.range);
  const { entities } = world;
  for (let i = 0; i < entities.length; i++) {
    if (i === index) continue;
    const target = entities[i] as EntityState;
    if (!target.alive) continue;
    const seen = world.hitPosition?.(index, i) ?? target.pos;
    raycastEntity(origin, dir, seen, bodyExtents(target, config, targetExtents), i);
  }

  let headshot = false;
  if (rayHit.entity >= 0) {
    const target = entities[rayHit.entity] as EntityState;
    // Head zone: the top `headZone` m of the target's (crouch-aware) box.
    const top = target.pos.y + bodyExtents(target, config, targetExtents).height;
    headshot = origin.y + dir.y * rayHit.t >= top - config.body.headZone;
    if (!target.invulnerable) {
      target.pendingDamage += headshot ? w.headDamage : w.damage;
      target.pendingDamageFrom = index;
    }
    target.pendingImpulse.x += dir.x * w.impactImpulse;
    target.pendingImpulse.y += dir.y * w.impactImpulse + w.impactUp;
    target.pendingImpulse.z += dir.z * w.impactImpulse;
  }

  const recoil = e.charges > 0;
  if (recoil) {
    e.charges--;
    e.vel.x -= dir.x * w.recoilImpulse;
    e.vel.y -= dir.y * w.recoilImpulse;
    e.vel.z -= dir.z * w.recoilImpulse;
    e.lastImpulse.x = -dir.x * w.recoilImpulse;
    e.lastImpulse.y = -dir.y * w.recoilImpulse;
    e.lastImpulse.z = -dir.z * w.recoilImpulse;
    e.lastImpulseKind = ImpulseKind.recoil;
    leaveGroundIfRising(e);
  }

  recordShot(world, index, recoil, headshot);
}

function recordShot(world: World, shooter: number, recoil: boolean, headshot: boolean): void {
  if (world.shotCount >= world.shots.length) return;
  const s = world.shots[world.shotCount++] as ShotEvent;
  const t = rayHit.t;
  s.shooter = shooter;
  s.origin.x = origin.x;
  s.origin.y = origin.y;
  s.origin.z = origin.z;
  s.end.x = origin.x + dir.x * t;
  s.end.y = origin.y + dir.y * t;
  s.end.z = origin.z + dir.z * t;
  s.normal.x = rayHit.hit ? rayHit.nx : 0;
  s.normal.y = rayHit.hit ? rayHit.ny : 0;
  s.normal.z = rayHit.hit ? rayHit.nz : 0;
  s.hitEntity = rayHit.entity;
  s.hitSomething = rayHit.hit;
  s.headshot = headshot;
  s.recoil = recoil;
}
