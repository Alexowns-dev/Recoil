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
 * Aim-training range (M13): a small island with a shooting platform; targets float in front
 * of it over the clouds. Kept small on purpose: the game is about duels, this is a warm-up.
 */
export const aimRange: LevelDef = {
  id: 'aim-range',
  version: 1,
  boxes: [
    box(-7, -1, -4, 7, 0, 6, 'floor'),
    // Two pillars framing the view, and a low front edge.
    box(-7, 0, -4, -6, 5, -3, 'wall'),
    box(6, 0, -4, 7, 5, -3, 'wall'),
    box(-6, 0, -4, 6, 0.5, -3.5, 'platform'),
  ],
  spawn: { x: 0, y: 0, z: 2 },
  spawnYaw: 0,
  killY: -20,
  dummies: [],
  aim: { minDistance: 11, maxDistance: 22, maxYaw: 0.75, minPitch: -0.12, maxPitch: 0.32 },
};
