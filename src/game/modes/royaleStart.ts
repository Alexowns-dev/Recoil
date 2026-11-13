import { findGround, fitsAt } from '../../sim/collision';
import { indexBoxes } from '../../sim/grid';
import { hash01 } from '../../sim/gun';
import type { LevelDef, Vec3 } from '../../sim/types';

/** m between the candidate spots tried on the sky island. */
const STEP = 1;
/** m of floor every spot keeps on each side (no start at an edge). */
const ROOM = 1.2;
/** m kept clear around the sky island's middle (the beacon stands there). */
const MIDDLE = 3.2;
const BODY = { halfWidth: 0.4, height: 1.8 };
const FOOT = { halfWidth: 0.05, height: 1.8 };
/** Spots worked out per level: more than any match has fighters. */
const MAX_SPOTS = 128;

const made = new WeakMap<LevelDef, Vec3[]>();

/**
 * Where fighters can start on the sky island (playtest 2026-11-13: "players should start at
 * different spots on the start platform"): every free spot on its top with floor all round,
 * ordered so each next spot is as far as possible from all before it. The first n spots are
 * spread over the whole island for any n.
 */
export function skySpots(level: LevelDef): readonly Vec3[] {
  const known = made.get(level);
  if (known) return known;
  const sky = level.sky;
  const spots: Vec3[] = [];
  if (sky) {
    indexBoxes(level.boxes);
    const p = { x: 0, y: sky.y, z: 0 };
    const q = { x: 0, y: sky.y, z: 0 };
    const reach = sky.half + 6;
    const free: Vec3[] = [];
    for (let dz = -reach; dz <= reach; dz += STEP) {
      for (let dx = -reach; dx <= reach; dx += STEP) {
        if (Math.hypot(dx, dz) < MIDDLE) continue;
        p.x = sky.x + dx;
        p.z = sky.z + dz;
        if (!fitsAt(p, level.boxes, BODY) || !findGround(p, level.boxes, BODY)) continue;
        let floor = true;
        for (const [ox, oz] of [
          [-ROOM, -ROOM],
          [ROOM, -ROOM],
          [-ROOM, ROOM],
          [ROOM, ROOM],
        ] as const) {
          q.x = p.x + ox;
          q.z = p.z + oz;
          if (!findGround(q, level.boxes, FOOT)) floor = false;
        }
        if (floor) free.push({ x: p.x, y: sky.y, z: p.z });
      }
    }
    // Farthest first: start at the spot furthest out, then always the one furthest from all
    // spots taken so far (ties: the first in the scan, so the order is fixed).
    const gap = free.map((s) => Math.hypot(s.x - sky.x, s.z - sky.z) * 1e6);
    while (spots.length < Math.min(MAX_SPOTS, free.length)) {
      let best = 0;
      for (let i = 1; i < free.length; i++)
        if ((gap[i] as number) > (gap[best] as number)) best = i;
      const s = free[best] as Vec3;
      spots.push(s);
      free.forEach((o, i) => {
        gap[i] = Math.min(gap[i] as number, Math.hypot(o.x - s.x, o.z - s.z));
      });
    }
  }
  made.set(level, spots);
  return spots;
}

/**
 * The start spot of each of `count` fighters in the match with `seed`: the `count` most
 * spread-out spots, dealt out in an order rolled from the seed (the player starts somewhere
 * else every match; the same seed deals the same way).
 */
export function dealSkySpots(level: LevelDef, count: number, seed: number): Vec3[] {
  const spots = skySpots(level);
  if (spots.length === 0) return [];
  const take = Math.min(count, spots.length);
  const order = Array.from({ length: take }, (_, i) => i).sort(
    (a, b) => hash01(seed, a, 31) - hash01(seed, b, 31) || a - b,
  );
  // More fighters than spots: the rest share spots (never happens with up to 128).
  return Array.from({ length: count }, (_, i) => spots[order[i % take] as number] as Vec3);
}
