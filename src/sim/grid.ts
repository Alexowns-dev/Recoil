import type { Box } from './types';

/** m per cell. Rooms and corridors are this size: a body touches one to four cells. */
const CELL = 8;
/** m a box is widened by when sorted in, so float error at a cell border never loses it. */
const MARGIN = 0.01;
const MAX_CELLS_PER_AXIS = 512;

/**
 * Static boxes sorted into a flat XZ grid (y is not split: levels are far wider than tall).
 * Queries only look at the boxes of the cells they touch instead of at every box, which is
 * what lets a level grow. Boxes after `count` (movers, gates) are not in it: callers scan them.
 */
export interface BoxGrid {
  /** Boxes covered: indices 0 .. count-1 of the array it was built for. */
  readonly count: number;
  readonly cell: number;
  readonly minX: number;
  readonly minZ: number;
  readonly nx: number;
  readonly nz: number;
  /** Cell c holds items[start[c] .. start[c + 1]), box indices in ascending order. */
  readonly start: Int32Array;
  items: Int32Array;
  /**
   * Per cell: the highest box top in it (-Infinity when empty). A ray above it all the way
   * through the cell hits none of them there (start-stutter fix: sight from the sky island).
   */
  readonly top: Float64Array;
  /** Per box: the id of the last query that looked at it (a box sits in several cells). */
  readonly stamp: Int32Array;
  query: number;
}

const grids = new WeakMap<readonly Box[], BoxGrid>();

/** The grid of `boxes`, if `indexBoxes` built one. */
export function gridOf(boxes: readonly Box[]): BoxGrid | undefined {
  return grids.get(boxes);
}

/** Column / row of a coordinate, clamped into the grid. */
export function cellX(g: BoxGrid, x: number): number {
  const c = Math.floor((x - g.minX) / g.cell);
  return c < 0 ? 0 : c >= g.nx ? g.nx - 1 : c;
}

export function cellZ(g: BoxGrid, z: number): number {
  const c = Math.floor((z - g.minZ) / g.cell);
  return c < 0 ? 0 : c >= g.nz ? g.nz - 1 : c;
}

/**
 * Builds the grid for the first `count` boxes of `boxes` (once per array; they must not move
 * afterwards). Call it when a world is made, never per tick.
 */
export function indexBoxes(boxes: readonly Box[], count = boxes.length): void {
  if (grids.has(boxes) || count === 0) return;
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < count; i++) {
    const b = boxes[i] as Box;
    if (b.min.x < minX) minX = b.min.x;
    if (b.min.z < minZ) minZ = b.min.z;
    if (b.max.x > maxX) maxX = b.max.x;
    if (b.max.z > maxZ) maxZ = b.max.z;
  }
  minX -= MARGIN;
  minZ -= MARGIN;
  // One far-away box must not make millions of cells: the cells grow instead.
  const span = Math.max(maxX - minX, maxZ - minZ) + MARGIN;
  const cell = Math.max(CELL, span / MAX_CELLS_PER_AXIS);
  const nx = Math.max(1, Math.ceil((maxX + MARGIN - minX) / cell));
  const nz = Math.max(1, Math.ceil((maxZ + MARGIN - minZ) / cell));
  const grid: BoxGrid = {
    count,
    cell,
    minX,
    minZ,
    nx,
    nz,
    start: new Int32Array(nx * nz + 1),
    items: new Int32Array(0),
    top: new Float64Array(nx * nz).fill(-Infinity),
    stamp: new Int32Array(count),
    query: 0,
  };
  // Two passes: count per cell, then fill. Boxes go in by rising index, so each cell's
  // list is sorted.
  const fill = new Int32Array(nx * nz);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < count; i++) {
      const b = boxes[i] as Box;
      const x0 = cellX(grid, b.min.x - MARGIN);
      const x1 = cellX(grid, b.max.x + MARGIN);
      const z0 = cellZ(grid, b.min.z - MARGIN);
      const z1 = cellZ(grid, b.max.z + MARGIN);
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          const c = z * nx + x;
          if (pass === 0) {
            grid.start[c + 1] = (grid.start[c + 1] as number) + 1;
            if (b.max.y > (grid.top[c] as number)) grid.top[c] = b.max.y;
          } else {
            grid.items[(grid.start[c] as number) + (fill[c] as number)] = i;
            fill[c] = (fill[c] as number) + 1;
          }
        }
      }
    }
    if (pass === 0) {
      for (let c = 0; c < nx * nz; c++) {
        grid.start[c + 1] = (grid.start[c + 1] as number) + (grid.start[c] as number);
      }
      grid.items = new Int32Array(grid.start[nx * nz] as number);
    }
  }
  grids.set(boxes, grid);
}

// Scratch for `collect`: grows when a query ever needs more.
let found = new Int32Array(256);

/** The boxes `collect` found, valid until its next call. */
export function foundBoxes(): Int32Array {
  return found;
}

/**
 * The rectangle `collect` looks at. Set its fields, then call: doubles passed as loose
 * arguments to a call V8 does not inline get boxed, which is garbage every tick.
 */
export const rect = { x0: 0, z0: 0, x1: 0, z1: 0 };

/**
 * Every grid box whose cells touch `rect`, each once, by rising index (the order the
 * old loop over all boxes had). Returns how many; read them from `foundBoxes()`.
 */
export function collect(g: BoxGrid): number {
  const cx0 = cellX(g, rect.x0);
  const cx1 = cellX(g, rect.x1);
  const cz0 = cellZ(g, rect.z0);
  const cz1 = cellZ(g, rect.z1);
  const { start, items, stamp, nx } = g;
  const single = cx0 === cx1 && cz0 === cz1;
  const id = ++g.query;
  let n = 0;
  for (let z = cz0; z <= cz1; z++) {
    for (let x = cx0; x <= cx1; x++) {
      const c = z * nx + x;
      const end = start[c + 1] as number;
      for (let k = start[c] as number; k < end; k++) {
        const i = items[k] as number;
        if (!single) {
          if (stamp[i] === id) continue;
          stamp[i] = id;
        }
        if (n === found.length) {
          const bigger = new Int32Array(found.length * 2);
          bigger.set(found);
          found = bigger;
        }
        found[n++] = i;
      }
    }
  }
  if (!single) {
    // Few and nearly sorted (each cell's list is): insertion sort.
    for (let a = 1; a < n; a++) {
      const v = found[a] as number;
      let b = a - 1;
      while (b >= 0 && (found[b] as number) > v) {
        found[b + 1] = found[b] as number;
        b--;
      }
      found[b + 1] = v;
    }
  }
  return n;
}
