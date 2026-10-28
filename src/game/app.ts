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
import { bodyExtents } from '../sim/crouch';
import { canWallKick } from '../sim/wallKick';
import type { BodyExtents } from '../sim/collision';
import { FixedLoop } from './loop';
import { Session } from './session';
import { installTestHook, isTestMode, testHookEnabled, type KickflipTestHook } from './testHook';

const MAX_TICKS_PER_FRAME = 5;

export function startApp(root: HTMLElement, level: LevelDef): void {
  const canvas = document.createElement('canvas');
  canvas.className = 'game-canvas';
  root.appendChild(canvas);

  const ctx = createRenderContext(canvas, level);
  const { camera, renderer, scene } = ctx;
  const config = cloneConfig(defaultConfig);
  const session = new Session(level, config);
  const keyboard = new Keyboard(window);
  const look = new MouseLook(document);
  const sampler = new InputSampler(keyboard, look, document);
  const loop = new FixedLoop(TICK_DT, MAX_TICKS_PER_FRAME);
  const hud = new Hud(root);
  const debug = new DebugOverlay(root);
  const arrow = new VelocityArrow(scene);
  const entityView = new EntityView(scene, session, config);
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
  };
  restart();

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
    void lock.request().then((error) => overlay.setError(error));
  });
  const tuning = new TuningPanel(config);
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
  window.addEventListener('resize', () => ctx.resize());

  const eye = new Vector3();
  const renderFrame = (alpha: number): void => {
    session.interpolatedPosition(0, alpha, eye);
    entityView.update(alpha);
    arrow.update(debug.isVisible, eye, session.player.vel);
    camera.position.set(eye.x, eye.y + eyeHeight.value, eye.z);
    // Mouse look applies every frame; in manual test mode the camera follows the sim.
    if (manual) camera.rotation.set(session.player.pitch, session.player.yaw, 0);
    else camera.rotation.set(look.pitch, look.yaw, 0);
    renderer.render(scene, camera);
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
    hud.setSpeed(Math.sqrt(p.vel.x * p.vel.x + p.vel.z * p.vel.z));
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
