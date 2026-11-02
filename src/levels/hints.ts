import type { CourseHint } from '../sim/types';

/** Floor arrows along -Z on a surface at height `y`, at `x`, one per z. */
export function arrows(x: number, y: number, ...zs: number[]): CourseHint[] {
  return zs.map((z) => ({ kind: 'arrow', at: { x, y, z }, yaw: 0 }));
}

/** An icon on a wall face that looks toward +Z (the runner comes along -Z). */
export function sign(kind: CourseHint['kind'], x: number, y: number, z: number): CourseHint {
  return { kind, at: { x, y, z }, yaw: 0 };
}
