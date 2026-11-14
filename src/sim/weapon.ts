import type { BodyExtents } from './collision';
import { secondsToTicks, type GunConfig } from './config';
import { hitExtents } from './crouch';
import { gunSpread, hash01, kickView, tierDamage } from './gun';
import { hitZone, Zone } from './hitZones';
import { raycastEntity, raycastLevel, rayHit } from './raycast';
import { hitSolid } from './dynamic';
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
const MAX_PITCH = (89 * Math.PI) / 180;

/** Damage after the gun's falloff over `distance` m. */
export function falloffDamage(gun: GunConfig, base: number, distance: number): number {
  if (distance <= gun.falloffStart) return base;
  const t = Math.min(1, (distance - gun.falloffStart) / (gun.falloffEnd - gun.falloffStart));
  return Math.round(base * (1 - (1 - gun.falloffMin) * t));
}

/**
 * A kill gives the killer health back, up to the maximum (v3 M31 playtest, Team Deathmatch
 * and Brawl). Called once per scored kill, so once per kill; a killer who died in the same
 * moment gets nothing.
 */
export function healKiller(world: World, killer: number): void {
  const e = world.entities[killer];
  if (!e?.alive) return;
  e.hp = Math.min(world.config.weapon.maxHp, e.hp + world.config.rules.killHeal);
}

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
    // A shield (Battle Royale) takes what it can first; the event counts both.
    const absorbed = Math.min(e.shield, e.pendingDamage);
    e.shield -= absorbed;
    if (absorbed > 0) {
      // The client tells shield hits from body hits by these two (sound, marker).
      emitEvent(world, SimEventKind.shieldHit, index, absorbed, e.pendingDamageFrom);
      if (e.shield <= 0) emitEvent(world, SimEventKind.shieldBreak, index, 0, e.pendingDamageFrom);
    }
    const dealt = Math.min(e.hp, e.pendingDamage - absorbed) + absorbed;
    e.hp -= dealt - absorbed;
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
 * SPEC 5.1 step 3 for one entity: fire if the trigger is down and the held gun is ready
 * (not switching or reloading, rounds left). The shot goes along the view plus the view
 * kick plus a spread offset from a hash of tick and entity (deterministic everywhere).
 * Hits are evaluated against tick-start positions (nothing has moved yet in this tick);
 * impacts are only collected here and applied next tick, so entity order does not matter.
 */
export function tryFire(
  world: World,
  index: number,
  cmd: Readonly<InputCmd>,
  predictFloorRecoil: boolean,
): void {
  const e = world.entities[index] as EntityState;
  const config = world.config;
  const w = config.weapon;
  const gun = config.guns[e.weapon] as GunConfig;
  if (!e.alive) return;
  if (e.fireCooldownTicks > 0) e.fireCooldownTicks--;
  const primary = (cmd.buttons & Buttons.fire) !== 0;
  const secondary =
    !!gun.melee && !!gun.secondaryAttack && !primary && (cmd.buttons & Buttons.aim) !== 0;
  if ((!primary && !secondary) || e.fireCooldownTicks > 0) return;
  if (e.switchTicks > 0 || e.reloadTicks > 0) return;
  if (!w.infiniteAmmo && !gun.melee) {
    if ((e.ammo[e.weapon] as number) <= 0) return;
    e.ammo[e.weapon] = (e.ammo[e.weapon] as number) - 1;
  }
  // Battle Royale fires a little slower (bot milestone; absent in older configurations).
  const slower = e.inventory ? (config.rules.royaleFireInterval ?? 1) : 1;
  e.fireCooldownTicks = secondsToTicks(gun.fireInterval * slower);

  origin.x = e.pos.x;
  origin.y = e.pos.y + (e.crouched ? config.body.crouchEyeHeight : config.body.eyeHeight);
  origin.z = e.pos.z;
  let pitch = e.pitch + e.punchPitch;
  let yaw = e.yaw + e.punchYaw;
  // Random key from the command itself: entity indices differ between client and server.
  const key = cmd.yaw ^ Math.imul(cmd.pitch, 65599);
  const spread = gunSpread(e, config);
  if (spread > 0) {
    // Uniform over the cone's disc.
    const r = spread * Math.sqrt(hash01(world.tick, key, 1));
    const a = 2 * Math.PI * hash01(world.tick, key, 2);
    pitch += r * Math.sin(a);
    yaw += (r * Math.cos(a)) / Math.max(0.2, Math.cos(pitch));
  }
  pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, pitch));
  viewDirection(yaw, pitch, dir);

  raycastLevel(origin, dir, world.dynamic.solids, gun.range ?? w.range);
  wall.hit = rayHit.hit;
  wall.t = rayHit.t;
  wall.nx = rayHit.nx;
  wall.ny = rayHit.ny;
  wall.nz = rayHit.nz;
  wall.box = rayHit.box;
  nearestTarget(world, index, 0);

  let headshot = false;
  if (rayHit.entity >= 0) headshot = strike(world, index, gun, 1);
  else if (rayHit.hit && rayHit.box >= 0) hitSolid(world, rayHit.box);

  // Charged guns push only with a charge left; the others push a little on every shot.
  const recoil = gun.recoilImpulse > 0 && (!gun.usesCharge || e.charges > 0);
  const groundBonus = wall.hit && wall.ny === 1 ? (gun.groundRecoilBonus ?? 0) : 0;
  const groundRecoilBlocked =
    recoil && groundBonus > 0 && rayHit.entity >= 0 && !predictFloorRecoil;
  if (recoil) {
    if (gun.usesCharge) e.charges--;
    const impulse = gun.recoilImpulse + (groundRecoilBlocked ? 0 : groundBonus);
    e.lastImpulse.x = -dir.x * impulse;
    e.lastImpulse.y = -dir.y * impulse;
    e.lastImpulse.z = -dir.z * impulse;
    e.vel.x += e.lastImpulse.x;
    e.vel.y += e.lastImpulse.y;
    e.vel.z += e.lastImpulse.z;
    e.lastImpulseKind = ImpulseKind.recoil;
    leaveGroundIfRising(e);
  }
  kickView(e, gun, world.tick, key);

  recordShot(world, index, recoil, headshot, e.weapon, groundRecoilBlocked, secondary);
  if (rayHit.entity >= 0 && gun.pierce > 0) pierceOn(world, index, gun, e.weapon);
}

/** The level hit of the current shot (the ray test overwrites `rayHit`). */
const wall = { hit: false, t: 0, nx: 0, ny: 0, nz: 0, box: -1 };
/** Who the current shot already went through. */
const struck: number[] = [];

/** Into `rayHit`: the wall or the nearest target before it, without the first `count` struck. */
function nearestTarget(world: World, index: number, count: number): void {
  rayHit.hit = wall.hit;
  rayHit.t = wall.t;
  rayHit.nx = wall.nx;
  rayHit.ny = wall.ny;
  rayHit.nz = wall.nz;
  rayHit.box = wall.box;
  rayHit.entity = -1;
  const { entities, config } = world;
  const e = entities[index] as EntityState;
  for (let i = 0; i < entities.length; i++) {
    if (i === index) continue;
    const target = entities[i] as EntityState;
    if (!target.alive) continue;
    // No friendly fire (v3 M28): the shot passes through a teammate.
    if (e.team >= 0 && target.team === e.team) continue;
    let done = false;
    for (let k = 0; k < count; k++) if (struck[k] === i) done = true;
    if (done) continue;
    const seen = world.hitPosition?.(index, i) ?? target.pos;
    raycastEntity(origin, dir, seen, hitExtents(target, config, targetExtents), i);
  }
}

/** Damage and push on the target in `rayHit`, `share` of them; true: in the head zone. */
function strike(world: World, index: number, gun: GunConfig, share: number): boolean {
  const { config } = world;
  const target = world.entities[rayHit.entity] as EntityState;
  // Where the shooter saw it (lag compensation), as the ray that hit it did.
  const seen = world.hitPosition?.(index, rayHit.entity) ?? target.pos;
  const height = hitExtents(target, config, targetExtents).height;
  const zone = hitZone(origin, dir, rayHit.t, seen, height, config.body);
  const head = zone === Zone.head;
  if (!target.invulnerable) {
    const base = head
      ? gun.headDamage
      : zone === Zone.shoulders
        ? (gun.shoulderDamage ?? gun.damage)
        : zone === Zone.legs
          ? (gun.legDamage ?? gun.damage)
          : gun.damage;
    const tier = tierDamage(world.entities[index] as EntityState, config);
    target.pendingDamage += Math.round(falloffDamage(gun, base, rayHit.t) * share * tier);
    target.pendingDamageFrom = index;
  }
  target.pendingImpulse.x += dir.x * gun.impactImpulse * share;
  target.pendingImpulse.y += (dir.y * gun.impactImpulse + gun.impactUp) * share;
  target.pendingImpulse.z += dir.z * gun.impactImpulse * share;
  return head;
}

/**
 * The bullet goes on along its line after the first body (v3 M31 playtest): through up to
 * `gun.pierce` more, each with less damage, each with its own head check; a wall stops it.
 */
function pierceOn(world: World, index: number, gun: GunConfig, weapon: number): void {
  struck[0] = rayHit.entity;
  let count = 1;
  let from = rayHit.t;
  let share = 1;
  for (let k = 0; k < gun.pierce; k++) {
    nearestTarget(world, index, count);
    share *= gun.pierceDamage;
    if (rayHit.entity < 0) {
      if (rayHit.hit && rayHit.box >= 0) hitSolid(world, rayHit.box);
      recordPierced(world, index, from, false, weapon);
      return;
    }
    const head = strike(world, index, gun, share);
    recordPierced(world, index, from, head, weapon);
    struck[count++] = rayHit.entity;
    from = rayHit.t;
  }
}

function recordPierced(
  world: World,
  shooter: number,
  from: number,
  headshot: boolean,
  weapon: number,
): void {
  const before = world.shotCount;
  recordShot(world, shooter, false, headshot, weapon);
  if (world.shotCount === before) return;
  const s = world.shots[before] as ShotEvent;
  s.origin.x = origin.x + dir.x * from;
  s.origin.y = origin.y + dir.y * from;
  s.origin.z = origin.z + dir.z * from;
  s.pierced = true;
}

function recordShot(
  world: World,
  shooter: number,
  recoil: boolean,
  headshot: boolean,
  weapon: number,
  groundRecoilBlocked = false,
  secondary = false,
): void {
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
  s.groundRecoilBlocked = groundRecoilBlocked;
  s.secondary = secondary;
  s.weapon = weapon;
  s.pierced = false;
}
