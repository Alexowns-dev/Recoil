import type { PerspectiveCamera } from 'three';
import type { GameConfig } from '../sim/config';
import type { EntityState, Vec3 } from '../sim/types';
import { createEntity, type World } from '../sim/world';
import {
  ALIVE,
  CLIP_FIELDS,
  CROUCH,
  GROUND,
  PIERCED_SHOT,
  SECONDARY_SHOT,
  SHIELD,
  SHOT_FIELDS,
  SLIDE,
  SOUND_FIELDS,
  type ClipTrack,
} from './clipTape';
import type { KillCamShot } from './killCam';
import type { ViewSession } from './viewSession';

/** ms: smoothing of the camera's turn and eye height (the tape has per-tick angles). */
const TURN_TAU = 40;
const EYE_TAU = 90;
/** m behind and above the player for the chase camera. */
const CHASE_BACK = 3.2;
const CHASE_UP = 1.2;

export type ClipCamera = 'eyes' | 'chase';

/**
 * Plays a saved clip (v3 M29 playtest): a `ViewSession` over the tape, so the figures,
 * the gun and the effects draw it as if live. Pause, seek, half speed, and two cameras:
 * through the player's eyes or behind them. Runs at any frame rate (it blends the two
 * tape frames around the moment) and allocates nothing per frame.
 */
export class ClipPlayer implements ViewSession {
  readonly world: World;
  readonly player: EntityState;
  readonly level: ViewSession['level'];
  readonly firstBot: number;
  onShot: null = null;
  onEvent: null = null;
  onReplayShot: ((shot: Readonly<KillCamShot>) => void) | null = null;
  /** Each recorded sound as playback passes it; `at`: placed at x, y, z. */
  onReplaySound:
    | ((
        name: string,
        intensity: number,
        pan: number,
        at: boolean,
        x: number,
        y: number,
        z: number,
      ) => void)
    | null = null;
  /** The view: player's gun and its aim at this moment. */
  weapon = 0;
  ads = 0;
  playing = true;
  speed = 1;
  camera: ClipCamera = 'eyes';
  /** ms into the clip. */
  t = 0;
  readonly duration: number;
  private cursor = 0;
  private shotCursor = 0;
  private soundCursor = 0;
  /** Figures on the tape that this scene also has (an old clip may hold more). */
  private readonly count: number;
  private a = 0;
  private b = 0;
  private k = 0;
  private camYaw = 0;
  private camPitch = 0;
  private camEye = 0;
  private fresh = true;
  private readonly shot: KillCamShot = {
    shooter: -1,
    origin: { x: 0, y: 0, z: 0 },
    end: { x: 0, y: 0, z: 0 },
    hitEntity: -1,
    headshot: false,
    weapon: 0,
    pierced: false,
  };

  constructor(
    session: ViewSession,
    private readonly track: ClipTrack,
    private readonly config: GameConfig,
  ) {
    const entities = session.world.entities
      .slice(0, track.n)
      .map((e, i) => createEntity(i, e.pos, e.yaw, 0, config.weapon.maxHp, config.guns));
    this.count = entities.length;
    this.world = { ...session.world, entities };
    this.player = entities[0] as EntityState;
    this.level = session.level;
    this.firstBot = session.firstBot;
    this.duration = track.time[track.frames - 1] as number;
    this.seek(0);
  }

  /** Jumps to `ms` (shots before it are not replayed). */
  seek(ms: number): void {
    const { track } = this;
    this.t = Math.max(0, Math.min(this.duration, ms));
    // Binary search for the frame at or before t.
    let lo = 0;
    let hi = track.frames - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((track.time[mid] as number) <= this.t) lo = mid;
      else hi = mid - 1;
    }
    this.cursor = lo;
    this.shotCursor = 0;
    while (
      this.shotCursor < track.shotCount &&
      (track.shots[this.shotCursor * SHOT_FIELDS] as number) < this.t
    ) {
      this.shotCursor++;
    }
    this.soundCursor = 0;
    const sounds = track.sounds;
    const heard = track.soundCount ?? 0;
    while (
      sounds &&
      this.soundCursor < heard &&
      (sounds[this.soundCursor * SOUND_FIELDS] as number) < this.t
    ) {
      this.soundCursor++;
    }
    this.fresh = true;
    this.place();
  }

  /** The clip has its own sounds: its shots need not make theirs. */
  get hasSounds(): boolean {
    return this.track.sounds !== undefined;
  }

  /** Per frame: advances by `dtMs` of real time (when playing) and places the figures. */
  update(dtMs: number): void {
    if (this.playing) {
      this.t += Math.min(100, dtMs) * this.speed;
      if (this.t >= this.duration) {
        this.t = this.duration;
        this.playing = false;
      }
    }
    const { track } = this;
    while (this.cursor < track.frames - 2 && (track.time[this.cursor + 1] as number) <= this.t) {
      this.cursor++;
    }
    this.place();
    if (this.playing) {
      this.emitShots();
      this.emitSounds();
    }
  }

  /** Puts the camera in the player's eyes or behind them. */
  aim(camera: PerspectiveCamera, dtMs: number): void {
    const me = this.player;
    const body = this.config.body;
    const eye = me.crouched ? body.crouchEyeHeight : body.eyeHeight;
    if (this.fresh) {
      this.fresh = false;
      this.camYaw = me.yaw;
      this.camPitch = me.pitch;
      this.camEye = eye;
    } else {
      const kr = 1 - Math.exp(-dtMs / TURN_TAU);
      this.camYaw = lerpAngle(this.camYaw, me.yaw, kr);
      this.camPitch += (me.pitch - this.camPitch) * kr;
      this.camEye += (eye - this.camEye) * (1 - Math.exp(-dtMs / EYE_TAU));
    }
    const p = me.pos;
    if (this.camera === 'eyes') {
      camera.position.set(p.x, p.y + this.camEye, p.z);
      camera.rotation.set(this.camPitch, this.camYaw, 0);
    } else {
      // Behind along the view's horizontal direction (yaw 0 looks along -Z).
      camera.position.set(
        p.x + Math.sin(this.camYaw) * CHASE_BACK,
        p.y + this.camEye + CHASE_UP,
        p.z + Math.cos(this.camYaw) * CHASE_BACK,
      );
      camera.rotation.set(-0.22, this.camYaw, 0);
    }
  }

  interpolatedPosition(index: number, _alpha: number, out: Vec3): Vec3 {
    const s = this.track.states;
    const n = this.track.n;
    const a = (this.a * n + index) * CLIP_FIELDS;
    const b = (this.b * n + index) * CLIP_FIELDS;
    const k = this.k;
    out.x = (s[a] as number) + ((s[b] as number) - (s[a] as number)) * k;
    out.y = (s[a + 1] as number) + ((s[b + 1] as number) - (s[a + 1] as number)) * k;
    out.z = (s[a + 2] as number) + ((s[b + 2] as number) - (s[a + 2] as number)) * k;
    return out;
  }

  private place(): void {
    const { track } = this;
    this.a = this.cursor;
    this.b = Math.min(track.frames - 1, this.cursor + 1);
    const ta = track.time[this.a] as number;
    const tb = track.time[this.b] as number;
    this.k = tb > ta ? Math.min(1, Math.max(0, (this.t - ta) / (tb - ta))) : 0;
    for (let i = 0; i < this.count; i++) this.unpack(i);
    this.weapon = this.player.weapon;
    this.ads = track.states[this.b * track.n * CLIP_FIELDS + 10] as number;
  }

  private unpack(i: number): void {
    const s = this.track.states;
    const n = this.track.n;
    const a = (this.a * n + i) * CLIP_FIELDS;
    const o = (this.b * n + i) * CLIP_FIELDS;
    const e = this.world.entities[i] as EntityState;
    this.interpolatedPosition(i, 1, e.pos);
    e.vel.x = s[o + 3] as number;
    e.vel.y = s[o + 4] as number;
    e.vel.z = s[o + 5] as number;
    e.yaw = lerpAngle(s[a + 6] as number, s[o + 6] as number, this.k);
    e.pitch = (s[a + 7] as number) + ((s[o + 7] as number) - (s[a + 7] as number)) * this.k;
    const flags = s[o + 8] as number;
    e.alive = (flags & ALIVE) !== 0;
    e.onGround = (flags & GROUND) !== 0;
    e.crouched = (flags & CROUCH) !== 0;
    e.slideTicks = (flags & SLIDE) !== 0 ? 1 : 0;
    e.invulnerable = (flags & SHIELD) !== 0;
    e.weapon = s[o + 9] as number;
  }

  private emitSounds(): void {
    const { sounds, soundNames, soundCount } = this.track;
    if (!sounds || !soundNames) return;
    while (this.soundCursor < (soundCount ?? 0)) {
      const o = this.soundCursor * SOUND_FIELDS;
      if ((sounds[o] as number) > this.t) return;
      this.soundCursor++;
      this.onReplaySound?.(
        soundNames[sounds[o + 1] as number] as string,
        sounds[o + 2] as number,
        sounds[o + 3] as number,
        sounds[o + 4] === 1,
        sounds[o + 5] as number,
        sounds[o + 6] as number,
        sounds[o + 7] as number,
      );
    }
  }

  private emitShots(): void {
    const { track } = this;
    const s = track.shots;
    while (this.shotCursor < track.shotCount) {
      const o = this.shotCursor * SHOT_FIELDS;
      if ((s[o] as number) > this.t) return;
      this.shotCursor++;
      const shot = this.shot;
      shot.shooter = s[o + 1] as number;
      shot.origin.x = s[o + 2] as number;
      shot.origin.y = s[o + 3] as number;
      shot.origin.z = s[o + 4] as number;
      shot.end.x = s[o + 5] as number;
      shot.end.y = s[o + 6] as number;
      shot.end.z = s[o + 7] as number;
      shot.hitEntity = s[o + 8] as number;
      shot.headshot = s[o + 9] === 1;
      const weapon = s[o + 10] as number;
      shot.pierced = (weapon & PIERCED_SHOT) !== 0;
      shot.secondary = (weapon & SECONDARY_SHOT) !== 0;
      shot.weapon = weapon & (PIERCED_SHOT - 1);
      this.onReplayShot?.(shot);
    }
  }
}

/** Shortest way from angle `a` to `b`. */
function lerpAngle(a: number, b: number, k: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
}
