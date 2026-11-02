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

/** A gate across the course at `z`, standing on a surface at height `y`. */
function gate(z: number, y: number, halfWidth: number, respawnZ: number): Checkpoint {
  return {
    min: { x: -halfWidth, y, z: z - 0.5 },
    max: { x: halfWidth, y: y + 3, z: z + 0.5 },
    respawn: { x: 0, y, z: respawnZ },
    respawnYaw: 0,
  };
}

/** A building: walls down to -12 m, the roof at `top`. */
function roof(minX: number, minZ: number, maxX: number, maxZ: number, top: number): Box {
  return box(minX, -12, minZ, maxX, top, maxZ, 'floor');
}

/**
 * Rooftops (v2 M25): a long, flowing run over the roofs along -Z, about 200 m. Gaps
 * within a running jump, two vents to slide under (1.2 m clearance), a platform across
 * the wide street, a pad onto the tall block with the gate, a recoil long jump and a
 * row of chimneys. Sizes from the reach limits (jump 4.7 m, long jump 10.4 m).
 */
export const rooftops: LevelDef = {
  id: 'rooftops',
  version: 1,
  name: 'Rooftops',
  theme: 'sunset',
  boxes: [
    roof(-4, -14, 4, 6, 0),
    roof(-4, -35, 4, -17.5, -1),
    roof(-4, -55, 4, -39, -0.5),
    // Vent 1: slide under it (or climb over with a recoil jump).
    box(-4, 0.7, -49, 4, 3.5, -45, 'wall'),
    // The wide street (14 m): the platform carries you across.
    roof(-5, -90, 5, -69, -0.5),
    // The tall block (6 m) with the gate.
    roof(-4, -110, 4, -92, 6),
    // Long jump down to the next roof (9 m gap).
    roof(-4, -140, 4, -119, 4),
    // Chimneys.
    box(-1, -6, -145, 1, 4.5, -143, 'platform'),
    box(-2, -6, -150, 0, 5, -148, 'platform'),
    box(0, -6, -155, 2, 5.5, -153, 'platform'),
    roof(-4, -180, 4, -158, 5),
    // Vent 2.
    box(-4, 6.2, -170, 4, 9, -166, 'wall'),
    // The last roof with the finish.
    roof(-4, -200, 4, -184, 2),
  ],
  movers: [
    {
      min: { x: -2.5, y: -1.5, z: -60 },
      max: { x: 2.5, y: -0.5, z: -56 },
      travel: { x: 0, y: 0, z: -8 },
      period: 5,
    },
  ],
  pads: [
    {
      min: { x: -1.5, y: -0.5, z: -88 },
      max: { x: 1.5, y: -0.2, z: -86 },
      launch: { x: 0, y: 18, z: -7 },
    },
  ],
  gates: [
    {
      min: { x: -4, y: 6, z: -104 },
      max: { x: 4, y: 14, z: -103.4 },
      target: { min: { x: -5.5, y: 9, z: -101 }, max: { x: -4.7, y: 9.8, z: -100.4 } },
    },
  ],
  spawn: { x: 0, y: 0, z: 3 },
  spawnYaw: 0,
  killY: -14,
  dummies: [],
  course: {
    checkpoints: [
      gate(-2, 0, 4, 1), // start gate
      gate(-52, -0.5, 4, -51), // after vent 1
      gate(-72, -0.5, 5, -71), // across the street
      gate(-95, 6, 4, -94), // on the tall block
      gate(-107, 6, 4, -106), // through the gate
      gate(-123, 4, 4, -122), // after the long jump
      gate(-161, 5, 4, -160), // after the chimneys
      gate(-196, 2, 4, -195), // finish
    ],
    medals: { gold: 30, silver: 38, bronze: 50 },
    medalsProvisional: true,
    hints: [
      ...arrows(0, 0, -5, -11),
      ...arrows(0, -1, -21, -27, -32),
      ...arrows(0, -0.5, -41),
      sign('slide', 0, 2.1, -45),
      ...arrows(0, -0.5, -47, -53),
      ...arrows(0, -0.5, -73, -79),
      sign('climb', 0, 3.2, -92),
      ...arrows(0, 6, -96),
      sign('shoot', -5.1, 8, -100.4), // under the target
      ...arrows(0, 6, -107, -110),
      ...arrows(0, 4, -123, -129, -136),
      ...arrows(0, 4.5, -144),
      ...arrows(-1, 5, -149),
      ...arrows(1, 5.5, -154),
      ...arrows(0, 5, -160, -163),
      sign('slide', 0, 7.6, -166),
      ...arrows(0, 5, -168, -175),
      ...arrows(0, 2, -187, -192),
    ],
  },
};
