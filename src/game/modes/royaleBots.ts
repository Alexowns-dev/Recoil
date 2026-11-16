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
/** s before the zone moves on at which a bot outside the next circle heads in (at least). */
const ZONE_EARLY = 25;
/**
 * m/s a bot is reckoned to make on its way in, and s it keeps in hand (a rat less): it leaves
 * when the time left gets short for the way (bots-endgame: the end zone may close anywhere on
 * the island, 200-400 m away, and bots left 25 s before, too late).
 */
const ZONE_PACE = 5;
const ZONE_SPARE = 15;
const ZONE_SPARE_RAT = 5;
/** Fighters left from which a rat stops waiting on the zone's edge (the last fights). */
const RAT_FINAL = 5;
/** s after which a bot gives up on a gun it cannot reach (upstairs, behind a wall). */
const GIVE_UP = 20;
/** m around itself a roaming bot looks for its next spot. */
const ROAM_RADIUS = 35;
/** s a roaming bot keeps its spot before it picks another. */
const ROAM = 22;

/**
 * How a bot plays a Battle Royale (v4 M37 playtest: "more tactical, many types of bots, like
 * real Battle Royale games"). Each is rolled once per match from the seed.
 * - looter: gathers everything first, fights only what comes close.
 * - hunter: once armed, goes where the shooting is and to supply drops.
 * - sniper: once it has a rifle, takes a high spot inside the zone and holds it.
 * - camper: once armed, holds a house inside the next circle until the zone moves it.
 * - rat: avoids fights, keeps to the zone's edge, moves late; shoots when found.
 */
export type RoyaleStyle = 'looter' | 'hunter' | 'sniper' | 'camper' | 'rat';
const STYLES: readonly [RoyaleStyle, number][] = [
  ['looter', 0.3],
  ['hunter', 0.25],
  ['sniper', 0.15],
  ['camper', 0.18],
  ['rat', 0.12],
];

/** m within which each style notices and opens fire on an opponent (hit: it answers anyway). */
export const STYLE_SIGHT: Record<RoyaleStyle, number> = {
  looter: 90,
  hunter: 150,
  sniper: 230,
  camper: 140,
  rat: 60,
};

/**
 * 0..1: how careful each style fights (bot milestone): a careful bot peeks more, pushes
 * less and breaks off a fight it is losing (see src/bot/engage.ts).
 */
export const STYLE_CAUTION: Record<RoyaleStyle, number> = {
  looter: 0.45,
  hunter: 0.05,
  sniper: 0.5,
  camper: 0.35,
  rat: 0.9,
};

/** s a heard shot stays worth a hunter's walk. */
const NOISE_LIFE = 15;
/** m: shots further away than this are not heard (a hunter's lead). */
const NOISE_REACH = 200;
/**
 * Third parties (bot milestone): an armed looter goes after a fight it hears this often per
 * choice, from this close; it stops this far short of the shots (a hunter closer) and
 * joins from the edge of the fight.
 */
const LOOTER_JOINS = 0.35;
const LOOTER_REACH = 90;
const STANDOFF_LOOTER = 22;
const STANDOFF_HUNTER = 12;
/** s a sniper or camper holds its spot before it picks another (the zone may move it sooner). */
const HOLD = 40;

/** Per bot: what it walks to and since when. */
interface Errand {
  kind: 'none' | 'loot' | 'zone' | 'roam' | 'noise' | 'perch' | 'house';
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
  /** Per entity: its style. */
  readonly styles: RoyaleStyle[] = [];
  /** Fighters still in the match (set by the match each tick). */
  alive = Infinity;
  /** Recent shots: where and when (a hunter's leads). */
  private readonly noiseX = new Float64Array(32);
  private readonly noiseZ = new Float64Array(32);
  private readonly noiseAt = new Int32Array(32).fill(-1e9);
  private noiseNext = 0;
  /** Waypoints up high (roofs, towers, walls) and spots inside houses, for snipers and campers. */
  private readonly high: Waypoint[];
  private readonly houses: Vec3[];

  constructor(
    private readonly loot: RoyaleLoot,
    private readonly zone: RoyaleZone,
    private readonly waypoints: readonly Waypoint[],
    private readonly seed: number,
    private readonly config: GameConfig,
    houseSpots: readonly Vec3[] = [],
  ) {
    this.high = waypoints.filter((w) => w.pos.y > 3);
    this.houses = [...houseSpots];
  }

  /** The style of entity `e` (rolled from the seed on first ask). */
  styleOf(e: number): RoyaleStyle {
    let s = this.styles[e];
    if (!s) {
      let roll = hash01(this.seed, e, 77);
      s = 'looter';
      for (const [name, share] of STYLES) {
        if (roll < share) {
          s = name;
          break;
        }
        roll -= share;
      }
      this.styles[e] = s;
    }
    return s;
  }

  /** A shot was fired here (hunters go after it). */
  noise(x: number, z: number, tick: number): void {
    const i = this.noiseNext;
    this.noiseX[i] = x;
    this.noiseZ[i] = z;
    this.noiseAt[i] = tick;
    this.noiseNext = (i + 1) % this.noiseAt.length;
  }

  reset(): void {
    this.errands.length = 0;
    this.skip.clear();
  }

  /** Sets `bot.errand` for a bot on the ground (`grounded`), clears it otherwise. */
  steer(bot: Bot, e: number, me: EntityState, grounded: boolean, tick: number): void {
    bot.errandDirect = false;
    if (!grounded || !me.alive) {
      bot.errand = null;
      bot.errandUrgent = false;
      bot.keepIn = null;
      bot.zoneHurts = false;
      return;
    }
    // Its retreats look for cover inside the zone (the next circle once it is near).
    const zone = this.zone;
    const near = zone.shrinking || (zone.ticksToNext >= 0 && zone.ticksToNext < ZONE_EARLY * 60);
    bot.keepIn = near ? zone.next() : zone.now;
    bot.zoneHurts = zone.outside(me.pos.x, me.pos.z);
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
      bot.errandUrgent = this.urgent(err, me);
      return;
    }
    if (err.kind === 'loot' && !lost && tick - err.since > GIVE_UP * 60) {
      this.skip.set(e * 4096 + err.item, tick + 90 * 60);
    }
    this.choose(err, e, me, tick);
    bot.errand = err.kind === 'none' ? null : err.spot;
    bot.errandUrgent = this.urgent(err, me);
  }

  /**
   * A zone run that cannot wait for a fight: outside the zone, outside the next while it
   * shrinks, or the way into the next takes about all the time left.
   */
  private urgent(err: Errand, me: EntityState): boolean {
    if (err.kind !== 'zone') return false;
    const zone = this.zone;
    if (zone.outside(me.pos.x, me.pos.z)) return true;
    const next = zone.next();
    const off = Math.hypot(me.pos.x - next.x, me.pos.z - next.z) > next.r;
    return off && (zone.shrinking || this.tight(me, ZONE_SPARE_RAT));
  }

  /** s it takes to walk into the next circle (its `margin` share), from where it is. */
  private wayIn(me: EntityState, margin: number): number {
    const next = this.zone.next();
    const d = Math.hypot(me.pos.x - next.x, me.pos.z - next.z) - next.r * margin;
    return Math.max(0, d) / ZONE_PACE;
  }

  /** The zone moves on before it could walk in with `spare` s in hand. */
  private tight(me: EntityState, spare: number, margin = 0.85): boolean {
    const left = this.zone.ticksToNext;
    return left >= 0 && left < (this.wayIn(me, margin) + spare) * 60;
  }

  private choose(err: Errand, e: number, me: EntityState, tick: number): void {
    const zone = this.zone;
    const next = zone.next();
    const out = zone.outside(me.pos.x, me.pos.z);
    // A rat waits on the zone's edge as long as it can, but not in the last fights; the
    // others go in early, earlier the further they have to go.
    const style = this.alive <= RAT_FINAL ? 'looter' : this.styleOf(e);
    const margin = style === 'rat' ? 0.97 : 0.85;
    const soon =
      zone.shrinking ||
      (zone.ticksToNext >= 0 && zone.ticksToNext < ZONE_EARLY * 60) ||
      this.tight(me, ZONE_SPARE, margin);
    const outNext = Math.hypot(me.pos.x - next.x, me.pos.z - next.z) > next.r * margin;
    const late = style === 'rat' ? zone.shrinking || this.tight(me, ZONE_SPARE_RAT, margin) : soon;
    if (out || (late && outNext)) {
      const circle = soon ? next : zone.now;
      // Keep the spot it runs to while it still lies well inside (a new one each time made it
      // turn back and forth).
      const keep =
        err.kind === 'zone' &&
        Math.hypot(err.spot.x - circle.x, err.spot.z - circle.z) <= Math.max(4, circle.r * 0.6);
      if (!keep) this.into(err, circle, me, e, tick);
      return;
    }
    const armed = this.armed(me);
    // Hunters, once armed, go where it is loud (and to drops, below).
    // ...and armed looters now and then, from nearer (bot milestone: third parties).
    const hunter = style === 'hunter' && armed >= 2;
    const joins =
      style === 'looter' && armed >= 2 && hash01(this.seed + tick, e, 91) < LOOTER_JOINS;
    if (hunter || joins) {
      const lead = this.lead(me, tick, hunter ? NOISE_REACH : LOOTER_REACH);
      if (lead) {
        // Stop short of the shots: it arrives at the edge of the fight, not in its middle.
        const d = Math.hypot(lead.x - me.pos.x, lead.z - me.pos.z);
        const standoff = hunter ? STANDOFF_HUNTER : STANDOFF_LOOTER;
        const k = d > standoff ? standoff / d : 0;
        lead.x += (me.pos.x - lead.x) * k;
        lead.z += (me.pos.z - lead.z) * k;
        err.kind = 'noise';
        err.since = tick;
        Object.assign(err.spot, lead);
        return;
      }
    }
    // Snipers with a rifle and campers with two guns take a spot and hold it.
    const hasRifle = ((me.owned >> 1) & 1) === 1;
    if ((style === 'sniper' && hasRifle) || (style === 'camper' && armed >= 2)) {
      const kind = style === 'sniper' ? 'perch' : 'house';
      const fresh = err.kind !== kind || tick > err.until || zone.outside(err.spot.x, err.spot.z);
      if (fresh && this.hold(err, kind, me, e, tick)) return;
      if (!fresh) return;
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
      // Looters search further; a rat does not run to drops (everyone else does).
      const reach = item.drop
        ? style === 'rat'
          ? 0
          : DROP_REACH
        : LOOT_REACH * (style === 'looter' ? 1.5 : 1);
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

  /** How many slots hold a gun with rounds (loaded or in reserve). */
  private armed(me: EntityState): number {
    let n = 0;
    for (let s = 0; s < 3; s++) {
      const w = me.slotWeapons[s] ?? -1;
      if (w < 0) continue;
      const loaded = s === me.slot ? (me.ammo[w] ?? 0) : (me.slotAmmo[s] ?? 0);
      if (loaded > 0 || (me.reserve[w] ?? 0) > 0) n++;
    }
    return n;
  }

  /** The nearest fresh shot it heard, inside the zone. */
  private lead(me: EntityState, tick: number, reach: number): Vec3 | null {
    let best = -1;
    let bestD = reach;
    for (let i = 0; i < this.noiseAt.length; i++) {
      if (tick - (this.noiseAt[i] as number) > NOISE_LIFE * 60) continue;
      const d = Math.hypot(
        (this.noiseX[i] as number) - me.pos.x,
        (this.noiseZ[i] as number) - me.pos.z,
      );
      if (d < 8 || d > bestD) continue;
      if (this.zone.outside(this.noiseX[i] as number, this.noiseZ[i] as number)) continue;
      bestD = d;
      best = i;
    }
    return best < 0
      ? null
      : { x: this.noiseX[best] as number, y: 0, z: this.noiseZ[best] as number };
  }

  /** A spot to hold: up high (sniper) or in a house (camper), inside the next circle, near it. */
  private hold(
    err: Errand,
    kind: 'perch' | 'house',
    me: EntityState,
    e: number,
    tick: number,
  ): boolean {
    const next = this.zone.next();
    const r = Math.max(10, next.r * 0.8);
    const list: readonly { x: number; y: number; z: number }[] =
      kind === 'perch' ? this.high.map((w) => w.pos) : this.houses;
    let best: { x: number; y: number; z: number } | null = null;
    let bestD = 160;
    for (let k = 0; k < 40 && list.length > 0; k++) {
      const p = list[Math.floor(hash01(this.seed + tick, e, 200 + k) * list.length)];
      if (!p || Math.hypot(p.x - next.x, p.z - next.z) > r) continue;
      const d = Math.hypot(p.x - me.pos.x, p.z - me.pos.z);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    if (!best) return false;
    err.kind = kind;
    err.since = tick;
    err.until = tick + HOLD * 60;
    Object.assign(err.spot, best);
    return true;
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
