import { secondsToTicks, type RulesConfig } from '../../sim/config';
import { hash01 } from '../../sim/gun';
import type { Waypoint } from '../../sim/types';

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
 * there for `royaleZoneHold` s. Each next circle lies inside the one before, centered on a
 * waypoint of the map (land a fighter can reach), picked from the seed. Pure and tick-based.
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
  private startTick = 0;

  constructor(readonly rules: RulesConfig) {}

  /** New circles for a match starting at `tick`, covering everything within `radius` of the middle. */
  reset(tick: number, middle: Circle, waypoints: readonly Waypoint[], seed: number): void {
    this.startTick = tick;
    this.circles.length = 0;
    this.circles.push({ ...middle });
    const ground = waypoints.filter((w) => w.pos.y < 0.5);
    const phases = this.rules.royaleZonePhases;
    for (let k = 1; k <= phases; k++) {
      const prev = this.circles[k - 1] as Circle;
      const r = k === phases ? 0 : prev.r * SHRINK;
      let x = prev.x;
      let z = prev.z;
      const room = prev.r - r;
      for (let tries = 0; tries < 40; tries++) {
        const w = ground[Math.floor(hash01(seed, k, tries) * ground.length)];
        if (!w) break;
        if (Math.hypot(w.pos.x - prev.x, w.pos.z - prev.z) <= room * 0.9) {
          x = w.pos.x;
          z = w.pos.z;
          break;
        }
      }
      this.circles.push({ x, z, r });
    }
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
