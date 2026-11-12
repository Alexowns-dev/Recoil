import { canSee } from '../../bot/perception';
import { secondsToTicks } from '../../sim/config';
import { hash01 } from '../../sim/gun';
import { healKiller } from '../../sim/weapon';
import type { World } from '../../sim/world';
import {
  SimEventKind,
  type DuelDef,
  type EntityState,
  type SimEvent,
  type SpawnPoint,
} from '../../sim/types';
import type { Bot } from '../../bot/bot';
import type { GameMode, Session } from '../session';

/** m: never spawn closer than this to a living opponent, even out of sight. */
const MIN_SPAWN_DIST = 14;
/** s: a ring-out counts for whoever hit the faller within this time. */
const RING_OUT_CREDIT = 5;
const PROBE = { pos: { x: 0, y: 0, z: 0 }, alive: true } as EntityState;
const WEIGHTS = new Float64Array(64);
const HIDDEN = new Float64Array(64);

export type BrawlReason = 'kill' | 'ringOut' | 'fall' | 'zone';

/** One fighter's standing. */
export interface BrawlScore {
  entity: number;
  kills: number;
  deaths: number;
}

/**
 * Brawl (v2 M24): everyone against everyone. Fighters are the player (entity 0) and the
 * bots (from `session.firstBot`). A kill scores for the shooter; a ring-out for whoever
 * hit the faller in the last few seconds (otherwise it is only a death). The fallen
 * respawn after a delay at a spawn no living opponent can see, briefly protected. Ends at
 * `rules.brawlKills` or after `rules.brawlDuration`. Tick-based and deterministic.
 */
export class BrawlMode implements GameMode {
  readonly scores: BrawlScore[] = [];
  /** Goes up with every score change (the HUD re-sorts only then). */
  version = 0;
  finished = false;
  endTick = 0;
  private readonly respawnAt: number[] = [];
  private readonly protectedUntil: number[] = [];
  /** Per fighter: who hit it last, and when. */
  protected readonly lastHitBy: number[] = [];
  protected readonly lastHitAt: number[] = [];

  /** `killer` scored against `victim` (killer -1: a fall without credit). */
  onScore: ((killer: number, victim: number, reason: BrawlReason) => void) | null = null;
  onFinish: ((scores: readonly BrawlScore[]) => void) | null = null;
  /** A fighter reappeared facing `yaw`. */
  onRespawn: ((entity: number, yaw: number) => void) | null = null;

  constructor(
    readonly arena: DuelDef,
    protected seed = 0,
  ) {}

  /** Before the bots think (Battle Royale gives them errands); nothing in a Brawl. */
  steerBots(_session: Session, _botFor: (entity: number) => Bot | null): void {}

  reseed(seed: number): void {
    this.seed = seed;
  }

  /** Entity indices of all fighters (player first). */
  fighters(session: Session): number[] {
    const out = [0];
    for (let i = session.firstBot; i < session.world.entities.length; i++) out.push(i);
    return out;
  }

  ticksLeft(now: number): number {
    return Math.max(0, this.endTick - now);
  }

  /** Standings, best first (kills, then fewer deaths, then entity order). */
  ranking(): BrawlScore[] {
    return [...this.scores].sort(
      (a, b) => b.kills - a.kills || a.deaths - b.deaths || a.entity - b.entity,
    );
  }

  scoreOf(entity: number): BrawlScore | undefined {
    for (const s of this.scores) if (s.entity === entity) return s;
    return undefined;
  }

  reset(session: Session): void {
    const { world } = session;
    this.finished = false;
    this.endTick = world.tick + secondsToTicks(world.config.rules.brawlDuration);
    this.scores.length = 0;
    this.version++;
    for (const e of this.fighters(session)) {
      this.scores.push({ entity: e, kills: 0, deaths: 0 });
      this.respawnAt[e] = -1;
      this.protectedUntil[e] = -1;
      this.lastHitBy[e] = -1;
      this.lastHitAt[e] = -1e9;
    }
    // Everyone starts at a different spawn (out of the arena first, so none blocks one).
    for (const e of this.fighters(session)) (world.entities[e] as EntityState).alive = false;
    for (const e of this.fighters(session)) this.spawn(session, e, false);
  }

  afterTick(session: Session): void {
    if (this.finished) return;
    const { world, level } = session;
    const delay = secondsToTicks(world.config.rules.brawlRespawnDelay);
    const credit = secondsToTicks(RING_OUT_CREDIT);

    for (let i = 0; i < world.eventCount; i++) {
      const e = world.events[i] as SimEvent;
      if (e.kind === SimEventKind.damage && e.other >= 0 && e.other !== e.entity) {
        this.lastHitBy[e.entity] = e.other;
        this.lastHitAt[e.entity] = world.tick;
      }
      if (e.kind !== SimEventKind.kill || !this.isFighter(e.entity)) continue;
      const killer = this.isFighter(e.other) && e.other !== e.entity ? e.other : -1;
      this.score(world, killer, e.entity, 'kill');
      this.respawnAt[e.entity] = world.tick + delay;
    }

    for (const s of this.scores) {
      const ent = world.entities[s.entity] as EntityState;
      if (!ent.alive || ent.pos.y >= level.killY) continue;
      ent.alive = false;
      const by = this.lastHitBy[s.entity] as number;
      const recent = world.tick - (this.lastHitAt[s.entity] as number) <= credit;
      this.score(
        world,
        recent && by >= 0 ? by : -1,
        s.entity,
        recent && by >= 0 ? 'ringOut' : 'fall',
      );
      this.respawnAt[s.entity] = world.tick + delay;
    }

    this.updateProtection(session);
    for (const s of this.scores) {
      const due = this.respawnAt[s.entity] as number;
      if (due >= 0 && world.tick >= due) {
        this.respawnAt[s.entity] = -1;
        this.spawn(session, s.entity, true);
      }
    }

    const target = world.config.rules.brawlKills;
    let reached = false;
    for (const s of this.scores) if (s.kills >= target) reached = true;
    if (world.tick >= this.endTick || reached) {
      this.finished = true;
      this.onFinish?.(this.ranking());
    }
  }

  protected isFighter(entity: number): boolean {
    return this.scoreOf(entity) !== undefined;
  }

  protected score(world: World, killer: number, victim: number, reason: BrawlReason): void {
    const v = this.scoreOf(victim);
    if (v) v.deaths++;
    const k = killer >= 0 ? this.scoreOf(killer) : undefined;
    if (k) {
      k.kills++;
      healKiller(world, killer);
    }
    this.lastHitBy[victim] = -1;
    this.version++;
    this.onScore?.(killer, victim, reason);
  }

  /** Protection ends after its time or with the protected fighter's first shot; no pushes. */
  private updateProtection(session: Session): void {
    const { world } = session;
    for (const s of this.scores) {
      const until = this.protectedUntil[s.entity] as number;
      if (until < 0) continue;
      const e = world.entities[s.entity] as EntityState;
      e.pendingImpulse.x = 0;
      e.pendingImpulse.y = 0;
      e.pendingImpulse.z = 0;
      let fired = false;
      for (let i = 0; i < world.shotCount; i++) {
        if (world.shots[i]?.shooter === s.entity) fired = true;
      }
      if (fired || world.tick >= until) {
        this.protectedUntil[s.entity] = -1;
        e.invulnerable = false;
      }
    }
  }

  /**
   * Spawns `entity` where no living opponent can see it (eye or chest height) and none is
   * within `MIN_SPAWN_DIST`, weighted toward spots far from the nearest opponent, rolled
   * from the tick and seed. Crowded: any hidden spawn; only if every spawn is in sight,
   * the one farthest from everyone.
   */
  private spawn(session: Session, entity: number, protect: boolean): void {
    const { world, level } = session;
    const config = world.config;
    const spawns = this.arena.spawns;
    let total = 0;
    // Fallback: the spawn the fewest opponents see, then the farthest from them.
    let far = spawns[0] as SpawnPoint;
    let farScore = -Infinity;
    for (let i = 0; i < spawns.length; i++) {
      const sp = spawns[i] as SpawnPoint;
      PROBE.pos.x = sp.pos.x;
      PROBE.pos.y = sp.pos.y;
      PROBE.pos.z = sp.pos.z;
      let nearest = Infinity;
      let viewers = 0;
      for (const s of this.scores) {
        if (s.entity === entity) continue;
        const o = world.entities[s.entity] as EntityState;
        if (!o.alive) continue;
        nearest = Math.min(nearest, Math.hypot(sp.pos.x - o.pos.x, sp.pos.z - o.pos.z));
        if (
          canSee(o, PROBE, config.body.eyeHeight, level.boxes, config) ||
          canSee(o, PROBE, 1, level.boxes, config)
        ) {
          viewers++;
        }
      }
      const seen = viewers > 0;
      // With larger populations an unseen but occupied spawn must not beat a free one.
      if (nearest < config.body.width) {
        WEIGHTS[i] = 0;
        HIDDEN[i] = 0;
        continue;
      }
      const fallback = -viewers * 1000 + Math.min(nearest, 999);
      if (fallback > farScore) {
        far = sp;
        farScore = fallback;
      }
      const w = seen || nearest < MIN_SPAWN_DIST ? 0 : Math.min(nearest, 60);
      WEIGHTS[i] = w;
      HIDDEN[i] = seen ? 0 : Math.max(1, Math.min(nearest, 60));
      total += w;
    }
    // Crowded: give up the distance before giving up being hidden.
    if (total === 0) {
      for (let i = 0; i < spawns.length; i++) {
        WEIGHTS[i] = HIDDEN[i] as number;
        total += WEIGHTS[i] as number;
      }
    }
    let best = far;
    if (total > 0) {
      let roll = hash01(world.tick, entity, this.seed) * total;
      for (let i = 0; i < spawns.length; i++) {
        roll -= WEIGHTS[i] as number;
        if (roll < 0 && (WEIGHTS[i] as number) > 0) {
          best = spawns[i] as SpawnPoint;
          break;
        }
      }
    }
    session.respawnAt(entity, best.pos, best.yaw);
    const ticks = secondsToTicks(config.rules.spawnProtection);
    if (protect && ticks > 0) {
      (world.entities[entity] as EntityState).invulnerable = true;
      this.protectedUntil[entity] = world.tick + ticks;
    }
    this.onRespawn?.(entity, best.yaw);
  }
}
