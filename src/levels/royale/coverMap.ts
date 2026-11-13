import type { Box, Vec3 } from '../../sim/types';

/** What counts as cover: at least this high and this wide (hides a crouching body). */
export const COVER_H = 1.0;
export const COVER_W = 0.9;
/** m a body bumps into below (higher boxes are floors upstairs, balconies, crowns). */
const BUMP_H = 2.2;
const BUCKET = 8;

/** Rectangles or points sorted into 8 m buckets on the map. */
class Buckets<T> {
  private readonly cells = new Map<number, T[]>();

  put(item: T, x0: number, z0: number, x1: number, z1: number): void {
    for (let z = Math.floor(z0 / BUCKET); z <= Math.floor(z1 / BUCKET); z++) {
      for (let x = Math.floor(x0 / BUCKET); x <= Math.floor(x1 / BUCKET); x++) {
        const k = z * 4096 + x;
        const list = this.cells.get(k);
        if (list) list.push(item);
        else this.cells.set(k, [item]);
      }
    }
  }

  /** Calls `f` for the items in the buckets the rectangle grown by `r` touches; stops on true. */
  some(x0: number, z0: number, x1: number, z1: number, r: number, f: (t: T) => boolean): boolean {
    for (let z = Math.floor((z0 - r) / BUCKET); z <= Math.floor((z1 + r) / BUCKET); z++) {
      for (let x = Math.floor((x0 - r) / BUCKET); x <= Math.floor((x1 + r) / BUCKET); x++) {
        for (const t of this.cells.get(z * 4096 + x) ?? []) if (f(t)) return true;
      }
    }
    return false;
  }
}

/** m between a rectangle and a box, on the map. */
function gap(x0: number, z0: number, x1: number, z1: number, b: Box): number {
  const ex = Math.max(b.min.x - x1, 0, x0 - b.max.x);
  const ez = Math.max(b.min.z - z1, 0, z0 - b.max.z);
  return Math.hypot(ex, ez);
}

/** Boxes that hide a crouching body. */
export class CoverIndex {
  private readonly b = new Buckets<Box>();

  add(box: Box): void {
    if (box.material === 'floor' || box.min.y > 0.6 || box.max.y < COVER_H) return;
    if (Math.max(box.max.x - box.min.x, box.max.z - box.min.z) < COVER_W) return;
    this.b.put(box, box.min.x, box.min.z, box.max.x, box.max.z);
  }

  /** Cover stands within `r` m of the point. */
  near(x: number, z: number, r: number): boolean {
    return this.b.some(x, z, x, z, r, (box) => gap(x, z, x, z, box) < r);
  }
}

/** Everything built that stands on the ground or hangs over it (not the ground itself). */
export class BuiltIndex {
  private readonly b = new Buckets<Box>();

  add(box: Box): void {
    if (box.material === 'floor' && box.max.y <= 0) return;
    this.b.put(box, box.min.x, box.min.z, box.max.x, box.max.z);
  }

  /** Something a body bumps into stands within `r` m of the rectangle. */
  bumps(x0: number, z0: number, x1: number, z1: number, r: number): boolean {
    return this.b.some(
      x0,
      z0,
      x1,
      z1,
      r,
      (box) => box.min.y < BUMP_H && gap(x0, z0, x1, z1, box) < r,
    );
  }

  /** Something hangs over the rectangle (indoors, under a roof or a crown). */
  roofed(x0: number, z0: number, x1: number, z1: number): boolean {
    return this.b.some(
      x0,
      z0,
      x1,
      z1,
      0,
      (box) =>
        box.min.y >= BUMP_H &&
        box.min.y < 16 &&
        box.min.x < x1 &&
        box.max.x > x0 &&
        box.min.z < z1 &&
        box.max.z > z0,
    );
  }
}

/** Points (loot spots, bot nodes) on or near the ground. */
export class PointIndex {
  private readonly b = new Buckets<Vec3>();

  constructor(points: readonly Vec3[]) {
    for (const p of points) if (p.y <= 3) this.b.put(p, p.x, p.z, p.x, p.z);
  }

  /** Calls `f` for every point in the buckets within `r` m of (x, z). */
  each(x: number, z: number, r: number, f: (p: Vec3) => void): void {
    this.b.some(x, z, x, z, r, (p) => {
      f(p);
      return false;
    });
  }

  /** A point stands within `r` m of the rectangle. */
  near(x0: number, z0: number, x1: number, z1: number, r: number): boolean {
    return this.b.some(x0, z0, x1, z1, r, (p) => {
      const ex = Math.max(x0 - p.x, 0, p.x - x1);
      const ez = Math.max(z0 - p.z, 0, p.z - z1);
      return ex * ex + ez * ez < r * r;
    });
  }
}

/** Straight walks between bot nodes that may have to stay open (numbered as added). */
export class SegmentIndex {
  private readonly b = new Buckets<readonly [number, number, number, number, number]>();
  private n = 0;

  add(ax: number, az: number, bx: number, bz: number): void {
    const s = [ax, az, bx, bz, this.n++] as const;
    this.b.put(s, Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz));
  }

  /** A walk that `counts` crosses the rectangle grown by `r` m (Liang-Barsky clipping). */
  crosses(
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    r: number,
    counts: (walk: number) => boolean,
  ): boolean {
    const ax0 = x0 - r;
    const az0 = z0 - r;
    const ax1 = x1 + r;
    const az1 = z1 + r;
    return this.b.some(x0, z0, x1, z1, r, ([px, pz, qx, qz, id]) => {
      const dx = qx - px;
      const dz = qz - pz;
      let t0 = 0;
      let t1 = 1;
      for (const [p, q] of [
        [-dx, px - ax0],
        [dx, ax1 - px],
        [-dz, pz - az0],
        [dz, az1 - pz],
      ] as const) {
        if (p === 0) {
          if (q < 0) return false;
          continue;
        }
        const t = q / p;
        if (p < 0) t0 = Math.max(t0, t);
        else t1 = Math.min(t1, t);
        if (t0 > t1) return false;
      }
      return counts(id);
    });
  }
}
