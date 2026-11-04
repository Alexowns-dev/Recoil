import { canSee } from '../../bot/perception';
import { secondsToTicks } from '../../sim/config';
import { hash01 } from '../../sim/gun';
import { healKiller } from '../../sim/weapon';
import {
  SimEventKind,
  type DuelDef,
  type EntityState,
  type SimEvent,
  type SpawnPoint,
} from '../../sim/types';
import type { GameMode, Session } from '../session';

/** m: never spawn closer than this to a living enemy, even out of sight. */
const MIN_SPAWN_DIST = 16;
/** s: a ring-out counts for the enemy who hit the faller within this time. */
const RING_OUT_CREDIT = 5;
/** s: damage this recent earns an assist when a teammate gets the kill. */
const ASSIST_TIME = 5;
/** Largest entity index the assist table holds. */
const MAX_ENTITIES = 32;
const PROBE = { pos: { x: 0, y: 0, z: 0 }, alive: true } as EntityState;

export type TdmReason = 'kill' | 'ringOut' | 'fall';

/** One fighter's standing. */
export interface TdmScore {
  entity: number;
  team: number;
  kills: number;
  deaths: number;
  assists: number;
}

/**
 * Team Deathmatch (v3 M28), the rules of the CoD mode: two teams of `teamSize` (team 0:
 * the player and the first bots, team 1: the rest). Every kill scores a point for the
 * killer's team, a ring-out for the enemy who last hit the faller; recent damage by a
 * teammate earns an assist. First team to `rules.tdmKills` wins, else the leader after
 * `rules.tdmDuration` (a tie is a draw). No friendly fire (the sim lets shots pass).
 *
 * Spawns: each team starts in its base. Later every spawn is scored for the one coming
 * back: out of every enemy's sight and not too close to one, near teammates, on the own
 * half. When the enemy pushes deep, the own half loses and the team spawns behind it:
 * the spawn "flips". Tick-based and deterministic.
 */
export class TdmMode implements GameMode {
  readonly scores: TdmScore[] = [];
  readonly teamKills = [0, 0];
  /** Goes up with every score change (the HUD redraws only then). */
  version = 0;
  finished = false;
  /** 0 or 1, -1 a draw (valid once finished). */
  winner = -1;
  endTick = 0;
  /** Respawns on the enemy half (the spawn flipped), for tools and tests. */
  flips = 0;
  readonly bases: readonly [readonly SpawnPoint[], readonly SpawnPoint[]];
  /** The axis between the bases and on which side of it team 0 lives (+1 / -1). */
  readonly axis: 'x' | 'z';
  private readonly side0: number;
  private readonly half: number;
  private readonly mid: number;
  private readonly pool: readonly SpawnPoint[];
  private readonly respawnAt: number[] = [];
  private readonly protectedUntil: number[] = [];
  private readonly lastHitBy: number[] = [];
  private readonly lastHitAt: number[] = [];
  /** Tick of the last damage, [victim * MAX_ENTITIES + attacker]. */
  private readonly damageAt = new Float64Array(MAX_ENTITIES * MAX_ENTITIES).fill(-1e9);

  onScore:
    | ((killer: number, victim: number, reason: TdmReason, assists: readonly number[]) => void)
    | null = null;
  onFinish: ((winner: number) => void) | null = null;
  /** A fighter reappeared facing `yaw`. */
  onRespawn: ((entity: number, yaw: number) => void) | null = null;
  private readonly assistList: number[] = [];

  constructor(
    readonly arena: DuelDef,
    readonly teamSize: number,
    private seed = 0,
  ) {
    const spawns = arena.spawns;
    const ext = (k: 'x' | 'z'): number =>
      Math.max(...spawns.map((s) => s.pos[k])) - Math.min(...spawns.map((s) => s.pos[k]));
    // The lanes run from base to base; without a given axis, along the long side.
    this.axis = arena.laneAxis ?? (ext('x') >= ext('z') ? 'x' : 'z');
    const axis = this.axis;
    if (arena.teamSpawns) this.bases = arena.teamSpawns;
    else {
      const sorted = [...spawns].sort((a, b) => a.pos[axis] - b.pos[axis]);
      const n = Math.min(teamSize, Math.floor(sorted.length / 2));
      this.bases = [sorted.slice(0, n), sorted.slice(sorted.length - n)];
    }
    const mean = (list: readonly SpawnPoint[]): number =>
      list.reduce((m, s) => m + s.pos[axis], 0) / Math.max(1, list.length);
    this.side0 = Math.sign(mean(this.bases[0]) - mean(this.bases[1])) || -1;
    this.half = Math.max(8, Math.abs(mean(this.bases[0]) - mean(this.bases[1])) / 2);
    this.mid = (mean(this.bases[0]) + mean(this.bases[1])) / 2;
    this.pool = [...spawns, ...this.bases[0], ...this.bases[1]];
  }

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

  scoreOf(entity: number): TdmScore | undefined {
    for (const s of this.scores) if (s.entity === entity) return s;
    return undefined;
  }

  teamOf(entity: number): number {
    return this.scoreOf(entity)?.team ?? -1;
  }

  /** A team's standings, best first (kills, assists, fewer deaths, entity order). */
  ranking(team: number): TdmScore[] {
    return this.scores
      .filter((s) => s.team === team)
      .sort(
        (a, b) =>
          b.kills - a.kills || b.assists - a.assists || a.deaths - b.deaths || a.entity - b.entity,
      );
  }

  reset(session: Session): void {
    const { world } = session;
    this.finished = false;
    this.winner = -1;
    this.flips = 0;
    this.endTick = world.tick + secondsToTicks(world.config.rules.tdmDuration);
    this.teamKills[0] = 0;
    this.teamKills[1] = 0;
    this.scores.length = 0;
    this.damageAt.fill(-1e9);
    this.version++;
    const fighters = this.fighters(session);
    fighters.forEach((e, k) => {
      const team = k < this.teamSize ? 0 : 1;
      this.scores.push({ entity: e, team, kills: 0, deaths: 0, assists: 0 });
      (world.entities[e] as EntityState).team = team;
      this.respawnAt[e] = -1;
      this.protectedUntil[e] = -1;
      this.lastHitBy[e] = -1;
      this.lastHitAt[e] = -1e9;
    });
    // Everyone starts in the team's base, each at its own spawn.
    const used = [0, 0];
    for (const s of this.scores) {
      const base = this.bases[s.team] as readonly SpawnPoint[];
      const sp = base[(used[s.team] as number) % base.length] as SpawnPoint;
      used[s.team] = (used[s.team] as number) + 1;
      session.respawnAt(s.entity, sp.pos, sp.yaw);
      (world.entities[s.entity] as EntityState).team = s.team;
      this.onRespawn?.(s.entity, sp.yaw);
    }
  }

  afterTick(session: Session): void {
    if (this.finished) return;
    const { world, level } = session;
    const delay = secondsToTicks(world.config.rules.tdmRespawnDelay);
    const credit = secondsToTicks(RING_OUT_CREDIT);

    for (let i = 0; i < world.eventCount; i++) {
      const e = world.events[i] as SimEvent;
      if (e.kind === SimEventKind.damage && e.other >= 0 && e.other !== e.entity) {
        this.lastHitBy[e.entity] = e.other;
        this.lastHitAt[e.entity] = world.tick;
        if (e.entity < MAX_ENTITIES && e.other < MAX_ENTITIES) {
          this.damageAt[e.entity * MAX_ENTITIES + e.other] = world.tick;
        }
      }
      if (e.kind !== SimEventKind.kill || !this.scoreOf(e.entity)) continue;
      this.score(session, this.enemyOf(e.entity, e.other) ? e.other : -1, e.entity, 'kill');
      this.respawnAt[e.entity] = world.tick + delay;
    }

    for (const s of this.scores) {
      const ent = world.entities[s.entity] as EntityState;
      if (!ent.alive || ent.pos.y >= level.killY) continue;
      ent.alive = false;
      const by = this.lastHitBy[s.entity] as number;
      const ok =
        world.tick - (this.lastHitAt[s.entity] as number) <= credit && this.enemyOf(s.entity, by);
      this.score(session, ok ? by : -1, s.entity, ok ? 'ringOut' : 'fall');
      this.respawnAt[s.entity] = world.tick + delay;
    }

    this.updateProtection(session);
    for (const s of this.scores) {
      const due = this.respawnAt[s.entity] as number;
      if (due >= 0 && world.tick >= due) {
        this.respawnAt[s.entity] = -1;
        this.spawn(session, s.entity);
      }
    }

    const target = world.config.rules.tdmKills;
    const [a, b] = this.teamKills as [number, number];
    if (world.tick >= this.endTick || a >= target || b >= target) {
      this.finished = true;
      this.winner = a > b ? 0 : b > a ? 1 : -1;
      this.onFinish?.(this.winner);
    }
  }

  /**
   * Coordinate on the base axis at `depth` for `team`: -1 its own base, 0 the middle,
   * 1 the enemy base.
   */
  front(team: number, depth: number): number {
    const own = team === 0 ? this.side0 : -this.side0;
    return this.mid - own * depth * this.half;
  }

  /** How far `sp` lies on the half `own` (+1 / -1) from the middle: 1 at the base. */
  private sideOf(sp: SpawnPoint, own: number): number {
    return ((sp.pos[this.axis] - this.mid) * own) / this.half;
  }

  /** `other` is a fighter on the other team than `entity`. */
  private enemyOf(entity: number, other: number): boolean {
    if (other < 0 || other === entity) return false;
    const t = this.teamOf(other);
    return t >= 0 && t !== this.teamOf(entity);
  }

  private score(session: Session, killer: number, victim: number, reason: TdmReason): void {
    const tick = session.world.tick;
    const v = this.scoreOf(victim);
    if (v) v.deaths++;
    const k = killer >= 0 ? this.scoreOf(killer) : undefined;
    const assists = this.assistList;
    assists.length = 0;
    if (k) {
      k.kills++;
      healKiller(session.world, killer);
      this.teamKills[k.team] = (this.teamKills[k.team] as number) + 1;
      const window = secondsToTicks(ASSIST_TIME);
      for (const s of this.scores) {
        if (s.team !== k.team || s.entity === killer || victim >= MAX_ENTITIES) continue;
        const at = this.damageAt[victim * MAX_ENTITIES + s.entity] as number;
        if (s.entity < MAX_ENTITIES && tick - at <= window) {
          s.assists++;
          assists.push(s.entity);
        }
      }
    }
    if (victim < MAX_ENTITIES) {
      this.damageAt.fill(-1e9, victim * MAX_ENTITIES, (victim + 1) * MAX_ENTITIES);
    }
    this.lastHitBy[victim] = -1;
    this.version++;
    this.onScore?.(killer, victim, reason, assists);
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
   * The best spawn for `entity`: none an enemy sees (eye or chest height) or stands near;
   * then far from enemies, near teammates and on the own half, with a little roll from the
   * tick and seed so it is not always the same. If every spawn is seen: the one the fewest
   * enemies see, farthest from them.
   */
  private spawn(session: Session, entity: number): void {
    const { world, level } = session;
    const config = world.config;
    const team = this.teamOf(entity);
    const own = team === 0 ? this.side0 : -this.side0;
    let best: SpawnPoint | null = null;
    let bestScore = -Infinity;
    let far = this.pool[0] as SpawnPoint;
    let farScore = -Infinity;
    for (let i = 0; i < this.pool.length; i++) {
      const sp = this.pool[i] as SpawnPoint;
      PROBE.pos.x = sp.pos.x;
      PROBE.pos.y = sp.pos.y;
      PROBE.pos.z = sp.pos.z;
      let enemy = Infinity;
      let mate = Infinity;
      let viewers = 0;
      let blocked = false;
      for (const s of this.scores) {
        if (s.entity === entity) continue;
        const o = world.entities[s.entity] as EntityState;
        if (!o.alive) continue;
        const d = Math.hypot(sp.pos.x - o.pos.x, sp.pos.z - o.pos.z);
        if (d < 1.2) blocked = true;
        if (s.team === team) {
          mate = Math.min(mate, d);
          continue;
        }
        enemy = Math.min(enemy, d);
        if (
          canSee(o, PROBE, config.body.eyeHeight, level.boxes, config) ||
          canSee(o, PROBE, 1, level.boxes, config)
        ) {
          viewers++;
        }
      }
      const fallback = -viewers * 1000 + Math.min(enemy, 999) - (blocked ? 500 : 0);
      if (fallback > farScore) {
        far = sp;
        farScore = fallback;
      }
      if (viewers > 0 || enemy < MIN_SPAWN_DIST || blocked) continue;
      const side = Math.max(-1, Math.min(1, this.sideOf(sp, own)));
      const score =
        Math.min(enemy, 45) +
        Math.max(0, 25 - mate) * 0.6 +
        // v3 M31 playtest: the own half counts less (10 -> 5): shorter ways to the front.
        side * 5 +
        hash01(world.tick, entity * 131 + i, this.seed) * 12;
      if (score > bestScore) {
        bestScore = score;
        best = sp;
      }
    }
    const at = best ?? far;
    if (this.sideOf(at, own) < -0.25) this.flips++;
    session.respawnAt(entity, at.pos, at.yaw);
    const e = world.entities[entity] as EntityState;
    e.team = team;
    const ticks = secondsToTicks(config.rules.spawnProtection);
    if (ticks > 0) {
      e.invulnerable = true;
      this.protectedUntil[entity] = world.tick + ticks;
    }
    this.onRespawn?.(entity, at.yaw);
  }
}
