import { defaultConfig } from '../sim/config';
import type { LevelDef } from '../sim/types';
import { createRenderContext } from '../render/scene';
import { PointerLock } from '../input/pointerLock';
import { MouseLook } from '../input/mouseLook';
import { Keyboard } from '../input/keyboard';
import { PauseOverlay } from '../ui/pauseOverlay';
import { createHud } from '../ui/hud';
import { isTestMode, testHookEnabled, type KickflipTestHook } from './testHook';

/** M0 app: static camera at spawn eye height, mouse look, pause on pointer lock loss. */
export function startApp(root: HTMLElement, level: LevelDef): void {
  const canvas = document.createElement('canvas');
  canvas.className = 'game-canvas';
  root.appendChild(canvas);

  const ctx = createRenderContext(canvas, level);
  const look = new MouseLook(document);
  look.yaw = level.spawnYaw;
  new Keyboard(window);
  createHud(root);

  const testMode = isTestMode();
  let paused = !testMode;

  const lock = new PointerLock(canvas, (locked) => {
    if (testMode) return;
    paused = !locked;
    look.enabled = locked;
    overlay.setVisible(paused);
  });
  const overlay = new PauseOverlay(root, () => void lock.request());
  overlay.setVisible(paused);

  window.addEventListener('resize', () => ctx.resize());

  const { camera, renderer, scene } = ctx;
  camera.position.set(level.spawn.x, level.spawn.y + defaultConfig.body.eyeHeight, level.spawn.z);

  const renderFrame = (): void => {
    camera.rotation.set(look.pitch, look.yaw, 0);
    renderer.render(scene, camera);
  };

  let hook: KickflipTestHook | undefined;
  if (testHookEnabled) {
    const pixel = new Uint8Array(4);
    hook = {
      frame: 0,
      get paused() {
        return paused;
      },
      drawCalls: 0,
      setLook(yaw, pitch) {
        look.yaw = yaw;
        look.pitch = pitch;
      },
      sampleDistinctColors() {
        // readPixels must follow the render in the same task, before the buffer is cleared.
        renderFrame();
        const gl = renderer.getContext();
        const w = gl.drawingBufferWidth;
        const h = gl.drawingBufferHeight;
        const seen = new Set<number>();
        for (let i = 1; i <= 5; i++) {
          for (let j = 1; j <= 5; j++) {
            gl.readPixels(
              Math.floor((w * i) / 6),
              Math.floor((h * j) / 6),
              1,
              1,
              gl.RGBA,
              gl.UNSIGNED_BYTE,
              pixel,
            );
            seen.add(((pixel[0] ?? 0) << 16) | ((pixel[1] ?? 0) << 8) | (pixel[2] ?? 0));
          }
        }
        return seen.size;
      },
    };
    window.__kickflip = hook;
  }

  const tick = (): void => {
    renderFrame();
    if (hook) {
      hook.frame++;
      hook.drawCalls = renderer.info.render.calls;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
