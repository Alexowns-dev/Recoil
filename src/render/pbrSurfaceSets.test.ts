import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { LevelTheme } from '../sim/types';
import { Ground } from '../levels/royale/kit';
import { GroundLayer, richLayer } from './groundSurfaces';
import {
  GROUND_SETS,
  LAYER_NAMES,
  SURFACE_THEMES,
  allSets,
  setKey,
  themeLayers,
} from './pbrSurfaceSets';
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

describe('island ground layers', () => {
  it('gives every natural ground its own layer and keeps built ground on the shared ones', () => {
    expect(Object.keys(GroundLayer).length).toBe(GROUND_SETS.length);
    for (const g of [
      Ground.meadow,
      Ground.sand,
      Ground.snow,
      Ground.rock,
      Ground.field,
      Ground.dune,
    ])
      expect(richLayer(g)).toBeGreaterThan(0);
    for (const g of [
      Ground.road,
      Ground.paving,
      Ground.concrete,
      Ground.plank,
      Ground.court,
      Ground.ice,
    ])
      expect(richLayer(g)).toBe(0);
    expect(richLayer(Ground.sand) - 1).toBe(GroundLayer.sand);
  });
});
