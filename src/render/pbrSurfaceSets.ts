/**
 * Which downloaded PBR texture set (Poly Haven, CC0) fills which surface layer when the new
 * graphics are on (`?gfx=next`, see gfxMode.ts). Order = `SurfaceLayer` index. `source`
 * null keeps the procedural layer: floor tiles, tread plates and cladding read better
 * painted (the tile grid helps judge speed and distance; the photos lost the diamond tread
 * and the sheet seams). `repeat`: how often the set tiles across one layer's 4 m;
 * `contrast`: how much of the photo's light and dark reaches the map's palette color
 * (1 = all of it). Packed by `tools/surfaces.ts` into public/surfaces/.
 */
export interface SurfaceSet {
  layer: string;
  source: string | null;
  repeat: number;
  contrast: number;
}

export const SURFACE_SETS: readonly SurfaceSet[] = [
  { layer: 'tiles', source: null, repeat: 1, contrast: 1 },
  { layer: 'concrete', source: 'preconcrete_wall_001', repeat: 1, contrast: 0.45 },
  { layer: 'blocks', source: 'stone_block_wall', repeat: 1, contrast: 0.8 },
  { layer: 'moss', source: 'leafy_grass', repeat: 2, contrast: 0.75 },
  { layer: 'plates', source: null, repeat: 1, contrast: 1 },
  { layer: 'cladding', source: null, repeat: 1, contrast: 1 },
  { layer: 'dirt', source: 'dirt', repeat: 2, contrast: 0.75 },
  { layer: 'planks', source: 'wooden_planks', repeat: 1, contrast: 0.85 },
  { layer: 'brick', source: 'brick_wall_02', repeat: 2, contrast: 0.85 },
  { layer: 'plaster', source: 'painted_plaster_wall', repeat: 2, contrast: 0.5 },
];

/** Layer indices that come from the photos. */
export const PBR_LAYERS: readonly number[] = SURFACE_SETS.flatMap((s, i) => (s.source ? [i] : []));
