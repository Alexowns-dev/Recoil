import { tdmTeamSizeFor } from '../levels/arenas';
import { loadProfile } from './profile';
import { MatchTally, recordMatch } from './stats';
import { mapNameOf } from './clips';
import type { Camera } from 'three';
import { botDifficulties, brawlInsane, type BotLevel, type GameConfig } from '../sim/config';
import type { EntityState, LevelDef, Vec3 } from '../sim/types';
import { vec3 } from '../sim/vec';
import type { BrawlNames } from '../ui/brawlHud';
import { EnemyBar } from '../ui/enemyBar';
import type { Hud } from '../ui/hud';
import { TdmHud, TEAM_CSS } from '../ui/tdmHud';
import { TeamTags } from '../ui/teamTags';
import { GUN_NAMES } from '../ui/weaponHud';
import type { ModeSetup } from './modeSetup';
import { TDM_NAMES, TdmMatch } from './tdmMatch';
import { addXp, XP } from './xp';
import { noteMatch } from './economy/rewards';
import { t } from '../i18n/i18n';

/** The player's own name on tags and in the feed (v3 M30). */
const playerName = (): string => loadProfile().name;

/** Figure colors (hex): the player's team in blues, the enemy team in reds. */
const BLUE_FIGURES = [0x3f7fd8, 0x2f9ad8, 0x4f6fe0, 0x3aa0c8];
const RED_FIGURES = [0xd8423f, 0xe0603a, 0xc8384f, 0xd85a2e, 0xe04a5a];

/**
 * Everything a Team Deathmatch needs around the match (v3 M28): names and team colors,
 * teammates' name tags through walls, a health bar over each enemy in sight, the TDM HUD.
 * Returns a ModeSetup like the other modes.
 */
export function createTdmSetup(
  level: LevelDef,
  config: GameConfig,
  root: HTMLElement,
  hud: Hud,
  botLevel: BotLevel,
): ModeSetup {
  const match = new TdmMatch(
    level,
    config,
    botLevel === 'insane' ? brawlInsane : botDifficulties[botLevel],
    (Math.random() * 1e9) >>> 0,
    undefined,
    tdmTeamSizeFor(level.id),
  );
  const { session, mode } = match;
  const first = session.firstBot;
  const names: BrawlNames = {
    name: (e) => (e === 0 ? playerName() : (TDM_NAMES[e - first] ?? `Bot ${e}`)),
    color: (e) => (e === 0 ? '#ffc94a' : TEAM_CSS[mode.teamOf(e) === 0 ? 0 : 1]),
  };
  const tdmHud = new TdmHud(root, names, config.rules.tdmKills);
  const figureColors = new Map<number, number>();
  const mates: number[] = [];
  const bars: (EnemyBar | null)[] = [];
  const counts = [0, 0];
  for (let i = 0; i < match.botCount; i++) {
    const e = first + i;
    const team = mode.teamOf(e);
    const k = counts[team] ?? 0;
    counts[team] = k + 1;
    const palette = team === 0 ? BLUE_FIGURES : RED_FIGURES;
    figureColors.set(e, palette[k % palette.length] as number);
    if (team === 0) mates.push(e);
    bars.push(team === 0 ? null : new EnemyBar(root));
  }

  const setup: ModeSetup = {
    session,
    playMode: null,
    trialMode: null,
    trial: null,
    duel: null,
    aim: null,
    tdm: match,
    brawlNames: names,
    figureColors,
    isTeammate: (e) => e !== 0 && mode.teamOf(e) === 0,
    step: (cmd) => match.tick(cmd),
    restart: () => {
      match.restart();
      tdmHud.reset();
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
  mode.onScore = (killer, victim, reason, assists) => {
    tally.note(killer, victim);
    const k = killer >= 0 ? (session.world.entities[killer] as EntityState) : null;
    const mine = assists.includes(0);
    tdmHud.onScore(killer, victim, reason, t(GUN_NAMES[k?.weapon ?? 0] ?? ''), mine);
    if (mine) addXp(XP.assist);
    setup.onTdmScore?.(killer, victim, mine);
    if (killer === 0 && reason === 'ringOut') setup.onOwnRingOut?.();
    if (killer >= 0) setup.onKill?.(killer, victim);
  };
  mode.onFinish = (winner) => {
    addXp(XP.tdmPlayed + (winner === 0 ? XP.tdmWin : 0));
    noteMatch({ mode: 'tdm', won: winner === 0, botLevel });
    const result = winner === 0 ? 'win' : winner < 0 ? 'draw' : 'loss';
    recordMatch(
      'tdm',
      mapNameOf(level),
      result,
      tally,
      `${mode.teamKills[0]} : ${mode.teamKills[1]}`,
    );
    tally.reset();
    const show = (): void => setup.onTdmFinish?.(winner, mode.teamKills, mode.scores);
    if (setup.beforeFinish) setup.beforeFinish(show);
    else show();
  };

  const tags = new TeamTags(
    root,
    mates.map((e) => names.name(e)),
  );
  const placeMate = (i: number, out: Vec3): boolean => {
    const e = mates[i] as number;
    session.interpolatedPosition(e, renderAlpha, out);
    return (session.world.entities[e] as EntityState).alive;
  };
  let renderAlpha = 1;
  const pos = vec3();
  const height = config.body.height;
  setup.update = (alpha: number, camera: Camera) => {
    const player = session.player;
    tdmHud.update(
      mode.teamKills,
      mode.scores,
      mode.version,
      mode.ticksLeft(session.world.tick),
      player.alive,
    );
    hud.setHp(player.hp, config.weapon.maxHp);
    hud.setShield(player.alive && player.invulnerable);
    renderAlpha = alpha;
    tags.update(placeMate, height, camera);
    for (let i = 0; i < match.botCount; i++) {
      const e = first + i;
      const bot = session.world.entities[e] as EntityState;
      if (!bars[i]) continue;
      session.interpolatedPosition(e, alpha, pos);
      bars[i]?.update(bot.alive, pos, height, bot.hp, config.weapon.maxHp, camera, level.boxes);
    }
  };
  return setup;
}
