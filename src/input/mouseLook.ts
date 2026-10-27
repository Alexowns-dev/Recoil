const DEG = Math.PI / 180;
const MAX_PITCH = 89 * DEG;

/** Degrees of rotation per mouse count at sensitivity 1. */
export const DEGREES_PER_COUNT = 0.022;
export const DEFAULT_SENSITIVITY = 2;

/**
 * Accumulates raw mouse movement into yaw/pitch. Read every render frame so the
 * camera follows the mouse at display rate, not at tick rate.
 */
export class MouseLook {
  yaw = 0;
  pitch = 0;
  sensitivity = DEFAULT_SENSITIVITY;
  enabled = false;

  constructor(target: Document) {
    target.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      const radPerCount = DEGREES_PER_COUNT * this.sensitivity * DEG;
      this.yaw -= e.movementX * radPerCount;
      this.pitch -= e.movementY * radPerCount;
      if (this.pitch > MAX_PITCH) this.pitch = MAX_PITCH;
      if (this.pitch < -MAX_PITCH) this.pitch = -MAX_PITCH;
    });
  }
}
