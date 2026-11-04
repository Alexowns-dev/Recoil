import { Bot } from '../bot/bot';
import { WeaponId, type BotDifficulty, type GameConfig } from '../sim/config';
import type { DuelDef, EntityState, InputCmd, LevelDef } from '../sim/types';
import { DuelMode, type DuelSide } from './modes/duel';
import { Session } from './session';

/**
 * A duel: session, duel rules and the bot on side 1. With `playerBot` set, a second bot
 * plays side 0 (headless bot-vs-bot runs); otherwise side 0 takes the player's input.
 */
export class DuelMatch {
  readonly session: Session;
  readonly mode: DuelMode;
  readonly bot: Bot;
  readonly playerBot: Bot | null;
  private round = 0;
  private restarts = 0;
  /** A side respawned facing `yaw` (after the bots were reset). */
  onRespawn: ((side: DuelSide, yaw: number) => void) | null = null;

  constructor(
    level: LevelDef,
    config: GameConfig,
    private readonly botSkill: BotDifficulty,
    private readonly seed: number,
    opponent?: { skill: BotDifficulty; seed: number },
  ) {
    const duel = level.duel as DuelDef;
    this.mode = new DuelMode(duel, seed);
    config.weapon.infiniteAmmo = false; // duels count rounds and reload (M16)
    config.movement.infiniteSlides = false; // slides cost charges in fights
    config.movement.hopFatigue = true; // endless bunny hops weaken
    this.session = new Session(level, config, this.mode, 1);
    this.bot = new Bot(duel, botSkill, seed);
    this.playerBot = opponent ? new Bot(duel, opponent.skill, opponent.seed) : null;
    this.mode.onRespawn = (side, yaw) => {
      if (side === 1) this.bot.reset(yaw);
      else this.playerBot?.reset(yaw);
      this.onRespawn?.(side, yaw);
    };
    this.resetBots();
  }

  get botEntity(): number {
    return this.session.firstBot;
  }

  /** One tick: the bot(s) decide on the tick-start state, then the world steps. */
  tick(playerCmd: InputCmd): void {
    const { session } = this;
    const world = session.world;
    session.setCommand(this.botEntity, this.bot.think(world, this.botEntity, 0));
    const cmd = this.playerBot ? this.playerBot.think(world, 0, this.botEntity) : playerCmd;
    session.tick(cmd);
  }

  /**
   * Restarts the duel. `playerWeapon` is the player's class for the round (v3 M29: the
   * sniper or the SMG, with the pistol and the knife; undefined keeps the free choice);
   * the bot takes a class its difficulty knows (easy bots: the pistol only).
   */
  restart(playerWeapon?: number): void {
    // Other spawn rolls every round.
    this.mode.reseed(this.seed + ++this.restarts * 7919);
    // A new style per round (rusher, lurker, sniper, jumper).
    this.bot.newRound();
    this.playerBot?.newRound();
    this.session.restart();
    if (playerWeapon !== undefined) {
      this.round++;
      const { entities } = this.session.world;
      this.lock(entities[0] as EntityState, playerWeapon);
      const classes = this.botSkill.weapons.filter((w) => w !== WeaponId.pistol);
      const botClass =
        classes[(this.seed + this.round) % Math.max(1, classes.length)] ?? WeaponId.pistol;
      this.lock(entities[this.botEntity] as EntityState, botClass);
      this.bot.setArms([...new Set([WeaponId.pistol, botClass])]);
    }
    this.resetBots();
  }

  private lock(e: EntityState, weapon: number): void {
    e.loadout = weapon;
    e.weapon = weapon;
  }

  private resetBots(): void {
    const { entities } = this.session.world;
    this.bot.reset((entities[this.botEntity] as EntityState).yaw);
    this.playerBot?.reset((entities[0] as EntityState).yaw);
  }
}
