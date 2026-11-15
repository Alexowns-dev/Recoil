import type { GroundGrid, Waypoint } from '../../sim/types';

/** m: an end spot keeps this far from water (sea or lake), so the last circles are all land. */
const DRY = 30;
/** Waypoints within `ROOM` m an end spot needs: room to fight, not a ledge between rocks. */
const ROOM = 25;
const ROOM_COUNT = 12;
/** m: side of the squares the spots are dealt by, so a dense town counts as much as a field. */
const SQUARE = 60;
/** Share of the first circle's radius an end spot may lie from its middle. */
const REACH = 0.8;

/** Where the last circle of a Battle Royale may close, dealt by squares of the map. */
export interface EndSpots {
  /** Ground waypoints (indices into the waypoint list) per square that has any. */
  readonly squares: readonly (readonly number[])[];
  /** Ground waypoints a circle may be centred on (y near 0, linked), indices. */
  readonly ground: readonly number[];
}

const cache = new WeakMap<readonly Waypoint[], EndSpots>();

/** True when (x, z) is water or off the ground grid (cell look 0 is water, see levels/royale/kit). */
export function wet(grid: GroundGrid | undefined, x: number, z: number): boolean {
  if (!grid) return false;
  const cx = Math.floor((x + grid.half) / grid.cell);
  const cz = Math.floor((z + grid.half) / grid.cell);
  if (cx < 0 || cz < 0 || cx >= grid.count || cz >= grid.count) return true;
  return grid.cells[cz * grid.count + cx] === 0;
}

/** m to the nearest water cell, searched in rings up to `max` m (returns `max` when none). */
function dryFor(grid: GroundGrid | undefined, x: number, z: number, max: number): number {
  if (!grid) return max;
  let best = max;
  const steps = Math.ceil(max / grid.cell);
  for (let dz = -steps; dz <= steps; dz++) {
    for (let dx = -steps; dx <= steps; dx++) {
      const d = Math.hypot(dx, dz) * grid.cell;
      if (d >= best) continue;
      if (wet(grid, x + dx * grid.cell, z + dz * grid.cell)) best = d;
    }
  }
  return best;
}

/** Waypoints reachable from `from` over walks and jumps. */
function reachable(waypoints: readonly Waypoint[], from: number): Uint8Array {
  const seen = new Uint8Array(waypoints.length);
  const stack = [from];
  seen[from] = 1;
  while (stack.length > 0) {
    const w = waypoints[stack.pop() as number] as Waypoint;
    for (const list of [w.links, w.jumps ?? []]) {
      for (const n of list) {
        if (seen[n]) continue;
        seen[n] = 1;
        stack.push(n);
      }
    }
  }
  return seen;
}

/**
 * The spots of a map a Battle Royale's last circle may close on (worked out once per waypoint
 * list): ground waypoints at least `DRY` m from water, with room around them, that every
 * fighter can walk to, within `REACH` of the first circle (`middle`, `radius`).
 */
export function endSpots(
  waypoints: readonly Waypoint[],
  grid: GroundGrid | undefined,
  middle: { x: number; z: number },
  radius: number,
): EndSpots {
  const known = cache.get(waypoints);
  if (known) return known;
  const ground: number[] = [];
  waypoints.forEach((w, i) => {
    if (w.pos.y < 0.5 && w.links.length >= 3) ground.push(i);
  });
  // The biggest piece of the graph (the island, not a roof nobody gets onto).
  let main: Uint8Array = new Uint8Array(waypoints.length);
  let mainCount = 0;
  const done = new Uint8Array(waypoints.length);
  for (const i of ground) {
    if (done[i]) continue;
    const seen = reachable(waypoints, i);
    let n = 0;
    for (let k = 0; k < seen.length; k++) {
      if (seen[k]) {
        done[k] = 1;
        n++;
      }
    }
    if (n > mainCount) {
      main = seen;
      mainCount = n;
    }
  }
  const onMain = ground.filter((i) => main[i]);
  const bySquare = new Map<number, number[]>();
  for (const i of onMain) {
    const p = (waypoints[i] as Waypoint).pos;
    if (Math.hypot(p.x - middle.x, p.z - middle.z) > radius * REACH) continue;
    if (dryFor(grid, p.x, p.z, DRY) < DRY) continue;
    let near = 0;
    for (const j of onMain) {
      const q = (waypoints[j] as Waypoint).pos;
      if (Math.abs(q.x - p.x) < ROOM && Math.abs(q.z - p.z) < ROOM) {
        if (Math.hypot(q.x - p.x, q.z - p.z) < ROOM) near++;
      }
    }
    if (near < ROOM_COUNT) continue;
    const key = Math.floor(p.x / SQUARE) * 1000 + Math.floor(p.z / SQUARE);
    const list = bySquare.get(key);
    if (list) list.push(i);
    else bySquare.set(key, [i]);
  }
  // Squares in a fixed order (by key), so the same seed always picks the same spot.
  const squares = [...bySquare.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1]);
  const spots: EndSpots = { squares, ground: onMain };
  cache.set(waypoints, spots);
  return spots;
}
