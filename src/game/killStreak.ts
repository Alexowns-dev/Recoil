import { secondsToTicks } from '../sim/config';

/**
 * s between kills that still count as one multi-kill (double, triple ...), as in most
 * shooters. v3 M31 playtest (fast kills pay more): 4 -> 3.5 s.
 */
export const MULTI_WINDOW = 3.5;

/**
 * The local player's multi-kills (v3 M31): kills within `MULTI_WINDOW` of each other climb
 * the kill sound's stages; a pause or any death starts them over. By sim tick, so replays
 * sound the same.
 */
export class KillStreak {
  /** Kills in the current multi-kill (1 = a single kill). */
  multi = 0;
  private lastTick = -1e9;

  /** An own kill at `tick`: returns the multi-kill count. */
  kill(tick: number): number {
    // A new match starts the ticks over: an earlier "last kill" is no last kill.
    const since = tick - this.lastTick;
    this.multi = since >= 0 && since <= secondsToTicks(MULTI_WINDOW) ? this.multi + 1 : 1;
    this.lastTick = tick;
    return this.multi;
  }

  /** Share of the window left at `tick` to extend the multi-kill (0: it has run out). */
  remaining(tick: number): number {
    if (this.multi === 0) return 0;
    const window = secondsToTicks(MULTI_WINDOW);
    return Math.max(0, Math.min(1, 1 - (tick - this.lastTick) / window));
  }

  death(): void {
    this.multi = 0;
    this.lastTick = -1e9;
  }
}
