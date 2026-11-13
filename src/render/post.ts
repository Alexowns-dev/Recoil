import { HalfFloatType, Vector2, WebGLRenderTarget, type WebGLRenderer } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/**
 * Bloom (graphics modernization, `gfx=next` on Ultra only): the world and its overlays (the
 * weapon, speed lines) are drawn into one HDR target with MSAA 4x instead of the screen;
 * light above `THRESHOLD` (glowing cores and stripes, the sun, muzzle flashes) spills into
 * a soft halo at half resolution; the output pass then applies the same tone mapping and
 * per-arena grading as the materials do on the direct path (three skips them while drawing
 * into a render target), and the sRGB conversion. The M23 post chain was dropped for cost;
 * this one is Ultra-only and measured (docs/GRAFIK-MODERNISIERUNG.md).
 */
const THRESHOLD = 0.72;
const STRENGTH = 0.35;
const RADIUS = 0.35;

export class BloomPost {
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;

  constructor(private readonly renderer: WebGLRenderer) {
    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, target);
    this.bloom = new UnrealBloomPass(new Vector2(1, 1), STRENGTH, RADIUS, THRESHOLD);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  /** Canvas size in CSS pixels; the pixel ratio follows the renderer's. */
  setSize(width: number, height: number): void {
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(width, height);
    // The halo at half resolution: it is blurred anyway.
    const pr = this.renderer.getPixelRatio();
    this.bloom.setSize(Math.max(1, (width * pr) / 2), Math.max(1, (height * pr) / 2));
  }

  /** Points drawing at the HDR target and clears it (before the world and overlays). */
  begin(): void {
    this.renderer.setRenderTarget(this.composer.readBuffer);
    this.renderer.clear();
  }

  /** Bloom and the output pass to the screen. */
  end(): void {
    this.composer.render();
  }

  dispose(): void {
    this.composer.dispose();
  }
}
