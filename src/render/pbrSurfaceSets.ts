import type { LevelTheme } from '../sim/types';

/**
 * Photo-based surface layers per map mood (`?gfx=next`, see gfxMode.ts): every theme gets
 * its own clean texture sets (Poly Haven, CC0) for the surface layers its maps use, so
 * Plaza, Twin Spires and Sky Crown no longer share one stone. Unlisted layers stay painted
 * (procedural) and are not downloaded. Same texture arrays, shader and draw calls as the
 * classic look: the cost is only the download (packed by `tools/surfaces.ts` into
 * public/surfaces/sets/, shared between themes that use the same set).
 *
 * `repeat`: how often the set tiles across one layer's 4 m (a 2 m set repeats twice);
 * `contrast`: how much of the photo's light and dark reaches the map's palette color.
 */
export interface SurfaceSource {
  source: string;
  repeat: number;
  contrast: number;
}

/** Layer names in `SurfaceLayer` order (textures.ts). */
export const LAYER_NAMES = [
  'tiles',
  'concrete',
  'blocks',
  'moss',
  'plates',
  'cladding',
  'dirt',
  'planks',
  'brick',
  'plaster',
] as const;
export type LayerName = (typeof LAYER_NAMES)[number];

const grass: SurfaceSource = { source: 'leafy_grass', repeat: 2, contrast: 0.75 };
const tread: SurfaceSource = { source: 'metal_plate', repeat: 8, contrast: 0.85 };
const ribbed: SurfaceSource = { source: 'box_profile_metal_sheet', repeat: 2, contrast: 0.8 };
const brushed: SurfaceSource = { source: 'brushed_concrete', repeat: 2, contrast: 0.6 };
const beige: SurfaceSource = { source: 'beige_wall_001', repeat: 1, contrast: 0.55 };
/** Concrete panels with tie holes: keeps the painted layer's 2 x 1 m structure. */
const panels: SurfaceSource = { source: 'preconcrete_wall_001', repeat: 1, contrast: 0.45 };

export const SURFACE_THEMES: Record<LevelTheme, Partial<Record<LayerName, SurfaceSource>>> = {
  // Plaza, playground, courses: warm sandstone, large square slabs.
  noon: {
    tiles: { source: 'large_floor_tiles_02', repeat: 1, contrast: 0.8 },
    concrete: { source: 'concrete_slab_wall', repeat: 2, contrast: 0.6 },
    blocks: { source: 'sandstone_blocks_08', repeat: 1, contrast: 0.8 },
    moss: grass,
  },
  // Twin Spires, Rooftops: terracotta floors, thin layered sandstone, smooth plaster.
  sunset: {
    tiles: { source: 'terracotta_floor_tiles', repeat: 2, contrast: 0.8 },
    concrete: beige,
    blocks: { source: 'white_sandstone_blocks_02', repeat: 2, contrast: 0.75 },
    moss: grass,
  },
  // Sky Crown, Spire Run: cool grey slabs, cut stone tiles, concrete panels.
  dusk: {
    tiles: { source: 'large_grey_tiles', repeat: 1, contrast: 0.8 },
    concrete: panels,
    blocks: { source: 'stone_tile_wall', repeat: 2, contrast: 0.8 },
    moss: grass,
  },
  // Foundry: brushed concrete, diamond tread plate, ribbed cladding.
  industrial: { concrete: brushed, plates: tread, cladding: ribbed },
  // Freighter: big quay blocks, containers with wide ribs (vertical, like the painted
  // ones; a fine horizontal cladding shimmered), a quay of large slabs (keeps a grid).
  evening: {
    blocks: { source: 'large_sandstone_blocks', repeat: 1, contrast: 0.75 },
    cladding: { source: 'box_profile_metal_sheet', repeat: 1, contrast: 0.8 },
    concrete: { source: 'large_grey_tiles', repeat: 1, contrast: 0.6 },
    plates: tread,
  },
  // Hollow Farm and the island: every layer (the island's towns use all of them).
  meadow: {
    tiles: { source: 'patio_tiles', repeat: 2, contrast: 0.8 },
    concrete: panels,
    blocks: { source: 'stone_block_wall', repeat: 1, contrast: 0.8 },
    moss: grass,
    plates: tread,
    cladding: ribbed,
    dirt: { source: 'raked_dirt', repeat: 2, contrast: 0.7 },
    planks: { source: 'wooden_planks', repeat: 1, contrast: 0.85 },
    brick: { source: 'brick_wall_02', repeat: 2, contrast: 0.85 },
    plaster: { source: 'painted_plaster_wall', repeat: 2, contrast: 0.5 },
  },
  // Skyline Hotel: smooth walls, parquet, large diagonal lobby tiles.
  skyline: {
    tiles: { source: 'interior_tiles', repeat: 2, contrast: 0.8 },
    planks: { source: 'wood_floor', repeat: 2, contrast: 0.8 },
    plaster: beige,
  },
};

/** File stem of a packed set (shared by every theme that uses it the same way). */
export function setKey(s: SurfaceSource): string {
  return `${s.source}-r${s.repeat}-c${Math.round(s.contrast * 100)}`;
}

/** The photo layers of a theme: [layer index, source]. */
export function themeLayers(theme: LevelTheme): [number, SurfaceSource][] {
  const sets = SURFACE_THEMES[theme];
  return LAYER_NAMES.flatMap((name, i) => {
    const s = sets[name];
    return s ? [[i, s] as [number, SurfaceSource]] : [];
  });
}

/**
 * The island's natural ground (glow-up, 2026-11-14), in `GroundLayer` order
 * (groundSurfaces.ts): its own small texture array, so the other maps keep their memory.
 */
export const GROUND_SETS: readonly SurfaceSource[] = [
  { source: 'leafy_grass', repeat: 2, contrast: 0.9 },
  { source: 'coast_sand_01', repeat: 2, contrast: 0.8 },
  { source: 'snow_02', repeat: 2, contrast: 0.8 },
  { source: 'rocky_terrain_02', repeat: 2, contrast: 0.8 },
  { source: 'raked_dirt', repeat: 2, contrast: 0.8 },
];

/** Every distinct packed set, for the packing tool. */
export function allSets(): SurfaceSource[] {
  const out = new Map<string, SurfaceSource>();
  for (const theme of Object.keys(SURFACE_THEMES) as LevelTheme[])
    for (const [, s] of themeLayers(theme)) out.set(setKey(s), s);
  for (const s of GROUND_SETS) out.set(setKey(s), s);
  return [...out.values()];
}
