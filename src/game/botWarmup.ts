import { Navigator } from '../bot/navigation';
import type { World } from '../sim/world';

/** Waypoint overlooks worked out per slice before the clock is looked at again. */
const SLICE = 16;

/**
 * Works out ahead what the bots ask in their first ticks, a few ms per frame while the start
 * card and the countdown show (start-stutter fix 2026-11-15: in a Battle Royale 44 bots asked
 * it all in the first tick, 50-80 ms). Their shared tables (`Navigator`) give the same answers
 * whenever they are worked out: only the time they cost moves, the match stays the same.
 * Whatever is not done when the match starts is worked out when asked, as before.
 */
export class BotWarmup {
  private nav: Navigator | null = null;
  private next = 0;
  /** Next entity whose first look around is worked out. */
  private looker = 0;
  private done = false;

  constructor(private readonly world: World) {}

  /** Works for about `ms` milliseconds (at least one step). */
  step(ms: number): void {
    if (this.done) return;
    const end = performance.now() + ms;
    const { level, config } = this.world;
    const duel = level.duel;
    if (!duel) {
      this.done = true;
      return;
    }
    // The same waypoints, boxes and eye height as the bots: the same shared tables.
    if (!this.nav) {
      this.nav = new Navigator(duel.waypoints, level.boxes, config);
      if (performance.now() >= end) return;
    }
    const nav = this.nav;
    // Each bot looks around from the waypoint nearest to it in its first tick.
    const entities = this.world.entities;
    while (this.looker < entities.length) {
      const e = entities[this.looker++];
      if (e?.alive) nav.prepareSight(nav.nearest(e.pos));
      if (performance.now() >= end) return;
    }
    while (performance.now() < end) {
      this.next = nav.prepareOverlooks(this.next, SLICE);
      if (this.next >= nav.count) {
        this.done = true;
        return;
      }
    }
  }
}
