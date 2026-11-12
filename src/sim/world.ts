import { defaultConfig, TICK_RATE, WEAPON_COUNT, type GameConfig, type GunConfig } from './config';
import { createDynamicState, type DynamicState } from './dynamicState';
import { indexBoxes } from './grid';
import type { EntityState, LevelDef, ShotEvent, SimEvent, Vec3 } from './types';
import { vec3 } from './vec';

/** Slides a fresh entity has (`movement.slideCharges` of the default config, v3 M29). */
const SLIDE_CHARGES = defaultConfig.movement.slideCharges;

export interface World {
  tick: number;
  level: LevelDef;
  /** Shared, live-tunable config. Read every tick, never cached. */
  config: GameConfig;
  /** Stepped in array order; index = id. */
  entities: EntityState[];
  /** Shots of the last tick: the first `shotCount` entries are valid. */
  shots: ShotEvent[];
  shotCount: number;
  /** Events of the last tick: the first `eventCount` entries are valid. */
  events: SimEvent[];
  eventCount: number;
  /**
   * Lag compensation (server only): where `shooter` saw `target` when it fired, or null for
   * the current position. Only shot evaluation uses it; nothing moves.
   */
  hitPosition: ((shooter: number, target: number) => Readonly<Vec3> | null) | null;
  /** Collision boxes with movers and gates (v2 M25): `dynamic.solids` is what moves hit. */
  dynamic: DynamicState;
}

const MAX_SHOTS_PER_TICK = 64;
const MAX_EVENTS_PER_TICK = 256;

function createShotEvent(): ShotEvent {
  return {
    shooter: -1,
    origin: vec3(),
    end: vec3(),
    normal: vec3(),
    hitEntity: -1,
    hitSomething: false,
    headshot: false,
    recoil: false,
    groundRecoilBlocked: false,
    secondary: false,
    weapon: 0,
    pierced: false,
  };
}

/** Records an event for this tick (dropped silently if the buffer is full). */
export function emitEvent(world: World, kind: number, entity: number, value = 0, other = -1): void {
  if (world.eventCount >= world.events.length) return;
  const e = world.events[world.eventCount++] as SimEvent;
  e.kind = kind;
  e.entity = entity;
  e.value = value;
  e.other = other;
}

export function createWorld(level: LevelDef, config: GameConfig): World {
  const shots = Array.from({ length: MAX_SHOTS_PER_TICK }, createShotEvent);
  const events = Array.from({ length: MAX_EVENTS_PER_TICK }, () => ({
    kind: 0,
    entity: -1,
    value: 0,
    other: -1,
  }));
  const world: World = {
    tick: 0,
    level,
    config,
    entities: [],
    shots,
    shotCount: 0,
    events,
    eventCount: 0,
    hitPosition: null,
    dynamic: createDynamicState(level, TICK_RATE),
  };
  // Static boxes go into a grid once: collisions and shots then only look nearby.
  indexBoxes(level.boxes);
  indexBoxes(world.dynamic.solids, level.boxes.length);
  return world;
}

export function createEntity(
  id: number,
  pos: Readonly<Vec3>,
  yaw: number,
  charges: number,
  hp: number,
  guns: readonly GunConfig[] = [],
): EntityState {
  const ammo: number[] = [];
  for (let i = 0; i < WEAPON_COUNT; i++) ammo.push(guns[i]?.magazine ?? 0);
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
    hopChain: 0,
    hopRestTicks: 0,
    prevButtons: 0,
    crouched: false,
    slideTicks: 0,
    slideCooldownTicks: 0,
    slideCharges: SLIDE_CHARGES,
    slideRechargeTicks: 0,
    slideDirX: 0,
    slideDirZ: 0,
    landTicks: 0,
    staggerTicks: 0,
    charges,
    fireCooldownTicks: 0,
    weapon: 0,
    loadout: -1,
    owned: ALL_GUNS,
    tiers: [0, 0, 0, 0],
    inventory: false,
    slotWeapons: [-1, -1, -1, -1],
    slotTiers: [0, 0, 0, 0],
    slotAmmo: [0, 0, 0, 0],
    slot: 0,
    reserve: [0, 0, 0, 0],
    shield: 0,
    supplies: [0, 0, 0, 0],
    useItem: -1,
    useTicks: 0,
    switchTicks: 0,
    adsTicks: 0,
    reloadTicks: 0,
    ammo,
    punchPitch: 0,
    punchYaw: 0,
    ticksSinceShot: 0,
    spray: 0,
    pendingImpulse: vec3(),
    lastImpulse: vec3(),
    lastImpulseKind: 0,
    hp,
    alive: true,
    invulnerable: false,
    team: -1,
    pendingDamage: 0,
    pendingDamageFrom: -1,
  };
}

/** `EntityState.owned` of a fighter that carries every gun. */
export const ALL_GUNS = (1 << WEAPON_COUNT) - 1;

export function addEntity(world: World, pos: Readonly<Vec3>, yaw = 0): EntityState {
  const w = world.config.weapon;
  const e = createEntity(world.entities.length, pos, yaw, w.maxCharges, w.maxHp, world.config.guns);
  world.entities.push(e);
  return e;
}

/**
 * Puts an entity back to a fresh state at `pos` without allocating. It keeps its weapon;
 * with `guns`, every magazine is full again.
 */
export function resetEntity(
  e: EntityState,
  pos: Readonly<Vec3>,
  yaw: number,
  charges: number,
  hp: number,
  guns?: readonly GunConfig[],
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
  e.hopChain = 0;
  e.hopRestTicks = 0;
  e.prevButtons = 0;
  e.crouched = false;
  e.slideTicks = 0;
  e.slideCooldownTicks = 0;
  e.slideCharges = SLIDE_CHARGES;
  e.slideRechargeTicks = 0;
  e.slideDirX = 0;
  e.slideDirZ = 0;
  e.landTicks = 0;
  e.staggerTicks = 0;
  e.charges = charges;
  e.fireCooldownTicks = 0;
  e.switchTicks = 0;
  e.adsTicks = 0;
  e.reloadTicks = 0;
  if (guns) for (let i = 0; i < e.ammo.length; i++) e.ammo[i] = guns[i]?.magazine ?? 0;
  e.owned = ALL_GUNS;
  for (let i = 0; i < e.tiers.length; i++) e.tiers[i] = 0;
  e.inventory = false;
  for (let i = 0; i < e.slotWeapons.length; i++) {
    e.slotWeapons[i] = -1;
    e.slotTiers[i] = 0;
    e.slotAmmo[i] = 0;
    e.reserve[i] = 0;
  }
  e.slot = 0;
  e.shield = 0;
  for (let i = 0; i < e.supplies.length; i++) e.supplies[i] = 0;
  e.useItem = -1;
  e.useTicks = 0;
  e.punchPitch = 0;
  e.punchYaw = 0;
  e.ticksSinceShot = 0;
  e.spray = 0;
  e.pendingImpulse.x = 0;
  e.pendingImpulse.y = 0;
  e.pendingImpulse.z = 0;
  e.lastImpulse.x = 0;
  e.lastImpulse.y = 0;
  e.lastImpulse.z = 0;
  e.lastImpulseKind = 0;
  e.hp = hp;
  e.alive = true;
  e.pendingDamage = 0;
  e.pendingDamageFrom = -1;
}
