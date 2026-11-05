import { Bot } from '../bot/bot';
import { rollTeam, type Personality } from '../bot/personality';
import { WeaponId } from '../sim/config';
import { hash01 } from '../sim/gun';
import { Prng } from '../sim/prng';
import { visibleHeight } from '../bot/perception';
import { visibleCombatTarget } from '../bot/targeting';
import type { BotDifficulty, GameConfig } from '../sim/config';
import {
  SimEventKind,
  type DuelDef,
  type EntityState,
  type InputCmd,
  type LevelDef,
  type ShotEvent,
  type SimEvent,
} from '../sim/types';
import { TdmMode } from './modes/tdm';
import { Session } from './session';

/** Ticks between two target choices of a bot (and at once when its target falls). */
const RETARGET = 15;
/** Ticks between two team sight checks (who sees which enemy, for callouts). */
const SPOT_TICKS = 6;
/** Ticks a callout stays fresh. */
const SPOT_FRESH = 45;
/** m: a shot this close tells a bot without a visible target where to go. */
const HEAR_SHOT = 45;
/** s: a bot keeps hunting whoever hit it this long ago. */
const GRUDGE = 3;
/** How deep into the enemy half a lane's front lies (0 middle, 1 enemy base). */
/** s without contact before a bot moves on to another lane or depth (rolled in between). */
const ROTATE_MIN = 6;
const ROTATE_MAX = 14;
/** m: going straight for the enemy half, a bot ignores enemies further away than this. */
const PUSH_IGNORE = 25;
/** Ticks between a support bot's looks at where its teammates went. */
const FOLLOW_TICKS = 120;
const MAX_ENTITIES = 32;

/** Bot names (v3 M28): the player's teammates first, then the enemy team. */
export const TDM_NAMES = ['Kilo', 'Nova', 'Rook', 'Vex', 'Juno', 'Ash', 'Zed', 'Mako', 'Echo'];

/**
 * A Team Deathmatch (v3 M28): the player and `teamSize - 1` bots against `teamSize` bots.
 * Bots commit to visible enemies on the other team, weighing health, distance and threat;
 * else whoever just hit them, a shot they heard, or an enemy a teammate sees (the team shares what
 * its bots see, like pings on a minimap; still no wallhack). Each life a bot takes a lane
 * and roams toward its front, so a team spreads over the lanes. With `playerBot` set a
 * bot plays the player's seat too (headless runs).
 */
export class TdmMatch {
  readonly session: Session;
  readonly mode: TdmMode;
  readonly bots: Bot[] = [];
  readonly playerBot: Bot | null;
  readonly botCount: number;
  /** Lane coordinates across the base axis. */
  readonly lanes: number[];
  /** Lane of each entity's current life (tools and tests). */
  readonly laneOf: number[] = [];
  private readonly targets: number[] = [];
  private readonly targetSince: number[] = [];
  private readonly lastAttacker: number[] = [];
  private readonly lastHitTick: number[] = [];
  private readonly lives: number[] = [];
  /** Tick at which each bot rotates to a new lane or depth (unless it is fighting). */
  private readonly rotateAt: number[] = [];
  /** How deep each bot pushes (0 middle, 1 enemy base). */
  private readonly depth: number[] = [];
  /** This stretch the bot goes straight for its pull, past far fights and callouts. */
  private readonly forward: boolean[] = [];
  /** Per team and enemy: tick of the last sighting and where (x, y, z). */
  private readonly spotTick = [
    new Float64Array(MAX_ENTITIES).fill(-1e9),
    new Float64Array(MAX_ENTITIES).fill(-1e9),
  ];
  private readonly spotPos = [
    new Float64Array(MAX_ENTITIES * 3),
    new Float64Array(MAX_ENTITIES * 3),
  ];
  private readonly hint = { x: 0, y: 0, z: 0 };
  private restarts = 0;
  onRespawn: ((entity: number, yaw: number) => void) | null = null;

  constructor(
    level: LevelDef,
    config: GameConfig,
    private readonly skill: BotDifficulty,
    private readonly seed: number,
    playerBot?: BotDifficulty,
    readonly teamSize = 4,
  ) {
    const arena = level.duel as DuelDef;
    this.botCount = teamSize * 2 - 1;
    this.mode = new TdmMode(arena, teamSize, seed);
    config.weapon.infiniteAmmo = false;
    config.movement.infiniteSlides = false; // slides cost charges in fights
    config.movement.hopFatigue = true; // endless bunny hops weaken
    this.lanes = arena.lanes ? [...arena.lanes] : laneGuess(arena, this.mode.axis);
    // Types are drawn per match (v3 M31 playtest). Guns by type: only the sniper carries the
    // rifle (v3 M29: snipers took over half the kills when everyone had one).
    const roles = this.rollRoles(0);
    for (let i = 0; i < this.botCount; i++) {
      const role = roles[i] as Personality['name'];
      const bot = new Bot(arena, { ...skill, weapons: this.gunsOf(role) }, seed * 31 + i + 1);
      bot.teamPlay = true;
      bot.setPersonality(role);
      this.bots.push(bot);
    }
    // Headless runs: the player's seat plays the role the other team's fourth bot has.
    this.playerBot = playerBot
      ? new Bot(arena, { ...playerBot, weapons: [WeaponId.pistol, WeaponId.smg] }, seed * 31 + 999)
      : null;
    if (this.playerBot) {
      this.playerBot.teamPlay = true;
      this.playerBot.setPersonality('flanker');
    }
    // The mode places everyone while the session is built: hook up afterwards.
    this.session = new Session(level, config, this.mode, this.botCount);
    this.mode.onRespawn = (entity, yaw) => this.respawned(entity, yaw);
    this.resetBots();
  }

  /** Each bot's type, the player's team first (`restarts`: a new mix for a new match). */
  private rollRoles(restarts: number): Personality['name'][] {
    const rng = new Prng((this.seed + restarts * 104729) >>> 0);
    return [...rollTeam(rng, this.teamSize - 1), ...rollTeam(rng, this.teamSize)];
  }

  private gunsOf(role: Personality['name']): number[] {
    return role === 'sniper'
      ? [WeaponId.pistol, WeaponId.smg, WeaponId.sniper]
      : [WeaponId.pistol, WeaponId.smg];
  }

  /** The role of `entity`'s bot (tools and tests). */
  roleOf(entity: number): string {
    return this.botFor(entity)?.style ?? 'player';
  }

  /** Entity index of bot `i`. */
  entityOf(i: number): number {
    return this.session.firstBot + i;
  }

  /** Current opponent, for deterministic target-choice tests and match metrics. */
  targetOf(entity: number): number {
    return this.targets[entity] ?? -1;
  }

  /** The bot controlling `entity` (null: the player). */
  botFor(entity: number): Bot | null {
    if (entity === 0) return this.playerBot;
    return this.bots[entity - this.session.firstBot] ?? null;
  }

  tick(playerCmd: InputCmd): void {
    const { session } = this;
    const world = session.world;
    this.noteHits();
    if (world.tick % SPOT_TICKS === 0) this.spot();
    if (world.tick % 30 === 0) this.rotate();
    for (let i = 0; i < this.botCount; i++) {
      const e = this.entityOf(i);
      const target = this.pickTarget(e);
      const bot = this.bots[i] as Bot;
      bot.setPushing(this.pushing(e));
      session.setCommand(e, bot.think(world, e, target, this.hintFor(e, target)));
    }
    let cmd = playerCmd;
    if (this.playerBot) {
      const target = this.pickTarget(0);
      cmd = this.playerBot.think(world, 0, target, this.hintFor(0, target));
    }
    session.tick(cmd);
  }

  restart(): void {
    this.mode.reseed(this.seed + ++this.restarts * 7919);
    const roles = this.rollRoles(this.restarts);
    this.bots.forEach((b, i) => {
      const role = roles[i] as Personality['name'];
      b.setArms(this.gunsOf(role));
      b.setPersonality(role);
      b.newRound();
    });
    this.playerBot?.newRound();
    this.session.restart();
    this.resetBots();
  }

  private respawned(entity: number, yaw: number): void {
    const bot = this.botFor(entity);
    this.targets[entity] = -1;
    this.targetSince[entity] = -1e9;
    this.lastAttacker[entity] = -1;
    this.lastHitTick[entity] = -1e9;
    this.lives[entity] = (this.lives[entity] ?? 0) + 1;
    if (bot) {
      bot.reset(yaw);
      // A new lane each life, spread over the team: its place in the team plus its lives.
      const lane = (entity + (this.lives[entity] as number)) % this.lanes.length;
      this.plan(entity, bot, lane);
    }
    this.onRespawn?.(entity, yaw);
  }

  /** Points `entity`'s bot at `lane` at its depth, and rolls when it moves on next. */
  private aim(entity: number, lane: number): void {
    const bot = this.botFor(entity);
    if (!bot) return;
    const tick = this.session.world.tick;
    this.laneOf[entity] = lane;
    const across = this.lanes[lane] as number;
    const along = this.mode.front(this.mode.teamOf(entity), this.depth[entity] ?? 0.5);
    if (this.mode.axis === 'z') bot.setPull(across, along);
    else bot.setPull(along, across);
    const roll = hash01(tick, entity * 17 + lane, this.seed);
    this.rotateAt[entity] = tick + Math.round((ROTATE_MIN + roll * (ROTATE_MAX - ROTATE_MIN)) * 60);
  }

  /**
   * Where `entity` goes next, by its type: how deep, whether straight there, which lane. A
   * flanker keeps to the outer lanes, the others take what they are given.
   */
  private plan(entity: number, bot: Bot, lane: number): void {
    const tick = this.session.world.tick;
    const p = bot.traits;
    const rollDepth = hash01(tick, entity, this.seed + 4);
    const rollGo = hash01(tick, entity, this.seed + 6);
    this.depth[entity] = p.reachMin + rollDepth * (p.reachMax - p.reachMin);
    // The level scales the drive: Easy bots go a bit less than half as often as Insane ones.
    this.forward[entity] = rollGo < p.drive * (0.4 + 0.7 * this.skill.aggression);
    const n = this.lanes.length;
    const outer = rollDepth < 0.5 ? 0 : n - 1;
    this.aim(entity, p.name === 'flanker' ? outer : lane);
  }

  /**
   * Like players in a team match, bots do not stay on one spot: after a while without
   * contact each one moves on, to the lane next door or across, and how deep its type likes.
   */
  private rotate(): void {
    const world = this.session.world;
    const tick = world.tick;
    for (let i = 0; i < this.botCount; i++) {
      const e = this.entityOf(i);
      if (!(world.entities[e] as EntityState).alive) continue;
      const bot = this.bots[i] as Bot;
      if (bot.traits.name === 'support' && tick % FOLLOW_TICKS === 0) this.follow(e, bot);
      if (tick < (this.rotateAt[e] ?? 0)) continue;
      // Fighting or just hit: not now.
      if (tick - (this.lastHitTick[e] ?? -1e9) < 180) {
        this.rotateAt[e] = tick + 120;
        continue;
      }
      const roll = hash01(tick, e, this.seed + 3);
      const lane = this.laneOf[e] ?? 0;
      const n = this.lanes.length;
      this.plan(e, bot, roll < 0.7 ? (lane + (roll < 0.35 ? 1 : n - 1)) % n : lane);
    }
  }

  /**
   * A support bot goes where its nearest teammate goes, sniper aside: it fights beside
   * them. Alone it plays like the others (its own lane and depth).
   */
  private follow(entity: number, bot: Bot): void {
    const world = this.session.world;
    const me = world.entities[entity] as EntityState;
    const team = this.mode.teamOf(entity);
    let best: EntityState | null = null;
    let bestDist = Infinity;
    for (const s of this.mode.scores) {
      if (s.team !== team || s.entity === entity) continue;
      const mate = world.entities[s.entity] as EntityState;
      if (!mate.alive || this.botFor(s.entity)?.traits.name === 'sniper') continue;
      const d = Math.hypot(mate.pos.x - me.pos.x, mate.pos.z - me.pos.z);
      if (d < bestDist) {
        bestDist = d;
        best = mate;
      }
    }
    if (!best) return;
    bot.setPull(best.pos.x, best.pos.z);
    bot.repull();
    // Not moved away by its schedule right after.
    this.rotateAt[entity] = world.tick + FOLLOW_TICKS * 2;
  }

  private resetBots(): void {
    const { entities } = this.session.world;
    this.targets.length = 0;
    this.targetSince.length = 0;
    this.lastAttacker.length = 0;
    this.lastHitTick.length = 0;
    this.lives.length = 0;
    this.rotateAt.length = 0;
    this.depth.length = 0;
    this.forward.length = 0;
    for (const t of this.spotTick) t.fill(-1e9);
    for (const e of this.mode.fighters(this.session)) {
      this.respawned(e, (entities[e] as EntityState).yaw);
    }
  }

  /** Remembers who hit whom (from the last tick's events). */
  private noteHits(): void {
    const world = this.session.world;
    for (let i = 0; i < world.eventCount; i++) {
      const ev = world.events[i] as SimEvent;
      if (ev.kind === SimEventKind.damage && ev.other >= 0 && ev.other !== ev.entity) {
        this.lastAttacker[ev.entity] = ev.other;
        this.lastHitTick[ev.entity] = world.tick;
      }
      // A kill: the killer pushes on into the gap it opened.
      if (ev.kind === SimEventKind.kill && ev.other >= 0 && this.botFor(ev.other)) {
        this.depth[ev.other] = Math.min(1.2, (this.depth[ev.other] ?? 0.5) + 0.25);
        this.aim(ev.other, this.laneOf[ev.other] ?? 0);
      }
    }
  }

  /** What each team's bots see now (the player does not call out). */
  private spot(): void {
    const world = this.session.world;
    const { level, config } = world;
    const scores = this.mode.scores;
    for (const s of scores) {
      if (s.entity === 0 && !this.playerBot) continue;
      const me = world.entities[s.entity] as EntityState;
      if (!me.alive) continue;
      for (const o of scores) {
        if (o.team === s.team || o.entity >= MAX_ENTITIES) continue;
        const e = world.entities[o.entity] as EntityState;
        if (!e.alive || visibleHeight(me, e, 1.2, level.boxes, config) < 0) continue;
        const team = s.team as 0 | 1;
        (this.spotTick[team] as Float64Array)[o.entity] = world.tick;
        const pos = this.spotPos[team] as Float64Array;
        pos[o.entity * 3] = e.pos.x;
        pos[o.entity * 3 + 1] = e.pos.y;
        pos[o.entity * 3 + 2] = e.pos.z;
      }
    }
  }

  /** Where a teammate of `self` recently saw `target` (null: nobody did). */
  private hintFor(self: number, target: number): { x: number; y: number; z: number } | null {
    const team = this.mode.teamOf(self);
    if (team < 0 || target === self || target >= MAX_ENTITIES || this.pushing(self)) return null;
    const tick = this.session.world.tick;
    if (tick - ((this.spotTick[team] as Float64Array)[target] as number) > SPOT_FRESH) return null;
    const pos = this.spotPos[team] as Float64Array;
    this.hint.x = pos[target * 3] as number;
    this.hint.y = pos[target * 3 + 1] as number;
    this.hint.z = pos[target * 3 + 2] as number;
    return this.hint;
  }

  private pushing(entity: number): boolean {
    return this.forward[entity] === true;
  }

  private isEnemy(self: number, other: number): boolean {
    const t = this.mode.teamOf(other);
    return other !== self && t >= 0 && t !== this.mode.teamOf(self);
  }

  private pickTarget(self: number): number {
    const world = this.session.world;
    const current = this.targets[self] ?? -1;
    const cur = current >= 0 ? (world.entities[current] as EntityState) : null;
    if (
      cur &&
      cur.alive &&
      (world.tick + self) % RETARGET !== 0 &&
      this.lastHitTick[self] !== world.tick
    )
      return current;
    const me = world.entities[self] as EntityState;
    const team = this.mode.teamOf(self);
    let best = visibleCombatTarget(
      world,
      self,
      current,
      this.targetSince[self] ?? -1e9,
      this.lastAttacker[self] ?? -1,
      this.lastHitTick[self] ?? -1e9,
      this.pushing(self) ? PUSH_IGNORE : Infinity,
    );
    if (best < 0) {
      // 2. Whoever just hit it.
      const by = this.lastAttacker[self] ?? -1;
      const recent = world.tick - (this.lastHitTick[self] ?? -1e9) < GRUDGE * 60;
      if (recent && this.isEnemy(self, by) && (world.entities[by] as EntityState).alive) best = by;
    }
    if (best < 0 && !this.pushing(self)) {
      // 3. An enemy shot heard nearby.
      let heard = HEAR_SHOT;
      for (let i = 0; i < world.shotCount; i++) {
        const shot = world.shots[i] as ShotEvent;
        if (shot.pierced || !this.isEnemy(self, shot.shooter)) continue;
        if (!(world.entities[shot.shooter] as EntityState).alive) continue;
        const d = Math.hypot(shot.origin.x - me.pos.x, shot.origin.z - me.pos.z);
        if (d < heard) {
          heard = d;
          best = shot.shooter;
        }
      }
    }
    if (best < 0 && team >= 0) {
      // 4. The nearest enemy a teammate sees (callout).
      const seen = this.spotTick[team] as Float64Array;
      const pos = this.spotPos[team] as Float64Array;
      let near = Infinity;
      for (const s of this.mode.scores) {
        const o = s.entity;
        if (s.team === team || o >= MAX_ENTITIES) continue;
        if (world.tick - (seen[o] as number) > SPOT_FRESH) continue;
        if (!(world.entities[o] as EntityState).alive) continue;
        const d = Math.hypot(
          (pos[o * 3] as number) - me.pos.x,
          (pos[o * 3 + 2] as number) - me.pos.z,
        );
        if (d < near) {
          near = d;
          best = o;
        }
      }
    }
    if (best < 0) {
      // 5. Keep looking for the last one; with none, some enemy (it does not know where).
      if (cur && cur.alive && !this.pushing(self)) best = current;
      else {
        const all = this.mode.scores;
        for (let k = 1; k <= all.length && best < 0; k++) {
          const o = (all[(self + k) % all.length] as { entity: number }).entity;
          if (this.isEnemy(self, o) && (world.entities[o] as EntityState).alive) best = o;
        }
      }
    }
    if (best !== current) this.targetSince[self] = world.tick;
    this.targets[self] = best;
    return best < 0 ? self : best;
  }
}

/** Three lanes across the base axis: the middle and a quarter in from each side. */
function laneGuess(arena: DuelDef, axis: 'x' | 'z'): number[] {
  const across = axis === 'x' ? 'z' : 'x';
  let lo = Infinity;
  let hi = -Infinity;
  for (const w of arena.waypoints) {
    lo = Math.min(lo, w.pos[across]);
    hi = Math.max(hi, w.pos[across]);
  }
  const r = hi - lo;
  return [lo + r * 0.2, (lo + hi) / 2, hi - r * 0.2];
}
