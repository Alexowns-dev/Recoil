import type { GameConfig } from '../sim/config';
import { raycastLevel } from '../sim/raycast';
import type { Box, Vec3, Waypoint } from '../sim/types';
import type { Prng } from '../sim/prng';

/** Horizontal distance at which a waypoint counts as reached. */
const REACHED = 1.2;
/** Extra cost (m) for a waypoint the threat can see: flank routes avoid open ground. */
const EXPOSED_COST = 14;
/** m of flat distance one meter of height counts as, when finding the nearest waypoint. */
const FLOOR_WEIGHT = 3;
/** m under a waypoint at which it counts as on another floor. */
const FLOOR_GAP = 1.5;
/** Ticks under a waypoint before the path is planned again. */
const UNDER_TICKS = 45;
/** Nearest waypoints tried for one in plain sight, when a walk starts. */
const START_TRIES = 6;

function flatDist(a: Readonly<Vec3>, b: Readonly<Vec3>): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

const from = { x: 0, y: 0, z: 0 };
const dir = { x: 0, y: 0, z: 0 };

/** Which waypoints see each other, per waypoint list (with the boxes and eye height it was made for). */
const seesCache = new WeakMap<
  readonly Waypoint[],
  { boxes: readonly Box[]; eye: number; sees: Uint8Array }
>();

/**
 * Follows a path over the waypoint graph (Dijkstra). M22: each life rolls its own cost
 * per waypoint, so a bot does not always take the same (shortest) way; a threat makes
 * waypoints it can see expensive (flanks); and the graph knows which waypoints see each
 * other (eye height), for cover and search spots.
 */
export class Navigator {
  private readonly path: number[] = [];
  private goal = -1;
  /** Ticks spent right under the next waypoint. */
  private under = 0;
  private readonly n: number;
  /** n x n: 1 if waypoint i sees waypoint j at eye height. */
  private readonly sees: Uint8Array;
  private readonly mul: Float64Array;
  private readonly dist: Float64Array;
  private readonly prev: Int32Array;
  private readonly done: Uint8Array;

  constructor(
    private readonly waypoints: readonly Waypoint[],
    private readonly boxes: readonly Box[] = [],
    config?: GameConfig,
  ) {
    const n = waypoints.length;
    this.n = n;
    const eye = config?.body.eyeHeight ?? 1.6;
    // Every bot of a match asks for the same table: computed once, never written again.
    const known = seesCache.get(waypoints);
    if (known && known.boxes === boxes && known.eye === eye) {
      this.sees = known.sees;
      this.mul = new Float64Array(n).fill(1);
      this.dist = new Float64Array(n);
      this.prev = new Int32Array(n);
      this.done = new Uint8Array(n);
      return;
    }
    this.sees = new Uint8Array(n * n).fill(1);
    this.mul = new Float64Array(n).fill(1);
    this.dist = new Float64Array(n);
    this.prev = new Int32Array(n);
    this.done = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = (waypoints[i] as Waypoint).pos;
        const b = (waypoints[j] as Waypoint).pos;
        from.x = a.x;
        from.y = a.y + eye;
        from.z = a.z;
        dir.x = b.x - a.x;
        dir.y = b.y - a.y;
        dir.z = b.z - a.z;
        const len = Math.hypot(dir.x, dir.y, dir.z);
        if (len < 1e-6) continue;
        dir.x /= len;
        dir.y /= len;
        dir.z /= len;
        const v = raycastLevel(from, dir, boxes, len) ? 0 : 1;
        this.sees[i * n + j] = v;
        this.sees[j * n + i] = v;
      }
    }
    seesCache.set(waypoints, { boxes, eye, sees: this.sees });
  }

  get count(): number {
    return this.n;
  }

  get currentGoal(): number {
    return this.goal;
  }

  pos(i: number): Readonly<Vec3> {
    return (this.waypoints[i] as Waypoint).pos;
  }

  /** Share of all waypoints that waypoint `i` sees (0..1): how much of the arena it overlooks. */
  overlook(i: number): number {
    let n = 0;
    for (let j = 0; j < this.n; j++) n += this.sees[i * this.n + j] as number;
    return n / this.n;
  }

  /** Do waypoints `a` and `b` see each other (eye height)? */
  canSee(a: number, b: number): boolean {
    return this.sees[a * this.n + b] === 1;
  }

  /** New route preferences for a new life: every waypoint costs 1x to 1+`variety`x. */
  reroll(rng: Prng, variety: number): void {
    for (let i = 0; i < this.n; i++) this.mul[i] = 1 + rng.next() * variety;
    this.goal = -1;
    this.path.length = 0;
  }

  nearest(p: Readonly<Vec3>): number {
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < this.n; i++) {
      const wp = (this.waypoints[i] as Waypoint).pos;
      // Another floor is far away, even straight overhead.
      const d = flatDist(wp, p) + Math.abs(wp.y - p.y) * FLOOR_WEIGHT;
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }

  /**
   * Where a walk from `p` starts: the nearest waypoint in plain sight, not one through a wall
   * (v3 M31 playtest: bots stood in room corners, pressing against the wall toward it).
   */
  private startNode(p: Readonly<Vec3>): number {
    let after = -1;
    let first = 0;
    for (let tries = 0; tries < START_TRIES; tries++) {
      let best = -1;
      let bestDist = Infinity;
      for (let i = 0; i < this.n; i++) {
        const wp = (this.waypoints[i] as Waypoint).pos;
        const d = flatDist(wp, p) + Math.abs(wp.y - p.y) * FLOOR_WEIGHT;
        if (d > after && d < bestDist) {
          bestDist = d;
          best = i;
        }
      }
      if (best < 0) break;
      if (tries === 0) first = best;
      if (this.clearTo(p, best)) return best;
      after = bestDist;
    }
    return first;
  }

  /** Nothing in the way from `p` to waypoint `i`, at knee and head height of a body. */
  private clearTo(p: Readonly<Vec3>, i: number): boolean {
    const wp = (this.waypoints[i] as Waypoint).pos;
    dir.x = wp.x - p.x;
    dir.y = wp.y - p.y;
    dir.z = wp.z - p.z;
    const len = Math.hypot(dir.x, dir.y, dir.z);
    if (len < 1e-6) return true;
    dir.x /= len;
    dir.y /= len;
    dir.z /= len;
    from.x = p.x;
    from.y = p.y + 1;
    from.z = p.z;
    return !raycastLevel(from, dir, this.boxes, len);
  }

  /**
   * Waypoint whose distance to `target` is closest to `range`, preferring ones near
   * `from` (the bot): it takes its range on its own side instead of walking around.
   */
  atRange(target: Readonly<Vec3>, range: number, from: Readonly<Vec3>): number {
    let best = 0;
    let bestScore = Infinity;
    for (let i = 0; i < this.n; i++) {
      const wp = this.waypoints[i] as Waypoint;
      const score = Math.abs(flatDist(wp.pos, target) - range) + 0.35 * flatDist(wp.pos, from);
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    return best;
  }

  /**
   * Closest waypoint to `near` (within `maxDist` m) that waypoint `threat` cannot see:
   * cover to fall back to. -1 if there is none.
   */
  coverFrom(threat: number, near: Readonly<Vec3>, maxDist: number): number {
    let best = -1;
    let bestDist = maxDist;
    for (let i = 0; i < this.n; i++) {
      if (i === threat || this.canSee(threat, i)) continue;
      const d = flatDist(this.pos(i), near);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    }
    return best;
  }

  /**
   * A waypoint near `around` (within `radius` m) that waypoint `viewer` cannot see: where
   * a hidden opponent may be. `skip` marks spots already checked. Random among the
   * candidates via `roll` (0..1); -1 if none is left.
   */
  searchSpot(
    around: Readonly<Vec3>,
    radius: number,
    viewer: number,
    skip: Uint8Array,
    roll: number,
  ): number {
    let count = 0;
    for (let i = 0; i < this.n; i++) {
      if (skip[i] || i === viewer || this.canSee(viewer, i)) continue;
      if (flatDist(this.pos(i), around) <= radius) count++;
    }
    if (count === 0) return -1;
    let pick = Math.floor(roll * count);
    for (let i = 0; i < this.n; i++) {
      if (skip[i] || i === viewer || this.canSee(viewer, i)) continue;
      if (flatDist(this.pos(i), around) > radius) continue;
      if (pick-- === 0) return i;
    }
    return -1;
  }

  /**
   * Plans from the waypoint nearest to `start` to `goal` (no-op if already heading
   * there). With `threat` (a waypoint index) set, waypoints it sees cost extra.
   */
  setGoal(start: Readonly<Vec3>, goal: number, threat = -1): void {
    if (goal === this.goal && this.path.length > 0) return;
    this.goal = goal;
    const s = this.startNode(start);
    const { dist, prev, done, n } = this;
    dist.fill(Infinity);
    prev.fill(-1);
    done.fill(0);
    dist[s] = 0;
    for (;;) {
      let u = -1;
      let best = Infinity;
      for (let i = 0; i < n; i++) {
        if (!done[i] && (dist[i] as number) < best) {
          best = dist[i] as number;
          u = i;
        }
      }
      if (u < 0 || u === goal) break;
      done[u] = 1;
      const wu = this.waypoints[u] as Waypoint;
      this.relax(u, wu, wu.links, best, goal, threat);
      if (wu.jumps) this.relax(u, wu, wu.jumps, best, goal, threat);
    }
    this.path.length = 0;
    let at = Number.isFinite(dist[goal] as number) ? goal : s;
    while (at !== -1) {
      this.path.push(at);
      at = prev[at] as number;
    }
    this.path.reverse();
  }

  private relax(
    u: number,
    wu: Waypoint,
    next: readonly number[],
    best: number,
    goal: number,
    threat: number,
  ): void {
    const { dist, prev, done } = this;
    for (const v of next) {
      if (done[v]) continue;
      let c = flatDist(wu.pos, this.pos(v)) * (this.mul[v] as number);
      if (threat >= 0 && v !== goal && this.canSee(threat, v)) c += EXPOSED_COST;
      if (best + c < (dist[v] as number)) {
        dist[v] = best + c;
        prev[v] = u;
      }
    }
  }

  /** Point to walk toward (null when the path is done). Drops waypoints once reached. */
  steer(start: Readonly<Vec3>): Readonly<Vec3> | null {
    while (this.path.length > 0) {
      const wp = this.waypoints[this.path[0] as number] as Waypoint;
      const near = flatDist(wp.pos, start) <= REACHED;
      // Under a waypoint upstairs (knocked down, missed the pad): that is not there yet.
      if (near && start.y < wp.pos.y - FLOOR_GAP) {
        if (++this.under > UNDER_TICKS) {
          // Plan again from here at the next `setGoal`.
          this.under = 0;
          this.goal = -1;
        }
        return wp.pos;
      }
      this.under = 0;
      if (!near || this.path.length === 1) return wp.pos;
      this.path.shift();
    }
    return null;
  }

  /** The path is walked to its last waypoint (within reach). */
  arrived(start: Readonly<Vec3>): boolean {
    const last = this.path[this.path.length - 1];
    return last === undefined || flatDist(this.pos(last), start) <= REACHED * 1.5;
  }
}
