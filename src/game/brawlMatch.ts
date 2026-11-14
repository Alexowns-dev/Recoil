import { Bot } from '../bot/bot';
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
import { BrawlMode } from './modes/brawl';
import { Session } from './session';

/** Ticks between two target choices of a bot (and at once when its target falls). */
const RETARGET = 15;
/** m: a shot this close tells a bot without a visible target where to go. */
const HEAR_SHOT = 45;
/** s: a bot keeps hunting whoever hit it this long ago. */
const GRUDGE = 3;

/** Names of the Brawl bots (v2 M24), in entity order. */
export const BRAWL_NAMES = [
  'Vex',
  'Kilo',
  'Nova',
  'Rook',
  'Juno',
  'Ash',
  'Zed',
  'Mako',
  'Echo',
  'Flux',
];

/**
 * A Brawl (v2 M24): the player and `botCount` bots, everyone against everyone. Each bot
 * weighs visible opponents by health, distance and threat, committing to its fight;
 * else whoever just hit it, else a shot it heard nearby, else it keeps
 * looking for the last one. No bot reads hidden positions. With `playerBot` set a bot
 * plays the player's seat too (headless runs).
 */
export class BrawlMatch {
  readonly session: Session;
  readonly mode: BrawlMode;
  readonly bots: Bot[] = [];
  readonly playerBot: Bot | null;
  private readonly targets: number[] = [];
  private readonly targetSince: number[] = [];
  private readonly lastAttacker: number[] = [];
  private readonly lastHitTick: number[] = [];
  private restarts = 0;
  /** m beyond which fighters do not notice each other (Infinity in a Brawl). */
  sightRange = Infinity;
  onRespawn: ((entity: number, yaw: number) => void) | null = null;

  constructor(
    level: LevelDef,
    config: GameConfig,
    skill: BotDifficulty,
    readonly botCount: number,
    private readonly seed: number,
    playerBot?: BotDifficulty,
    /** Another set of rules on the same match (Battle Royale, v4 M34). */
    mode?: (arena: DuelDef, seed: number) => BrawlMode,
    /** Per entity: its own skill instead of `skill` (Battle Royale talent, bots-tougher). */
    skillOf?: (entity: number) => BotDifficulty,
  ) {
    const arena = level.duel as DuelDef;
    this.mode = mode ? mode(arena, seed) : new BrawlMode(arena, seed);
    config.weapon.infiniteAmmo = false;
    config.movement.infiniteSlides = false; // slides cost charges in fights
    config.movement.hopFatigue = true; // endless bunny hops weaken
    this.session = new Session(level, config, this.mode, botCount);
    for (let i = 0; i < botCount; i++) {
      const own = skillOf ? skillOf(this.session.firstBot + i) : skill;
      this.bots.push(new Bot(arena, own, seed * 31 + i + 1));
    }
    this.playerBot = playerBot ? new Bot(arena, playerBot, seed * 31 + 999) : null;
    this.mode.onRespawn = (entity, yaw) => {
      this.botFor(entity)?.reset(yaw);
      this.targets[entity] = -1;
      this.targetSince[entity] = -1e9;
      this.lastAttacker[entity] = -1;
      this.lastHitTick[entity] = -1e9;
      this.onRespawn?.(entity, yaw);
    };
    this.resetBots();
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
    this.mode.steerBots(session, (e) => this.botFor(e));
    for (let i = 0; i < this.botCount; i++) {
      const e = this.entityOf(i);
      session.setCommand(e, (this.bots[i] as Bot).think(world, e, this.pickTarget(e)));
    }
    const cmd = this.playerBot ? this.playerBot.think(world, 0, this.pickTarget(0)) : playerCmd;
    session.tick(cmd);
  }

  restart(): void {
    this.mode.reseed(this.seed + ++this.restarts * 7919);
    for (const b of this.bots) b.newRound();
    this.playerBot?.newRound();
    this.session.restart();
    this.resetBots();
  }

  private resetBots(): void {
    const { entities } = this.session.world;
    this.targets.length = 0;
    this.targetSince.length = 0;
    this.lastAttacker.length = 0;
    this.lastHitTick.length = 0;
    for (let i = 0; i < this.botCount; i++) {
      const e = this.entityOf(i);
      (this.bots[i] as Bot).reset((entities[e] as EntityState).yaw);
    }
    this.playerBot?.reset((entities[0] as EntityState).yaw);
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
    }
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
    let best = visibleCombatTarget(
      world,
      self,
      current,
      this.targetSince[self] ?? -1e9,
      this.lastAttacker[self] ?? -1,
      this.lastHitTick[self] ?? -1e9,
      this.sightRange,
    );
    if (best < 0) {
      // 2. Whoever just hit it.
      const by = this.lastAttacker[self] ?? -1;
      const recent = world.tick - (this.lastHitTick[self] ?? -1e9) < GRUDGE * 60;
      if (recent && by >= 0 && (world.entities[by] as EntityState).alive) best = by;
    }
    if (best < 0) {
      // 3. A shot heard nearby (the shooter's position is roughly known by its memory).
      let heard = HEAR_SHOT;
      for (let i = 0; i < world.shotCount; i++) {
        const shot = world.shots[i] as ShotEvent;
        if (shot.pierced || shot.shooter === self) continue;
        if (!(world.entities[shot.shooter] as EntityState).alive) continue;
        const d = Math.hypot(shot.origin.x - me.pos.x, shot.origin.z - me.pos.z);
        if (d < heard) {
          heard = d;
          best = shot.shooter;
        }
      }
    }
    if (best < 0) {
      // 4. Keep looking for the last one; with none, some opponent (it does not know where).
      if (cur && cur.alive) best = current;
      else {
        const fighters = this.mode.scores;
        for (let k = 1; k <= fighters.length && best < 0; k++) {
          const o = (fighters[(self + k) % fighters.length] as { entity: number }).entity;
          if (o !== self && (world.entities[o] as EntityState).alive) best = o;
        }
      }
    }
    if (best !== current) this.targetSince[self] = world.tick;
    this.targets[self] = best;
    return best < 0 ? self : best;
  }
}
