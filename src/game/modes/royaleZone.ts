import { secondsToTicks, type RulesConfig } from '../../sim/config';
import { hash01 } from '../../sim/gun';
import type { GroundGrid, Waypoint } from '../../sim/types';
import { endSpots } from './royaleEndSpots';

/** A circle on the map (x, z, radius in m). */
export interface Circle {
  x: number;
  z: number;
  r: number;
}

/** Each circle's radius is this share of the one before; the last closes completely. */
const SHRINK = 0.55;

/**
 * The shrinking zone of a Battle Royale (v4 M34). It holds still for `royaleZoneStart` s,
 * then for each phase it shrinks in `royaleZoneShrink` s onto the next circle and holds
 * there for `royaleZoneHold` s. Each next circle lies inside the one before, centred on a
 * ground waypoint, and heads for an end spot the seed picks anywhere on the map's dry, open
 * land (island life: before, every other match closed in the town). Pure and tick-based.
 */
export class RoyaleZone {
  readonly circles: Circle[] = [];
  /** The circle now (updated by `update`). */
  readonly now: Circle = { x: 0, z: 0, r: 0 };
  /** Phase now: 0 before the first shrink; the index of the circle it heads for. */
  phase = 0;
  shrinking = false;
  /** Ticks until the next change (a shrink starts or ends); -1 when closed. */
  ticksToNext = 0;
  /** Where the last circle closes (a ground waypoint on dry land), set by `reset`. */
  readonly end = { x: 0, z: 0 };
  private startTick = 0;
  private readonly choice: number[] = [];

  constructor(readonly rules: RulesConfig) {}

  /**
   * New circles for a match starting at `tick`; the first is `middle`. The end spot is picked
   * first from the seed (a square of the map, then a spot in it, see royaleEndSpots), then
   * each circle moves toward it: it lies inside the one before, keeps the end well inside,
   * and is centred on a ground waypoint (bots run for a small circle's middle). `grid` tells
   * water from land.
   */
  reset(
    tick: number,
    middle: Circle,
    waypoints: readonly Waypoint[],
    seed: number,
    grid?: GroundGrid,
  ): void {
    this.startTick = tick;
    this.circles.length = 0;
    this.circles.push({ ...middle });
    const spots = endSpots(waypoints, grid, middle, middle.r);
    const square = spots.squares[Math.floor(hash01(seed, 71, 0) * spots.squares.length)];
    const pick = square?.[Math.floor(hash01(seed, 71, 1) * square.length)];
    const end = pick !== undefined ? (waypoints[pick] as Waypoint).pos : middle;
    this.end.x = end.x;
    this.end.z = end.z;
    const phases = this.rules.royaleZonePhases;
    for (let k = 1; k < phases; k++) {
      const prev = this.circles[k - 1] as Circle;
      const r = prev.r * SHRINK;
      // Inside the circle before. A rolled waypoint near enough to the end that the end
      // itself could be the next middle; if the end is still too far for that, the waypoint
      // nearest to it (the zone catches up).
      const room = prev.r - r;
      const keep = r * (1 - SHRINK);
      this.choice.length = 0;
      let nearest = -1;
      let nearestD = r;
      for (const w of spots.ground) {
        const p = (waypoints[w] as Waypoint).pos;
        if (Math.hypot(p.x - prev.x, p.z - prev.z) > room) continue;
        const d = Math.hypot(p.x - end.x, p.z - end.z);
        if (d <= keep) this.choice.push(w);
        if (d < nearestD) {
          nearestD = d;
          nearest = w;
        }
      }
      let i = this.choice[Math.floor(hash01(seed, 72, k) * this.choice.length)];
      if (i === undefined && nearest >= 0) i = nearest;
      if (i !== undefined) {
        const p = (waypoints[i] as Waypoint).pos;
        this.circles.push({ x: p.x, z: p.z, r });
      } else if (Math.hypot(end.x - prev.x, end.z - prev.z) <= room) {
        this.circles.push({ x: end.x, z: end.z, r });
      } else {
        // No waypoint fits (a map with few): straight toward the end, just far enough.
        const d = Math.hypot(end.x - prev.x, end.z - prev.z);
        const go = d > 0 ? Math.max(0, d - r * 0.9) / d : 0;
        this.circles.push({
          x: prev.x + (end.x - prev.x) * go,
          z: prev.z + (end.z - prev.z) * go,
          r,
        });
      }
    }
    this.circles.push({ x: end.x, z: end.z, r: 0 });
    this.update(tick);
  }

  /** The zone at `tick`. */
  update(tick: number): void {
    const { rules } = this;
    const start = secondsToTicks(rules.royaleZoneStart);
    const shrink = secondsToTicks(rules.royaleZoneShrink);
    const hold = secondsToTicks(rules.royaleZoneHold);
    const t = tick - this.startTick;
    const last = this.circles.length - 1;
    let from = this.circles[0] as Circle;
    let to = from;
    let k = 0;
    let into = t - start;
    this.shrinking = false;
    if (into < 0) {
      this.ticksToNext = -into;
    } else {
      k = Math.min(last, Math.floor(into / (shrink + hold)) + 1);
      into -= (k - 1) * (shrink + hold);
      from = this.circles[k - 1] as Circle;
      to = this.circles[k] as Circle;
      if (into < shrink) {
        this.shrinking = true;
        this.ticksToNext = shrink - into;
      } else {
        from = to;
        this.ticksToNext = k === last ? -1 : shrink + hold - into;
      }
    }
    const a = this.shrinking ? into / shrink : 1;
    this.phase = k;
    this.now.x = from.x + (to.x - from.x) * a;
    this.now.z = from.z + (to.z - from.z) * a;
    this.now.r = from.r + (to.r - from.r) * a;
  }

  /** The circle the zone heads for next (the current one once it is closed). */
  next(): Circle {
    const i = Math.min(this.circles.length - 1, this.shrinking ? this.phase : this.phase + 1);
    return this.circles[i] as Circle;
  }

  outside(x: number, z: number): boolean {
    return Math.hypot(x - this.now.x, z - this.now.z) > this.now.r;
  }

  /** HP per second outside in the current phase. */
  damage(): number {
    return (
      this.rules.royaleZoneDamage + this.rules.royaleZoneDamageStep * Math.max(0, this.phase - 1)
    );
  }
}
