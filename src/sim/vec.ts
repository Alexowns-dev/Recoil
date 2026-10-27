import type { Vec3 } from './types';

/** In-place vector helpers; nothing here allocates except `vec3`. */
export function vec3(x = 0, y = 0, z = 0): Vec3 {
  return { x, y, z };
}

export function setVec(out: Vec3, x: number, y: number, z: number): Vec3 {
  out.x = x;
  out.y = y;
  out.z = z;
  return out;
}

export function copyVec(out: Vec3, v: Readonly<Vec3>): Vec3 {
  out.x = v.x;
  out.y = v.y;
  out.z = v.z;
  return out;
}

export function horizontalSpeed(v: Readonly<Vec3>): number {
  return Math.sqrt(v.x * v.x + v.z * v.z);
}

/** Scales the horizontal part of `v` to `speed` (no-op when it is zero). */
export function setHorizontalSpeed(v: Vec3, speed: number): void {
  const current = Math.sqrt(v.x * v.x + v.z * v.z);
  if (current === 0) return;
  const k = speed / current;
  v.x *= k;
  v.z *= k;
}

export function getAxis(v: Readonly<Vec3>, axis: number): number {
  return axis === 0 ? v.x : axis === 1 ? v.y : v.z;
}

export function setAxis(v: Vec3, axis: number, value: number): void {
  if (axis === 0) v.x = value;
  else if (axis === 1) v.y = value;
  else v.z = value;
}
