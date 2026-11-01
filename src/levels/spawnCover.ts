import type { Box, SpawnPoint, Vec3, Waypoint } from '../sim/types';

/** m: wall height of a spawn cover (over a standing head, under a 1-charge jump). */
const HEIGHT = 2.6;
const THICK = 0.5;

function wall(x0: number, z0: number, x1: number, z1: number, y: number): Box {
  return {
    min: { x: Math.min(x0, x1), y, z: Math.min(z0, z1) },
    max: { x: Math.max(x0, x1), y: y + HEIGHT, z: Math.max(z0, z1) },
    material: 'wall',
  };
}

/**
 * A spawn shelter (M22): a U of walls around a spawn at the arena's edge, open to the
 * back (the edge), so the spawn cannot be seen or pre-aimed from the arena. `(dx, dz)` is
 * the axis toward the arena (one of +-x, +-z). The spawn faces into the arena.
 */
export function spawnShelter(
  x: number,
  z: number,
  dx: number,
  dz: number,
  y = 0,
): { spawn: SpawnPoint; boxes: Box[]; exits: Vec3[][] } {
  const half = 2.2; // half width of the front wall
  const front = 1.6; // m from the spawn to the front wall
  const wing = 1.0; // m the side wings run back from the front wall (a side step leaves)
  // Perpendicular axis.
  const px = -dz;
  const pz = dx;
  const fx = x + dx * front;
  const fz = z + dz * front;
  const boxes = [
    // Front wall across the axis.
    wall(
      fx - px * half - dx * THICK * 0.5,
      fz - pz * half - dz * THICK * 0.5,
      fx + px * half + dx * THICK * 0.5,
      fz + pz * half + dz * THICK * 0.5,
      y,
    ),
  ];
  for (const side of [-1, 1]) {
    const sx = fx + px * side * (half - THICK * 0.5);
    const sz = fz + pz * side * (half - THICK * 0.5);
    boxes.push(
      wall(
        sx - px * THICK * 0.5,
        sz - pz * THICK * 0.5,
        sx + px * THICK * 0.5 - dx * wing,
        sz + pz * THICK * 0.5 - dz * wing,
        y,
      ),
    );
  }
  // Bot ways out: behind the spawn, around a wing's end, then past the front wall.
  const at = (p: number, d: number): Vec3 => ({
    x: x + px * p + dx * d,
    y,
    z: z + pz * p + dz * d,
  });
  const exits = [-1, 1].map((side) => [at(0, -0.5), at(side * 3.2, -0.5), at(side * 3.2, 2.6)]);
  // Yaw 0 looks toward -z; facing (dx, dz) means yaw = atan2(-dx, -dz).
  return { spawn: { pos: { x, y, z }, yaw: Math.atan2(-dx, -dz) }, boxes, exits };
}

/**
 * Several shelters: their spawns, all their walls, and the level's bot waypoints with a
 * way out of each shelter added (behind the spawn, around both wings, then linked to the
 * nearest given waypoint on the same height).
 */
export function shelters(
  list: readonly [number, number, number, number, number?][],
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
  for (const [x, z, dx, dz, y] of list) {
    const s = spawnShelter(x, z, dx, dz, y);
    spawns.push(s.spawn);
    boxes.push(...s.boxes);
    if (base.length === 0) continue;
    const inside = add(s.exits[0]?.[0] as Vec3);
    for (const [, corner, front] of s.exits) {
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
