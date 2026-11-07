import type { GameConfig } from '../sim/config';
import { TICK_RATE } from '../sim/config';
import { adsFraction, gunOf } from '../sim/gun';
import type { EntityState, ShotEvent } from '../sim/types';
import type { ViewSession } from './viewSession';

/** s a clip keeps: the last half minute before K. */
export const CLIP_SECONDS = 30;
/** One frame per sim tick (render frames would cost more and add nothing). */
const CAP = CLIP_SECONDS * TICK_RATE + 1;
/** Per entity per frame: pos 3, vel 3, yaw, pitch, flags, weapon, ads. */
export const CLIP_FIELDS = 11;
/** Per shot: time, shooter, origin 3, end 3, hit entity, headshot, weapon. */
export const SHOT_FIELDS = 11;
/** Shots kept (eight SMGs firing the whole half minute fit). */
const MAX_SHOTS = 4096;
/** Per sound: time, name index, intensity, pan, placed (0/1), x, y, z. */
export const SOUND_FIELDS = 8;
/** Sounds kept (shots with their hits, steps of eight runners, for the half minute). */
const MAX_SOUNDS = 12000;

/** Added to a shot's weapon on tape: the bullet going on through a body (v3 M31). */
export const PIERCED_SHOT = 16;
/** Added to a shot's weapon on tape: a secondary knife attack. */
export const SECONDARY_SHOT = 32;

export const ALIVE = 1;
export const GROUND = 2;
export const CROUCH = 4;
export const SLIDE = 8;
export const SHIELD = 16;

/** A saved clip's recording, frames in order, times in ms from its first frame. */
export interface ClipTrack {
  /** Entities per frame. */
  n: number;
  frames: number;
  time: Float32Array;
  states: Float32Array;
  shotCount: number;
  shots: Float32Array;
  /**
   * Every sound the game played, as it played it (v3 M31 playtest: clips only had the
   * shots). Clips from before that have none and replay the shots' sounds instead.
   */
  soundCount?: number;
  sounds?: Float32Array;
  soundNames?: string[];
}

/**
 * The clip recorder (v3 M29 playtest: "press K when something cool happened, the last
 * 30 s are kept"). Each sim tick the figures' states go into a ring made once (about
 * 0.7 MB for eight figures), so recording costs a few hundred number writes per tick and
 * no garbage. K copies the ring out in order (`take`); the copy is the only allocation.
 * It records what the figures did, not pictures: a video is made only on download.
 */
export class ClipRecorder {
  private readonly time = new Float64Array(CAP);
  private readonly states: Float32Array;
  private readonly shots = new Float32Array(MAX_SHOTS * SHOT_FIELDS);
  private frames = 0;
  private head = 0;
  private shotCount = 0;
  private shotHead = 0;
  private readonly sounds = new Float32Array(MAX_SOUNDS * SOUND_FIELDS);
  private readonly soundIds = new Map<string, number>();
  private soundCount = 0;
  private soundHead = 0;
  private lastTick = -1;
  private readonly n: number;

  constructor(
    private readonly session: ViewSession,
    private readonly config: GameConfig,
  ) {
    this.n = session.world.entities.length;
    this.states = new Float32Array(CAP * this.n * CLIP_FIELDS);
  }

  /** After every sim tick (a second call in the same tick adds nothing). A restart starts over. */
  record(): void {
    const tick = this.session.world.tick;
    if (tick === this.lastTick) return;
    if (tick < this.lastTick) this.reset();
    this.lastTick = tick;
    const slot = this.head;
    this.time[slot] = (tick * 1000) / TICK_RATE;
    const entities = this.session.world.entities;
    const s = this.states;
    for (let i = 0; i < this.n; i++) {
      const e = entities[i] as EntityState;
      const o = (slot * this.n + i) * CLIP_FIELDS;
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
      s[o + 10] = adsFraction(e, gunOf(e, this.config));
    }
    this.head = (this.head + 1) % CAP;
    this.frames = Math.min(CAP, this.frames + 1);
  }

  /** Every shot, as the sim fires it. */
  noteShot(shot: Readonly<ShotEvent>): void {
    const o = this.shotHead * SHOT_FIELDS;
    const s = this.shots;
    s[o] = (this.session.world.tick * 1000) / TICK_RATE;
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
    this.shotHead = (this.shotHead + 1) % MAX_SHOTS;
    this.shotCount = Math.min(MAX_SHOTS, this.shotCount + 1);
  }

  /** Every sound as the game plays it; `at`: placed in the world there. */
  noteSound(name: string, intensity: number, pan: number, x = 0, y = 0, z = 0, at = false): void {
    let id = this.soundIds.get(name);
    if (id === undefined) {
      id = this.soundIds.size;
      this.soundIds.set(name, id);
    }
    const o = this.soundHead * SOUND_FIELDS;
    const s = this.sounds;
    s[o] = (this.session.world.tick * 1000) / TICK_RATE;
    s[o + 1] = id;
    s[o + 2] = intensity;
    s[o + 3] = pan;
    s[o + 4] = at ? 1 : 0;
    s[o + 5] = x;
    s[o + 6] = y;
    s[o + 7] = z;
    this.soundHead = (this.soundHead + 1) % MAX_SOUNDS;
    this.soundCount = Math.min(MAX_SOUNDS, this.soundCount + 1);
  }

  reset(): void {
    this.frames = 0;
    this.shotCount = 0;
    this.soundCount = 0;
    this.lastTick = -1;
  }

  /** s on tape now. */
  get seconds(): number {
    return this.frames / TICK_RATE;
  }

  /** The tape in order, times from its first frame (null with less than a second). */
  take(): ClipTrack | null {
    if (this.frames < TICK_RATE) return null;
    const { n, frames } = this;
    const first = (this.head - frames + CAP) % CAP;
    const t0 = this.time[first] as number;
    const time = new Float32Array(frames);
    const states = new Float32Array(frames * n * CLIP_FIELDS);
    const per = n * CLIP_FIELDS;
    for (let i = 0; i < frames; i++) {
      const slot = (first + i) % CAP;
      time[i] = (this.time[slot] as number) - t0;
      states.set(this.states.subarray(slot * per, slot * per + per), i * per);
    }
    // Shots since the first frame, in order.
    const kept: number[] = [];
    for (let i = 0; i < this.shotCount; i++) {
      const slot = (this.shotHead - this.shotCount + i + MAX_SHOTS) % MAX_SHOTS;
      if ((this.shots[slot * SHOT_FIELDS] as number) >= t0) kept.push(slot);
    }
    const shots = new Float32Array(kept.length * SHOT_FIELDS);
    kept.forEach((slot, i) => {
      shots.set(
        this.shots.subarray(slot * SHOT_FIELDS, slot * SHOT_FIELDS + SHOT_FIELDS),
        i * SHOT_FIELDS,
      );
      shots[i * SHOT_FIELDS] = (shots[i * SHOT_FIELDS] as number) - t0;
    });
    const heard: number[] = [];
    for (let i = 0; i < this.soundCount; i++) {
      const slot = (this.soundHead - this.soundCount + i + MAX_SOUNDS) % MAX_SOUNDS;
      if ((this.sounds[slot * SOUND_FIELDS] as number) >= t0) heard.push(slot);
    }
    const sounds = new Float32Array(heard.length * SOUND_FIELDS);
    heard.forEach((slot, i) => {
      sounds.set(
        this.sounds.subarray(slot * SOUND_FIELDS, slot * SOUND_FIELDS + SOUND_FIELDS),
        i * SOUND_FIELDS,
      );
      sounds[i * SOUND_FIELDS] = (sounds[i * SOUND_FIELDS] as number) - t0;
    });
    return {
      n,
      frames,
      time,
      states,
      shotCount: kept.length,
      shots,
      soundCount: heard.length,
      sounds,
      soundNames: [...this.soundIds.keys()],
    };
  }
}
