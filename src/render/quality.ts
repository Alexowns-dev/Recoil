/**
 * Graphics quality (v2 M23). A preset decides what the renderer spends: resolution, the
 * baked light's detail, texture size and shading detail. Every preset renders straight to
 * the screen with the browser's own anti-aliasing (MSAA): a post-processing chain cost a
 * lot of GPU time for little visible gain (M23 playtest: drops to 40-50 FPS on Ultra).
 * `auto` picks one from the GPU and steps down once if the first seconds run slow.
 */
export const QUALITY_IDS = ['low', 'medium', 'high', 'ultra'] as const;
export type QualityId = (typeof QUALITY_IDS)[number];
export type QualitySetting = QualityId | 'auto';

export interface QualityPreset {
  id: QualityId;
  /** Highest device pixel ratio rendered (retina screens). */
  maxPixelRatio: number;
  /** m per texel of the baked light (sun shadow and ambient occlusion). */
  lightTexel: number;
  /** Size of the procedural surface textures (square, per layer). */
  textureSize: number;
  /** Anisotropic filtering of the surface textures. */
  anisotropy: number;
  /** Cheaper surface shading: no normal maps, highlights or rounded edges. */
  lite: boolean;
}

export const QUALITY: Record<QualityId, QualityPreset> = {
  // Low: weak or software GPUs. Medium and up get the full look; above that mostly more
  // pixels on high-density screens and finer textures and light.
  low: {
    id: 'low',
    maxPixelRatio: 1,
    lightTexel: 0.4,
    textureSize: 512,
    anisotropy: 4,
    lite: true,
  },
  medium: {
    id: 'medium',
    maxPixelRatio: 1,
    lightTexel: 0.25,
    textureSize: 512,
    anisotropy: 8,
    lite: false,
  },
  high: {
    id: 'high',
    maxPixelRatio: 1.25,
    lightTexel: 0.2,
    textureSize: 1024,
    anisotropy: 16,
    lite: false,
  },
  ultra: {
    id: 'ultra',
    maxPixelRatio: 2,
    lightTexel: 0.15,
    textureSize: 1024,
    anisotropy: 16,
    lite: false,
  },
};

export const QUALITY_LABELS: Record<QualitySetting, string> = {
  auto: 'Auto',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  ultra: 'Ultra',
};

export function isQualitySetting(v: unknown): v is QualitySetting {
  return v === 'auto' || (QUALITY_IDS as readonly unknown[]).includes(v);
}

/** Where `auto` remembers what it settled on (after a slow start it steps down). */
const AUTO_KEY = 'kickflip.quality.auto';

/** GPUs that get Medium (integrated, mobile) or Low (software rendering) under `auto`. */
const SOFTWARE = /swiftshader|llvmpipe|software|basic render/i;
const INTEGRATED =
  /intel|uhd|iris|mali|adreno|powervr|apple gpu|radeon\(tm\) graphics|vega \d+ graphics/i;

/** The GPU's name, if the browser tells (WEBGL_debug_renderer_info). */
export function gpuName(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  // Newer browsers report the real renderer in RENDERER and deprecate the extension.
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
  return name || String(gl.getParameter(gl.RENDERER));
}

/** The preset `auto` starts with for this GPU. */
export function guessQuality(gpu: string): QualityId {
  if (SOFTWARE.test(gpu)) return 'low';
  if (INTEGRATED.test(gpu)) return 'medium';
  return 'high';
}

function storedAuto(): QualityId | null {
  try {
    const v = localStorage.getItem(AUTO_KEY);
    return (QUALITY_IDS as readonly string[]).includes(v ?? '') ? (v as QualityId) : null;
  } catch {
    return null;
  }
}

/** `auto` ran slow on this machine: remember one step lower. Returns the new preset. */
export function stepDownAuto(from: QualityId): QualityId {
  const i = QUALITY_IDS.indexOf(from);
  const next = QUALITY_IDS[Math.max(0, i - 1)] as QualityId;
  try {
    localStorage.setItem(AUTO_KEY, next);
  } catch {
    // Not remembered: it steps down again next time.
  }
  return next;
}

/**
 * The preset for this page: `?quality=<id>` wins (tests), test mode runs Low (software
 * WebGL), else the setting; `auto` uses what it settled on before or a guess from the GPU.
 */
export function resolveQuality(setting: QualitySetting, gpu: string, testMode: boolean): QualityId {
  try {
    const forced = new URLSearchParams(window.location.search).get('quality');
    if ((QUALITY_IDS as readonly string[]).includes(forced ?? '')) return forced as QualityId;
  } catch {
    // No window (tests).
  }
  if (testMode) return 'low';
  if (setting !== 'auto') return setting;
  return storedAuto() ?? guessQuality(gpu);
}

/**
 * Dynamic resolution (optional, off by default): when frames run clearly slow for a while
 * it renders fewer pixels (down to 75 %), and back up as soon as frames are on time again.
 * "On time" must hold on a screen locked to 60 Hz too (v2 M23 bug: it never recovered
 * there and stayed blurry). Pure, testable logic.
 */
export class DynamicResolution {
  scale = 1;
  private sum = 0;
  private frames = 0;
  private slow = 0;
  private fast = 0;

  constructor(
    private readonly targetMs = 1000 / 58,
    private readonly minScale = 0.75,
  ) {}

  /** Feed one frame's duration (ms). Returns true when the scale changed. */
  sample(ms: number): boolean {
    this.sum += Math.min(ms, 50);
    this.frames++;
    if (this.frames < 60) return false;
    const avg = this.sum / this.frames;
    this.sum = 0;
    this.frames = 0;
    // Two slow windows in a row (not one hitch) step down; two on-time ones step up.
    this.slow = avg > this.targetMs * 1.2 ? this.slow + 1 : 0;
    this.fast = avg < this.targetMs * 1.05 ? this.fast + 1 : 0;
    const before = this.scale;
    if (this.slow >= 2) {
      this.scale = Math.max(this.minScale, this.scale - 0.125);
      this.slow = 0;
    } else if (this.fast >= 2 && this.scale < 1) {
      this.scale = Math.min(1, this.scale + 0.125);
      this.fast = 0;
    }
    return this.scale !== before;
  }
}
