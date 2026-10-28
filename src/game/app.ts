import { Vector3 } from 'three';
import { cloneConfig, defaultConfig, TICK_DT } from '../sim/config';
import type { LevelDef } from '../sim/types';
import { createRenderContext } from '../render/scene';
import { PointerLock } from '../input/pointerLock';
import { MouseLook } from '../input/mouseLook';
import { Keyboard } from '../input/keyboard';
import { InputSampler } from '../input/inputSampler';
import { PauseOverlay } from '../ui/pauseOverlay';
import { Hud } from '../ui/hud';
import { DebugOverlay } from '../ui/debugOverlay';
import { VelocityArrow } from '../render/velocityArrow';
import { TuningPanel } from '../ui/tuningPanel';
import { EyeHeight } from '../render/eyeHeight';
import { EntityView } from '../render/entities';
import { Effects } from '../render/effects';
import { WeaponView } from '../render/weaponView';
import { createDebugCamera } from '../render/debugView';
import type { Camera } from 'three';
import { bodyExtents } from '../sim/crouch';
import { canWallKick } from '../sim/wallKick';
import type { BodyExtents } from '../sim/collision';
import { FixedLoop } from './loop';
import { Session } from './session';
import { PlaygroundMode } from './modes/playground';
import { TimeTrialMode } from './modes/timeTrial';
import { TimeTrialController } from './timeTrialController';
import { downloadJson } from '../ui/download';
import { AudioEngine } from '../audio/engine';
import { GameAudio } from '../audio/gameAudio';
import { playSound } from '../audio/synth';
import { HitBurst } from '../render/hitBurst';
import { FeedbackController } from './feedback';
import { installTestHook, isTestMode, testHookEnabled, type KickflipTestHook } from './testHook';

const MAX_TICKS_PER_FRAME = 5;
const FOG_NEAR = 40;
const FOG_FAR = 140;

export function startApp(root: HTMLElement, level: LevelDef): void {
  const canvas = document.createElement('canvas');
  canvas.className = 'game-canvas';
  root.appendChild(canvas);

  const ctx = createRenderContext(canvas, level);
  const { camera, renderer, scene } = ctx;
  const config = cloneConfig(defaultConfig);
  const trialMode = level.course ? new TimeTrialMode(level.course) : null;
  const playMode = trialMode ? null : new PlaygroundMode();
  const session = new Session(level, config, trialMode ?? playMode);
  const keyboard = new Keyboard(window);
  const look = new MouseLook(document);
  const sampler = new InputSampler(keyboard, look, document);
  const loop = new FixedLoop(TICK_DT, MAX_TICKS_PER_FRAME);
  const hud = new Hud(root);
  const audioEngine = new AudioEngine();
  const audio = new GameAudio({
    play: (name, intensity) => {
      const out = audioEngine.output;
      if (out) playSound(out, name, intensity);
    },
  });
  hud.showRingOuts(playMode !== null && level.dummies.length > 0);
  if (playMode) {
    playMode.onRingOut = (count) => {
      hud.setRingOuts(count, true);
      audio.ringOut();
    };
  }
  const trial = trialMode
    ? new TimeTrialController(session, trialMode, config, scene, root, audio)
    : null;
  const debug = new DebugOverlay(root);
  const arrow = new VelocityArrow(scene);
  const entityView = new EntityView(scene, session, config);
  const effects = new Effects(scene);
  const weaponView = new WeaponView();
  weaponView.setAspect(camera.aspect);
  const sparks = new HitBurst(scene);
  new FeedbackController({
    session,
    camera,
    audio,
    effects,
    sparks,
    entities: entityView,
    weapon: weaponView,
    hud,
  });
  const eyeHeight = new EyeHeight(config.body.eyeHeight);
  const debugExtents: BodyExtents = { halfWidth: 0, height: 0 };

  const testMode = isTestMode();
  let paused = !testMode;
  let manual = false;

  const restart = (): void => {
    session.restart();
    look.yaw = level.spawnYaw;
    look.pitch = 0;
    loop.reset();
    eyeHeight.snap(config.body.eyeHeight);
    trial?.onRestart();
  };
  restart();
  if (trialMode) {
    // After a fall, face the direction of the checkpoint respawn.
    trialMode.onRespawn = (yaw) => {
      look.yaw = yaw;
      look.pitch = 0;
    };
  }

  const lock = new PointerLock(canvas, (locked) => {
    if (testMode) return;
    paused = !locked;
    look.enabled = locked;
    showPauseMenu(paused);
    if (locked) {
      loop.reset();
      sampler.clearLatched();
    }
  });
  const overlay = new PauseOverlay(root, () => {
    audioEngine.unlock(); // browsers only allow audio after a user gesture
    void lock.request().then((error) => overlay.setError(error));
  });
  const tuning = new TuningPanel(config);
  if (trial) {
    tuning.addActions('Run', {
      'Export last run (replay)': () => {
        const replay = trial.exportReplay();
        downloadJson(`kickflip-${level.id}-${replay.result.ticks}t.json`, JSON.stringify(replay));
      },
      'Clear best time': () => trial.clearRecord(),
    });
  }
  const showPauseMenu = (on: boolean): void => {
    overlay.setVisible(on);
    tuning.setVisible(on);
  };
  showPauseMenu(paused);

  window.addEventListener('keydown', (e) => {
    if (paused || e.repeat) return;
    if (e.code === 'KeyR') restart();
    if (e.code === 'KeyH') debug.setVisible(!debug.isVisible);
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
    arrow.update(debug.isVisible, eye, session.player.vel);
    camera.position.set(eye.x, eye.y + eyeHeight.value, eye.z);
    // Mouse look applies every frame; in manual test mode the camera follows the sim.
    if (manual) camera.rotation.set(session.player.pitch, session.player.yaw, 0);
    else camera.rotation.set(look.pitch, look.yaw, 0);
    renderer.info.reset();
    renderer.clear();
    if (debugCamera) {
      renderer.render(scene, debugCamera);
      return;
    }
    renderer.render(scene, camera);
    weaponView.render(renderer);
  };

  let hook: KickflipTestHook | undefined;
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
    });
  }

  let last = performance.now();
  const frame = (now: number): void => {
    // Clamp huge gaps (debugger, tab switch); FixedLoop caps ticks per frame anyway.
    const dt = Math.min((now - last) / 1000, 0.25);
    last = now;
    if (!paused && !manual) {
      const ticks = loop.advance(dt);
      for (let i = 0; i < ticks; i++) session.tick(sampler.sample());
    }
    const p = session.player;
    const targetEye = p.crouched ? config.body.crouchEyeHeight : config.body.eyeHeight;
    // Manual test mode snaps, so screenshots do not depend on frame timing.
    if (manual) eyeHeight.snap(targetEye);
    else eyeHeight.update(targetEye, dt);
    renderFrame(manual ? 1 : loop.alpha);
    effects.update(dt);
    sparks.update(dt);
    weaponView.update(dt, p.charges, config.weapon.maxCharges);
    hud.setSpeed(Math.sqrt(p.vel.x * p.vel.x + p.vel.z * p.vel.z));
    hud.setCharges(p.charges, config.weapon.maxCharges);
    if (playMode) hud.setRingOuts(playMode.ringOuts, false);
    if (debug.isVisible) {
      bodyExtents(p, config, debugExtents);
      const kickReady = canWallKick(p, config.movement, level.boxes, debugExtents);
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
