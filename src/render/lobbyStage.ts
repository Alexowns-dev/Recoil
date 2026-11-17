import {
  DirectionalLight,
  HemisphereLight,
  type Material,
  type Mesh,
  type PerspectiveCamera,
  Scene,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { LobbyFigure, type LobbyLook } from './lobbyFigure';
import { aimAt, cameraAt, flyAt, ROBOT_TURN, SHOT_SWING, type LobbyShot } from './lobbyShot';
import { robotInfo } from './robots';
import { compilePaced } from './pacedCompile';

/** ms of the fly-in down to the robot, and of one slow swing of the settled camera. */
const FLY_MS = 2800;
const SWING_MS = 26000;

type Keyed = Material & { userData: { lobbyKey?: () => string } };

/**
 * The lobby robot's own little scene (lobby, 2026-11-16), drawn after the arena with the same
 * camera and depth: walls still hide it, but its light is its own (a key from the camera's side
 * and a rim in its glow color), so it reads on every map and in every time of day. Its
 * materials compile once per arena theme (the grade lives in the shader), next to the arena's.
 */
export class LobbyStage {
  readonly figure = new LobbyFigure();
  dressed = false;
  /** ms when the robot first showed (it grows in); -1 until its shaders are compiled. */
  private shownAt = -1;
  private readonly scene = new Scene();
  private readonly key = new DirectionalLight(0xfff1dc, 2.1);
  private readonly rim = new DirectionalLight(0xffffff, 2.2);
  private theme = '';
  private readonly at = [0, 0, 0];
  private readonly aim = [0, 0, 0];

  constructor() {
    this.scene.add(new HemisphereLight(0xdfe8ff, 0x3a3540, 1.0), this.key, this.rim);
    this.scene.add(this.key.target, this.rim.target, this.figure.group);
  }

  setLook(look: LobbyLook): void {
    this.figure.setLook(look);
    this.rim.color.setHex(look.finish.glow ?? robotInfo(look.robot).glow);
    this.dressed = true;
    this.keyMaterials();
  }

  /**
   * Every material's program key carries the theme (the grade is part of the shader); a
   * material's own key (skin pattern, posable figure) stays in front.
   */
  private keyMaterials(): void {
    this.figure.group.traverse((o) => {
      const m = (o as Mesh).material as Keyed | Keyed[] | undefined;
      for (const mat of Array.isArray(m) ? m : m ? [m] : []) {
        if (mat.customProgramCacheKey === mat.userData.lobbyKey) continue;
        const own = mat.customProgramCacheKey.bind(mat);
        const keyed = (): string => `${own()}|lobby-${this.theme}`;
        mat.customProgramCacheKey = keyed;
        mat.userData.lobbyKey = keyed;
        mat.needsUpdate = true;
      }
    });
  }

  private useTheme(theme: string): void {
    if (theme === this.theme) return;
    this.theme = theme;
    this.figure.group.traverse((o) => {
      const m = (o as Mesh).material as Material | Material[] | undefined;
      for (const mat of Array.isArray(m) ? m : m ? [m] : []) mat.needsUpdate = true;
    });
  }

  /** Compiles the robot in `theme`'s grade (call while that grade is the active one). */
  compile(
    renderer: WebGLRenderer,
    camera: PerspectiveCamera,
    theme: string,
    env: Texture | null,
    /** Sets the arena's grade again before each step (steps may run frames apart). */
    grade: () => void = () => undefined,
  ): Promise<unknown> {
    return compilePaced(renderer, this.scene, camera, (compile) => {
      grade();
      const shown = this.theme;
      this.keyMaterials();
      this.useTheme(theme);
      this.scene.environment = env;
      try {
        compile();
      } finally {
        this.useTheme(shown);
      }
    }).finally(() => this.figure.releaseRetired());
  }

  /** Stands the robot on `shot`, turned three-quarters to the camera; lights follow. */
  place(shot: LobbyShot, theme: string): void {
    this.useTheme(theme);
    const g = this.figure.group;
    g.position.set(shot.x, shot.y, shot.z);
    g.rotation.y = shot.angle + Math.PI - ROBOT_TURN;
    const s = Math.sin(shot.angle);
    const c = Math.cos(shot.angle);
    // Key from the camera's side, a little left and high; rim from behind on the right.
    this.key.position.set(shot.x + s * 3 - c * 2, shot.y + 4, shot.z + c * 3 + s * 2);
    this.rim.position.set(shot.x - s * 3 + c * 2.5, shot.y + 2.5, shot.z - c * 3 - s * 2.5);
    this.key.target.position.set(shot.x, shot.y + 1, shot.z);
    this.rim.target.position.set(shot.x, shot.y + 1.2, shot.z);
  }

  /**
   * Moves `camera`: down the shot's line from far back and high (a path checked clear of
   * walls, `npm run lobbyshots`), then a slow swing around the robot. `ms` since the arena showed.
   */
  moveCamera(camera: PerspectiveCamera, shot: LobbyShot, ms: number): void {
    const t = Math.min(1, ms / FLY_MS);
    const k = 1 - (1 - t) * (1 - t) * (1 - t);
    let angle = shot.angle;
    if (t < 1) flyAt(shot, k, this.at);
    else {
      angle += Math.sin(((ms - FLY_MS) / SWING_MS) * Math.PI * 2) * SHOT_SWING;
      cameraAt(shot, angle, this.at);
    }
    aimAt(shot, angle, this.aim);
    camera.position.set(this.at[0] as number, this.at[1] as number, this.at[2] as number);
    camera.lookAt(this.aim[0] as number, this.aim[1] as number, this.aim[2] as number);
  }

  /** Lets the robot show from now on (its shaders are compiled): it grows in over 0.4 s. */
  reveal(now: number): void {
    if (this.shownAt < 0) this.shownAt = now;
  }

  /** Draws the robot over the arena just drawn (same depth: walls in front still cover it). */
  draw(renderer: WebGLRenderer, camera: PerspectiveCamera, env: Texture | null, now: number): void {
    if (this.shownAt < 0) return;
    const t = Math.min(1, (now - this.shownAt) / 400);
    // Ease out with a small overshoot, like it lands on its spot.
    const u = t - 1;
    this.figure.group.scale.setScalar(1 + 2.2 * u * u * u + 1.2 * u * u);
    this.figure.update(now);
    this.scene.environment = env;
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    try {
      renderer.render(this.scene, camera);
    } finally {
      renderer.autoClear = auto;
    }
  }
}
