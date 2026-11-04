import { secondsToTicks } from '../sim/config';

/**
 * s between kills that still count as one multi-kill (double, triple ...), as in most
 * shooters (v3 M31 playtest).
 */
export const MULTI_WINDOW = 4;
/** Kills in one life that make a streak, with its own sound. */
export const SPREE_KILLS = 5;

/**
 * The local player's kill streaks (v3 M31): kills within `MULTI_WINDOW` of each other
 * make a multi-kill; kills without dying a spree. By sim tick, so replays sound the same.
 */
export class KillStreak {
  /** Kills in the current multi-kill (1 = a single kill). */
  multi = 0;
  /** Kills since the last death. */
  spree = 0;
  private lastTick = -1e9;

  /** An own kill at `tick`: returns the multi-kill count. */
  kill(tick: number): number {
    this.multi = tick - this.lastTick <= secondsToTicks(MULTI_WINDOW) ? this.multi + 1 : 1;
    this.lastTick = tick;
    this.spree++;
    return this.multi;
  }

  /** The spree reached a mark this kill (every `SPREE_KILLS`). */
  get spreeMark(): boolean {
    return this.spree > 0 && this.spree % SPREE_KILLS === 0;
  }

  death(): void {
    this.multi = 0;
    this.spree = 0;
    this.lastTick = -1e9;
  }
}
