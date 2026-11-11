import { findGround, fitsAt } from '../sim/collision';
import { indexBoxes } from '../sim/grid';
import type { LevelDef, Vec3 } from '../sim/types';

const BODY = { halfWidth: 0.4, height: 1.8 };

/**
 * Where to stand at a named place of a big map (v4 M33): the free spot on the ground
 * nearest to its middle, on the place's own height. Null for an unknown place.
 */
export function arrival(level: LevelDef, placeId: string): Vec3 | null {
  const place = level.places?.find((p) => p.id === placeId);
  if (!place) return null;
  indexBoxes(level.boxes);
  const p = { x: 0, y: place.pos.y, z: 0 };
  for (let ring = 0; ring <= 24; ring += 2) {
    const steps = Math.max(1, Math.round(ring * 3));
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      p.x = place.pos.x + Math.cos(a) * ring;
      p.z = place.pos.z + Math.sin(a) * ring;
      if (fitsAt(p, level.boxes, BODY) && findGround(p, level.boxes, BODY)) return { ...p };
    }
  }
  return null;
}
