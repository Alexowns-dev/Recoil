import { fitsAt } from '../sim/collision';
import { indexBoxes } from '../sim/grid';
import type { BodyConfig } from '../sim/config';
import type { Box, LevelDef, Vec3 } from '../sim/types';

function overlaps(a: Box, minA: Vec3, maxA: Vec3): boolean {
  return (
    minA.x < a.max.x &&
    maxA.x > a.min.x &&
    minA.y < a.max.y &&
    maxA.y > a.min.y &&
    minA.z < a.max.z &&
    maxA.z > a.min.z
  );
}

/** True if a body with feet at `p` stands on some box top (within 1 cm). */
/** m a bot waypoint must be inside the surface it stands on (v2 M22). */
const WAYPOINT_MARGIN = 0.5;

/** m per bucket of the box index below. */
const BUCKET = 8;
const tops = new WeakMap<readonly Box[], Map<number, Box[]>>();

/** The level's boxes by 8 m bucket (a big map has thousands: no scan of all per point). */
function bucketsOf(boxes: readonly Box[]): Map<number, Box[]> {
  let map = tops.get(boxes);
  if (map) return map;
  map = new Map();
  for (const b of boxes) {
    for (let z = Math.floor(b.min.z / BUCKET); z <= Math.floor(b.max.z / BUCKET); z++) {
      for (let x = Math.floor(b.min.x / BUCKET); x <= Math.floor(b.max.x / BUCKET); x++) {
        const k = z * 65536 + x;
        const list = map.get(k);
        if (list) list.push(b);
        else map.set(k, [b]);
      }
    }
  }
  tops.set(boxes, map);
  return map;
}

function standsOnGround(level: LevelDef, p: Vec3, half: number): boolean {
  const map = bucketsOf(level.boxes);
  const reach = Math.abs(half);
  for (let z = Math.floor((p.z - reach) / BUCKET); z <= Math.floor((p.z + reach) / BUCKET); z++) {
    for (let x = Math.floor((p.x - reach) / BUCKET); x <= Math.floor((p.x + reach) / BUCKET); x++) {
      const list = map.get(z * 65536 + x);
      if (!list) continue;
      for (const b of list) {
        if (
          p.y - b.max.y >= -1e-6 &&
          p.y - b.max.y <= 0.01 &&
          p.x + half > b.min.x &&
          p.x - half < b.max.x &&
          p.z + half > b.min.z &&
          p.z - half < b.max.z
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * The ground reaches `WAYPOINT_MARGIN` m around `p` on its height: the four corners of that
 * square rest on box tops. The tops may belong to different boxes (v4 M33: the island's
 * ground is laid in strips, and a seam between two strips is no edge).
 */
function insideSurface(level: LevelDef, p: Vec3): boolean {
  for (const dx of [-WAYPOINT_MARGIN, WAYPOINT_MARGIN]) {
    for (const dz of [-WAYPOINT_MARGIN, WAYPOINT_MARGIN]) {
      if (!standsOnGround(level, { x: p.x + dx, y: p.y, z: p.z + dz }, 1e-3)) return false;
    }
  }
  return true;
}

/** Returns a list of problems; an empty list means the level is valid. */
export function validateLevel(level: LevelDef, body: BodyConfig): string[] {
  const errors: string[] = [];

  level.boxes.forEach((b, i) => {
    if (!(b.min.x < b.max.x && b.min.y < b.max.y && b.min.z < b.max.z)) {
      errors.push(`box ${i}: min must be smaller than max on every axis`);
    }
    const values = [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z];
    if (!values.every(Number.isFinite)) errors.push(`box ${i}: non-finite coordinate`);
  });

  const half = body.width / 2;
  const s = level.spawn;
  const bodyMin = { x: s.x - half, y: s.y, z: s.z - half };
  const bodyMax = { x: s.x + half, y: s.y + body.height, z: s.z + half };
  level.boxes.forEach((b, i) => {
    if (overlaps(b, bodyMin, bodyMax)) errors.push(`spawn intersects box ${i}`);
  });

  if (s.y <= level.killY) errors.push('spawn is below killY');
  if (!standsOnGround(level, s, half)) errors.push('spawn does not stand on ground');

  level.dummies.forEach((d, di) => {
    const min = { x: d.x - half, y: d.y, z: d.z - half };
    const max = { x: d.x + half, y: d.y + body.height, z: d.z + half };
    level.boxes.forEach((b, i) => {
      if (overlaps(b, min, max)) errors.push(`dummy ${di} intersects box ${i}`);
    });
    if (!standsOnGround(level, d, half)) errors.push(`dummy ${di} does not stand on ground`);
  });

  const course = level.course;
  if (course) {
    const n = course.checkpoints.length;
    if (n < 8 || n > 12) errors.push(`course has ${n} checkpoints, SPEC 6.2 wants 8 to 12`);
    course.checkpoints.forEach((cp, i) => {
      if (!(cp.min.x < cp.max.x && cp.min.y < cp.max.y && cp.min.z < cp.max.z)) {
        errors.push(`checkpoint ${i}: min must be smaller than max`);
      }
      if (!standsOnGround(level, cp.respawn, half)) {
        errors.push(`checkpoint ${i}: respawn does not stand on ground`);
      }
    });
    const { gold, silver, bronze } = course.medals;
    if (!(gold < silver && silver < bronze))
      errors.push('medal times must rise gold < silver < bronze');
  }

  if (level.duel) errors.push(...validateDuel(level, body));

  return errors;
}

/** Duel levels: spawns and waypoints on ground, links walkable both ways for a body. */
function validateDuel(level: LevelDef, body: BodyConfig): string[] {
  const errors: string[] = [];
  const duel = level.duel;
  if (!duel) return errors;
  const half = body.width / 2;
  const extents = { halfWidth: half, height: body.height };
  indexBoxes(level.boxes);
  if (duel.spawns.length < 2) errors.push('duel needs at least 2 spawns');
  duel.spawns.forEach((sp, i) => {
    if (!standsOnGround(level, sp.pos, half))
      errors.push(`duel spawn ${i} does not stand on ground`);
    if (!fitsAt(sp.pos, level.boxes, extents)) errors.push(`duel spawn ${i} intersects geometry`);
  });
  duel.waypoints.forEach((wp, i) => {
    // Bots refuse to step toward an edge: a waypoint must be well inside a surface.
    if (!insideSurface(level, wp.pos)) {
      errors.push(`waypoint ${i} is not ${WAYPOINT_MARGIN} m inside a surface`);
    }
    for (const j of wp.jumps ?? []) {
      if (!duel.waypoints[j]) errors.push(`waypoint ${i} jumps to missing ${j}`);
    }
    for (const j of wp.links) {
      const other = duel.waypoints[j];
      if (!other) {
        errors.push(`waypoint ${i} links to missing ${j}`);
        continue;
      }
      if (!other.links.includes(i)) errors.push(`link ${i}->${j} is one-way`);
      // Walk the link in 0.25 m steps: the body must fit and have ground under it.
      const length = Math.hypot(other.pos.x - wp.pos.x, other.pos.z - wp.pos.z);
      const steps = Math.max(1, Math.ceil(length / 0.25));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const p = {
          x: wp.pos.x + (other.pos.x - wp.pos.x) * t,
          y: wp.pos.y + (other.pos.y - wp.pos.y) * t,
          z: wp.pos.z + (other.pos.z - wp.pos.z) * t,
        };
        if (!fitsAt(p, level.boxes, extents) || !standsOnGround(level, p, half)) {
          errors.push(`link ${i}->${j} is blocked near (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
          break;
        }
      }
    }
  });
  return errors;
}
