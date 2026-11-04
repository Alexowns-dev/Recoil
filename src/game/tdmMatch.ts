import { Bot } from '../bot/bot';
import type { Personality } from '../bot/personality';
import { WeaponId } from '../sim/config';
import { hash01 } from '../sim/gun';
import { visibleHeight } from '../bot/perception';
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
// v3 M31 playtest ("they stay in their own half"): front 0.3 -> 0.5, rotations 10-22 ->
// 6-14 s and to depth 0.3-1.0 (was 0.05-0.7), a kill pushes up to the base (was 0.8).
const FRONT_DEPTH = 0.5;
/** s without contact before a bot rotates to another lane or depth (rolled in between). */
const ROTATE_MIN = 6;
const ROTATE_MAX = 14;
/**
 * s an enemy goes without contact (a hit given or taken) before a team sends one bot deep
 * into the enemy half to look for it, and how often it sends one.
 */
const PUSH_QUIET = 6;
const PUSH_EVERY = 5;
/**
 * s a push lasts at most: till then the bot ignores callouts, far shots and enemies it sees
 * beyond `PUSH_IGNORE` m (no long-range duel across the middle on its way).
 */
const PUSH_TIME = 20;
const PUSH_IGNORE = 25;
/**
 * Roles per team (v3 M29 playtest: too many snipers, all alike). The player's team has
 * three bots, the other four. Each role keeps its style and favorite gun all match.
 */
const ROLES: readonly (readonly Personality['name'][])[] = [
  ['rusher', 'jumper', 'sniper'],
  ['sniper', 'rusher', 'jumper', 'lurker'],
];
const MAX_ENTITIES = 32;

/** Bot names (v3 M28): the player's teammates first, then the enemy team. */
export const TDM_NAMES = ['Kilo', 'Nova', 'Rook', 'Vex', 'Juno', 'Ash', 'Zed', 'Mako', 'Echo'];

/**
 * A Team Deathmatch (v3 M28): the player and `teamSize - 1` bots against `teamSize` bots.
 * Bots pick targets only on the other team: the nearest enemy they see, whoever just hit
 * them, a shot they heard, or an enemy a teammate sees (a callout: the team shares what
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
  private readonly lastAttacker: number[] = [];
  private readonly lastHitTick: number[] = [];
  private readonly lives: number[] = [];
  /** Tick at which each bot rotates to a new lane or depth (unless it is fighting). */
  private readonly rotateAt: number[] = [];
  /** How deep each bot pushes (0 middle, 1 enemy base). */
  private readonly depth: number[] = [];
  /** Tick of each entity's last hit given or taken; per team its next push and who goes. */
  private readonly contact: number[] = [];
  /** Tick until which each bot is on a push (see `push`). */
  private readonly pushUntil: number[] = [];
  private readonly pushAt = [0, 0];
  private pushTurn = 0;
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
    skill: BotDifficulty,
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
    // Guns by role: only the sniper carries the rifle (v3 M29: snipers took over half the
    // kills when everyone had one); the others pick between pistol and SMG.
    for (let i = 0; i < this.botCount; i++) {
      const team = i + 1 < teamSize ? 0 : 1;
      const roles = ROLES[team] as readonly Personality['name'][];
      const k = team === 0 ? i : i + 1 - teamSize;
      const role = roles[k % roles.length] as Personality['name'];
      const weapons =
        role === 'sniper'
          ? [WeaponId.pistol, WeaponId.smg, WeaponId.sniper]
          : [WeaponId.pistol, WeaponId.smg];
      const bot = new Bot(arena, { ...skill, weapons }, seed * 31 + i + 1);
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
      this.playerBot.setPersonality('lurker');
    }
    // The mode places everyone while the session is built: hook up afterwards.
    this.session = new Session(level, config, this.mode, this.botCount);
    this.mode.onRespawn = (entity, yaw) => this.respawned(entity, yaw);
    this.resetBots();
  }

  /** The role of `entity`'s bot (tools and tests). */
  roleOf(entity: number): string {
    return this.botFor(entity)?.style ?? 'player';
  }

  /** Entity index of bot `i`. */
  entityOf(i: number): number {
    return this.session.firstBot + i;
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
    for (const b of this.bots) b.newRound();
    this.playerBot?.newRound();
    this.session.restart();
    this.resetBots();
  }

  private respawned(entity: number, yaw: number): void {
    const bot = this.botFor(entity);
    this.targets[entity] = -1;
    this.lives[entity] = (this.lives[entity] ?? 0) + 1;
    this.contact[entity] = this.session.world.tick;
    this.pushUntil[entity] = 0;
    if (bot) {
      bot.reset(yaw);
      // A new lane each life, spread over the team: its place in the team plus its lives.
      const lane = (entity + (this.lives[entity] as number)) % this.lanes.length;
      this.depth[entity] = FRONT_DEPTH;
      this.aim(entity, lane);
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
    const along = this.mode.front(this.mode.teamOf(entity), this.depth[entity] ?? FRONT_DEPTH);
    if (this.mode.axis === 'z') bot.setPull(across, along);
    else bot.setPull(along, across);
    const roll = hash01(tick, entity * 17 + lane, this.seed);
    this.rotateAt[entity] = tick + Math.round((ROTATE_MIN + roll * (ROTATE_MAX - ROTATE_MIN)) * 60);
  }

  /**
   * Like players in a team match, bots do not stay on one spot: after a while without
   * contact each one rotates, to the lane next door or deeper or back on its own (rolled).
   */
  private rotate(): void {
    const world = this.session.world;
    const tick = world.tick;
    for (let i = 0; i < this.botCount; i++) {
      const e = this.entityOf(i);
      if (tick < (this.rotateAt[e] ?? 0) || !(world.entities[e] as EntityState).alive) continue;
      // Fighting or just hit: not now.
      if (tick - (this.lastHitTick[e] ?? -1e9) < 180) {
        this.rotateAt[e] = tick + 120;
        continue;
      }
      const roll = hash01(tick, e, this.seed + 3);
      const lane = this.laneOf[e] ?? 0;
      const n = this.lanes.length;
      const next = roll < 0.55 ? (lane + (roll < 0.275 ? 1 : n - 1)) % n : lane;
      this.depth[e] = 0.3 + hash01(tick, e, this.seed + 4) * 0.7;
      this.aim(e, next);
    }
    for (const team of [0, 1]) this.push(team, tick);
  }

  /**
   * While an enemy has met nobody for a while (often the player holding back in its
   * half), the team sends one bot deep into the enemy half on a rolled lane, like a
   * player going to look for them; it knows no position (v3 M31 playtest).
   */
  private push(team: number, tick: number): void {
    if (tick < (this.pushAt[team] as number)) return;
    const world = this.session.world;
    const quiet = this.mode.scores.some(
      (s) =>
        s.team !== team &&
        (world.entities[s.entity] as EntityState).alive &&
        tick - (this.contact[s.entity] ?? 0) > PUSH_QUIET * 60,
    );
    if (!quiet) return;
    for (let k = 0; k < this.botCount; k++) {
      const e = this.entityOf((this.pushTurn + k) % this.botCount);
      if (this.mode.teamOf(e) !== team || !(world.entities[e] as EntityState).alive) continue;
      this.pushTurn = (this.pushTurn + k + 1) % this.botCount;
      const roll = hash01(tick, e, this.seed + 5);
      this.depth[e] = 1 + roll * 0.2;
      this.pushUntil[e] = tick + PUSH_TIME * 60;
      this.aim(e, Math.floor(roll * this.lanes.length * 7) % this.lanes.length);
      this.pushAt[team] = tick + PUSH_EVERY * 60;
      return;
    }
  }

  private resetBots(): void {
    const { entities } = this.session.world;
    this.targets.length = 0;
    this.lastAttacker.length = 0;
    this.lastHitTick.length = 0;
    this.lives.length = 0;
    this.rotateAt.length = 0;
    this.depth.length = 0;
    this.contact.length = 0;
    this.pushUntil.length = 0;
    this.pushAt.fill(0);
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
        this.contact[ev.entity] = world.tick;
        this.contact[ev.other] = world.tick;
      }
      // A kill: the killer pushes on into the gap it opened.
      if (ev.kind === SimEventKind.kill && ev.other >= 0 && this.botFor(ev.other)) {
        this.depth[ev.other] = Math.min(1, (this.depth[ev.other] ?? FRONT_DEPTH) + 0.25);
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
    return this.session.world.tick < (this.pushUntil[entity] ?? 0);
  }

  private isEnemy(self: number, other: number): boolean {
    const t = this.mode.teamOf(other);
    return other !== self && t >= 0 && t !== this.mode.teamOf(self);
  }

  private pickTarget(self: number): number {
    const world = this.session.world;
    const current = this.targets[self] ?? -1;
    const cur = current >= 0 ? (world.entities[current] as EntityState) : null;
    if (cur && cur.alive && (world.tick + self) % RETARGET !== 0) return current;
    const me = world.entities[self] as EntityState;
    const { level, config } = world;
    const team = this.mode.teamOf(self);
    // 1. The nearest enemy in sight; the current one wins unless another is much closer.
    let best = -1;
    let bestDist = Infinity;
    for (const s of this.mode.scores) {
      const o = s.entity;
      if (s.team === team) continue;
      const e = world.entities[o] as EntityState;
      if (!e.alive || visibleHeight(me, e, 1.2, level.boxes, config) < 0) continue;
      let d = Math.hypot(e.pos.x - me.pos.x, e.pos.z - me.pos.z);
      if (d > PUSH_IGNORE && this.pushing(self)) continue;
      if (o === current) d *= 0.75;
      if (e.invulnerable) d *= 3;
      if (d < bestDist) {
        bestDist = d;
        best = o;
      }
    }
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
