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

  level.dummies.forEach((d, di) => {
    const min = { x: d.x - half, y: d.y, z: d.z - half };
    const max = { x: d.x + half, y: d.y + body.height, z: d.z + half };
    level.boxes.forEach((b, i) => {
      if (overlaps(b, min, max)) errors.push(`dummy ${di} intersects box ${i}`);
    });
  });

  return errors;
}
