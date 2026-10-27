import type { InputCmd } from './types';

/** Quantization steps per full turn (16 bit, ~0.0055 deg per step). */
export const ANGLE_STEPS = 65536;
const STEP_RAD = (2 * Math.PI) / ANGLE_STEPS;
/** Pitch limit: 89 deg in angle steps. */
export const MAX_PITCH_STEPS = Math.round((89 / 360) * ANGLE_STEPS);

/** Radians -> integer steps in [0, 65535], wrapping around. */
export function quantizeYaw(rad: number): number {
  const q = Math.round(rad / STEP_RAD) % ANGLE_STEPS;
  return q < 0 ? q + ANGLE_STEPS : q;
}

/** Radians -> integer steps, clamped to +-89 deg. */
export function quantizePitch(rad: number): number {
  const q = Math.round(rad / STEP_RAD);
  return Math.max(-MAX_PITCH_STEPS, Math.min(MAX_PITCH_STEPS, q));
}

export function dequantizeAngle(steps: number): number {
  return steps * STEP_RAD;
}

export function clampMove(v: number): number {
  return v > 0 ? 1 : v < 0 ? -1 : 0;
}

export function createInputCmd(): InputCmd {
  return { tick: 0, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0 };
}

/** Input for entities without a controller (dummies). */
export const EMPTY_CMD: Readonly<InputCmd> = Object.freeze(createInputCmd());
