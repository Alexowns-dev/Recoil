import { BOT_ROBOTS, type RobotId } from '../render/robots';
import { robotUnlocked } from './unlocks';
import { loadProfile } from './profile';
import { levelFor } from './xp';
import { createKillCam } from './killCamSetup';
import { createClips, type ClipControl } from './clips';
import { createClipViewer, type LoadedClip } from './clipViewer';
import type { KillCamShot } from './killCam';
import { DynamicView } from '../render/dynamicView';
import { Vector3, type Camera, type WebGLRenderer } from 'three';
import { cloneConfig, defaultConfig, secondsToTicks, TICK_DT, WeaponId } from '../sim/config';
import { adsFraction, gunOf, gunSpread, magazineOf } from '../sim/gun';
import { Buttons, SimEventKind, type InputCmd, type LevelDef } from '../sim/types';
import { GUN_NAMES } from '../ui/weaponHud';
import { AudioEngine } from '../audio/engine';
import { GameAudio, type SoundPlayer } from '../audio/gameAudio';
import { IslandLife } from './islandLife';
import { compileWithHidden } from '../render/compileHidden';
import { SpatialMix } from '../audio/spatial';
import { playSound, type SoundName } from '../audio/synth';
import { Footsteps } from './footsteps';
import { Stage } from './modes/royale';
import { useTicksOf } from './modes/royaleSupplies';
import { Minimap } from '../ui/minimap';
import { DamageNumbers } from '../ui/damageNumbers';
import { WindAmbience } from '../audio/wind';
import { boundCodes, keyLabel, mouseCode } from '../input/bindings';
import { InputSampler } from '../input/inputSampler';
import { Keyboard } from '../input/keyboard';
import { MouseLook } from '../input/mouseLook';
import { PointerLock } from '../input/pointerLock';
import { createDebugCamera } from '../render/debugView';
import { Effects } from '../render/effects';
import { EntityView } from '../render/entities';
import { EyeHeight } from '../render/eyeHeight';
import { LandingDip } from '../render/landingDip';
import { CameraMotion } from '../render/cameraMotion';
import { speedFovDeg, sprintFovExtraDeg } from '../render/fov';
import { HitBurst } from '../render/hitBurst';
import { createGameRenderContext, FrameMonitor } from './graphics';
import { bootDone } from '../ui/boot';
import { royaleTips, tipsHtml, tipsWanted, watchTipsBox } from '../ui/royaleTips';
import { SpeedLines } from '../render/speedLines';
import { VelocityArrow } from '../render/velocityArrow';
import { WeaponView, type WeaponMotion } from '../render/weaponView';
import { DebugOverlay } from '../ui/debugOverlay';
import { downloadJson } from '../ui/download';
import { Hud } from '../ui/hud';
import { levelName } from '../ui/mainMenu';
import { PauseMenu } from '../ui/pauseMenu';
import { applyCrosshair } from '../ui/crosshair';
import { BrawlFlow } from '../ui/brawlFlow';
import { TdmFlow } from '../ui/tdmFlow';
import { createNextMatch } from './nextMatch';
import { DeathCamera } from '../render/deathCamera';
import { DeathScreen, type KillerInfo } from '../ui/deathScreen';
import { DuelFlow } from '../ui/duelFlow';
import { Guide } from '../ui/guide';
import { SettingsMenu } from '../ui/settingsMenu';
import { TuningPanel } from '../ui/tuningPanel';
import { WeaponHud } from '../ui/weaponHud';
import { FeedbackController } from './feedback';
import { FixedLoop } from './loop';
import { createModeSetup, parseBotLevel } from './modeSetup';
import { parseAimMode } from './modes/aimTraining';
import { createOnlineSetup } from './onlineSetup';
import { equippedFinish, equippedLooks } from './economy/looks';
import { loadLoadout } from './economy/loadout';
import { setRewardMode } from './economy/rewards';
import { dressBots, rewardTag, rewardToasts } from './economy/gameHooks';
import { gunSensitivity, loadSettings, saveSettings, type Settings } from './settings';
import {
  enterFullscreen,
  exitFullscreen,
  installEscapeRelease,
  isFullscreen,
} from '../input/fullscreen';
import { installTestHook, isTestMode, testHookEnabled, type KickflipTestHook } from './testHook';
import { activeStyle } from '../render/style';
import { BotWarmup } from './botWarmup';
import { t } from '../i18n/i18n';

const MAX_TICKS_PER_FRAME = 5;
const FOG_NEAR = 40;
const FOG_FAR = 140;
/** ms per frame the bots' warm-up may take while the start card and countdown show. */
const WARMUP_MS = 3;

/** Field of view while fully aimed, as a share of the normal one, by `WeaponId` (M16). */
const ADS_ZOOM = [0.82, 0.3, 0.8];
/** Render-side smoothing of aiming and of the view kick (s): sim values step at 60 Hz. */
const ADS_TAU = 0.025;
const PUNCH_TAU = 0.025;
const DEG = Math.PI / 180;

/** `online`: 'create' or a room code for an online duel; otherwise a local game on `level`. */
const roundSlotCache: number[][] = [];
/** The weapons of a class: the pistol, its gun and the knife (cached, no garbage per frame). */
function roundSlots(gun: number): number[] {
  return (roundSlotCache[gun] ??= [...new Set([WeaponId.pistol, gun, WeaponId.knife])]);
}

/** m/s of falling, and m above the level's kill line, from which a fall fades to black. */
const VOID_FALL_SPEED = 12;
const VOID_FADE = 10;

/** `?mode=`: a duel arena played as a Brawl or a Team Deathmatch (else a duel). */
/** Slots a Battle Royale fighter can switch to (filled gun slots and the knife). */
const slotList: number[] = [];
function filledSlots(p: { slotWeapons: readonly number[] }): readonly number[] {
  slotList.length = 0;
  for (let s = 0; s < 3; s++) if ((p.slotWeapons[s] ?? -1) >= 0) slotList.push(s);
  slotList.push(3);
  return slotList;
}

function fightParam(mode: string | null): 'duel' | 'brawl' | 'tdm' | 'royale' {
  return mode === 'brawl' || mode === 'tdm' || mode === 'royale' ? mode : 'duel';
}

function botLabel(level: string): string {
  return level.charAt(0).toUpperCase() + level.slice(1);
}

const MOVE_TIP = t(
  'Tip: jump and shoot the floor to fly higher; shoot behind you mid-air to dash forward.',
);

export function startApp(
  root: HTMLElement,
  level: LevelDef,
  online: string | null = null,
  clip: LoadedClip | null = null,
): void {
  const canvas = document.createElement('canvas');
  canvas.className = 'game-canvas';
  root.appendChild(canvas);
  // A soft vignette over the picture (v2 M23): CSS, so it costs the GPU nothing.
  if (activeStyle().world) {
    const vignette = document.createElement('div');
    vignette.className = 'vignette';
    root.appendChild(vignette);
  }

  const ctx = createGameRenderContext(canvas, level, loadSettings().quality, isTestMode());
  const { camera, renderer, scene } = ctx;
  const config = cloneConfig(defaultConfig);
  const keyboard = new Keyboard(window);
  const look = new MouseLook(document);
  const sampler = new InputSampler(keyboard, look, document);
  const loop = new FixedLoop(TICK_DT, MAX_TICKS_PER_FRAME);

  const hud = new Hud(root);
  const hudEl = root.querySelector<HTMLElement>('.hud') ?? root;
  const weaponHud = new WeaponHud(hudEl);
  const audioEngine = new AudioEngine();
  // Other players' sounds in 3D; walls between muffle them.
  const spatial = new SpatialMix(audioEngine);
  spatial.boxes = level.boxes;
  const wind = activeStyle().world ? new WindAmbience() : null;
  let lastCharges = -1;
  let lastHp = 0;
  // What a clip keeps of the sound: all of it, as it plays (set once the clips exist).
  let soundTape: ClipControl | null = null;
  let tapePaused = false;
  const speakers: SoundPlayer = {
    play: (name, intensity, pan) => {
      const out = audioEngine.output;
      if (out) playSound(out, name, intensity, pan);
    },
    playAt: (name, intensity, x, y, z) => spatial.play(name, intensity, x, y, z),
  };
  // Everything the game plays goes through here (clips record it as it plays).
  const recorded = {
    play: (name: SoundName, intensity?: number, pan?: number): void => {
      if (!tapePaused) soundTape?.noteSound(name, intensity ?? 1, pan ?? 0);
      speakers.play(name, intensity, pan);
    },
    playAt: (name: SoundName, intensity: number, x: number, y: number, z: number): void => {
      if (!tapePaused) soundTape?.noteSound(name, intensity, 0, x, y, z, true);
      speakers.playAt?.(name, intensity, x, y, z);
    },
  };
  const audio = new GameAudio(recorded);
  const botParam = new URLSearchParams(window.location.search).get('bot');
  const modes = online
    ? createOnlineSetup(online, scene, root, hud, audio, level)
    : createModeSetup(
        level,
        config,
        scene,
        root,
        hud,
        audio,
        parseBotLevel(botParam),
        parseAimMode(new URLSearchParams(window.location.search).get('aim')),
        fightParam(new URLSearchParams(window.location.search).get('mode')),
      );
  const { session, playMode, trialMode, trial } = modes;
  const debug = new DebugOverlay(root);
  const arrow = new VelocityArrow(scene);
  // The player's robot (v3 M30), the bots each one of the free ones.
  const ownRobot = loadProfile().robot;
  const entityView = new EntityView(scene, session, config, (i) =>
    i === 0 && robotUnlocked(ownRobot)
      ? (ownRobot as RobotId)
      : (BOT_ROBOTS[(i * 3 + level.id.length) % BOT_ROBOTS.length] as RobotId),
  );
  for (const [entity, color] of modes.figureColors ?? []) entityView.setColor(entity, color);
  const effects = new Effects(scene, level);
  const dynamicView = new DynamicView(scene, level);
  // Locker milestone: a skin per gun, the player's robot finish, Battle Royale bots in
  // finishes of their own (other modes keep their telling colors), Bolts for this mode.
  const { looks, animated } = equippedLooks();
  const weaponView = new WeaponView(looks, animated);
  entityView.setFinish(0, equippedFinish(loadLoadout()));
  if (modes.royale) dressBots(entityView, session.firstBot, session.world.entities.length);
  setRewardMode(rewardTag(modes, online));
  rewardToasts(hudEl, modes.royale !== undefined && modes.royale !== null);
  weaponView.setAspect(camera.aspect);
  weaponView.setEnvironment(ctx.environment);
  const sparks = new HitBurst(scene);
  const speedLines = new SpeedLines();
  const landing = new LandingDip();
  const cameraMotion = new CameraMotion();
  const damageNumbers = new DamageNumbers(root);
  const feedback = new FeedbackController({
    session,
    camera,
    audio,
    effects,
    sparks,
    entities: entityView,
    weapon: weaponView,
    hud,
    landing,
    damage: damageNumbers,
  });
  const eyeHeight = new EyeHeight(config.body.eyeHeight);
  const footsteps = new Footsteps(session, audio);
  // The radar (v2 M27) in fights: duels, Brawl, online.
  const fight = modes.duel || modes.brawl || modes.tdm || online;
  const minimap = fight ? new Minimap(hudEl, level, modes.isTeammate) : null;
  if (minimap && modes.royale) minimap.zone = modes.royale.zone;
  if (minimap && modes.dropMarks) minimap.marks = modes.dropMarks;
  // Island life on Halcyon Isle: gulls, whales, the secrets' props, the echo, a storm now and then.
  const stormParam = new URLSearchParams(window.location.search).get('storm');
  const island =
    level.id === 'royale' && !online
      ? new IslandLife({
          level,
          scene,
          atmosphere: ctx.atmosphere,
          engine: audioEngine,
          playAt: recorded.playAt,
          royale: modes.royale ?? null,
          drops: ctx.quality.lite ? 1800 : 5000,
          storm: stormParam === '1' ? 'on' : stormParam === '0' ? 'off' : 'auto',
        })
      : null;
  // Tests reach island life (e.g. a lightning strike for a screenshot).
  if (island && testHookEnabled) Object.assign(window, { __island: island });
  if (minimap) {
    const before = session.onShot;
    session.onShot = (shot) => {
      before?.(shot);
      minimap.noteShot(shot, performance.now());
    };
  }
  const earDir = new Vector3();
  // The final kill cam (v2 M26): the round's last kill from the killer's eyes, before the
  // result screen; duels and Brawls, offline and online. Made after the feedback, so it
  // can listen to the shots too.
  const muzzle = new Vector3();
  const nameOf = (e: number): string =>
    e === 0
      ? loadProfile().name
      : (modes.brawlNames?.name(e) ?? (online ? t('Opponent') : t('Bot')));
  const colorOf = (e: number): string =>
    e === 0 ? activeStyle().accent : (modes.brawlNames?.color(e) ?? activeStyle().opponentText);
  // Death and respawn (v3 M29 playtest): the view falls, a card names who got you, the
  // picture fades back in on the respawn.
  const deathCam = new DeathCamera(() => session.world.dynamic.solids);
  const deathScreen = new DeathScreen(root);
  const mode = new URLSearchParams(window.location.search).get('mode');
  const rules = session.world.config.rules;
  deathScreen.setRespawnTime(
    mode === 'tdm'
      ? rules.tdmRespawnDelay
      : mode === 'brawl'
        ? rules.brawlRespawnDelay
        : rules.duelRespawnDelay,
  );
  let killer: KillerInfo | null = null;
  let wasAlive = true;
  {
    const before = session.onEvent;
    session.onEvent = (event) => {
      before?.(event);
      if (event.kind !== SimEventKind.kill || event.entity !== 0) return;
      const by = event.other;
      const k = by >= 0 && by !== 0 ? session.world.entities[by] : undefined;
      killer = k
        ? { name: nameOf(by), color: colorOf(by), weapon: t(GUN_NAMES[k.weapon] ?? ''), hp: k.hp }
        : null;
    };
  }
  // Clips (v3 M29): the last 30 s are always on tape, also online; K keeps them.
  const clips = clip ? null : createClips(session, session.world.config, root);
  soundTape = clips;
  // A replayed shot of the one whose eyes we see: out of the gun in view, with its kick.
  const ownReplayShot = (shot: Readonly<KillCamShot>, weight: number, silent = false): void => {
    weaponView.onFire(shot.secondary);
    if (!silent) {
      audio.onShot({ ...shot, recoil: false, hitSomething: false, normal: shot.end, shooter: 0 });
    }
    if (weight > 0) effects.shot(weaponView.muzzleWorld(camera, muzzle), shot.end, true, weight);
  };
  const killCam = fight
    ? createKillCam(
        session,
        session.world.config,
        root,
        entityView,
        effects,
        sparks,
        {
          name: nameOf,
          color: colorOf,
          detail: (e) =>
            e === 0
              ? t('Level {n}', { n: levelFor(loadProfile().xp).level })
              : online
                ? t('Online')
                : `${botLabel(parseBotLevel(botParam))} bot`,
        },
        ownReplayShot,
        (stage) => audio.killStage(stage),
      )
    : null;
  // Watching a saved clip: the sim stands still, the clip drives the view.
  const viewer = clip
    ? createClipViewer({
        session,
        clip,
        config: session.world.config,
        root,
        canvas,
        view: entityView,
        effects,
        sparks,
        audio,
        speakers,
        engine: audioEngine,
        ownShot: ownReplayShot,
        exportFirst: new URLSearchParams(window.location.search).get('export') === '1',
      })
    : null;
  if (killCam) {
    modes.onKill = (killer, victim) => killCam.noteKill(killer, victim);
    modes.beforeFinish = (done) => killCam.playFinal(done);
    modes.onRematch = () => killCam.reset();
  }

  let settings: Settings = loadSettings();
  let fovNow = settings.fovDeg;
  const applySettings = (s: Settings): void => {
    settings = s;
    look.sensitivity = s.sensitivity;
    config.movement.autoHop = s.autoHop;
    sampler.setBindings(s.bindings);
    sampler.doubleTapSprint = s.doubleTapSprint;
    landing.enabled = s.landingDip;
    cameraMotion.bobEnabled = s.viewBob;
    keyboard.setGameKeys(boundCodes(s.bindings));
    applyCrosshair(hudEl, s);
    audioEngine.setVolumes(s.masterVolume, s.sfxVolume);
    monitor.configure(s.dynamicRes, s.showFps);
    damageNumbers.enabled = s.damageNumbers;
    if (minimap) minimap.enabled = s.minimap;
    if (!s.fullscreen) exitFullscreen();
    saveSettings(s);
  };
  const monitor = new FrameMonitor(ctx, hudEl, settings.quality, isTestMode());
  applySettings(settings);

  const testMode = isTestMode();
  let paused = !testMode;
  let manual = false;

  // The map vote after a match (v3 M29), not online.
  const nextMatch = createNextMatch(
    root,
    level.id,
    online ? null : modes.tdm ? 'tdm' : modes.brawl ? 'brawl' : modes.duel ? 'duel' : null,
    modes.tdm ? modes.tdm.botCount : modes.brawl ? modes.brawl.botCount : 1,
  );
  const restart = (weapon?: number): void => {
    nextMatch.cancel();
    deathCam.reset();
    deathScreen.reset();
    modes.restart(weapon);
    // The round starts with its class gun in hand (v3 M29), not the last key pressed.
    sampler.select(session.player.weapon);
    killCam?.reset();
    look.yaw = session.player.yaw;
    look.pitch = 0;
    loop.reset();
    eyeHeight.snap(config.body.eyeHeight);
    landing.reset();
    cameraMotion.reset();
  };
  restart();
  // Duels against a bot (M21): pick a weapon, count down, a result screen with a rematch.
  // Test mode keeps the old direct start unless `flow=1` asks for it.
  const flowWanted = !testMode || new URLSearchParams(window.location.search).get('flow') === '1';
  const brawlFlow =
    modes.brawl && modes.brawlNames && flowWanted
      ? new BrawlFlow(root, {
          subtitle: `${levelName(level)} · ${t('vs {n} {level} bots', { n: modes.brawl.botCount, level: botLabel(parseBotLevel(botParam)) })}`,
          ...(modes.royale
            ? {
                title: t('Battle Royale'),
                // The tips card from the loading screen stays up until the fight starts.
                introHtml: () => {
                  if (!tipsWanted()) {
                    return `<p class="flow-intro">${t('Drop from the sky island, loot, outlast the zone. One life: be the last one standing.')}</p>`;
                  }
                  watchTipsBox();
                  return tipsHtml(royaleTips(settings.bindings, config.rules));
                },
              }
            : {}),
          kills: config.rules.brawlKills,
          names: modes.brawlNames,
          startRound: () => restart(),
          requestLock: () => {
            audioEngine.unlock();
            if (!testMode) void captureMouse();
          },
          releaseLock: () => document.exitPointerLock?.(),
          mainMenu: () => {
            window.location.href = window.location.pathname;
          },
        })
      : null;
  const duelFlow =
    modes.duel && !online && flowWanted
      ? new DuelFlow(root, {
          subtitle: `${levelName(level)} · ${t('vs {level} bot', { level: botLabel(parseBotLevel(botParam)) })}`,
          gunKeys: () =>
            (['weapon1', 'weapon2', 'weapon3', 'weapon4'] as const).map((a) =>
              keyLabel(settings.bindings[a][0] ?? ''),
            ),
          startRound: () => restart(),
          requestLock: () => {
            audioEngine.unlock();
            if (!testMode) void captureMouse();
          },
          releaseLock: () => document.exitPointerLock?.(),
          mainMenu: () => {
            window.location.href = window.location.pathname;
          },
        })
      : null;
  const tdmFlow =
    modes.tdm && modes.brawlNames && flowWanted
      ? new TdmFlow(root, {
          subtitle: `${levelName(level)} · ${modes.tdm.teamSize} vs ${modes.tdm.teamSize} · ${t('{level} bots', { level: botLabel(parseBotLevel(botParam)) })}`,
          teamSize: modes.tdm.teamSize,
          kills: config.rules.tdmKills,
          minutes: Math.round(config.rules.tdmDuration / 60),
          names: modes.brawlNames,
          startRound: () => restart(),
          requestLock: () => {
            audioEngine.unlock();
            if (!testMode) void captureMouse();
          },
          releaseLock: () => document.exitPointerLock?.(),
          mainMenu: () => {
            window.location.href = window.location.pathname;
          },
        })
      : null;
  if (tdmFlow) {
    modes.onTdmScore = (killer, victim, assisted) => {
      if (killer === 0) tdmFlow.stats.kills++;
      if (victim === 0) tdmFlow.stats.deaths++;
      if (assisted) tdmFlow.assists++;
    };
    modes.onTdmFinish = (winner, kills, scores) => {
      tdmFlow.finish(winner, kills, scores);
      nextMatch.start();
    };
  }
  const flow = duelFlow ?? brawlFlow ?? tdmFlow;
  // The bots' first questions, worked out while the start card and the countdown show.
  const botWarmup = flow ? new BotWarmup(session.world) : null;
  if (brawlFlow) {
    modes.onBrawlScore = (killer, victim, reason) => {
      if (killer === 0 && reason === 'kill') brawlFlow.stats.kills++;
      else if (killer === 0) brawlFlow.stats.ringOuts++;
      if (victim === 0) brawlFlow.stats.deaths++;
    };
    modes.onBrawlFinish = (ranking) => {
      brawlFlow.finish(ranking);
      nextMatch.start();
    };
  }
  if (flow) {
    feedback.onOwnShot = (hit, head) => {
      if (flow.state !== 'playing') return;
      flow.stats.shots++;
      if (hit) flow.stats.hits++;
      if (head) flow.stats.headshots++;
    };
  }
  if (duelFlow) {
    const flow = duelFlow;
    modes.onDuelScore = (side, reason) => {
      if (side === 0 && reason === 'kill') flow.stats.kills++;
      else if (side === 0) flow.stats.ringOuts++;
      else flow.stats.deaths++;
    };
    modes.onDuelFinish = (scores) => {
      flow.finish(scores);
      nextMatch.start();
    };
  }
  // A ring-out pays like a kill: the kill sound's next stage, the kill marker.
  modes.onOwnRingOut = () => {
    audio.ownKill(session.world.tick);
    hud.flashKill(false);
  };
  // After a fall or a duel respawn, face the direction of the respawn point.
  modes.onPlayerFacing = (yaw) => {
    look.yaw = yaw;
    look.pitch = 0;
  };

  const tuning = new TuningPanel(config);
  tuning.setVisible(false);
  if (trial) {
    tuning.addActions('Run', {
      'Export last run (replay)': () => {
        const replay = trial.exportReplay();
        downloadJson(`kickflip-${level.id}-${replay.result.ticks}t.json`, JSON.stringify(replay));
      },
      'Clear best time': () => trial.clearRecord(),
    });
  }
  const lock = new PointerLock(canvas, (locked) => {
    if (testMode) return;
    paused = !locked;
    look.enabled = locked;
    // Flow screens and the final replay stand in for the pause menu.
    if (flow && (flow.ownsScreen || killCam?.cam.playing)) {
      pauseMenu.setVisible(false);
      if (locked) {
        loop.reset();
        sampler.clearLatched();
      }
      return;
    }
    pauseMenu.setVisible(paused);
    if (!paused) {
      settingsMenu.setVisible(false);
      guide.setVisible(false);
      tuning.setVisible(false);
      pauseMenu.setPanelVisible(true);
      loop.reset();
      sampler.clearLatched();
    }
  });
  installEscapeRelease();
  // Both need the click that started this; the lock first, as fullscreen uses the click up.
  const captureMouse = async (): Promise<string | null> => {
    const locking = lock.request();
    if (settings.fullscreen) void enterFullscreen();
    return locking;
  };
  const pauseMenu = new PauseMenu(
    root,
    online
      ? `${t('Online duel')} · ${levelName(level)}`
      : modes.royale
        ? `${t('Battle Royale')} · ${levelName(level)}`
        : modes.brawl
          ? `${t('Brawl')} · ${levelName(level)}`
          : modes.tdm
            ? `${t('Team Deathmatch')} · ${levelName(level)}`
            : levelName(level),
    {
      resume: () => {
        audioEngine.unlock(); // browsers only allow audio after a user gesture
        void captureMouse().then((error) => pauseMenu.setError(error));
      },
      fullscreen: () => {
        // The button says what happens now, and the next start keeps to it.
        const on = !isFullscreen();
        applySettings({ ...settings, fullscreen: on });
        settingsMenu.sync(settings);
        if (on) void enterFullscreen();
      },
      restart: () => {
        // Duels go back to the weapon pick.
        if (flow) {
          pauseMenu.setVisible(false);
          flow.start();
        } else restart();
      },
      settings: () => {
        pauseMenu.setPanelVisible(false);
        settingsMenu.setVisible(true);
      },
      guide: () => {
        pauseMenu.setPanelVisible(false);
        guide.setVisible(true);
      },
      tuning: () => tuning.setVisible(true),
      mainMenu: () => {
        window.location.href = window.location.pathname;
      },
    },
    online
      ? { restartLabel: t('Rematch (after the round)'), showTuning: false, hint: MOVE_TIP }
      : level.aim
        ? {}
        : { hint: MOVE_TIP },
  );
  modes.attachPauseNote?.(pauseMenu.note);
  const settingsMenu = new SettingsMenu(root, settings, applySettings, () => {
    settingsMenu.setVisible(false);
    pauseMenu.setPanelVisible(true);
  });
  const guide = new Guide(root, () => {
    guide.setVisible(false);
    pauseMenu.setPanelVisible(true);
  });
  pauseMenu.setVisible(paused && !flow);
  flow?.start();

  // One-shot actions: a key or a bound middle or side mouse button.
  const pressedAction = (code: string): void => {
    if (viewer) return;
    if ((!paused || killCam?.cam.playing) && settings.bindings.clip.includes(code)) {
      clips?.request();
    }
    if (paused) return;
    // In duels the key reloads (the sampler sends it); it restarts only in practice modes.
    const practice = session.world.config.weapon.infiniteAmmo && !online;
    if (settings.bindings.restart.includes(code) && practice) {
      restart();
    }
    if (settings.bindings.debug.includes(code)) debug.setVisible(!debug.isVisible);
  };
  window.addEventListener('keydown', (e) => {
    if (!e.repeat) pressedAction(e.code);
  });
  window.addEventListener('mousedown', (e) => {
    const code = mouseCode(e.button);
    if (code) pressedAction(code);
  });
  window.addEventListener('resize', () => {
    ctx.resize();
    weaponView.setAspect(camera.aspect);
  });

  let debugCamera: Camera | null = null;
  // The weapon and speed lines over the world (inside the post chain when there is one).
  const overlays = [
    // No gun in hand while dead (v3 M29).
    (r: WebGLRenderer): void => {
      if (
        (session.player.alive || manual) &&
        !root.classList.contains('cinematic') &&
        !root.classList.contains('spectating') &&
        !root.classList.contains('gliding')
      ) {
        weaponView.render(r);
      }
    },
    (r: WebGLRenderer): void => speedLines.render(r),
  ];
  const killCamOverlays = [(r: WebGLRenderer): void => weaponView.render(r)];
  const eye = new Vector3();
  let lastRenderAt = performance.now();
  /** Battle Royale glide: extra field of view (degrees) and bank (radians), eased. */
  let glideFov = 0;
  let glideRoll = 0;
  const renderFrame = (alpha: number): void => {
    const now = performance.now();
    const frameDt = Math.min(0.1, (now - lastRenderAt) / 1000);
    lastRenderAt = now;
    viewer?.frame(now, camera);
    const replaying = viewer !== null || (killCam?.frame(now, camera) ?? false);
    tapePaused = replaying; // a kill cam's sounds are not part of the game's tape
    session.interpolatedPosition(0, alpha, eye);
    entityView.update(alpha);
    dynamicView.update(session.world, alpha, performance.now() / 1000);
    trial?.update(alpha);
    arrow.update(debug.isVisible, eye, session.player.vel);
    // The landing dip is left out in manual test mode (screenshots must not depend on timing).
    const dip = manual ? 0 : landing.offset + cameraMotion.bob;
    // Dead: the view sinks and tips over; back alive: it rises from a crouch, gun drawn.
    const alive = session.player.alive;
    if (alive && !wasAlive && !replaying) {
      eyeHeight.snap(config.body.crouchEyeHeight);
      weaponView.drawIn();
      killer = null;
    }
    wasAlive = alive;
    deathCam.update(
      frameDt,
      alive || replaying || manual,
      eye,
      session.player.vel,
      eyeHeight.value,
      look.yaw,
      look.pitch,
    );
    if (replaying) deathScreen.reset();
    else if (fight) {
      // A long fall out of the map fades out before it ends (no endless drop).
      const p = session.player;
      const dropping = alive && p.vel.y < -VOID_FALL_SPEED && p.pos.y < level.killY + VOID_FADE;
      deathScreen.update(alive, killer, dropping || (!alive && deathCam.overVoid));
    }
    // Battle Royale: spectating after the end, the orbit round the winner (v4 M36).
    const overridden = !replaying && (modes.cameraOverride?.(camera, now, frameDt, alpha) ?? false);
    if (overridden) {
      // The mode placed the camera.
    } else if (deathCam.active) camera.position.set(deathCam.x, deathCam.y, deathCam.z);
    else if (!replaying) camera.position.set(eye.x, eye.y + eyeHeight.value + dip, eye.z);
    // Mouse look applies every frame; in manual test mode the camera follows the sim.
    // The view kick of recent shots rides on top of the aim (the sim shoots along both).
    if (replaying || overridden) {
      // The kill cam placed the camera in the killer's eyes (or the mode placed it).
    } else if (manual) {
      const p = session.player;
      camera.rotation.set(p.pitch + p.punchPitch, p.yaw + p.punchYaw, 0);
    } else if (deathCam.active) {
      camera.rotation.set(deathCam.pitch, deathCam.yaw, deathCam.roll);
    } else {
      camera.rotation.set(
        look.pitch + punchPitch,
        look.yaw + punchYaw,
        cameraMotion.roll + cameraMotion.extraRoll,
      );
    }
    // Mode overlays (enemy health bars) test sight lines from this frame's camera: with
    // last frame's, a bar showed through walls for a moment after a respawn teleport.
    camera.updateMatrixWorld();
    if (!replaying) killCam?.record(now, alpha, camera);
    // The ears follow the camera (3D sound, v2 M26).
    camera.getWorldDirection(earDir);
    audioEngine.listen(
      camera.position.x,
      camera.position.y,
      camera.position.z,
      earDir.x,
      earDir.y,
      earDir.z,
    );
    modes.update(alpha, camera);
    ctx.updateScenery(performance.now() / 1000);
    renderer.info.reset();
    if (debugCamera) {
      renderer.setRenderTarget(null);
      renderer.clear();
      renderer.render(scene, debugCamera);
      return;
    }
    // The kill cam shows the killer's gun, without speed lines.
    // The gun shows through someone's eyes only (not behind them in the clip's chase view).
    ctx.render(replaying ? (viewer && !viewer.eyes ? [] : killCamOverlays) : overlays);
    clips?.afterRender(canvas);
    viewer?.afterRender(lastScoped);
  };

  let hook: KickflipTestHook | undefined;
  let heldInput: InputCmd | null = null;
  const stepAndRecord = (cmd: InputCmd): void => {
    modes.step(cmd);
    island?.observe(session.world);
    clips?.record();
  };
  if (testHookEnabled) {
    hook = installTestHook({
      session,
      renderer,
      renderFrame: () => renderFrame(1),
      isPaused: () => paused,
      setManual: (on) => {
        manual = on;
        loop.reset();
      },
      setLook: (yaw, pitch) => {
        look.yaw = yaw;
        look.pitch = pitch;
      },
      restart,
      setDebugVisible: (on) => debug.setVisible(on),
      setDebugView: (view) => {
        debugCamera = view ? createDebugCamera(level, view, camera.aspect) : null;
        root.classList.toggle('debug-view', view !== null);
        if (view) ctx.setFog(1e6, 2e6);
        else ctx.setFog(FOG_NEAR, FOG_FAR);
      },
      getRingOuts: () => playMode?.ringOuts ?? 0,
      getRun: () =>
        trialMode && {
          started: trialMode.started,
          finished: trialMode.finished,
          next: trialMode.next,
          elapsedTicks: trialMode.elapsedTicks(session.world.tick),
          splits: [...trialMode.splits],
          checkpoints: (session.level.course?.checkpoints ?? []).map((cp) => ({
            x: (cp.min.x + cp.max.x) / 2,
            y: cp.min.y,
            z: (cp.min.z + cp.max.z) / 2,
          })),
        },
      exportReplay: () => trial?.exportReplay() ?? null,
      // Team Deathmatch reports the team scores here too (the bot: the first enemy).
      getDuel: () =>
        modes.duel
          ? {
              scores: [...modes.duel.mode.scores],
              ticksLeft: modes.duel.mode.ticksLeft(session.world.tick),
              finished: modes.duel.mode.finished,
              botEntity: modes.duel.botEntity,
            }
          : modes.tdm
            ? {
                scores: [...modes.tdm.mode.teamKills],
                ticksLeft: modes.tdm.mode.ticksLeft(session.world.tick),
                finished: modes.tdm.mode.finished,
                botEntity: modes.tdm.mode.ranking(1)[0]?.entity ?? -1,
              }
            : null,
      endMatch: () => {
        if (modes.tdm) modes.tdm.mode.endTick = session.world.tick;
      },
      getOnline: () => modes.getOnline?.() ?? null,
      getAim: () => {
        const aim = modes.aim;
        if (!aim) return null;
        const t = aim.target;
        return {
          mode: aim.mode,
          started: aim.started,
          finished: aim.finished,
          ticksLeft: aim.ticksLeft(session.world.tick),
          score: aim.score(),
          hits: aim.hits,
          shots: aim.shots,
          target: { x: t.pos.x, y: t.pos.y, z: t.pos.z, radius: t.radius },
        };
      },
      setHeldInput: (cmd) => {
        heldInput = cmd;
      },
      step: stepAndRecord,
    });
  }

  let adsView = 0;
  let lastReloadTicks = 0;
  let lastWeapon = -1;
  let lastScoped = false;
  let punchPitch = 0;
  let punchYaw = 0;
  let last = performance.now();
  const weaponMotion: WeaponMotion = {
    charges: 0,
    maxCharges: 0,
    yaw: 0,
    pitch: 0,
    speed: 0,
    onGround: true,
    sprinting: false,
    walkSpeed: 0,
    sprintSpeed: 0,
    weapon: 0,
    ads: 0,
    scoped: false,
    switching: 0,
    switchTime: 0.3,
    reloading: 0,
    supply: -1,
    supplyProgress: 0,
  };
  // Rendered positions for the effects (created once: no closure per frame).
  let frameAlpha = 1;
  const posOf = (i: number, out: Vector3): Vector3 => {
    session.interpolatedPosition(i, frameAlpha, out);
    return out;
  };
  let drawn = false;
  const frame = (now: number): void => {
    if (!drawn) {
      drawn = true;
      // The loading screen leaves once this first frame is drawn.
      requestAnimationFrame(bootDone);
    }
    // Clamp huge gaps (debugger, tab switch); FixedLoop caps ticks per frame anyway.
    const dt = Math.min((now - last) / 1000, 0.25);
    monitor.frame(now - last);
    last = now;
    flow?.update(now);
    if (modes.drive) {
      modes.drive(
        dt,
        () => heldInput ?? sampler.sample(),
        paused,
        () => clips?.record(),
      );
    } else if (!paused && !manual && !flow?.holding && !killCam?.cam.playing && !viewer) {
      const ticks = loop.advance(dt);
      for (let i = 0; i < ticks; i++) {
        stepAndRecord(heldInput ?? sampler.sample());
      }
    } else if (flow?.holding) botWarmup?.step(WARMUP_MS);
    const p = session.player;
    const speed = Math.sqrt(p.vel.x * p.vel.x + p.vel.z * p.vel.z);
    const targetEye = p.crouched ? config.body.crouchEyeHeight : config.body.eyeHeight;
    // Manual test mode snaps, so screenshots do not depend on frame timing.
    if (manual) eyeHeight.snap(targetEye);
    else eyeHeight.update(targetEye, dt);
    const mv = config.movement;
    const sprintExtra = settings.sprintFov
      ? sprintFovExtraDeg(speed, mv.groundMaxSpeed, mv.sprintMaxSpeed)
      : 0;
    const targetFov =
      (settings.speedFov ? speedFovDeg(settings.fovDeg, speed) : settings.fovDeg) + sprintExtra;
    landing.update(dt);
    // The slide's side seen from the view: its direction against the view's right vector.
    const slideSide =
      p.slideTicks > 0 ? p.slideDirX * Math.cos(look.yaw) - p.slideDirZ * Math.sin(look.yaw) : 0;
    cameraMotion.update(dt, {
      sliding: p.slideTicks > 0,
      slideSide: Math.abs(slideSide) < 0.3 ? 0 : slideSide,
      onGround: p.onGround,
      speed,
      sprintSpeed: mv.sprintMaxSpeed,
    });
    fovNow += (targetFov - fovNow) * Math.min(1, dt * 6);
    const slideFov = cameraMotion.fov;
    // Aiming down sights zooms fast (a quickscope takes 0.15 s); the mouse slows with it.
    // Online, the client's own copy of the server config is the one the sim reads.
    const simConfig = session.world.config;
    const gun = gunOf(p, simConfig);
    const adsTarget = p.alive ? adsFraction(p, gun) : 0;
    adsView = manual ? adsTarget : adsView + (adsTarget - adsView) * (1 - Math.exp(-dt / ADS_TAU));
    const kPunch = manual ? 1 : 1 - Math.exp(-dt / PUNCH_TAU);
    punchPitch += (p.punchPitch - punchPitch) * kPunch;
    punchYaw += (p.punchYaw - punchYaw) * kPunch;
    // The final kill cam aims with the killer: its gun's zoom and scope (v2 M26).
    const kc = viewer ? viewer.player : killCam?.cam.playing ? killCam.cam : null;
    const viewAds = kc ? kc.ads : adsView;
    const viewWeapon = kc ? kc.weapon : p.weapon;
    const zoom = 1 - (1 - (ADS_ZOOM[viewWeapon] ?? 1)) * viewAds;
    // Gliding down in a Battle Royale (v4 M37 playtest: "cleaner, cooler"): the view widens
    // with the fall speed, banks into turns, and the gun is put away.
    const gliding = modes.royale?.stage[0] === Stage.drop && p.alive;
    const fall = gliding ? Math.max(0, -p.vel.y) : 0;
    glideFov += ((gliding ? Math.min(14, fall * 0.4) : 0) - glideFov) * Math.min(1, dt * 3);
    const right = Math.cos(look.yaw) * p.vel.x - Math.sin(look.yaw) * p.vel.z;
    const bank = gliding ? Math.max(-0.22, Math.min(0.22, -right * 0.012)) : 0;
    glideRoll += (bank - glideRoll) * Math.min(1, dt * 4);
    cameraMotion.extraRoll = glideRoll;
    root.classList.toggle('gliding', gliding);
    const viewFov = (fovNow + slideFov + glideFov) * zoom;
    if (Math.abs(viewFov - ctx.fovHorizontalDeg) > 0.01) ctx.setFov(viewFov);
    look.zoomScale = Math.tan((viewFov * DEG) / 2) / Math.tan((fovNow * DEG) / 2);
    look.gunScale = gunSensitivity(settings, p.weapon);
    speedLines.update(speed, dt, now / 1000, camera.aspect, settings.speedLines);
    frameAlpha = manual || modes.drive ? 1 : loop.alpha;
    renderFrame(frameAlpha);
    effects.track(session.world.entities, posOf, dt);
    effects.update(dt, camera);
    island?.update(dt, now / 1000, camera, session.world);
    sparks.update(dt);
    weaponMotion.charges = p.charges;
    weaponMotion.maxCharges = config.weapon.maxCharges;
    // No sway in manual test mode (screenshots must not depend on how the view jumped).
    weaponMotion.yaw = manual ? 0 : look.yaw;
    weaponMotion.pitch = manual ? 0 : look.pitch;
    weaponMotion.speed = speed;
    weaponMotion.onGround = p.onGround;
    weaponMotion.sprinting = !manual && (sampler.last.buttons & Buttons.sprint) !== 0;
    weaponMotion.walkSpeed = mv.groundMaxSpeed;
    weaponMotion.sprintSpeed = mv.sprintMaxSpeed;
    weaponMotion.weapon = p.weapon;
    // A one-gun round (M22): the wheel and Q switch between that gun and the knife.
    // Battle Royale: only the filled slots (and the knife's) can be chosen.
    const allowed = p.inventory ? filledSlots(p) : p.loadout >= 0 ? roundSlots(p.loadout) : null;
    sampler.allowed = allowed;
    if (allowed && !allowed.includes(sampler.weapon))
      sampler.select(p.inventory ? p.slot : p.weapon);
    weaponMotion.ads = adsView;
    // The scope shows exactly when the sniper is precise: what you see is what you hit.
    // A clip seen from behind (chase camera) shows no scope.
    const scoped = kc
      ? kc.weapon === WeaponId.sniper && kc.ads >= 1 && (viewer?.eyes ?? true)
      : p.weapon === WeaponId.sniper && adsTarget >= 1;
    weaponMotion.scoped = scoped;
    weaponMotion.switching = p.switchTicks / Math.max(1, secondsToTicks(gun.switchTime));
    weaponMotion.switchTime = gun.switchTime;
    weaponMotion.reloading = p.reloadTicks / Math.max(1, secondsToTicks(gun.reloadTime));
    weaponMotion.supply = p.alive ? p.useItem : -1;
    weaponMotion.supplyProgress =
      p.useItem >= 0 ? p.useTicks / Math.max(1, useTicksOf(p.useItem, config.rules)) : 0;
    if (kc) {
      // The killer's gun in the kill cam: its weapon and aim (scope included), no sway.
      weaponMotion.weapon = kc.weapon;
      weaponMotion.ads = kc.ads;
      weaponMotion.switching = 0;
      weaponMotion.reloading = 0;
      weaponMotion.supply = -1;
      weaponMotion.sprinting = false;
      weaponMotion.yaw = camera.rotation.y;
      weaponMotion.pitch = camera.rotation.x;
    }
    weaponView.update(dt, weaponMotion);
    wind?.update(audioEngine, speed, dt);
    if (!killCam?.cam.playing && !paused) footsteps.update(dt, frameAlpha);
    minimap?.update(now, camera.rotation.y, p, session.world.entities);
    if (lastCharges >= 0 && p.charges > lastCharges && p.alive) audio.chargeReady();
    // Health back after a kill (v3 M31): not the refill of a respawn.
    if (p.alive && lastHp > 0 && p.hp > lastHp && !viewer) {
      audio.heal();
      hud.flashHeal();
    }
    lastHp = p.hp;
    lastCharges = p.charges;
    hud.setSpeed(speed);
    // Any death ends the multi-kill: a fall or a ring-out comes without a kill event.
    if (!p.alive) audio.ownDeath();
    if (fight) hud.setStreak(audio.streak.remaining(session.world.tick), audio.streak.multi);
    hud.setCharges(p.charges, config.weapon.maxCharges);
    // No slide bars where slides are endless (practice).
    hud.setSlides(
      p.slideCharges,
      simConfig.movement.infiniteSlides ? 0 : simConfig.movement.slideCharges,
      1 - p.slideRechargeTicks / secondsToTicks(simConfig.movement.slideRecharge),
    );
    weaponHud.update(
      p.weapon,
      gun.melee ? -2 : simConfig.weapon.infiniteAmmo ? -1 : (p.ammo[p.weapon] ?? 0),
      // With an inventory the number after the slash is the reserve, not the magazine.
      p.inventory ? (p.reserve[p.weapon] ?? 0) : gun.magazine,
      p.reloadTicks > 0 ? 1 - weaponMotion.reloading : -1,
      allowed,
      magazineOf(p, p.weapon, simConfig),
    );
    // Spread ticks: the cone's edge in screen pixels (vertical FOV against the window height).
    const vHalf = (camera.fov * DEG) / 2;
    const gapPx = (Math.tan(gunSpread(p, simConfig)) / Math.tan(vHalf)) * (window.innerHeight / 2);
    weaponHud.setSpread(settings.crosshairDynamic ? gapPx : 0, !scoped && !level.aim);
    weaponHud.setScope(scoped);
    // Reload, switch and scope sounds come from state changes (render side).
    if (p.reloadTicks > 0 && lastReloadTicks === 0) audio.reloadStart();
    const full = (p.ammo[p.weapon] ?? 0) === gun.magazine;
    if (p.reloadTicks === 0 && lastReloadTicks > 0 && p.weapon === lastWeapon && full) {
      audio.reloadEnd();
    }
    if (lastWeapon >= 0 && p.weapon !== lastWeapon) audio.weaponSwitch();
    if (scoped && !lastScoped) audio.scopeIn();
    lastReloadTicks = p.reloadTicks;
    lastWeapon = p.weapon;
    lastScoped = scoped;
    if (playMode) hud.setRingOuts(playMode.ringOuts, false);
    if (debug.isVisible) debug.update(dt, session.world.tick, p, renderer.info.render.calls);
    if (hook) {
      hook.frame++;
      hook.drawCalls = renderer.info.render.calls;
    }
    requestAnimationFrame(frame);
  };
  // Build every shader now, not on first use (a stall on the first shot or kill).
  ctx.precompile(() => {
    weaponView.precompile(renderer);
    compileWithHidden(renderer, scene, camera);
  });
  requestAnimationFrame(frame);
}
