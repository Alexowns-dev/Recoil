import { canSee } from '../../bot/perception';
import { secondsToTicks } from '../../sim/config';
import { hash01 } from '../../sim/gun';
import {
  SimEventKind,
  type DuelDef,
  type EntityState,
  type SimEvent,
  type SpawnPoint,
} from '../../sim/types';
import type { GameMode, Session } from '../session';

export type DuelSide = 0 | 1;
export type ScoreReason = 'kill' | 'ringOut';

/**
 * 1v1 duel (SPEC M7): side 0 is the player (entity 0), side 1 the bot (first bot entity).
 * A kill scores for the shooter, a ring-out for the opponent; the fallen side respawns
 * after a delay at a spawn the opponent cannot see (M22), briefly protected. Time-limited,
 * tick-based.
 */
export class DuelMode implements GameMode {
  readonly scores: [number, number] = [0, 0];
  finished = false;
  /** World tick at which the duel ends. */
  endTick = 0;
  private readonly respawnAt: [number, number] = [-1, -1];
  /** Tick at which each side's spawn protection runs out (-1: none). */
  private readonly protectedUntil: [number, number] = [-1, -1];

  onScore: ((scorer: DuelSide, reason: ScoreReason) => void) | null = null;
  onFinish: ((scores: readonly [number, number]) => void) | null = null;
  /** A side reappeared facing `yaw` (the player's mouse look follows). */
  onRespawn: ((side: DuelSide, yaw: number) => void) | null = null;

  /** `seed` varies the spawn rolls between matches (same seed: same spawns). */
  constructor(
    readonly duel: DuelDef,
    private seed = 0,
  ) {}

  /** A new seed for the next rounds' spawn rolls. */
  reseed(seed: number): void {
    this.seed = seed;
  }

  /** Entity index of each side. */
  entityOf(session: Session, side: DuelSide): number {
    return side === 0 ? 0 : session.firstBot;
  }

  /** Ticks until the duel ends (0 when over). */
  ticksLeft(now: number): number {
    return Math.max(0, this.endTick - now);
  }

  afterTick(session: Session): void {
    if (this.finished) return;
    const { world, level } = session;
    const delay = secondsToTicks(world.config.rules.duelRespawnDelay);

    for (let i = 0; i < world.eventCount; i++) {
      const e = world.events[i] as SimEvent;
      if (e.kind !== SimEventKind.kill) continue;
      const victim = this.sideOf(session, e.entity);
      const killer = this.sideOf(session, e.other);
      if (victim === null) continue;
      if (killer !== null && killer !== victim) this.score(killer, 'kill');
      this.respawnAt[victim] = world.tick + delay;
    }

    for (const side of [0, 1] as const) {
      const ent = world.entities[this.entityOf(session, side)] as EntityState;
      if (ent.alive && ent.pos.y < level.killY) {
        ent.alive = false;
        this.score(side === 0 ? 1 : 0, 'ringOut');
        this.respawnAt[side] = world.tick + delay;
      }
    }

    this.updateProtection(session);

    for (const side of [0, 1] as const) {
      const due = this.respawnAt[side];
      if (due >= 0 && world.tick >= due) {
        this.respawnAt[side] = -1;
        this.spawn(session, side);
      }
    }

    if (world.tick >= this.endTick) {
      this.finished = true;
      this.onFinish?.(this.scores);
    }
  }

  reset(session: Session): void {
    this.scores[0] = 0;
    this.scores[1] = 0;
    this.respawnAt[0] = -1;
    this.respawnAt[1] = -1;
    this.protectedUntil[0] = -1;
    this.protectedUntil[1] = -1;
    this.finished = false;
    this.endTick = session.world.tick + secondsToTicks(session.world.config.rules.duelDuration);
    const first = this.duel.spawns[0] as SpawnPoint;
    session.respawnAt(0, first.pos, first.yaw);
    this.spawn(session, 1);
    // Nobody is protected at the round start: both stand far apart.
    this.protectedUntil[1] = -1;
    (session.world.entities[this.entityOf(session, 1)] as EntityState).invulnerable = false;
  }

  private score(side: DuelSide, reason: ScoreReason): void {
    this.scores[side]++;
    this.onScore?.(side, reason);
  }

  private sideOf(session: Session, entity: number): DuelSide | null {
    if (entity === 0) return 0;
    if (entity === session.firstBot) return 1;
    return null;
  }

  /**
   * Spawn protection ends after its time or with the protected side's first shot. While it
   * lasts, hits do not push either (no ring-out from the spawn): the push collected this
   * tick is dropped before the next tick applies it.
   */
  private updateProtection(session: Session): void {
    const { world } = session;
    for (const side of [0, 1] as const) {
      if (this.protectedUntil[side] < 0) continue;
      const index = this.entityOf(session, side);
      const e = world.entities[index] as EntityState;
      e.pendingImpulse.x = 0;
      e.pendingImpulse.y = 0;
      e.pendingImpulse.z = 0;
      let fired = false;
      for (let i = 0; i < world.shotCount; i++) {
        if (world.shots[i]?.shooter === index) fired = true;
      }
      if (fired || world.tick >= this.protectedUntil[side]) {
        this.protectedUntil[side] = -1;
        (world.entities[index] as EntityState).invulnerable = false;
      }
    }
  }

  /**
   * Spawns `side` at a spawn the opponent cannot see, picked at random (weighted toward
   * far ones) so it cannot be pre-aimed. Only if every spawn is in sight: the farthest.
   * The roll is a hash of the tick, so the same match always spawns the same way.
   */
  private spawn(session: Session, side: DuelSide): void {
    const { world, level } = session;
    const opponent = world.entities[this.entityOf(session, side === 0 ? 1 : 0)] as EntityState;
    const config = world.config;
    const spawns = this.duel.spawns;
    const weights = SPAWN_WEIGHTS;
    let total = 0;
    let far = spawns[0] as SpawnPoint;
    let farDist = -1;
    for (let i = 0; i < spawns.length; i++) {
      const sp = spawns[i] as SpawnPoint;
      const d = Math.hypot(sp.pos.x - opponent.pos.x, sp.pos.z - opponent.pos.z);
      if (d > farDist) {
        far = sp;
        farDist = d;
      }
      SPAWN_PROBE.pos.x = sp.pos.x;
      SPAWN_PROBE.pos.y = sp.pos.y;
      SPAWN_PROBE.pos.z = sp.pos.z;
      // Seen from the opponent's eye at head or chest height, or too close: not safe.
      const seen =
        opponent.alive &&
        (canSee(opponent, SPAWN_PROBE, config.body.eyeHeight, level.boxes, config) ||
          canSee(opponent, SPAWN_PROBE, 1, level.boxes, config));
      const w = seen || d < MIN_SPAWN_DIST ? 0 : d;
      weights[i] = w;
      total += w;
    }
    let best = far;
    if (total > 0) {
      let roll = hash01(world.tick, side, this.seed) * total;
      for (let i = 0; i < spawns.length; i++) {
        roll -= weights[i] as number;
        if (roll < 0 && (weights[i] as number) > 0) {
          best = spawns[i] as SpawnPoint;
          break;
        }
      }
    }
    const index = this.entityOf(session, side);
    session.respawnAt(index, best.pos, best.yaw);
    const protect = secondsToTicks(config.rules.spawnProtection);
    if (protect > 0) {
      (world.entities[index] as EntityState).invulnerable = true;
      this.protectedUntil[side] = world.tick + protect;
    }
    this.onRespawn?.(side, best.yaw);
  }
}

/** m: never spawn closer than this to the opponent, even out of sight. */
const MIN_SPAWN_DIST = 12;
const SPAWN_WEIGHTS = new Float64Array(32);
/** A stand-in entity at a spawn point for the line-of-sight test. */
const SPAWN_PROBE = { pos: { x: 0, y: 0, z: 0 }, alive: true } as EntityState;
