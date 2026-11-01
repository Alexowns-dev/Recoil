import { secondsToTicks, type BotDifficulty } from '../sim/config';
import type { Prng } from '../sim/prng';
import type { EntityState, Vec3 } from '../sim/types';
import type { Personality } from './personality';

const DEG = Math.PI / 180;

/**
 * How a bot fights once it has reacted (M7, M22): where it wants to aim (where the
 * target was a moment ago, with an aim error re-rolled a few times per second, worse
 * while running or stressed, pulling against its own view kick) and how it moves
 * (side-steps, stands to shoot, sometimes crouched; closes in when far out of range).
 */
export class Fighter {
  /** Standing still to shoot, it crouches (careful players). */
  crouchShoot = false;
  private errYaw = 0;
  private errPitch = 0;
  private errTicks = 0;
  private strafeDir = 1;
  private strafeTicks = 0;

  /** Side-step the other way (an edge on this side). */
  flip(): void {
    this.strafeDir = -this.strafeDir;
  }

  /**
   * Writes the wanted view into `view` and changes the move wish `wish` (world x/z).
   * Returns true if the target is far beyond its fight range (it closes in).
   */
  update(
    me: EntityState,
    aimAt: Readonly<Vec3>,
    eye: Readonly<Vec3>,
    s: BotDifficulty,
    p: Personality,
    stress: number,
    rng: Prng,
    wish: { x: number; z: number },
    view: { yaw: number; pitch: number },
  ): boolean {
    if (--this.errTicks <= 0) {
      this.errTicks = secondsToTicks(rng.range(0.35, 0.8));
      this.errYaw = rng.spread(s.aimError * DEG);
      this.errPitch = rng.spread(s.aimError * DEG * 0.6);
    }
    // Aim where the target was a moment ago: moving targets are harder to hit.
    const dx = aimAt.x - eye.x;
    const dy = aimAt.y + s.aimHeight - eye.y;
    const dz = aimAt.z - eye.z;
    // Running and gunning is less accurate, so is a stressed hand.
    const own = Math.min(1, Math.hypot(me.vel.x, me.vel.z) / 8);
    const spread = (1 + s.moveSpread * own) * (1 + stress * 0.5);
    // The shot goes where the view kick points: pull part of it back down.
    view.yaw = Math.atan2(-dx, -dz) + this.errYaw * spread - me.punchYaw * s.recoilControl;
    view.pitch =
      Math.atan2(dy, Math.hypot(dx, dz)) + this.errPitch * spread - me.punchPitch * s.recoilControl;

    // Far beyond its fight range: close in instead of dancing on the spot.
    const far = Math.hypot(dx, dz) > Math.max(22, s.rangeMax * p.rangeScale * 1.8);
    if (!s.strafe || far) return far;
    if (--this.strafeTicks <= 0) {
      this.strafeTicks = secondsToTicks(rng.range(0.3, 0.9));
      const r = rng.next();
      // Stand still (0) for part of the fight, else side-step left or right.
      this.strafeDir = r >= s.strafeDuty ? 0 : r < s.strafeDuty / 2 ? -1 : 1;
      this.crouchShoot = this.strafeDir === 0 && p.aggression < 0.5 && rng.next() < s.tactics;
    }
    if (this.strafeDir === 0) {
      wish.x = 0;
      wish.z = 0;
    } else {
      // Side-step across the line to the target, keep some of the path.
      const len = Math.hypot(dx, dz) || 1;
      wish.x = wish.x * 0.4 + (-dz / len) * this.strafeDir * 3;
      wish.z = wish.z * 0.4 + (dx / len) * this.strafeDir * 3;
    }
    return false;
  }
}
