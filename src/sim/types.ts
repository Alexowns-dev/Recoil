export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type Material = 'floor' | 'wall' | 'platform';

/** Axis-aligned box, the only level geometry primitive. */
export interface Box {
  min: Vec3;
  max: Vec3;
  material: Material;
}

/** Time-trial checkpoint: a trigger box plus where to respawn after passing it. */
export interface Checkpoint {
  min: Vec3;
  max: Vec3;
  /** Feet position and yaw after falling below killY past this checkpoint. */
  respawn: Vec3;
  respawnYaw: number;
}

export interface CourseDef {
  /** In order. The first is the start gate (timer starts), the last is the finish. */
  checkpoints: readonly Checkpoint[];
  /** Medal times in seconds. */
  medals: { gold: number; silver: number; bronze: number };
  /** True until the medal times are set from real runs. */
  medalsProvisional: boolean;
}

export interface SpawnPoint {
  pos: Vec3;
  yaw: number;
}

/** Node of the bot navigation graph; links are indices of neighbor waypoints. */
export interface Waypoint {
  pos: Vec3;
  links: readonly number[];
}

export interface DuelDef {
  /** Player and bot spawn here; after a death, at the spawn farthest from the opponent. */
  spawns: readonly SpawnPoint[];
  waypoints: readonly Waypoint[];
}

export interface LevelDef {
  id: string;
  version: number;
  boxes: readonly Box[];
  /** Feet position of the player at spawn. */
  spawn: Vec3;
  /** Radians, 0 looks along -Z. */
  spawnYaw: number;
  killY: number;
  /** Feet positions of impact dummies (entities without input). */
  dummies: readonly Vec3[];
  /** Present for time-trial levels. */
  course?: CourseDef;
  /** Present for duel levels. */
  duel?: DuelDef;
  /** Present for the aim-training range (M13): targets float in front of the spawn. */
  aim?: AimRangeDef;
}

/** Aim training: where targets appear, relative to the player's eye at the spawn. */
export interface AimRangeDef {
  /** m from the eye. */
  minDistance: number;
  maxDistance: number;
  /** Radians left/right of the spawn view and below/above the horizon. */
  maxYaw: number;
  minPitch: number;
  maxPitch: number;
}

/** Bitmask values for `InputCmd.buttons`. */
export const Buttons = {
  jump: 1,
  crouch: 2,
  fire: 4,
  /** Sprint (Shift or double-tap forward); only while moving forward on the ground. */
  sprint: 8,
} as const;

/**
 * One tick of player input. All fields are integers so recordings are exact.
 * `moveX`: -1 left .. 1 right, `moveZ`: -1 back .. 1 forward.
 * `yaw`/`pitch`: quantized angles, see `input.ts`.
 */
export interface InputCmd {
  tick: number;
  moveX: number;
  moveZ: number;
  yaw: number;
  pitch: number;
  buttons: number;
}

export interface EntityState {
  id: number;
  /** Feet position (bottom center of the collision box). */
  pos: Vec3;
  vel: Vec3;
  /** Radians, dequantized from the last InputCmd. */
  yaw: number;
  pitch: number;
  onGround: boolean;
  /** 0 while grounded, counts up in the air. */
  ticksSinceGrounded: number;
  /** True once the entity jumped since it last touched ground (blocks coyote jumps). */
  jumpedSinceGrounded: boolean;
  /** Remaining ticks in which a buffered jump press is still honored. */
  jumpBufferTicks: number;
  prevButtons: number;
  /** Collision box is crouch height (also while sliding). */
  crouched: boolean;
  /** Remaining slide ticks; > 0 means sliding. */
  slideTicks: number;
  /** Ticks until the next slide may start. */
  slideCooldownTicks: number;
  /** Kick charges (SPEC 5.7); refilled on the ground, +1 per wall-kick. */
  charges: number;
  /** Wall face of the last wall-kick (`wallFaceId`), -1 if none since landing. */
  lastWallFace: number;
  /** Ticks until the weapon may fire again. */
  fireCooldownTicks: number;
  /** Impact impulses collected this tick, applied at the start of the next (SPEC 5.1). */
  pendingImpulse: Vec3;
  /** Last impulse applied to this entity (debug), and its kind (`ImpulseKind`). */
  lastImpulse: Vec3;
  lastImpulseKind: number;
  /** Health (SPEC 5.7); 0 means dead. */
  hp: number;
  /** Dead entities do not move, shoot or get hit until a game mode respawns them. */
  alive: boolean;
  /** Takes no damage (playground dummies). */
  invulnerable: boolean;
  /** Damage collected this tick, applied at the start of the next (like impacts). */
  pendingDamage: number;
  /** Entity that dealt the pending damage (-1 if none). */
  pendingDamageFrom: number;
}

export const ImpulseKind = { none: 0, recoil: 1, impact: 2 } as const;

/** One shot, for effects. Reused objects; valid until the next tick. */
export interface ShotEvent {
  shooter: number;
  origin: Vec3;
  end: Vec3;
  /** Surface normal at `end` (zero if nothing was hit). */
  normal: Vec3;
  /** Index of the hit entity, -1 for level geometry or nothing. */
  hitEntity: number;
  hitSomething: boolean;
  /** The hit landed in the target's head zone (top `body.headZone` m of its box). */
  headshot: boolean;
  recoil: boolean;
}

/** Kinds of `SimEvent`. */
export const SimEventKind = {
  jump: 1,
  land: 2,
  wallKick: 3,
  slideStart: 4,
  damage: 5,
  kill: 6,
} as const;

/** Something that happened to an entity in the last tick (sounds, effects, later netcode). */
export interface SimEvent {
  kind: number;
  entity: number;
  /** land: downward speed at impact in m/s; damage: hit points lost; otherwise 0. */
  value: number;
  /** damage / kill: the attacking entity; otherwise -1. */
  other: number;
}
