import { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import type { LevelDef } from '../sim/types';
import { DEFAULT_FOV_H_DEG, horizontalToVerticalFovDeg } from './fov';
import { createLevelMesh } from './levelMesh';
import { SKY_COLOR } from './levelMaterial';

export interface RenderContext {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  fovHorizontalDeg: number;
  resize(): void;
}

export function createRenderContext(canvas: HTMLCanvasElement, level: LevelDef): RenderContext {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  // Frames are cleared manually: the weapon renders in a second pass on top.
  renderer.autoClear = false;
  renderer.info.autoReset = false;

  const scene = new Scene();
  scene.background = SKY_COLOR;
  scene.add(createLevelMesh(level));

  const camera = new PerspectiveCamera(70, 1, 0.05, 500);
  // Yaw around world Y first, then pitch: standard FPS order, no roll.
  camera.rotation.order = 'YXZ';

  const ctx: RenderContext = {
    renderer,
    scene,
    camera,
    fovHorizontalDeg: DEFAULT_FOV_H_DEG,
    resize() {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = horizontalToVerticalFovDeg(ctx.fovHorizontalDeg, camera.aspect);
      camera.updateProjectionMatrix();
    },
  };
  ctx.resize();
  return ctx;
}
