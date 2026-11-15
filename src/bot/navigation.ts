import type { GameConfig } from '../sim/config';
import { raycastLevel } from '../sim/raycast';
import type { Box, Vec3, Waypoint } from '../sim/types';
import type { Prng } from '../sim/prng';
import { floorDist, gridOf, type WaypointGrid } from './waypointGrid';

/** Horizontal distance at which a waypoint counts as reached. */
const REACHED = 1.2;
/** A circle to stay in (x, z, radius in m; Battle Royale: the zone). */
export interface KeepCircle {
  x: number;
  z: number;
  r: number;
}

/** Share of a keep circle's radius cover must lie within (not right on the zone's edge). */
const KEEP_INSIDE = 0.85;

/** `p` lies well inside `keep`. */
export function inside(p: Readonly<Vec3>, keep: Readonly<KeepCircle>): boolean {
  return Math.hypot(p.x - keep.x, p.z - keep.z) <= keep.r * KEEP_INSIDE;
}

/** Cost factor on a waypoint a Battle Royale bot got stuck at (bots-endgame). */
const AVOID_COST = 25;
/** Extra cost (m) for a waypoint the threat can see: flank routes avoid open ground. */
const EXPOSED_COST = 14;
/** m under a waypoint at which it counts as on another floor. */
const FLOOR_GAP = 1.5;
/** Ticks under a waypoint before the path is planned again. */
const UNDER_TICKS = 45;
/** Nearest waypoints tried for one in plain sight, when a walk starts. */
const START_TRIES = 6;

/**
 * Waypoints above which a graph is "big" (v4 M33, the island has about 2000): sight between
 * two waypoints is cast when first asked instead of all pairs up front, and paths are
 * planned with a heap. Arenas stay below it and work exactly as before.
 */
const BIG_GRAPH = 512;
/** m around a waypoint that count for its overlook on a big graph. */
const OVERLOOK_REACH = 60;

function flatDist(a: Readonly<Vec3>, b: Readonly<Vec3>): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

const from = { x: 0, y: 0, z: 0 };
const dir = { x: 0, y: 0, z: 0 };

/**
 * Which waypoints see each other, per waypoint list (with the boxes and eye height it was made
 * for); on a big graph also each waypoint's overlook once asked (NaN until then).
 */
const seesCache = new WeakMap<
  readonly Waypoint[],
  { boxes: readonly Box[]; eye: number; sees: Uint8Array; overlook: Float64Array }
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
  /** Scratch: each waypoint's distance from where a walk starts. */
  private readonly span: Float64Array;
  /** Big graph: each waypoint's overlook once known (shared by the bots of a match). */
  private readonly overlooks: Float64Array;
  /** Big graph: `sees` holds 0 unknown, 1 hidden, 2 visible, filled on demand. */
  private readonly lazy: boolean;
  private readonly eye: number;
  /** Big graph: waypoint buckets for the nearest one (shared by the bots of a match). */
  private readonly grid: WaypointGrid | null = null;
  private heapKey = new Float64Array(0);
  private heapNode = new Int32Array(0);

  constructor(
    private readonly waypoints: readonly Waypoint[],
    private readonly boxes: readonly Box[] = [],
    config?: GameConfig,
  ) {
    const n = waypoints.length;
    this.n = n;
    const eye = config?.body.eyeHeight ?? 1.6;
    this.eye = eye;
    this.lazy = n > BIG_GRAPH;
    if (this.lazy) this.grid = gridOf(waypoints);
    this.mul = new Float64Array(n).fill(1);
    this.dist = new Float64Array(n);
    this.prev = new Int32Array(n);
    this.done = new Uint8Array(n);
    this.span = new Float64Array(this.lazy ? 0 : n);
    // Every bot of a match asks for the same table: computed once, never written again.
    const known = seesCache.get(waypoints);
    if (known && known.boxes === boxes && known.eye === eye) {
      this.sees = known.sees;
      this.overlooks = known.overlook;
      return;
    }
    this.sees = new Uint8Array(n * n).fill(this.lazy ? 0 : 1);
    this.overlooks = new Float64Array(this.lazy ? n : 0).fill(NaN);
    for (let i = 0; i < (this.lazy ? 0 : n); i++) {
      for (let j = i + 1; j < n; j++) {
        const v = this.sight(i, j) ? 1 : 0;
        this.sees[i * n + j] = v;
        this.sees[j * n + i] = v;
      }
    }
    seesCache.set(waypoints, { boxes, eye, sees: this.sees, overlook: this.overlooks });
  }

  /** Nothing stands between the eyes of a body at waypoint `i` and the foot of waypoint `j`. */
  private sight(i: number, j: number): boolean {
    const a = (this.waypoints[i] as Waypoint).pos;
    const b = (this.waypoints[j] as Waypoint).pos;
    from.x = a.x;
    from.y = a.y + this.eye;
    from.z = a.z;
    dir.x = b.x - a.x;
    dir.y = b.y - a.y;
    dir.z = b.z - a.z;
    const len = Math.hypot(dir.x, dir.y, dir.z);
    if (len < 1e-6) return true;
    dir.x /= len;
    dir.y /= len;
    dir.z /= len;
    return !raycastLevel(from, dir, this.boxes, len);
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
    if (this.lazy) {
      // On a big map: of the waypoints around it (nobody overlooks an island). The same for
      // every bot and every time: worked out once (sight is cast the same whoever asks).
      const known = this.overlooks[i] as number;
      if (!Number.isNaN(known)) return known;
      const grid = this.grid as WaypointGrid;
      const near = grid.around(i, OVERLOOK_REACH);
      const found = grid.aroundFound();
      for (let k = 0; k < near; k++) if (this.canSee(i, found[k] as number)) n++;
      const share = near > 0 ? n / near : 0;
      this.overlooks[i] = share;
      return share;
    }
    for (let j = 0; j < this.n; j++) n += this.sees[i * this.n + j] as number;
    return n / this.n;
  }

  /**
   * Big graph: works out the overlook of waypoints `from` .. `from + count - 1` ahead, while
   * nothing else runs (start-stutter fix: every bot asking for a dozen at once made the first
   * tick of a Battle Royale take 50-80 ms). Returns the next one to do, `count` once all are
   * done. The answers are the same whenever they are worked out. Small graphs know all.
   */
  prepareOverlooks(from: number, count: number): number {
    if (!this.lazy) return this.n;
    const end = Math.min(this.n, from + count);
    for (let i = from; i < end; i++) this.overlook(i);
    return end;
  }

  /** Big graph: all sight from waypoint `i` ahead (what a bot looking around there asks). */
  prepareSight(i: number): void {
    if (!this.lazy) return;
    for (let j = 0; j < this.n; j++) this.canSee(i, j);
  }

  /** Do waypoints `a` and `b` see each other (eye height)? */
  canSee(a: number, b: number): boolean {
    const k = a * this.n + b;
    if (!this.lazy) return this.sees[k] === 1;
    let v = this.sees[k] as number;
    if (v === 0) {
      // The pair is cast in the same order whoever asks: every bot gets the same answer.
      v = a === b || (a < b ? this.sight(a, b) : this.sight(b, a)) ? 2 : 1;
      this.sees[k] = v;
      this.sees[b * this.n + a] = v;
    }
    return v === 2;
  }

  /** New route preferences for a new life: every waypoint costs 1x to 1+`variety`x. */
  reroll(rng: Prng, variety: number): void {
    for (let i = 0; i < this.n; i++) this.mul[i] = 1 + rng.next() * variety;
    this.goal = -1;
    this.path.length = 0;
  }

  /** Waypoint `i` costs much more from now on (stuck there); the next `setGoal` plans anew. */
  avoid(i: number): void {
    if (i < 0 || i >= this.n) return;
    this.mul[i] = (this.mul[i] as number) * AVOID_COST;
    this.goal = -1;
    this.path.length = 0;
  }

  /** The next `setGoal` plans anew from where it is (an old way may be wrong now). */
  replan(): void {
    this.goal = -1;
    this.path.length = 0;
  }

  /** The waypoint it walks to next (-1: none). */
  get next(): number {
    return this.path[0] ?? -1;
  }

  nearest(p: Readonly<Vec3>): number {
    if (this.grid) return this.grid.nearest(p);
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < this.n; i++) {
      const wp = (this.waypoints[i] as Waypoint).pos;
      // Another floor is far away, even straight overhead.
      const d = floorDist(wp, p);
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
    const grid = this.grid;
    // Small graph: each distance measured once, not once per try. A big one asks its grid.
    const span = this.span;
    if (!grid) {
      for (let i = 0; i < this.n; i++) span[i] = floorDist((this.waypoints[i] as Waypoint).pos, p);
    }
    for (let tries = 0; tries < START_TRIES; tries++) {
      let best = -1;
      let bestDist = Infinity;
      if (grid) {
        best = grid.nearestBeyond(p, after);
        bestDist = grid.lastDist;
      } else {
        for (let i = 0; i < this.n; i++) {
          const d = span[i] as number;
          if (d > after && d < bestDist) {
            bestDist = d;
            best = i;
          }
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
  coverFrom(
    threat: number,
    near: Readonly<Vec3>,
    maxDist: number,
    /** Only cover inside this circle (Battle Royale: the zone). */
    keep: Readonly<KeepCircle> | null = null,
  ): number {
    let best = -1;
    let bestDist = maxDist;
    for (let i = 0; i < this.n; i++) {
      if (i === threat) continue;
      // Distance first (cheap), sight second: the same pick, far fewer sight checks.
      const d = flatDist(this.pos(i), near);
      if (d >= bestDist) continue;
      if (keep && !inside(this.pos(i), keep)) continue;
      if (this.canSee(threat, i)) continue;
      bestDist = d;
      best = i;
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
      if (skip[i] || i === viewer || flatDist(this.pos(i), around) > radius) continue;
      if (!this.canSee(viewer, i)) count++;
    }
    if (count === 0) return -1;
    let pick = Math.floor(roll * count);
    for (let i = 0; i < this.n; i++) {
      if (skip[i] || i === viewer || flatDist(this.pos(i), around) > radius) continue;
      if (this.canSee(viewer, i)) continue;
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
    if (this.lazy) this.planBig(s, goal, threat);
    for (; !this.lazy;) {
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

  /** Dijkstra with a binary heap (stale entries skipped), for big graphs. */
  private planBig(s: number, goal: number, threat: number): void {
    const { dist, done } = this;
    let size = 0;
    const push = (key: number, node: number): void => {
      if (size === this.heapKey.length) {
        const cap = Math.max(1024, size * 2);
        const keys = new Float64Array(cap);
        const nodes = new Int32Array(cap);
        keys.set(this.heapKey);
        nodes.set(this.heapNode);
        this.heapKey = keys;
        this.heapNode = nodes;
      }
      const hk = this.heapKey;
      const hn = this.heapNode;
      let i = size++;
      while (i > 0) {
        const parent = (i - 1) >> 1;
        if ((hk[parent] as number) <= key) break;
        hk[i] = hk[parent] as number;
        hn[i] = hn[parent] as number;
        i = parent;
      }
      hk[i] = key;
      hn[i] = node;
    };
    const pop = (): number => {
      const hk = this.heapKey;
      const hn = this.heapNode;
      const top = hn[0] as number;
      const key = hk[--size] as number;
      const node = hn[size] as number;
      let i = 0;
      for (;;) {
        let child = 2 * i + 1;
        if (child >= size) break;
        if (child + 1 < size && (hk[child + 1] as number) < (hk[child] as number)) child++;
        if ((hk[child] as number) >= key) break;
        hk[i] = hk[child] as number;
        hn[i] = hn[child] as number;
        i = child;
      }
      hk[i] = key;
      hn[i] = node;
      return top;
    };
    push(0, s);
    while (size > 0) {
      const u = pop();
      if (done[u]) continue;
      if (u === goal) break;
      done[u] = 1;
      const best = dist[u] as number;
      const wu = this.waypoints[u] as Waypoint;
      for (const list of [wu.links, wu.jumps]) {
        if (!list) continue;
        for (const v of list) {
          if (done[v]) continue;
          let c = flatDist(wu.pos, this.pos(v)) * (this.mul[v] as number);
          if (threat >= 0 && v !== goal && this.canSee(threat, v)) c += EXPOSED_COST;
          if (best + c < (dist[v] as number)) {
            dist[v] = best + c;
            this.prev[v] = u;
            push(best + c, v);
          }
        }
      }
    }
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
