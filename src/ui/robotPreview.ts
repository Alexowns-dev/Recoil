import {
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import { createEnvironment } from '../render/environment';
import { createFigure, createPose, FIRST_GUN, Part, posable } from '../render/figures';
import { robotBlocks, robotInfo, type RobotId } from '../render/robots';
import { activeStyle } from '../render/style';

/** Body size of the sim (the preview builds the figure at the size it has in a match). */
const WIDTH = 0.8;
const HEIGHT = 1.8;

/**
 * The robot on the profile page (v3 M30): turning slowly in a soft light, holding the
 * pistol. Its own small renderer, drawn only while the page is open.
 */
export class RobotPreview {
  private renderer: WebGLRenderer | null = null;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(26, 0.8, 0.1, 30);
  private model: Group | null = null;
  private running = false;
  private shown: RobotId | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly visible: () => boolean,
  ) {
    this.scene.add(new HemisphereLight(0xfff4e0, 0x5b5248, 1.3));
    const key = new DirectionalLight(0xffffff, 1.8);
    key.position.set(-1.5, 2, 2);
    this.scene.add(key);
    this.camera.position.set(0, 1.05, 5.2);
    this.camera.lookAt(0, 0.92, 0);
  }

  show(id: RobotId): void {
    if (!this.renderer) {
      try {
        this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
        this.renderer.toneMapping = NeutralToneMapping;
        this.scene.environment = createEnvironment(this.renderer, 64);
      } catch {
        return; // no preview without WebGL
      }
    }
    if (id !== this.shown) {
      this.shown = id;
      if (this.model) this.scene.remove(this.model);
      const geometry = createFigure('robot', WIDTH, HEIGHT, robotBlocks(id));
      const pose = createPose();
      // A relaxed stance with the pistol at the side.
      pose[Part.armR] = 0.25;
      pose[Part.armL] = -0.1;
      pose[FIRST_GUN] = 1;
      const color = new Color(activeStyle().accent);
      const body = new Mesh(
        geometry.body,
        posable(
          new MeshStandardMaterial({ color, vertexColors: true, roughness: 0.5, metalness: 0.15 }),
          pose,
          HEIGHT,
        ),
      );
      if (geometry.glow) {
        body.add(
          new Mesh(
            geometry.glow,
            posable(new MeshBasicMaterial({ color: robotInfo(id).glow }), pose, HEIGHT),
          ),
        );
      }
      this.model = new Group();
      this.model.add(body);
      this.scene.add(this.model);
    }
    if (!this.running) {
      this.running = true;
      requestAnimationFrame(this.frame);
    }
  }

  private readonly frame = (now: number): void => {
    if (!this.visible() || !this.renderer) {
      this.running = false;
      return;
    }
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (this.canvas.width !== w * devicePixelRatio || this.canvas.height !== h * devicePixelRatio) {
      this.renderer.setPixelRatio(devicePixelRatio);
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / Math.max(1, h);
      this.camera.updateProjectionMatrix();
    }
    if (this.model) this.model.rotation.y = Math.PI + Math.sin(now / 1800) * 0.7;
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(this.frame);
  };
}
