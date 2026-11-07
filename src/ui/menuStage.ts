import {
  NeutralToneMapping,
  type PerspectiveCamera,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from 'three';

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

  compile(scene: Scene, camera: PerspectiveCamera): Promise<void> {
    scene.environment = this.environment();
    const tone = this.renderer.toneMapping;
    this.renderer.toneMapping = NeutralToneMapping;
    try {
      return this.renderer.compileAsync(scene, camera).then(() => undefined);
    } finally {
      this.renderer.toneMapping = tone;
    }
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
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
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
