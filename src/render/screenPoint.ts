import { Vector3, type Camera } from 'three';

const view = new Vector3();

/**
 * Whether a world point lies behind the camera. Tested in camera space, so it holds with
 * the reversed depth buffer too (there a projected point behind the camera no longer has
 * a depth above 1, which the HUD used to test).
 */
export function behindCamera(x: number, y: number, z: number, camera: Camera): boolean {
  return view.set(x, y, z).applyMatrix4(camera.matrixWorldInverse).z > 0;
}
