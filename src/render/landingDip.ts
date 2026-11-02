/** Landing speed (m/s) below which nothing happens: a normal jump lands at ~6.5 m/s. */
const MIN_IMPACT = 7.5;
/** Deepest dip in m (v3 M29 playtest: 0.14 -> 0.05, a big drop must not stall the view). */
const MAX_DIP = 0.05;
/** m of dip per m/s of impact above MIN_IMPACT. */
const DIP_PER_SPEED = 0.006;
/** Spring stiffness (1/s^2); critically damped, back in ~0.12 s (was 300, ~0.25 s). */
const STIFFNESS = 1200;
const DAMPING = 2 * Math.sqrt(STIFFNESS);
/** Start speed of the dip per m of wanted depth (peak = v / (e * omega)). */
const KICK = Math.E * Math.sqrt(STIFFNESS);

/**
 * Render-only camera dip on hard landings (M10): the view sinks a little and springs back,
 * so a big fall is felt without touching the sim.
 */
export class LandingDip {
  offset = 0;
  enabled = true;
  private velocity = 0;

  kick(impactSpeed: number): void {
    if (!this.enabled || impactSpeed <= MIN_IMPACT) return;
    const depth = Math.min(MAX_DIP, (impactSpeed - MIN_IMPACT) * DIP_PER_SPEED);
    this.velocity -= depth * KICK;
  }

  update(dtSeconds: number): void {
    // Small fixed sub-steps keep the spring stable at low frame rates.
    let left = Math.min(dtSeconds, 0.1);
    while (left > 0) {
      const h = Math.min(left, 1 / 240);
      this.velocity += (-STIFFNESS * this.offset - DAMPING * this.velocity) * h;
      this.offset += this.velocity * h;
      left -= h;
    }
  }

  reset(): void {
    this.offset = 0;
    this.velocity = 0;
  }
}
