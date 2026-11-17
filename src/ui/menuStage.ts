import {
  NeutralToneMapping,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { compilePaced, compilesInParallel } from '../render/pacedCompile';

/** A modal borrows the menu's existing canvas/context; no second GPU startup or light bake. */
export class MenuStage {
  private readonly anchor = document.createComment('menu canvas');
  private mounted = false;
  private originalClass = '';
  private originalRatio = 1;

  constructor(
    private readonly target: HTMLCanvasElement,
    private readonly renderer: WebGLRenderer,
    private readonly environment: () => Texture | null,
    /** Names what the previews' light depends on (the arena behind, quality). */
    readonly lookId: () => string = () => '',
  ) {}

  mount(): void {
    const canvas = this.renderer.domElement;
    if (!this.mounted) {
      canvas.before(this.anchor);
      this.originalClass = canvas.className;
      this.originalRatio = this.renderer.getPixelRatio();
      this.mounted = true;
    }
    if (this.target.parentNode) this.target.replaceWith(canvas);
    canvas.className = this.target.className;
  }

  release(): void {
    if (!this.mounted) return;
    const canvas = this.renderer.domElement;
    canvas.replaceWith(this.target);
    this.anchor.replaceWith(canvas);
    canvas.className = this.originalClass;
    this.renderer.setPixelRatio(this.originalRatio);
    this.mounted = false;
  }

  /** Shaders build in the background here (no long stall when many compile at once). */
  get parallel(): boolean {
    return compilesInParallel(this.renderer);
  }

  /** `wrap` runs around every compile step (to show objects that wait hidden). */
  compile(
    scene: Scene,
    camera: PerspectiveCamera,
    wrap: (compile: () => void) => void = (compile) => compile(),
  ): Promise<void> {
    return compilePaced(this.renderer, scene, camera, (compile) => {
      scene.environment = this.environment();
      const tone = this.renderer.toneMapping;
      this.renderer.toneMapping = NeutralToneMapping;
      try {
        wrap(compile);
      } finally {
        this.renderer.toneMapping = tone;
      }
    });
  }

  /**
   * Gives `object` its programs in `scene`'s light without drawing it; a material that is
   * never freed then keeps them (a program three finds in use is never built again).
   */
  hold(object: Object3D, scene: Scene, camera: PerspectiveCamera): void {
    scene.environment = this.environment();
    const tone = this.renderer.toneMapping;
    this.renderer.toneMapping = NeutralToneMapping;
    try {
      this.renderer.compile(object, camera, scene);
    } finally {
      this.renderer.toneMapping = tone;
    }
  }

  /** Device pixels of the shared canvas (0 while not mounted). */
  pixels(): { w: number; h: number } {
    if (!this.mounted) return { w: 0, h: 0 };
    const c = this.renderer.domElement;
    return { w: c.width, h: c.height };
  }

  /**
   * Renders a small picture into `out` (a 2D canvas, device pixels): drawn into the corner
   * of the shared canvas and copied before the frame's main draw covers it (locker thumbs).
   */
  snapshot(scene: Scene, camera: PerspectiveCamera, out: HTMLCanvasElement): boolean {
    if (!this.mounted) return false;
    const canvas = this.renderer.domElement;
    const ratio = this.renderer.getPixelRatio();
    const w = out.width;
    const h = out.height;
    if (canvas.width < w || canvas.height < h) return false;
    const ctx = out.getContext('2d');
    if (!ctx) return false;
    scene.environment = this.environment();
    const tone = this.renderer.toneMapping;
    const alpha = this.renderer.getClearAlpha();
    const aspect = camera.aspect;
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.setClearAlpha(0);
    this.renderer.setScissorTest(true);
    this.renderer.setViewport(0, 0, w / ratio, h / ratio);
    this.renderer.setScissor(0, 0, w / ratio, h / ratio);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    try {
      this.renderer.render(scene, camera);
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, w, h);
    } finally {
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, canvas.width / ratio, canvas.height / ratio);
      this.renderer.toneMapping = tone;
      this.renderer.setClearAlpha(alpha);
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }
    return true;
  }

  /**
   * Gives a camera the shape of the canvas as shown. Several previews (gun, robot) share this
   * canvas, each with its own camera: one that did not draw when the size last changed kept
   * the old shape (the shop's robot came out stretched on its first show), so every draw
   * checks its own camera. Callers that place their camera by its aspect call it first.
   */
  fitAspect(camera: PerspectiveCamera): void {
    if (!this.mounted) return;
    const canvas = this.renderer.domElement;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h || Math.abs(camera.aspect - w / h) < 1e-4) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  draw(scene: Scene, camera: PerspectiveCamera): void {
    if (!this.mounted) return;
    const canvas = this.renderer.domElement;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    const ratio = window.devicePixelRatio;
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
      this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(w, h, false);
    }
    this.fitAspect(camera);
    scene.environment = this.environment();
    const tone = this.renderer.toneMapping;
    const alpha = this.renderer.getClearAlpha();
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.setClearAlpha(0);
    try {
      this.renderer.render(scene, camera);
    } finally {
      this.renderer.toneMapping = tone;
      this.renderer.setClearAlpha(alpha);
    }
  }
}
