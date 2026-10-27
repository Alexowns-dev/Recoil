/**
 * Fixed-timestep driver. Real frame time accumulates; whole ticks are taken out of it.
 * The leftover fraction (`alpha`) tells the renderer how far to blend between the
 * last two sim states.
 */
export class FixedLoop {
  private accumulator = 0;

  constructor(
    readonly dt: number,
    readonly maxTicksPerFrame: number,
  ) {}

  /** Adds a frame's duration and returns how many ticks to run now. */
  advance(frameSeconds: number): number {
    this.accumulator += frameSeconds;
    let ticks = Math.floor(this.accumulator / this.dt);
    if (ticks > this.maxTicksPerFrame) {
      // Too far behind (tab switch, breakpoint): drop the backlog instead of fast-forwarding.
      ticks = this.maxTicksPerFrame;
      this.accumulator = 0;
    } else {
      this.accumulator -= ticks * this.dt;
    }
    return ticks;
  }

  /** Blend factor between the previous and current sim state, in [0, 1). */
  get alpha(): number {
    return this.accumulator / this.dt;
  }

  reset(): void {
    this.accumulator = 0;
  }
}
