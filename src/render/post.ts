import {
  NoBlending,
  ShaderMaterial,
  UniformsUtils,
  Vector2,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';

/**
 * Bloom (graphics modernization, `gfx=next` on Ultra only), drawn on top of the finished
 * frame: the world and its overlays go to the screen as on every other preset (the
 * browser's MSAA, the materials' own tone mapping and grading); then the finished frame is
 * copied into a plain 8-bit target, the halo is added there, and the sum is copied back
 * unchanged (no second color conversion). Its bright, colored parts (above `THRESHOLD`: glowing cores and
 * stripes, orange lamps, muzzle flashes, lit gold; never white) spill into a soft halo, computed at a quarter of the
 * resolution and added onto the screen.
 *
 * Measured alternatives that were dropped: an HDR target with MSAA (resolving it stalled
 * the main thread 10-25 ms a frame, even at 2x), and an HDR target without MSAA plus SMAA
 * or FXAA (any pass after the output pass gave 30-50 ms frames while new parts of the map
 * came into view).
 */
const THRESHOLD = 0.8;
const STRENGTH = 0.25;
const RADIUS = 0.35;

/**
 * Only colored light blooms (user 2026-11-13: white things glowed too much): brightness
 * weighted by saturation, so white walls, clouds and plaster never bloom while orange
 * lamps, the gold letters, accent stripes and glowing cores do.
 */
const COLORED_HIGH_PASS = /* glsl */ `
  uniform sampler2D tDiffuse;
  uniform float luminosityThreshold;
  uniform float smoothWidth;
  varying vec2 vUv;
  void main() {
    vec4 texel = texture2D(tDiffuse, vUv);
    float hi = max(texel.r, max(texel.g, texel.b));
    float lo = min(texel.r, min(texel.g, texel.b));
    float saturation = hi > 0.0 ? (hi - lo) / hi : 0.0;
    float glow = hi * smoothstep(0.35, 0.7, saturation);
    float alpha = smoothstep(luminosityThreshold, luminosityThreshold + smoothWidth, glow);
    gl_FragColor = vec4(texel.rgb * alpha, 1.0);
  }
`;

export class BloomPost {
  private readonly bloom: UnrealBloomPass;
  /** The finished frame, then frame plus halo. */
  private readonly frame = new WebGLRenderTarget(1, 1);
  private readonly back = new FullScreenQuad(
    new ShaderMaterial({
      uniforms: UniformsUtils.clone(CopyShader.uniforms),
      vertexShader: CopyShader.vertexShader,
      fragmentShader: CopyShader.fragmentShader,
      blending: NoBlending,
      depthTest: false,
      depthWrite: false,
    }),
  );
  private readonly size = new Vector2();

  constructor(private readonly renderer: WebGLRenderer) {
    this.bloom = new UnrealBloomPass(new Vector2(1, 1), STRENGTH, RADIUS, THRESHOLD);
    const highPass = (this.bloom as unknown as { materialHighPassFilter: ShaderMaterial })
      .materialHighPassFilter;
    highPass.fragmentShader = COLORED_HIGH_PASS;
    highPass.needsUpdate = true;
    const width = highPass.uniforms.smoothWidth;
    if (width) width.value = 0.12;
    const copy = (this.back.material as ShaderMaterial).uniforms.tDiffuse;
    if (copy) copy.value = this.frame.texture;
  }

  /** After the canvas changed size (the drawing buffer follows the renderer). */
  setSize(): void {
    const s = this.renderer.getDrawingBufferSize(this.size);
    this.frame.setSize(Math.max(1, s.x), Math.max(1, s.y));
    // The halo at a quarter of the resolution: it is blurred anyway.
    this.bloom.setSize(Math.max(1, s.x / 4), Math.max(1, s.y / 4));
  }

  /** The frame is drawn to the screen as usual. */
  begin(): void {
    this.renderer.setRenderTarget(null);
    this.renderer.clear();
  }

  /** Copies the finished frame, adds the halo to the copy and puts the sum back. */
  end(): void {
    const r = this.renderer;
    // The target must exist on the GPU before a copy into its texture.
    r.setRenderTarget(this.frame);
    r.setRenderTarget(null);
    r.copyFramebufferToTexture(this.frame.texture);
    this.bloom.render(r, this.frame, this.frame, 0, false);
    r.setRenderTarget(null);
    this.back.render(r);
  }

  dispose(): void {
    this.frame.dispose();
    this.back.dispose();
    this.bloom.dispose();
  }
}
