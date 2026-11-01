/**
 * Graphics quality (v2 M23). A preset decides what the renderer spends: resolution, the
 * baked light's detail, texture size, post-processing. `auto` picks one from the GPU and
 * steps down once if the first seconds run slow; dynamic resolution keeps the frame rate.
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
  /** Post-processing (tone mapping in a final pass, grading, anti-aliasing). */
  post: boolean;
  /** Glow around bright things (needs `post`). */
  bloom: boolean;
  /** MSAA samples of the post target (0: FXAA instead). */
  samples: number;
  /** Anisotropic filtering of the surface textures. */
  anisotropy: number;
  /** Cheaper surface shading: no normal maps, highlights or rounded edges. */
  lite: boolean;
}

export const QUALITY: Record<QualityId, QualityPreset> = {
  low: {
    id: 'low',
    maxPixelRatio: 1,
    lightTexel: 0.5,
    textureSize: 256,
    post: false,
    bloom: false,
    samples: 0,
    anisotropy: 1,
    lite: true,
  },
  medium: {
    id: 'medium',
    maxPixelRatio: 1,
    lightTexel: 0.35,
    textureSize: 512,
    post: true,
    bloom: false,
    samples: 0,
    anisotropy: 4,
    lite: false,
  },
  high: {
    id: 'high',
    maxPixelRatio: 1.5,
    lightTexel: 0.25,
    textureSize: 512,
    post: true,
    bloom: true,
    samples: 4,
    anisotropy: 8,
    lite: false,
  },
  ultra: {
    id: 'ultra',
    maxPixelRatio: 2,
    lightTexel: 0.2,
    textureSize: 1024,
    post: true,
    bloom: true,
    samples: 4,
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
 * Dynamic resolution: watches frame times and scales the rendered pixels between 60 % and
 * 100 % to hold the target (a little under the display's refresh). Pure, testable logic.
 */
export class DynamicResolution {
  scale = 1;
  private sum = 0;
  private frames = 0;

  constructor(
    private readonly targetMs = 1000 / 58,
    private readonly minScale = 0.6,
  ) {}

  /** Feed one frame's duration (ms). Returns true when the scale changed. */
  sample(ms: number): boolean {
    this.sum += Math.min(ms, 100);
    this.frames++;
    if (this.frames < 45) return false;
    const avg = this.sum / this.frames;
    this.sum = 0;
    this.frames = 0;
    const before = this.scale;
    if (avg > this.targetMs * 1.12) this.scale = Math.max(this.minScale, this.scale - 0.1);
    else if (avg < this.targetMs * 0.75) this.scale = Math.min(1, this.scale + 0.05);
    return this.scale !== before;
  }
}
