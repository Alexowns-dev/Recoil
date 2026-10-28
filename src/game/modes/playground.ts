import { secondsToTicks } from '../../sim/config';
import type { EntityState } from '../../sim/types';
import type { GameMode, Session } from '../session';

const MAX_ENTITIES = 64;

/**
 * Playground rules (SPEC 6.1): falling below killY sends the player straight back to
 * the spawn; a dummy that falls counts as a ring-out and reappears after a delay.
 */
export class PlaygroundMode implements GameMode {
  ringOuts = 0;
  /** Tick at which dummy i respawns, or -1 if it is in play. */
  private readonly respawnAt = new Int32Array(MAX_ENTITIES).fill(-1);
  /** Called whenever the ring-out count goes up (HUD flash). */
  onRingOut: ((count: number) => void) | null = null;

  afterTick(session: Session): void {
    const { world, level } = session;
    const delay = secondsToTicks(world.config.rules.dummyRespawnDelay);
    for (let i = 0; i < world.entities.length; i++) {
      const e = world.entities[i] as EntityState;
      if (i === 0) {
        if (e.pos.y < level.killY) session.respawn(0);
        continue;
      }
      const due = this.respawnAt[i] as number;
      if (due < 0) {
        if (e.pos.y < level.killY) {
          this.ringOuts++;
          this.respawnAt[i] = world.tick + delay;
          this.onRingOut?.(this.ringOuts);
        }
      } else if (world.tick >= due) {
        session.respawn(i);
        this.respawnAt[i] = -1;
      }
    }
  }

  reset(): void {
    this.ringOuts = 0;
    this.respawnAt.fill(-1);
  }

  /** True while dummy `i` is out of play, waiting to respawn. */
  isWaiting(index: number): boolean {
    return (this.respawnAt[index] ?? -1) >= 0;
  }
}
