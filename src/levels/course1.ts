import type { Box, Checkpoint, LevelDef, Material } from '../sim/types';
import { arrows, sign } from './hints';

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

/** A gate across the course at `z`, `width` wide, standing on a surface at height `y`. */
function gate(z: number, y: number, halfWidth: number, respawnZ: number): Checkpoint {
  return {
    min: { x: -halfWidth, y, z: z - 0.5 },
    max: { x: halfWidth, y: y + 3, z: z + 0.5 },
    respawn: { x: 0, y, z: respawnZ },
    respawnYaw: 0,
  };
}

/**
 * Time trial 1 (SPEC 6.2): a linear course along -Z, every technique required once.
 * Sizes follow `npm run metrics` (M15): running jump 4.7 m, jump + shot 5.7 m, two charges
 * ~7.4 m,
 * recoil climb ~5.7 m per step, running jump with a shot backwards ~11 m.
 */
export const course1: LevelDef = {
  id: 'course-1',
  // v2 (M15): recoil steps instead of the wall-kick shaft. v3 (v3 M29 playtest): the
  // ledge stands on a tower, so a long jump can no longer pass under its checkpoint.
  version: 3,
  boxes: [
    // Start pad.
    box(-4, -1, -6, 4, 0, 4, 'floor'),
    // A: jump parkour, 3-3.5 m gaps, steps of 0.5 m.
    box(-1.5, -1, -12, 1.5, 0, -9, 'platform'),
    box(0, -0.5, -18, 3, 0.5, -15, 'platform'),
    box(-2, 0, -24, 1, 1, -21, 'platform'),
    box(-1, 0, -30.5, 2, 1, -27.5, 'platform'),
    box(-5, 0, -44, 5, 1, -34, 'floor'),
    // B: slide tunnel, 1.2 m clearance, 12 m long. The block is too tall to climb over.
    box(-2, 0, -62, 2, 1, -44, 'floor'),
    box(-6, 2.2, -58, 6, 12, -46, 'wall'),
    box(-6, 0, -76, 6, 1, -62, 'floor'),
    // C: recoil steps. Jump + shot down onto the 4.5 m step, again onto the ledge.
    box(-2.5, 1, -76, 2.5, 5.5, -71, 'platform'),
    box(-8, -6, -84, 8, 9.5, -76, 'platform'),
    // D: drop down, then a recoil catapult onto a 5.5 m block.
    box(-8, 1, -104, 8, 2, -86, 'floor'),
    box(-4, 0, -120, 4, 7.5, -108, 'platform'),
    // E: finale. A 10 m gap needs the shot backwards, then a second slide tunnel.
    box(-4, 5, -158, 4, 6, -130, 'floor'),
    box(-6, 7.2, -148, 6, 17, -140, 'wall'),
  ],
  spawn: { x: 0, y: 0, z: 2 },
  spawnYaw: 0,
  killY: -20,
  dummies: [],
  course: {
    checkpoints: [
      gate(-5.5, 0, 4, 2), // start gate
      gate(-36.5, 1, 5, -38), // after the parkour
      gate(-60.5, 1, 2, -64), // tunnel exit
      gate(-79.5, 9.5, 8, -81), // top of the shaft
      gate(-88.5, 2, 8, -90), // after the drop
      gate(-112.5, 7.5, 4, -114), // on the catapult block
      gate(-133.5, 6, 4, -135), // after the long jump
      gate(-155, 6, 4, -152), // finish, after the second tunnel
    ],
    medals: { gold: 30, silver: 38, bronze: 48 },
    medalsProvisional: true,
    hints: [
      ...arrows(0, 0, -1.5),
      ...arrows(0, 0, -10.5),
      ...arrows(1.5, 0.5, -16.5),
      ...arrows(-0.5, 1, -22.5),
      ...arrows(0.5, 1, -29),
      ...arrows(0, 1, -38, -42),
      sign('slide', 0, 3.7, -46),
      ...arrows(0, 1, -50, -55),
      ...arrows(0, 1, -65, -68),
      sign('climb', 0, 3.4, -71),
      sign('climb', 0, 7.4, -76),
      ...arrows(0, 9.5, -81),
      ...arrows(0, 2, -92, -97, -101),
      sign('climb', 0, 4.9, -108),
      ...arrows(0, 7.5, -112, -117),
      ...arrows(0, 6, -133, -137),
      sign('slide', 0, 8.7, -140),
      ...arrows(0, 6, -143, -147),
    ],
  },
};
