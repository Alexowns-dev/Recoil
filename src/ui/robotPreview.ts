import {
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
} from 'three';
import { createFigure, createPose, FIRST_GUN, Part, posable } from '../render/figures';
import { robotBlocks, robotInfo, type RobotId } from '../render/robots';
import { disposePreview } from '../render/disposePreview';
import { animateGlow, paintFigure, type FinishLook } from '../render/robotFinish';
import { previewWork } from './previewWork';
import type { MenuStage } from './menuStage';

/** Body size of the sim (the preview builds the figure at the size it has in a match). */
const WIDTH = 0.8;
const HEIGHT = 1.8;

/**
 * The robot on the profile page (v3 M30): turning slowly in a soft light, holding the
 * pistol. Borrows the menu's renderer only while the page is open.
 */
export class RobotPreview {
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(26, 0.8, 0.1, 30);
  private model: Group | null = null;
  private running = false;
  private shown: RobotId | null = null;
  private requested: RobotId | null = null;
  /** The robot finish (locker milestone); null: the style's own paint. */
  private finish: FinishLook | null = null;
  private shownFinish: FinishLook | null = null;
  private glow: MeshBasicMaterial | null = null;
  private preparation: Promise<void> | null = null;
  /**
   * The model shown before, freed only after the new one has drawn: freeing it first let
   * three drop the shared shader programs, and every frame or finish click built them again
   * (stutter fix 2026-11-17: 120-130 ms per click in Firefox, which compiles on the main thread).
   */
  private retired: Group | null = null;
  /** A new robot whose programs are being built (it shows when they are ready). */
  private incoming: Group | null = null;

  constructor(
    private readonly stage: MenuStage,
    private readonly visible: () => boolean,
  ) {
    this.scene.add(new HemisphereLight(0xfff4e0, 0x5b5248, 1.3));
    const key = new DirectionalLight(0xffffff, 1.8);
    key.position.set(-1.5, 2, 2);
    this.scene.add(key);
    this.camera.position.set(0, 1.0, 6.2);
    this.camera.lookAt(0, 0.78, 0);
  }

  warm(id: RobotId): void {
    void this.prepare()
      .then(async () => {
        if (this.shown === null) this.build(this.requested ?? id);
        await this.stage.compile(this.scene, this.camera);
      })
      .catch(() => undefined);
  }

  private prepare(): Promise<void> {
    return (this.preparation ??= (async () => {
      await previewWork();
    })());
  }

  show(id: RobotId, finish: FinishLook | null = null): void {
    this.stage.mount();
    this.requested = id;
    this.finish = finish;
    void this.prepare().then(() => {
      if (!this.visible()) return;
      this.build(this.requested ?? id);
      if (this.running) return;
      this.running = true;
      requestAnimationFrame(this.frame);
    });
  }

  hide(): void {
    this.stage.release();
  }

  private build(id: RobotId): void {
    if (id !== this.shown || this.finish !== this.shownFinish) {
      this.shown = id;
      this.shownFinish = this.finish;
      const geometry = createFigure('robot', WIDTH, HEIGHT, robotBlocks(id));
      const pose = createPose();
      // A relaxed stance with the pistol at the side, elbows a little bent.
      pose[Part.armR] = 0.1;
      pose[Part.forearmR] = 0.15;
      pose[Part.armL] = -0.22;
      pose[Part.forearmL] = 0.12;
      pose[FIRST_GUN] = 1;
      // A crew robot shows its own paint (the finish dyes its garment).
      const color = new Color(0xffffff);
      const body = new Mesh(
        geometry.body,
        posable(
          new MeshStandardMaterial({ color, vertexColors: true, roughness: 0.5, metalness: 0.15 }),
          pose,
          HEIGHT,
        ),
      );
      let glow: MeshBasicMaterial | null = null;
      if (geometry.glow) {
        glow = posable(new MeshBasicMaterial({ color: robotInfo(id).glow }), pose, HEIGHT);
        body.add(new Mesh(geometry.glow, glow));
      }
      if (this.finish) paintFigure(color, body.material, glow, this.finish, true);
      const model = new Group();
      model.add(body);
      // Shown once its programs are built (stutter fix 2026-11-17: drawn at once, the first
      // draw waited for them, 115-128 ms on a 4x slower CPU in Chrome); until then the robot
      // shown before stays.
      model.visible = false;
      this.scene.add(model);
      if (this.incoming) {
        this.scene.remove(this.incoming);
        disposePreview(this.incoming);
      }
      this.incoming = model;
      void this.stage
        .compile(this.scene, this.camera, (compile) => {
          model.visible = true;
          try {
            compile();
          } finally {
            model.visible = false;
          }
        })
        .catch(() => undefined)
        .then(() => {
          if (this.incoming !== model) return;
          this.incoming = null;
          if (this.model) {
            this.scene.remove(this.model);
            this.retire();
            this.retired = this.model;
          }
          model.visible = true;
          this.model = model;
          this.glow = glow;
        });
    }
  }

  private readonly frame = (now: number): void => {
    if (!this.visible()) {
      this.running = false;
      return;
    }
    if (this.model) this.model.rotation.y = Math.PI + Math.sin(now / 1800) * 0.7;
    if (this.glow && this.finish?.animated)
      animateGlow(this.glow, this.finish.animated, now / 1000, 0);
    this.stage.draw(this.scene, this.camera);
    this.retire();
    requestAnimationFrame(this.frame);
  };

  private retire(): void {
    if (this.retired) disposePreview(this.retired);
    this.retired = null;
  }
}
