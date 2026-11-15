import type { Vec3 } from '../sim/types';

/**
 * Ticks between two progress checks, and m it must have got from where it was two checks
 * before (pacing back and forth counts as stuck).
 */
const CHECK = 30;
const PROGRESS = 1.5;
/** Checks without progress before it hops, avoids its next waypoint, runs straight. */
const HOP_AFTER = 2;
const AVOID_AFTER = 4;
const STRAIGHT_AFTER = 8;
/** Ticks of a straight run at the goal (off the waypoint graph, edges allowed). */
const STRAIGHT_TICKS = 120;

/**
 * Getting a Battle Royale bot unstuck on its errands (bots-endgame: two thirds of the zone
 * deaths were bots hopping on one spot, on a roof or upstairs above a ground waypoint behind
 * a wall, or against cover in their way; each hop reset the old still-standing counter, so
 * they never tried another way). Progress is checked every half second by position against
 * the one a second before, in the air too: after 1 s without it hops, after 2 s it avoids
 * the waypoint it is stuck on and plans again, after 4 s it runs straight at the goal for
 * 2 s and may jump off edges.
 */
export class Unstuck {
  /** It hops (stuck a while). */
  hop = false;
  /** Ticks left of a straight run at the goal. */
  straight = 0;
  private clock = 0;
  private x = 0;
  private z = 0;
  /** The position one check before the last. */
  private x0 = 0;
  private z0 = 0;
  private stuck = 0;

  reset(pos: Readonly<Vec3>): void {
    this.hop = false;
    this.straight = 0;
    this.clock = 0;
    this.stuck = 0;
    this.x = this.x0 = pos.x;
    this.z = this.z0 = pos.z;
  }

  /** Each tick an errand walks. Returns true when it should avoid its next waypoint now. */
  update(pos: Readonly<Vec3>): boolean {
    if (this.straight > 0) this.straight--;
    if (++this.clock < CHECK) return false;
    this.clock = 0;
    const moved = Math.hypot(pos.x - this.x0, pos.z - this.z0);
    this.x0 = this.x;
    this.z0 = this.z;
    this.x = pos.x;
    this.z = pos.z;
    this.stuck = moved < PROGRESS ? this.stuck + 1 : 0;
    this.hop = this.stuck >= HOP_AFTER;
    if (this.stuck >= STRAIGHT_AFTER) {
      this.stuck = 0;
      this.straight = STRAIGHT_TICKS;
    }
    return this.stuck === AVOID_AFTER;
  }
}
