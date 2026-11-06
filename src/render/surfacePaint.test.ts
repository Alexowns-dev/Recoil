import { describe, expect, it } from 'vitest';
import { paintLayers, SurfaceLayer, SURFACE_LAYERS } from './textures';

describe('surface painting', () => {
  it('gives plaster an outward normal for every texel', () => {
    const { normal } = paintLayers(32, SurfaceLayer.plaster, SurfaceLayer.plaster + 1);
    expect(normal.every((value, i) => i % 4 !== 2 || value >= 230)).toBe(true);
  });

  it('paints the same texels split into layer ranges (workers) as in one pass', () => {
    const size = 16;
    const whole = paintLayers(size, 0, SURFACE_LAYERS);
    const layer = size * size * 4;
    for (const [from, to] of [
      [0, 2],
      [2, 3],
      [3, SURFACE_LAYERS],
    ] as const) {
      const part = paintLayers(size, from, to);
      expect(part.detail).toEqual(whole.detail.subarray(from * layer, to * layer));
      expect(part.normal).toEqual(whole.normal.subarray(from * layer, to * layer));
    }
  });
});
