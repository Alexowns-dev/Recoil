import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PBR_LAYERS, SURFACE_SETS } from './pbrSurfaceSets';
import { SURFACE_LAYERS, SurfaceLayer } from './textures';

describe('PBR surface sets', () => {
  it('has one entry per surface layer, in SurfaceLayer order', () => {
    expect(SURFACE_SETS.length).toBe(SURFACE_LAYERS);
    for (const [name, index] of Object.entries(SurfaceLayer))
      expect(SURFACE_SETS[index]?.layer).toBe(name);
  });

  it('keeps the readable painted layers (floor tiles, tread plates, cladding)', () => {
    for (const layer of [SurfaceLayer.tiles, SurfaceLayer.plates, SurfaceLayer.cladding])
      expect(PBR_LAYERS).not.toContain(layer);
  });

  it('ships the packed files of every photo-based layer', () => {
    for (const i of PBR_LAYERS) {
      const name = SURFACE_SETS[i]?.layer;
      for (const kind of ['detail', 'normal'])
        expect(existsSync(`public/surfaces/${name}-${kind}.webp`)).toBe(true);
    }
  });
});
