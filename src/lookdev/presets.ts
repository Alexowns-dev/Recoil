/**
 * Lookdev quality presets (test scene only, `?lookdev=1&preset=<id>`). They are the
 * proposal for the game's future Low / Medium / High / Ultra (see
 * docs/GRAFIK-MODERNISIERUNG.md); the game's own presets in `src/render/quality.ts` are
 * untouched.
 */
export const LOOKDEV_PRESETS = ['low', 'medium', 'high', 'ultra'] as const;
export type LookdevPresetId = (typeof LOOKDEV_PRESETS)[number];

export interface LookdevPreset {
  id: LookdevPresetId;
  maxPixelRatio: number;
  /** Shadow map size of the sun; 0 = no real-time shadows. */
  shadowSize: number;
  /** Soft shadow filter radius (texels). */
  shadowRadius: number;
  anisotropy: number;
  /** Bloom and MSAA render target (post-processing chain). */
  post: boolean;
}

export const LOOKDEV_PRESET: Record<LookdevPresetId, LookdevPreset> = {
  low: { id: 'low', maxPixelRatio: 1, shadowSize: 0, shadowRadius: 0, anisotropy: 4, post: false },
  medium: {
    id: 'medium',
    maxPixelRatio: 1,
    shadowSize: 1024,
    shadowRadius: 1,
    anisotropy: 8,
    post: false,
  },
  high: {
    id: 'high',
    maxPixelRatio: 1.25,
    shadowSize: 2048,
    shadowRadius: 2,
    anisotropy: 16,
    post: false,
  },
  ultra: {
    id: 'ultra',
    maxPixelRatio: 2,
    shadowSize: 4096,
    shadowRadius: 2,
    anisotropy: 16,
    post: true,
  },
};

export function lookdevPreset(value: string | null): LookdevPreset {
  const id = (LOOKDEV_PRESETS as readonly string[]).includes(value ?? '')
    ? (value as LookdevPresetId)
    : 'high';
  return LOOKDEV_PRESET[id];
}
