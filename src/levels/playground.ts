import type { Box, LevelDef, Material } from '../sim/types';

function box(
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  material: Material,
): Box {
  return { min: { x: minX, y: minY, z: minZ }, max: { x: maxX, y: maxY, z: maxZ }, material };
}

/**
 * Playground arena (SPEC 6.1): about 60 x 60 m over the void, open edges for ring-outs.
 * Heights follow `npm run metrics`: running jump 5.2 m (gaps are 4 m), jump + shot at the
 * apex 3 m, jump + shot in one tick 6 m, two charges ~8 m, wall-kick shaft 0.7 m per kick.
 * Kick walls are single boxes (one face id each).
 */
export const playground: LevelDef = {
  id: 'playground',
  version: 2, // v2: kick walls end 2 m before the spawn
  boxes: [
    // South floor with the spawn; 4 m gap to the north half (bridge on the east side).
    box(-30, -1, 8, 30, 0, 30, 'floor'),
    // North-west and north-east floors, split by a 4 m pit.
    box(-30, -1, -30, -4, 0, 4, 'floor'),
    box(0, -1, -30, 30, 0, 4, 'floor'),
    // Walkable bridge over the gap.
    box(10, -1, 4, 14, 0, 8, 'floor'),

    // South: low cover (1 m, jumpable), slide beam (underside 1.2 m), two kick walls. The
    // walls end 2 m before the spawn: a face edge exactly in the camera plane rendered
    // half black (near-plane clipping) in the headless renderer.
    box(-3, 0, 14, 3, 1, 15.5, 'platform'),
    box(-20, 1.2, 12, -12, 2.4, 16, 'platform'),
    box(-8, 0, 12, -7.5, 6, 22, 'wall'),
    box(7.5, 0, 12, 8, 6, 22, 'wall'),
    // Low corner platforms: 2.5 m and 3 m (jump + shot at the apex).
    box(-28, 0, 18, -20, 2.5, 28, 'platform'),
    box(20, 0, 18, 28, 3, 28, 'platform'),

    // North: covers on the floor.
    box(-16, 0, -26, -10, 1.5, -22, 'platform'),
    box(18, 0, -28, 24, 2, -24, 'platform'),
    // Mid level, 5 m (jump + shot in one tick).
    box(-26, 4, -12, -16, 5, -2, 'platform'),
    box(16, 4, -12, 26, 5, -2, 'platform'),
    // High level, 9 m: from the mid level with one more climb.
    box(-28, 8, -20, -20, 9, -14, 'platform'),
    box(20, 8, -20, 28, 9, -14, 'platform'),
    // Tower, 15 m, reached through the wall-kick shaft on its east side (2.5 m wide).
    box(4, 0, -26, 10, 15, -20, 'wall'),
    box(12.5, 0, -26, 13, 14, -20, 'wall'),
  ],
  spawn: { x: 0, y: 0, z: 24 },
  spawnYaw: 0,
  killY: -20,
  dummies: [
    // Near the edges of the floor: easy ring-outs.
    { x: -20, y: 0, z: 9.5 },
    { x: 20, y: 0, z: 9.5 },
    { x: 1.5, y: 0, z: -10 },
    // On raised spots.
    { x: -24, y: 2.5, z: 23 },
    { x: 21, y: 5, z: -7 },
    { x: 7, y: 15, z: -23 },
  ],
};
