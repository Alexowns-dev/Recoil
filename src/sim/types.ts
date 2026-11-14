export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type Material = 'floor' | 'wall' | 'platform';

/** Render only (v3 M31): what a box is made of, beyond its material's default surfaces. */
export type BoxLook = 'grass' | 'dirt' | 'wood' | 'parquet' | 'brick' | 'plaster' | 'stone';

/** Axis-aligned box, the only level geometry primitive. */
export interface Box {
  min: Vec3;
  max: Vec3;
  material: Material;
  /** Render only (v3 M31): collides, but its looks come from `LevelDef.scenery`. */
  hidden?: boolean;
  /** Render only (v3 M31): casts no shadow (the invisible wall around a map). */
  noShadow?: boolean;
  /** Render only (v3 M28): own side and top colors instead of the material's (containers). */
  color?: number;
  topColor?: number;
  look?: BoxLook;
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
  /** Route signs (render only, v3 M29 playtest: "always know where to go"). */
  hints?: readonly CourseHint[];
}

/**
 * A route sign on a course: a glowing arrow on the floor (`at` on the surface), or an
 * icon on a wall face (`at` its center, on the face): climb up with a recoil jump, slide
 * under, shoot the target. `yaw` is the direction of travel (0: along -Z); wall icons
 * face back against it, toward the runner.
 */
export interface CourseHint {
  kind: 'arrow' | 'climb' | 'slide' | 'shoot';
  at: Vec3;
  yaw: number;
}

/**
 * A moving platform (v2 M25): a box that travels from its place to `travel` further and
 * back, eased at both ends. It carries whoever stands on it. Position is a function of
 * the world tick, so it is the same in every replay.
 */
export interface MoverDef {
  min: Vec3;
  max: Vec3;
  /** m from the start position to the far end. */
  travel: Vec3;
  /** s for a full round trip. */
  period: number;
  /** Share of the period (0..1) it is ahead at tick 0. */
  phase?: number;
}

/** A jump pad (v2 M25): standing in its volume sets the velocity to `launch` (m/s). */
export interface PadDef {
  min: Vec3;
  max: Vec3;
  /** Launch velocity; a zero horizontal part keeps the current horizontal speed. */
  launch: Vec3;
}

/**
 * A shoot-to-open gate (v2 M25): a solid door that sinks into the floor once its target
 * (a small solid box, usually beside or above it) is shot.
 */
export interface GateDef {
  min: Vec3;
  max: Vec3;
  target: { min: Vec3; max: Vec3 };
}

export interface SpawnPoint {
  pos: Vec3;
  yaw: number;
}

/** Node of the bot navigation graph; links are indices of neighbor waypoints. */
export interface Waypoint {
  pos: Vec3;
  links: readonly number[];
  /** One way, not a walk (v3 M31): a jump pad's launch or a drop off a ledge. */
  jumps?: readonly number[];
}

/**
 * Render only (v3 M31): shapes that are no boxes. They never collide: a hidden box inside
 * each keeps bodies and the camera out, so nothing can be walked through.
 */
export type SceneryDef =
  /** A rounded mass of leaves filling the box between `min` and `max`. */
  | { kind: 'lump'; min: Vec3; max: Vec3; color: number }
  /** An upright cylinder: trunks, silos. */
  | {
      kind: 'cylinder';
      x: number;
      z: number;
      y0: number;
      y1: number;
      r: number;
      color: number;
      top?: number;
    }
  /** A pitched roof: eaves at `min.y`, the ridge along `axis` at `max.y`. */
  | { kind: 'gable'; min: Vec3; max: Vec3; axis: 'x' | 'z'; color: number; end: number }
  /** A plain thin box: beams, rails, windows; `glow` lights it from within (lamps). */
  | { kind: 'slab'; min: Vec3; max: Vec3; color: number; glow?: number }
  /** Rolling hills with trees rising from a square of half size `inner` around the middle. */
  | { kind: 'hills'; inner: number; color: number; color2: number; tree: number };

export interface DuelDef {
  /** Player and bot spawn here; after a death, at the spawn farthest from the opponent. */
  spawns: readonly SpawnPoint[];
  waypoints: readonly Waypoint[];
  /**
   * Team Deathmatch (v3 M28): each team's base spawns (where it starts). Without them the
   * spawns at the two ends of the arena's long side are the bases.
   */
  teamSpawns?: readonly [readonly SpawnPoint[], readonly SpawnPoint[]];
  /** Team Deathmatch: x (or z, see `laneAxis`) of the lanes bots spread over. */
  lanes?: readonly number[];
  /** Axis the lanes run along: 'z' (bases north and south) or 'x'. Default: the long side. */
  laneAxis?: 'x' | 'z';
}

/** A named spot of a big map (Battle Royale, v4 M33): for the map, landings and bots. */
export interface PlaceDef {
  id: string;
  name: string;
  pos: Vec3;
  /** m around `pos` that belong to it. */
  radius: number;
}

/**
 * Render only (v4 M36): the ground of a big map as a grid of surfaces, so the renderer can
 * blend them into each other instead of drawing hard squares. `cells` holds an index into
 * `looks` per cell, rows along x, from (-half, -half).
 */
export interface GroundGrid {
  half: number;
  cell: number;
  count: number;
  cells: Uint8Array;
  looks: readonly { color: number; look: BoxLook }[];
}

/** Time of day / palette of a level's look (render only, M21). */
export type LevelTheme =
  'noon' | 'sunset' | 'dusk' | 'industrial' | 'evening' | 'meadow' | 'skyline';

export interface LevelDef {
  id: string;
  version: number;
  /** Look of the surroundings; default noon. */
  theme?: LevelTheme;
  /** Render only (v3 M31): trees, roofs, hills and details beyond boxes. */
  scenery?: readonly SceneryDef[];
  /** Render only (v3 M28): water at this height around the level instead of clouds. */
  water?: number;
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
  /** Moving platforms, jump pads and shoot-to-open gates (v2 M25). */
  movers?: readonly MoverDef[];
  pads?: readonly PadDef[];
  gates?: readonly GateDef[];
  /**
   * Render only (v4 M33): m per square chunk of a big map. Its boxes are drawn, lit and
   * culled chunk by chunk instead of as one mesh.
   */
  chunk?: number;
  /** Named spots of a big map (v4 M33). */
  places?: readonly PlaceDef[];
  /** Render only (v4 M36): the ground's surfaces, blended in the shader. */
  ground?: GroundGrid;
  /** Battle Royale (v4 M34): the sky island everyone starts on (top at `y`, half size). */
  sky?: { x: number; y: number; z: number; half: number };
  /** Per loot spot (v4 M35): 0 in the open, 1 indoors, 2 hidden or hard to reach. */
  lootRank?: readonly number[];
  /** Feet positions where loot may lie (v4 M33; used from M34). */
  loot?: readonly Vec3[];
  /** Name in the menu and HUD (courses). */
  name?: string;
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
  /** Aim down sights (right mouse, M16); stops a sprint. */
  aim: 16,
  /** Reload (M16; pressing it starts a reload of a partly empty magazine). */
  reload: 32,
  /** Pick up or swap (Battle Royale, v4 M36). Bits 6-8 are the weapon slot. */
  use: 512,
  /** Use a heal, use a shield (Battle Royale, v4 M37 playtest). */
  heal: 1024,
  shieldUp: 2048,
} as const;

/**
 * Bits 6-8 of `buttons`: the requested weapon slot + 1 (0 keeps the current one), M16;
 * three bits since the knife (M22).
 */
export const WEAPON_SELECT_MASK = 7 << 6;

export function selectWeaponBits(slot: number): number {
  return ((slot + 1) & 7) << 6;
}

/** The weapon slot a command asks for, or -1 for "keep the current one". */
export function requestedWeapon(buttons: number): number {
  return ((buttons >> 6) & 7) - 1;
}

/**
 * Bits 12-14 of `buttons`: the Battle Royale supply whose own key is held + 1 (0: none),
 * bandage, medkit, shield cell, battery (br-supplies: one key per item). Offline only.
 */
export const SUPPLY_SELECT_MASK = 7 << 12;

export function selectSupplyBits(kind: number): number {
  return ((kind + 1) & 7) << 12;
}

/** The supply a command's own item key asks for, or -1. */
export function requestedSupply(buttons: number): number {
  return ((buttons >> 12) & 7) - 1;
}

/** The buttons an online match knows (the Battle Royale ones stay offline). */
export const ONLINE_BUTTONS = 511;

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
  /** Chained bunny hops (v3 M31) and ticks until one step of fatigue comes back. */
  hopChain: number;
  hopRestTicks: number;
  prevButtons: number;
  /** Collision box is crouch height (also while sliding). */
  crouched: boolean;
  /** Remaining slide ticks; > 0 means sliding. */
  slideTicks: number;
  /** Slides in stock (v3 M29) and ticks until the next comes back. */
  slideCharges: number;
  slideRechargeTicks: number;
  /** Unit direction of the current slide (x, z). */
  slideDirX: number;
  slideDirZ: number;
  /** Ticks of soft landing friction left (v3 M29). */
  landTicks: number;
  /** Ticks until the next slide may start. */
  slideCooldownTicks: number;
  /** Ticks of low knockback friction left after a hit (M15). */
  staggerTicks: number;
  /** Kick charges (SPEC 5.7); refilled on the ground. */
  charges: number;
  /** Ticks until the weapon may fire again. */
  fireCooldownTicks: number;
  /** Held weapon (`WeaponId`, M16). */
  weapon: number;
  /** A round's only weapon (`WeaponId`, M21: picked before a duel), -1 = free choice. */
  loadout: number;
  /**
   * Battle Royale (v4 M34): bit per `WeaponId` of the guns carried (all bits set elsewhere),
   * and each gun's loot tier (0 grey, 1 blue, 2 gold). Not hashed, not sent online.
   */
  owned: number;
  tiers: number[];
  /**
   * Battle Royale inventory (v4 M36, `inventory.ts`): on or off; per slot (three guns, the
   * knife) the gun (-1 empty), its tier and its magazine; the held slot; the reserve rounds
   * per gun kind; a shield that takes damage before health. Not hashed, not sent online.
   */
  inventory: boolean;
  slotWeapons: number[];
  slotTiers: number[];
  slotAmmo: number[];
  slot: number;
  reserve: number[];
  shield: number;
  /**
   * Battle Royale supplies (v4 M37 playtest), not hashed, not sent online: carried bandages,
   * medkits, shield cells and shield batteries (`SupplyKind`); the one being used (-1: none)
   * and ticks into its use.
   */
  supplies: number[];
  useItem: number;
  useTicks: number;
  /** Ticks until the newly selected weapon is ready. */
  switchTicks: number;
  /** Aim-down-sights progress in ticks (0 = hip, the gun's ADS ticks = fully aimed). */
  adsTicks: number;
  /** Ticks left in a reload (0 = not reloading). */
  reloadTicks: number;
  /** Rounds in each weapon's magazine, by `WeaponId`. */
  ammo: number[];
  /** View kick from recent shots (radians, added to the aim; returns over time). */
  punchPitch: number;
  punchYaw: number;
  /** Ticks since the last shot (capped), for kick recovery and spray patterns. */
  ticksSinceShot: number;
  /** Shots in the current spray (resets once the kick starts to recover). */
  spray: number;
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
  /**
   * Team (v3 M28 Team Deathmatch), -1 = none. Shots pass through teammates: no damage, no
   * push. Set once by the game mode; not part of online snapshots (TDM is offline).
   */
  team: number;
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
  /** A target intercepted the shot before it could give extra recoil from the floor. */
  groundRecoilBlocked?: boolean;
  /** The knife's secondary (aim-button) attack. Older recordings use the primary attack. */
  secondary?: boolean;
  /** `WeaponId` that fired (M16). */
  weapon: number;
  /**
   * The same bullet going on through a body (v3 M31): `origin` is where it came out, one
   * event per further target and one for its way on. No shot of its own: no sound, no kick.
   */
  pierced: boolean;
}

/** Kinds of `SimEvent`. */
export const SimEventKind = {
  jump: 1,
  land: 2,
  // 3 was the wall-kick (removed in M15).
  slideStart: 4,
  damage: 5,
  kill: 6,
  /** v2 M25: a jump pad launched the entity. */
  pad: 7,
  /** v2 M25: a target was hit; `value` is the gate index. */
  gateOpen: 8,
  /**
   * Battle Royale: a shield took (part of) a hit; `value` is what it absorbed, `other` the
   * attacker. Comes right before that hit's `damage` event (whose value counts both).
   */
  shieldHit: 9,
  /** Battle Royale: that hit emptied the shield (after `shieldHit`, before `damage`). */
  shieldBreak: 10,
} as const;

/** Something that happened to an entity in the last tick (sounds, effects, later netcode). */
export interface SimEvent {
  kind: number;
  entity: number;
  /**
   * land: downward speed at impact in m/s; damage: hit points lost (shield and health);
   * shieldHit: shield lost; otherwise 0.
   */
  value: number;
  /** damage / kill: the attacking entity; otherwise -1. */
  other: number;
}
