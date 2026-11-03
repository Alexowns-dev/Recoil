import {
  CustomToneMapping,
  PerspectiveCamera,
  Vector2,
  WebGLRenderer,
  type Material,
  type Mesh,
  type Texture,
} from 'three';
import type { LevelDef } from '../sim/types';
import { useGrading } from '../render/grading';
import { setSurfaceSetup, updateLevelMaterial } from '../render/levelMaterial';
import { prebakeLevel } from '../render/prebake';
import type { QualityPreset } from '../render/quality';
import { buildWorldScene, type WorldScene } from '../render/scene';
import { activeStyle, useLevelTheme } from '../render/style';
import { footprint } from '../levels/arenas';
import { loadEntry, saveEntry } from '../render/bakeStore';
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

/** ms of an arena's fly-in; the warm-up waits until the shown one rested `CALM_SHOWN`. */
const FLY_MS = 1800;
const CALM_SHOWN = 2000;
/**
 * ms without mouse or key input before the warm-up builds the next arena (v3 M30 playtest:
 * 1 s was too strict, a player moves the mouse in the menu almost all the time).
 */
const CALM_INPUT = 400;
/** ms between two arenas of the warm-up, and between two map pictures. */
const WARM_GAP = 300;
const THUMB_GAP = 500;

interface StoredThumb {
  image: Blob;
  saved: number;
}

/** Map pictures kept across page loads, per map and build (they change with the looks). */
function thumbKey(id: string): string {
  return `thumb:${id}:${__BUILD_ID__}`;
}

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** The next idle moment of the main thread (a short timeout where the browser lacks it). */
function idle(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(() => resolve());
    else setTimeout(resolve, 200);
  });
}

/** Every texture a scene's materials use (uniforms included), each once. */
function texturesOf(world: WorldScene): Texture[] {
  const found = new Set<Texture>();
  const take = (v: unknown): void => {
    if ((v as Texture | null)?.isTexture) found.add(v as Texture);
  };
  world.scene.traverse((o) => {
    const m = (o as Mesh).material as Material | Material[] | undefined;
    for (const mat of Array.isArray(m) ? m : m ? [m] : []) {
      for (const v of Object.values(mat)) take(v);
      const uniforms = (mat as { uniforms?: Record<string, { value: unknown }> }).uniforms;
      for (const u of Object.values(uniforms ?? {})) take(u.value);
    }
  });
  return [...found];
}

/**
 * The menu's live arena backdrop (v2 M27 playtest: switching hung for a second). One
 * renderer for all arenas: each arena's scene is built once and its shaders compiled in
 * the background (`compileAsync`), so a switch is a short dim and an instant swap. Each
 * arena keeps its own grade: its materials get the theme in their program key and are
 * compiled while that theme's grade is active.
 *
 * v3 M30 playtest (the turning arena stuttered after the start): the other arenas are
 * built only once the shown one has flown in and the player leaves mouse and keys alone,
 * one per idle moment with a pause between them; their textures go to the GPU one per
 * frame; map pictures are taken at most every 0.5 s and kept for the next visit.
 */
export class MenuPreview {
  readonly camera = new PerspectiveCamera(70, 1, 0.05, 500);
  private readonly renderer: WebGLRenderer;
  private readonly scenes = new Map<string, Prepared>();
  private current: Prepared | null = null;
  private shownAt = performance.now();
  private readonly start = performance.now();
  private swapTimer = 0;
  /** Scenes whose preview picture is still to be taken (one per `THUMB_GAP`, once each). */
  private readonly thumbQueue: Prepared[] = [];
  /** Maps whose picture came from the browser storage (not taken again). */
  private readonly thumbKnown = new Set<string>();
  private nextThumbAt = 0;
  /** Textures to hand to the GPU, one per frame; `done` after an arena's last one. */
  private readonly uploads: { texture: Texture; done: (() => void) | null }[] = [];
  private lastInput = 0;
  /** The arena last asked for (a quick run of hovers swaps in only the last). */
  private wanted = '';
  private readonly thumbCamera = new PerspectiveCamera(48, THUMB_W / THUMB_H, 0.05, 500);
  private readonly viewSize = new Vector2();
  /** A map's preview picture is ready (an object URL), v2 M27 playtest. */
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
    const input = (): void => {
      this.lastInput = performance.now();
    };
    for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel']) {
      window.addEventListener(type, input, { passive: true });
    }
  }

  /** Builds `level`'s scene once (light bake in the worker first) and compiles it. */
  prepare(level: LevelDef): Prepared {
    const known = this.scenes.get(level.id);
    if (known) return known;
    const started = performance.now();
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
    performance.measure(`menu-build ${level.id}`, { start: started });
    const [w, d] = footprint(level);
    const prepared: Prepared = {
      id: level.id,
      world,
      radius: Math.max(w, d) * 0.62 + 18,
      ready: Promise.resolve(),
      compiled: false,
    };
    prepared.ready = this.renderer
      .compileAsync(world.scene, this.camera)
      .then(
        () =>
          new Promise<void>((done) => {
            // Light bake and surfaces go to the GPU one per frame, not all in one.
            const textures = texturesOf(world);
            textures.forEach((texture, i) => {
              this.uploads.push({ texture, done: i === textures.length - 1 ? done : null });
            });
            if (textures.length === 0) done();
          }),
      )
      .then(() => {
        prepared.compiled = true;
        if (!this.thumbKnown.has(level.id)) this.thumbQueue.push(prepared);
      });
    this.scenes.set(level.id, prepared);
    return prepared;
  }

  /**
   * Prepares the other arenas in the background, in this order: all light bakes go to the
   * worker at once (off the main thread), then each arena is built and compiled in a calm
   * moment. Map pictures an earlier visit kept show at once.
   */
  warm(levels: readonly LevelDef[]): void {
    const texel = this.quality.lightTexel;
    for (const level of levels) void prebakeLevel(level, texel);
    void (async () => {
      await Promise.all(
        levels.map(async (level) => {
          const stored = await loadEntry<StoredThumb>(thumbKey(level.id));
          if (!(stored?.image instanceof Blob)) return;
          this.thumbKnown.add(level.id);
          this.onThumb?.(level.id, URL.createObjectURL(stored.image));
        }),
      );
      for (const level of levels) {
        if (this.scenes.has(level.id)) continue;
        await prebakeLevel(level, texel);
        await this.calm();
        if (!this.scenes.has(level.id)) await this.prepare(level).ready;
        await wait(WARM_GAP);
      }
    })();
  }

  /**
   * Gets `levels` ready now, whatever the menu does (a picker is open: the player is about
   * to switch to one of them). Each waits for its bake in the worker first.
   */
  prioritize(levels: readonly LevelDef[]): void {
    void (async () => {
      for (const level of levels) {
        if (this.scenes.has(level.id)) continue;
        await prebakeLevel(level, this.quality.lightTexel);
        await idle();
        if (!this.scenes.has(level.id)) await this.prepare(level).ready;
      }
    })();
  }

  /** The shown arena has flown in and no upload waits (map pictures may be taken). */
  private get restful(): boolean {
    return performance.now() - this.shownAt >= CALM_SHOWN && this.uploads.length === 0;
  }

  /** Restful, and the player left mouse and keys alone a moment (the next arena may build). */
  private get settled(): boolean {
    return this.restful && performance.now() - this.lastInput >= CALM_INPUT;
  }

  /** Resolves in an idle moment while the menu is settled. */
  private async calm(): Promise<void> {
    for (;;) {
      await idle();
      if (this.settled) return;
      await wait(WARM_GAP);
    }
  }

  /**
   * Shows `level`: a short dim, the swap in its middle, then the fly-in. An arena whose
   * light is not baked yet waits in the dim for the worker (v3 M30 playtest: Duel -> Team
   * Deathmatch on a first visit baked Freighter on the main thread, the menu hung).
   */
  show(level: LevelDef): void {
    this.wanted = level.id;
    if (!this.current) {
      this.current = this.prepare(level);
      this.shownAt = performance.now();
      return;
    }
    if (this.scenes.get(level.id) === this.current) return;
    this.fade.classList.add('dim');
    clearTimeout(this.swapTimer);
    this.swapTimer = window.setTimeout(() => {
      void prebakeLevel(level, this.quality.lightTexel)
        .then(() => (this.wanted === level.id ? this.prepare(level).ready : null))
        .then(() => {
          // Meanwhile another arena was asked for: that one swaps in instead.
          if (this.wanted !== level.id) return;
          this.current = this.scenes.get(level.id) ?? this.current;
          this.shownAt = performance.now();
          this.fade.classList.remove('dim');
        });
    }, SWAP_MS / 2);
  }

  /** Per frame: a slow cinematic orbit; a new arena flies in from further out and higher. */
  render(now: number): void {
    const upload = this.uploads.shift();
    if (upload) {
      this.renderer.initTexture(upload.texture);
      upload.done?.();
    }
    // A preview picture is drawn into the canvas and copied out before the frame itself
    // overwrites it, in the same task: nobody ever sees it on screen.
    if (this.thumbQueue.length > 0 && now >= this.nextThumbAt && this.restful) {
      this.nextThumbAt = now + THUMB_GAP;
      this.takeThumb(this.thumbQueue.shift() as Prepared, now);
    }
    const c = this.current;
    if (!c) return;
    const a = ((now - this.start) / 1000) * 0.05;
    const fly = Math.max(0, 1 - (now - this.shownAt) / FLY_MS);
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
   * own light, at 16:9 (each arena recognizable by its shape, colors and mood). Kept
   * in the browser storage: a later visit takes none.
   */
  private takeThumb(p: Prepared, now: number): void {
    const started = performance.now();
    const cam = this.thumbCamera;
    const r = p.radius * 0.95;
    const a = 0.75;
    cam.position.set(Math.sin(a) * r, p.radius * 0.5, Math.cos(a) * r);
    cam.lookAt(0, -1, 0);
    p.world.scenery?.update(cam, now / 1000);
    updateLevelMaterial(p.world.levelMaterial, cam.position);
    // Drawn into a corner at the picture's own size (v3 M30 playtest: a whole-window
    // render plus its read-back stalled the turning arena), then copied out.
    const renderer = this.renderer;
    const ratio = renderer.getPixelRatio();
    const size = renderer.getSize(this.viewSize);
    const w = Math.min(THUMB_W, size.x * ratio);
    const h = Math.min(THUMB_H, size.y * ratio);
    renderer.setViewport(0, 0, w / ratio, h / ratio);
    renderer.setScissor(0, 0, w / ratio, h / ratio);
    renderer.setScissorTest(true);
    renderer.render(p.world.scene, cam);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, size.x, size.y);
    // The corner is the canvas's bottom left. A bitmap snapshot is a copy on the GPU (a
    // 2D canvas copy waited for the GPU to finish all queued frames); encoded off the main
    // thread (a JPEG in `toDataURL` blocked it).
    const src = renderer.domElement;
    void createImageBitmap(src, 0, src.height - h, w, h, {
      resizeWidth: THUMB_W,
      resizeHeight: THUMB_H,
      resizeQuality: 'high',
    })
      .then((bitmap) => {
        const out = new OffscreenCanvas(THUMB_W, THUMB_H);
        out.getContext('2d')?.drawImage(bitmap, 0, 0);
        bitmap.close();
        return out.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
      })
      .then((image) => {
        this.onThumb?.(p.id, URL.createObjectURL(image));
        void saveEntry<StoredThumb>(thumbKey(p.id), { image, saved: Date.now() });
      })
      .catch(() => {
        // No picture: the card keeps its placeholder.
      });
    performance.measure(`menu-thumb ${p.id}`, { start: started });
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
