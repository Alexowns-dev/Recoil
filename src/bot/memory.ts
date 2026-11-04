import { secondsToTicks } from '../sim/config';
import type { Prng } from '../sim/prng';
import { SimEventKind, type EntityState, type SimEvent, type ShotEvent } from '../sim/types';
import type { World } from '../sim/world';

/** m a shot is heard from (scaled by the bot's awareness): across a large arena. */
const HEAR_SHOT = 80;
/** m sprint steps and landings are heard from. */
const HEAR_STEP = 13;
/** m/s on the ground that counts as loud running (sprint is 7.4, walk 5.6). */
const LOUD_SPEED = 6.4;
/** Ticks between two footstep checks (a step every ~0.3 s). */
const STEP_TICKS = 18;
/** s a sighting is extrapolated along the last velocity, at most. */
const PREDICT_TIME = 1.2;
/** s after which an unconfirmed position is forgotten. */
const FORGET_TIME = 9;

/**
 * What a bot knows about its opponent (M22): exact while it sees it, otherwise the last
 * sighting extrapolated a moment along its velocity, or a noisy guess from what it heard
 * (shots, sprint steps, landings) or from where a hit came from. No wallhack: it never
 * reads the hidden position otherwise.
 */
export class BotMemory {
  /** Last known position (exact or heard) and velocity (zero when heard). */
  readonly pos = { x: 0, y: 0, z: 0 };
  readonly vel = { x: 0, y: 0, z: 0 };
  known = false;
  /** The last information was a sighting (not a sound). */
  sighted = false;
  /** Tick of the last information. */
  infoTick = -1;
  /** Bumped on every new information (a sound or a new sighting): plans change. */
  version = 0;

  reset(): void {
    this.known = false;
    this.sighted = false;
    this.infoTick = -1;
  }

  /** Seconds since the last information (Infinity if none). */
  age(tick: number): number {
    return this.known ? (tick - this.infoTick) / 60 : Infinity;
  }

  /** Where the opponent probably is now, written into `out`. */
  estimate(tick: number, out: { x: number; y: number; z: number }): void {
    const t = Math.min(this.age(tick), PREDICT_TIME);
    out.x = this.pos.x + this.vel.x * t;
    out.y = this.pos.y;
    out.z = this.pos.z + this.vel.z * t;
  }

  /** Per tick, before deciding: take in what it sees and hears. */
  update(
    world: World,
    me: EntityState,
    selfIndex: number,
    foeIndex: number,
    visible: boolean,
    awareness: number,
    rng: Prng,
  ): void {
    const foe = world.entities[foeIndex] as EntityState;
    const tick = world.tick;
    if (this.known && (tick - this.infoTick) / 60 > FORGET_TIME) this.known = false;
    if (!foe.alive) {
      this.known = false;
      return;
    }
    if (visible) {
      if (!this.sighted || !this.known || tick - this.infoTick > 1) this.version++;
      this.set(foe.pos.x, foe.pos.y, foe.pos.z, tick, true);
      this.vel.x = foe.vel.x;
      this.vel.z = foe.vel.z;
      return;
    }
    // Shots of the last tick: the opponent's are loud.
    for (let i = 0; i < world.shotCount; i++) {
      const s = world.shots[i] as ShotEvent;
      if (s.shooter !== foeIndex || s.pierced) continue;
      this.hear(s.origin.x, s.origin.y - 1.6, s.origin.z, me, HEAR_SHOT * awareness, tick, rng);
    }
    // Landings and sprint steps nearby; a hit from the opponent tells roughly where it
    // stands (like the player's hit direction marker).
    for (let i = 0; i < world.eventCount; i++) {
      const e = world.events[i] as SimEvent;
      if (e.kind === SimEventKind.damage && e.entity === selfIndex && e.other === foeIndex) {
        this.hear(foe.pos.x, foe.pos.y, foe.pos.z, me, Infinity, tick, rng);
      }
      if (e.entity === foeIndex && e.kind === SimEventKind.land && e.value > 4) {
        this.hear(foe.pos.x, foe.pos.y, foe.pos.z, me, HEAR_STEP * awareness * 1.3, tick, rng);
      }
    }
    const speed = Math.hypot(foe.vel.x, foe.vel.z);
    if (foe.onGround && !foe.crouched && speed > LOUD_SPEED && tick % STEP_TICKS === 0) {
      this.hear(foe.pos.x, foe.pos.y, foe.pos.z, me, HEAR_STEP * awareness, tick, rng);
    }
  }

  /**
   * A teammate sees the opponent at (x, y, z) (v3 M28 callouts, like a ping on the
   * minimap): known about as well as a near sound. Its own recent sighting wins. Plans
   * change only when the news is fresh, not on every repeated callout.
   */
  tell(x: number, y: number, z: number, tick: number, rng: Prng): void {
    if (this.sighted && this.known && tick - this.infoTick < secondsToTicks(1.5)) return;
    const stale = !this.known || tick - this.infoTick > secondsToTicks(2);
    if (stale) this.version++;
    this.set(x + rng.spread(2), y, z + rng.spread(2), tick, false);
    this.vel.x = 0;
    this.vel.z = 0;
  }

  /** A sound at (x, y, z): known only roughly, the further the rougher. */
  private hear(
    x: number,
    y: number,
    z: number,
    me: EntityState,
    radius: number,
    tick: number,
    rng: Prng,
  ): void {
    const d = Math.hypot(x - me.pos.x, z - me.pos.z);
    if (d > radius) return;
    // A recent sighting is better than a sound.
    if (this.sighted && this.known && tick - this.infoTick < secondsToTicks(1.5)) return;
    const blur = 1 + d * 0.12;
    this.version++;
    this.set(x + rng.spread(blur), y, z + rng.spread(blur), tick, false);
    this.vel.x = 0;
    this.vel.z = 0;
  }

  private set(x: number, y: number, z: number, tick: number, sighted: boolean): void {
    this.pos.x = x;
    this.pos.y = y;
    this.pos.z = z;
    this.known = true;
    this.sighted = sighted;
    this.infoTick = tick;
  }
}
