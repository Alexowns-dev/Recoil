import { Vector3, type Camera } from 'three';
import { cloneConfig, defaultConfig, TICK_DT } from '../sim/config';
import { Buttons, type InputCmd, type LevelDef } from '../sim/types';
import type { BodyExtents } from '../sim/collision';
import { bodyExtents } from '../sim/crouch';
import { canWallKick } from '../sim/wallKick';
import { AudioEngine } from '../audio/engine';
import { GameAudio } from '../audio/gameAudio';
import { playSound } from '../audio/synth';
import { WindAmbience } from '../audio/wind';
import { boundCodes } from '../input/bindings';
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
import { createRenderContext } from '../render/scene';
import { SpeedLines } from '../render/speedLines';
import { VelocityArrow } from '../render/velocityArrow';
import { WeaponView, type WeaponMotion } from '../render/weaponView';
import { DebugOverlay } from '../ui/debugOverlay';
import { downloadJson } from '../ui/download';
import { Hud } from '../ui/hud';
import { levelName } from '../ui/mainMenu';
import { PauseMenu } from '../ui/pauseMenu';
import { SettingsMenu } from '../ui/settingsMenu';
import { TuningPanel } from '../ui/tuningPanel';
import { FeedbackController } from './feedback';
import { FixedLoop } from './loop';
import { createModeSetup, parseBotLevel } from './modeSetup';
import { parseAimMode } from './modes/aimTraining';
import { createOnlineSetup } from './onlineSetup';
import { loadSettings, saveSettings, type Settings } from './settings';
import { installTestHook, isTestMode, testHookEnabled, type KickflipTestHook } from './testHook';
import { activeStyle } from '../render/style';

const MAX_TICKS_PER_FRAME = 5;
const FOG_NEAR = 40;
const FOG_FAR = 140;

/** `online`: 'create' or a room code for an online duel; otherwise a local game on `level`. */
const WALL_KICK_TIP =
  'Wall-kick: in the air, jump against a wall (holding jump works too). The arrows above the crosshair light up when a kick is possible.';

export function startApp(root: HTMLElement, level: LevelDef, online: string | null = null): void {
  const canvas = document.createElement('canvas');
  canvas.className = 'game-canvas';
  root.appendChild(canvas);

  const ctx = createRenderContext(canvas, level);
  const { camera, renderer, scene } = ctx;
  const config = cloneConfig(defaultConfig);
  const keyboard = new Keyboard(window);
  const look = new MouseLook(document);
  const sampler = new InputSampler(keyboard, look, document);
  const loop = new FixedLoop(TICK_DT, MAX_TICKS_PER_FRAME);

  const hud = new Hud(root);
  const audioEngine = new AudioEngine();
  const wind = activeStyle().world ? new WindAmbience() : null;
  let lastCharges = -1;
  const audio = new GameAudio({
    play: (name, intensity) => {
      const out = audioEngine.output;
      if (out) playSound(out, name, intensity);
    },
  });
  const botParam = new URLSearchParams(window.location.search).get('bot');
  const modes = online
    ? createOnlineSetup(online, scene, root, hud, audio)
    : createModeSetup(
        level,
        config,
        scene,
        root,
        hud,
        audio,
        parseBotLevel(botParam),
        parseAimMode(new URLSearchParams(window.location.search).get('aim')),
      );
  const { session, playMode, trialMode, trial } = modes;
  const debug = new DebugOverlay(root);
  const arrow = new VelocityArrow(scene);
  const entityView = new EntityView(scene, session, config);
  const effects = new Effects(scene, level);
  const weaponView = new WeaponView();
  weaponView.setAspect(camera.aspect);
  const sparks = new HitBurst(scene);
  const speedLines = new SpeedLines();
  const landing = new LandingDip();
  const cameraMotion = new CameraMotion();
  new FeedbackController({
    session,
    camera,
    audio,
    effects,
    sparks,
    entities: entityView,
    weapon: weaponView,
    hud,
    landing,
  });
  const eyeHeight = new EyeHeight(config.body.eyeHeight);
  const debugExtents: BodyExtents = { halfWidth: 0, height: 0 };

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
    audioEngine.setVolumes(s.masterVolume, s.sfxVolume);
    saveSettings(s);
  };
  applySettings(settings);

  const testMode = isTestMode();
  let paused = !testMode;
  let manual = false;

  const restart = (): void => {
    modes.restart();
    look.yaw = session.player.yaw;
    look.pitch = 0;
    loop.reset();
    eyeHeight.snap(config.body.eyeHeight);
    landing.reset();
    cameraMotion.reset();
  };
  restart();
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
    pauseMenu.setVisible(paused);
    if (!paused) {
      settingsMenu.setVisible(false);
      tuning.setVisible(false);
      pauseMenu.setPanelVisible(true);
      loop.reset();
      sampler.clearLatched();
    }
  });
  const pauseMenu = new PauseMenu(
    root,
    online ? `Online duel · ${levelName(level)}` : levelName(level),
    {
      resume: () => {
        audioEngine.unlock(); // browsers only allow audio after a user gesture
        void lock.request().then((error) => pauseMenu.setError(error));
      },
      restart: () => restart(),
      settings: () => {
        pauseMenu.setPanelVisible(false);
        settingsMenu.setVisible(true);
      },
      tuning: () => tuning.setVisible(true),
      mainMenu: () => {
        window.location.href = window.location.pathname;
      },
    },
    online
      ? { restartLabel: 'Rematch (after the round)', showTuning: false, hint: WALL_KICK_TIP }
      : level.aim
        ? {}
        : { hint: WALL_KICK_TIP },
  );
  modes.attachPauseNote?.(pauseMenu.note);
  const settingsMenu = new SettingsMenu(root, settings, applySettings, () => {
    settingsMenu.setVisible(false);
    pauseMenu.setPanelVisible(true);
  });
  pauseMenu.setVisible(paused);

  window.addEventListener('keydown', (e) => {
    if (paused || e.repeat) return;
    if (settings.bindings.restart.includes(e.code)) restart();
    if (settings.bindings.debug.includes(e.code)) debug.setVisible(!debug.isVisible);
  });
  window.addEventListener('resize', () => {
    ctx.resize();
    weaponView.setAspect(camera.aspect);
  });

  let debugCamera: Camera | null = null;
  const eye = new Vector3();
  const renderFrame = (alpha: number): void => {
    session.interpolatedPosition(0, alpha, eye);
    entityView.update(alpha);
    trial?.update(alpha);
    modes.update(alpha, camera);
    arrow.update(debug.isVisible, eye, session.player.vel);
    // The landing dip is left out in manual test mode (screenshots must not depend on timing).
    const dip = manual ? 0 : landing.offset + cameraMotion.bob;
    camera.position.set(eye.x, eye.y + eyeHeight.value + dip, eye.z);
    // Mouse look applies every frame; in manual test mode the camera follows the sim.
    if (manual) camera.rotation.set(session.player.pitch, session.player.yaw, 0);
    else camera.rotation.set(look.pitch, look.yaw, cameraMotion.roll);
    ctx.updateScenery(performance.now() / 1000);
    renderer.info.reset();
    renderer.clear();
    if (debugCamera) {
      renderer.render(scene, debugCamera);
      return;
    }
    renderer.render(scene, camera);
    weaponView.render(renderer);
    speedLines.render(renderer);
  };

  let hook: KickflipTestHook | undefined;
  let heldInput: InputCmd | null = null;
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
        },
      exportReplay: () => trial?.exportReplay() ?? null,
      getDuel: () =>
        modes.duel && {
          scores: [...modes.duel.mode.scores],
          ticksLeft: modes.duel.mode.ticksLeft(session.world.tick),
          finished: modes.duel.mode.finished,
          botEntity: modes.duel.botEntity,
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
      step: (cmd) => modes.step(cmd),
    });
  }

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
  };
  // Rendered positions for the effects (created once: no closure per frame).
  let frameAlpha = 1;
  const posOf = (i: number, out: Vector3): Vector3 => {
    session.interpolatedPosition(i, frameAlpha, out);
    return out;
  };
  const frame = (now: number): void => {
    // Clamp huge gaps (debugger, tab switch); FixedLoop caps ticks per frame anyway.
    const dt = Math.min((now - last) / 1000, 0.25);
    last = now;
    if (modes.drive) modes.drive(dt, () => heldInput ?? sampler.sample(), paused);
    else if (!paused && !manual) {
      const ticks = loop.advance(dt);
      for (let i = 0; i < ticks; i++) modes.step(sampler.sample());
    }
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
    cameraMotion.update(dt, {
      sliding: p.slideTicks > 0,
      onGround: p.onGround,
      speed,
      sprintSpeed: mv.sprintMaxSpeed,
    });
    fovNow += (targetFov - fovNow) * Math.min(1, dt * 6);
    if (Math.abs(fovNow - ctx.fovHorizontalDeg) > 0.01) ctx.setFov(fovNow);
    speedLines.update(speed, dt, now / 1000, camera.aspect, settings.speedLines);
    frameAlpha = manual || modes.drive ? 1 : loop.alpha;
    renderFrame(frameAlpha);
    effects.track(session.world.entities, posOf, dt);
    effects.update(dt, camera);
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
    weaponView.update(dt, weaponMotion);
    wind?.update(audioEngine, speed, dt);
    if (lastCharges >= 0 && p.charges > lastCharges && p.alive) audio.chargeReady();
    lastCharges = p.charges;
    hud.setSpeed(speed);
    hud.setCharges(p.charges, config.weapon.maxCharges);
    if (playMode) hud.setRingOuts(playMode.ringOuts, false);
    // Wall-kick hint at the crosshair (and in the debug overlay).
    bodyExtents(p, config, debugExtents);
    const kickReady = p.alive && canWallKick(p, config.movement, level.boxes, debugExtents);
    hud.setKickReady(kickReady);
    if (debug.isVisible) {
      debug.update(dt, session.world.tick, p, renderer.info.render.calls, kickReady);
    }
    if (hook) {
      hook.frame++;
      hook.drawCalls = renderer.info.render.calls;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
