import { TICK_RATE } from '../../sim/config';
import { Prng } from '../../sim/prng';
import type { AimRangeDef, EntityState, LevelDef, Vec3 } from '../../sim/types';
import type { GameMode, Session } from '../session';

export type AimMode = 'flick' | 'tracking';
export const AIM_MODES: readonly AimMode[] = ['flick', 'tracking'];

/** s per round. */
export const AIM_ROUND_SECONDS = 30;
const ROUND_TICKS = AIM_ROUND_SECONDS * TICK_RATE;
/** m: target sizes and the gold center that counts as a precise hit. */
export const TARGET_RADIUS: Record<AimMode, number> = { flick: 0.45, tracking: 0.55 };
export const PRECISE_RADIUS = 0.16;
/** Radians: a new flick target is at least this far (seen from the eye) from the last one. */
const MIN_JUMP = 0.3;

export interface AimTarget {
  pos: Vec3;
  radius: number;
  /** Tick the target appeared (reaction times). */
  spawnTick: number;
}

export interface AimResult {
  mode: AimMode;
  /** Flick: hits; tracking: percent of the round on the target. */
  score: number;
  hits: number;
  shots: number;
  precise: number;
  /** Flick: mean ms from a target appearing to its hit (null without hits). */
  reactionMs: number | null;
}

export function parseAimMode(value: string | null): AimMode {
  return value === 'tracking' ? 'tracking' : 'flick';
}

/**
 * Aim training (M13): flick (one target at a time, hit as many as possible) or tracking
 * (keep the crosshair on a moving target). The round starts with the first hit or the first
 * moment on target and lasts 30 s. Hits are tested against the shots of each tick (a ray
 * against the target sphere); deterministic for a given seed.
 */
export class AimTrainingMode implements GameMode {
  started = false;
  finished = false;
  startTick = 0;
  hits = 0;
  shots = 0;
  precise = 0;
  onTargetTicks = 0;
  readonly target: AimTarget = { pos: { x: 0, y: 0, z: 0 }, radius: 0, spawnTick: 0 };
  /** A target was hit (`precise`: in the gold center), at `pos`. */
  onTargetHit: ((precise: boolean, pos: Readonly<Vec3>) => void) | null = null;
  onFinish: ((result: AimResult) => void) | null = null;
  private reactionTicks = 0;
  private rng: Prng;
  private readonly eye = { x: 0, y: 0, z: 0 };
  private readonly range: AimRangeDef;
  private trackPhase = [0, 0, 0];

  constructor(
    readonly mode: AimMode,
    private readonly level: LevelDef,
    private readonly eyeHeight: number,
    private readonly seed: number,
  ) {
    if (!level.aim) throw new Error(`${level.id} is not an aim range`);
    this.range = level.aim;
    this.rng = new Prng(seed);
  }

  /** Ticks left in the round (the full round before it starts). */
  ticksLeft(tick: number): number {
    if (!this.started) return ROUND_TICKS;
    return Math.max(0, ROUND_TICKS - (tick - this.startTick));
  }

  reset(session: Session): void {
    this.started = false;
    this.finished = false;
    this.hits = 0;
    this.shots = 0;
    this.precise = 0;
    this.onTargetTicks = 0;
    this.reactionTicks = 0;
    this.rng = new Prng(this.seed + session.world.tick);
    const { spawn } = this.level;
    this.eye.x = spawn.x;
    this.eye.y = spawn.y + this.eyeHeight;
    this.eye.z = spawn.z;
    this.target.radius = TARGET_RADIUS[this.mode];
    if (this.mode === 'tracking') {
      this.trackPhase = [this.rng.next() * 6.28, this.rng.next() * 6.28, this.rng.next() * 6.28];
      this.moveTracking(0);
    } else this.spawnFlick(session.world.tick, true);
  }

  afterTick(session: Session): void {
    if (this.finished) return;
    const world = session.world;
    const tick = world.tick;
    const player = world.entities[0] as EntityState;
    for (let i = 0; i < world.shotCount; i++) {
      const shot = world.shots[i];
      if (!shot || shot.shooter !== 0 || shot.pierced) continue;
      if (this.started) this.shots++;
      const d = this.rayDistance(shot.origin, shot.end);
      if (d === null) continue;
      if (this.mode !== 'flick') continue;
      if (!this.started) {
        this.started = true;
        this.startTick = tick;
        this.shots = 1;
      }
      this.hits++;
      const precise = d <= PRECISE_RADIUS;
      if (precise) this.precise++;
      this.reactionTicks += tick - this.target.spawnTick;
      this.onTargetHit?.(precise, this.target.pos);
      this.spawnFlick(tick, false);
    }
    if (this.mode === 'tracking') {
      // On target: the crosshair ray from the eye passes through the sphere.
      const eyeY = player.pos.y + this.eyeHeight;
      const cp = Math.cos(player.pitch);
      this.dir.x = -Math.sin(player.yaw) * cp;
      this.dir.y = Math.sin(player.pitch);
      this.dir.z = -Math.cos(player.yaw) * cp;
      this.from.x = player.pos.x;
      this.from.y = eyeY;
      this.from.z = player.pos.z;
      this.to.x = this.from.x + this.dir.x * 200;
      this.to.y = this.from.y + this.dir.y * 200;
      this.to.z = this.from.z + this.dir.z * 200;
      const on = this.rayDistance(this.from, this.to) !== null;
      if (!this.started && on) {
        this.started = true;
        this.startTick = tick;
      }
      if (this.started && on) this.onTargetTicks++;
      this.moveTracking(this.started ? tick - this.startTick : 0);
    }
    if (this.started && tick - this.startTick >= ROUND_TICKS) {
      this.finished = true;
      this.onFinish?.(this.result());
    }
  }

  /** Flick: hits; tracking: percent of the round on target so far. */
  score(): number {
    return this.mode === 'tracking'
      ? Math.round((this.onTargetTicks / ROUND_TICKS) * 100)
      : this.hits;
  }

  result(): AimResult {
    const tracking = this.mode === 'tracking';
    return {
      mode: this.mode,
      score: tracking ? Math.round((this.onTargetTicks / ROUND_TICKS) * 100) : this.hits,
      hits: this.hits,
      shots: this.shots,
      precise: this.precise,
      reactionMs:
        this.hits > 0 ? Math.round(((this.reactionTicks / this.hits) * 1000) / TICK_RATE) : null,
    };
  }

  private readonly dir = { x: 0, y: 0, z: 0 };
  private readonly from = { x: 0, y: 0, z: 0 };
  private readonly to = { x: 0, y: 0, z: 0 };

  /** Distance of the target center from the ray `a`->`b`, or null if the ray misses it. */
  private rayDistance(a: Readonly<Vec3>, b: Readonly<Vec3>): number | null {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dz = b.z - a.z;
    const len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len === 0) return null;
    const c = this.target.pos;
    const cx = c.x - a.x;
    const cy = c.y - a.y;
    const cz = c.z - a.z;
    const t = (cx * dx + cy * dy + cz * dz) / len;
    // The shot ends where it hit the level: a target behind a wall cannot be hit.
    if (t < 0 || t > len + this.target.radius) return null;
    const d2 = cx * cx + cy * cy + cz * cz - t * t;
    const d = Math.sqrt(Math.max(0, d2));
    return d <= this.target.radius ? d : null;
  }

  private place(yaw: number, pitch: number, distance: number): void {
    const view = this.level.spawnYaw + yaw;
    const cp = Math.cos(pitch);
    const p = this.target.pos;
    p.x = this.eye.x - Math.sin(view) * cp * distance;
    p.y = this.eye.y + Math.sin(pitch) * distance;
    p.z = this.eye.z - Math.cos(view) * cp * distance;
  }

  private spawnFlick(tick: number, first: boolean): void {
    const r = this.range;
    const p = this.target.pos;
    const oldYaw = first ? 99 : Math.atan2(-(p.x - this.eye.x), -(p.z - this.eye.z));
    const oldPitch = first ? 99 : Math.asin((p.y - this.eye.y) / Math.max(0.001, this.dist(p)));
    for (let tries = 0; tries < 20; tries++) {
      const yaw = this.rng.range(-r.maxYaw, r.maxYaw);
      const pitch = this.rng.range(r.minPitch, r.maxPitch);
      const jump = Math.hypot(yaw + this.level.spawnYaw - oldYaw, pitch - oldPitch);
      if (jump < MIN_JUMP && tries < 19) continue;
      this.place(yaw, pitch, this.rng.range(r.minDistance, r.maxDistance));
      break;
    }
    this.target.spawnTick = tick;
  }

  private dist(p: Readonly<Vec3>): number {
    return Math.hypot(p.x - this.eye.x, p.y - this.eye.y, p.z - this.eye.z);
  }

  /** A smooth, never-repeating path: two sideways waves and a slow vertical one. */
  private moveTracking(ticks: number): void {
    const t = ticks / TICK_RATE;
    const [a, b, c] = this.trackPhase as [number, number, number];
    const yaw = 0.42 * Math.sin(0.9 * t + a) + 0.18 * Math.sin(2.3 * t + b);
    const pitch = 0.1 + 0.08 * Math.sin(1.3 * t + c);
    this.place(yaw, pitch, 14);
  }
}

/** Best score per aim mode in this browser (storage may be blocked: then none). */
export function loadAimBest(mode: AimMode): number | null {
  try {
    const v = localStorage.getItem(`kickflip.aim.v1.${mode}`);
    return v === null ? null : Number(v);
  } catch {
    return null;
  }
}

/** Stores `score` if it beats the best; returns true for a new best. */
export function saveAimBest(mode: AimMode, score: number): boolean {
  const best = loadAimBest(mode);
  if (best !== null && best >= score) return false;
  try {
    localStorage.setItem(`kickflip.aim.v1.${mode}`, String(score));
  } catch {
    // Not stored; still a new best for this session.
  }
  return true;
}
