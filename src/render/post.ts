import {
  HalfFloatType,
  Vector2,
  WebGLRenderTarget,
  type Camera,
  type Scene,
  type WebGLRenderer,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import type { LevelTheme } from '../sim/types';
import type { QualityPreset } from './quality';

/** Something drawn over the world into the same picture (the weapon, speed lines). */
export type Overlay = (renderer: WebGLRenderer) => void;

/** Draws the overlays into the composer's current picture (no swap). */
class OverlayPass extends Pass {
  overlays: readonly Overlay[] = [];

  constructor() {
    super();
    this.needsSwap = false;
  }

  override render(
    renderer: WebGLRenderer,
    _write: WebGLRenderTarget,
    read: WebGLRenderTarget,
  ): void {
    renderer.setRenderTarget(read);
    for (const draw of this.overlays) draw(renderer);
  }
}

/** Color grading per arena mood: lift (shadows), gain (highlights), saturation, vignette. */
interface Grade {
  lift: [number, number, number];
  gain: [number, number, number];
  saturation: number;
  vignette: number;
}

const GRADES: Record<LevelTheme, Grade> = {
  noon: { lift: [0.0, 0.0, 0.0], gain: [1.02, 1.0, 0.98], saturation: 1.06, vignette: 0.18 },
  sunset: { lift: [0.0, 0.0, 0.0], gain: [1.05, 0.99, 0.94], saturation: 1.08, vignette: 0.22 },
  dusk: { lift: [0.0, 0.0, 0.006], gain: [1.0, 0.99, 1.03], saturation: 1.04, vignette: 0.24 },
};

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uLift: { value: [0, 0, 0] },
    uGain: { value: [1, 1, 1] },
    uSaturation: { value: 1 },
    uVignette: { value: 0.2 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec3 uLift;
    uniform vec3 uGain;
    uniform float uSaturation;
    uniform float uVignette;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 col = c.rgb * uGain + uLift * (1.0 - c.rgb);
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, uSaturation);
      vec2 d = vUv - 0.5;
      col *= 1.0 - uVignette * smoothstep(0.25, 0.75, dot(d, d) * 2.0);
      gl_FragColor = vec4(col, c.a);
    }
  `,
};

/**
 * The post-processing chain for Medium and up (v2 M23): the world into an HDR target
 * (MSAA on High and Ultra), the overlays on top, bloom on bright things (High and Ultra),
 * grading per arena mood, then tone mapping and sRGB (OutputPass), FXAA when there is no
 * MSAA. Low renders straight to the screen instead (materials tone-map themselves).
 */
export class PostChain {
  private readonly composer: EffectComposer;
  private readonly overlay = new OverlayPass();
  private readonly bloom: UnrealBloomPass | null;
  private readonly fxaa: FXAAPass | null;

  constructor(
    renderer: WebGLRenderer,
    scene: Scene,
    camera: Camera,
    preset: QualityPreset,
    theme: LevelTheme,
  ) {
    const size = renderer.getDrawingBufferSize(new Vector2());
    const target = new WebGLRenderTarget(size.x, size.y, {
      type: HalfFloatType,
      samples: preset.samples,
    });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));
    this.composer.addPass(this.overlay);
    this.bloom = preset.bloom
      ? new UnrealBloomPass(new Vector2(size.x / 2, size.y / 2), 0.32, 0.45, 0.92)
      : null;
    if (this.bloom) this.composer.addPass(this.bloom);
    const grade = new ShaderPass(GradeShader);
    const g = GRADES[theme];
    grade.uniforms.uLift = { value: g.lift };
    grade.uniforms.uGain = { value: g.gain };
    grade.uniforms.uSaturation = { value: g.saturation };
    grade.uniforms.uVignette = { value: g.vignette };
    this.composer.addPass(grade);
    this.composer.addPass(new OutputPass());
    this.fxaa = preset.samples === 0 ? new FXAAPass() : null;
    if (this.fxaa) this.composer.addPass(this.fxaa);
  }

  /** Drawing buffer size in pixels (after the pixel ratio). */
  setSize(width: number, height: number): void {
    this.composer.setPixelRatio(1);
    this.composer.setSize(width, height);
    this.bloom?.resolution.set(width / 2, height / 2);
  }

  render(overlays: readonly Overlay[]): void {
    this.overlay.overlays = overlays;
    this.composer.render();
  }

  dispose(): void {
    this.composer.dispose();
    this.bloom?.dispose();
  }
}
