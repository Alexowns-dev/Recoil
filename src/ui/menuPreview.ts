import {
  CustomToneMapping,
  PerspectiveCamera,
  WebGLRenderer,
  type Material,
  type Mesh,
} from 'three';
import type { LevelDef } from '../sim/types';
import { useGrading } from '../render/grading';
import { setSurfaceSetup, updateLevelMaterial } from '../render/levelMaterial';
import { prebakeLevel } from '../render/prebake';
import type { QualityPreset } from '../render/quality';
import { buildWorldScene, type WorldScene } from '../render/scene';
import { activeStyle, useLevelTheme } from '../render/style';
import { footprint } from '../levels/arenas';
import { DEFAULT_FOV_H_DEG, horizontalToVerticalFovDeg } from '../render/fov';

interface Prepared {
  id: string;
  world: WorldScene;
  radius: number;
  ready: Promise<void>;
  compiled: boolean;
}

/** px of a map's preview picture (16:9). */
const THUMB_W = 384;
const THUMB_H = 216;

/** ms of the dim between two arenas (the swap happens in its middle). */
const SWAP_MS = 180;

/**
 * The menu's live arena backdrop (v2 M27 playtest: switching hung for a second). One
 * renderer for all arenas: each arena's scene is built once and its shaders compiled in
 * the background (`compileAsync`), so a switch is a short dim and an instant swap. Each
 * arena keeps its own grade: its materials get the theme in their program key and are
 * compiled while that theme's grade is active.
 */
export class MenuPreview {
  readonly camera = new PerspectiveCamera(70, 1, 0.05, 500);
  private readonly renderer: WebGLRenderer;
  private readonly scenes = new Map<string, Prepared>();
  private current: Prepared | null = null;
  private shownAt = performance.now();
  private readonly start = performance.now();
  private swapTimer = 0;
  /** Scenes whose preview picture is still to be taken (one per frame, once each). */
  private readonly thumbQueue: Prepared[] = [];
  private readonly thumbCamera = new PerspectiveCamera(48, THUMB_W / THUMB_H, 0.05, 500);
  private readonly thumbCanvas = document.createElement('canvas');
  /** A map's preview picture is ready (a data URL), v2 M27 playtest. */
  onThumb: ((levelId: string, url: string) => void) | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly fade: HTMLElement,
    private readonly quality: QualityPreset,
  ) {
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.maxPixelRatio));
    this.renderer.toneMapping = CustomToneMapping;
    setSurfaceSetup({
      textureSize: quality.textureSize,
      anisotropy: Math.min(quality.anisotropy, this.renderer.capabilities.getMaxAnisotropy()),
      lite: quality.lite,
    });
    this.camera.rotation.order = 'YXZ';
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /** Builds `level`'s scene once (light bake in the worker first) and compiles it. */
  prepare(level: LevelDef): Prepared {
    const known = this.scenes.get(level.id);
    if (known) return known;
    useLevelTheme(level);
    const theme = level.theme ?? 'noon';
    if (activeStyle().world) useGrading(this.renderer, theme);
    const world = buildWorldScene(this.renderer, level, this.quality);
    const u = world.levelMaterial.uniforms;
    if (u.uFogNear) u.uFogNear.value = 90;
    if (u.uFogFar) u.uFogFar.value = 320;
    world.scene.traverse((o) => {
      const m = (o as Mesh).material as Material | Material[] | undefined;
      for (const mat of Array.isArray(m) ? m : m ? [m] : []) {
        mat.customProgramCacheKey = (): string => theme;
      }
    });
    const [w, d] = footprint(level);
    const prepared: Prepared = {
      id: level.id,
      world,
      radius: Math.max(w, d) * 0.62 + 18,
      ready: Promise.resolve(),
      compiled: false,
    };
    prepared.ready = this.renderer.compileAsync(world.scene, this.camera).then(() => {
      prepared.compiled = true;
      this.thumbQueue.push(prepared);
    });
    this.scenes.set(level.id, prepared);
    return prepared;
  }

  /** Prepares the arenas one after another in idle time (bake in the worker, then build). */
  warm(levels: readonly LevelDef[], texel: number): void {
    void levels.reduce<Promise<void>>(
      (chain, level) =>
        chain
          .then(() => prebakeLevel(level, texel))
          .then(() => new Promise<void>((r) => setTimeout(r, 60)))
          .then(() => this.prepare(level).ready),
      Promise.resolve(),
    );
  }

  /** Shows `level`: a short dim, the swap in its middle, then the fly-in. */
  show(level: LevelDef): void {
    const next = this.prepare(level);
    if (!this.current) {
      this.current = next;
      this.shownAt = performance.now();
      return;
    }
    if (next === this.current) return;
    this.fade.classList.add('dim');
    clearTimeout(this.swapTimer);
    this.swapTimer = window.setTimeout(() => {
      void next.ready.then(() => {
        this.current = next;
        this.shownAt = performance.now();
        this.fade.classList.remove('dim');
      });
    }, SWAP_MS / 2);
  }

  /** Per frame: a slow cinematic orbit; a new arena flies in from further out and higher. */
  render(now: number): void {
    // A preview picture is drawn into the canvas and copied out before the frame itself
    // overwrites it, in the same task: nobody ever sees it on screen.
    const thumb = this.thumbQueue.shift();
    if (thumb) this.takeThumb(thumb, now);
    const c = this.current;
    if (!c) return;
    const a = ((now - this.start) / 1000) * 0.05;
    const fly = Math.max(0, 1 - (now - this.shownAt) / 1800);
    const ease = fly * fly * (3 - 2 * fly);
    const r = c.radius * (1 + 0.6 * ease);
    const y = c.radius * 0.36 + 18 * ease + Math.sin(a * 2) * 2;
    this.camera.position.set(Math.sin(a) * r, y, Math.cos(a) * r);
    // Look a little left of the arena: the menu's left column covers that side.
    const shift = c.radius * 0.28;
    this.camera.lookAt(-Math.cos(a) * shift, 2, Math.sin(a) * shift);
    c.world.scenery?.update(this.camera, now / 1000);
    updateLevelMaterial(c.world.levelMaterial, this.camera.position);
    this.renderer.render(c.world.scene, this.camera);
  }

  /**
   * A map's preview picture: a fixed, high three-quarter view of the whole arena in its
   * own light, cut to 16:9 (each arena recognizable by its shape, colors and mood).
   */
  private takeThumb(p: Prepared, now: number): void {
    const cam = this.thumbCamera;
    cam.aspect = this.camera.aspect;
    cam.updateProjectionMatrix();
    const r = p.radius * 0.95;
    const a = 0.75;
    cam.position.set(Math.sin(a) * r, p.radius * 0.5, Math.cos(a) * r);
    cam.lookAt(0, -1, 0);
    p.world.scenery?.update(cam, now / 1000);
    updateLevelMaterial(p.world.levelMaterial, cam.position);
    this.renderer.render(p.world.scene, cam);
    const src = this.renderer.domElement;
    const g = this.thumbCanvas.getContext('2d');
    if (!g) return;
    this.thumbCanvas.width = THUMB_W;
    this.thumbCanvas.height = THUMB_H;
    // The middle of the frame at 16:9.
    const sw = Math.min(src.width, (src.height * THUMB_W) / THUMB_H);
    const sh = (sw * THUMB_H) / THUMB_W;
    g.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, THUMB_W, THUMB_H);
    this.onThumb?.(p.id, this.thumbCanvas.toDataURL('image/jpeg', 0.85));
  }

  private resize(): void {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = horizontalToVerticalFovDeg(DEFAULT_FOV_H_DEG, this.camera.aspect);
    this.camera.updateProjectionMatrix();
  }
}
