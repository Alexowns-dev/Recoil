import {
  DepthTexture,
  Matrix4,
  OrthographicCamera,
  Quaternion,
  Vector3,
  WebGLRenderTarget,
  type Camera,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { figureShadowUniforms } from './figureShadowGlsl';
import { gfxMode } from './gfxMode';
import { surfaceSetup } from './levelMaterial';

/**
 * Real-time shadows of the figures (graphics modernization stage 3, `gfx=next`, Medium and
 * up). The static world keeps its baked light; only what moves needs a live shadow. A
 * light camera looks along the sun at a square around the view (`REACH` m each way) and
 * draws only the figures (they are also on `FIGURE_LAYER`, with their own posed materials,
 * so the shadow follows every animation) into a depth texture. The level and scenery
 * shaders compare their own depth from the sun with it (`FIGURE_SHADOW_GLSL` in
 * figureShadowGlsl.ts). The square
 * moves in whole texels, so shadows do not crawl while the camera turns.
 */
export const FIGURE_LAYER = 3;
/** m from the view to the edge of the shadowed square. */
const REACH = 20;
/** m the light camera stands back from the square's center along the sun. */
const BACK = 70;

/** Whether materials made now receive figure shadows (new graphics, not Low). */
export function figureShadowsOn(): boolean {
  return gfxMode() === 'next' && !surfaceSetup().lite;
}

const BIAS = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

export class FigureShadows {
  private readonly target: WebGLRenderTarget;
  private readonly camera = new OrthographicCamera(-REACH, REACH, REACH, -REACH, 1, BACK * 2);
  private readonly sun: Vector3;
  private readonly turn = new Quaternion();
  private readonly unturn = new Quaternion();
  private readonly center = new Vector3();
  private readonly texel: number;

  constructor(
    private readonly size: number,
    sunDir: readonly [number, number, number],
  ) {
    this.target = new WebGLRenderTarget(size, size, {
      depthTexture: new DepthTexture(size, size),
      depthBuffer: true,
    });
    this.sun = new Vector3(...sunDir).normalize();
    // The light camera's fixed orientation: looking down the sun.
    this.camera.position.copy(this.sun);
    this.camera.lookAt(0, 0, 0);
    this.turn.copy(this.camera.quaternion);
    this.unturn.copy(this.turn).invert();
    this.camera.layers.set(FIGURE_LAYER);
    this.texel = (2 * REACH) / size;
    figureShadowUniforms.uFigShadow.value = this.target.depthTexture;
    figureShadowUniforms.uFigShadowTexel.value = 1 / size;
    figureShadowUniforms.uFigShadowOn.value = 1;
  }

  /** Draws the figures' depth from the sun around `view` (before the frame). */
  update(renderer: WebGLRenderer, scene: Scene, view: Camera): void {
    // The square's center in the light's frame, moved in whole texels.
    const c = this.center.copy(view.position).applyQuaternion(this.unturn);
    c.x = Math.round(c.x / this.texel) * this.texel;
    c.y = Math.round(c.y / this.texel) * this.texel;
    c.applyQuaternion(this.turn);
    this.camera.position.copy(c).addScaledVector(this.sun, BACK);
    this.camera.updateMatrixWorld();
    const background = scene.background;
    scene.background = null;
    renderer.setRenderTarget(this.target);
    renderer.clear(true, true, false);
    renderer.render(scene, this.camera);
    renderer.setRenderTarget(null);
    scene.background = background;
    figureShadowUniforms.uFigShadowMatrix.value
      .copy(BIAS)
      .multiply(this.camera.projectionMatrix)
      .multiply(this.camera.matrixWorldInverse);
  }

  dispose(): void {
    figureShadowUniforms.uFigShadowOn.value = 0;
    figureShadowUniforms.uFigShadow.value = null;
    this.target.depthTexture?.dispose();
    this.target.dispose();
  }

  get resolution(): number {
    return this.size;
  }
}
