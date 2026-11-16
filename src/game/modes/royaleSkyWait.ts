import type { Bot } from '../../bot/bot';
import { hash01 } from '../../sim/gun';
import type { EntityState, Vec3 } from '../../sim/types';

/** Spots drawn per choice; the least crowded wins (ties: the draw order). */
const DRAWS = 8;
/** m around a spot within which another bot's spot makes it crowded. */
const CROWD = 4;
/** s a bot stands where it started before its first walk (rolled 0..this per bot). */
const FIRST_WAIT = 3;
/** s a bot stays at a spot before it picks another (rolled between the two per visit). */
const STAY_MIN = 2;
const STAY_MAX = 8;
/** s before its jump at which a bot walks to the rim on its landing spot's side. */
const RIM_EARLY = 4;
/** Rim spots (most toward its landing spot) it rolls among, so two bots aiming the same way do not share one. */
const RIM_PICK = 5;

/**
 * Bots waiting on the sky island before their jump (playtest 2026-11-16: "at the start the
 * bots on the platform all run to the same spot"). Before, they saw each other, went into
 * fight modes and walked toward the ground waypoint under the island, so all bunched at one
 * rim. Now each bot strolls between free spots of the island's top, rolled from the seed and
 * away from the spots the others picked, stays a rolled while at each, and shortly before its
 * jump walks to the rim on the side of its landing spot. Nobody fights up there (everyone is
 * protected). Deterministic: the seed, the entity and the tick only.
 */
export class SkyWait {
  /** Per entity: the index of its spot (-1 none yet), and the tick of its next choice. */
  private readonly spot: number[] = [];
  private readonly next: number[] = [];
  private readonly visits: number[] = [];
  private readonly rim: boolean[] = [];
  private readonly start: Vec3[] = [];

  constructor(
    private readonly spots: readonly Vec3[],
    private readonly seed: number,
    private readonly sky: { x: number; z: number },
  ) {}

  /**
   * Sets the bot's walk for this tick on the sky island: `leaveIn` ticks to its jump (-1: it
   * goes when everyone is thrown off), `toX`/`toZ` its landing spot.
   */
  steer(
    bot: Bot,
    e: number,
    me: EntityState,
    tick: number,
    leaveIn: number,
    toX: number,
    toZ: number,
  ): void {
    bot.errandUrgent = false;
    bot.keepIn = null;
    bot.zoneHurts = false;
    bot.sightRange = 0;
    bot.errandDirect = true;
    if (this.spots.length === 0) {
      bot.errand = null;
      return;
    }
    if (this.next[e] === undefined) {
      this.spot[e] = -1;
      this.visits[e] = 0;
      this.rim[e] = false;
      this.next[e] = tick + Math.floor(hash01(this.seed, e, 401) * FIRST_WAIT * 60);
    }
    if (leaveIn >= 0 && leaveIn < RIM_EARLY * 60 && !this.rim[e]) {
      this.rim[e] = true;
      this.spot[e] = this.toRim(e, toX, toZ);
      this.next[e] = Infinity;
    } else if (tick >= (this.next[e] as number)) {
      const v = (this.visits[e] as number) + 1;
      this.visits[e] = v;
      this.spot[e] = this.pick(e, v, me);
      const stay = STAY_MIN + hash01(this.seed, e, 500 + v) * (STAY_MAX - STAY_MIN);
      // The way there counts too: about 6 m/s on foot.
      const s = this.spots[this.spot[e] as number] as Vec3;
      const walk = Math.hypot(s.x - me.pos.x, s.z - me.pos.z) / 6;
      this.next[e] = tick + Math.round((walk + stay) * 60);
    }
    // Not yet walking: it stands where it started (the bot stands still within THERE m).
    const i = this.spot[e] as number;
    bot.errand = (i >= 0 ? this.spots[i] : undefined) ?? (this.start[e] ??= { ...me.pos });
  }

  /** A spot rolled for the bot's visit `v`: of a few draws, the one fewest others chose. */
  private pick(e: number, v: number, me: EntityState): number {
    let best = -1;
    let bestCrowd = Infinity;
    for (let k = 0; k < DRAWS; k++) {
      const i = Math.floor(hash01(this.seed + v * 7919, e, 410 + k) * this.spots.length);
      const s = this.spots[i] as Vec3;
      // Not where it stands already.
      if (Math.hypot(s.x - me.pos.x, s.z - me.pos.z) < CROWD) continue;
      let crowd = 0;
      for (let o = 0; o < this.spot.length; o++) {
        const j = this.spot[o];
        if (o === e || j === undefined || j < 0) continue;
        const t = this.spots[j] as Vec3;
        if (Math.hypot(t.x - s.x, t.z - s.z) < CROWD) crowd++;
      }
      if (crowd < bestCrowd) {
        bestCrowd = crowd;
        best = i;
      }
    }
    return best >= 0 ? best : (this.spot[e] as number);
  }

  /** A spot on the rim toward (toX, toZ): rolled among the few that face it most. */
  private toRim(e: number, toX: number, toZ: number): number {
    const dx = toX - this.sky.x;
    const dz = toZ - this.sky.z;
    const len = Math.hypot(dx, dz) || 1;
    const top: number[] = [];
    const reach: number[] = [];
    this.spots.forEach((s, i) => {
      const r = ((s.x - this.sky.x) * dx + (s.z - this.sky.z) * dz) / len;
      let k = top.length;
      while (k > 0 && (reach[k - 1] as number) < r) k--;
      if (k >= RIM_PICK) return;
      top.splice(k, 0, i);
      reach.splice(k, 0, r);
      top.length = Math.min(top.length, RIM_PICK);
      reach.length = top.length;
    });
    return top[Math.floor(hash01(this.seed, e, 420) * top.length)] ?? -1;
  }
}
