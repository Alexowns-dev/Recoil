import type { GameAudio } from '../audio/gameAudio';
import type { EntityState, Vec3 } from '../sim/types';
import type { ViewSession } from './viewSession';

/** m/s below which steps are silent (careful walking makes no noise). */
const QUIET_SPEED = 2.2;
/** m between two steps walking and sprinting. */
const STRIDE_WALK = 1.65;
const STRIDE_SPRINT = 2.15;
const SPRINT_SPEED = 6.5;

/**
 * Footsteps from movement (v2 M26, render side): every living entity on the ground
 * steps after a stride's distance, louder the faster it runs; crouching and sliding are
 * silent. Others' steps are placed in 3D, their landings thump and their slides rush. Nothing allocated per
 * frame.
 */
export class Footsteps {
  private readonly walked: number[] = [];
  private readonly grounded: boolean[] = [];
  private readonly sliding: boolean[] = [];
  private readonly pos: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(
    private readonly session: ViewSession,
    private readonly audio: GameAudio,
  ) {}

  update(dt: number, alpha: number): void {
    const { entities } = this.session.world;
    for (let i = 0; i < entities.length; i++) {
      const e = entities[i] as EntityState;
      const was = this.grounded[i] ?? true;
      this.grounded[i] = e.alive && e.onGround;
      if (!e.alive) {
        this.walked[i] = 0;
        this.sliding[i] = false;
        continue;
      }
      // Another player starts a slide: a rush you can place (2026-11-14).
      const slides = e.slideTicks > 0;
      if (slides && !(this.sliding[i] ?? false) && i !== 0) {
        this.session.interpolatedPosition(i, alpha, this.pos);
        this.audio.slideOf(i, this.pos.x, this.pos.y, this.pos.z);
      }
      this.sliding[i] = slides;
      if (!e.onGround) continue;
      this.session.interpolatedPosition(i, alpha, this.pos);
      if (!was && i !== 0) {
        // Another player lands: a heavier step you can place.
        this.audio.step(i, this.pos.x, this.pos.y, this.pos.z, 1.3);
        this.walked[i] = 0;
        continue;
      }
      const speed = Math.hypot(e.vel.x, e.vel.z);
      if (speed < QUIET_SPEED || e.crouched || e.slideTicks > 0) continue;
      const walked = (this.walked[i] ?? 0) + speed * dt;
      const stride = speed > SPRINT_SPEED ? STRIDE_SPRINT : STRIDE_WALK;
      if (walked < stride) {
        this.walked[i] = walked;
        continue;
      }
      this.walked[i] = walked - stride;
      const loud = Math.min(1, 0.4 + (speed - QUIET_SPEED) / 6);
      this.audio.step(i, this.pos.x, this.pos.y, this.pos.z, loud);
    }
  }
}
