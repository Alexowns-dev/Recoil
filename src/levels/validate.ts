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
function standsOnGround(level: LevelDef, p: Vec3, half: number): boolean {
  return level.boxes.some(
    (b) =>
      p.y - b.max.y >= -1e-6 &&
      p.y - b.max.y <= 0.01 &&
      p.x + half > b.min.x &&
      p.x - half < b.max.x &&
      p.z + half > b.min.z &&
      p.z - half < b.max.z,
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

  return errors;
}
