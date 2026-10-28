/** Time constant of the eye-height easing in seconds (~95 % after 3x this). */
const TAU = 0.035;

/**
 * Smooths the camera height between standing and crouched eye level. Render-only:
 * the sim switches the collision box instantly.
 */
export class EyeHeight {
  value: number;

  constructor(initial: number) {
    this.value = initial;
  }

  update(target: number, dtSeconds: number): void {
    this.value += (target - this.value) * (1 - Math.exp(-dtSeconds / TAU));
  }

  snap(target: number): void {
    this.value = target;
  }
}
