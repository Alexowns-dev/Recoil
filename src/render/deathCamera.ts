/** s the view takes to sink to the ground after a death. */
const FALL_TIME = 0.55;
/** m the eye sinks (from standing eye height to about a body lying on the ground). */
const FALL_DROP = 1.25;
/** rad the view tips over sideways and looks down while it falls. */
const FALL_ROLL = 0.5;
const FALL_PITCH = -0.22;

/**
 * The view while dead (v3 M29 playtest: "the death looks so stiff"), like current
 * shooters: it sinks to the ground, tips over to the side and looks down, eased so it
 * slows as it lands (render only; the sim and the aim never see it).
 */
export class DeathCamera {
  /** Offsets to add to the camera: eye height (m, negative), roll and pitch (rad). */
  drop = 0;
  roll = 0;
  pitch = 0;
  private age = 0;
  private dead = false;
  /** Tips to the left or the right, alternating (not always the same fall). */
  private side = 1;

  update(dt: number, alive: boolean): void {
    if (!alive && !this.dead) {
      this.dead = true;
      this.age = 0;
      this.side = -this.side;
    } else if (alive && this.dead) this.dead = false;
    if (!this.dead) {
      this.drop = 0;
      this.roll = 0;
      this.pitch = 0;
      return;
    }
    this.age += dt;
    const t = Math.min(1, this.age / FALL_TIME);
    // Fast at first (the legs give way), slowing down as it reaches the ground.
    const e = 1 - (1 - t) * (1 - t) * (1 - t);
    this.drop = -FALL_DROP * e;
    this.roll = FALL_ROLL * this.side * e;
    this.pitch = FALL_PITCH * e;
  }

  reset(): void {
    this.dead = false;
    this.drop = 0;
    this.roll = 0;
    this.pitch = 0;
  }
}
