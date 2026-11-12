const DEG = Math.PI / 180;
/** Roll while sliding (render only, M11; v3 M29: leans into the slide's side). */
const SLIDE_ROLL = 4 * DEG;
const ROLL_TAU = 0.07;
/** deg of extra field of view during a slide's burst (v3 M29, the Neon rush). */
const SLIDE_FOV = 6;
const FOV_TAU = 0.09;
/** m per step cycle of the view bob. */
const STRIDE = 2.4;
/** m of bob at sprint speed. */
const BOB_HEIGHT = 0.025;
const BOB_FADE_TAU = 0.1;

export interface CameraMotionInput {
  sliding: boolean;
  /** Where the slide goes relative to the view: -1 left .. 1 right (0 straight on). */
  slideSide: number;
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
  /** Roll added by others (the Battle Royale glide banks into turns). */
  extraRoll = 0;
  /** deg added to the field of view (slides). */
  fov = 0;
  bob = 0;
  bobEnabled = false;
  private phase = 0;
  private amplitude = 0;

  update(dtSeconds: number, s: CameraMotionInput): void {
    const k = 1 - Math.exp(-dtSeconds / ROLL_TAU);
    // Lean into the slide: a sideways slide leans to its side, a straight one a little left.
    const lean =
      s.slideSide === 0 ? -1 : -Math.sign(s.slideSide) * (0.6 + 0.4 * Math.abs(s.slideSide));
    this.roll += ((s.sliding ? SLIDE_ROLL * lean : 0) - this.roll) * k;
    const kf = 1 - Math.exp(-dtSeconds / FOV_TAU);
    this.fov += ((s.sliding ? SLIDE_FOV : 0) - this.fov) * kf;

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
    this.fov = 0;
    this.bob = 0;
    this.amplitude = 0;
    this.phase = 0;
  }
}
