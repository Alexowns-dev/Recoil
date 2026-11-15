import { loadProfile } from './profile';
import { MatchTally, recordMatch } from './stats';
import { mapNameOf } from './clips';
import type { Camera } from 'three';
import { botDifficulties, brawlInsane, type BotLevel, type GameConfig } from '../sim/config';
import type { EntityState, LevelDef } from '../sim/types';
import { vec3 } from '../sim/vec';
import { brawlBotsFor } from '../levels/arenas';
import { BrawlHud, type BrawlNames } from '../ui/brawlHud';
import { EnemyBar } from '../ui/enemyBar';
import type { Hud } from '../ui/hud';
import { GUN_NAMES } from '../ui/weaponHud';
import { BRAWL_NAMES, BrawlMatch } from './brawlMatch';
import type { BrawlScore } from './modes/brawl';
import type { ModeSetup } from './modeSetup';
import { addXp, XP } from './xp';
import { noteMatch } from './economy/rewards';
import { t } from '../i18n/i18n';

/** The player's own name on tags and in the feed (v3 M30). */
const playerName = (): string => loadProfile().name;

/** Figure colors per bot (hex) and the same as CSS for names. */
const COLORS = [0xd8423f, 0x3f7fd8, 0x4caf50, 0x9b59d8, 0xe08a2e, 0x2ec4c4, 0xe05aa0, 0xd8c23f];

function css(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

/**
 * Everything a Brawl needs around the match (v2 M24): names and colors per bot, a health
 * bar over each one in sight, the Brawl HUD. Returns a ModeSetup like the other modes.
 */
export function createBrawlSetup(
  level: LevelDef,
  config: GameConfig,
  root: HTMLElement,
  hud: Hud,
  botLevel: BotLevel,
): ModeSetup {
  // `&bots=<n>` overrides the arena's count (v4 M33: a full lobby on the island, for tests).
  const asked = Number(new URLSearchParams(window.location.search).get('bots'));
  const botCount = asked >= 1 && asked <= 40 ? Math.floor(asked) : brawlBotsFor(level.id);
  const match = new BrawlMatch(
    level,
    config,
    botLevel === 'insane' ? brawlInsane : botDifficulties[botLevel],
    botCount,
    (Math.random() * 1e9) >>> 0,
  );
  const session = match.session;
  const first = session.firstBot;
  const names: BrawlNames = {
    name: (e) => (e === 0 ? playerName() : (BRAWL_NAMES[e - first] ?? `Bot ${e}`)),
    color: (e) => (e === 0 ? '#ffc94a' : css(COLORS[(e - first) % COLORS.length] as number)),
  };
  const brawlHud = new BrawlHud(root, names, config.rules.brawlKills);
  const bars = Array.from({ length: botCount }, () => new EnemyBar(root));
  const figureColors = new Map<number, number>();
  for (let i = 0; i < botCount; i++) {
    figureColors.set(first + i, COLORS[i % COLORS.length] as number);
  }

  const setup: ModeSetup = {
    session,
    playMode: null,
    trialMode: null,
    trial: null,
    duel: null,
    aim: null,
    brawl: match,
    brawlNames: names,
    figureColors,
    step: (cmd) => match.tick(cmd),
    restart: () => {
      match.restart();
      brawlHud.reset();
    },
    update: () => undefined,
    onPlayerFacing: null,
  };

  hud.showRingOuts(false);
  hud.showHp(true);
  root.classList.add('duel-mode');
  match.onRespawn = (entity, yaw) => {
    if (entity === 0) setup.onPlayerFacing?.(yaw);
  };
  const tally = new MatchTally();
  match.mode.onScore = (killer, victim, reason) => {
    tally.note(killer, victim);
    const k = killer >= 0 ? (session.world.entities[killer] as EntityState) : null;
    brawlHud.onScore(killer, victim, reason, t(GUN_NAMES[k?.weapon ?? 0] ?? ''));
    setup.onBrawlScore?.(killer, victim, reason);
    if (killer === 0 && reason === 'ringOut') setup.onOwnRingOut?.();
    if (killer >= 0) setup.onKill?.(killer, victim);
  };
  match.mode.onFinish = (ranking) => {
    const place = ranking.findIndex((r) => r.entity === 0);
    addXp(XP.brawlPlayed + (XP.brawlPlace[place] ?? 0));
    noteMatch({ mode: 'brawl', place, botLevel });
    recordMatch(
      'brawl',
      mapNameOf(level),
      place === 0 ? 'win' : 'loss',
      tally,
      `${place + 1}. of ${ranking.length}`,
    );
    tally.reset();
    const show = (): void => setup.onBrawlFinish?.(ranking);
    if (setup.beforeFinish) setup.beforeFinish(show);
    else show();
  };

  const pos = vec3();
  let ranking: BrawlScore[] = [];
  let rankedAt = -1;
  setup.update = (alpha: number, camera: Camera) => {
    const { mode } = match;
    const player = session.player;
    // Sorted only after a score changed: no garbage per frame (smooth frame times).
    if (rankedAt !== mode.version) {
      rankedAt = mode.version;
      ranking = mode.ranking();
    }
    brawlHud.update(ranking, mode.ticksLeft(session.world.tick), player.alive);
    hud.setHp(player.hp, config.weapon.maxHp);
    hud.setShield(player.alive && player.invulnerable);
    for (let i = 0; i < botCount; i++) {
      const e = first + i;
      const bot = session.world.entities[e] as EntityState;
      session.interpolatedPosition(e, alpha, pos);
      (bars[i] as EnemyBar).update(
        bot.alive,
        pos,
        config.body.height,
        bot.hp,
        config.weapon.maxHp,
        camera,
        level.boxes,
      );
    }
  };
  return setup;
}
