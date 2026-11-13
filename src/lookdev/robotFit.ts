import {
  Box3,
  BoxGeometry,
  EdgesGeometry,
  LineBasicMaterial,
  LineSegments,
  Vector3,
  type Object3D,
} from 'three';

/** The sim's standing hit box (src/sim/config.ts: width 0.8, height 1.8), meters. */
export const HITBOX = { width: 0.8, height: 1.8 } as const;

export interface RobotFit {
  /** Wireframe of the hit box, to place at the robot's feet. */
  hitbox: LineSegments;
  /** Robot bounds after fitting, in its current pose: width (x), height, depth (z), m. */
  size: Vector3;
}

/**
 * How a robot is fitted to the column: `column` (default) matches the height and narrows
 * width and depth just enough to stay inside (the robot fills the hit box like the game's
 * robots; M10 fairness rule: nothing visible outside it); `even` scales evenly to fit
 * inside (wide models end up short, shots above the head still hit); `height` matches
 * the height only (arms may reach outside).
 */
export type FitMode = 'column' | 'even' | 'height';

/**
 * Lookdev only: scales a robot so it fits the sim's hit box column, measured in its
 * current pose (call after the idle clip's first frame). No reshaping of parts.
 */
export function fitRobotToHitbox(robot: Object3D, mode: FitMode): RobotFit {
  robot.updateMatrixWorld(true);
  const raw = new Box3().setFromObject(robot, true).getSize(new Vector3());
  const byHeight = HITBOX.height / raw.y;
  const byWidth = HITBOX.width / Math.max(raw.x, raw.z);
  const even = Math.min(byHeight, byWidth);
  if (mode === 'even') robot.scale.multiplyScalar(even);
  else if (mode === 'height') robot.scale.multiplyScalar(byHeight);
  else {
    const across = Math.min(byHeight, byWidth);
    robot.scale.set(robot.scale.x * across, robot.scale.y * byHeight, robot.scale.z * across);
  }
  robot.updateMatrixWorld(true);
  const size = new Box3().setFromObject(robot, true).getSize(new Vector3());

  const box = new BoxGeometry(HITBOX.width, HITBOX.height, HITBOX.width);
  box.translate(0, HITBOX.height / 2, 0);
  const hitbox = new LineSegments(
    new EdgesGeometry(box),
    new LineBasicMaterial({ color: 0x4de8ff, transparent: true, opacity: 0.8 }),
  );
  return { hitbox, size };
}
