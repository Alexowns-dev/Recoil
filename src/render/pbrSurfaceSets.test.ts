import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { LevelTheme } from '../sim/types';
import { LAYER_NAMES, SURFACE_THEMES, allSets, setKey, themeLayers } from './pbrSurfaceSets';
import { SURFACE_LAYERS, SurfaceLayer } from './textures';

describe('PBR surface themes', () => {
  it('names the layers in SurfaceLayer order', () => {
    expect(LAYER_NAMES.length).toBe(SURFACE_LAYERS);
    for (const [name, index] of Object.entries(SurfaceLayer)) expect(LAYER_NAMES[index]).toBe(name);
  });

  it('gives the three Sky Isles duel moods different floors and walls', () => {
    const pick = (t: LevelTheme, l: 'tiles' | 'blocks'): string | undefined =>
      SURFACE_THEMES[t][l]?.source;
    for (const layer of ['tiles', 'blocks'] as const) {
      const sources = new Set([pick('noon', layer), pick('sunset', layer), pick('dusk', layer)]);
      expect(sources.size).toBe(3);
    }
  });

  it('ships the packed files of every set', () => {
    for (const set of allSets())
      for (const kind of ['detail', 'normal'])
        expect(existsSync(`public/surfaces/sets/${setKey(set)}-${kind}.webp`)).toBe(true);
  });

  it('lists layers by index', () => {
    expect(themeLayers('industrial').map(([i]) => i)).toEqual([
      SurfaceLayer.concrete,
      SurfaceLayer.plates,
      SurfaceLayer.cladding,
    ]);
  });
});
