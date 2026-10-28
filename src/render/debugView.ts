import { OrthographicCamera, PerspectiveCamera, Vector3, type Camera } from 'three';
import type { LevelDef } from '../sim/types';

export type DebugViewKind = 'top' | 'side' | 'overview';

const MARGIN = 3;

/** Bounds of all level boxes. */
function bounds(level: LevelDef): { min: Vector3; max: Vector3 } {
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const b of level.boxes) {
    min.min(new Vector3(b.min.x, b.min.y, b.min.z));
    max.max(new Vector3(b.max.x, b.max.y, b.max.z));
  }
  return { min, max };
}

/** Orthographic frustum around a w x h area, widened to the viewport aspect. */
function ortho(w: number, h: number, aspect: number, far: number): OrthographicCamera {
  const halfH = Math.max(h, w / aspect) / 2;
  const halfW = halfH * aspect;
  return new OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.1, far);
}

/**
 * Cameras for level screenshots (SPEC 7): top-down and side-on orthographic views and a
 * high corner overview. Created on demand; only used by the test hook.
 */
export function createDebugCamera(level: LevelDef, kind: DebugViewKind, aspect: number): Camera {
  const { min, max } = bounds(level);
  const center = min.clone().add(max).multiplyScalar(0.5);
  const size = max.clone().sub(min);

  if (kind === 'top') {
    const cam = ortho(size.x + 2 * MARGIN, size.z + 2 * MARGIN, aspect, size.y + 100);
    cam.up.set(0, 0, -1); // north (-Z) at the top of the image
    cam.position.set(center.x, max.y + 50, center.z);
    cam.lookAt(center.x, min.y, center.z);
    cam.updateMatrixWorld();
    return cam;
  }
  // Side and overview look across the longer horizontal axis, so long courses fit.
  const alongZ = size.z > size.x;
  const length = alongZ ? size.z : size.x;
  if (kind === 'side') {
    const cam = ortho(
      length + 2 * MARGIN,
      size.y + 2 * MARGIN,
      aspect,
      Math.max(size.x, size.z) + 200,
    );
    if (alongZ)
      cam.position.set(max.x + 100, center.y, center.z); // from +X: +Z (the start) on the left
    else cam.position.set(center.x, center.y, max.z + 100); // from +Z (south)
    cam.lookAt(center.x, center.y, center.z);
    cam.updateMatrixWorld();
    return cam;
  }
  const cam = new PerspectiveCamera(50, aspect, 0.5, 2000);
  if (alongZ)
    cam.position.set(max.x + length * 0.55, max.y + length * 0.35, center.z + length * 0.1);
  else cam.position.set(max.x + length * 0.35, max.y + length * 0.6, max.z + length * 0.55);
  cam.lookAt(center.x, min.y + size.y * 0.25, center.z);
  cam.updateMatrixWorld();
  return cam;
}
