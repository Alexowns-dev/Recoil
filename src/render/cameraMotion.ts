const DEG = Math.PI / 180;
/** Roll while sliding (render only, M11). */
const SLIDE_ROLL = 3 * DEG;
const ROLL_TAU = 0.08;
/** m per step cycle of the view bob. */
const STRIDE = 2.4;
/** m of bob at sprint speed. */
const BOB_HEIGHT = 0.025;
const BOB_FADE_TAU = 0.1;

export interface CameraMotionInput {
  sliding: boolean;
  onGround: boolean;
  /** Horizontal speed in m/s. */
  speed: number;
  sprintSpeed: number;
}

/**
 * Small render-only camera motions: a slight roll into slides and an optional view bob
 * while walking (setting, off by default). The sim and the aim never see them.
 */
export class CameraMotion {
  roll = 0;
  bob = 0;
  bobEnabled = false;
  private phase = 0;
  private amplitude = 0;

  update(dtSeconds: number, s: CameraMotionInput): void {
    const k = 1 - Math.exp(-dtSeconds / ROLL_TAU);
    this.roll += ((s.sliding ? -SLIDE_ROLL : 0) - this.roll) * k;

    const walking = this.bobEnabled && s.onGround && !s.sliding && s.speed > 0.5;
    const target = walking ? BOB_HEIGHT * Math.min(1, s.speed / s.sprintSpeed) : 0;
    this.amplitude += (target - this.amplitude) * (1 - Math.exp(-dtSeconds / BOB_FADE_TAU));
    if (walking)
      this.phase = (this.phase + ((s.speed * dtSeconds) / STRIDE) * 2 * Math.PI) % (2 * Math.PI);
    // Two dips per stride (one per step).
    this.bob = -Math.abs(Math.sin(this.phase)) * this.amplitude;
  }

  reset(): void {
    this.roll = 0;
    this.bob = 0;
    this.amplitude = 0;
    this.phase = 0;
  }
}
