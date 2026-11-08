import { PIERCED_SHOT, SECONDARY_SHOT } from './clipTape';
import { KillStreak } from './killStreak';
import type { PerspectiveCamera } from 'three';
import { TICK_RATE, type GameConfig } from '../sim/config';
import { adsFraction, gunOf } from '../sim/gun';
import type { EntityState, ShotEvent, Vec3 } from '../sim/types';
import { createEntity, type World } from '../sim/world';
import type { ViewSession } from './viewSession';

/** s before the final kill the clip starts, and how long it runs on after it. */
const BEFORE = 4;
const AFTER = 1;
/**
 * Slow motion around the kill (like CoD): from this long before it to this long after it,
 * the clip runs at `SLOW_SPEED`, eased in and out over `SLOW_EASE` (all in clip seconds).
 */
const SLOW_FROM = 0.65;
const SLOW_TO = 0.25;
const SLOW_SPEED = 0.3;
const SLOW_EASE = 0.15;
/** ms: smoothing of the replay camera's turn and of its eye height. */
const CAM_TURN_TAU = 45;
const CAM_EYE_TAU = 90;
/** s of real time the picture fades out at the end. */
export const KILLCAM_FADE = 0.45;
/** Frames kept: the clip at up to 300 frames per second. */
const CAP = Math.ceil((BEFORE + AFTER + 0.5) * 300);
/** Per entity per frame: pos 3, vel 3, yaw, pitch, flags, weapon, ads. */
const FIELDS = 11;
const MAX_SHOTS = 96;
/** Per shot: time, shooter, origin 3, end 3, hit entity, headshot, weapon. */
const SHOT_FIELDS = 11;
const MAX_KILLS = 32;
/** Per kill: time, killer, its stage of the kill sound (1 and up). */
const KILL_FIELDS = 3;

const ALIVE = 1;
const GROUND = 2;
const CROUCH = 4;
const SLIDE = 8;
const SHIELD = 16;

export interface KillCamShot {
  shooter: number;
  origin: Vec3;
  end: Vec3;
  hitEntity: number;
  pierced: boolean;
  headshot: boolean;
  weapon: number;
  secondary?: boolean;
}

/** A frame recording (live ring, or the frozen clip of the final kill). */
class Tape {
  readonly time: Float64Array;
  readonly states: Float64Array;
  readonly shots = new Float64Array(MAX_SHOTS * SHOT_FIELDS);
  frames = 0;
  head = 0;
  shotCount = 0;
  shotHead = 0;
  readonly kills = new Float64Array(MAX_KILLS * KILL_FIELDS);
  killCount = 0;
  killHead = 0;

  constructor(readonly n: number) {
    this.time = new Float64Array(CAP);
    this.states = new Float64Array(CAP * n * FIELDS);
  }

  /** Slot of the `i`-th oldest frame. */
  slot(i: number): number {
    return (this.head - this.frames + i + CAP * 2) % CAP;
  }

  shotSlot(i: number): number {
    return (this.shotHead - this.shotCount + i + MAX_SHOTS * 2) % MAX_SHOTS;
  }

  killSlot(i: number): number {
    return (this.killHead - this.killCount + i + MAX_KILLS * 2) % MAX_KILLS;
  }

  copyFrom(t: Tape): void {
    this.time.set(t.time);
    this.states.set(t.states);
    this.shots.set(t.shots);
    this.frames = t.frames;
    this.head = t.head;
    this.shotCount = t.shotCount;
    this.shotHead = t.shotHead;
    this.kills.set(t.kills);
    this.killCount = t.killCount;
    this.killHead = t.killHead;
  }
}

/**
 * The final kill cam (v2 M26, reworked after the playtest: only the round's last kill,
 * like CoD). Every rendered frame, what the player saw is kept with its time: positions
 * as drawn, aims, guns, shots. Each kill marks the tape; one second later (or when the
 * round ends) the last 4 s are frozen. When the round ends, that clip plays back once from
 * the killer's eyes, smooth at any frame rate. It records the view, not the sim, so it
 * works offline and online alike. It is a `ViewSession`: the figures draw it like live.
 */
export class KillCam implements ViewSession {
  readonly world: World;
  readonly player: EntityState;
  readonly level: ViewSession['level'];
  readonly firstBot: number;
  onShot: ((shot: Readonly<ShotEvent>) => void) | null = null;
  onEvent: null = null;
  /** Each shot of the clip as playback passes it (tracers, sparks, the killer's recoil). */
  onReplayShot: ((shot: Readonly<KillCamShot>) => void) | null = null;
  /** A kill of the clip's killer as playback passes it, with its stage of the kill sound. */
  onReplayKill: ((stage: number) => void) | null = null;

  /** The killer of the clip while it plays, else -1. */
  killer = -1;
  victim = -1;
  /** Blend for the figures this frame (positions are already blended). */
  readonly alpha = 1;
  /** The killer's gun and aim at this moment of the clip. */
  weapon = 0;
  ads = 0;
  private readonly live: Tape;
  private readonly clip: Tape;
  private readonly n: number;
  /** Kill waiting to be frozen: its time, killer, victim. */
  private markAt = -1;
  private markKiller = -1;
  private markVictim = -1;
  private clipKiller = -1;
  private clipVictim = -1;
  private hasClip = false;
  private lastNow = 0;
  /** The smoothed camera of the replay (yaw, pitch, eye height), and a first-frame flag. */
  private camYaw = 0;
  private camPitch = 0;
  private camEye = 0;
  private fresh = true;
  /** Where playback is in the clip (ms, tape time), and the kill's moment on the tape. */
  private clipT = 0;
  private clipKill = 0;
  /** 0 normal speed .. 1 full slow motion (for the frame's look). */
  slow = 0;
  /** Real seconds left until the clip is over (the frame fades out on it). */
  remaining = 0;
  private clipStart = 0;
  private clipEnd = 0;
  private cursor = 0;
  private shotCursor = 0;
  private killCursor = 0;
  /** Everyone's multi-kills, counted as live: the sound climbs as the killer heard it. */
  private readonly streaks: KillStreak[];
  private done: (() => void) | null = null;
  /** The round ended right on a kill: play once the second after it is on tape. */
  private waiting: (() => void) | null = null;
  private readonly pos: Vec3 = { x: 0, y: 0, z: 0 };
  private a = 0;
  private b = 0;
  private k = 0;
  private readonly shot: KillCamShot = {
    shooter: -1,
    origin: { x: 0, y: 0, z: 0 },
    end: { x: 0, y: 0, z: 0 },
    hitEntity: -1,
    pierced: false,
    headshot: false,
    weapon: 0,
  };

  constructor(
    private readonly session: ViewSession,
    private readonly config: GameConfig,
  ) {
    this.n = session.world.entities.length;
    this.live = new Tape(this.n);
    this.clip = new Tape(this.n);
    const entities = session.world.entities.map((e, i) =>
      createEntity(i, e.pos, e.yaw, 0, config.weapon.maxHp, config.guns),
    );
    this.world = { ...session.world, entities };
    this.player = entities[0] as EntityState;
    this.level = session.level;
    this.firstBot = session.firstBot;
    this.streaks = entities.map(() => new KillStreak());
  }

  get playing(): boolean {
    return this.killer >= 0;
  }

  /** A new round: forget the last one's kill. */
  reset(): void {
    this.markAt = -1;
    this.waiting = null;
    this.killer = -1;
    this.hasClip = false;
    this.live.frames = 0;
    this.live.shotCount = 0;
    this.live.killCount = 0;
    for (const streak of this.streaks) streak.death();
  }

  /**
   * Per rendered frame (not while playing): what was drawn. `ownYaw`/`ownPitch` are the
   * player's view as rendered (smoother than the sim's per tick angles).
   */
  record(now: number, alpha: number, ownYaw: number, ownPitch: number): void {
    const t = this.live;
    const slot = t.head;
    t.time[slot] = now;
    const entities = this.session.world.entities;
    for (let i = 0; i < this.n; i++) {
      const e = entities[i] as EntityState;
      const o = (slot * this.n + i) * FIELDS;
      const s = t.states;
      this.session.interpolatedPosition(i, alpha, this.pos);
      s[o] = this.pos.x;
      s[o + 1] = this.pos.y;
      s[o + 2] = this.pos.z;
      s[o + 3] = e.vel.x;
      s[o + 4] = e.vel.y;
      s[o + 5] = e.vel.z;
      s[o + 6] = i === 0 ? ownYaw : e.yaw;
      s[o + 7] = i === 0 ? ownPitch : e.pitch;
      s[o + 8] =
        (e.alive ? ALIVE : 0) |
        (e.onGround ? GROUND : 0) |
        (e.crouched ? CROUCH : 0) |
        (e.slideTicks > 0 ? SLIDE : 0) |
        (e.invulnerable ? SHIELD : 0);
      s[o + 9] = e.weapon;
      s[o + 10] = adsFraction(e, gunOf(e, this.config));
    }
    t.head = (t.head + 1) % CAP;
    t.frames = Math.min(CAP, t.frames + 1);
    if (this.markAt >= 0 && now - this.markAt >= AFTER * 1000) {
      this.freeze();
      // The round ended on this kill: its clip was waiting for the second after it.
      const waiting = this.waiting;
      this.waiting = null;
      if (waiting) this.playFinal(now, waiting);
    }
  }

  /** Every shot as it is shown live. */
  noteShot(shot: Readonly<ShotEvent>, now: number): void {
    const t = this.live;
    const o = t.shotHead * SHOT_FIELDS;
    const s = t.shots;
    s[o] = now;
    s[o + 1] = shot.shooter;
    s[o + 2] = shot.origin.x;
    s[o + 3] = shot.origin.y;
    s[o + 4] = shot.origin.z;
    s[o + 5] = shot.end.x;
    s[o + 6] = shot.end.y;
    s[o + 7] = shot.end.z;
    s[o + 8] = shot.hitEntity;
    s[o + 9] = shot.headshot ? 1 : 0;
    s[o + 10] =
      shot.weapon | (shot.pierced ? PIERCED_SHOT : 0) | (shot.secondary ? SECONDARY_SHOT : 0);
    t.shotHead = (t.shotHead + 1) % MAX_SHOTS;
    t.shotCount = Math.min(MAX_SHOTS, t.shotCount + 1);
  }

  /** A kill or ring-out that scored (`killer` got the point for `victim`). */
  noteKill(killer: number, victim: number, now: number): void {
    if (killer < 0 || killer === victim) return;
    const tick = Math.round((now * TICK_RATE) / 1000);
    const stage = this.streaks[killer]?.kill(tick) ?? 1;
    this.streaks[victim]?.death();
    const t = this.live;
    const k = t.killHead * KILL_FIELDS;
    t.kills[k] = now;
    t.kills[k + 1] = killer;
    t.kills[k + 2] = stage;
    t.killHead = (t.killHead + 1) % MAX_KILLS;
    t.killCount = Math.min(MAX_KILLS, t.killCount + 1);
    this.markAt = now;
    this.markKiller = killer;
    this.markVictim = victim;
  }

  private freeze(): void {
    this.clip.copyFrom(this.live);
    this.clipKiller = this.markKiller;
    this.clipVictim = this.markVictim;
    this.clipKill = this.markAt;
    this.clipEnd = Math.min(this.markAt + AFTER * 1000, this.lastTime(this.clip));
    this.clipStart = Math.max(this.markAt - BEFORE * 1000, this.clip.time[this.clip.slot(0)] ?? 0);
    this.markAt = -1;
    this.hasClip = true;
  }

  private lastTime(t: Tape): number {
    return t.time[t.slot(t.frames - 1)] ?? 0;
  }

  /**
   * The round is over: plays the clip of its last kill, then `done`. Without a kill this
   * round, `done` runs at once.
   */
  playFinal(now: number, done: () => void): void {
    if (this.markAt >= 0) {
      this.waiting = done;
      return;
    }
    if (!this.hasClip || this.clip.frames < 2 || this.clipEnd - this.clipStart < 200) {
      done();
      return;
    }
    this.hasClip = false;
    this.killer = this.clipKiller;
    this.victim = this.clipVictim;
    this.done = done;
    this.lastNow = now;
    this.clipT = this.clipStart;
    this.fresh = true;
    this.cursor = 0;
    this.shotCursor = 0;
    this.killCursor = 0;
    // Shots before the clip's start are not replayed.
    while (
      this.shotCursor < this.clip.shotCount &&
      (this.clip.shots[this.clip.shotSlot(this.shotCursor) * SHOT_FIELDS] as number) <
        this.clipStart
    ) {
      this.shotCursor++;
    }
  }

  /**
   * Per frame while playing: the clip's states for `now`, the camera in the killer's eyes.
   * Returns false once it is over (and calls `done`).
   */
  frame(now: number, camera: PerspectiveCamera): boolean {
    if (!this.playing) return false;
    const dt = Math.min(100, now - this.lastNow);
    this.lastNow = now;
    this.slow = this.slowAt(this.clipT);
    this.clipT += dt * (1 - (1 - SLOW_SPEED) * this.slow);
    const t = this.clipT;
    this.remaining = this.realLeft(t);
    if (t > this.clipEnd) {
      this.killer = -1;
      const done = this.done;
      this.done = null;
      done?.();
      return false;
    }
    const clip = this.clip;
    const at = Math.min(t, this.clipEnd);
    // Frames bracketing `at` (the cursor only moves forward).
    while (this.cursor < clip.frames - 2 && (clip.time[clip.slot(this.cursor + 1)] ?? 0) <= at) {
      this.cursor++;
    }
    this.a = clip.slot(this.cursor);
    this.b = clip.slot(Math.min(clip.frames - 1, this.cursor + 1));
    const ta = clip.time[this.a] ?? 0;
    const tb = clip.time[this.b] ?? 0;
    this.k = tb > ta ? Math.min(1, Math.max(0, (at - ta) / (tb - ta))) : 1;
    for (let i = 0; i < this.n; i++) this.unpack(i);
    this.emitShots(at);
    this.emitKills(at);

    const killer = this.world.entities[this.killer] as EntityState;
    const body = this.config.body;
    this.interpolatedPosition(this.killer, 1, this.pos);
    // A steady camera (playtest: it stuttered): bots aim per tick with a tremor and the
    // eye height snaps on a crouch; a short smoothing irons both out, like a camera rig.
    const eye = killer.crouched ? body.crouchEyeHeight : body.eyeHeight;
    if (this.fresh) {
      this.fresh = false;
      this.camYaw = killer.yaw;
      this.camPitch = killer.pitch;
      this.camEye = eye;
    } else {
      const kr = 1 - Math.exp(-dt / CAM_TURN_TAU);
      this.camYaw = lerpAngle(this.camYaw, killer.yaw, kr);
      this.camPitch += (killer.pitch - this.camPitch) * kr;
      this.camEye += (eye - this.camEye) * (1 - Math.exp(-dt / CAM_EYE_TAU));
    }
    camera.position.set(this.pos.x, this.pos.y + this.camEye, this.pos.z);
    camera.rotation.set(this.camPitch, this.camYaw, 0);
    this.weapon = killer.weapon;
    const o = (this.b * this.n + this.killer) * FIELDS;
    this.ads = clip.states[o + 10] as number;
    return true;
  }

  /** 0..1 slow motion at tape time `t` (ms). */
  private slowAt(t: number): number {
    const s = (t - this.clipKill) / 1000;
    const inside = Math.min(s + SLOW_FROM, SLOW_TO - s);
    return Math.max(0, Math.min(1, inside / SLOW_EASE));
  }

  /** Real seconds until the end from tape time `t` (stepped, for the fade-out). */
  private realLeft(t: number): number {
    let left = 0;
    for (let x = t; x < this.clipEnd; x += 20) left += 20 / (1 - (1 - SLOW_SPEED) * this.slowAt(x));
    return left / 1000;
  }

  /** Clip position, already blended between the two frames around this moment. */
  interpolatedPosition(index: number, _alpha: number, out: Vec3): Vec3 {
    const s = this.clip.states;
    const a = (this.a * this.n + index) * FIELDS;
    const b = (this.b * this.n + index) * FIELDS;
    const k = this.k;
    out.x = (s[a] as number) + ((s[b] as number) - (s[a] as number)) * k;
    out.y = (s[a + 1] as number) + ((s[b + 1] as number) - (s[a + 1] as number)) * k;
    out.z = (s[a + 2] as number) + ((s[b + 2] as number) - (s[a + 2] as number)) * k;
    return out;
  }

  private unpack(i: number): void {
    const s = this.clip.states;
    const a = (this.a * this.n + i) * FIELDS;
    const o = (this.b * this.n + i) * FIELDS;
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

  /** The killer's kills in the clip; one from before its start stays silent. */
  private emitKills(upTo: number): void {
    const clip = this.clip;
    while (this.killCursor < clip.killCount) {
      const o = clip.killSlot(this.killCursor) * KILL_FIELDS;
      const at = clip.kills[o] as number;
      if (at > upTo) return;
      this.killCursor++;
      if (at >= this.clipStart && clip.kills[o + 1] === this.killer) {
        this.onReplayKill?.(clip.kills[o + 2] as number);
      }
    }
  }

  private emitShots(upTo: number): void {
    const clip = this.clip;
    while (this.shotCursor < clip.shotCount) {
      const o = clip.shotSlot(this.shotCursor) * SHOT_FIELDS;
      const s = clip.shots;
      if ((s[o] as number) > upTo) return;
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
