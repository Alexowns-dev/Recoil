import {
  CustomToneMapping,
  PerspectiveCamera,
  WebGLRenderer,
  type Material,
  type Mesh,
  type Texture,
} from 'three';
import type { LevelDef, LevelTheme } from '../sim/types';
import { useGrading } from '../render/grading';
import { setSurfaceSetup, updateLevelMaterial } from '../render/levelMaterial';
import { prebakeChunks, prebakeChunksQuietly } from '../render/chunks';
import { prebakeLevel as prebakeArena } from '../render/prebake';
import type { QualityPreset } from '../render/quality';
import { buildWorldScene, type WorldScene } from '../render/scene';
import { activeStyle, useLevelTheme } from '../render/style';
import { footprint } from '../levels/arenas';
import { DEFAULT_FOV_H_DEG, horizontalToVerticalFovDeg } from '../render/fov';
import type { LobbyLook } from '../render/lobbyFigure';
import type { LobbyShot } from '../render/lobbyShot';
import { LOBBY_SHOTS } from '../render/lobbyShots';
import { LobbyStage } from '../render/lobbyStage';
import { gfxMode } from '../render/gfxMode';
import { compilePaced, compilesInParallel } from '../render/pacedCompile';

interface Prepared {
  id: string;
  world: WorldScene;
  radius: number;
  ready: Promise<void>;
  compiled: boolean;
  theme: LevelTheme;
}

/** The light bake of any level: an arena in one piece, a big map (the island) chunk by chunk. */
function prebakeLevel(level: LevelDef, texel: number): Promise<void> {
  return level.chunk ? prebakeChunks(level, texel) : prebakeArena(level, texel);
}

/** px of a map's preview picture (16:9), taken by `npm run thumbs`: sharp on the 320 px wide
 * map card at the menu's 1.25 scale and on 2x screens. */
const THUMB_W = 640;
const THUMB_H = 360;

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
/** ms between two arenas of the warm-up. */
const WARM_GAP = 300;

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
 * frame. Map pictures are not taken here (v3 M31 playtest: they came late on a first
 * visit): they ship with the game (mapThumbs.ts, `npm run thumbs`).
 */
export class MenuPreview {
  active = true;
  /** A picture covers the canvas (the island in Battle Royale): uploads go on, no drawing. */
  paused = false;
  readonly camera = new PerspectiveCamera(70, 1, 0.05, 500);
  readonly renderer: WebGLRenderer;
  private readonly scenes = new Map<string, Prepared>();
  private current: Prepared | null = null;
  private shownAt = performance.now();
  private readonly start = performance.now();
  private swapTimer = 0;
  /** Textures to hand to the GPU, one per frame; `done` after an arena's last one. */
  private readonly uploads: { texture: Texture; done: (() => void) | null }[] = [];
  private lastInput = 0;
  /** The arena last asked for (a quick run of hovers swaps in only the last). */
  private wanted = '';
  private readonly thumbCamera = new PerspectiveCamera(48, THUMB_W / THUMB_H, 0.05, 500);
  /** The player's robot, standing on the shown arena (lobby, 2026-11-16). */
  private readonly lobby = new LobbyStage();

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
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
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

  /**
   * Builds `level`'s scene once (light bake in the worker first) and compiles it; the compile
   * starts once `later` resolves (the warm-up builds in one calm frame, compiles in the next).
   */
  prepare(level: LevelDef, later: Promise<void> = Promise.resolve()): Prepared {
    const known = this.scenes.get(level.id);
    if (known) return known;
    const started = performance.now();
    useLevelTheme(level);
    const theme = level.theme ?? 'noon';
    if (activeStyle().world) useGrading(this.renderer, theme);
    const world = buildWorldScene(this.renderer, level, this.quality);
    const u = world.levelMaterial.uniforms;
    // The island (v4 M36 playtest: "the map is not shown") is seen from much further out.
    if (u.uFogNear) u.uFogNear.value = level.chunk ? 260 : 90;
    if (u.uFogFar) u.uFogFar.value = level.chunk ? 480 : 320;
    // The grade is a uniform (stutter pass 2026-11-17): every arena's materials share programs.
    performance.measure(`menu-build ${level.id}`, { start: started });
    const [w, d] = footprint(level);
    const prepared: Prepared = {
      id: level.id,
      world,
      // The island: an orbit over the town in the middle, the rest fading into the haze.
      radius: level.chunk ? 230 : Math.max(w, d) * 0.62 + 18,
      ready: Promise.resolve(),
      compiled: false,
      theme,
    };
    // The robot's shaders compile in this arena's grade, next to the arena's: no stall later.
    const robot =
      this.lobby.dressed && LOBBY_SHOTS[level.id]
        ? later.then(() =>
            this.lobby.compile(this.renderer, this.camera, theme, world.scene.environment, () => {
              if (activeStyle().world) useGrading(this.renderer, theme);
            }),
          )
        : null;
    // Each compile step in this arena's grade (in Firefox the steps run over several frames).
    const arena = later.then(() =>
      compilePaced(this.renderer, world.scene, this.camera, (compile) => {
        if (activeStyle().world) useGrading(this.renderer, theme);
        compile();
      }),
    );
    prepared.ready = Promise.all([arena, robot])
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
      });
    this.scenes.set(level.id, prepared);
    return prepared;
  }

  /**
   * Prepares one arena at a time after the selected one. Never queue every light bake
   * ahead of a map the player is about to choose.
   */
  warm(levels: readonly LevelDef[]): void {
    const texel = this.quality.lightTexel;
    void (async () => {
      for (const level of levels) {
        if (this.scenes.has(level.id)) continue;
        await this.calm();
        await prebakeLevel(level, texel);
        // Without background compiling (Firefox) each arena's programs stall the turning
        // menu (load freeze, 2026-11-17: six frames of 20-150 ms per arena): only the light is
        // baked ahead, the scene is built and compiled when the arena is chosen.
        if (!this.parallel) continue;
        await this.calm();
        // Building and compiling an arena in one frame held a 4x slower CPU's menu 60-116 ms
        // (stutter fix 2026-11-17): the compile goes to the next calm moment.
        if (!this.scenes.has(level.id)) await this.prepare(level, this.calm()).ready;
        await wait(WARM_GAP);
      }
    })();
  }

  /**
   * Bakes a big map's light in the background once the menu is calm (v4 M37 playtest: the
   * island took long to show, in the menu and on its first load). Only the bake, in workers,
   * saved for later visits; its scene is built when it is chosen.
   */
  warmBake(level: () => LevelDef): void {
    void (async () => {
      await this.calm();
      const big = level();
      // Only looked up when an earlier visit kept it; the steps wait for calm moments.
      if (big.chunk) await prebakeChunksQuietly(big, this.quality.lightTexel, () => this.calm());
      else await prebakeLevel(big, this.quality.lightTexel);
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
        if (!this.parallel) continue;
        await idle();
        // Building and compiling an arena in one frame held a 4x slower CPU's menu 60-116 ms
        // (stutter fix 2026-11-17): the compile goes to the next calm moment.
        if (!this.scenes.has(level.id)) await this.prepare(level, this.calm()).ready;
      }
    })();
  }

  /** The shown arena has flown in, no upload waits, mouse and keys rest: the next may build. */
  private get settled(): boolean {
    return (
      this.active &&
      performance.now() - this.shownAt >= CALM_SHOWN &&
      this.uploads.length === 0 &&
      performance.now() - this.lastInput >= CALM_INPUT
    );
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
          this.placeRobot();
          this.fade.classList.remove('dim');
        });
    }, SWAP_MS / 2);
  }

  /**
   * Dresses the lobby robot (again after the locker: only what changed is rebuilt); resolves
   * once it shows.
   */
  setLobbyLook(look: LobbyLook): Promise<void> {
    this.lobby.setLook(look);
    const c = this.current;
    let shown = Promise.resolve();
    if (c) {
      // A new skin or frame compiles in the shown arena's grade.
      shown = this.lobby
        .compile(this.renderer, this.camera, c.theme, c.world.scene.environment, () => {
          if (activeStyle().world) useGrading(this.renderer, c.theme);
        })
        .then(() => this.lobby.reveal(performance.now()));
    }
    this.placeRobot();
    return shown;
  }

  /** The lobby shot of the shown arena (the camera flies to it even before the robot shows). */
  private get shot(): LobbyShot | null {
    return (this.current && LOBBY_SHOTS[this.current.id]) || null;
  }

  private placeRobot(): void {
    const shot = this.shot;
    if (shot && this.current && this.lobby.dressed) this.lobby.place(shot, this.current.theme);
  }

  /** Per frame: a slow cinematic orbit; a new arena flies in from further out and higher. */
  render(now: number): void {
    const ratio = this.renderer.getPixelRatio();
    if (
      this.canvas.width !== Math.floor(this.canvas.clientWidth * ratio) ||
      this.canvas.height !== Math.floor(this.canvas.clientHeight * ratio)
    )
      this.resize();
    const upload = this.uploads.shift();
    if (upload) {
      this.renderer.initTexture(upload.texture);
      upload.done?.();
    }
    const c = this.current;
    if (!c?.compiled || this.paused) return;
    const a = ((now - this.start) / 1000) * 0.05;
    const fly = Math.max(0, 1 - (now - this.shownAt) / FLY_MS);
    const ease = fly * fly * (3 - 2 * fly);
    const r = c.radius * (1 + 0.6 * ease);
    const y = c.radius * 0.36 + 18 * ease + Math.sin(a * 2) * 2;
    this.camera.position.set(Math.sin(a) * r, y, Math.cos(a) * r);
    // Look a little left of the arena: the menu's left column covers that side.
    const shift = c.radius * 0.28;
    this.camera.lookAt(-Math.cos(a) * shift, 2, Math.sin(a) * shift);
    const shot = this.shot;
    if (shot) this.lobby.moveCamera(this.camera, shot, now - this.shownAt);
    c.world.scenery?.update(this.camera, now / 1000);
    updateLevelMaterial(c.world.levelMaterial, this.camera.position);
    // The grade is a uniform now: the shown arena's mood before its draw.
    if (activeStyle().world) useGrading(this.renderer, c.theme);
    this.renderer.render(c.world.scene, this.camera);
    if (shot) this.lobby.draw(this.renderer, this.camera, c.world.scene.environment, now);
  }

  get environment(): Texture | null {
    return this.current?.world.scene.environment ?? null;
  }

  /** What the locker's skin pictures depend on: the arena's light and the quality preset. */
  get lookId(): string {
    return `${this.current?.id ?? ''}|${this.quality.id}|${gfxMode()}`;
  }

  /** The browser compiles shaders in the background (not Firefox). */
  get parallel(): boolean {
    return compilesInParallel(this.renderer);
  }

  get ready(): boolean {
    return this.current?.compiled ?? false;
  }

  /**
   * A map's preview picture for `npm run thumbs` (dev only): a fixed, high three-quarter
   * view of the whole arena in its own light, at 16:9, as a JPEG data URL. Each arena is
   * recognizable by its shape, colors and mood.
   */
  async capture(level: LevelDef): Promise<string> {
    await prebakeLevel(level, this.quality.lightTexel);
    const p = this.prepare(level);
    await p.ready;
    const cam = this.thumbCamera;
    const r = p.radius * 0.95;
    const a = 0.75;
    cam.position.set(Math.sin(a) * r, p.radius * 0.5, Math.cos(a) * r);
    cam.lookAt(0, -1, 0);
    return this.snap(p, cam, THUMB_W, THUMB_H, 0.86);
  }

  /** `level`'s scene once its light is baked and its shaders compiled (dev tools). */
  async world(level: LevelDef): Promise<WorldScene> {
    await prebakeLevel(level, this.quality.lightTexel);
    const p = this.prepare(level);
    await p.ready;
    return p.world;
  }

  /** Draws `p` from `cam` and reads it back, cut to `w`:`h` and scaled to that size. */
  private snap(p: Prepared, cam: PerspectiveCamera, w: number, h: number, q: number): string {
    p.world.scenery?.update(cam, 0);
    updateLevelMaterial(p.world.levelMaterial, cam.position);
    if (activeStyle().world) useGrading(this.renderer, p.theme);
    this.renderer.render(p.world.scene, cam);
    // Read in the task that drew it: the canvas is still there.
    const src = this.renderer.domElement;
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const sh = Math.min(src.height, (src.width * h) / w);
    const sw = (sh * w) / h;
    const g = out.getContext('2d') as CanvasRenderingContext2D;
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, w, h);
    return out.toDataURL('image/jpeg', q);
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
