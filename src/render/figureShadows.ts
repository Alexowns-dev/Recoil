import {
  DepthTexture,
  Matrix4,
  OrthographicCamera,
  Quaternion,
  Scene,
  Vector3,
  WebGLRenderTarget,
  type Camera,
  type WebGLRenderer,
} from 'three';
import { figureShadowUniforms } from './figureShadowGlsl';
import { gfxMode } from './gfxMode';
import { surfaceSetup } from './levelMaterial';

/**
 * Real-time shadows of the figures (graphics modernization stage 3, `gfx=next`, Medium and
 * up). The static world keeps its baked light; only what moves needs a live shadow. A
 * light camera looks along the sun at a square around the view (`REACH` m each way) and
 * draws the figures' depth-only stand-ins (`casterScene`, posed like the figures, so the
 * shadow follows every animation; at most `MAX_CASTERS`, the nearest) into a depth
 * texture. Their own small scene: the pass does not walk the whole map. The level and
 * scenery shaders compare their own depth from the sun with it (`FIGURE_SHADOW_GLSL` in
 * figureShadowGlsl.ts). The square moves in whole texels, so shadows do not crawl while
 * the camera turns.
 */
/** The stand-ins that cast figure shadows (EntityView fills it). */
export const casterScene = new Scene();
/** Figures casting a live shadow at once (the nearest); the others keep a blob. */
export const MAX_CASTERS = 16;
/** m from the view to the edge of the shadowed square. */
const REACH = 20;
/** m the light camera stands back from the square's center along the sun. */
const BACK = 70;

/** Whether materials made now receive figure shadows (new graphics, not Low). */
export function figureShadowsOn(): boolean {
  return gfxMode() === 'next' && !surfaceSetup().lite;
}

/** Clip space to texture space; depth to 0..1 (reversed depth: clip depth is already 0..1). */
const BIAS = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
const BIAS_REVERSED = new Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 1, 0, 0, 0, 0, 1);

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
    /** The renderer uses reversed depth: near is 1, far 0 in the depth texture. */
    private readonly reversed = false,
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
    this.texel = (2 * REACH) / size;
    figureShadowUniforms.uFigShadow.value = this.target.depthTexture;
    figureShadowUniforms.uFigShadowTexel.value = 1 / size;
    figureShadowUniforms.uFigShadowOn.value = 1;
    figureShadowUniforms.uFigShadowReversed.value = reversed ? 1 : 0;
  }

  /** Draws the figures' depth from the sun around `view` (before the frame). */
  update(renderer: WebGLRenderer, view: Camera): void {
    // The square's center in the light's frame, moved in whole texels.
    const c = this.center.copy(view.position).applyQuaternion(this.unturn);
    c.x = Math.round(c.x / this.texel) * this.texel;
    c.y = Math.round(c.y / this.texel) * this.texel;
    c.applyQuaternion(this.turn);
    this.camera.position.copy(c).addScaledVector(this.sun, BACK);
    this.camera.updateMatrixWorld();
    renderer.setRenderTarget(this.target);
    renderer.clear(true, true, false);
    renderer.render(casterScene, this.camera);
    renderer.setRenderTarget(null);
    figureShadowUniforms.uFigShadowMatrix.value
      .copy(this.reversed ? BIAS_REVERSED : BIAS)
      .multiply(this.camera.projectionMatrix)
      .multiply(this.camera.matrixWorldInverse);
  }

  /** Builds the stand-ins' shaders now (not on the first frame with a figure in view). */
  precompile(renderer: WebGLRenderer): void {
    renderer.setRenderTarget(this.target);
    renderer.compile(casterScene, this.camera);
    renderer.setRenderTarget(null);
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
