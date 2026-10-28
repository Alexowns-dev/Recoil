export const DEFAULT_FOV_H_DEG = 103;
export const MIN_FOV_H_DEG = 90;
export const MAX_FOV_H_DEG = 120;

const DEG = Math.PI / 180;

/**
 * Converts a horizontal FOV to the vertical FOV three.js expects, so wider screens
 * show more to the sides instead of cropping top and bottom.
 */
export function horizontalToVerticalFovDeg(hFovDeg: number, aspect: number): number {
  return (2 * Math.atan(Math.tan((hFovDeg * DEG) / 2) / aspect)) / DEG;
}

/** Extra horizontal FOV at high speed (optional setting, SPEC 5.10): 0 below 12 m/s, +8 deg at 25. */
export const SPEED_FOV_START = 12;
export const SPEED_FOV_FULL = 25;
export const SPEED_FOV_EXTRA_DEG = 8;

/** Extra horizontal FOV while sprinting (M10 setting): grows from walking to sprint speed. */
export const SPRINT_FOV_EXTRA_DEG = 4;

export function sprintFovExtraDeg(speed: number, walk: number, sprint: number): number {
  const t = (speed - walk) / (sprint - walk);
  return SPRINT_FOV_EXTRA_DEG * (t <= 0 ? 0 : t >= 1 ? 1 : t);
}

export function speedFovDeg(baseDeg: number, speed: number): number {
  const t = (speed - SPEED_FOV_START) / (SPEED_FOV_FULL - SPEED_FOV_START);
  return baseDeg + SPEED_FOV_EXTRA_DEG * (t <= 0 ? 0 : t >= 1 ? 1 : t);
}
