import { Vector3 } from 'three';
import { cloneConfig, defaultConfig, TICK_DT } from '../sim/config';
import type { LevelDef } from '../sim/types';
import { createRenderContext } from '../render/scene';
import { PointerLock } from '../input/pointerLock';
import { MouseLook } from '../input/mouseLook';
import { Keyboard } from '../input/keyboard';
import { InputSampler } from '../input/inputSampler';
import { PauseOverlay } from '../ui/pauseOverlay';
import { createHud } from '../ui/hud';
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
  createHud(root);

  const testMode = isTestMode();
  let paused = !testMode;
  let manual = false;

  const restart = (): void => {
    session.restart();
    look.yaw = level.spawnYaw;
    look.pitch = 0;
    loop.reset();
  };
  restart();

  const lock = new PointerLock(canvas, (locked) => {
    if (testMode) return;
    paused = !locked;
    look.enabled = locked;
    overlay.setVisible(paused);
    if (locked) {
      loop.reset();
      sampler.clearLatched();
    }
  });
  const overlay = new PauseOverlay(root, () => void lock.request());
  overlay.setVisible(paused);

  window.addEventListener('keydown', (e) => {
    if (paused || e.repeat) return;
    if (e.code === 'KeyR') restart();
  });
  window.addEventListener('resize', () => ctx.resize());

  const eye = new Vector3();
  const renderFrame = (alpha: number): void => {
    session.interpolatedPosition(0, alpha, eye);
    camera.position.set(eye.x, eye.y + config.body.eyeHeight, eye.z);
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
      setDebugVisible: () => undefined,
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
    renderFrame(manual ? 1 : loop.alpha);
    if (hook) {
      hook.frame++;
      hook.drawCalls = renderer.info.render.calls;
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
