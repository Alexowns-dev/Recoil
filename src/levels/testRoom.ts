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

/** Small room for M0/M1: floor, perimeter walls and a few blocks to look at and bump into. */
export const testRoom: LevelDef = {
  id: 'test-room',
  version: 1,
  boxes: [
    box(-20, -1, -20, 20, 0, 20, 'floor'),
    // Perimeter walls, 4 m high.
    box(-20.5, -1, -20.5, 20.5, 4, -20, 'wall'),
    box(-20.5, -1, 20, 20.5, 4, 20.5, 'wall'),
    box(-20.5, -1, -20, -20, 4, 20, 'wall'),
    box(20, -1, -20, 20.5, 4, 20, 'wall'),
    // Low block, step-up height.
    box(-6, 0, -4, -3, 1, -1, 'platform'),
    // Medium block.
    box(-2, 0, -12, 2, 2, -10, 'platform'),
    // Tall pillar.
    box(4, 0, -8, 6, 6, -6, 'wall'),
    // Floating platform.
    box(-12, 2.5, -12, -6, 3, -8, 'platform'),
    // Thin wall for wall-kicks.
    box(8, 0, 2, 8.5, 5, 10, 'wall'),
    // Low bar, underside at 1.2 m: standing blocks, crouch or slide passes.
    box(-14, 1.2, 2, -8, 2, 6, 'platform'),
    // Wall-kick shaft: two walls 2.5 m apart, 8 m high, ledge on top at the back.
    box(12, 0, -16, 12.5, 8, -8, 'wall'),
    box(15, 0, -16, 15.5, 8, -8, 'wall'),
    box(12, 7.5, -19, 15.5, 8, -16, 'platform'),
  ],
  spawn: { x: 0, y: 0, z: 8 },
  spawnYaw: 0,
  killY: -20,
  dummies: [
    { x: 0, y: 0, z: -5 },
    { x: -4.5, y: 0, z: 3 },
    { x: 3, y: 0, z: -3 },
  ],
};
