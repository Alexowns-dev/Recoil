import {
  Color,
  NeutralToneMapping,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
  type ShaderMaterial,
  type Texture,
} from 'three';
import { createEnvironment } from './environment';
import { createIslesScenery, type IslesScenery } from './skyIsles';
export type { IslesScenery };
import type { LevelDef } from '../sim/types';
import { DEFAULT_FOV_H_DEG, horizontalToVerticalFovDeg } from './fov';
import { setSurfaceSetup, updateLevelMaterial } from './levelMaterial';
import { levelTrims } from './decor';
import { useGrading } from './grading';
import { createLevelMesh } from './levelMesh';
import { createChunkedLevel, type ChunkedLevel } from './chunks';
import { HORIZON_FAR } from './horizon';
import { QUALITY, type QualityPreset } from './quality';
import { activeStyle } from './style';
import { FigureShadows, figureShadowsOn } from './figureShadows';
import { BloomPost } from './post';
import { gfxMode } from './gfxMode';

export interface RenderContext {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  fovHorizontalDeg: number;
  quality: QualityPreset;
  /** Prefiltered sky light for standard materials (figures, the weapon). */
  environment: Texture;
  /** The light and sky island life's storm turns grey (see render/island/weather.ts). */
  atmosphere: Atmosphere;
  resize(): void;
  /** Distance fog of the level shader; level screenshots switch it off. */
  setFog(near: number, far: number): void;
  /** Sets the horizontal FOV (degrees) and updates the projection. */
  setFov(horizontalDeg: number): void;
  /** Share of the full resolution rendered (dynamic resolution, 0.75..1). */
  setRenderScale(scale: number): void;
  /** Per frame before rendering: sky and clouds follow the camera, clouds drift. */
  updateScenery(seconds: number): void;
  /**
   * Runs shader compiles (`renderer.compile` calls) for the target frames are drawn into:
   * with bloom an HDR target needs its own shader variants; plus the figure shadow pass.
   */
  precompile(compile: () => void): void;
  /** Clears and draws the world with `camera`, then the overlays (weapon, speed lines). */
  render(overlays: readonly Overlay[], camera?: PerspectiveCamera): void;
  dispose(): void;
}

/** Something drawn over the world into the same picture (the weapon, speed lines). */
export type Overlay = (renderer: WebGLRenderer) => void;

/** The live light of a world: exposure, the level shader's sun, sky light and fog, the sky. */
export interface Atmosphere {
  renderer: WebGLRenderer;
  level: ShaderMaterial;
  sky: IslesScenery['sky'] | null;
}

export interface RenderOptions {
  quality?: QualityPreset;
}

/** A level's world in the active style: level mesh, trims, sky and isles, environment. */
export interface WorldScene {
  scene: Scene;
  environment: Texture;
  scenery: IslesScenery | null;
  levelMaterial: ShaderMaterial;
  /** A big map drawn in chunks (v4 M33). */
  chunks: ChunkedLevel | null;
}

/**
 * Builds a level's scene for `renderer` in the active style (v2 M27: shared by the game
 * and the menu preview, which keeps one renderer and switches between scenes).
 */
export function buildWorldScene(
  renderer: WebGLRenderer,
  level: LevelDef,
  quality: QualityPreset,
): WorldScene {
  const scene = new Scene();
  // New graphics: a sharper sky reflection on metal (guns, robots); the same sky per mood.
  const envSize = quality.lite ? 64 : gfxMode() === 'next' ? 256 : 128;
  const environment = createEnvironment(renderer, envSize);
  scene.environment = environment;
  const style = activeStyle();
  scene.background = new Color(style.sky);
  const world = style.world;
  // Trims along edges and wall feet (Sky Isles look only; the classic look stays plain).
  const trims = world && !level.chunk ? levelTrims(level, style) : [];
  const scenery = world ? createIslesScenery(level, style, world) : null;
  if (level.chunk) {
    const chunks = createChunkedLevel(level, quality.lightTexel);
    scene.add(chunks.group);
    if (scenery) scene.add(...scenery.meshes);
    return { scene, environment, scenery, levelMaterial: chunks.material, chunks };
  }
  const levelMesh = createLevelMesh(level, world ? quality.lightTexel : 0, trims);
  scene.add(levelMesh);
  if (scenery) scene.add(...scenery.meshes);
  return {
    scene,
    environment,
    scenery,
    levelMaterial: levelMesh.material as ShaderMaterial,
    chunks: null,
  };
}

export function createRenderContext(
  canvas: HTMLCanvasElement,
  level: LevelDef,
  options: RenderOptions = {},
): RenderContext {
  const quality = options.quality ?? QUALITY.low;
  const renderer = new WebGLRenderer({
    canvas,
    // The browser's MSAA on the screen: sharp and cheap (no post-processing pass).
    antialias: true,
    powerPreference: 'high-performance',
    // Reversed depth (where the GPU offers EXT_clip_control; else three keeps the normal
    // one): even depth precision over the whole range. With the near plane at 5 cm and the
    // island's 2400 m reach, the normal buffer resolved only ~8 cm at 250 m, so surfaces a
    // few cm apart (road paint, rugs, boards) flickered in stripes seen from the sky island.
    // `?depth=standard` turns it off (comparisons, tools/flicker checks).
    reversedDepthBuffer: new URLSearchParams(window.location.search).get('depth') !== 'standard',
  });
  // Reading a shader's log makes the browser finish compiling it right there: only worth it
  // while developing. Without it programs build in parallel, and a broken one draws nothing.
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  const basePixelRatio = Math.min(window.devicePixelRatio, quality.maxPixelRatio);
  let renderScale = 1;
  renderer.setPixelRatio(basePixelRatio);
  // Frames are cleared manually: the weapon renders in a second pass on top.
  renderer.autoClear = false;
  renderer.info.autoReset = false;
  // Neutral tone mapping keeps the palette's colors and only rolls off highlights; the
  // Sky Isles look grades each arena's mood inside it (no extra pass).
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1;
  if (activeStyle().world) useGrading(renderer, level.theme ?? 'noon');

  setSurfaceSetup({
    textureSize: quality.textureSize,
    anisotropy: Math.min(quality.anisotropy, renderer.capabilities.getMaxAnisotropy()),
    lite: quality.lite,
  });
  const { scene, environment, scenery, levelMaterial, chunks } = buildWorldScene(
    renderer,
    level,
    quality,
  );

  // Live figure shadows (gfx=next, Medium and up): 1024 on Medium, 2048 above.
  const figureShadows = figureShadowsOn()
    ? new FigureShadows(
        quality.id === 'medium' ? 1024 : 2048,
        activeStyle().world?.sunDir ?? [0.45, 1, 0.3],
        renderer.capabilities.reversedDepthBuffer,
      )
    : null;
  // Bloom on Ultra with the new graphics (post.ts): an HDR target, a halo, the output pass.
  const bloom = gfxMode() === 'next' && quality.id === 'ultra' ? new BloomPost(renderer) : null;

  // A chunked map sees its horizon far out (depth precision hangs on the near plane, not this).
  const camera = new PerspectiveCamera(70, 1, 0.05, level.chunk ? HORIZON_FAR : 500);
  // Yaw around world Y first, then pitch: standard FPS order, no roll.
  camera.rotation.order = 'YXZ';

  const ctx: RenderContext = {
    renderer,
    scene,
    camera,
    fovHorizontalDeg: DEFAULT_FOV_H_DEG,
    quality,
    environment,
    atmosphere: { renderer, level: levelMaterial, sky: scenery?.sky ?? null },
    resize() {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      renderer.setPixelRatio(basePixelRatio * renderScale);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = horizontalToVerticalFovDeg(ctx.fovHorizontalDeg, camera.aspect);
      camera.updateProjectionMatrix();
      bloom?.setSize();
    },
    setFov(horizontalDeg) {
      ctx.fovHorizontalDeg = horizontalDeg;
      camera.fov = horizontalToVerticalFovDeg(horizontalDeg, camera.aspect);
      camera.updateProjectionMatrix();
    },
    setRenderScale(scale) {
      if (Math.abs(scale - renderScale) < 1e-3) return;
      renderScale = scale;
      ctx.resize();
    },
    updateScenery(seconds) {
      scenery?.update(camera, seconds);
      chunks?.update(camera.position);
      updateLevelMaterial(levelMaterial, camera.position);
    },
    setFog(near, far) {
      const u = levelMaterial.uniforms;
      if (u.uFogNear) u.uFogNear.value = near;
      if (u.uFogFar) u.uFogFar.value = far;
    },
    render(overlays, view = camera) {
      figureShadows?.update(renderer, view);
      if (bloom) bloom.begin();
      else {
        renderer.setRenderTarget(null);
        renderer.clear();
      }
      renderer.render(scene, view);
      for (const draw of overlays) draw(renderer);
      bloom?.end();
    },
    precompile(compile) {
      if (bloom) bloom.begin();
      compile();
      // The post passes' own shaders (bloom, output, SMAA) build here too: one empty run.
      bloom?.end();
      renderer.setRenderTarget(null);
      figureShadows?.precompile(renderer);
    },
    dispose() {
      figureShadows?.dispose();
      bloom?.dispose();
      renderer.dispose();
    },
  };
  ctx.resize();
  return ctx;
}
