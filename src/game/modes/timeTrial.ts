import type { BodyExtents } from '../../sim/collision';
import { bodyExtents } from '../../sim/crouch';
import type { Checkpoint, CourseDef, EntityState } from '../../sim/types';
import { GHOST_TICKS_PER_SAMPLE, GhostTrack } from '../ghost';
import type { GameMode, Session } from '../session';

/**
 * m a gate also counts above its frame (v3 M29 playtest): a recoil jump over a vent sailed
 * over the 3 m gate behind it, the run then waited for a gate already left behind.
 */
export const GATE_HEADROOM = 10;

/**
 * Time trial (SPEC 6.2): checkpoints in order, the first is the start gate and the last
 * the finish. Time is counted in ticks from passing the start gate. Falling below killY
 * puts the player back at the last checkpoint passed; the clock keeps running.
 */
export class TimeTrialMode implements GameMode {
  /** Index of the next checkpoint to pass. */
  next = 0;
  /** World tick at the start gate, -1 before. */
  startTick = -1;
  /** World tick at the finish, -1 before. */
  finishTick = -1;
  /** Ticks from the start to each checkpoint (index 0 is the start gate, always 0). */
  readonly splits: number[] = [];
  readonly ghost = new GhostTrack();

  onCheckpoint: ((index: number, splitTicks: number) => void) | null = null;
  onFinish: ((ticks: number) => void) | null = null;
  /** After a fall: the yaw the player now faces (for the mouse look). */
  onRespawn: ((yaw: number) => void) | null = null;

  private readonly extents: BodyExtents = { halfWidth: 0, height: 0 };

  constructor(readonly course: CourseDef) {}

  get started(): boolean {
    return this.startTick >= 0;
  }

  get finished(): boolean {
    return this.finishTick >= 0;
  }

  /** Run time in ticks at world tick `now` (0 before the start, frozen after the finish). */
  elapsedTicks(now: number): number {
    if (!this.started) return 0;
    return (this.finished ? this.finishTick : now) - this.startTick;
  }

  afterTick(session: Session): void {
    const { world, level } = session;
    const player = world.entities[0] as EntityState;

    if (player.pos.y < level.killY) {
      const last = this.next - 1;
      const cp = last >= 0 ? (this.course.checkpoints[last] as Checkpoint) : null;
      const yaw = cp ? cp.respawnYaw : level.spawnYaw;
      session.respawnAt(0, cp ? cp.respawn : level.spawn, yaw);
      this.onRespawn?.(yaw);
    }

    if (!this.finished && this.next < this.course.checkpoints.length) {
      const cp = this.course.checkpoints[this.next] as Checkpoint;
      if (this.overlaps(player, cp, session)) this.pass(world.tick);
    }

    if (this.started && !this.finished) {
      const t = world.tick - this.startTick;
      if (t % GHOST_TICKS_PER_SAMPLE === 0) this.ghost.push(player.pos);
    }
  }

  reset(): void {
    this.next = 0;
    this.startTick = -1;
    this.finishTick = -1;
    this.splits.length = 0;
    this.ghost.clear();
  }

  private pass(tick: number): void {
    const index = this.next;
    if (index === 0) this.startTick = tick;
    const split = tick - this.startTick;
    this.splits.push(split);
    this.next++;
    if (this.next === this.course.checkpoints.length) {
      this.finishTick = tick;
      this.onCheckpoint?.(index, split);
      this.onFinish?.(split);
      return;
    }
    this.onCheckpoint?.(index, split);
  }

  private overlaps(e: EntityState, cp: Checkpoint, session: Session): boolean {
    const b = bodyExtents(e, session.world.config, this.extents);
    return (
      e.pos.x - b.halfWidth < cp.max.x &&
      e.pos.x + b.halfWidth > cp.min.x &&
      e.pos.y < cp.max.y + GATE_HEADROOM &&
      e.pos.y + b.height > cp.min.y &&
      e.pos.z - b.halfWidth < cp.max.z &&
      e.pos.z + b.halfWidth > cp.min.z
    );
  }
}
