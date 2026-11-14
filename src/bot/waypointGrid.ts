import type { Vec3, Waypoint } from '../sim/types';

/** m per bucket of a big graph's waypoints (for the nearest one to a point). */
const NEAR_BUCKET = 24;
/** m of flat distance one meter of height counts as, when finding the nearest waypoint. */
export const FLOOR_WEIGHT = 3;
/** A bucket's lower bound may be off by rounding: only buckets beyond this margin are skipped. */
const BOUND_SLACK = 1e-6;

/** How far waypoint `wp` is from `p` for the nearest one: another floor is far away. */
export function floorDist(wp: Readonly<Vec3>, p: Readonly<Vec3>): number {
  return Math.hypot(wp.x - p.x, wp.z - p.z) + Math.abs(wp.y - p.y) * FLOOR_WEIGHT;
}

/**
 * A big graph's waypoints in 24 m buckets (v4 M33), shared by every bot of a match (each bot
 * had its own copy, built in the first tick: start-stutter fix 2026-11-15). Each bucket also
 * knows the box around its waypoints, so a point far above every waypoint (the sky island,
 * the glide) finds the nearest one without measuring all of them.
 */
export class WaypointGrid {
  /** Bucket key -> bucket number (key: row * 4096 + column of 24 m). */
  private readonly index = new Map<number, number>();
  private readonly lists: number[][] = [];
  /** Per bucket: min x, max x, min y, max y, min z, max z of its waypoints. */
  private readonly bounds: Float64Array;
  /** Lowest and highest waypoint, and the columns and rows that hold any. */
  private readonly minY: number;
  private readonly maxY: number;
  private readonly reachBox: [number, number, number, number];

  constructor(private readonly waypoints: readonly Waypoint[]) {
    let minY = Infinity;
    let maxY = -Infinity;
    const reach: [number, number, number, number] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < waypoints.length; i++) {
      const q = (waypoints[i] as Waypoint).pos;
      const cx = Math.floor(q.x / NEAR_BUCKET);
      const cz = Math.floor(q.z / NEAR_BUCKET);
      const k = cz * 4096 + cx;
      let g = this.index.get(k);
      if (g === undefined) {
        this.index.set(k, (g = this.lists.length));
        this.lists.push([]);
      }
      (this.lists[g] as number[]).push(i);
      minY = Math.min(minY, q.y);
      maxY = Math.max(maxY, q.y);
      reach[0] = Math.min(reach[0], cx);
      reach[1] = Math.max(reach[1], cx);
      reach[2] = Math.min(reach[2], cz);
      reach[3] = Math.max(reach[3], cz);
    }
    this.near = new Int32Array(waypoints.length);
    this.minY = minY;
    this.maxY = maxY;
    this.reachBox = reach;
    this.bounds = new Float64Array(this.lists.length * 6);
    this.lists.forEach((list, g) => {
      const at = g * 6;
      this.bounds.set([Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity], at);
      for (const i of list) {
        const q = (waypoints[i] as Waypoint).pos;
        const v = [q.x, q.y, q.z];
        for (let axis = 0; axis < 3; axis++) {
          const lo = at + axis * 2;
          this.bounds[lo] = Math.min(this.bounds[lo] as number, v[axis] as number);
          this.bounds[lo + 1] = Math.max(this.bounds[lo + 1] as number, v[axis] as number);
        }
      }
    });
  }

  /**
   * The waypoint nearest to `p`. First the 3 x 3 buckets around the point: one of them within
   * a bucket's width is the nearest of all (the others are further away on the flat). Else
   * the one a scan of all waypoints would pick (the smallest distance, the lowest index of
   * equals), measuring ring after ring of buckets around the point only while a ring could
   * still hold a nearer one (high over the island every waypoint is far: v4 M33 measured all).
   */
  nearest(p: Readonly<Vec3>): number {
    const bx = Math.floor(p.x / NEAR_BUCKET);
    const bz = Math.floor(p.z / NEAR_BUCKET);
    const found = this.found;
    found.best = 0;
    found.dist = Infinity;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const g = this.index.get((bz + dz) * 4096 + bx + dx);
        if (g === undefined) continue;
        const list = this.lists[g] as number[];
        for (let k = 0; k < list.length; k++) {
          const i = list[k] as number;
          const d = floorDist((this.waypoints[i] as Waypoint).pos, p);
          if (d < found.dist) {
            found.dist = d;
            found.best = i;
          }
        }
      }
    }
    if (found.dist <= NEAR_BUCKET) return found.best;
    // The best so far is a real candidate; from the middle out, rings again included (equal
    // distances go to the lowest index here).
    found.beyond = -1;
    this.rings(p, bx, bz);
    return found.best;
  }

  /**
   * What a scan of all waypoints would pick as the nearest one further than `beyond` (the
   * smallest distance, the lowest index of equals), or -1; its distance in `lastDist`.
   */
  nearestBeyond(p: Readonly<Vec3>, beyond: number): number {
    const found = this.found;
    found.best = -1;
    found.dist = Infinity;
    found.beyond = beyond;
    this.rings(p, Math.floor(p.x / NEAR_BUCKET), Math.floor(p.z / NEAR_BUCKET));
    return found.best;
  }

  /** Distance of what `nearestBeyond` found last. */
  get lastDist(): number {
    return this.found.dist;
  }

  /** The buckets ring after ring around bucket `bx`, `bz` while one could beat the best. */
  private rings(p: Readonly<Vec3>, bx: number, bz: number): void {
    const found = this.found;
    const height = Math.max(this.minY - p.y, 0, p.y - this.maxY) * FLOOR_WEIGHT;
    const [x0, x1, z0, z1] = this.reachBox;
    const rings = Math.max(bx - x0, x1 - bx, bz - z0, z1 - bz);
    for (let r = 0; r <= rings; r++) {
      // A bucket r rings out is more than r - 1 bucket widths away on the flat.
      if (r >= 2 && (r - 1) * NEAR_BUCKET + height - BOUND_SLACK > found.dist) break;
      for (let cz = bz - r; cz <= bz + r; cz++) {
        const step = r === 0 || cz === bz - r || cz === bz + r ? 1 : 2 * r;
        for (let cx = bx - r; cx <= bx + r; cx += step) {
          const g = this.index.get(cz * 4096 + cx);
          if (g !== undefined) this.scan(g, p);
        }
      }
    }
  }

  /** Scratch for `around`: the waypoints it found. */
  private readonly near: Int32Array;

  /**
   * The waypoints at most `reach` m from waypoint `i` on the flat (`i` too), in no
   * particular order. Returns how many; read them from `aroundFound()` until the next call.
   */
  around(i: number, reach: number): number {
    const at = (this.waypoints[i] as Waypoint).pos;
    const bx = Math.floor(at.x / NEAR_BUCKET);
    const bz = Math.floor(at.z / NEAR_BUCKET);
    // A bucket r rings out is more than r - 1 bucket widths away.
    const rings = Math.floor(reach / NEAR_BUCKET) + 1;
    let n = 0;
    for (let cz = bz - rings; cz <= bz + rings; cz++) {
      for (let cx = bx - rings; cx <= bx + rings; cx++) {
        const g = this.index.get(cz * 4096 + cx);
        if (g === undefined) continue;
        const list = this.lists[g] as number[];
        for (let k = 0; k < list.length; k++) {
          const j = list[k] as number;
          const q = (this.waypoints[j] as Waypoint).pos;
          if (Math.hypot(at.x - q.x, at.z - q.z) <= reach) this.near[n++] = j;
        }
      }
    }
    return n;
  }

  /** What `around` found last. */
  aroundFound(): Int32Array {
    return this.near;
  }

  /** Best and its distance of the search under way (fields: no boxed doubles). */
  private readonly found = { best: 0, dist: Infinity, beyond: -1 };

  /** Measures bucket `g`'s waypoints unless its box is further than the best so far. */
  private scan(g: number, p: Readonly<Vec3>): void {
    const b = this.bounds;
    const at = g * 6;
    const ox = Math.max((b[at] as number) - p.x, 0, p.x - (b[at + 1] as number));
    const oy = Math.max((b[at + 2] as number) - p.y, 0, p.y - (b[at + 3] as number));
    const oz = Math.max((b[at + 4] as number) - p.z, 0, p.z - (b[at + 5] as number));
    const found = this.found;
    if (Math.hypot(ox, oz) + oy * FLOOR_WEIGHT - BOUND_SLACK > found.dist) return;
    const list = this.lists[g] as number[];
    for (let k = 0; k < list.length; k++) {
      const i = list[k] as number;
      const d = floorDist((this.waypoints[i] as Waypoint).pos, p);
      if (d <= found.beyond) continue;
      if (d < found.dist || (d === found.dist && i < found.best)) {
        found.dist = d;
        found.best = i;
      }
    }
  }
}

const grids = new WeakMap<readonly Waypoint[], WaypointGrid>();

/** The shared grid of a waypoint list (built on first use). */
export function gridOf(waypoints: readonly Waypoint[]): WaypointGrid {
  let grid = grids.get(waypoints);
  if (!grid) grids.set(waypoints, (grid = new WaypointGrid(waypoints)));
  return grid;
}
