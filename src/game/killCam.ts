import type { PerspectiveCamera } from 'three';
import { TICK_RATE, type GameConfig } from '../sim/config';
import { SimEventKind, type EntityState, type ShotEvent, type Vec3 } from '../sim/types';
import { createEntity, type World } from '../sim/world';
import type { ViewSession } from './viewSession';

/** s of history the kill cam replays: it ends on the kill, before the respawn. */
export const KILLCAM_LENGTH = 2.2;
const TICKS = Math.round(KILLCAM_LENGTH * TICK_RATE);
const CAP = TICKS + 2;
/** Per entity per tick: pos 3, vel 3, yaw, pitch, flags, weapon. */
const FIELDS = 10;
const SHOTS_PER_TICK = 4;
/** Per shot: shooter, origin 3, end 3, hit entity, headshot, weapon. */
const SHOT_FIELDS = 10;

const ALIVE = 1;
const GROUND = 2;
const CROUCH = 4;
const SLIDE = 8;
const SHIELD = 16;

export interface KillCamShot {
  origin: Vec3;
  end: Vec3;
  hitEntity: number;
  headshot: boolean;
  weapon: number;
}

/**
 * The kill cam (v2 M26, like CoD): the last ticks of every entity are kept in a ring
 * buffer; when the player is killed, they play back from the killer's eyes, in real time,
 * ending on the kill. A replay is a `ViewSession`, so the figures draw it like the live
 * game. Render side only: the sim runs on, the respawn comes after the replay.
 */
export class KillCam implements ViewSession {
  readonly world: World;
  readonly player: EntityState;
  readonly level: ViewSession['level'];
  readonly firstBot: number;
  onShot: ((shot: Readonly<ShotEvent>) => void) | null = null;
  onEvent: null = null;
  /** Each recorded shot as the replay passes it (tracers, sparks). */
  onReplayShot: ((shot: Readonly<KillCamShot>) => void) | null = null;

  killer = -1;
  /** Blend between the last two replayed ticks this frame (for the figures). */
  alpha = 1;
  private readonly eye: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly states: Float64Array;
  private readonly shots: Float64Array;
  private readonly shotCount: Uint8Array;
  private readonly n: number;
  private head = 0;
  private recorded = 0;
  private first = 0;
  private frames = 0;
  private startedAt = 0;
  private shown = -1;
  private prev = 0;
  private cur = 0;
  private readonly shot: KillCamShot = {
    origin: { x: 0, y: 0, z: 0 },
    end: { x: 0, y: 0, z: 0 },
    hitEntity: -1,
    headshot: false,
    weapon: 0,
  };

  constructor(
    private readonly live: ViewSession,
    private readonly config: GameConfig,
  ) {
    this.n = live.world.entities.length;
    this.states = new Float64Array(CAP * this.n * FIELDS);
    this.shots = new Float64Array(CAP * SHOTS_PER_TICK * SHOT_FIELDS);
    this.shotCount = new Uint8Array(CAP);
    const entities = live.world.entities.map((e, i) =>
      createEntity(i, e.pos, e.yaw, 0, config.weapon.maxHp, config.guns),
    );
    this.world = { ...live.world, entities };
    this.player = entities[0] as EntityState;
    this.level = live.level;
    this.firstBot = live.firstBot;
  }

  get active(): boolean {
    return this.killer >= 0;
  }

  /** After every live tick: keep it; returns true when the player was just killed. */
  record(): boolean {
    const { entities, shots } = this.live.world;
    const base = this.head * this.n * FIELDS;
    for (let i = 0; i < this.n; i++) {
      const e = entities[i] as EntityState;
      const o = base + i * FIELDS;
      const s = this.states;
      s[o] = e.pos.x;
      s[o + 1] = e.pos.y;
      s[o + 2] = e.pos.z;
      s[o + 3] = e.vel.x;
      s[o + 4] = e.vel.y;
      s[o + 5] = e.vel.z;
      s[o + 6] = e.yaw;
      s[o + 7] = e.pitch;
      s[o + 8] =
        (e.alive ? ALIVE : 0) |
        (e.onGround ? GROUND : 0) |
        (e.crouched ? CROUCH : 0) |
        (e.slideTicks > 0 ? SLIDE : 0) |
        (e.invulnerable ? SHIELD : 0);
      s[o + 9] = e.weapon;
    }
    const count = Math.min(SHOTS_PER_TICK, this.live.world.shotCount);
    this.shotCount[this.head] = count;
    for (let k = 0; k < count; k++) {
      const shot = shots[k] as ShotEvent;
      const o = (this.head * SHOTS_PER_TICK + k) * SHOT_FIELDS;
      const t = this.shots;
      t[o] = shot.shooter;
      t[o + 1] = shot.origin.x;
      t[o + 2] = shot.origin.y;
      t[o + 3] = shot.origin.z;
      t[o + 4] = shot.end.x;
      t[o + 5] = shot.end.y;
      t[o + 6] = shot.end.z;
      t[o + 7] = shot.hitEntity;
      t[o + 8] = shot.headshot ? 1 : 0;
      t[o + 9] = shot.weapon;
    }
    this.head = (this.head + 1) % CAP;
    this.recorded++;
    const world = this.live.world;
    for (let i = 0; i < world.eventCount; i++) {
      const ev = world.events[i];
      if (ev && ev.kind === SimEventKind.kill && ev.entity === 0 && ev.other > 0) {
        if (!this.active) this.begin(ev.other);
        return true;
      }
    }
    return false;
  }

  private begin(killer: number): void {
    this.killer = killer;
    this.frames = Math.min(this.recorded, TICKS + 1);
    this.first = (this.head - this.frames + CAP * 2) % CAP;
    this.startedAt = performance.now();
    this.shown = -1;
  }

  /** Weapon the killer held at the kill. */
  get killerWeapon(): number {
    const last = (this.first + this.frames - 1) % CAP;
    return this.states[(last * this.n + this.killer) * FIELDS + 9] ?? 0;
  }

  /**
   * Per frame while active: fills the replay states for `now` and puts the camera in the
   * killer's eyes. Returns false once the replay is over (the caller goes back to live).
   */
  frame(now: number, camera: PerspectiveCamera): boolean {
    const f = ((now - this.startedAt) / 1000) * TICK_RATE;
    if (f > this.frames + 6) {
      this.killer = -1;
      return false;
    }
    const k = Math.min(this.frames - 1, Math.floor(f));
    const alpha = Math.min(1, f - k);
    this.prev = (this.first + Math.max(0, k - 1)) % CAP;
    this.cur = (this.first + k) % CAP;
    for (let i = 0; i < this.n; i++) this.unpack(i, this.cur);
    for (let t = this.shown + 1; t <= k; t++) this.emitShots((this.first + t) % CAP);
    this.shown = Math.max(this.shown, k);

    this.alpha = k >= this.frames - 1 ? 1 : alpha;
    const eye = this.interpolatedPosition(this.killer, this.alpha, this.eye);
    const killer = this.world.entities[this.killer] as EntityState;
    const body = this.config.body;
    camera.position.set(
      eye.x,
      eye.y + (killer.crouched ? body.crouchEyeHeight : body.eyeHeight),
      eye.z,
    );
    camera.rotation.set(killer.pitch, killer.yaw, 0);
    return true;
  }

  interpolatedPosition(index: number, alpha: number, out: Vec3): Vec3 {
    const s = this.states;
    const a = (this.prev * this.n + index) * FIELDS;
    const b = (this.cur * this.n + index) * FIELDS;
    out.x = (s[a] as number) + ((s[b] as number) - (s[a] as number)) * alpha;
    out.y = (s[a + 1] as number) + ((s[b + 1] as number) - (s[a + 1] as number)) * alpha;
    out.z = (s[a + 2] as number) + ((s[b + 2] as number) - (s[a + 2] as number)) * alpha;
    return out;
  }

  private unpack(i: number, slot: number): void {
    const s = this.states;
    const o = (slot * this.n + i) * FIELDS;
    const e = this.world.entities[i] as EntityState;
    e.pos.x = s[o] as number;
    e.pos.y = s[o + 1] as number;
    e.pos.z = s[o + 2] as number;
    e.vel.x = s[o + 3] as number;
    e.vel.y = s[o + 4] as number;
    e.vel.z = s[o + 5] as number;
    e.yaw = s[o + 6] as number;
    e.pitch = s[o + 7] as number;
    const flags = s[o + 8] as number;
    e.alive = (flags & ALIVE) !== 0;
    e.onGround = (flags & GROUND) !== 0;
    e.crouched = (flags & CROUCH) !== 0;
    e.slideTicks = (flags & SLIDE) !== 0 ? 1 : 0;
    e.invulnerable = (flags & SHIELD) !== 0;
    e.weapon = s[o + 9] as number;
  }

  private emitShots(slot: number): void {
    const count = this.shotCount[slot] as number;
    for (let k = 0; k < count; k++) {
      const o = (slot * SHOTS_PER_TICK + k) * SHOT_FIELDS;
      const t = this.shots;
      const shot = this.shot;
      shot.origin.x = t[o + 1] as number;
      shot.origin.y = t[o + 2] as number;
      shot.origin.z = t[o + 3] as number;
      shot.end.x = t[o + 4] as number;
      shot.end.y = t[o + 5] as number;
      shot.end.z = t[o + 6] as number;
      shot.hitEntity = t[o + 7] as number;
      shot.headshot = t[o + 8] === 1;
      shot.weapon = t[o + 9] as number;
      this.onReplayShot?.(shot);
    }
  }
}
