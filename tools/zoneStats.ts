/**
 * Zone statistics for whole Battle Royale matches (`npm run royales`, bots-endgame): how many
 * of the last three go out to the zone, how many finals (two left) the zone decides, and how
 * many fighters got stuck outside it (out over 5 s and less than 3 m from where they were
 * 5 s before: two thirds of the zone deaths before the fix).
 */
import type { EntityState } from '../src/sim/types';
import type { World } from '../src/sim/world';

/** Ticks between two position samples, samples compared (5 s), m it must have got. */
const SAMPLE = 60;
const WINDOW = 5;
const MOVED = 3;

export class ZoneStats {
  private last3 = 0;
  private last3Zone = 0;
  private finals = 0;
  private finalsZone = 0;
  private stuck = 0;
  private outside: number[] = [];
  private trail: number[][] = [];
  private seen = new Set<number>();

  /** Before each match. */
  start(fighters: number): void {
    this.outside = new Array<number>(fighters).fill(0);
    this.trail = Array.from({ length: fighters }, () => []);
    this.seen.clear();
  }

  /** A fighter went out with `left` fighters in the match before it (the match's count + 1). */
  out(left: number, reason: string): void {
    if (left > 3) return;
    this.last3++;
    if (reason === 'zone') this.last3Zone++;
    if (left === 2) {
      this.finals++;
      if (reason === 'zone') this.finalsZone++;
    }
  }

  /** After each tick; `outside` tells whether a spot is outside the zone now. */
  observe(world: World, outside: (x: number, z: number) => boolean): void {
    const sample = world.tick % SAMPLE === 0;
    for (let e = 0; e < this.outside.length; e++) {
      const ent = world.entities[e] as EntityState | undefined;
      if (!ent?.alive) continue;
      this.outside[e] = outside(ent.pos.x, ent.pos.z) ? (this.outside[e] ?? 0) + 1 : 0;
      if (!sample) continue;
      const trail = this.trail[e] as number[];
      trail.push(ent.pos.x, ent.pos.z);
      if (trail.length > (WINDOW + 1) * 2) trail.splice(0, 2);
      if (this.seen.has(e) || (this.outside[e] ?? 0) < WINDOW * 60 || trail.length < 12) continue;
      if (Math.hypot(ent.pos.x - (trail[0] as number), ent.pos.z - (trail[1] as number)) < MOVED) {
        this.seen.add(e);
        this.stuck++;
      }
    }
  }

  report(matches: number): string {
    return (
      `zone: last 3 out to the zone ${this.last3Zone} of ${this.last3}, finals decided by the ` +
      `zone ${this.finalsZone} of ${this.finals}; stuck outside the zone ` +
      `${(this.stuck / Math.max(1, matches)).toFixed(1)} per match`
    );
  }
}
