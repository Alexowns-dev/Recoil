import { Bot } from '../bot/bot';
import type { BotDifficulty, GameConfig } from '../sim/config';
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
  /** A side respawned facing `yaw` (after the bots were reset). */
  onRespawn: ((side: DuelSide, yaw: number) => void) | null = null;

  constructor(
    level: LevelDef,
    config: GameConfig,
    botSkill: BotDifficulty,
    seed: number,
    opponent?: { skill: BotDifficulty; seed: number },
  ) {
    const duel = level.duel as DuelDef;
    this.mode = new DuelMode(duel);
    config.weapon.infiniteAmmo = false; // duels count rounds and reload (M16)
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

  restart(): void {
    this.session.restart();
    this.resetBots();
  }

  private resetBots(): void {
    const { entities } = this.session.world;
    this.bot.reset((entities[this.botEntity] as EntityState).yaw);
    this.playerBot?.reset((entities[0] as EntityState).yaw);
  }
}
