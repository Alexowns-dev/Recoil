import { secondsToTicks } from '../../sim/config';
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
 * after a delay at the spawn farthest from the opponent. Time-limited, tick-based.
 */
export class DuelMode implements GameMode {
  readonly scores: [number, number] = [0, 0];
  finished = false;
  /** World tick at which the duel ends. */
  endTick = 0;
  private readonly respawnAt: [number, number] = [-1, -1];

  onScore: ((scorer: DuelSide, reason: ScoreReason) => void) | null = null;
  onFinish: ((scores: readonly [number, number]) => void) | null = null;
  /** A side reappeared facing `yaw` (the player's mouse look follows). */
  onRespawn: ((side: DuelSide, yaw: number) => void) | null = null;

  constructor(readonly duel: DuelDef) {}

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
    this.finished = false;
    this.endTick = session.world.tick + secondsToTicks(session.world.config.rules.duelDuration);
    const first = this.duel.spawns[0] as SpawnPoint;
    session.respawnAt(0, first.pos, first.yaw);
    this.spawn(session, 1);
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

  /** Spawns `side` at the spawn point farthest from the opponent (ties: lowest index). */
  private spawn(session: Session, side: DuelSide): void {
    const opponent = session.world.entities[
      this.entityOf(session, side === 0 ? 1 : 0)
    ] as EntityState;
    let best = this.duel.spawns[0] as SpawnPoint;
    let bestDist = -1;
    for (const sp of this.duel.spawns) {
      const d = Math.hypot(sp.pos.x - opponent.pos.x, sp.pos.z - opponent.pos.z);
      if (d > bestDist) {
        best = sp;
        bestDist = d;
      }
    }
    session.respawnAt(this.entityOf(session, side), best.pos, best.yaw);
    this.onRespawn?.(side, best.yaw);
  }
}
