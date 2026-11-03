import { raycastLevel, rayHit } from '../sim/raycast';
import type { Box, LevelDef, Vec3, Waypoint } from '../sim/types';

/**
 * m a bot climbs with a recoil jump (jump, two charged shots straight down). The sim does
 * ~6.9 m (src/levels/reach.ts measures it); bots keep a margin, they do it in one go.
 */
export const PERCH_MAX_RISE = 5.5;
/** Below this a plain jump does it: not a climb worth the name. */
const PERCH_MIN_RISE = 1.3;
/** m: the smallest top a bot will stand on, and the room it needs above it. */
const MIN_SIZE = 1.6;
const HEADROOM = 2.2;
/** m out from the face where the climb starts. */
const APPROACH_OUT = 0.9;
/** m: the approach must be near the waypoint graph (bots walk there along it). */
const APPROACH_NEAR = 7;
/** Share of waypoints it must overlook to be worth it. */
const MIN_OVERLOOK = 0.2;

/** A spot a bot can climb onto with a recoil jump for the high ground (v3 M29 playtest). */
export interface Perch {
  /** Height of the top (feet when standing on it). */
  top: number;
  /** Where to stand on top. */
  stand: Vec3;
  /** Ground spot next to the face where the climb starts. */
  approach: Vec3;
  /** View yaw facing the box from the approach. */
  faceYaw: number;
  /** Waypoint nearest the approach (where the walk there ends). */
  waypoint: number;
  /** Share of waypoints seen from the top at eye height. */
  overlook: number;
}

const up = { x: 0, y: 1, z: 0 };
const down = { x: 0, y: -1, z: 0 };
const from = { x: 0, y: 0, z: 0 };
const dir = { x: 0, y: 0, z: 0 };

function clear(boxes: readonly Box[], a: Vec3, b: Vec3): boolean {
  dir.x = b.x - a.x;
  dir.y = b.y - a.y;
  dir.z = b.z - a.z;
  const len = Math.hypot(dir.x, dir.y, dir.z);
  if (len < 1e-6) return true;
  dir.x /= len;
  dir.y /= len;
  dir.z /= len;
  return !raycastLevel(a, dir, boxes, len);
}

/** Is a standing body's column free from `y` up `height` m at (x, z)? */
function roomAt(boxes: readonly Box[], x: number, y: number, z: number, height: number): boolean {
  const r = 0.45;
  return !boxes.some(
    (o) =>
      o.min.y < y + height &&
      o.max.y > y + 0.01 &&
      x + r > o.min.x &&
      x - r < o.max.x &&
      z + r > o.min.z &&
      z - r < o.max.z,
  );
}

const cache = new WeakMap<LevelDef, Perch[]>();

/**
 * Every box top in reach of a recoil climb from the ground the bots walk on, with a free
 * spot to land, a free column to fly up beside its face, and a view over the arena. One
 * perch per box (its best side). Found once per level and kept.
 */
export function findPerches(level: LevelDef, waypoints: readonly Waypoint[], eye: number): Perch[] {
  const known = cache.get(level);
  if (known) return known;
  const boxes = level.boxes;
  const out: Perch[] = [];
  for (const b of boxes) {
    if (b.max.x - b.min.x < MIN_SIZE || b.max.z - b.min.z < MIN_SIZE) continue;
    const top = b.max.y;
    const stand = { x: (b.min.x + b.max.x) / 2, y: top, z: (b.min.z + b.max.z) / 2 };
    if (!roomAt(boxes, stand.x, top, stand.z, HEADROOM)) continue;
    let best: Perch | null = null;
    let bestDist = Infinity;
    for (let side = 0; side < 4; side++) {
      const alongX = side >= 2;
      const lo = (alongX ? b.min.x : b.min.z) + 0.5;
      const hi = (alongX ? b.max.x : b.max.z) - 0.5;
      if (hi < lo) continue;
      const out1 =
        side === 0
          ? b.max.x + APPROACH_OUT
          : side === 1
            ? b.min.x - APPROACH_OUT
            : side === 2
              ? b.max.z + APPROACH_OUT
              : b.min.z - APPROACH_OUT;
      // Along the face: the point nearest the closest waypoint.
      let wp = -1;
      let wpDist = APPROACH_NEAR;
      let along = (lo + hi) / 2;
      for (let i = 0; i < waypoints.length; i++) {
        const p = (waypoints[i] as Waypoint).pos;
        const a = Math.min(hi, Math.max(lo, alongX ? p.x : p.z));
        const ax = alongX ? a : out1;
        const az = alongX ? out1 : a;
        const d = Math.hypot(p.x - ax, p.z - az);
        if (d < wpDist) {
          wpDist = d;
          wp = i;
          along = a;
        }
      }
      if (wp < 0) continue;
      const approach = { x: alongX ? along : out1, y: 0, z: alongX ? out1 : along };
      // Ground under the approach, at the graph's height (the walk ends there).
      from.x = approach.x;
      from.y = top;
      from.z = approach.z;
      if (!raycastLevel(from, down, boxes, top + 2)) continue;
      approach.y = top - rayHit.t;
      const rise = top - approach.y;
      const wpPos = (waypoints[wp] as Waypoint).pos;
      if (rise < PERCH_MIN_RISE || rise > PERCH_MAX_RISE || Math.abs(approach.y - wpPos.y) > 0.3) {
        continue;
      }
      // Nothing overhead on the way up, and a clear walk from the waypoint.
      from.y = approach.y + 0.1;
      if (raycastLevel(from, up, boxes, rise + HEADROOM)) continue;
      if (!roomAt(boxes, approach.x, approach.y, approach.z, 1.8)) continue;
      const wpEye = { x: wpPos.x, y: wpPos.y + 0.5, z: wpPos.z };
      if (!clear(boxes, wpEye, { x: approach.x, y: approach.y + 0.5, z: approach.z })) continue;
      const faceYaw =
        side === 0 ? Math.PI / 2 : side === 1 ? -Math.PI / 2 : side === 2 ? 0 : Math.PI;
      if (wpDist >= bestDist) continue;
      bestDist = wpDist;
      if (!best) {
        // The view from the top, at eye height.
        const eyeAt = { x: stand.x, y: top + eye, z: stand.z };
        let seen = 0;
        for (const w of waypoints) {
          if (clear(boxes, eyeAt, { x: w.pos.x, y: w.pos.y + 1.2, z: w.pos.z })) seen++;
        }
        const overlook = seen / Math.max(1, waypoints.length);
        if (overlook < MIN_OVERLOOK) break;
        best = { top, stand, approach, faceYaw, waypoint: wp, overlook };
      } else {
        // A nearer side of the same box: same top and view, a shorter walk.
        const known: Perch = best;
        best = { top, stand, approach, faceYaw, waypoint: wp, overlook: known.overlook };
      }
    }
    if (best) out.push(best);
  }
  cache.set(level, out);
  return out;
}
