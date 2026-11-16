import { MatchTally, recordMatch } from './stats';
import { mapNameOf } from './clips';
import { updateProfile } from './profile';
import { addXp, XP } from './xp';
import { noteAimRound, noteMatch } from './economy/rewards';
import { markBolts } from './economy/wallet';
import { showXpToast } from '../ui/xpLine';
import type { Camera, PerspectiveCamera, Scene } from 'three';
import { botDifficulties, cloneConfig, type BotLevel, type GameConfig } from '../sim/config';
import type { EntityState, InputCmd, LevelDef } from '../sim/types';
import type { GameAudio } from '../audio/gameAudio';
import { EnemyBar } from '../ui/enemyBar';
import { vec3 } from '../sim/vec';
import { DuelHud } from '../ui/duelHud';
import type { Hud } from '../ui/hud';
import { DuelMatch } from './duelMatch';
import type { BrawlMatch } from './brawlMatch';
import { createBrawlSetup } from './brawlSetup';
import { createRoyaleSetup } from './royaleSetup';
import type { RoyaleMode } from './modes/royale';
import type { TdmMatch } from './tdmMatch';
import { createTdmSetup } from './tdmSetup';
import type { TdmScore } from './modes/tdm';
import type { BrawlReason, BrawlScore } from './modes/brawl';
import type { BrawlNames } from '../ui/brawlHud';
import { PlaygroundMode } from './modes/playground';
import { TimeTrialMode } from './modes/timeTrial';
import { AimTrainingMode, loadAimBest, saveAimBest, type AimMode } from './modes/aimTraining';
import { TargetView } from '../render/targets';
import { AimHud } from '../ui/aimHud';
import { Session } from './session';
import type { OnlineSnapshot } from './testHook';
import type { ViewSession } from './viewSession';
import { TimeTrialController } from './timeTrialController';
import { applyArenaRoundTimes } from './arenaRules';
import { t } from '../i18n/i18n';

export function parseBotLevel(value: string | null): BotLevel {
  return value === 'easy' || value === 'hard' || value === 'insane' ? value : 'medium';
}

/** Everything that depends on the kind of level: playground, time trial or duel. */
export interface ModeSetup {
  session: ViewSession;
  playMode: PlaygroundMode | null;
  trialMode: TimeTrialMode | null;
  trial: TimeTrialController | null;
  duel: DuelMatch | null;
  aim: AimTrainingMode | null;
  /** Brawl (v2 M24): everyone against everyone. */
  brawl?: BrawlMatch | null;
  /** Battle Royale rules on the Brawl match (v4 M34). */
  royale?: RoyaleMode | null;
  /**
   * Places the camera itself this frame (Battle Royale: spectating, the winner's orbit);
   * false leaves the normal view. `dt` in s.
   */
  cameraOverride?: (camera: PerspectiveCamera, now: number, dt: number, alpha: number) => boolean;
  /** Battle Royale: supply drops for the minimap. */
  dropMarks?: () => readonly { x: number; z: number }[];
  brawlNames?: BrawlNames;
  /** Own figure colors per entity (Brawl bots). */
  figureColors?: ReadonlyMap<number, number>;
  onBrawlScore?: ((killer: number, victim: number, reason: BrawlReason) => void) | null;
  onBrawlFinish?: ((ranking: readonly BrawlScore[]) => void) | null;
  /** Team Deathmatch (v3 M28): 4 vs 4 with bot teammates. */
  tdm?: TdmMatch | null;
  /** Entities on the player's team (minimap dots, no enemy marks). */
  isTeammate?: (entity: number) => boolean;
  /** A score; `assisted`: the player earned an assist on it. */
  onTdmScore?: ((killer: number, victim: number, assisted: boolean) => void) | null;
  onTdmFinish?:
    ((winner: number, teamKills: readonly number[], scores: readonly TdmScore[]) => void) | null;
  /** Steps the world once with the player's command (bots decide first in duels). */
  step(cmd: InputCmd): void;
  /** `weapon`: a duel round's only gun (M21); undefined keeps the free choice. */
  restart(weapon?: number): void;
  /** Duels with the round flow (M21): scores and the end go there instead of the HUD. */
  onDuelScore?: ((side: 0 | 1, reason: 'kill' | 'ringOut') => void) | null;
  onDuelFinish?: ((scores: readonly [number, number]) => void) | null;
  /** v3 M31: the player knocked someone off the map (no kill event, the same reward). */
  onOwnRingOut?: (() => void) | null;
  /** v2 M26 (final kill cam): a point scored, `killer` entity over `victim` entity. */
  onKill?: ((killer: number, victim: number) => void) | null;
  /** v2 M26: runs before the result screen (the final kill cam), then `done`. */
  beforeFinish?: ((done: () => void) => void) | null;
  /** v2 M26: a new round started (online rematch; offline rounds go through restart). */
  onRematch?: (() => void) | null;
  /** Per frame, after the world state for this frame is final. */
  update(alpha: number, camera: Camera): void;
  /** Called when the player respawns somewhere and should face `yaw`. */
  onPlayerFacing: ((yaw: number) => void) | null;
  /** Online: ticks follow the server clock, not the local loop (render alpha is then 1). */
  drive?: (
    dtSeconds: number,
    sample: () => InputCmd,
    paused: boolean,
    afterTick: () => void,
  ) => void;
  /** Online: mirrors the connection state into the pause menu, which covers the screen. */
  attachPauseNote?: (el: HTMLElement) => void;
  /** Online state for the test hook. */
  getOnline?: () => OnlineSnapshot;
}

export function createModeSetup(
  level: LevelDef,
  config: GameConfig,
  scene: Scene,
  root: HTMLElement,
  hud: Hud,
  audio: GameAudio,
  botLevel: BotLevel,
  aimMode: AimMode = 'flick',
  fight: 'duel' | 'brawl' | 'tdm' | 'royale' = 'duel',
): ModeSetup {
  applyArenaRoundTimes(config, level.id);
  if (fight === 'royale' && level.duel && level.sky) {
    return createRoyaleSetup(level, config, scene, root, hud, botLevel, audio);
  }
  if (fight === 'brawl' && level.duel) return createBrawlSetup(level, config, root, hud, botLevel);
  if (fight === 'tdm' && level.duel) return createTdmSetup(level, config, root, hud, botLevel);
  // A big map without a fight picked (v4 M33) is walked alone: no duel on an island.
  const duel =
    !level.chunk && level.duel
      ? new DuelMatch(level, config, botDifficulties[botLevel], (Math.random() * 1e9) >>> 0)
      : null;
  const aim =
    !duel && level.aim
      ? new AimTrainingMode(aimMode, level, config.body.eyeHeight, (Math.random() * 1e9) >>> 0)
      : null;
  const trialMode = !duel && !aim && level.course ? new TimeTrialMode(level.course) : null;
  const playMode = !duel && !trialMode && !aim ? new PlaygroundMode() : null;
  // Aim training without recoil: the range is about aiming, not about staying on the island.
  const sessionConfig = aim ? cloneConfig(config) : config;
  if (aim) for (const g of sessionConfig.guns) g.recoilImpulse = 0;
  const session = duel
    ? duel.session
    : new Session(level, sessionConfig, trialMode ?? playMode ?? aim);
  const trial = trialMode
    ? new TimeTrialController(session, trialMode, config, scene, root, audio)
    : null;

  const setup: ModeSetup = {
    session,
    playMode,
    trialMode,
    trial,
    duel,
    aim,
    step: (cmd) => (duel ? duel.tick(cmd) : session.tick(cmd)),
    restart: (weapon) => {
      if (duel) duel.restart(weapon);
      else session.restart();
      trial?.onRestart();
      duelHud?.hideEnd();
      aimHud?.hideEnd();
    },
    update: (_alpha, camera) => trial?.guide(camera),
    onPlayerFacing: null,
  };

  hud.showRingOuts(playMode !== null && level.dummies.length > 0);
  hud.showHp(duel !== null);
  // Duels show HP, score and rounds; the speed readout is for practice.
  root.classList.toggle('duel-mode', duel !== null);
  if (playMode) {
    playMode.onRingOut = (count) => {
      hud.setRingOuts(count, true);
      audio.ringOut();
    };
  }
  if (trialMode) trialMode.onRespawn = (yaw) => setup.onPlayerFacing?.(yaw);

  let aimHud: AimHud | null = null;
  if (aim) {
    // No speed readout on the range: only what the drill needs.
    root.classList.add('aim-training');
    const ah = new AimHud(root, aim.mode);
    aimHud = ah;
    const targets = new TargetView(scene, aim.target.radius);
    aim.onTargetHit = (precise, pos) => {
      targets.burst(pos);
      hud.flashHit(precise);
      audio.confirmedHit(precise);
    };
    aim.onFinish = (r) => {
      const isNew = saveAimBest(r.mode, r.score);
      ah.showEnd(r, loadAimBest(r.mode), isNew);
      markBolts();
      addXp(XP.aimRound);
      noteAimRound();
      showXpToast(root, XP.aimRound);
    };
    let last = performance.now();
    setup.update = (_alpha, camera) => {
      const now = performance.now();
      const tick = session.world.tick;
      ah.update(aim.started, aim.ticksLeft(tick), aim.score());
      targets.update((now - last) / 1000, camera, aim.target.pos, !aim.finished);
      last = now;
    };
  }

  let duelHud: DuelHud | null = null;
  if (duel) {
    const dh = new DuelHud(
      root,
      `${t('BOT')} · ${t(botLevel.charAt(0).toUpperCase() + botLevel.slice(1))}`,
    );
    duelHud = dh;
    const bar = new EnemyBar(root);
    const bot = session.world.entities[duel.botEntity] as EntityState;
    duel.onRespawn = (side, yaw) => {
      if (side === 0) setup.onPlayerFacing?.(yaw);
    };
    // The player's kills and deaths this match, for the profile (v3 M30).
    const tally = new MatchTally();
    duel.mode.onScore = (side, reason) => {
      dh.flashScore(side);
      tally.note(side === 0 ? 0 : duel.botEntity, side === 0 ? duel.botEntity : 0);
      setup.onDuelScore?.(side, reason);
      if (side === 0 && reason === 'ringOut') setup.onOwnRingOut?.();
      const scorer = side === 0 ? 0 : duel.botEntity;
      setup.onKill?.(scorer, scorer === 0 ? duel.botEntity : 0);
    };
    duel.mode.onFinish = (scores) => {
      // Progress first: the result screen shows the XP it brought.
      const won = scores[0] > scores[1];
      const result = won ? 'win' : scores[0] === scores[1] ? 'draw' : 'loss';
      recordMatch('duel', mapNameOf(level), result, tally, `${scores[0]} : ${scores[1]}`);
      tally.reset();
      updateProfile((p) => {
        p.xp += XP.duelPlayed + (won ? XP.duelWin[botLevel] : 0);
        if (!won) return;
        p.wins[botLevel]++;
        if (botLevel === 'insane' && !p.insaneArenas.includes(level.id)) {
          p.insaneArenas.push(level.id);
        }
      });
      noteMatch({ mode: 'duel', won, botLevel });
      const show = (): void => {
        if (setup.onDuelFinish) setup.onDuelFinish(scores);
        else dh.showEnd(scores);
      };
      if (setup.beforeFinish) setup.beforeFinish(show);
      else show();
    };
    const botPos = vec3();
    setup.update = (alpha, camera) => {
      const { mode } = duel;
      dh.update(mode.scores, mode.ticksLeft(session.world.tick), session.player.alive);
      hud.setHp(session.player.hp, config.weapon.maxHp);
      hud.setShield(session.player.alive && session.player.invulnerable);
      session.interpolatedPosition(duel.botEntity, alpha, botPos);
      bar.update(
        bot.alive,
        botPos,
        config.body.height,
        bot.hp,
        config.weapon.maxHp,
        camera,
        level.boxes,
      );
    };
  }
  return setup;
}
