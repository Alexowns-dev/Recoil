import type { Vec3, Waypoint } from '../sim/types';

/** Horizontal distance at which a waypoint counts as reached. */
const REACHED = 1.2;

function flatDist(a: Readonly<Vec3>, b: Readonly<Vec3>): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** Follows a path over the waypoint graph toward a goal waypoint (breadth-first search). */
export class Navigator {
  private path: number[] = [];
  private goal = -1;

  constructor(private readonly waypoints: readonly Waypoint[]) {}

  get currentGoal(): number {
    return this.goal;
  }

  nearest(p: Readonly<Vec3>): number {
    let best = 0;
    let bestDist = Infinity;
    this.waypoints.forEach((wp, i) => {
      const d = flatDist(wp.pos, p);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    return best;
  }

  /** Waypoint whose distance to `target` is closest to `range`. */
  atRange(target: Readonly<Vec3>, range: number): number {
    let best = 0;
    let bestScore = Infinity;
    this.waypoints.forEach((wp, i) => {
      const score = Math.abs(flatDist(wp.pos, target) - range);
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    });
    return best;
  }

  /** Plans from the waypoint nearest to `from` to `goal` (no-op if already heading there). */
  setGoal(from: Readonly<Vec3>, goal: number): void {
    if (goal === this.goal && this.path.length > 0) return;
    this.goal = goal;
    const start = this.nearest(from);
    const prev = new Map<number, number>([[start, -1]]);
    const queue = [start];
    while (queue.length > 0) {
      const n = queue.shift() as number;
      if (n === goal) break;
      for (const m of (this.waypoints[n] as Waypoint).links) {
        if (!prev.has(m)) {
          prev.set(m, n);
          queue.push(m);
        }
      }
    }
    const path: number[] = [];
    for (let n = prev.has(goal) ? goal : start; n !== -1; n = prev.get(n) ?? -1) path.unshift(n);
    this.path = path;
  }

  /** Point to walk toward (null when the path is done). Drops waypoints once reached. */
  steer(from: Readonly<Vec3>): Readonly<Vec3> | null {
    while (this.path.length > 0) {
      const wp = this.waypoints[this.path[0] as number] as Waypoint;
      if (flatDist(wp.pos, from) > REACHED || this.path.length === 1) return wp.pos;
      this.path.shift();
    }
    return null;
  }
}
