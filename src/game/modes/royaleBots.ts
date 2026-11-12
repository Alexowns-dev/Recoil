import type { Bot } from '../../bot/bot';
import type { GameConfig } from '../../sim/config';
import { hash01 } from '../../sim/gun';
import type { EntityState, Vec3, Waypoint } from '../../sim/types';
import type { RoyaleLoot } from './royaleLoot';
import type { Circle, RoyaleZone } from './royaleZone';

/** Ticks between two errand choices of a bot (staggered by entity). */
const THINK = 30;
/** m: guns further away than this are not worth the walk. */
const LOOT_REACH = 75;
/** m a better tier is worth in walking distance. */
const TIER_PULL = 18;
/** m: a supply drop this close is worth a detour (bots hear it land). */
const DROP_REACH = 140;
/** s before the zone moves on at which a bot outside the next circle heads in. */
const ZONE_EARLY = 25;
/** s after which a bot gives up on a gun it cannot reach (upstairs, behind a wall). */
const GIVE_UP = 20;
/** m around itself a roaming bot looks for its next spot. */
const ROAM_RADIUS = 35;
/** s a roaming bot keeps its spot before it picks another. */
const ROAM = 22;

/** Per bot: what it walks to and since when. */
interface Errand {
  kind: 'none' | 'loot' | 'zone' | 'roam';
  item: number;
  since: number;
  until: number;
  spot: Vec3;
}

/**
 * Battle Royale bots on the ground (v4 M35): out of a fight each one runs an errand, by
 * priority: get into the zone (outside it, or when it moves on soon), a supply drop nearby,
 * a gun it lacks or a better one, else roam toward the next circle's middle (where fights
 * happen). The bot's own fighting is unchanged: whoever it sees, it fights. Deterministic
 * (the tick, the entity and the seed only).
 */
export class RoyaleBots {
  private readonly errands: Errand[] = [];
  /** Per bot and item: tick until which it ignores that gun (it could not reach it). */
  private readonly skip = new Map<number, number>();

  constructor(
    private readonly loot: RoyaleLoot,
    private readonly zone: RoyaleZone,
    private readonly waypoints: readonly Waypoint[],
    private readonly seed: number,
    private readonly config: GameConfig,
  ) {}

  reset(): void {
    this.errands.length = 0;
    this.skip.clear();
  }

  /** Sets `bot.errand` for a bot on the ground (`grounded`), clears it otherwise. */
  steer(bot: Bot, e: number, me: EntityState, grounded: boolean, tick: number): void {
    if (!grounded || !me.alive) {
      bot.errand = null;
      return;
    }
    const err = (this.errands[e] ??= {
      kind: 'none',
      item: -1,
      since: tick,
      until: 0,
      spot: { x: 0, y: 0, z: 0 },
    });
    // The gun it went for is gone, or it is there: think again at once.
    const lost = err.kind === 'loot' && (this.loot.items[err.item]?.taken ?? true);
    if (!lost && (tick + e * 7) % THINK !== 0) {
      bot.errand = err.kind === 'none' ? null : err.spot;
      return;
    }
    if (err.kind === 'loot' && !lost && tick - err.since > GIVE_UP * 60) {
      this.skip.set(e * 4096 + err.item, tick + 90 * 60);
    }
    this.choose(err, e, me, tick);
    bot.errand = err.kind === 'none' ? null : err.spot;
  }

  private choose(err: Errand, e: number, me: EntityState, tick: number): void {
    const zone = this.zone;
    const next = zone.next();
    const soon = zone.shrinking || (zone.ticksToNext >= 0 && zone.ticksToNext < ZONE_EARLY * 60);
    const out = zone.outside(me.pos.x, me.pos.z);
    const outNext = Math.hypot(me.pos.x - next.x, me.pos.z - next.z) > next.r * 0.85;
    if (out || (soon && outNext)) {
      const circle = soon ? next : zone.now;
      // Keep the spot it runs to while it still lies well inside (a new one each time made it
      // turn back and forth).
      const keep =
        err.kind === 'zone' &&
        Math.hypot(err.spot.x - circle.x, err.spot.z - circle.z) <= Math.max(4, circle.r * 0.6);
      if (!keep) this.into(err, circle, me, e, tick);
      return;
    }
    // Guns: a supply drop first, then whatever it lacks most, near and inside the zone.
    let best = -1;
    let bestScore = Infinity;
    const items = this.loot.items;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (!item || item.taken) continue;
      if (!this.loot.wants(me, item, this.config.rules, this.config.weapon.maxHp)) continue;
      if ((this.skip.get(e * 4096 + i) ?? -1) > tick) continue;
      const d = Math.hypot(item.pos.x - me.pos.x, item.pos.z - me.pos.z);
      const reach = item.drop ? DROP_REACH : LOOT_REACH;
      if (d > reach || zone.outside(item.pos.x, item.pos.z)) continue;
      // A gun it does not have counts double; a drop is gold and worth the run.
      const fresh = ((me.owned >> item.weapon) & 1) === 0;
      const score =
        d -
        item.tier * TIER_PULL -
        (fresh ? 25 : 0) -
        (item.drop ? 60 : 0) +
        Math.abs(item.pos.y - me.pos.y) * 3;
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
    if (best >= 0) {
      if (err.kind !== 'loot' || err.item !== best) err.since = tick;
      err.kind = 'loot';
      err.item = best;
      const item = items[best];
      if (item) Object.assign(err.spot, item.pos);
      return;
    }
    // Nothing to fetch: wander nearby inside the zone (the zone pulls everyone together later).
    if (err.kind !== 'roam' || tick > err.until) {
      const here = { x: me.pos.x, z: me.pos.z, r: ROAM_RADIUS * 2 };
      const inside = zone.outside(me.pos.x, me.pos.z) ? zone.now : here;
      this.into(err, inside, me, e, tick);
      if (zone.outside(err.spot.x, err.spot.z)) this.into(err, zone.now, me, e, tick);
      err.kind = 'roam';
      err.until = tick + ROAM * 60;
    }
  }

  /** An errand to a ground waypoint inside `circle` (its inner half), rolled per bot. */
  private into(err: Errand, circle: Circle, me: EntityState, e: number, tick: number): void {
    const r = Math.max(4, circle.r * 0.5);
    let best: Waypoint | null = null;
    let bestD = Infinity;
    for (let k = 0; k < 24; k++) {
      const w = this.waypoints[Math.floor(hash01(this.seed + tick, e, k) * this.waypoints.length)];
      if (!w || w.pos.y > 0.5) continue;
      if (Math.hypot(w.pos.x - circle.x, w.pos.z - circle.z) > r) continue;
      // Of the candidates, the one nearest to the bot (a short run in).
      const d = Math.hypot(w.pos.x - me.pos.x, w.pos.z - me.pos.z);
      if (d < bestD) {
        bestD = d;
        best = w;
      }
    }
    err.kind = 'zone';
    err.since = tick;
    if (best) Object.assign(err.spot, best.pos);
    else Object.assign(err.spot, { x: circle.x, y: 0, z: circle.z });
  }
}
