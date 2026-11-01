import { TICK_DT } from '../sim/config';
import type { Prng } from '../sim/prng';

const DEG = Math.PI / 180;
/** rad: a turn larger than this is a flick (fast, overshoots, then corrects). */
const FLICK_ANGLE = 12 * DEG;
/** rad: within this the hand slows down for the fine correction. */
const SLOW_ZONE = 18 * DEG;
/** Share of the turn rate left in the fine correction (a human slows near the target). */
const MIN_RATE = 0.18;
/** rad: the largest overshoot of a flick. */
const MAX_OVERSHOOT = 8 * DEG;

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/**
 * A bot's view like a human hand on a mouse (M22): big turns are flicks that land past
 * the target (by `overshoot` of the turn, randomly) and are then corrected; near the
 * target the turn slows down; a little tremor never stops. Turn rate in deg/s.
 */
export class BotAim {
  yaw = 0;
  pitch = 0;
  private overYaw = 0;
  private overPitch = 0;
  /** A flick is underway: aiming at the overshot point. */
  private flicking = false;
  private flickTicks = 0;

  reset(yaw: number): void {
    this.yaw = yaw;
    this.pitch = 0;
    this.flicking = false;
  }

  /** Remaining angle (rad) to `wantYaw`/`wantPitch`. */
  offTarget(wantYaw: number, wantPitch: number): number {
    return Math.hypot(wrapAngle(wantYaw - this.yaw), wantPitch - this.pitch);
  }

  /**
   * Turns one tick toward the wanted view. `stress` (0..1) makes the hand shakier, as
   * under fire or low on health.
   */
  update(
    wantYaw: number,
    wantPitch: number,
    turnRate: number,
    overshoot: number,
    tremor: number,
    stress: number,
    rng: Prng,
  ): void {
    const dYaw = wrapAngle(wantYaw - this.yaw);
    const dPitch = wantPitch - this.pitch;
    const far = Math.hypot(dYaw, dPitch);
    if (!this.flicking && far > FLICK_ANGLE && overshoot > 0) {
      // Start a flick: aim past the target along the turn, a random share of it.
      // Capped below a flick angle, so the correction is never a flick again.
      const k = Math.min(
        MAX_OVERSHOOT / far,
        overshoot * (0.3 + rng.next() * 0.9) * (1 + stress * 0.5),
      );
      this.overYaw = dYaw * k;
      this.overPitch = dPitch * k * 0.5;
      this.flicking = true;
      this.flickTicks = 0;
    }
    let goalYaw = dYaw;
    let goalPitch = dPitch;
    if (this.flicking) {
      goalYaw += this.overYaw;
      goalPitch += this.overPitch;
      // The flick lands (or takes too long): correct from here.
      if (Math.hypot(goalYaw, goalPitch) < 1.5 * DEG || ++this.flickTicks > 24) {
        this.flicking = false;
      }
    }
    const dist = Math.hypot(goalYaw, goalPitch);
    if (dist > 1e-9) {
      const rate = turnRate * DEG * Math.max(MIN_RATE, Math.min(1, dist / SLOW_ZONE));
      const step = Math.min(dist, rate * TICK_DT);
      this.yaw = wrapAngle(this.yaw + (goalYaw / dist) * step);
      this.pitch += (goalPitch / dist) * step;
    }
    // Hand tremor: tiny, a bit more under stress.
    const shake = tremor * DEG * (1 + stress * 1.5);
    this.yaw += rng.spread(shake);
    this.pitch += rng.spread(shake * 0.6);
    this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch));
  }
}
