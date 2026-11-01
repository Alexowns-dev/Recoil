import type { Box, SpawnPoint, Vec3, Waypoint } from '../sim/types';

/** m: wall height of a spawn cover (over a standing head, under a 1-charge jump). */
const HEIGHT = 2.6;
const THICK = 0.5;
/** rad the spawn view is turned from the arena, toward one end of the wall. */
const VIEW_TURN = (45 * Math.PI) / 180;

function wall(x0: number, z0: number, x1: number, z1: number, y: number): Box {
  return {
    min: { x: Math.min(x0, x1), y, z: Math.min(z0, z1) },
    max: { x: Math.max(x0, x1), y: y + HEIGHT, z: Math.max(z0, z1) },
    material: 'wall',
  };
}

/**
 * A spawn shelter (v2 M22): a wide wall between a spawn at the arena's edge and the
 * arena, so the spawn cannot be seen or pre-aimed from the arena; it is open to the sides
 * and the back. `(dx, dz)` is the axis toward the arena (one of +-x, +-z). The spawn looks
 * at the arena past the wall's end on `side` (along -1 or +1 times (-dz, dx); by default
 * the end toward the arena's middle).
 */
export function spawnShelter(
  x: number,
  z: number,
  dx: number,
  dz: number,
  y = 0,
  side?: -1 | 1,
): { spawn: SpawnPoint; boxes: Box[]; exits: Vec3[][] } {
  const half = 3.2; // half width of the wall
  const front = 2.6; // m from the spawn to the wall (room to look around)
  // Perpendicular axis.
  const px = -dz;
  const pz = dx;
  const fx = x + dx * front;
  const fz = z + dz * front;
  const boxes = [
    wall(
      fx - px * half - dx * THICK * 0.5,
      fz - pz * half - dz * THICK * 0.5,
      fx + px * half + dx * THICK * 0.5,
      fz + pz * half + dz * THICK * 0.5,
      y,
    ),
  ];
  // Bot ways out: behind the spawn, sideways past an end of the wall, then forward.
  const at = (p: number, d: number): Vec3 => ({
    x: x + px * p + dx * d,
    y,
    z: z + pz * p + dz * d,
  });
  const exits = [-1, 1].map((end) => [
    at(0, -0.5),
    at(end * (half + 0.9), -0.5),
    at(end * (half + 0.9), front + 0.9),
  ]);
  // The view turned from the arena so it passes one end of the wall (which spans about
  // +-53 deg): the arena is in the right half of the screen.
  // Yaw 0 looks toward -z; facing (lx, lz) means yaw = atan2(-lx, -lz).
  // By default toward the arena's middle (the origin), so it never looks into the void.
  const turn = side ?? (px * -x + pz * -z > 0 ? 1 : -1);
  const lx = dx * Math.cos(VIEW_TURN) + turn * px * Math.sin(VIEW_TURN);
  const lz = dz * Math.cos(VIEW_TURN) + turn * pz * Math.sin(VIEW_TURN);
  return { spawn: { pos: { x, y, z }, yaw: Math.atan2(-lx, -lz) }, boxes, exits };
}

/**
 * Several shelters: their spawns, all their walls, and the level's bot waypoints with a
 * way out of each shelter added (behind the spawn, past both ends of the wall, then linked to the
 * nearest given waypoint on the same height).
 */
export function shelters(
  list: readonly [number, number, number, number, number?, (-1 | 1)?][],
  base: readonly Waypoint[] = [],
): { spawns: SpawnPoint[]; boxes: Box[]; waypoints: Waypoint[] } {
  const spawns: SpawnPoint[] = [];
  const boxes: Box[] = [];
  const waypoints: { pos: Vec3; links: number[] }[] = base.map((w) => ({
    pos: w.pos,
    links: [...w.links],
  }));
  const add = (pos: Vec3): number => waypoints.push({ pos, links: [] }) - 1;
  const link = (a: number, b: number): void => {
    waypoints[a]?.links.push(b);
    waypoints[b]?.links.push(a);
  };
  const nearestBase = (p: Vec3): number => {
    let best = -1;
    let bestDist = Infinity;
    base.forEach((w, i) => {
      const d = Math.hypot(w.pos.x - p.x, w.pos.z - p.z);
      if (Math.abs(w.pos.y - p.y) < 0.5 && d < bestDist) {
        best = i;
        bestDist = d;
      }
    });
    return best;
  };
  for (const [x, z, dx, dz, y, side] of list) {
    const s = spawnShelter(x, z, dx, dz, y, side);
    spawns.push(s.spawn);
    boxes.push(...s.boxes);
    if (base.length === 0) continue;
    const inside = add(s.exits[0]?.[0] as Vec3);
    // A shelter in a corner (`side` given) only has the way out on that side.
    const exits = side === undefined ? s.exits : [s.exits[side < 0 ? 0 : 1] as Vec3[]];
    for (const [, corner, front] of exits) {
      const c = add(corner as Vec3);
      const f = add(front as Vec3);
      link(inside, c);
      link(c, f);
      const near = nearestBase(front as Vec3);
      if (near >= 0) link(f, near);
    }
  }
  return { spawns, boxes, waypoints };
}
