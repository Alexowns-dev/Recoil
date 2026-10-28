import { Color, PerspectiveCamera, Scene, WebGLRenderer, type ShaderMaterial } from 'three';
import type { LevelDef } from '../sim/types';
import { DEFAULT_FOV_H_DEG, horizontalToVerticalFovDeg } from './fov';
import { createLevelMesh } from './levelMesh';
import { activeStyle } from './style';

export interface RenderContext {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  fovHorizontalDeg: number;
  resize(): void;
  /** Distance fog of the level shader; level screenshots switch it off. */
  setFog(near: number, far: number): void;
  /** Sets the horizontal FOV (degrees) and updates the projection. */
  setFov(horizontalDeg: number): void;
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
  scene.background = new Color(activeStyle().sky);
  const levelMesh = createLevelMesh(level);
  scene.add(levelMesh);
  const levelMaterial = levelMesh.material as ShaderMaterial;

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
    setFov(horizontalDeg) {
      ctx.fovHorizontalDeg = horizontalDeg;
      camera.fov = horizontalToVerticalFovDeg(horizontalDeg, camera.aspect);
      camera.updateProjectionMatrix();
    },
    setFog(near, far) {
      const u = levelMaterial.uniforms;
      if (u.uFogNear) u.uFogNear.value = near;
      if (u.uFogFar) u.uFogFar.value = far;
    },
  };
  ctx.resize();
  return ctx;
}
