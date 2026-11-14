# Surface textures (`?gfx=next`)

Packed by `tools/surfaces.ts` into `sets/` (one detail and one normal WebP per set, see
`src/render/pbrSurfaceSets.ts` for which map mood uses which) from Poly Haven texture sets
(1k JPG: diffuse, OpenGL normal, AO/roughness/metal). All CC0 1.0 (public domain),
downloaded 2026-11-13 with the user's approval. The originals stay outside the build in
`assets-src/surfaces/` (not committed). Source of each: https://polyhaven.com/a/<set name>.

Used: large_floor_tiles_02, concrete_slab_wall, sandstone_blocks_08, leafy_grass,
terracotta_floor_tiles, beige_wall_001, white_sandstone_blocks_02, large_grey_tiles,
preconcrete_wall_001, stone_tile_wall, brushed_concrete, metal_plate, box_profile_metal_sheet,
large_sandstone_blocks, patio_tiles, stone_block_wall, raked_dirt, wooden_planks,
brick_wall_02, painted_plaster_wall, interior_tiles, wood_floor.

Downloaded, not used (looked worse in the game): stone_tiles_02, metal_plate_02,
corrugated_iron_03, dirt, smooth_concrete_floor, exterior_wall_cladding, white_plaster_02,
oak_wood_planks.

Island ground (glow-up, 2026-11-14, downloaded with the user's approval, 2k JPG, packed at
512 px into their own array, `GROUND_SETS`): coast_sand_01, snow_02, rocky_terrain_02 (plus
leafy_grass and raked_dirt packed again for it). All CC0 1.0, https://polyhaven.com/a/<set name>.
